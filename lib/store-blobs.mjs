// Guarda los datos y las fotos en Netlify Blobs.
import { getStore } from '@netlify/blobs';

export function storeBlobs() {
  const datos = getStore({ name: 'br-datos', consistency: 'strong' });
  const fotos = getStore({ name: 'br-fotos', consistency: 'strong' });
  return {
    async leer(llave) {
      const r = await datos.getWithMetadata(llave, { type: 'json' });
      return r && { valor: r.data, version: r.etag };
    },
    // version: undefined = pisar; null = solo si no existe; etag = solo si no cambió.
    async guardar(llave, valor, version) {
      const opciones = version === undefined ? {} : version === null ? { onlyIfNew: true } : { onlyIfMatch: version };
      const { modified } = await datos.setJSON(llave, valor, opciones);
      return modified !== false;
    },
    borrar: (llave) => datos.delete(llave),
    leerFoto: (id) => fotos.get(id, { type: 'arrayBuffer' }),
    guardarFoto: (id, b) => fotos.set(id, new Blob([b])),
  };
}
