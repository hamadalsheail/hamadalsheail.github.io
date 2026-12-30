// Turns the lines of text read from a nutrition label (label-ocr.js) into the
// numbers of the form. A number that was not read with its unit, or that does
// not fit the others, is left out or marked for a check: a wrong number that
// looks right is worse than an empty box.
(function (root) {
  'use strict';

  const SURE = 0.6; // below this, a digit of the number reader needs a check

  // The rows of a label. The order matters: the first match wins.
  const ROWS = [
    ['skip', /\btrans|calcium|\biron\b|potass|vitamin|caffeine|cholest|unsat|poly|mono|متحول|كوليست|كولست|كالسيوم|حديد|بوتاسيوم|فيتامين|كافيين|غير مشبع/i],
    ['added', /add|\bwithin|in[ce]l?ud|مضاف|تتضمن|يتضمن/i],
    ['saturated', /satur|urated|saturabed|\bsat\W{0,2}fat|مشبع/i],
    ['fromFat', /from\s*fat|من ال(?:دهون|دسم)/i],
    ['fat', /tot\w{0,3}\s*f[ao]|\bf[ao]t(?![a-z])|الدهون|دهون|(?<![\u0621-\u064a])(?:ال)?(?:دهن|دسم)(?![\u0621-\u064a])/i],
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
      .replace(/%(?=\s*ك?\s*كالوري)/g, '')
      .replace(/(\d)\s?[٫،,]\s?(\d{1,2})(?!\d)/g, '$1.$2')
      .replace(/(\d)\s?\.\s?(\d)/g, '$1.$2')
      .replace(/(?<![\d.])0(\d)(?![\d.])/g, '0.$1')
      .replace(/(^|[^\w.])[oO]\s?(?=m?g(?![a-z]{2}))/g, '$10 ')
      .replace(/(^|[^\w.])S\s?(?=m?g(?![a-z]{2}))/g, '$15 ')
      .replace(/(?<![\u0621-\u064a])م[ليى]{2,3}\s*(?:[جغ]رام|[جغ]م?)(?![\u0621-\u064a])/g, 'mg')
      .replace(/(?<![\u0621-\u064a])ا(?=(?:[جغ]رام|[جغ]م)(?![\u0621-\u064a]))/g, '1 ')
      .replace(/(?<![\u0621-\u064a])م(?:ل[غفعج]|[غفع]ل|ج|غ)(?:رام|[مج])?(?![\u0621-\u064a])/g, 'mg')
      .replace(/(\d)\s*(?:(?:[غج]رام|[غج]م)(?=[\u0621-\u064a]{3})|(?:[غعج]رام|[غعج][مجل]?)(?![\u0621-\u064a]))/g, '$1 g ')
      .replace(/(\d)\s*مل(?![\u0600-\u06ff])/g, '$1 ml');
  }

  // The words that matter on an Arabic label. A word read with a wrong letter is
  // put right when it is close to one of these; dots are the first thing to go.
  const ARABIC = ['الدهون', 'دهون', 'الكلية', 'مشبعة', 'المشبعة', 'متحولة', 'المتحولة', 'كوليسترول', 'صوديوم', 'الصوديوم',
    'الكربوهيدرات', 'كربوهيدرات', 'الألياف', 'ألياف', 'الغذائية', 'سكريات', 'السكريات', 'مضاف', 'مضافة', 'يتضمن', 'بروتين', 'البروتين',
    'السعرات', 'سعرات', 'الحرارية', 'حرارية', 'الحصة', 'الكمية', 'اليومي', 'كالسيوم', 'بوتاسيوم', 'فيتامين', 'نظام', 'كالوري'];
  const bones = (word) => word.replace(/[أإآ]/g, 'ا').replace(/[بتثنىيئ]/g, 'ى').replace(/[جحخ]/g, 'ح').replace(/ذ/g, 'د').replace(/ز/g, 'ر')
    .replace(/ش/g, 'س').replace(/ض/g, 'ص').replace(/ظ/g, 'ط').replace(/غ/g, 'ع').replace(/ق/g, 'ف').replace(/ة/g, 'ه');
  const KNOWN = ARABIC.map((word) => [word, bones(word)]);

  function apart(a, b) {
    let row = [...b].map((_, i) => i + 1);
    row.unshift(0);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }

  function spell(text) {
    return text.replace(/[\u0621-\u064a]{4,}/g, (word) => {
      const mine = bones(word);
      let best = null;
      for (const [known, shape] of KNOWN) {
        const far = apart(mine, shape);
        if (far <= (shape.length > 6 ? 2 : shape.length > 3 ? 1 : 0) && (!best || far < best.far)) best = { known, far };
      }
      return best ? best.known : word;
    });
  }

  // The Arabic reader gives the letters as they stand on the pack, left to right.
  // Put them in reading order; numbers and Latin words keep theirs.
  function readingOrder(text) {
    // A lone alef among the digits is a one.
    text = text.replace(/(?<![\u0621-\u064a])[اآأ](?=[٠-٩])|(?<=[٠-٩])[اآأ](?![\u0621-\u064a])/g, '١');
    if (!/[\u0621-\u064a]/.test(text)) return text;
    return [...text].reverse().join('')
      .replace(/[\w٠-٩](?:[\w٠-٩.,٫،]*[\w٠-٩])?/g, (run) => [...run].reverse().join(''));
  }

  const bare = (text) => text.replace(/[^\d٠-٩]/g, '');
  const within = (short, long) => { let k = 0; for (const c of long) if (c === short[k]) k++; return k === short.length; };

  // The numbers of a line. The number reader is good at ٠ and at the decimal
  // comma, the text readers at not skipping a digit, so they check each other.
  const TWIN = { 0: '٥', 1: '١', 7: '٦', 9: '٩' }; // what a digit looks like on an Arabic label
  const untwin = (text) => text.replace(/٥/g, '0').replace(/١/g, '1').replace(/٩/g, '9');
  function numbersOf(latin, said, tall, script) {
    // A digit "seen" where the Arabic reader reads the middle of a word is a letter.
    const letterAt = (n) => [...said.text].some((c, k) => /[\u0628-\u0646\u064a]/.test(c) && Math.abs(said.at[k] - (n.start + n.end) / 2) < tall * 0.15);
    const seen = said.numbers.filter((n) => n.text.length > 1 || n.score > 0.95 || !letterAt(n))
      .map((n) => (script === 'eastern' && !n.eastern ? { ...n, eastern: true, odd: true, text: n.text.replace(/\d/g, (d) => TWIN[d] || String.fromCharCode(0x660 + Number(d))) }
        : script === 'western' && n.eastern && /^[٥١٩.]+$/.test(n.text) ? { ...n, eastern: false, odd: true, text: untwin(n.text) } : n));
    const runs = [...said.text.matchAll(/[٠-٩](?:[٠-٩.,٫،]*[٠-٩])?/g)]
      .map((m) => ({ text: m[0].replace(/[,٫،]/g, '.'), start: said.at[m.index], end: said.at[m.index + m[0].length - 1] }));
    const printed = (latin.text.match(/\d+(?:[.,]\d+)?/g) || []).map((t) => t.replace(',', '.'));
    const near = (run, n) => run.start < n.end + tall * 0.3 && run.end > n.start - tall * 0.3;
    const numbers = [];
    if (seen.length > 1 && printed.length === 1 && seen.every((n) => !n.eastern && !n.percent) && bare(printed[0]).length > 1 && within(bare(seen.map((n) => n.text).join('')), bare(printed[0]))) {
      return [{ ...seen[0], end: seen[seen.length - 1].end, text: printed[0], doubt: latin.score < 0.9 }];
    }
    for (const n of seen) {
      const last = numbers[numbers.length - 1];
      // Two halves of one number.
      if (last && last.eastern && n.eastern && runs.some((run) => near(run, last) && near(run, n) && bare(run.text).length <= bare(last.text + n.text).length + 1)) {
        numbers[numbers.length - 1] = { ...last, text: last.text + n.text, end: n.end, percent: last.percent || n.percent, score: Math.min(last.score, n.score) };
      } else numbers.push(n);
    }
    const checked = numbers.map((n) => {
      const others = n.eastern ? runs.filter((run) => near(run, n)).map((run) => run.text)
        : [...printed, ...runs.filter((run) => near(run, n) && /^[٥١٩.]+$/.test(run.text)).map((run) => untwin(run.text))];
      if (others.some((t) => bare(t) === bare(n.text))) return { ...n, doubt: others.every((t) => t !== n.text) && n.score < SURE };
      const agreed = n.score > 0.95;
      const more = others.find((t) => (n.eastern || !agreed || bare(t).startsWith(bare(n.text))) && bare(t).length > bare(n.text).length && bare(t).length <= bare(n.text).length + 2 && within(bare(n.text), bare(t)));
      if (more) {
        const [whole, part] = n.text.split('.');
        // The comma itself read as ٠.
        if (part && bare(more) === whole + '٠' + part) return { ...n, doubt: false };
        const text = more.includes('.') || !part ? more : bare(more).slice(0, -part.length) + '.' + part;
        return { ...n, text, doubt: true };
      }
      return { ...n, doubt: others.length > 0 && !agreed || others.some((t) => bare(t).length > bare(n.text).length) || n.odd || n.score < SURE };
    });
    for (const run of runs) {
      if (seen.some((n) => near(run, n))) continue;
      if (script !== 'western') checked.push({ ...run, eastern: true, percent: false, doubt: true });
      else if (/^[٥١]+$/.test(run.text)) checked.push({ ...run, text: untwin(run.text), eastern: false, percent: false, doubt: true });
    }
    return checked;
  }

  // One text for each line of an Arabic label: the words are from the Arabic
  // reader and the numbers are put in their places.
  function arabicTexts(lines) {
    // Nearly every label keeps to one set of digits, 0-9 or ٠-٩.
    let east = 0, all = 0;
    for (const { texts: [, said] } of lines) for (const n of said.numbers) { all += n.score * n.text.length; if (n.eastern) east += n.score * n.text.length; }
    const script = all < 3 ? null : east > all * 0.75 ? 'eastern' : east < all * 0.25 ? 'western' : null;
    return lines.map(({ box, texts: [latin, said] }) => {
      const tall = Math.hypot(box[3][0] - box[0][0], box[3][1] - box[0][1]) / Math.max(1, Math.hypot(box[1][0] - box[0][0], box[1][1] - box[0][1]));
      const numbers = numbersOf(latin, said, tall, script);
      const parts = numbers.map((n) => ({ at: (n.start + n.end) / 2, text: ` ${n.percent ? '%' : ''}${n.text} ` }));
      [...said.text].forEach((letter, k) => {
        const at = said.at[k];
        if (/[\d٠-٩.,،٫٬]/.test(letter) || numbers.some((n) => at > n.start - tall * 0.12 && at < n.end + tall * 0.12)) return;
        parts.push({ at, text: letter });
      });
      const arabic = spell(readingOrder(parts.sort((a, b) => a.at - b.at).map((p) => p.text).join(''))).replace(/صفر/g, '0').replace(/م\s*[١ال]?\s*غرام/g, 'ملغرام');
      const eastern = numbers.some((n) => n.eastern);
      let text = arabic;
      if (!/[\u0621-\u064a]/.test(arabic) && !eastern && (!numbers.length || latin.score > 0.8)) text = latin.text || arabic;
      else if (!eastern && latin.score > 0.85 && /\d\s?(?:g|mg|ml)\W*$/i.test(latin.text) && !ARABIC.some((word) => arabic.includes(word))) text = latin.text;
      const doubt = text === arabic && numbers.some((n) => !n.percent && n.doubt);
      // "Calories from fat" is sometimes printed on the line of the calories.
      return { box, doubt, eastern, texts: [text.replace(/\s*(?:ال)?سعرات[^\d٠-٩]*من\s+ال?دهون.*$/, '')] };
    });
  }

  // Numbers written with g or mg. Percentages never count.
  function amounts(text) {
    return [...text.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(mg|mq|gm|g|q)(?![a-z]{3})/gi)]
      .map((m) => ({ value: Number(m[1]), unit: /^m/i.test(m[2]) ? 'mg' : 'g', sure: true }));
  }

  // The whole text is one number, with no unit.
  function plain(text) {
    const m = text.match(/^[^\w\u0621-\u064a]*(\d+(?:\.\d+)?)[^\w\u0621-\u064a]*$/);
    return m && !/%/.test(text) ? m[1] : null;
  }

  function rowOf(text) {
    if (NOTE.test(text)) return null;
    const row = ROWS.find(([, pattern]) => pattern.test(text));
    return row ? row[0] : null;
  }

  function measure({ box, texts, doubt, eastern }) {
    const [a, b, c, d] = box;
    return {
      doubt, eastern,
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

  // Each reader's text is taken as a label of its own, then the two are put
  // together. The one that made sense of more of the label leads.
  function parse(lines) {
    const two = lines.length && lines[0].texts.length > 1;
    const latin = parseOne(two ? lines.map(({ box, texts }) => ({ box, texts: [texts[0]] })) : lines);
    if (!two) return latin;
    const arabic = parseOne(arabicTexts(lines), true);
    const worth = (r) => Object.keys(r.values).length - r.check.length / 2;
    const [lead, other] = worth(arabic) > worth(latin) ? [arabic, latin] : [latin, arabic];
    const values = { ...other.values, ...lead.values }, check = new Set(lead.check);
    for (const name in values) {
      if (!(name in lead.values)) { check.add(name); continue; }
      if (!check.has(name) || !(name in other.values) || other.check.includes(name)) continue;
      // One reader was sure of a number that the other was not.
      if (values[name] === other.values[name]) check.delete(name); else values[name] = other.values[name]; // still marked
    }
    return { values, check: [...check], missing: lead === arabic ? arabic.missing : [] };
  }

  function parseOne(lines, arabic) {
    const items = lines.map(measure).filter((i) => i.texts.some((t) => t.trim()));
    const drop = bend(items);
    const found = {}, check = new Set(), missing = [];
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
      if (arabic && name === 'calories' && value > 0 && value < 1) return; // "٠٧", the rest of ١٠٧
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
        ['saturated', 'sat\\w*\\W{0,2}\\s*fat|مشبعة'], ['fat', 'total\\s*fat|الدهون\\s*الكلية'], ['sodium', 'sodium|صوديوم'],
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

    // The part of a row beside its name, up to the edge of the label.
    function strip(row, side, column) {
      let edge = side > 0 ? Math.max(...items.map((i) => i.right)) : Math.min(...items.map((i) => i.left));
      let near = side > 0 ? row.right : row.left;
      if (column) {
        const left = Math.min(...column.map((c) => c.left)) - row.h, right = Math.max(...column.map((c) => c.right)) + row.h;
        edge = side > 0 ? right : left;
        near = side > 0 ? Math.max(near, left) : Math.min(near, right);
      }
      const corner = (x, up) => [x, row.y + drop(row, { x }) + up * row.h / 2];
      const [from, to] = [Math.min(near, edge), Math.max(near, edge)];
      return [corner(from, -1), corner(to, -1), corner(to, 1), corner(from, 1)];
    }

    function readTable() {
      const rows = items.filter((i) => i.row);
      // Labels that print the unit beside the name, "Total fat (g)", have bare numbers.
      const unitBeside = (item) => {
        const own = item.text.match(/\(\s*(m?g)m?\s*\)/i);
        if (own) return own[1].toLowerCase();
        // "(جم)", where the bracket can be read as a letter.
        const short = arabic && item.text.match(/(?:^|[\s(])[رإاأ]?(mg|[غعج]رام|[غعج][مجل]?)\s*\)?\s*$/);
        if (short) return short[1] === 'mg' ? 'mg' : 'g';
        const near = besides(item, 0.9).find((i) => /^\W*\(\s*m?gm?\s*\)\W*$/i.test(i.text));
        return near ? near.text.match(/m?g/i)[0].toLowerCase() : null;
      };
      const bareTable = arabic || rows.filter(unitBeside).length >= 3;

      const cells = [];
      for (const item of items) {
        if (item.row) continue;
        const text = item.texts.find((t) => amounts(t).length) || item.texts[0];
        const [first] = amounts(text);
        const number = plain(text);
        if (first && /^\W{0,3}\d/.test(text)) cells.push({ ...item, ...first, sure: !item.doubt });
        else if (first && (text.length < 14 || /^\s*حوال/.test(text))) cells.push({ ...item, ...first, sure: !item.doubt });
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

      // A unit "غ" to the left of the numbers, read as ٤ on every one of them.
      if (arabic) {
        const glued = cells.filter((c) => c.eastern && c.bare), marked = glued.filter((c) => /^4\d/.test(c.bare));
        if (marked.length > 3 && marked.length > glued.length * 0.7) for (const c of marked) c.bare = clean(c.bare.slice(1));
      }

      // Group the cells into printed columns, then tie each cell to its nearest row.
      const columns = [];
      const width = Math.max(...items.map((i) => i.right)) - Math.min(...items.map((i) => i.left));
      for (const cell of cells) {
        const column = columns.find((c) => Math.abs(c.x - cell.x) < width * 0.09);
        if (column) { column.cells.push(cell); column.x += (cell.x - column.x) / column.cells.length; } else columns.push({ x: cell.x, cells: [cell] });
      }
      for (const column of columns) {
        // The percent sign is lost here and there, but not in a whole column.
        if (column.cells.filter((c) => c.percent).length > column.cells.length * 0.4) for (const c of column.cells) if (!c.unit) c.percent = true;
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
      const side = right > left || (right === left && !arabic) ? 1 : -1;

      // The column most of the numbers stand in.
      const main = arabic && columns.map((c) => c.cells.filter((cell) => !cell.percent && cell.near && (cell.x - cell.near.row.x) * side > 0)).filter((list) => list.length > 2).sort((a, b) => b.length - a.length)[0];

      // Where two columns of numbers are printed, take the one for 100 g.
      const per100 = items.find((i) => /(per|\/|لكل)\s*100\s*(g|ml)/i.test(i.text) && !i.row && i.text.length < 16);
      const daily = items.find((i) => /%/.test(i.text) && /dv|قيمة|daily/i.test(i.text) && i.w < width * 0.3);

      for (const row of rows) {
        if (row.row === 'skip' || row.row === 'added' || row.row === 'fromFat' || found[row.row] !== undefined) continue;
        const own = row.texts.flatMap((t) => (rowOf(t) ? amounts(t.replace(/\(\s*m?gm?\s*\)/ig, '')) : []));
        if (own.length) {
          // Two readers that disagree on the number leave it for a check.
          store(row.row, { ...own[0], sure: !row.doubt && own.every((o) => o.value === own[0].value) });
          continue;
        }
        // An Arabic row whose unit was not read.
        const bare = arabic && row.text.match(/(?<![\d.])(\d+(?:\.\d+)?)\s*$/);
        if (bare && (row.row === 'sodium' || Number(bare[1]) <= 100)) { store(row.row, { value: Number(bare[1]), unit: row.row === 'sodium' ? 'mg' : 'g', sure: false }); continue; }
        const mine = cells.filter((c) => c.near && c.near.row === row && !c.percent && (c.x - row.x) * side > 0);
        if (arabic) {
          if (!mine.length) { missing.push(strip(row, side, main)); continue; }
          const from = per100 ? per100.x : row.x;
          mine.sort((a, b) => Math.abs(a.x - from) - Math.abs(b.x - from));
          const [cell] = mine, small = row.row === 'sodium' && Number(cell.bare) > 0 && Number(cell.bare) < 3;
          const unit = cell.unit || unitBeside(row) || (row.row === 'sodium' && !small ? 'mg' : 'g');
          store(row.row, { value: cell.unit ? cell.value : Number(cell.bare), unit, sure: cell.sure !== false && !cell.doubt && !(small && !unitBeside(row)) });
          continue;
        }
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
      const PER100 = /(?:per|لكل|^)\s*100\s*(g|ml)/i;
      const isName = (t) => (!/kj|جول/i.test(t) || /cal|كالوري/i.test(t)) && /calor|kcal|energy|سعرات|الحرارية|طاقة|^\D*كالوري/i.test(t) && !/from|day|diet|من ال(?:دهون|دسم)|يومي/i.test(t) && (!/سعرة/.test(t) || /سعرات/.test(t));
      // "سعرات حرارية" with "لكل وجبة ١٥٠" below it.
      const portion = arabic && items.find((i) => /لكل\s*(?:وجبة|حصة)\s*\d+\s*$/.test(i.text));
      for (const item of items) {
        const text = item.texts.find(isName);
        if (!text || NOTE.test(text)) continue;
        const kcal = text.match(/(\d+(?:\.\d+)?)\s*(?:k?\s*cal|(?:[\u0621-\u064a]{1,5}\s*)?كالوري|سعرة)/i);
        const after = text.replace(/^.*?(calor\w*|energy|سعرات(?: الحرارية| حرارية)?)/i, '').match(/\d+(?:\.\d+)?/);
        // "244 ك" for kcal, with its letter read as a one.
        if (kcal && Number(kcal[1]) > 1000 && /1$/.test(kcal[1])) return put('calories', Math.floor(kcal[1] / 10), false);
        if (kcal) {
          // "554 kJ / 132 kcal" and "227 kJ / 66 kcal": the one below "per 100 g".
          const head = items.find((i) => PER100.test(i.text) && i.text.length < 16);
          const all = items.map((i) => ({ x: i.x, y: i.y, m: i.text.match(/kj\W{0,3}(\d+(?:\.\d+)?)\s*k?\s*cal/i) })).filter((i) => i.m && Math.abs(i.y - item.y) < 2 * item.h);
          if (head && all.length > 1) return put('calories', Number(all.sort((a, b) => Math.abs(a.x - head.x) - Math.abs(b.x - head.x))[0].m[1]));
          return put('calories', Number(kcal[1]));
        }
        if (after && Number(after[0]) < 1000) return put('calories', Number(after[0]));
        const near = items
          .filter((i) => i !== item && !i.row && !/%|kj/i.test(i.text))
          .map((i) => ({ x: i.x, distance: Math.abs(i.y - item.y - drop(item, i)) / Math.max(i.h, item.h), m: i.texts.map((t) => t.match(/^(?:\D{0,3}|حوال[يى]\s*)(\d+(?:\.\d+)?)\s*(k?\s*cal|(?:[\u0621-\u064a]{1,5}\s*)?كالوري|سعرة|ك(?!\S*\s*جول).{0,8})?\W*$/i)).find(Boolean) }))
          .filter((i) => i.m && i.distance < 0.85 && Number(i.m[1]) < 1000)
          .sort((a, b) => a.distance - b.distance);
        if (portion && !/\d/.test(text) && Math.abs(portion.y - item.y) < 3 * item.h) return put('calories', Number(portion.text.match(/(\d+)\s*$/)[1]), !portion.doubt);
        if (near.length) {
          const per100 = items.find((i) => PER100.test(i.text) && i.text.length < 16);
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
        if (arabic) {
          for (const near of besides(item, 0.95)) {
            if (/%/.test(near.text)) continue;
            const hit = value(near.text), number = plain(near.text);
            if (hit) return hit;
            if (number && Number(number) >= 10) return { value: Number(number), sure: false };
          }
          return null;
        }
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
      if (running && arabic) {
        const flat = [...items].sort((a, b) => a.y - b.y).map((i) => i.text).join(' ');
        const m = flat.match(/حجم\s*الحصة[^\d]{0,25}(\d+(?:\.\d+)?)\s*(?:gm?|ml)(?![a-z])/i);
        if (m) return put('amount', Number(m[1]));
      }
      const serving = /(serving\W*s[il]\w*|s[il]ze|حجم|مقدار)/i;
      const at = (pattern) => items.flatMap((i) => i.texts.filter((t) => pattern.test(t)).map((t) => ({ item: i, text: t })));
      const tries = [
        // "Amount per 100 g" wins over the serving size printed above it.
        () => { const m = running ? null : everything.match(/(?:per|for|(?<![\u0621-\u064a])(?:[لنب]?كل|في))\s*(100)\s*(g|ml)/i); return m ? { value: 100, sure: true } : null; },
        // "لكل ١٠٠ مل" with its zeros, small dots, lost.
        () => (arabic && /(?<![\u0621-\u064a])[لنب]كل\s*(?:1|0|0?0?\.?00?)\s*(?:g|ml)/.test(everything) ? { value: 100, sure: false } : null),
        () => { for (const { item, text } of at(/\d\s*(?:قطع|حب[ةا]|كوب|ملعق|شريح|كيس)/)) { const hit = !item.row && text.match(/(\d+(?:\.\d+)?)\s*(?:gm?|ml)(?![a-z])/i); if (hit) return { value: Number(hit[1]), sure: !item.doubt }; } return null; },
        () => { const hit = at(/amount\s*per\W*$|(?<![\u0621-\u064a])[لنب]كل[^\w\u0621-\u064a]*$/i)[0]; return hit ? beside(hit.item) : null; },
        () => { for (const { text } of at(serving)) { const hit = value(text.replace(new RegExp('^.*?' + serving.source, 'i'), '')); if (hit) return hit; } return null; },
        () => { for (const { item } of at(serving)) { const hit = beside(item); if (hit) return hit; } return null; },
        () => { for (const { text } of at(/(\b(?:value|per|for|serving)\b|لكل|القيمة)[^\d]{0,12}\d+\s*(g|ml)/i)) { const hit = value(text); if (hit) return hit; } return null; },
        () => { for (const { text } of at(/حجم الحصة/)) { const m = text.match(/(\d{2,3})\W*$/); if (m) return { value: Number(m[1]), sure: false }; } return null; },
        () => { for (const { text } of at(/حصة|حصه/)) { const hit = value(text); if (hit) return hit; } return null; },
        () => (arabic && at(/(?:غذائية|تغذوية|تغذية|لكل|قيمة|معلومات).{0,20}(?<!\d)100(?!\d)/).length ? { value: 100, sure: false } : null),
      ];
      for (const attempt of tries) {
        const hit = attempt();
        // The bracket in "(٧٠ g)" can be read as a one.
        if (hit && arabic && hit.value > 100 && hit.value % 10 === 1) {
          const less = Math.floor(hit.value / 10), { calories = 0, fat = 0, carbs = 0, protein = 0 } = found;
          const fits = calories <= less * 9.2 && fat + carbs + protein <= less * 1.08;
          return put('amount', fits ? less : hit.value - 1, false);
        }
        if (hit && arabic && hit.value === 1) return put('amount', 100, false);
        if (hit && hit.value > 0) return put('amount', hit.value, hit.sure);
      }
    }

    if (arabic) {
      if (found.sodium < 10 && !Number.isInteger(found.sodium)) check.add('sodium'); // ١٠٧ with a low ٠ looks like ١.٧
      placePoints();
      if (found.calories === 0 && 9 * (found.fat || 0) + 4 * (found.carbs || 0) + 4 * (found.protein || 0) > 10) delete found.calories;
      // More than 100 g of anything in a portion is a misreading.
      for (const name of ['fat', 'saturated', 'sugars', 'fiber', 'protein']) if (found[name] > 100) delete found[name];
    }

    // A decimal comma that was missed makes a number ten times too large. The
    // calories, or the row above, show which.
    function placePoints() {
      const lost = (name) => found[name] !== undefined && found[name] >= 10 && Number.isInteger(found[name]);
      const fix = (name) => { found[name] = found[name] / 10; check.add(name); };
      const names = ['fat', 'carbs', 'protein'];
      if (names.every((name) => found[name] !== undefined) && found.calories >= 20) {
        const energy = { fat: 9, carbs: 4, protein: 4 };
        const fits = [];
        for (let pick = 0; pick < 8; pick++) {
          if (names.some((name, k) => pick >> k & 1 && !lost(name))) continue;
          const sum = names.reduce((s, name, k) => s + energy[name] * found[name] / (pick >> k & 1 ? 10 : 1), 0);
          fits.push({ pick, off: Math.abs(sum - found.calories) / found.calories });
        }
        fits.sort((a, b) => a.off - b.off);
        if (fits[0].pick && fits[0].off < 0.1 && fits.find((f) => f.pick === 0).off > 0.2) names.forEach((name, k) => { if (fits[0].pick >> k & 1) fix(name); });
      }
      if (found.amount >= 10) for (const name of ['fat', 'saturated', 'carbs', 'sugars', 'fiber', 'protein']) if (found[name] > found.amount && lost(name)) fix(name);
      if (found.saturated > found.fat && lost('saturated') && found.saturated / 10 <= found.fat) fix('saturated');
      if (found.sugars > found.carbs && lost('sugars') && found.sugars / 10 <= found.carbs) fix('sugars');
      if (found.fiber > found.carbs && lost('fiber') && found.fiber / 10 <= found.carbs) fix('fiber');
    }

    /* ---------- Do the numbers fit together? ---------- */
    const { amount, calories, fat, saturated, sugars, carbs, protein, fiber } = found;
    const doubt = (...names) => names.forEach((name) => { if (found[name] !== undefined) check.add(name); });
    for (const name of ['fat', 'saturated', 'sugars', 'protein', 'fiber']) if (found[name] > 100) doubt(name);
    if (saturated > fat) doubt('saturated', 'fat');
    if (sugars > carbs) doubt('sugars');
    if (fiber > carbs) doubt('fiber');
    if (amount !== undefined) {
      for (const name of ['fat', 'saturated', 'sugars', 'protein', 'fiber']) if (found[name] > amount) doubt(name, 'amount');
      if ((fat || 0) + (carbs || 0) + (protein || 0) > amount * 1.08) doubt('amount', 'fat', 'protein', 'sugars');
      if (calories > amount * 9.2) doubt('amount', 'calories');
    }
    let proven = false;
    if ([calories, fat, carbs, protein].every((v) => v !== undefined)) {
      const sum = 9 * fat + 4 * carbs + 4 * protein;
      proven = Math.abs(sum - calories) <= Math.max(12, 0.2 * calories);
      if (!proven) doubt('amount', 'calories', 'fat', 'saturated', 'sugars', 'fiber', 'protein');
    }

    // On ٠-٩ labels a lost comma is common, so a whole number above 9 that the
    // calories do not confirm is worth a look.
    if (arabic && !proven && items.filter((i) => i.eastern).length > 2) {
      for (const name of ['fat', 'saturated', 'sugars', 'fiber', 'protein']) if (found[name] > 9 && Number.isInteger(found[name])) doubt(name);
    }

    const values = {};
    for (const name of ['amount', 'calories', 'fat', 'saturated', 'sodium', 'sugars', 'fiber', 'protein']) {
      if (found[name] !== undefined) values[name] = found[name];
    }
    return { values, check: [...check].filter((name) => name in values), missing };
  }

  // Where the label is in the photo, and how it is turned: { x, y, w, h, angle }.
  // Null when no rows were recognised, or the label already fills the photo.
  function locate(lines) {
    const items = lines.map(({ box, texts }) => measure({ box, texts: texts.map((t) => (t.at ? spell(readingOrder(t.text)) : t)) }));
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

  root.LabelParse = { parse, locate, arabicTexts };
})(typeof self !== 'undefined' ? self : globalThis);
