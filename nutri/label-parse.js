// Turns the lines of text read from a nutrition label (label-ocr.js) into the
// numbers of the form. A number that was not read with its unit, or that does
// not fit the others, is left out or marked for a check: a wrong number that
// looks right is worse than an empty box.
(function (root) {
  'use strict';

  // The rows of a label. The order matters: the first match wins.
  const ROWS = [
    ['skip', /\btrans|calcium|\biron\b|potass|vitamin|caffeine|cholest|unsat|poly|mono|متحول|كوليست|كولست|كالسيوم|حديد|بوتاسيوم|فيتامين|كافيين|غير مشبع/i],
    ['added', /add|\bwithin|in[ce]l?ud|مضاف|تتضمن|يتضمن/i],
    ['saturated', /satur|urated|saturabed|\bsat\W{0,2}fat|مشبع/i],
    ['fromFat', /from\s*fat|من الدهون/i],
    ['fat', /tot\w{0,3}\s*f[ao]|\bf[ao]t(?![a-z])|الدهون|دهون/i],
    ['sodium', /sod[il]u|odium|صوديوم/i],
    ['salt', /\bsalt\b|(^|\s)ملح/i],
    ['carbs', /carb|cabohy|كربو|كاربو/i],
    ['sugars', /sug[ae][rn]|سكر/i],
    ['fiber', /fib[er]|[أا]لياف/i],
    ['protein', /pro[tb][ea]i?n|بروتين/i],
  ];
  const NOTE = /daily|based|\bdiet\b|advice|contribut|nutrient|calorie\w* a\b|ingredient|contains|2[,.]?000|يومي|نظام|المكونات/i;
  const WORDS = /fat|sodium|protein|carb|sugars?|fib[er]{2}|cholest|دهون|صوديوم|بروتين|كربو|سكر|[أا]لياف|كوليست/gi;

  function clean(text) {
    return text
      .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
      .replace(/٪/g, '%')
      .replace(/(\d)\s?[٫،,]\s?(\d{1,2})(?!\d)/g, '$1.$2')
      .replace(/(\d)\s?\.\s?(\d)/g, '$1.$2')
      .replace(/(^|[^\w.])[oO]\s?(?=m?g(?![a-z]{2}))/g, '$10 ')
      .replace(/(^|[^\w.])S\s?(?=m?g(?![a-z]{2}))/g, '$15 ')
      .replace(/ملغم|ملجم|ملغ|مجم|مغ/g, 'mg')
      .replace(/(\d)\s*(غرام|جرام|غم|جم|غ|ج)/g, '$1 g')
      .replace(/(\d)\s*مل(?![\u0600-\u06ff])/g, '$1 ml');
  }

  // Numbers written with g or mg. Percentages never count.
  function amounts(text) {
    return [...text.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(mg|mq|gm|g|q)(?![a-z]{3})/gi)]
      .map((m) => ({ value: Number(m[1]), unit: /^m/i.test(m[2]) ? 'mg' : 'g', sure: true }));
  }

  // The whole text is one number, with no unit.
  function plain(text) {
    const m = text.match(/^\W*(\d+(?:\.\d+)?)\W*$/);
    return m && !/%/.test(text) ? m[1] : null;
  }

  function rowOf(text) {
    if (NOTE.test(text)) return null;
    const row = ROWS.find(([, pattern]) => pattern.test(text));
    return row ? row[0] : null;
  }

  function measure({ box, texts }) {
    const [a, b, c, d] = box;
    return {
      texts: texts.map((t) => clean(typeof t === 'string' ? t : t.text)),
      x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2,
      left: Math.min(a[0], d[0]), right: Math.max(b[0], c[0]),
      w: Math.hypot(b[0] - a[0], b[1] - a[1]), h: Math.hypot(d[0] - a[0], d[1] - a[1]),
      slope: (b[1] - a[1]) / Math.max(1, b[0] - a[0]),
    };
  }

  // Printed rows bend on bottles and cans. The tilt of each piece of text says
  // how; fit that as slope = p0 + p1 x + p2 y, then follow a row along it.
  function bend(items) {
    const long = items.filter((i) => i.w > 2.5 * i.h && Math.abs(i.slope) < 0.6);
    const middle = long.map((i) => i.slope).sort((a, b) => a - b)[long.length >> 1] || 0;
    const used = long.filter((i) => Math.abs(i.slope - middle) < 0.25);
    const mx = used.reduce((s, i) => s + i.x, 0) / (used.length || 1), my = used.reduce((s, i) => s + i.y, 0) / (used.length || 1);
    const size = Math.max(1, ...items.map((i) => Math.max(i.right, i.y)));
    // Weighted least squares with a little pull towards a flat label.
    const M = [[1e-6, 0, 0, 0], [0, 0.3, 0, 0], [0, 0, 0.3, 0]];
    for (const i of used) {
      const f = [1, (i.x - mx) / size, (i.y - my) / size], weight = Math.min(10, i.w / i.h);
      for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) M[r][c] += weight * f[r] * f[c]; M[r][3] += weight * f[r] * i.slope; }
    }
    for (let p = 0; p < 3; p++) for (let r = 0; r < 3; r++) {
      if (r === p) continue;
      const k = M[r][p] / M[p][p];
      for (let c = p; c < 4; c++) M[r][c] -= k * M[p][c];
    }
    const [p0, p1, p2] = [0, 1, 2].map((r) => M[r][3] / M[r][r]);
    // How much lower the row of `from` is at the place of `to`.
    return (from, to) => (to.x - from.x) * (p0 + p1 * ((from.x + to.x) / 2 - mx) / size + p2 * (from.y - my) / size);
  }

  function parse(lines) {
    const items = lines.map(measure).filter((i) => i.texts.some((t) => t.trim()));
    const drop = bend(items);
    const found = {}, check = new Set();
    for (const item of items) {
      item.row = null;
      item.text = item.texts[0];
      for (const text of item.texts) {
        const row = rowOf(text);
        if (row) { item.row = row; item.text = text; break; }
      }
    }
    const everything = items.map((i) => i.text).join(' ');
    const put = (name, value, sure = true) => {
      if (found[name] !== undefined || !Number.isFinite(value)) return;
      found[name] = value;
      if (!sure) check.add(name);
    };
    const store = (row, { value, unit, sure }) => {
      // Sodium is a fraction of a gram, so "129 g" is a misread "129 mg".
      if (row === 'sodium') put('sodium', unit === 'mg' || value >= 5 ? value : Number((value * 1000).toFixed(3)), sure && (unit === 'mg' || value < 5));
      else if (unit === 'g') put(row, value, sure);
    };

    // Distance between an item and the row of another, in text heights.
    const off = (from, to, shift = 0) => Math.abs(to.y - from.y - drop(from, to) - shift * from.h) / from.h;
    const besides = (from, limit = 0.75, shift = 0) => items
      .filter((i) => i !== from && !i.row && off(from, i, shift) < limit)
      .sort((a, b) => off(from, a, shift) - off(from, b, shift));

    const kinds = (text) => new Set((text.match(WORDS) || []).map((w) => w.toLowerCase())).size;
    const running = items.filter((i) => i.texts.some((t) => kinds(t) >= 2 && amounts(t).length)).length >= 2;
    if (running) readParagraph(); else readTable();
    readCalories();
    readAmount();
    if (found.sodium === undefined && found.salt !== undefined) put('sodium', Number((found.salt * 400).toFixed(2)), !check.has('salt'));

    // Labels printed as a running paragraph: a name is followed by its number.
    function readParagraph() {
      const ordered = [...items].sort((a, b) => a.y - b.y);
      const names = [
        ['saturated', 'sat\\w*\\W{0,2}\\s*fat|مشبعة'], ['fat', 'total\\s*fat|الدهون الكلية'], ['sodium', 'sodium|صوديوم'],
        ['carbs', 'carb\\w*|الكلية?\\s*كربو\\S+|كربوهيدرات الكلية'], ['sugars', 'total\\s*sugars?|سكريات كلية'],
        ['fiber', 'fib[er]{2}|[أا]لياف(?: الغذائية| غذائية)?'], ['protein', 'protein|بروتين'],
      ];
      for (let k = 0; k < Math.max(...items.map((i) => i.texts.length)); k++) {
        // Some packs repeat everything per 100 g; the first set is the serving.
        const flat = ordered.map((i) => i.texts[k] || '').join(' ').split(/\bas per 100/i)[0];
        for (const [name, words] of names) {
          const m = flat.match(new RegExp('(?:' + words + ')[^\\d%]{0,14}?(\\d+(?:\\.\\d+)?)\\s*(mg|g)', 'i'));
          if (m) store(name, { value: Number(m[1]), unit: m[2].toLowerCase(), sure: true });
        }
      }
    }

    function readTable() {
      const rows = items.filter((i) => i.row);
      // Labels that print the unit beside the name, "Total fat (g)", have bare numbers.
      const unitBeside = (item) => {
        const own = item.text.match(/\(\s*(m?g)m?\s*\)/i);
        if (own) return own[1].toLowerCase();
        const near = besides(item, 0.9).find((i) => /^\W*\(\s*m?gm?\s*\)\W*$/i.test(i.text));
        return near ? near.text.match(/m?g/i)[0].toLowerCase() : null;
      };
      const bareTable = rows.filter(unitBeside).length >= 3;

      const cells = [];
      for (const item of items) {
        if (item.row) continue;
        const text = item.texts.find((t) => amounts(t).length) || item.texts[0];
        const [first] = amounts(text);
        const number = plain(text);
        if (first && /^\W{0,3}\d/.test(text)) cells.push({ ...item, ...first });
        else if (first && text.length < 14) cells.push({ ...item, ...first });
        else if (number !== null) cells.push({ ...item, bare: number });
        else if (/^\W*\d+(\.\d+)?\s*%/.test(text)) cells.push({ ...item, percent: true });
      }

      // Rows sit a constant part of a line higher or lower than expected; find it.
      const shiftOf = (list) => {
        let best = { cost: Infinity, shift: 0 };
        for (let shift = -0.6; shift <= 0.601; shift += 0.1) {
          let cost = Math.abs(shift) * 0.15 * rows.length;
          for (const row of rows) cost += Math.min(1, ...list.map((cell) => off(row, cell, shift)));
          if (cost < best.cost) best = { cost, shift };
        }
        return best.shift;
      };

      // Group the cells into printed columns, then tie each cell to its nearest row.
      const columns = [];
      const width = Math.max(...items.map((i) => i.right)) - Math.min(...items.map((i) => i.left));
      for (const cell of cells) {
        const column = columns.find((c) => Math.abs(c.x - cell.x) < width * 0.09);
        if (column) { column.cells.push(cell); column.x += (cell.x - column.x) / column.cells.length; } else columns.push({ x: cell.x, cells: [cell] });
      }
      for (const column of columns) {
        const shift = shiftOf(column.cells);
        for (const cell of column.cells) {
          let near = null;
          for (const row of rows) {
            const between = rows.some((other) => other !== row && off(row, other, 0) < 0.7 && (other.x - row.x) * (other.x - cell.x) < 0);
            const distance = off(row, cell, shift);
            if (between || distance >= 0.8) continue;
            if (!near || distance < near.distance) near = { row, distance, next: near ? near.distance : Infinity };
            else near.next = Math.min(near.next, distance);
          }
          if (near) {
            cell.near = near;
            // Halfway between two rows it could belong to either.
            if (near.distance > 0.5 || near.next - near.distance < 0.35) cell.sure = false;
          }
        }
      }
      const right = rows.filter((row) => cells.some((c) => !c.percent && c.near && c.near.row === row && c.x > row.x)).length;
      const left = rows.filter((row) => cells.some((c) => !c.percent && c.near && c.near.row === row && c.x < row.x)).length;
      const side = right >= left ? 1 : -1;

      // Where two columns of numbers are printed, take the one for 100 g.
      const per100 = items.find((i) => /(per|\/|لكل)\s*100\s*(g|ml)/i.test(i.text) && !i.row && i.text.length < 16);
      const daily = items.find((i) => /%/.test(i.text) && /dv|قيمة|daily/i.test(i.text) && i.w < width * 0.3);

      for (const row of rows) {
        if (row.row === 'skip' || row.row === 'added' || row.row === 'fromFat' || found[row.row] !== undefined) continue;
        const own = row.texts.flatMap((t) => (rowOf(t) ? amounts(t.replace(/\(\s*m?gm?\s*\)/ig, '')) : []));
        if (own.length) {
          // Two readers that disagree on the number leave it for a check.
          store(row.row, { ...own[0], sure: own.every((o) => o.value === own[0].value) });
          continue;
        }
        const mine = cells.filter((c) => c.near && c.near.row === row && !c.percent && (c.x - row.x) * side > 0);
        const withUnit = mine.filter((c) => c.unit).sort((a, b) => a.near.distance - b.near.distance);
        if (withUnit.length) { store(row.row, withUnit[0]); continue; }
        const numbers = mine.filter((c) => c.bare);
        if (!numbers.length) continue;
        if (bareTable) {
          const unit = unitBeside(row) || (row.row === 'sodium' ? 'mg' : 'g');
          const target = per100 ? per100.x : null;
          const open = numbers.filter((c) => !(daily && numbers.length > 1 && Math.abs(c.x - daily.x) < width * 0.06));
          open.sort((a, b) => (target !== null ? Math.abs(a.x - target) - Math.abs(b.x - target) : a.x - b.x));
          if (open.length) store(row.row, { value: Number(open[0].bare), unit, sure: open[0].sure !== false });
          continue;
        }
        // Elsewhere every number has a unit, and a printed "g" is often read as 9.
        const digits = numbers[0].bare;
        if (/\d9$/.test(digits) && row.row !== 'sodium') store(row.row, { value: Number(digits.slice(0, -1)), unit: 'g', sure: false });
      }
    }

    function readCalories() {
      const isName = (t) => /calor|kcal|energy|سعرات|طاقة/i.test(t) && !/from|day|diet|من الدهون|يومي/i.test(t);
      for (const item of items) {
        const text = item.texts.find(isName);
        if (!text || NOTE.test(text)) continue;
        const kcal = text.match(/(\d+(?:\.\d+)?)\s*k?\s*cal/i);
        const after = text.replace(/^.*?(calor\w*|energy|سعرات(?: الحرارية| حرارية)?)/i, '').match(/\d+(?:\.\d+)?/);
        if (kcal) return put('calories', Number(kcal[1]));
        if (after && Number(after[0]) < 1000) return put('calories', Number(after[0]));
        const near = items
          .filter((i) => i !== item && !i.row && !/%|kj/i.test(i.text))
          .map((i) => ({ x: i.x, distance: Math.abs(i.y - item.y - drop(item, i)) / Math.max(i.h, item.h), m: i.texts.map((t) => t.match(/^\D{0,3}(\d+(?:\.\d+)?)\s*(k?\s*cal)?\W*$/i)).find(Boolean) }))
          .filter((i) => i.m && i.distance < 0.85 && Number(i.m[1]) < 1000)
          .sort((a, b) => a.distance - b.distance);
        if (near.length) {
          const per100 = items.find((i) => /(per|لكل)\s*100\s*(g|ml)/i.test(i.text) && i.text.length < 16);
          if (per100 && near.length > 1) near.sort((a, b) => Math.abs(a.x - per100.x) - Math.abs(b.x - per100.x));
          return put('calories', Number(near[0].m[1]));
        }
      }
    }

    // The amount of food the numbers are for.
    function readAmount() {
      const size = /(\d+(?:\.\d+)?)\s*(gm|g|ml|9)(?![a-z\d]{3})/i;
      const value = (text) => {
        const m = text.match(size);
        if (!m) return null;
        return { value: Number(m[1]), sure: m[2] !== '9' };
      };
      const beside = (item) => {
        for (const near of besides(item, 0.95)) for (const t of near.texts) {
          const hit = !/%/.test(t) && value(t);
          if (hit) return hit;
        }
        for (const near of besides(item, 0.95)) {
          const number = plain(near.text);
          if (number && Number(number) >= 10) return { value: Number(number), sure: false };
        }
        return null;
      };
      const serving = /(serving\W*s[il]\w*|s[il]ze|حجم|مقدار)/i;
      const at = (pattern) => items.flatMap((i) => i.texts.filter((t) => pattern.test(t)).map((t) => ({ item: i, text: t })));
      const tries = [
        // "Amount per 100 g" wins over the serving size printed above it.
        () => { const m = running ? null : everything.match(/(?:per|for|لكل)\s*(100)\s*(g|ml)/i); return m ? { value: 100, sure: true } : null; },
        () => { const hit = at(/amount\s*per\W*$/i)[0]; return hit ? beside(hit.item) : null; },
        () => { for (const { text } of at(serving)) { const hit = value(text.replace(new RegExp('^.*?' + serving.source, 'i'), '')); if (hit) return hit; } return null; },
        () => { for (const { item } of at(serving)) { const hit = beside(item); if (hit) return hit; } return null; },
        () => { for (const { text } of at(/(value|per|for|serving|لكل|القيمة)\b[^\d]{0,12}\d+\s*(g|ml)/i)) { const hit = value(text); if (hit) return hit; } return null; },
        () => { for (const { text } of at(/حصة|حصه/)) { const hit = value(text); if (hit) return hit; } return null; },
      ];
      for (const attempt of tries) {
        const hit = attempt();
        if (hit && hit.value > 0) return put('amount', hit.value, hit.sure);
      }
    }

    /* ---------- Do the numbers fit together? ---------- */
    const { amount, calories, fat, saturated, sugars, carbs, protein, fiber } = found;
    const doubt = (...names) => names.forEach((name) => { if (found[name] !== undefined) check.add(name); });
    if (saturated > fat) doubt('saturated', 'fat');
    if (sugars > carbs) doubt('sugars');
    if (fiber > carbs) doubt('fiber');
    if (amount !== undefined) {
      for (const name of ['fat', 'saturated', 'sugars', 'protein', 'fiber']) if (found[name] > amount) doubt(name, 'amount');
      if ((fat || 0) + (carbs || 0) + (protein || 0) > amount * 1.08) doubt('amount', 'fat', 'protein', 'sugars');
      if (calories > amount * 9.2) doubt('amount', 'calories');
    }
    if ([calories, fat, carbs, protein].every((v) => v !== undefined)) {
      const sum = 9 * fat + 4 * carbs + 4 * protein;
      if (Math.abs(sum - calories) > Math.max(12, 0.2 * calories)) doubt('amount', 'calories', 'fat', 'saturated', 'sugars', 'fiber', 'protein');
    }

    const values = {};
    for (const name of ['amount', 'calories', 'fat', 'saturated', 'sodium', 'sugars', 'fiber', 'protein']) {
      if (found[name] !== undefined) values[name] = found[name];
    }
    return { values, check: [...check].filter((name) => name in values) };
  }

  // Where the label is in the photo, and how it is turned: { x, y, w, h, angle }.
  // Null when no rows were recognised, or the label already fills the photo.
  function locate(lines) {
    const items = lines.map(measure);
    const rows = items.filter((i) => i.texts.some((t) => rowOf(t) || /nutrition|calories|serving|التغذوية|الغذائية|السعرات|الحصة/i.test(t)));
    if (rows.length < 3) return null;
    const slopes = rows.filter((i) => i.w > 2 * i.h).map((i) => i.slope).sort((a, b) => a - b);
    const angle = Math.atan(slopes[slopes.length >> 1] || 0);
    const c = Math.cos(angle), s = Math.sin(angle);
    const turned = (i) => ({ u: i.x * c + i.y * s, v: i.y * c - i.x * s, w: i.w, h: i.h, i });
    const all = items.map(turned), marks = rows.map(turned);
    const heights = marks.map((m) => m.h).sort((a, b) => a - b), line = heights[heights.length >> 1];
    let v0 = Math.min(...marks.map((m) => m.v - m.h)) - 2 * line, v1 = Math.max(...marks.map((m) => m.v + m.h)) + 2 * line;
    // The numbers beside the names belong to the label too.
    const near = all.filter((a) => a.v > v0 && a.v < v1 && (marks.includes(a) || rows.includes(a.i) || a.i.texts.some((t) => /\d/.test(t)) || a.w > 0));
    const half = (Math.max(...marks.map((m) => m.u + m.w / 2)) - Math.min(...marks.map((m) => m.u - m.w / 2)));
    const mid = (Math.max(...marks.map((m) => m.u + m.w / 2)) + Math.min(...marks.map((m) => m.u - m.w / 2))) / 2;
    const kept = near.filter((a) => Math.abs(a.u - mid) < half * 1.3 + 4 * line);
    const u0 = Math.min(...kept.map((a) => a.u - a.w / 2)) - 2 * line, u1 = Math.max(...kept.map((a) => a.u + a.w / 2)) + 2 * line;
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    return { x: u * c - v * s, y: u * s + v * c, w: u1 - u0, h: v1 - v0, angle };
  }

  root.LabelParse = { parse, locate };
})(typeof self !== 'undefined' ? self : globalThis);
