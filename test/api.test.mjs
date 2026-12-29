import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearServidor } from '../server.mjs';

let carpeta, srv, base;
const env = { ADMIN_EMAIL: 'Tienda@ejemplo.uy', ADMIN_PASSWORD: 'clave-principal-1' };

before(async () => {
  carpeta = await mkdtemp(join(tmpdir(), 'br-'));
  srv = crearServidor({ carpeta, env, planilla: { enlace: '' } });
  await new Promise((ok) => srv.listen(0, ok));
  base = `http://localhost:${srv.address().port}/api/`;
});
after(async () => { srv.close(); await rm(carpeta, { recursive: true }); });

async function pedir(ruta, { method = 'GET', body, cookie, headers = {} } = {}) {
  const crudo = body instanceof Uint8Array;
  const r = await fetch(base + ruta, { method, headers: { ...(cookie && { cookie }), ...(body && !crudo && { 'content-type': 'application/json' }), ...headers }, body: body && !crudo ? JSON.stringify(body) : body });
  const tipo = r.headers.get('content-type');
  return { status: r.status, headers: r.headers, datos: tipo?.startsWith('application/json') ? await r.json() : await r.arrayBuffer() };
}
const entrar = async (email, clave) => {
  const r = await pedir('entrar', { method: 'POST', body: { email, clave } });
  return { ...r, cookie: r.headers.get('set-cookie')?.split(';')[0] };
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3, 4, 5]);

test('el catálogo es público y no muestra productos ocultos', async () => {
  const { cookie } = await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const antes = (await pedir('productos')).datos.productos;
  assert.ok(antes.length > 0);
  assert.equal((await pedir(`admin/productos/${antes[0].id}`, { method: 'PUT', body: { visible: false }, cookie })).status, 200);
  const despues = (await pedir('productos')).datos.productos;
  assert.equal(despues.length, antes.length - 1);
  assert.ok(!despues.some((p) => p.id === antes[0].id));
});

test('sin sesión, o con una inventada, no se puede administrar', async () => {
  for (const cookie of [undefined, 'br_sesion=a.b', `br_sesion=${Buffer.from('{"email":"tienda@ejemplo.uy","vence":9e15}').toString('base64url')}.x`]) {
    assert.equal((await pedir('admin/productos', { cookie })).status, 401);
    assert.equal((await pedir('admin/fotos', { method: 'POST', body: PNG, cookie })).status, 401);
    assert.equal((await pedir('admin/cuentas', { cookie })).status, 401);
  }
});

test('la cookie no es accesible desde scripts ni desde otros sitios', async () => {
  const r = await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.equal((await pedir('admin/productos', { method: 'POST', body: {}, cookie: r.cookie, headers: { origin: 'https://otro.com' } })).status, 403);
});

test('subir una foto, crear un producto, cambiarlo y borrarlo', async () => {
  const { cookie } = await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const f = await pedir('admin/fotos', { method: 'POST', body: PNG, cookie });
  assert.equal(f.status, 201);
  const vista = await pedir(f.datos.src.replace('api/', ''));
  assert.equal(vista.headers.get('content-type'), 'image/png');
  assert.deepEqual(new Uint8Array(vista.datos), PNG);

  const body = { nombre: 'Remera', categoria: 'tops', precio: 890, talles: ['S', 'M', 'S'], variantes: [{ color: 'Negro', fondo: 'rosa', fotos: [{ src: f.datos.src, recorte: true }, { src: 'https://malo.com/x.png' }] }] };
  const p = await pedir('admin/productos', { method: 'POST', body, cookie });
  assert.equal(p.status, 201);
  assert.deepEqual(p.datos.talles, ['S', 'M']);
  assert.equal(p.datos.variantes[0].fotos.length, 1);
  assert.equal((await pedir(`admin/productos/${p.datos.id}`, { method: 'PUT', body: { precio: 990 }, cookie })).datos.precio, 990);
  assert.equal((await pedir('productos')).datos.productos[0].precio, 990);
  await pedir(`admin/productos/${p.datos.id}`, { method: 'DELETE', cookie });
  assert.ok(!(await pedir('productos')).datos.productos.some((x) => x.id === p.datos.id));
});

test('rechaza archivos que no son fotos y precios inválidos', async () => {
  const { cookie } = await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  assert.equal((await pedir('admin/fotos', { method: 'POST', body: new TextEncoder().encode('<svg onload=alert(1)>'), cookie })).status, 415);
  const { id } = (await pedir('admin/productos', { cookie })).datos.productos[0];
  for (const precio of [-1, 1.5, 'abc']) assert.equal((await pedir(`admin/productos/${id}`, { method: 'PUT', body: { precio }, cookie })).status, 400);
});

