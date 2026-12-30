// Finds and reads the lines of text in a photo, on the device.
//
// Two neural networks from PaddleOCR (Apache-2.0) do the work, run by ONNX
// Runtime: the first marks where text is, the second reads one line at a time.
// This file is the code around them. It has no page code, so it runs in the
// worker (label-worker.js) and in tests alike.
(function (root) {
  'use strict';

  const FIND_SIZE = 1280;   // longest side, in pixels, given to the text finder
  const TEXT_AT = 0.3;      // the finder's score for "this pixel is text"
  const LINE_AT = 0.5;      // average score a whole line needs
  const GROW = 1.5;         // the finder marks the core of a line, so grow it back
  const LINE_HEIGHT = 48;   // the reader's fixed input height
  const LINE_MAX = 1600;
  const APART = 17;         // steps between two digits that are not one number

  // An image is { data: RGBA bytes, width, height }, as canvas gives it.

  function finderInput(image) {
    const scale = Math.min(FIND_SIZE / Math.max(image.width, image.height), 2);
    const width = Math.max(32, Math.round(image.width * scale / 32) * 32);
    const height = Math.max(32, Math.round(image.height * scale / 32) * 32);
    const out = new Float32Array(3 * width * height);
    const fx = image.width / width, fy = image.height / height;
    // Average the source pixels under each target pixel, so small text survives.
    const nx = Math.max(1, Math.round(fx)), ny = Math.max(1, Math.round(fy));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 0, g = 0, b = 0;
        for (let j = 0; j < ny; j++) {
          const sy = Math.min(image.height - 1, Math.floor((y + (j + 0.5) / ny) * fy));
          for (let i = 0; i < nx; i++) {
            const sx = Math.min(image.width - 1, Math.floor((x + (i + 0.5) / nx) * fx));
            const at = (sy * image.width + sx) * 4;
            r += image.data[at]; g += image.data[at + 1]; b += image.data[at + 2];
          }
        }
        const n = nx * ny * 127.5, at = y * width + x, plane = width * height;
        out[at] = b / n - 1; out[at + plane] = g / n - 1; out[at + 2 * plane] = r / n - 1;
      }
    }
    return { data: out, width, height };
  }

  // The smallest rotated rectangle around a set of points.
  function tightBox(points) {
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (list) => {
      const hull = [];
      for (const p of list) {
        while (hull.length > 1 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
        hull.push(p);
      }
      hull.pop();
      return hull;
    };
    const hull = [...half(points), ...half([...points].reverse())];
    let best = null;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      let angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      while (angle > Math.PI / 4) angle -= Math.PI / 2;   // text runs mostly across
      while (angle <= -Math.PI / 4) angle += Math.PI / 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, y] of hull) {
        const u = x * c + y * s, v = y * c - x * s;
        if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      }
      const area = (u1 - u0) * (v1 - v0);
      if (!best || area < best.area) best = { area, angle, u: (u0 + u1) / 2, v: (v0 + v1) / 2, w: u1 - u0, h: v1 - v0 };
    }
    return best;
  }

  // Groups the marked pixels into lines, as rotated boxes in photo pixels.
  function lines(map, width, height, image) {
    const seen = new Uint8Array(width * height), found = [];
    const stack = new Int32Array(width * height);
    for (let start = 0; start < seen.length; start++) {
      if (seen[start] || map[start] <= TEXT_AT) continue;
      let top = 0, total = 0, count = 0;
      const edge = [];
      stack[top++] = start; seen[start] = 1;
      while (top) {
        const at = stack[--top], x = at % width, y = (at - x) / width;
        total += map[at]; count++;
        let inside = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) { inside = false; continue; }
          const next = ny * width + nx;
          if (map[next] <= TEXT_AT) { inside = false; continue; }
          if (!seen[next]) { seen[next] = 1; stack[top++] = next; }
        }
        if (!inside) edge.push([x, y], [x + 1, y + 1], [x + 1, y], [x, y + 1]);
      }
      if (count < 12 || total / count < LINE_AT) continue;
      const box = tightBox(edge);
      const grow = box.w * box.h * GROW / (2 * (box.w + box.h));
      const w = box.w + 2 * grow, h = box.h + 2 * grow;
      if (h < 5 || w < 5) continue;
      const c = Math.cos(box.angle), s = Math.sin(box.angle);
      const fx = image.width / width, fy = image.height / height;
      const corner = (du, dv) => {
        const u = box.u + du * w / 2, v = box.v + dv * h / 2;
        return [(u * c - v * s) * fx, (u * s + v * c) * fy];
      };
      found.push([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]);
    }
    return found;
  }

  // Cuts one line out of the photo, straightened, at the reader's height.
  function lineInput(image, box) {
    const [a, b, , d] = box;
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]), h = Math.hypot(d[0] - a[0], d[1] - a[1]);
    const width = Math.min(LINE_MAX, Math.max(48, Math.ceil(w / h * LINE_HEIGHT / 8) * 8));
    const plane = width * LINE_HEIGHT, out = new Float32Array(3 * plane);
    const used = Math.min(width, Math.round(w / h * LINE_HEIGHT));
    const n = Math.min(4, Math.max(1, Math.round(h / LINE_HEIGHT)));
    for (let y = 0; y < LINE_HEIGHT; y++) {
      for (let x = 0; x < used; x++) {
        let r = 0, g = 0, bl = 0;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const p = (x + (i + 0.5) / n) / used, q = (y + (j + 0.5) / n) / LINE_HEIGHT;
          const sx = Math.min(image.width - 1.001, Math.max(0, a[0] + (b[0] - a[0]) * p + (d[0] - a[0]) * q - 0.5));
          const sy = Math.min(image.height - 1.001, Math.max(0, a[1] + (b[1] - a[1]) * p + (d[1] - a[1]) * q - 0.5));
          const x0 = sx | 0, y0 = sy | 0, tx = sx - x0, ty = sy - y0;
          const at = (y0 * image.width + x0) * 4, below = at + image.width * 4, D = image.data;
          const mix = (k) => (D[at + k] * (1 - tx) + D[at + 4 + k] * tx) * (1 - ty) + (D[below + k] * (1 - tx) + D[below + 4 + k] * tx) * ty;
          r += mix(0); g += mix(1); bl += mix(2);
        }
        const k = y * width + x, m = n * n * 127.5;
        out[k] = bl / m - 1; out[k + plane] = g / m - 1; out[k + 2 * plane] = r / m - 1;
      }
    }
    return { data: out, width, used };
  }

  // Turns the reader's scores into text. `allowed` lists the class numbers this
  // reader may use; the rest of its alphabet can only be a misreading here.
  function decode(scores, steps, classes, alphabet, allowed) {
    let text = '', sum = 0, count = 0, last = 0;
    const at = [];
    for (let t = 0; t < steps; t++) {
      const row = t * classes;
      let best = 0, high = scores[row];
      for (const k of allowed) if (scores[row + k] > high) { high = scores[row + k]; best = k; }
      if (best && best !== last) { text += alphabet[best]; at.push(t); sum += high; count++; }
      last = best;
    }
    return { text, score: count ? sum / count : 0, at };
  }

  // The number reader: a small network that sees only numbers in a line and
  // passes over the words. It knows ٠-٩, 0-9, the decimal point or comma and
  // the percent sign, one step for every two pixels.
  const SIGNS = ['', ...'٠١٢٣٤٥٦٧٨٩0123456789.%'];
  // A digit read in the other script than the rest of its number is the one
  // that looks like it.
  const AS_EASTERN = { 0: '٥', 1: '١', 7: '٦', 9: '٩' }, AS_WESTERN = { '٥': '0', '١': '1', '٦': '7', '٩': '9' };

  // The line in grey. Each column is judged against those around it, so that a
  // shadow or glare along the line evens out.
  const AROUND = 48;
  function numberInput({ data, width, used }) {
    const plane = width * LINE_HEIGHT, grey = new Float32Array(plane), sum = [0], squares = [0];
    for (let x = 0; x < used; x++) {
      let total = 0, square = 0;
      for (let y = 0; y < LINE_HEIGHT; y++) {
        const k = y * width + x;
        const v = grey[k] = (0.114 * data[k] + 0.587 * data[k + plane] + 0.299 * data[k + 2 * plane] + 1) * 127.5;
        total += v; square += v * v;
      }
      sum.push(sum[x] + total / LINE_HEIGHT); squares.push(squares[x] + square / LINE_HEIGHT);
    }
    const spread = (from, to) => {
      const mean = (sum[to] - sum[from]) / (to - from);
      return { mean, by: Math.sqrt(Math.max(0, (squares[to] - squares[from]) / (to - from) - mean * mean)) };
    };
    const whole = spread(0, used).by;
    for (let x = 0; x < used; x++) {
      const { mean, by } = spread(Math.max(0, x - AROUND), Math.min(used, x + AROUND + 1)), range = 1.6 * Math.max(by, whole * 0.35, 4);
      for (let y = 0; y < LINE_HEIGHT; y++) { const k = y * width + x; grey[k] = Math.max(-1.8, Math.min(1.8, (grey[k] - mean) / range)); }
    }
    return grey;
  }

  // The numbers of a line: [{ text, percent, eastern, start, end, score }], with
  // start and end as parts of the line's width.
  async function readNumbers(ort, session, input) {
    const result = await run(ort, session, numberInput(input), [1, 1, LINE_HEIGHT, input.width]);
    const [, steps, classes] = result.dims, scores = result.data, marks = [];
    let last = 0;
    for (let t = 0; t < Math.min(steps, Math.ceil(input.used / 2)); t++) {
      const row = t * classes;
      let best = 0;
      for (let k = 1; k < classes; k++) if (scores[row + k] > scores[row + best]) best = k;
      if (best) {
        const score = scores[row + best], mark = marks[marks.length - 1];
        if (best !== last) marks.push({ sign: best, from: t, to: t, score }); else { mark.to = t; mark.score = Math.max(mark.score, score); }
      }
      last = best;
    }
    const groups = [];
    for (const mark of marks) {
      const group = groups[groups.length - 1];
      if (group && mark.from - group[group.length - 1].to < APART) group.push(mark); else groups.push([mark]);
    }
    const numbers = [];
    for (const group of groups) {
      const parts = [[]];
      for (const mark of group) if (SIGNS[mark.sign] === '%') parts.push([]); else parts[parts.length - 1].push(mark);
      const percent = parts.length > 1;
      for (const part of parts) {
        while (part.length && SIGNS[part[0].sign] === '.') part.shift();
        while (part.length && SIGNS[part[part.length - 1].sign] === '.') part.pop();
        if (!part.length) continue;
        const east = part.reduce((sum, { sign, score }) => sum + (sign <= 10 ? score : sign <= 20 ? -score : 0), 0) > 0;
        numbers.push({
          text: part.map(({ sign }) => (sign > 20 ? '.' : (sign <= 10) === east ? SIGNS[sign]
            : (east ? AS_EASTERN : AS_WESTERN)[SIGNS[sign]] || SIGNS[(sign - 1) % 10 + (east ? 1 : 11)])).join(''),
          percent, eastern: east, score: Math.min(...part.map((mark) => mark.score)),
          start: part[0].from * 2 / input.used, end: (part[part.length - 1].to + 1) * 2 / input.used,
        });
      }
    }
    return numbers;
  }

  async function run(ort, session, data, dims) {
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', data, dims) });
    return result[session.outputNames[0]];
  }

  async function readLine(ort, { session, alphabet, allowed }, input) {
    const scores = await run(ort, session, input.data, [1, 3, LINE_HEIGHT, input.width]);
    const line = decode(scores.data, scores.dims[1], scores.dims[2], alphabet, allowed);
    line.at = line.at.map((t) => (t + 0.5) / scores.dims[1] * input.width / input.used);
    return line;
  }

  // readers: [{ session, alphabet, allowed, numbers }]. Gives each line's box and
  // its text according to every reader. The Arabic reader, the one with `numbers`,
  // gives its letters in the order they stand on the pack, left to right, with
  // their places (`at`) and the numbers of the line.
  async function read(ort, finder, readers, image, onProgress) {
    const input = finderInput(image);
    const map = await run(ort, finder, input.data, [1, 3, input.height, input.width]);
    const boxes = lines(map.data, input.width, input.height, image);
    const result = [];
    for (const box of boxes) {
      const line = lineInput(image, box), texts = [];
      for (const reader of readers) {
        const { text, score, at } = await readLine(ort, reader, line);
        texts.push(reader.numbers ? { text, score, at, numbers: await readNumbers(ort, reader.numbers, line) } : { text, score });
      }
      result.push({ box, texts });
      if (onProgress) onProgress(result.length / boxes.length);
    }
    return result;
  }

  // Looks for numbers in the given strips, for rows where none was found: a lone
  // ٠ is a dot too small for the text finder. Gives one line for each number.
  async function readStrips(ort, session, image, strips) {
    const result = [];
    for (const [a, b, c, d] of strips) {
      const w = Math.hypot(b[0] - a[0], b[1] - a[1]), h = Math.hypot(d[0] - a[0], d[1] - a[1]);
      if (w < h * 0.5) continue;
      for (const number of await readNumbers(ort, session, lineInput(image, [a, b, c, d]))) {
        const along = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], pad = h * 0.3 / w;
        const from = Math.max(0, number.start - pad), to = Math.min(1, number.end + pad);
        const box = [along(a, b, from), along(a, b, to), along(d, c, to), along(d, c, from)];
        result.push({ box, texts: [{ text: '', score: 0 }, { text: '', score: 0, at: [], numbers: [{ ...number, start: 0, end: 1 }] }] });
      }
    }
    return result;
  }

  // The reader's classes are: blank, the characters of its list, then a space.
  function alphabetOf(list) {
    return ['', ...list.replace(/\r/g, '').replace(/\n$/, '').split('\n'), ' '];
  }

  function allow(alphabet, pattern) {
    const list = [];
    alphabet.forEach((letter, k) => { if (k && pattern.test(letter)) list.push(k); });
    return list;
  }

  // What the Arabic reader may use, out of the marks and scripts it knows.
  const ARABIC = /^[ -~،٪٫٬\u0621-\u063a\u0641-\u064a٠-٩]$/;

  root.LabelOcr = { read, readStrips, alphabetOf, allow, ARABIC };
})(typeof self !== 'undefined' ? self : globalThis);
