// Reads a nutrition label photo off the page's main thread, on the device: the
// photo is not sent anywhere. The page posts an image; this posts back progress
// and then the numbers. scan() is shared with the tests.
(function (root) {
  'use strict';

  const OUTPUT_MAX = 2400; // longest side of the straightened label

  // Cuts a rotated region out of the photo and turns it upright.
  function cut(image, { x, y, w, h, angle }) {
    const scale = Math.min(1, OUTPUT_MAX / Math.max(w, h));
    const width = Math.max(32, Math.round(w * scale)), height = Math.max(32, Math.round(h * scale));
    const out = new Uint8ClampedArray(width * height * 4).fill(255);
    const c = Math.cos(angle), s = Math.sin(angle), from = image.data;
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / scale - w / 2, v = (j + 0.5) / scale - h / 2;
      const sx = x + u * c - v * s - 0.5, sy = y + u * s + v * c - 0.5;
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      if (x0 < 0 || y0 < 0 || x0 >= image.width - 1 || y0 >= image.height - 1) continue;
      const tx = sx - x0, ty = sy - y0, a = (y0 * image.width + x0) * 4, b = a + image.width * 4, at = (j * width + i) * 4;
      for (let k = 0; k < 3; k++) {
        out[at + k] = (from[a + k] * (1 - tx) + from[a + 4 + k] * tx) * (1 - ty) + (from[b + k] * (1 - tx) + from[b + 4 + k] * tx) * ty;
      }
    }
    return { data: out, width, height };
  }

  // Turns the photo by quarter turns, clockwise.
  function turn(image, quarters) {
    const { width: w, height: h } = image, flat = quarters % 2 === 0;
    const from = new Uint32Array(image.data.buffer, image.data.byteOffset, w * h), out = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = quarters === 1 ? x * h + (h - 1 - y) : quarters === 2 ? (h - 1 - y) * w + (w - 1 - x) : (w - 1 - x) * h + y;
      out[at] = from[y * w + x];
    }
    return { data: new Uint8ClampedArray(out.buffer), width: flat ? w : h, height: flat ? h : w };
  }

  // A first look at the whole photo finds the label; a second, closer look at
  // that part reads it. Small print needs the second look.
  async function scan(ort, models, image, onProgress = () => {}) {
    const look = (picture, from, to) => root.LabelOcr.read(ort, models.finder, models.readers, picture,
      (part) => onProgress(from + (to - from) * part));
    const numbers = models.readers.map((reader) => reader.numbers).find(Boolean);
    // Reads the lines, then looks again at the rows that have a name and no number.
    const parse = async (lines, picture) => {
      const result = root.LabelParse.parse(lines);
      if (!numbers || !result.missing || !result.missing.length) return result;
      const more = await root.LabelOcr.readStrips(ort, numbers, picture, result.missing);
      return more.length ? root.LabelParse.parse([...lines, ...more]) : result;
    };
    const sure = (result) => Object.keys(result.values).length - result.check.length / 2;

    let picture = image, first = await look(image, 0.05, 0.4), place = root.LabelParse.locate(first);
    if (!place && first.length) {
      // No label words: the photo may be sideways or upside down.
      const side = ([a, b, , d]) => Math.hypot(d[0] - a[0], d[1] - a[1]) > 1.5 * Math.hypot(b[0] - a[0], b[1] - a[1]);
      const turns = first.filter((line) => side(line.box)).length > first.length / 2 ? [1, 3] : [2];
      for (const quarters of turns) {
        const turned = turn(image, quarters), lines = await look(turned, 0.4, 0.4), found = root.LabelParse.locate(lines);
        if (found) { picture = turned; first = lines; place = found; break; }
      }
    }
    const whole = await parse(first, picture);
    if (!place) return whole;
    const label = cut(picture, place), near = await parse(await look(label, 0.4, 1), label);
    return sure(near) >= sure(whole) ? merge(near, whole) : merge(whole, near);
  }

  // Two looks at one label: what only one of them saw, or what they read
  // differently, is kept but marked for a check.
  function merge(best, other) {
    const values = { ...other.values, ...best.values }, check = new Set(best.check);
    for (const name of Object.keys(values)) {
      if (best.values[name] === other.values[name]) continue;
      if (check.has(name) && name in other.values && !other.check.includes(name)) values[name] = other.values[name];
      check.add(name);
    }
    return { values, check: [...check] };
  }

  root.LabelScan = { scan };

  if (typeof importScripts !== 'function') return;

  /* ---------- In the browser ---------- */

  const RUNTIME = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  importScripts(RUNTIME + 'ort.wasm.min.js', 'label-ocr.js', 'label-parse.js');
  root.ort.env.wasm.wasmPaths = RUNTIME;
  root.ort.env.wasm.numThreads = 1; // more need headers GitHub Pages cannot send

  const STORE = 'nutri-reader-3'; // raise the number when a file in models/ changes
  const FILES = { 'models/find.onnx': 1780590, 'models/latin.onnx': 12107336, 'models/latin.txt': 188, 'models/arabic.onnx': 7998947, 'models/arabic.txt': 2369, 'models/numbers.onnx': 2399005 };

  // The files are kept on the device after the first use, so they download once.
  async function get(path, onBytes) {
    const store = root.caches ? await root.caches.open(STORE).catch(() => null) : null;
    const kept = store && await store.match(path);
    if (kept) return new Uint8Array(await kept.arrayBuffer());
    const reply = await fetch(path);
    if (!reply.ok) throw new Error(path + ' ' + reply.status);
    const parts = [], body = reply.body.getReader();
    for (;;) {
      const { done, value } = await body.read();
      if (done) break;
      parts.push(value);
      onBytes(value.length);
    }
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    if (store) await store.put(path, new Response(bytes)).catch(() => {});
    return bytes;
  }

  async function load(onProgress) {
    const total = Object.values(FILES).reduce((sum, size) => sum + size);
    let done = 0;
    const [find, latin, latinList, arabic, arabicList, numbers] = await Promise.all(Object.keys(FILES).map((path) => get(path, (n) => onProgress((done += n) / total))));
    const session = (bytes) => root.ort.InferenceSession.create(bytes, { logSeverityLevel: 3 });
    const reader = async (bytes, list, letters, more) => {
      const alphabet = root.LabelOcr.alphabetOf(new TextDecoder().decode(list));
      return { session: await session(bytes), alphabet, allowed: root.LabelOcr.allow(alphabet, letters), ...more };
    };
    return { finder: await session(find), readers: [await reader(latin, latinList, /./), await reader(arabic, arabicList, root.LabelOcr.ARABIC, { numbers: await session(numbers) })] };
  }

  root.onmessage = async ({ data }) => {
    let step = 'load';
    try {
      const models = await load((progress) => root.postMessage({ step, progress }));
      step = 'read';
      const result = await scan(root.ort, models, data, (progress) => root.postMessage({ step, progress }));
      root.postMessage({ result });
    } catch (error) {
      root.postMessage({ failed: step, message: String(error && error.message) });
    }
  };
})(typeof self !== 'undefined' ? self : globalThis);
