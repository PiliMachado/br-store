// Prepara las fotos en el teléfono o la computadora antes de subirlas.
const ANCHO = 960, ALTO = 1200; // mismo formato que las fotos del catálogo
const LADO = 320; // tamaño con el que trabaja el modelo

export const puedeQuitarFondo = typeof WebAssembly === 'object' && !window.BR_DEMO;

async function abrir(archivo) {
  try { return await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch { throw new Error('No pudimos abrir esa foto. Probá con un JPG o PNG.'); }
}
function lienzo(w, a) {
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(a);
  return c;
}
async function exportar(c, transparente) {
  const pedir = (t) => new Promise((ok) => c.toBlob(ok, t, 0.85));
  const b = await pedir('image/webp');
  if (b?.type === 'image/webp') return b;
  return pedir(transparente ? 'image/png' : 'image/jpeg'); // Safari no exporta WebP
}

export async function achicar(archivo) {
  const im = await abrir(archivo);
  const k = Math.min(1, 1400 / Math.max(im.width, im.height));
  const c = lienzo(im.width * k, im.height * k);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return exportar(c, false);
}

let sesion;
async function modelo() {
  const ort = await import('./vendor/ort.wasm.min.mjs');
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
  sesion ??= ort.InferenceSession.create(new URL('./vendor/fondo.onnx', import.meta.url).href).catch((e) => { sesion = null; throw e; });
  return [ort, await sesion];
}

export async function quitarFondo(archivo) {
  const [ort, s] = await modelo();
  const im = await abrir(archivo);
  const k = Math.min(1, 1400 / Math.max(im.width, im.height));
  const w = Math.round(im.width * k), a = Math.round(im.height * k);

  const chico = lienzo(LADO, LADO), cx = chico.getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(im, 0, 0, LADO, LADO);
  const px = cx.getImageData(0, 0, LADO, LADO), n = LADO * LADO, t = new Float32Array(3 * n);
  const media = [0.485, 0.456, 0.406], desvio = [0.229, 0.224, 0.225];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) t[c * n + i] = (px.data[i * 4 + c] / 255 - media[c]) / desvio[c];
  const m = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, LADO, LADO]) }))[s.outputNames[0]].data;

  let min = Infinity, max = -Infinity;
  for (let i = 0; i < n; i++) { min = Math.min(min, m[i]); max = Math.max(max, m[i]); }
  for (let i = 0; i < n; i++) px.data[i * 4 + 3] = 255 * (m[i] - min) / (max - min || 1);
  cx.putImageData(px, 0, 0);

  // La máscara se agranda, se le afirma el borde y se aplica a la foto grande.
  const mascara = lienzo(w, a), mx = mascara.getContext('2d', { willReadFrequently: true });
  mx.imageSmoothingQuality = 'high';
  mx.drawImage(chico, 0, 0, w, a);
  const grande = lienzo(w, a), gx = grande.getContext('2d', { willReadFrequently: true });
  gx.drawImage(im, 0, 0, w, a);
  const g = gx.getImageData(0, 0, w, a), mm = mx.getImageData(0, 0, w, a).data;
  let x0 = w, y0 = a, x1 = 0, y1 = 0;
  for (let y = 0; y < a; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4 + 3;
    const v = Math.min(1, Math.max(0, (mm[i] / 255 - 0.3) / 0.4));
    g.data[i] = 255 * v * v * (3 - 2 * v);
    if (g.data[i] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  }
  if ((x1 - x0) * (y1 - y0) < w * a * 0.02) throw new Error('No se encontró el producto en la foto.');
  gx.putImageData(g, 0, 0);

  // Se centra con aire alrededor. Si la foto cortaba la prenda, queda apoyada en ese borde.
  const e = 6, cw = x1 - x0, ch = y1 - y0;
  const corta = { abajo: y1 >= a - e, izq: x0 <= e, der: x1 >= w - e };
  const z = Math.min((ANCHO * (corta.izq || corta.der ? 1 : 0.88)) / cw, (ALTO * (corta.abajo ? 0.95 : 0.9)) / ch);
  const X = corta.izq && !corta.der ? 0 : corta.der && !corta.izq ? ANCHO - cw * z : (ANCHO - cw * z) / 2;
  const Y = corta.abajo ? ALTO - ch * z : (ALTO - ch * z) / 2;
  const f = lienzo(ANCHO, ALTO), fx = f.getContext('2d');
  fx.imageSmoothingQuality = 'high';
  fx.drawImage(grande, x0, y0, cw, ch, X, Y, cw * z, ch * z);
  return exportar(f, true);
}
