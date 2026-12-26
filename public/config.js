// Datos de la tienda que se pueden cambiar a mano.
export const WHATSAPP = '59892884764'; // 092 884 764, en formato internacional
export const WHATSAPP_VISIBLE = '092 884 764';
export const FONDOS = [
  { id: 'lavanda', nombre: 'Lavanda' },
  { id: 'vainilla', nombre: 'Vainilla' },
  { id: 'rosa', nombre: 'Rosa' },
  { id: 'malva', nombre: 'Malva' },
  { id: 'oliva', nombre: 'Oliva' },
  { id: 'blanco', nombre: 'Blanco' },
];
// GitHub Pages no corre servidores: ahí la tienda usa el catálogo fijo y no hay administración.
export const CON_SERVIDOR = !location.hostname.endsWith('.github.io');
