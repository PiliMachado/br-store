// Une el catálogo con la planilla de Google. La usan la página y el servidor.
// Pegá acá el enlace para compartir la planilla ("Cualquier persona con el enlace", lector).
export const PLANILLA = 'https://docs.google.com/spreadsheets/d/1SWf5otpRu35LgXEymDNHeawAH6TKiHxU/edit';

export function enlaceCsv(enlace) {
  let u;
  try { u = new URL(enlace); } catch { return null; }
  if (u.hostname !== 'docs.google.com') return null;
  const gid = /gid=(\d+)/.exec(u.search + u.hash)?.[1];
  const publicada = /^\/spreadsheets\/d\/e\/([\w-]+)/.exec(u.pathname);
  if (publicada) return `https://docs.google.com/spreadsheets/d/e/${publicada[1]}/pub?output=csv${gid ? `&single=true&gid=${gid}` : ''}`;
  const id = /^\/spreadsheets\/d\/([\w-]+)/.exec(u.pathname)?.[1];
  return id ? `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}` : null;
}

export function leerCsv(t) {
  const filas = [[]];
  let celda = '', comillas = false;
  const cerrar = () => { filas.at(-1).push(celda); celda = ''; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c !== '"') celda += c;
      else if (t[i + 1] === '"') { celda += c; i++; } else comillas = false;
    } else if (c === '"') comillas = true;
    else if (c === ',') cerrar();
    else if (c === '\n') { cerrar(); filas.push([]); }
    else if (c !== '\r') celda += c;
  }
  cerrar();
  return filas;
}

const plano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function leerPrecio(t) {
  const n = t.replace(/[$\s]/g, '').replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, '');
  return /^\d{1,7}$/.test(n) && Number(n) > 0 ? Number(n) : undefined;
}
const leerSiNo = (t) => ({ si: true, no: false })[plano(t)];

// Devuelve { código: { precio, talles, visible, nuevo } }, solo con lo que esté completo.
export function leerPlanilla(csv) {
  const filas = leerCsv(csv);
  const inicio = filas.findIndex((f) => f.some((c) => plano(c) === 'codigo'));
  if (inicio < 0) throw new Error('La planilla no tiene la columna Código.');
  const titulos = filas[inicio].map(plano);
  const columna = (...nombres) => titulos.findIndex((t) => nombres.some((n) => t.includes(n)));
  const col = { codigo: titulos.indexOf('codigo'), precio: columna('precio'), talles: columna('talle'), visible: columna('mostrar'), nuevo: columna('nuevo') };
  const cambios = {};
  for (const f of filas.slice(inicio + 1)) {
    const celda = (c) => (f[col[c]] ?? '').trim();
    if (!celda('codigo')) continue;
    const talles = [...new Set(celda('talles').split(/[,;]/).map((t) => t.trim()).filter(Boolean))];
    const fila = { precio: leerPrecio(celda('precio')), talles: talles.length ? talles : undefined, visible: leerSiNo(celda('visible')), nuevo: leerSiNo(celda('nuevo')) };
    cambios[celda('codigo')] = Object.fromEntries(Object.entries(fila).filter(([, v]) => v !== undefined));
  }
  return cambios;
}

export async function traerPlanilla(enlace) {
  const url = enlaceCsv(enlace);
  if (!url) throw new Error('El enlace de la planilla no es válido.');
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`La planilla respondió ${r.status}.`);
  return leerPlanilla(await r.text());
}

// Lo que está completo en la planilla manda; lo vacío queda como se cargó en la administración.
export const aplicarPlanilla = (productos, cambios) =>
  productos.map((p) => (Object.hasOwn(cambios, p.id) ? { ...p, ...cambios[p.id] } : p));
