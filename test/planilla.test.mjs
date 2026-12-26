import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearServidor } from '../server.mjs';
import { enlaceCsv, leerPlanilla } from '../public/planilla.js';

const CSV = 'br.store: precios y talles,,,,,,,,\r\nFotos,Producto,Precio ($),Talles,¿Mostrar en la página?,¿Nuevo ingreso?,Comentarios,Código\r\n'
  + ',Remera,"1.290","S, M, L",Sí,No,"dice ""hola"",\nchau",ejemplo\r\n,Body,$ 990,,,Sí,,body-un-hombro\r\n,Nike,a definir,38;39,no,,,nike-air\r\n,Sin código,500,,,,,\r\n';

test('lee la planilla y deja afuera lo vacío o mal escrito', () => {
  assert.deepEqual(leerPlanilla(CSV), {
    ejemplo: { precio: 1290, talles: ['S', 'M', 'L'], visible: true, nuevo: false },
    'body-un-hombro': { precio: 990, nuevo: true },
    'nike-air': { talles: ['38', '39'], visible: false },
  });
  const precio = (t) => leerPlanilla(`Precio,Código\n"${t}",x`).x.precio;
  assert.deepEqual(['1290', '1,290', '1.290,00', '$ 1290.50', '0', '-5', ''].map(precio), [1290, 1290, 1290, 1290, undefined, undefined, undefined]);
  assert.throws(() => leerPlanilla('<html>Iniciá sesión</html>'));
});

test('arma el enlace de descarga', () => {
  assert.equal(enlaceCsv('https://docs.google.com/spreadsheets/d/AbC-1/edit?usp=sharing#gid=7'), 'https://docs.google.com/spreadsheets/d/AbC-1/export?format=csv&gid=7');
  assert.equal(enlaceCsv('https://docs.google.com/spreadsheets/d/e/2PACX-1/pubhtml'), 'https://docs.google.com/spreadsheets/d/e/2PACX-1/pub?output=csv');
  assert.equal(enlaceCsv('https://otro.com/spreadsheets/d/AbC/edit'), null);
});

test('la tienda usa la planilla y, si Google falla, la última copia', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'br-'));
  const probar = async (enlace, traer) => {
    const srv = crearServidor({ carpeta, env: {}, planilla: { enlace, traer } });
    await new Promise((ok) => srv.listen(0, ok));
    try { return (await (await fetch(`http://localhost:${srv.address().port}/api/productos`)).json()).productos; } finally { srv.close(); }
  };
  const caida = async () => { throw new Error('caída de prueba'); };
  const ver = (l) => [l.find((p) => p.id === 'body-un-hombro').precio, l.some((p) => p.id === 'nike-air')];
  try {
    assert.deepEqual(ver(await probar('a', async () => leerPlanilla(CSV))), [990, false]);
    assert.deepEqual(ver(await probar('b', caida)), [null, true]);
    assert.deepEqual(ver(await probar('a', caida)), [990, false]);
  } finally { await rm(carpeta, { recursive: true }); }
});
