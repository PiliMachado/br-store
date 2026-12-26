// Guarda los datos en una carpeta. Se usa en la computadora y en las pruebas.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';

const version = (t) => createHash('sha1').update(t).digest('hex');

export function storeArchivos(carpeta) {
  const ruta = (llave) => join(carpeta, `${llave.replaceAll('/', '_')}.json`);
  const crudo = async (r) => { try { return await readFile(r); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  let cola = Promise.resolve(); // un guardado por vez
  const enFila = (f) => (cola = cola.then(f, f));
  return {
    async leer(llave) {
      const t = await crudo(ruta(llave));
      return t && { valor: JSON.parse(t), version: version(t) };
    },
    guardar: (llave, valor, esperada) => enFila(async () => {
      if (esperada !== undefined) {
        const t = await crudo(ruta(llave));
        if ((t ? version(t) : null) !== esperada) return false;
      }
      await mkdir(carpeta, { recursive: true });
      const temporal = `${ruta(llave)}.${randomUUID()}`;
      await writeFile(temporal, JSON.stringify(valor));
      await rename(temporal, ruta(llave));
      return true;
    }),
    borrar: (llave) => rm(ruta(llave), { force: true }),
    async leerFoto(id) { const b = await crudo(join(carpeta, 'fotos', id)); return b && new Uint8Array(b).buffer; },
    async guardarFoto(id, b) { await mkdir(join(carpeta, 'fotos'), { recursive: true }); await writeFile(join(carpeta, 'fotos', id), b); },
  };
}
