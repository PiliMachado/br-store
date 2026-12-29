import { FONDOS } from './config.js';
import { h, api, avisar, foto } from './util.js';
import { achicar, quitarFondo, puedeQuitarFondo } from './fotos.js';

let raiz, yo, datos, buscado = '', ver = 'todos';
const originales = new WeakMap(); // foto subida ahora → archivo original, para poder volver atrás

export async function iniciar(app) {
  raiz = app;
  try { yo = await api('yo'); } catch (e) { yo = null; avisar(e.message); }
  if (yo) await cargar(); else pantallaEntrar();
}

function falla(e) {
  avisar(e.message);
  if (e.status === 401 && yo) { yo = null; pantallaEntrar(); }
}

// Deshabilita el botón mientras se guarda, para no mandar dos veces.
async function ocupado(boton, tarea) {
  const antes = boton.textContent;
  boton.disabled = true; boton.textContent = 'Un momento…';
  try { await tarea(); } catch (e) { falla(e); } finally { boton.disabled = false; boton.textContent = antes; }
}

const barra = (...x) => h('header.barra', null, h('a.marca', { href: '#inicio', onclick: salirDeRuta, ariaLabel: 'Ver la tienda' }, h('img', { src: 'img/logo-blanco.svg', alt: 'BR.STORE' })), h('nav', null, x));
function salirDeRuta(e) { if (/\/admin\/?$/.test(location.pathname)) { e.preventDefault(); location.href = '/'; } }

const campo = (texto, control, ayuda) => h('label.campo', null, h('span', null, texto), control, ayuda && h('small', null, ayuda));

function pantallaEntrar() {
  const email = h('input', { id: 'email', type: 'email', required: true, autocomplete: 'username' });
  const clave = h('input', { id: 'clave', type: 'password', required: true, autocomplete: 'current-password' });
  const boton = h('button.boton', { type: 'submit' }, 'Ingresar');
  raiz.replaceChildren(barra(h('a', { href: '#inicio', onclick: salirDeRuta }, 'Ver la tienda')),
    h('main.entrar', null, h('h1', null, 'Administrar la tienda'),
      h('form', { onsubmit: (e) => { e.preventDefault(); ocupado(boton, async () => { yo = await api('entrar', { method: 'POST', body: { email: email.value, clave: clave.value } }); await cargar(); }); } },
        campo('Correo', email), campo('Contraseña', clave), boton)));
}

async function cargar() {
  try { datos = await api('admin/productos'); } catch (e) { return falla(e); }
  lista();
}

const cabecera = () => barra(
  h('a', { href: '#inicio', onclick: salirDeRuta }, 'Ver la tienda'),
  yo.principal && h('button', { onclick: cuentas }, 'Cuentas'),
  h('button', { onclick: async () => { try { await api('salir', { method: 'POST' }); yo = null; pantallaEntrar(); } catch (e) { falla(e); } } }, 'Salir'));

function pantalla(...x) { raiz.replaceChildren(cabecera(), h('main.admin', null, x)); scrollTo(0, 0); }

/* ---------- lista ---------- */

function lista() {
  const filas = h('ul.filas');
  const grupos = [['todos', 'Todos', () => true], ['nuevos', 'Nuevos ingresos', (p) => valor(p, 'nuevo')], ['sin-precio', 'Sin precio', (p) => !valor(p, 'precio')]];
  const filtros = h('div.filtros', { role: 'group', ariaLabel: 'Qué productos ver' }, grupos.map(([id, texto]) => h('button', { 'data-ver': id, onclick: () => { ver = id; pintar(); } }, texto)));
  const pintar = () => {
    const t = buscado.toLowerCase();
    const va = grupos.find(([id]) => id === ver)[2];
    const lista = datos.productos.filter((p) => va(p) && p.nombre.toLowerCase().includes(t));
    filtros.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ver === ver));
    filas.replaceChildren(...(lista.length ? lista.map(fila) : [h('li.vacio', null, 'No hay productos para mostrar.')]));
  };
  const sinPrecio = datos.productos.filter((p) => !valor(p, 'precio')).length;
  pintar();
  pantalla(
    h('div.admin-cabeza', null, h('h1', null, 'Productos'), h('button.boton', { onclick: () => editar(null) }, 'Agregar producto')),
    h('p', null, `${datos.productos.length} productos.`, sinPrecio ? ` ${sinPrecio} todavía no tienen precio y se muestran como "Consultar precio".` : '',
      Object.keys(datos.planilla ?? {}).length > 0 && h('span.de-planilla', null, ' Lo que está completo en la planilla de Google se cambia allá.')),
    h('input.buscar', { type: 'search', id: 'buscar-admin', placeholder: 'Buscar producto', ariaLabel: 'Buscar producto', value: buscado, oninput: (e) => { buscado = e.target.value; pintar(); } }),
    filtros, filas);
}

