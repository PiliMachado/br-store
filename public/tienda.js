import { CON_SERVIDOR, WHATSAPP, WHATSAPP_VISIBLE } from './config.js';
import { h, precio, api, avisar, foto } from './util.js';

const LLAVE = 'br-carrito';
let datos, carrito, filtro = 'todo', busqueda = '';
let grilla, botonCarrito, cajon, ficha;

// Lo que aparece en la portada: una franja de color por categoría.
const PORTADA = [
  { cat: 'vestidos', prod: 'vestido-midi-franjas', v: 1, fondo: 'lavanda' },
  { cat: 'conjuntos', prod: 'enterito-palazzo', v: 1, fondo: 'vainilla' },
  { cat: 'tops', prod: 'body-un-hombro', v: 3, fondo: 'malva' },
  { cat: 'sandalias', prod: 'sandalia-nudo', v: 0, fondo: 'oliva' },
  { cat: 'hombre', prod: 'conjunto-lino-hombre', v: 0, fondo: 'lavanda' },
];

async function catalogoFijo() {
  const c = (await import('../lib/catalogo-inicial.mjs')).default;
  return { ...c, productos: c.productos.filter((p) => p.visible) };
}

export async function iniciar(app) {
  try {
    datos = CON_SERVIDOR ? await api('productos') : await catalogoFijo();
  } catch (e) {
    app.replaceChildren(h('div.cargando', null, h('p', null, e.message), h('button.boton', { onclick: () => iniciar(app) }, 'Probar de nuevo')));
    return;
  }
  try { carrito = JSON.parse(localStorage.getItem(LLAVE)) ?? []; } catch { carrito = []; }
  carrito = (Array.isArray(carrito) ? carrito : []).filter((i) => buscar(i)); // saca lo que ya no se vende

  grilla = h('div.grilla');
  botonCarrito = h('button.carrito-boton', { onclick: abrirCarrito });
  cajon = h('dialog.cajon', { ariaLabel: 'Tu pedido', onclick: cerrarAfuera });
  ficha = h('dialog.ficha', { ariaLabel: 'Producto', onclick: cerrarAfuera });
  const cats = datos.categorias.filter((c) => datos.productos.some((p) => p.categoria === c.id));

  app.replaceChildren(
    h('header.barra', null,
      h('a.marca', { href: '#inicio', onclick: (e) => { e.preventDefault(); scrollTo(0, 0); }, ariaLabel: 'br.store, inicio' }, h('img', { src: 'img/logo-blanco.svg', alt: 'BR.STORE' })),
      botonCarrito),
    h('main', null,
      h('section.portada', { id: 'inicio' },
        h('h1', null, h('img', { src: 'img/logo-blanco.svg', alt: 'br.store' })),
        h('div.franjas', null, PORTADA.map(franja))),
      h('section.catalogo', { id: 'catalogo' },
        h('div.catalogo-cabeza', null,
          h('h2', null, 'Catálogo'),
          h('input.buscar', { type: 'search', id: 'buscar', placeholder: 'Buscar por nombre o color', ariaLabel: 'Buscar en el catálogo', oninput: (e) => { busqueda = e.target.value; pintarGrilla(); } })),
        h('div.filtros', { role: 'group', ariaLabel: 'Categorías' },
          [{ id: 'todo', nombre: 'Todo' }, ...cats].map((c) => h('button', { 'data-cat': c.id, onclick: () => filtrar(c.id) }, c.nombre))),
        grilla),
      h('section.como', null,
        h('h2', null, 'Cómo comprar'),
        h('ol', null,
          h('li', null, h('strong', null, 'Elegí'), ' los productos, con color y talle.'),
          h('li', null, h('strong', null, 'Tocá Comprar'), ' en el carrito y se abre WhatsApp con el pedido escrito.'),
          h('li', null, h('strong', null, 'Mandá el mensaje'), ' y coordinamos el pago y la entrega.')))),
    h('footer.pie', null,
      h('img', { src: 'img/logo-blanco.svg', alt: 'BR.STORE' }),
      h('p', null, 'WhatsApp: ', h('a', { href: `https://wa.me/${WHATSAPP}`, target: '_blank', rel: 'noopener' }, WHATSAPP_VISIBLE)),
      CON_SERVIDOR && h('p', null, h('a', { href: '#admin' }, 'Administrar la tienda'))),
    cajon, ficha);
  // El logo chico de la barra aparece cuando el grande de la portada sale de la pantalla.
  new IntersectionObserver(([e]) => app.querySelector('.barra')?.classList.toggle('sin-logo', e.isIntersecting), { rootMargin: '-64px 0px 0px' }).observe(app.querySelector('.portada h1 img'));
  filtrar('todo');
  pintarContador();
}

