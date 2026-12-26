import { CON_SERVIDOR } from './config.js';

const app = document.querySelector('#app');
const esAdmin = () => CON_SERVIDOR && (location.hash === '#admin' || /\/admin\/?$/.test(location.pathname));
let vista;

async function mostrar() {
  const nueva = esAdmin() ? 'admin' : 'tienda';
  if (nueva === vista) return;
  vista = nueva;
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  document.documentElement.dataset.vista = nueva;
  const modulo = await import(nueva === 'admin' ? './admin.js' : './tienda.js');
  if (vista === nueva) await modulo.iniciar(app);
}
addEventListener('hashchange', mostrar);
mostrar();