// Lo que está completo en la planilla de Google se cambia allá, para que no haya dos datos distintos.
const dePlanilla = (p, clave) => Object.hasOwn(datos.planilla?.[p.id] ?? {}, clave);
const valor = (p, clave) => (dePlanilla(p, clave) ? datos.planilla[p.id][clave] : p[clave]);

const enteroOVacio = (t) => { const x = t.replace(/[\s.$]/g, ''); return x === '' ? null : Number(x); };

function fila(p) {
  const v = p.variantes[0];
  const guardar = async (cambios) => {
    const nuevo = await api(`admin/productos/${p.id}`, { method: 'PUT', body: cambios });
    Object.assign(p, nuevo);
    avisar('Guardado.');
  };
  const precio = h('input', { type: 'text', inputMode: 'numeric', value: valor(p, 'precio') ?? '', disabled: dePlanilla(p, 'precio'), title: dePlanilla(p, 'precio') ? 'Se cambia en la planilla' : '', placeholder: 'Sin precio', ariaLabel: `Precio de ${p.nombre}`,
    onchange: async (e) => {
      try { await guardar({ precio: enteroOVacio(e.target.value) }); } catch (x) { falla(x); }
      e.target.value = p.precio ?? '';
    },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
  const marca = (clave, texto) => {
    const fijo = dePlanilla(p, clave);
    return h('label.interruptor', { title: fijo && 'Se cambia en la planilla' }, h('input', { type: 'checkbox', checked: valor(p, clave), disabled: fijo, onchange: async (e) => {
      try { await guardar({ [clave]: e.target.checked }); } catch (x) { falla(x); }
      e.target.checked = Boolean(p[clave]);
    } }), texto);
  };
  return h('li', null, foto(v.fotos[0], v.fondo, ''),
    h('div.fila-nombre', null, h('strong', null, p.nombre), h('span', null, p.variantes.map((x) => x.color).join(', '))),
    h('label.fila-precio', null, '$', precio),
    h('div.fila-marcas', null, marca('visible', 'Visible'), marca('nuevo', 'Nuevo ingreso')),
    h('div.fila-acciones', null, h('button.boton.suave', { onclick: () => editar(p) }, 'Editar'), botonEliminar(p, 'Eliminar')));
}

function botonEliminar(p, texto) {
  const b = h('button.enlace', { type: 'button', ariaLabel: `Eliminar ${p.nombre}`, onclick: () => {
    if (!b.dataset.seguro) {
      b.dataset.seguro = 1; b.textContent = 'Tocá de nuevo para eliminarlo';
      setTimeout(() => { if (!b.disabled) { delete b.dataset.seguro; b.textContent = texto; } }, 5000);
      return;
    }
    ocupado(b, async () => { await api(`admin/productos/${p.id}`, { method: 'DELETE' }); avisar('Producto eliminado.'); await cargar(); });
  } }, texto);
  return b;
}

/* ---------- edición ---------- */

const TALLES = [['S', 'M', 'L', 'XL', 'XXL', 'Talle único'], Array.from({ length: 35 }, (_, i) => String(24 + i))];

// Botones para marcar talles. Los que ya estaban cargados y no son de la lista aparecen aparte, para no perderlos.
function elegirTalles(iniciales, fijo) {
  const marcados = new Set(iniciales);
  const otros = iniciales.filter((t) => !TALLES.flat().includes(t));
  const filas = [...TALLES, otros].filter((f) => f.length);
  const boton = (t) => h('button', { type: 'button', disabled: fijo, ariaLabel: /^talle/i.test(t) ? t : `Talle ${t}`, 'aria-pressed': String(marcados.has(t)), onclick: (e) => {
    if (!marcados.delete(t)) marcados.add(t);
    e.currentTarget.setAttribute('aria-pressed', String(marcados.has(t)));
  } }, t);
  return {
    elemento: h('div.campo', { role: 'group', ariaLabel: 'Talles' }, h('span', null, 'Talles'),
      filas.map((f) => h('div.opciones.talles', null, f.map(boton))),
      h('small', null, fijo ? 'Los talles de este producto están en la planilla de Google y se cambian allá.' : 'Tocá los que haya. Si no marcás ninguno, quien compra escribe el suyo.')),
    valor: () => filas.flat().filter((t) => marcados.has(t)),
  };
}

function editar(original) {
  const p = structuredClone(original ?? { nombre: '', categoria: datos.categorias[0].id, descripcion: '', precio: null, talles: [], visible: true, nuevo: true, variantes: [{ color: '', fondo: 'lavanda', fotos: [] }] });
  const nombre = h('input', { id: 'p-nombre', required: true, maxLength: 100, value: p.nombre });
  const categoria = h('select', { id: 'p-categoria' }, datos.categorias.map((c) => h('option', { value: c.id, selected: c.id === p.categoria }, c.nombre)));
  const precio = h('input', { id: 'p-precio', type: 'text', inputMode: 'numeric', value: p.precio ?? '', placeholder: 'Consultar precio' });
  const talles = elegirTalles(valor(p, 'talles'), dePlanilla(p, 'talles'));
  const descripcion = h('textarea', { id: 'p-desc', rows: 3, maxLength: 600, value: p.descripcion });
  const visible = h('input', { type: 'checkbox', checked: p.visible });
  const nuevo = h('input', { type: 'checkbox', checked: Boolean(p.nuevo) });
  for (const [clave, control] of Object.entries({ precio, visible, nuevo })) {
    if (!dePlanilla(p, clave)) continue;
    control.disabled = true; control.title = 'Se cambia en la planilla';
    if (control.type === 'checkbox') control.checked = valor(p, clave); else control.value = valor(p, clave);
  }
  const quitar = h('input', { type: 'checkbox', checked: puedeQuitarFondo });
  const colores = h('div.colores');
  const guardar = h('button.boton', { type: 'submit' }, 'Guardar');
  let cargando = 0;

  const pintar = () => colores.replaceChildren(...p.variantes.map((v, i) => h('fieldset.color', null,
    h('div.color-cabeza', null,
      campo('Color', h('input', { value: v.color, maxLength: 120, placeholder: 'Ej.: Negro', oninput: (e) => { v.color = e.target.value; } }), 'Si en la foto hay varios colores, separalos con comas.'),
      h('div.campo', null, h('span', null, 'Color de fondo'),
        h('div.fondos', { role: 'group', ariaLabel: 'Color de fondo' }, FONDOS.map((f) => h(`button.f-${f.id}`, { type: 'button', title: f.nombre, ariaLabel: f.nombre, 'aria-pressed': String(v.fondo === f.id), onclick: () => { v.fondo = f.id; pintar(); } })))),
      p.variantes.length > 1 && h('button.enlace', { type: 'button', onclick: () => { p.variantes.splice(i, 1); pintar(); } }, 'Quitar color')),
    h('div.fotos', null,
      v.fotos.map((f, j) => h('div.foto-editar', null, foto(f, v.fondo, `Foto ${j + 1}`),
        h('div', null,
          j > 0 && h('button.enlace', { type: 'button', onclick: () => { v.fotos.unshift(...v.fotos.splice(j, 1)); pintar(); } }, 'Usar primera'),
          puedeQuitarFondo && !f.recorte && h('button.enlace', { type: 'button', onclick: (e) => cambiarFondo(e.target, f, true) }, 'Quitar fondo'),
          f.recorte && originales.has(f) && h('button.enlace', { type: 'button', onclick: (e) => cambiarFondo(e.target, f, false) }, 'Volver a la original'),
          h('button.enlace', { type: 'button', onclick: () => { v.fotos.splice(j, 1); pintar(); } }, 'Borrar foto')))),
      h('label.subir', null, h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: (e) => subir(v, [...e.target.files], e.target) }), h('span', null, 'Subir fotos'))))));

  // Quita el fondo de una foto ya subida, o vuelve a poner la original.
  function cambiarFondo(boton, f, quitarlo) {
    cargando++; guardar.disabled = true;
    ocupado(boton, async () => {
      const original = originales.get(f) ?? await (await fetch(f.src)).blob();
      let lista;
      if (quitarlo) {
        try { lista = await quitarFondo(original); } catch (e) { console.error(e); throw new Error('No pudimos quitar el fondo. Probá con otra foto, donde se vea bien el producto.'); }
      } else lista = await achicar(original);
      f.src = (await api('admin/fotos', { method: 'POST', body: lista })).src;
      f.recorte = quitarlo;
      originales.set(f, original);
      pintar();
    }).finally(() => { if (!--cargando) guardar.disabled = false; });
  }

  async function subir(v, archivos, control) {
    const texto = control.nextElementSibling;
    control.disabled = true; cargando++; guardar.disabled = true;
    for (const [n, a] of archivos.entries()) {
      texto.textContent = `Subiendo ${n + 1} de ${archivos.length}…`;
      try {
        let recorte = false, lista;
        if (quitar.checked) {
          texto.textContent = `Quitando el fondo, ${n + 1} de ${archivos.length}…`;
          try { lista = await quitarFondo(a); recorte = true; } catch (e) { console.error(e); avisar('No pudimos quitar el fondo. Subimos la foto completa.'); }
        }
        lista ??= await achicar(a);
        const f = { src: (await api('admin/fotos', { method: 'POST', body: lista })).src, recorte };
        originales.set(f, a);
        v.fotos.push(f);
      } catch (e) {
        avisar(e.message);
        if (e.status === 401) break;
      }
    }
    if (!--cargando) guardar.disabled = false;
    pintar();
  }

  pintar();
  pantalla(
    h('button.enlace', { onclick: lista }, 'Volver sin guardar'),
    h('h1', null, original ? 'Editar producto' : 'Agregar producto'),
    h('form.editar', { onsubmit: (e) => {
      e.preventDefault();
      ocupado(guardar, async () => {
        const body = { ...p, nombre: nombre.value, categoria: categoria.value, precio: enteroOVacio(precio.value), talles: talles.valor(), descripcion: descripcion.value, visible: visible.checked, nuevo: nuevo.checked };
        for (const clave of ['precio', 'talles', 'visible', 'nuevo']) if (dePlanilla(p, clave)) body[clave] = p[clave];
        const conFotos = body.variantes.filter((v) => v.fotos.length);
        const nombres = conFotos.map((v) => v.color.trim().toLowerCase());
        if (conFotos.length > 1 && (nombres.includes('') || new Set(nombres).size < nombres.length)) throw new Error('Poné un nombre distinto a cada color.');
        await api(original ? `admin/productos/${p.id}` : 'admin/productos', { method: original ? 'PUT' : 'POST', body });
        avisar('Guardado. Ya se ve en la tienda.');
        await cargar();
      });
    } },
      campo('Nombre', nombre),
      h('div.dos', null, campo('Categoría', categoria), campo('Precio en pesos', precio, 'Si lo dejás vacío dice "Consultar precio".')),
      talles.elemento,
      campo('Descripción', descripcion),
      h('h2', null, 'Colores y fotos'),
      puedeQuitarFondo && h('label.interruptor', null, quitar, 'Al subir una foto, quitarle el fondo y poner el color elegido'),
      colores,
      h('button.boton.suave', { type: 'button', onclick: () => { p.variantes.push({ color: '', fondo: FONDOS[p.variantes.length % 5].id, fotos: [] }); pintar(); } }, 'Agregar otro color'),
      h('label.interruptor', null, visible, 'Mostrar en la tienda'),
      h('label.interruptor', null, nuevo, 'Mostrar en Nuevos ingresos'),
      h('div.acciones', null, guardar, original && botonEliminar(p, 'Eliminar producto'))));
}