test('dos cambios al mismo tiempo no se pisan', async () => {
  const { cookie } = await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  const [a, b, c] = (await pedir('admin/productos', { cookie })).datos.productos;
  const r = await Promise.all([a, b, c].map((p, i) => pedir(`admin/productos/${p.id}`, { method: 'PUT', body: { precio: 100 + i }, cookie })));
  assert.deepEqual(r.map((x) => x.status), [200, 200, 200]);
  const ahora = (await pedir('admin/productos', { cookie })).datos.productos;
  assert.deepEqual(ahora.slice(0, 3).map((p) => p.precio), [100, 101, 102]);
});

test('una cuenta creada puede cargar productos pero no manejar cuentas, y al quitarla pierde el acceso', async () => {
  const { cookie } = await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  assert.equal((await pedir('admin/cuentas', { method: 'POST', body: { email: 'ana@ejemplo.uy', nombre: 'Ana', clave: 'corta' }, cookie })).status, 400);
  assert.equal((await pedir('admin/cuentas', { method: 'POST', body: { email: 'ana@ejemplo.uy', nombre: 'Ana', clave: 'clave-de-ana-1' }, cookie })).status, 201);
  assert.ok(!JSON.stringify((await pedir('admin/cuentas', { cookie })).datos).includes('hash'));
  const ana = await entrar('ana@ejemplo.uy', 'clave-de-ana-1');
  assert.equal(ana.status, 200);
  assert.equal((await pedir('admin/productos', { cookie: ana.cookie })).status, 200);
  assert.equal((await pedir('admin/cuentas', { cookie: ana.cookie })).status, 403);
  await pedir('admin/cuentas/ana%40ejemplo.uy', { method: 'DELETE', cookie });
  assert.equal((await pedir('admin/productos', { cookie: ana.cookie })).status, 401);
});

test('se puede administrar aunque el navegador no guarde la cookie, y el error dice por qué', async () => {
  const { datos } = await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
  assert.equal((await pedir('admin/productos', { headers: { 'x-br-sesion': datos.sesion } })).status, 200);
  assert.equal((await pedir('admin/productos', { cookie: 'br_sesion=vieja.x', headers: { 'x-br-sesion': datos.sesion } })).status, 200);
  assert.match((await pedir('admin/productos')).datos.error, /no guardó tu ingreso/);
  assert.match((await pedir('admin/productos', { headers: { 'x-br-sesion': `${datos.sesion}x` } })).datos.error, /No pudimos comprobar/);
});

test('después de muchos intentos fallidos se bloquea el ingreso', async () => {
  for (let i = 0; i < 8; i++) assert.equal((await entrar(env.ADMIN_EMAIL, 'mala')).status, 401);
  assert.equal((await entrar(env.ADMIN_EMAIL, env.ADMIN_PASSWORD)).status, 429);
});

test('un producto nuevo del catálogo inicial entra aunque ya haya cambios guardados, y no revive si se elimina', async () => {
  const otra = await mkdtemp(join(tmpdir(), 'br-'));
  const s = crearServidor({ carpeta: otra, env, planilla: { enlace: '' } });
  const { storeArchivos } = await import('../lib/store-archivos.mjs');
  const { default: inicial } = await import('../lib/catalogo-inicial.mjs');
  const id = inicial.productos.find((p) => p.posterior).id;
  await storeArchivos(otra).guardar('catalogo', { categorias: inicial.categorias.slice(0, 2), productos: inicial.productos.slice(0, 5).filter((p) => p.id !== id) });
  await new Promise((ok) => s.listen(0, ok));
  const u = `http://localhost:${s.address().port}/api/`;
  const ids = async () => (await (await fetch(`${u}productos`)).json()).productos.map((p) => p.id);
  try {
    assert.ok((await (await fetch(`${u}productos`)).json()).categorias.some((c) => c.id === 'otros'));
    const antes = await ids();
    assert.equal(antes[0], id);
    assert.ok(antes.length <= 6); // los que faltaban de antes no vuelven
    const r = await fetch(`${u}entrar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: env.ADMIN_EMAIL, clave: env.ADMIN_PASSWORD }) });
    await fetch(`${u}admin/productos/${id}`, { method: 'DELETE', headers: { cookie: r.headers.get('set-cookie').split(';')[0] } });
    assert.ok(!(await ids()).includes(id));
  } finally { s.close(); await rm(otra, { recursive: true }); }
});
