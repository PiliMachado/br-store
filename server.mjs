// Servidor para probar la página en la computadora: node server.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manejar } from './lib/api.mjs';
import { storeArchivos } from './lib/store-archivos.mjs';

const raiz = fileURLToPath(new URL('.', import.meta.url));
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };

export function crearServidor({ carpeta = join(raiz, '.datos'), env = process.env, planilla } = {}) {
  const store = storeArchivos(carpeta);
  return createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) {
      const partes = [];
      for await (const p of req) partes.push(p);
      const r = await manejar(new Request(url, {
        method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(partes),
      }), { store, env, planilla, ip: req.socket.remoteAddress });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    const pedido = ['/', '/admin'].includes(url.pathname) ? '/index.html' : decodeURIComponent(url.pathname);
    try {
      const b = await readFile(join(raiz, 'public', normalize(`/${pedido}`)));
      res.writeHead(200, { 'Content-Type': tipos[extname(pedido)] ?? 'application/octet-stream' });
      res.end(b);
    } catch {
      res.writeHead(404).end('No encontrado');
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const puerto = process.env.PORT ?? 3000;
  crearServidor().listen(puerto, () => console.log(`br.store en http://localhost:${puerto}`));
}
