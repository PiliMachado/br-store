// h('button.boton', { onclick }, 'Texto') crea un elemento. El texto nunca se interpreta como HTML.
export function h(etiqueta, props, ...hijos) {
  const [tag, ...clases] = etiqueta.split('.');
  const el = document.createElement(tag || 'div');
  if (clases.length) el.className = clases.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && !k.includes('-') && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

export const precio = (n) => (n ? `$ ${String(n).replace(/\B(?=(\d{3})+$)/g, '.')}` : 'Consultar precio');

// Copia de la sesión, solo en memoria, para los navegadores que no guardan la cookie.
let sesion = '';

export async function api(ruta, { method = 'GET', body } = {}) {
  let r;
  try {
    const esFoto = body instanceof Blob;
    r = await fetch(`api/${ruta}`, {
      method,
      credentials: 'same-origin',
      headers: { ...(body && { 'Content-Type': esFoto ? body.type : 'application/json' }), ...(sesion && { 'X-BR-Sesion': sesion }) },
      body: body && !esFoto ? JSON.stringify(body) : body,
    });
  } catch {
    throw new Error('No hay conexión. Revisá internet y probá de nuevo.');
  }
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(datos?.error ?? 'Algo falló. Probá de nuevo.'), { status: r.status });
  if (ruta === 'entrar') sesion = datos.sesion;
  if (ruta === 'salir') sesion = '';
  return datos;
}

let reloj;
export function avisar(texto) {
  let a = document.querySelector('.aviso');
  if (!a) document.body.append((a = h('div.aviso', { role: 'status' })));
  // Dentro de un diálogo abierto, el aviso tiene que ir adentro para que se vea.
  (document.querySelector('dialog[open]') ?? document.body).append(a);
  a.textContent = texto;
  a.classList.add('ver');
  clearTimeout(reloj);
  reloj = setTimeout(() => a.classList.remove('ver'), 3500);
}

export function foto(f, fondo, alt, extra = {}) {
  return h(`div.foto.f-${fondo}${f.recorte ? '' : '.entera'}`, null, h('img', { src: f.src, alt, loading: 'lazy', decoding: 'async', ...extra }));
}
