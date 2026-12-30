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
  const FAINT_POINT = 0.02;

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
  function decode(scores, steps, classes, alphabet, allowed, arabic) {
    let text = '', sum = 0, count = 0, last = 0, point = 0;
    const at = [];
    const digit = /[٠-٩]/, points = arabic ? allowed.filter((k) => /[.,،٫٬]/.test(alphabet[k])) : [];
    for (let t = 0; t < steps; t++) {
      const row = t * classes;
      let best = 0, high = scores[row];
      for (const k of allowed) if (scores[row + k] > high) { high = scores[row + k]; best = k; }
      for (const k of points) point = Math.max(point, scores[row + k]);
      if (best && best !== last) {
        // The Arabic decimal comma is small and easily passed over; a faint
        // trace of one between two digits is enough.
        if (point > FAINT_POINT && digit.test(alphabet[best]) && digit.test(text.slice(-1))) { text += '٫'; at.push(t - 0.5); }
        text += alphabet[best]; at.push(t); sum += high; count++;
        point = 0;
      }
      last = best;
    }
    return { text, score: count ? sum / count : 0, at };
  }

  // Where the numbers are in a line of Arabic, as parts of its width. Digits
  // beside Arabic words are often misread, 0 as ٥ above all, so read() looks at
  // each number again on its own. `at` holds the place of every letter. Where a
  // unit is read with no number, the gap beside it is looked at.
  function numberPlaces(text, at, height) {
    const places = [], letters = [...text];
    if ((text.match(/[\u0621-\u064a]/g) || []).length < 2) return places;
    const edge = (i, j) => (j < 0 ? at[i] - height * 0.5 : j >= at.length ? at[i] + height * 0.5 : (at[i] + at[j]) / 2);
    for (const run of text.matchAll(/(?:(?<![\u0621-\u064a])و ?[.,٫،] ?)?[\d٠-٩](?:(?:[\d٠-٩.,٫،]| (?=[٠-٩]))*[\d٠-٩])?(?:[.,٫،] ?و(?![\u0621-\u064a]))?/g)) {
      const from = run.index, to = from + run[0].length;
      places.push({ from, to, start: edge(from, from - 1), end: edge(to - 1, to) });
    }
    if (!places.length) {
      let i = -1, j = 0, widest = height * 0.9;
      const marks = letters.map((letter, k) => (letter === ' ' ? -1 : k)).filter((k) => k >= 0);
      for (let k = 1; k < marks.length; k++) {
        const gap = at[marks[k]] - at[marks[k - 1]];
        if (gap > widest) { widest = gap; i = marks[k - 1]; j = marks[k]; }
      }
      if (i < 0) {
        const unit = text.match(/^[^\u0621-\u064a]*(?:مارغلم|مارجلم|مغلم|مجلم|مارغ|مارج|مغ|مج|غم|لم|غ)(?![\u0621-\u064a]{2})/);
        i = unit ? unit[0].length - 1 : -1;
        j = marks.find((k) => k > i);
      }
      const start = i < 0 ? 0 : at[i] + height * 0.2, end = j !== undefined ? at[j] - height * 0.2 : start;
      if (end - start > height * 0.3) places.push({ from: i + 1, to: j, start, end });
    }
    return places.slice(0, 3);
  }

  async function run(ort, session, data, dims) {
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', data, dims) });
    return result[session.outputNames[0]];
  }

  async function readLine(ort, { session, alphabet, allowed, arabic }, input) {
    const scores = await run(ort, session, input.data, [1, 3, LINE_HEIGHT, input.width]);
    const line = decode(scores.data, scores.dims[1], scores.dims[2], alphabet, allowed, arabic);
    line.at = line.at.map((t) => (t + 0.5) / scores.dims[1] * input.width / input.used);
    return line;
  }

  // readers: [{ session, alphabet, allowed, arabic }]. Gives each line's box and
  // its text according to every reader. The Arabic reader's letters are in the
  // order they stand on the pack, left to right; `numbers` holds the second look.
  async function read(ort, finder, readers, image, onProgress) {
    const input = finderInput(image);
    const map = await run(ort, finder, input.data, [1, 3, input.height, input.width]);
    const boxes = lines(map.data, input.width, input.height, image);
    const result = [];
    for (const box of boxes) {
      const [a, b, , d] = box, line = lineInput(image, box), texts = [];
      for (const reader of readers) {
        const { text, score, at } = await readLine(ort, reader, line), said = { text, score };
        if (reader.arabic) {
          const height = Math.hypot(d[0] - a[0], d[1] - a[1]) / Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
          said.numbers = [];
          for (const { from, to, start, end } of numberPlaces(text, at, height)) {
            const along = (p) => { const q = Math.min(1, Math.max(0, p)); return [q * (b[0] - a[0]), q * (b[1] - a[1])]; };
            const [s, e] = [along(start), along(end)];
            const part = lineInput(image, [[a[0] + s[0], a[1] + s[1]], [a[0] + e[0], a[1] + e[1]], null, [d[0] + s[0], d[1] + s[1]]]);
            const reads = [];
            for (const again of readers) { const r = await readLine(ort, again, part); reads.push({ text: r.text, score: r.score }); }
            said.numbers.push({ from, to, reads });
          }
        }
        texts.push(said);
      }
      result.push({ box, texts });
      if (onProgress) onProgress(result.length / boxes.length);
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

  root.LabelOcr = { read, alphabetOf, allow, ARABIC };
})(typeof self !== 'undefined' ? self : globalThis);