function franja({ cat, prod, v, fondo }) {
  const c = datos.categorias.find((x) => x.id === cat);
  const enCat = datos.productos.filter((p) => p.categoria === cat);
  const p = enCat.find((x) => x.id === prod) ?? enCat[0];
  if (!c || !p) return null;
  const f = (p.variantes[v] ?? p.variantes[0]).fotos[0];
  return h(`button.franja.f-${fondo}${f.recorte ? '' : '.entera'}`, { onclick: () => { filtrar(cat); irAlCatalogo(); } },
    h('img', { src: f.src, alt: '' }), h('span', null, c.nombre));
}

const textoTalle = (t) => (/^talle/i.test(t) ? t.toLowerCase() : `talle ${t}`);

const irAlCatalogo = () => document.querySelector('#catalogo').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

function filtrar(id) {
  filtro = id;
  document.querySelectorAll('.filtros button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === id));
  pintarGrilla();
}

const plano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function pintarGrilla() {
  const palabras = plano(busqueda).split(/\s+/).filter(Boolean);
  const lista = datos.productos.filter((p) => {
    if (filtro !== 'todo' && p.categoria !== filtro) return false;
    const t = plano([p.nombre, p.descripcion, ...p.variantes.map((v) => v.color)].join(' '));
    return palabras.every((x) => t.includes(x));
  });
  grilla.replaceChildren(...(lista.length ? lista.map(tarjeta) : [h('p.vacio', null, 'No encontramos nada con esa búsqueda. Probá con otra palabra o mirá todo el catálogo.')]));
}

function muestras(p, actual, elegir) {
  if (p.variantes.length < 2) return null;
  return h('div.muestras', { role: 'group', ariaLabel: 'Colores' }, p.variantes.map((v, i) =>
    h(`button.f-${v.fondo}${v.fotos[0].recorte ? '' : '.entera'}`, { title: v.color, ariaLabel: v.color, 'aria-pressed': String(i === actual), onclick: () => elegir(i) },
      h('img', { src: v.fotos[0].src, alt: '', loading: 'lazy' }))));
}

function tarjeta(p) {
  let v = 0;
  const caja = h('article.tarjeta');
  const pintar = () => {
    const vv = p.variantes[v];
    caja.replaceChildren(
      h('button.tarjeta-foto', { onclick: () => abrirFicha(p, v), ariaLabel: `Ver ${p.nombre}` }, foto(vv.fotos[0], vv.fondo, `${p.nombre}, ${vv.color}`)),
      h('h3', null, p.nombre),
      h(`p.precio${p.precio ? '' : '.consultar'}`, null, precio(p.precio)),
      ...[muestras(p, v, (i) => { v = i; pintar(); caja.querySelectorAll('.muestras button')[i].focus(); })].filter(Boolean));
  };
  pintar();
  return caja;
}

/* ---------- ficha de producto ---------- */

function abrirFicha(p, v) {
  let n = 0, cant = 1, talle = p.talles.length === 1 ? p.talles[0] : '';
  const pintar = () => {
    const vv = p.variantes[v];
    ficha.replaceChildren(h('div.ficha-caja', null,
      h('button.cerrar', { onclick: () => ficha.close(), ariaLabel: 'Cerrar' }, '×'),
      h('div.ficha-fotos', null,
        foto(vv.fotos[n], vv.fondo, `${p.nombre}, ${vv.color}`, { loading: 'eager' }),
        vv.fotos.length > 1 && h('div.miniaturas', null, vv.fotos.map((f, i) =>
          h(`button.f-${vv.fondo}${f.recorte ? '' : '.entera'}`, { ariaLabel: `Foto ${i + 1}`, 'aria-pressed': String(i === n), onclick: () => { n = i; pintar(); } }, h('img', { src: f.src, alt: '' }))))),
      h('div.ficha-datos', null,
        h('h2', null, p.nombre),
        h('p.precio', null, precio(p.precio)),
        p.descripcion && h('p', null, p.descripcion),
        h('p.etiqueta', null, 'Color: ', h('strong', null, vv.color)),
        muestras(p, v, (i) => { v = i; n = 0; pintar(); }),
        p.talles.length > 1
          ? [h('p.etiqueta', null, 'Talle'), h('div.talles', { role: 'group', ariaLabel: 'Talle' }, p.talles.map((t) => h('button', { 'aria-pressed': String(t === talle), onclick: () => { talle = t; pintar(); } }, t)))]
          : p.talles.length
            ? h('p.etiqueta', null, h('strong', null, textoTalle(p.talles[0]).replace(/^t/, 'T')))
            : [h('label.etiqueta', { htmlFor: 'mi-talle' }, 'Tu talle (te confirmamos si hay)'), h('input', { id: 'mi-talle', type: 'text', maxLength: 20, value: talle, autocomplete: 'off', oninput: (e) => { talle = e.target.value.trim(); } })],
        h('div.comprar', null,
          cantidad(cant, (x) => { cant = Math.max(1, x); pintar(); }),
          h('button.boton', { onclick: () => {
            if (p.talles.length > 1 && !talle) return avisar('Elegí un talle.');
            agregar({ id: p.id, color: vv.color, talle, cant });
            ficha.close();
          } }, 'Agregar al carrito')))));
  };
  pintar();
  ficha.showModal();
}

function cantidad(n, cambiar) {
  return h('div.cantidad', { role: 'group', ariaLabel: 'Cantidad' },
    h('button', { ariaLabel: 'Uno menos', onclick: () => cambiar(n - 1) }, '−'), h('span', null, String(n)),
    h('button', { ariaLabel: 'Uno más', onclick: () => cambiar(Math.min(99, n + 1)) }, '+'));
}

function cerrarAfuera(e) { if (e.target === e.currentTarget) e.currentTarget.close(); }

/* ---------- carrito ---------- */

function buscar(i) {
  const p = datos.productos.find((x) => x.id === i?.id);
  const v = p?.variantes.find((x) => x.color === i.color);
  return v ? { p, v } : null;
}

function agregar(nuevo) {
  const ya = carrito.find((i) => i.id === nuevo.id && i.color === nuevo.color && i.talle === nuevo.talle);
  if (ya) ya.cant = Math.min(99, ya.cant + nuevo.cant);
  else carrito.push(nuevo);
  guardar();
  avisar('Lo agregamos al carrito.');
}

function guardar() {
  try { localStorage.setItem(LLAVE, JSON.stringify(carrito)); } catch { /* sin almacenamiento, el carrito dura lo que la visita */ }
  pintarContador();
}

function pintarContador() {
  const n = carrito.reduce((s, i) => s + i.cant, 0);
  botonCarrito.replaceChildren('Carrito', h('span', null, String(n)));
  botonCarrito.setAttribute('aria-label', `Carrito, ${n} ${n === 1 ? 'producto' : 'productos'}`);
}

function total() {
  let suma = 0, faltan = false;
  for (const i of carrito) {
    const { p } = buscar(i);
    if (p.precio) suma += p.precio * i.cant; else faltan = true;
  }
  return { suma, faltan };
}

function mensaje() {
  const { suma, faltan } = total();
  const lineas = carrito.map((i) => {
    const { p } = buscar(i);
    return `• ${i.cant} x ${p.nombre}, ${i.color}${i.talle ? `, ${textoTalle(i.talle)}` : ''}: ${p.precio ? precio(p.precio * i.cant) : 'precio a confirmar'}`;
  });
  const cierre = !suma ? 'Total: a confirmar' : `Total: ${precio(suma)}${faltan ? ' más los productos con precio a confirmar' : ''}`;
  return ['¡Hola br.store! Quiero hacer este pedido:', '', ...lineas, '', cierre].join('\n');
}

function abrirCarrito() {
  pintarCarrito();
  cajon.showModal();
}

function pintarCarrito() {
  const cabeza = h('div.cajon-cabeza', null, h('h2', null, 'Tu pedido'), h('button.cerrar', { onclick: () => cajon.close(), ariaLabel: 'Cerrar' }, '×'));
  if (!carrito.length) {
    cajon.replaceChildren(h('div.cajon-caja', null, cabeza, h('p.vacio', null, 'Todavía no agregaste nada.'), h('button.boton', { onclick: () => { cajon.close(); irAlCatalogo(); } }, 'Ver el catálogo')));
    return;
  }
  const { suma, faltan } = total();
  cajon.replaceChildren(h('div.cajon-caja', null, cabeza,
    h('ul.items', null, carrito.map((i) => {
      const { p, v } = buscar(i);
      return h('li', null, foto(v.fotos[0], v.fondo, ''),
        h('div', null,
          h('strong', null, p.nombre),
          h('p', null, [i.color, i.talle && textoTalle(i.talle)].filter(Boolean).join(', ')),
          h('p', null, precio(p.precio && p.precio * i.cant)),
          h('div.item-acciones', null,
            cantidad(i.cant, (n) => { if (n < 1) carrito = carrito.filter((x) => x !== i); else i.cant = n; guardar(); pintarCarrito(); }),
            h('button.enlace', { onclick: () => { carrito = carrito.filter((x) => x !== i); guardar(); pintarCarrito(); } }, 'Quitar'))));
    })),
    h('div.cajon-pie', null,
      h('p.total', null, h('span', null, 'Total'), h('strong', null, suma ? precio(suma) : 'A confirmar')),
      faltan && h('p.nota', null, 'Te confirmamos por WhatsApp los precios que faltan.'),
      h('a.boton', { href: `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje())}`, target: '_blank', rel: 'noopener' }, 'Comprar por WhatsApp'),
      h('button.enlace', { onclick: () => { carrito = []; guardar(); pintarCarrito(); } }, 'Vaciar el carrito'))));
}
