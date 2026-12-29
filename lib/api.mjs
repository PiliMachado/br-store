// API de br.store. No depende del hosting: recibe un Request y devuelve un Response.
// "store" guarda los datos (ver store-blobs.mjs y store-archivos.mjs).
import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import inicial from './catalogo-inicial.mjs';
import { PLANILLA, aplicarPlanilla, traerPlanilla } from '../public/planilla.js';

const scryptAsync = promisify(scrypt);
const DIAS_SESION = 14;
const MAX_FOTO = 4 * 1024 * 1024;
const MAX_INTENTOS = 8;
const VENTANA_INTENTOS = 15 * 60 * 1000;
const CADA_CUANTO_PLANILLA = 60 * 1000;
export const FONDOS = ['lavanda', 'vainilla', 'rosa', 'malva', 'oliva', 'blanco'];

class Falla extends Error {
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const normalizarEmail = (v) => texto(v, 200).toLowerCase();

function iguales(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function hashear(clave, sal = randomBytes(16).toString('hex')) {
  return { sal, hash: (await scryptAsync(clave, sal, 64)).toString('hex') };
}

/* ---------- sesión ---------- */

async function secreto(store) {
  const actual = await store.leer('secreto');
  if (actual) return actual.valor.clave;
  await store.guardar('secreto', { clave: randomBytes(32).toString('hex') }, null);
  return (await store.leer('secreto')).valor.clave; // si dos pedidos compiten, gana el primero
}

const firmar = (dato, clave) => createHmac('sha256', clave).update(dato).digest('base64url');

// Marca que cambia cuando cambia la clave: así se cierran las sesiones viejas.
const marcaPrincipal = (env, clave) => firmar(`principal:${env.ADMIN_PASSWORD}`, clave).slice(0, 16);

async function buscarCuenta(email, store, env, clave) {
  if (env.ADMIN_EMAIL && email === normalizarEmail(env.ADMIN_EMAIL)) {
    return { email, nombre: 'Cuenta principal', principal: true, marca: marcaPrincipal(env, clave) };
  }
  const cuentas = (await store.leer('cuentas'))?.valor ?? {};
  if (!Object.hasOwn(cuentas, email)) return null;
  const c = cuentas[email];
  return { email, nombre: c.nombre, principal: false, marca: c.hash.slice(0, 16), sal: c.sal, hash: c.hash };
}

// Devuelve { cuenta } o { motivo }. La sesión llega en la cookie o, si el navegador no la guarda,
// en el encabezado que manda la página mientras sigue abierta.
async function sesion(req, store, env) {
  const cookie = /(?:^|;\s*)br_sesion=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
  const candidatas = [req.headers.get('x-br-sesion'), cookie].filter(Boolean);
  let motivo = 'El navegador no guardó tu ingreso. Ingresá de nuevo.';
  if (!candidatas.length) return { motivo };
  const clave = await secreto(store);
  for (const c of candidatas) {
    const [dato, firma] = c.split('.');
    motivo = 'No pudimos comprobar tu ingreso. Ingresá de nuevo.';
    if (!dato || !firma || !iguales(firma, firmar(dato, clave))) continue;
    let s;
    try { s = JSON.parse(Buffer.from(dato, 'base64url').toString()); } catch { continue; }
    motivo = 'Tu sesión venció. Ingresá de nuevo.';
    if (!(s.vence > Date.now())) continue;
    const cuenta = await buscarCuenta(s.email, store, env, clave);
    if (cuenta && cuenta.marca === s.marca) return { cuenta };
    motivo = 'Tu cuenta o tu contraseña cambió. Ingresá de nuevo.';
  }
  return { motivo };
}

function cookieSesion(req, valor, segundos) {
  const seguro = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `br_sesion=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${segundos}${seguro}`;
}

async function entrar(req, store, env, ip) {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    throw new Falla(503, 'Falta configurar la cuenta principal (ADMIN_EMAIL y ADMIN_PASSWORD) en el hosting.');
  }
  const llave = `intentos/${firmar(ip || 'sin-ip', 'ip').slice(0, 24)}`;
  const previos = (await store.leer(llave))?.valor;
  const intentos = previos && Date.now() - previos.desde < VENTANA_INTENTOS ? previos : { desde: Date.now(), n: 0 };
  if (intentos.n >= MAX_INTENTOS) throw new Falla(429, 'Demasiados intentos. Probá de nuevo en 15 minutos.');

  const { email: e, clave: c } = await leerJson(req);
  const email = normalizarEmail(e);
  const claveIngresada = String(c ?? '').slice(0, 500);
  const llaveFirma = await secreto(store);
  const cuenta = await buscarCuenta(email, store, env, llaveFirma);
  let ok = false;
  if (cuenta?.principal) {
    ok = iguales(firmar(claveIngresada, llaveFirma), firmar(env.ADMIN_PASSWORD, llaveFirma));
  } else {
    const { hash } = await hashear(claveIngresada, cuenta?.sal ?? 'x'); // mismo tiempo exista o no la cuenta
    ok = Boolean(cuenta) && iguales(hash, cuenta.hash);
  }
  if (!ok) {
    await store.guardar(llave, { ...intentos, n: intentos.n + 1 });
    throw new Falla(401, 'El correo o la contraseña no coinciden.');
  }
  await store.borrar(llave);
  const segundos = DIAS_SESION * 86400;
  const dato = Buffer.from(JSON.stringify({ email, marca: cuenta.marca, vence: Date.now() + segundos * 1000 })).toString('base64url');
  const valor = `${dato}.${firmar(dato, llaveFirma)}`;
  return json({ ...publica(cuenta), sesion: valor }, 200, { 'Set-Cookie': cookieSesion(req, valor, segundos) });
}

const publica = ({ email, nombre, principal }) => ({ email, nombre, principal });

/* ---------- validación ---------- */

async function leerJson(req) {
  if (!(req.headers.get('content-type') ?? '').startsWith('application/json')) throw new Falla(415, 'Formato no válido.');
  const t = await req.text();
  if (t.length > 200_000) throw new Falla(413, 'Demasiados datos.');
  try {
    const v = JSON.parse(t);
    if (v && typeof v === 'object') return v;
  } catch { /* sigue abajo */ }
  throw new Falla(400, 'Formato no válido.');
}

const RUTA_FOTO = /^(img\/[\w-]+\.(webp|jpg|png)|api\/foto\/[\w-]{36})$/;

function validarProducto(p, id, categorias) {
  const nombre = texto(p.nombre, 100);
  if (!nombre) throw new Falla(400, 'Falta el nombre del producto.');
  if (!categorias.some((c) => c.id === p.categoria)) throw new Falla(400, 'Elegí una categoría.');
  let precio = null;
  if (p.precio !== null && p.precio !== undefined && p.precio !== '') {
    precio = Number(p.precio);
    if (!Number.isInteger(precio) || precio <= 0 || precio > 9_999_999) throw new Falla(400, 'El precio tiene que ser un número entero, sin puntos ni comas.');
  }
  const variantes = (Array.isArray(p.variantes) ? p.variantes : []).slice(0, 30).map((v) => ({
    color: texto(v?.color, 120),
    fondo: FONDOS.includes(v?.fondo) ? v.fondo : 'lavanda',
    fotos: (Array.isArray(v?.fotos) ? v.fotos : []).slice(0, 10)
      .filter((f) => RUTA_FOTO.test(f?.src))
      .map((f) => ({ src: f.src, recorte: Boolean(f.recorte) })),
  })).filter((v) => v.fotos.length);
  if (!variantes.length) throw new Falla(400, 'Agregá al menos una foto.');
  return {
    id, nombre, categoria: p.categoria, descripcion: texto(p.descripcion, 600), precio,
    talles: [...new Set((Array.isArray(p.talles) ? p.talles : []).map((t) => texto(t, 20)).filter(Boolean))].slice(0, 60),
    visible: p.visible !== false, nuevo: p.nuevo === true, variantes,
  };
}

function tipoDeFoto(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/* ---------- datos ---------- */

// Suma los productos que se agregaron a catalogo-inicial.mjs después de que la tienda empezó a guardar
// sus cambios. "conocidos" recuerda los que ya entraron, para no revivir los que se eliminaron.
// Los guardados de antes no lo tienen: ahí solo entran los marcados como "posterior".
function alDia(c) {
  const faltan = inicial.productos.filter((p) => (c.conocidos ? !c.conocidos.includes(p.id) : p.posterior) && !c.productos.some((x) => x.id === p.id));
  c.productos.unshift(...structuredClone(faltan));
  c.conocidos = inicial.productos.map((p) => p.id);
  c.categorias = inicial.categorias; // las categorías se cambian solo en catalogo-inicial.mjs
  return c;
}

const catalogo = async (store) => alDia((await store.leer('catalogo'))?.valor ?? structuredClone(inicial));

// Se consulta como mucho una vez por minuto. Si Google no responde, vale la última copia guardada.
let planilla = { vence: 0 };
async function cambiosDePlanilla(store, { traer = traerPlanilla, enlace = PLANILLA }) {
  if (!enlace) return {};
  if (planilla.enlace === enlace && Date.now() < planilla.vence) return planilla.cambios;
  let cambios;
  try {
    cambios = await traer(enlace);
    if (JSON.stringify(cambios) !== JSON.stringify(planilla.cambios)) await store.guardar('planilla', { enlace, cambios });
  } catch (e) {
    console.error(e);
    const copia = (await store.leer('planilla'))?.valor;
    cambios = copia?.enlace === enlace ? copia.cambios : {};
  }
  planilla = { enlace, cambios, vence: Date.now() + CADA_CUANTO_PLANILLA };
  return cambios;
}

// Lee, cambia y guarda. Si otra persona guardó en el medio, vuelve a empezar.
async function modificar(store, llave, vacio, cambio) {
  for (let i = 0; i < 6; i++) {
    const actual = await store.leer(llave);
    const nuevo = structuredClone(actual?.valor ?? vacio);
    const resultado = await cambio(nuevo);
    if (await store.guardar(llave, nuevo, actual?.version ?? null)) return resultado;
  }
  throw new Falla(409, 'Otra persona está guardando cambios. Probá de nuevo.');
}

/* ---------- rutas ---------- */

async function rutas(req, { store, env, ip, planilla: origen = {} }) {
  const url = new URL(req.url);
  const [, recurso, sub, id] = url.pathname.replace(/^\//, '').split('/').map(decodeURIComponent);
  const m = req.method;

  if (m === 'GET' && recurso === 'productos') {
    const [c, cambios] = await Promise.all([catalogo(store), cambiosDePlanilla(store, origen)]);
    return json({ ...c, productos: aplicarPlanilla(c.productos, cambios).filter((p) => p.visible) });
  }
  if (m === 'GET' && recurso === 'foto' && /^[\w-]{36}$/.test(sub ?? '')) {
    const foto = await store.leerFoto(sub);
    if (!foto) throw new Falla(404, 'No existe esa foto.');
    return new Response(foto, {
      headers: { 'Content-Type': tipoDeFoto(Buffer.from(foto.slice(0, 12))) ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // Todo lo que modifica algo tiene que venir de la propia página.
  if (m !== 'GET') {
    const sitio = req.headers.get('origin');
    if (sitio && new URL(sitio).host !== (req.headers.get('host') ?? url.host)) throw new Falla(403, 'Origen no permitido.');
  }
  if (m === 'POST' && recurso === 'entrar') return entrar(req, store, env, ip);
  if (m === 'POST' && recurso === 'salir') return json({}, 200, { 'Set-Cookie': cookieSesion(req, '', 0) });

  const { cuenta, motivo } = await sesion(req, store, env);
  if (m === 'GET' && recurso === 'yo') return json(cuenta ? publica(cuenta) : null);
  if (recurso !== 'admin') throw new Falla(404, 'No encontrado.');
  if (!cuenta) throw new Falla(401, motivo);

  if (sub === 'productos') {
    if (m === 'GET') {
      const [c, cambios] = await Promise.all([catalogo(store), cambiosDePlanilla(store, origen)]);
      return json({ ...c, planilla: cambios });
    }
    if (m === 'POST' && !id) {
      const datos = await leerJson(req);
      return json(await modificar(store, 'catalogo', inicial, (c) => {
        alDia(c);
        const p = validarProducto(datos, randomUUID(), c.categorias);
        c.productos.unshift(p);
        return p;
      }), 201);
    }
    if (m === 'PUT' && id) {
      const datos = await leerJson(req);
      return json(await modificar(store, 'catalogo', inicial, (c) => {
        alDia(c);
        const i = c.productos.findIndex((p) => p.id === id);
        if (i < 0) throw new Falla(404, 'Ese producto ya no existe.');
        return (c.productos[i] = validarProducto({ ...c.productos[i], ...datos }, id, c.categorias));
      }));
    }
    if (m === 'DELETE' && id) {
      await modificar(store, 'catalogo', inicial, (c) => {
        alDia(c);
        c.productos = c.productos.filter((p) => p.id !== id);
      });
      return json({});
    }
  }

  if (sub === 'fotos' && m === 'POST') {
    if (Number(req.headers.get('content-length')) > MAX_FOTO) throw new Falla(413, 'La foto es muy pesada.');
    const b = Buffer.from(await req.arrayBuffer());
    if (b.length > MAX_FOTO) throw new Falla(413, 'La foto es muy pesada.');
    if (!tipoDeFoto(b)) throw new Falla(415, 'El archivo tiene que ser una foto JPG, PNG o WebP.');
    const nueva = randomUUID();
    await store.guardarFoto(nueva, b);
    return json({ src: `api/foto/${nueva}` }, 201);
  }

  if (sub === 'cuentas') {
    if (!cuenta.principal) throw new Falla(403, 'Solo la cuenta principal puede administrar cuentas.');
    if (m === 'GET') {
      const c = (await store.leer('cuentas'))?.valor ?? {};
      return json(Object.entries(c).map(([email, v]) => ({ email, nombre: v.nombre })));
    }
    if (m === 'POST') {
      const d = await leerJson(req);
      const email = normalizarEmail(d.email), clave = String(d.clave ?? '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Falla(400, 'Revisá el correo.');
      if (clave.length < 10 || clave.length > 500) throw new Falla(400, 'La contraseña tiene que tener al menos 10 caracteres.');
      if (email === normalizarEmail(env.ADMIN_EMAIL)) throw new Falla(409, 'Esa es la cuenta principal.');
      const h = await hashear(clave);
      await modificar(store, 'cuentas', {}, (c) => {
        if (Object.hasOwn(c, email)) throw new Falla(409, 'Ya existe una cuenta con ese correo.');
        c[email] = { nombre: texto(d.nombre, 60) || email, ...h };
      });
      return json({}, 201);
    }
    if (m === 'DELETE' && id) {
      await modificar(store, 'cuentas', {}, (c) => { delete c[normalizarEmail(id)]; });
      return json({});
    }
  }
  throw new Falla(404, 'No encontrado.');
}

export async function manejar(req, contexto) {
  try {
    return await rutas(req, contexto);
  } catch (e) {
    if (e instanceof Falla) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Algo falló de nuestro lado. Probá de nuevo.' }, 500);
  }
}