/* ---------- cuentas ---------- */

async function cuentas() {
  let l;
  try { l = await api('admin/cuentas'); } catch (e) { return falla(e); }
  const nombre = h('input', { id: 'c-nombre', autocomplete: 'off' });
  const email = h('input', { id: 'c-email', type: 'email', required: true, autocomplete: 'off' });
  const clave = h('input', { id: 'c-clave', type: 'password', required: true, minLength: 10, autocomplete: 'new-password' });
  const boton = h('button.boton', { type: 'submit' }, 'Crear cuenta');
  pantalla(
    h('button.enlace', { onclick: lista }, 'Volver a productos'),
    h('h1', null, 'Cuentas'),
    h('p', null, 'Quien tenga una cuenta puede cargar productos, precios y fotos. Solo vos, con la cuenta principal, podés crear o quitar cuentas.'),
    h('ul.cuentas', null, h('li', null, h('div', null, h('strong', null, 'Cuenta principal'), h('span', null, yo.email))),
      l.map((c) => h('li', null, h('div', null, h('strong', null, c.nombre), h('span', null, c.email)),
        h('button.enlace', { onclick: async () => { try { await api(`admin/cuentas/${encodeURIComponent(c.email)}`, { method: 'DELETE' }); avisar('Cuenta quitada.'); cuentas(); } catch (e) { falla(e); } } }, 'Quitar')))),
    h('h2', null, 'Crear una cuenta'),
    h('form.editar', { onsubmit: (e) => { e.preventDefault(); ocupado(boton, async () => { await api('admin/cuentas', { method: 'POST', body: { nombre: nombre.value, email: email.value, clave: clave.value } }); avisar('Cuenta creada.'); cuentas(); }); } },
      campo('Nombre', nombre), campo('Correo', email), campo('Contraseña', clave, 'Al menos 10 caracteres. Pasásela a la persona, porque después no se puede ver.'), boton));
}
