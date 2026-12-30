// Nutri Scanner: camera -> barcode -> Open Food Facts lookup -> A-E score.
// The score and the points behind it come from the database. When it has none, the
// numbers on the label can be typed in, or read from a photo by label-worker.js,
// and grade.js works the score out.
(function () {
  const API = 'https://world.openfoodfacts.org/api/v2/product/';
  const FIELDS = 'product_name,product_name_ar,product_name_en,brands,quantity,nutrition_grades,nutriscore_data,nutriments,serving_size,serving_quantity,serving_quantity_unit,product_quantity_unit,misc_tags,categories_tags';
  const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  const SCAN_EVERY_MS = 150;
  const LOOKUP_TIMEOUT_MS = 12000;

  const $ = (id) => document.getElementById(id);
  const video = $('nu-video');
  const out = $('nu-out');
  const retry = $('nu-retry');
  const flash = $('nu-flash');

  // [English, Arabic]
  const MSG = {
    loading: ['Looking up the product…', 'جارٍ البحث عن المنتج…'],
    notFound: ['This product is not in the database.', 'هذا المنتج غير موجود في قاعدة البيانات.'],
    noScore: ['This product has no score yet.', 'لا يوجد تقييم لهذا المنتج بعد.'],
    notCovered: ['The formula does not cover this kind of product, so it has no score.', 'لا تشمل المعادلة هذا النوع من المنتجات، فلا تقييم له.'],
    canEnter: ['Scan the nutrition facts on its package, or type them, to calculate its score.', 'امسح قائمة الحقائق التغذوية على عبوته أو اكتبها لحساب تقييمه.'],
    scanLabel: ['Scan nutrition facts', 'امسح قائمة الحقائق التغذوية'],
    enter: ['Enter nutritional facts', 'أدخل الحقائق التغذوية'],
    gettingReader: ['Downloading the reader. This happens once.', 'جارٍ تنزيل القارئ، ويحدث هذا مرة واحدة.'],
    reading: ['Reading the label…', 'جارٍ قراءة الملصق…'],
    readAll: ['All the numbers were filled in. Compare each one with the photo before you calculate.', 'مُلئت كل الأرقام. قارن كل رقم بالصورة قبل حساب التقييم.'],
    readSome: ['Some numbers were filled in. Compare each one with the photo, and complete or correct the marked boxes.', 'مُلئت بعض الأرقام. قارن كل رقم بالصورة، وأكمل الخانات المحددة أو صحّحها.'],
    readNone: ['The label could not be read. Take a closer, straight photo in good light, or type the numbers.', 'تعذّرت قراءة الملصق. صوّره من قرب وبشكل مستقيم في إضاءة جيدة، أو اكتب الأرقام.'],
    readerFailed: ['The reader did not load. Check your connection and try again, or type the numbers.', 'لم يُحمَّل القارئ. تحقّق من اتصالك وأعد المحاولة، أو اكتب الأرقام.'],
    edit: ['Edit numbers', 'عدّل الأرقام'],
    calculated: ['Calculated from the numbers you entered.', 'حُسب التقييم من الأرقام التي أدخلتها.'],
    noFiber: ['Fiber was left empty and counted as zero, so the real score may be better.', 'تُركت الألياف فارغة وحُسبت صفرًا، فقد يكون التقييم الحقيقي أفضل.'],
    pickType: ['Choose the kind of product.', 'اختر نوع المنتج.'],
    badNumbers: ['Check the marked boxes: each needs a number.', 'راجع الخانات المحددة، فكل منها يحتاج إلى رقم.'],
    recheck: ['These numbers cannot be right. Check them against the label.', 'هذه الأرقام لا يمكن أن تكون صحيحة. راجعها على الملصق.'],
    rateLimit: ['Too many lookups. Wait a minute, then try again.', 'عدد عمليات البحث كبير. انتظر دقيقة ثم أعد المحاولة.'],
    offline: ['No internet connection.', 'لا يوجد اتصال بالإنترنت.'],
    unreachable: ['Could not reach the database. Check your connection, or wait a minute if you have scanned many products.', 'تعذّر الوصول إلى قاعدة البيانات. تحقّق من اتصالك، أو انتظر دقيقة إن كنت قد مسحت منتجات كثيرة.'],
    service: ['The database is not responding properly. Try again later.', 'قاعدة البيانات لا تستجيب كما يجب. حاول لاحقًا.'],
    blocked: ['Camera access is blocked. Allow the camera for this site in your browser settings, then try again.', 'الوصول إلى الكاميرا محظور. اسمح للموقع باستخدام الكاميرا من إعدادات المتصفح ثم أعد المحاولة.'],
    noCamera: ['No camera was found on this device.', 'لم يُعثر على كاميرا في هذا الجهاز.'],
    cameraBusy: ['The camera could not start. Close other apps that use it, then try again.', 'تعذّر تشغيل الكاميرا. أغلق التطبيقات الأخرى التي تستخدمها ثم أعد المحاولة.'],
    insecure: ['The camera only works on a secure (https) page.', 'لا تعمل الكاميرا إلا في صفحة آمنة (https).'],
    noScanner: ['The barcode scanner did not load. Check your connection and reload the page.', 'لم يُحمَّل ماسح الباركود. تحقّق من اتصالك ثم أعد تحميل الصفحة.'],
    unnamed: ['Unnamed product', 'منتج بلا اسم'],
    score: ['Score', 'التقييم'],
    noFacts: ['The database has no nutrition facts for this product.', 'لا توجد حقائق تغذوية لهذا المنتج في قاعدة البيانات.'],
    noServing: ['The database has no serving size for this product.', 'لا يوجد حجم حصة لهذا المنتج في قاعدة البيانات.'],
    noPer100: ['The database has values per serving only.', 'لا توجد في قاعدة البيانات إلا قيم الحصة الواحدة.'],
    prepared: ['Values are for the product as prepared.', 'القيم للمنتج بعد تحضيره.'],
    wrong: ['These values cannot be right', 'هذه القيم لا يمكن أن تكون صحيحة'],
    wrongAdvice: ['Use the label on the package. The score may be wrong too.', 'اعتمد على ملصق المنتج، فقد يكون التقييم خاطئًا أيضًا.'],
    factsTitle: ['Nutrition Facts', 'الحقائق التغذوية'],
    notListed: ['Not listed', 'غير مذكور'],
  };

  // Protein, fat, carbs and fiber always come first, listed or not. The others
  // show only when the database has them. [database key, unit, English, Arabic]
  const MAIN = [
    ['proteins', 'g', 'Protein', 'البروتين'],
    ['fat', 'g', 'Fats', 'الدهون'],
    ['carbohydrates', 'g', 'Carbs', 'الكربوهيدرات'],
    ['fiber', 'g', 'Fiber', 'الألياف'],
  ];
  const OTHERS = [
    ['energy-kcal', 'kcal', 'Calories', 'السعرات الحرارية'],
    ['saturated-fat', 'g', 'Saturated fat', 'الدهون المشبعة'],
    ['trans-fat', 'g', 'Trans fat', 'الدهون المتحولة'],
    ['cholesterol', 'mg', 'Cholesterol', 'الكوليسترول'],
    ['sugars', 'g', 'Sugars', 'السكريات'],
    ['salt', 'g', 'Salt', 'الملح'],
    ['sodium', 'mg', 'Sodium', 'الصوديوم'],
    ['calcium', 'mg', 'Calcium', 'الكالسيوم'],
    ['iron', 'mg', 'Iron', 'الحديد'],
    ['potassium', 'mg', 'Potassium', 'البوتاسيوم'],
    ['vitamin-a', 'µg', 'Vitamin A', 'فيتامين A'],
    ['vitamin-c', 'mg', 'Vitamin C', 'فيتامين C'],
    ['vitamin-d', 'µg', 'Vitamin D', 'فيتامين D'],
  ];
  // The database stores every weight in grams.
  const PER_GRAM = { g: 1, mg: 1e3, 'µg': 1e6, kcal: 1 };
  const UNIT_AR = { g: 'غ', mg: 'ملغ', 'µg': 'مكغ', kcal: 'سعرة', ml: 'مل' };

  // Parts of the score, by their id in the database's points list.
  const SCORE_PARTS = {
    energy: ['calories', 'السعرات الحرارية'],
    energy_from_saturated_fat: ['saturated fat', 'الدهون المشبعة'],
    saturated_fat_ratio: ['saturated fat', 'الدهون المشبعة'],
    saturated_fat: ['saturated fat', 'الدهون المشبعة'],
    sugars: ['sugars', 'السكريات'],
    salt: ['salt', 'الملح'],
    non_nutritive_sweeteners: ['sweeteners', 'المُحلّيات'],
    proteins: ['protein', 'البروتين'],
    fiber: ['fiber', 'الألياف'],
    fruits_vegetables_legumes: ['fruit, vegetable or legume content', 'محتواه من الفواكه أو الخضار أو البقوليات'],
  };

  let basis = '100g'; // or 'serving'; kept between scans, so products compare alike
  let stream = null;
  let detector = null;
  let run = 0; // goes up on every start/stop, so late async work can see it is stale

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Both languages go in the page; the site's language switch shows one.
  function both(tag, className, [en, ar]) {
    const node = el(tag, className);
    for (const [lang, text] of [['en', en], ['ar', ar]]) {
      const span = el('span', '', text);
      span.dataset.lang = lang;
      node.append(span);
    }
    return node;
  }

  function show(id) {
    for (const panel of ['nu-start', 'nu-scan', 'nu-result', 'nu-label']) $(panel).hidden = panel !== id;
  }

  function showResult(nodes, onRetry) {
    out.replaceChildren(...nodes);
    retry.hidden = !onRetry;
    retry.onclick = onRetry || null;
    $('nu-next').hidden = onRetry === startCamera; // both buttons would do the same
    show('nu-result');
    out.focus({ preventScroll: true });
  }

  function codeLine(code) {
    const p = el('p', 'nu-code');
    p.append(el('bdi', '', code));
    return p;
  }

  function showMessage(key, { code, onRetry } = {}) {
    const nodes = [both('p', 'nu-msg', MSG[key])];
    if (key === 'notFound') nodes.push(both('p', '', MSG.canEnter));
    if (code) nodes.push(codeLine(code));
    if (key === 'notFound') nodes.push(labelButtons({}, code));
    showResult(nodes, onRetry);
  }

  /* ---------- Camera ---------- */

  function stopCamera() {
    run++;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    flash.hidden = true;
    flash.setAttribute('aria-pressed', 'false');
  }

  // The button shows only where the browser can control this camera's light
  // (rear phone cameras in Chrome on Android and in recent iPhone Safari).
  function offerFlash() {
    const track = stream.getVideoTracks()[0];
    const can = track && track.getCapabilities ? track.getCapabilities().torch : false;
    flash.hidden = !(Array.isArray(can) ? can.includes(true) : can);
  }

  async function toggleFlash() {
    const track = stream && stream.getVideoTracks()[0];
    if (!track) return;
    // Our own record of the state: iOS 18 reports the previous one after a change.
    const on = flash.getAttribute('aria-pressed') !== 'true';
    const current = run;
    try {
      await track.applyConstraints({ advanced: [{ torch: on }] });
      if (current === run) flash.setAttribute('aria-pressed', String(on));
    } catch (error) {
      if (current === run) flash.hidden = true;
    }
  }

  function cameraError(error) {
    switch (error && error.name) {
      case 'NotAllowedError':
      case 'SecurityError': return 'blocked';
      case 'NotFoundError':
      case 'OverconstrainedError': return 'noCamera';
      default: return 'cameraBusy';
    }
  }

  async function startCamera() {
    stopCamera();
    if (!window.isSecureContext) return showMessage('insecure');
    if (!window.BarcodeDetectionAPI) return showMessage('noScanner');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return showMessage('noCamera');

    const current = run;
    show('nu-scan');
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (current !== run) return opened.getTracks().forEach((track) => track.stop());
      stream = opened;
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      if (current !== run) return;
      stopCamera();
      return showMessage(cameraError(error), { onRetry: startCamera });
    }
    if (current !== run) return;
    offerFlash();
    scan(current);
  }

  async function scan(current) {
    let last = '';
    while (current === run) {
      let codes;
      try {
        detector = detector || new window.BarcodeDetectionAPI.BarcodeDetector({ formats: FORMATS });
        codes = await detector.detect(video);
      } catch (error) {
        // The first detect() downloads the WebAssembly part of the scanner.
        if (current !== run) return;
        detector = null;
        stopCamera();
        return showMessage('noScanner');
      }
      if (current !== run) return;
      // Two matching reads in a row, so one blurred frame cannot give a wrong product.
      const code = codes.length ? codes[0].rawValue : '';
      if (code && code === last) {
        stopCamera();
        return lookUp(code);
      }
      last = code;
      await new Promise((done) => setTimeout(done, SCAN_EVERY_MS));
    }
  }

  /* ---------- Lookup ---------- */

  async function lookUp(code) {
    const again = () => lookUp(code);
    const current = ++run;
    showMessage('loading', { code });
    $('nu-next').hidden = true;

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), LOOKUP_TIMEOUT_MS);
    let failure = null;
    let product = null;
    try {
      const reply = await fetch(API + encodeURIComponent(code) + '.json?fields=' + FIELDS, { signal: abort.signal });
      if (reply.status === 429) failure = 'rateLimit';
      else if (reply.status === 404) failure = 'notFound';
      else if (!reply.ok) failure = 'service';
      else {
        const data = await reply.json();
        if (data.status === 0 || !data.product) failure = 'notFound';
        else product = data.product;
      }
    } catch (error) {
      if (error instanceof SyntaxError) failure = 'service';
      else failure = navigator.onLine === false ? 'offline' : 'unreachable';
    } finally {
      clearTimeout(timer);
    }

    if (current !== run) return;
    if (product) showProduct(product, code);
    else showMessage(failure, { code, onRetry: failure === 'notFound' ? null : again });
  }

  // entered: the numbers were typed in from the label, not read from the database.
  function showProduct(product, code, entered) {
    const grade = String(product.nutrition_grades || '').toUpperCase();
    const nodes = [];

    if (/^[A-E]$/.test(grade)) {
      const scale = el('div', 'nu-scale');
      scale.setAttribute('role', 'img');
      scale.setAttribute('aria-label', MSG.score[window.siteLang() === 'en' ? 0 : 1] + ': ' + grade);
      for (const letter of 'ABCDE') scale.append(el('span', letter === grade ? 'is-on nu-g-' + letter.toLowerCase() : '', letter));
      nodes.push(scale, whyLine(grade, product));
      if (entered) {
        nodes.push(both('p', 'nu-basis-note', MSG.calculated));
        if (entered.noFiber) nodes.push(both('p', 'nu-basis-note', MSG.noFiber));
        nodes.push(labelButton('edit', product, code));
      }
    } else if (grade === 'NOT-APPLICABLE') {
      nodes.push(both('p', 'nu-msg', MSG.notCovered));
    } else {
      nodes.push(both('p', 'nu-msg', MSG.noScore), both('p', '', MSG.canEnter), labelButtons(product, code));
    }

    const any = product.product_name || product.product_name_en || product.product_name_ar;
    const name = both('p', 'nu-name', [
      product.product_name_en || any || MSG.unnamed[0],
      product.product_name_ar || any || MSG.unnamed[1],
    ]);
    name.querySelectorAll('span').forEach((span) => { span.dir = 'auto'; });
    if (any || !entered) nodes.push(name);

    const details = [product.brands, product.quantity].filter(Boolean);
    if (details.length) {
      const meta = el('p', 'nu-meta');
      details.forEach((text, i) => {
        if (i) meta.append(' · ');
        meta.append(el('bdi', '', text));
      });
      nodes.push(meta);
    }
    nodes.push(codeLine(code), factsPanel(product, entered));
    showResult(nodes);
  }

  /* ---------- Why this score ---------- */

  function number(value) {
    const digits = value >= 100 ? 0 : value >= 1 ? 1 : 2;
    return String(Number(value.toFixed(digits)));
  }

  // The one or two parts that moved the score most, as text in both languages.
  function topParts(parts) {
    const known = (parts || []).filter((part) => part.points > 0 && SCORE_PARTS[part.id]);
    known.sort((a, b) => b.points - a.points);
    const picked = [];
    for (const part of known) {
      const names = SCORE_PARTS[part.id];
      if (picked.length === 2 || part.points * 2 < known[0].points) break;
      if (picked.some((p) => p.names[0] === names[0])) continue;
      const amount = part.unit === 'g' && typeof part.value === 'number' ? number(part.value) : '';
      picked.push({ names, amount });
    }
    if (!picked.length) return null;
    return {
      amounts: picked.some((p) => p.amount),
      en: picked.map((p) => p.names[0] + (p.amount ? ' (' + p.amount + ' g)' : '')).join(' and '),
      ar: picked.map((p) => p.names[1] + (p.amount ? ' (' + p.amount + ' غ)' : '')).join(' و'),
    };
  }

  function whyText(grade, data, unit) {
    if (!data || !data.components || String(data.grade).toUpperCase() !== grade) {
      return ['The database does not explain this score.', 'لا توضّح قاعدة البيانات سبب هذا التقييم.'];
    }
    if (data.is_water) return ['It is plain water, the only drink that gets an A.', 'لأنه ماء، وهو المشروب الوحيد الذي ينال A.'];

    const lost = topParts(data.components.negative);
    const gained = topParts(data.components.positive);
    if (!lost && !gained) {
      return data.is_beverage && grade !== 'A'
        ? ['Nothing counts against it, but only plain water gets an A among drinks.', 'لا شيء يُحسب عليه، لكن الماء وحده ينال A بين المشروبات.']
        : ['Nothing counts against it.', 'لا شيء يُحسب عليه.'];
    }

    let en;
    let ar;
    if (grade === 'A' || grade === 'B') {
      if (lost && gained) {
        en = 'it gains points for ' + gained.en + ', which balance those lost for ' + lost.en + '.';
        ar = 'يكسب نقاطًا بفضل ' + gained.ar + '، وهي توازن ما يخسره بسبب ' + lost.ar + '.';
      } else if (gained) {
        en = 'it gains points for ' + gained.en + ' and loses none.';
        ar = 'يكسب نقاطًا بفضل ' + gained.ar + ' ولا يخسر شيئًا.';
      } else {
        en = 'it loses only a few points, mainly for ' + lost.en + '.';
        ar = 'يخسر نقاطًا قليلة، وأغلبها بسبب ' + lost.ar + '.';
      }
    } else if (lost) {
      const many = grade !== 'C';
      en = 'it loses ' + (many ? 'many' : 'some') + ' points, mainly for ' + lost.en + (gained ? ', and gains only some back for ' + gained.en : '') + '.';
      ar = 'يخسر ' + (many ? 'نقاطًا كثيرة' : 'بعض النقاط') + '، وأغلبها بسبب ' + lost.ar + (gained ? '، ولا يستعيد إلا بعضها بفضل ' + gained.ar : '') + '.';
    } else {
      return ['The database does not explain this score.', 'لا توضّح قاعدة البيانات سبب هذا التقييم.'];
    }
    if ((lost && lost.amounts) || (gained && gained.amounts)) {
      return ['Per 100 ' + unit + ', ' + en, 'في كل 100 ' + UNIT_AR[unit] + ' ' + ar];
    }
    return [en[0].toUpperCase() + en.slice(1), ar];
  }

  function whyLine(grade, product) {
    const [en, ar] = whyText(grade, product.nutriscore_data, scoreUnit(product));
    const p = el('p', 'nu-why');
    p.append(both('strong', '', ['Why ' + grade + '? ', 'لماذا ' + grade + '؟ ']), both('span', '', [en, ar]));
    return p;
  }

  /* ---------- Nutrition facts ---------- */

  function baseUnit(product) {
    const unit = product.product_quantity_unit || product.serving_quantity_unit;
    if (unit === 'ml' || unit === 'g') return unit;
    return isDrink(product) ? 'ml' : 'g';
  }

  function isDrink(product) {
    return Boolean(product.nutriscore_data && product.nutriscore_data.is_beverage);
  }

  // Drinks are scored per 100 ml, even when sold as a powder weighed in grams.
  function scoreUnit(product) {
    return isDrink(product) ? 'ml' : baseUnit(product);
  }

  // Returns read(key, basis): a number, or null when the database has no value.
  function factReader(product) {
    const values = product.nutriments || {};
    const serving = Number(product.serving_quantity);
    const stored = (name) => {
      const value = values[name];
      return value === undefined || value === null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
    };
    const reader = (form) => function read(key, per) {
      let value = stored(key + form + '_' + per);
      if (value === null && per === 'serving' && serving > 0) {
        const per100 = stored(key + form + '_100g');
        if (per100 !== null) value = per100 * serving / 100;
      }
      if (value === null && key === 'energy-kcal') {
        const kj = read('energy', per); // "energy" is always in kJ
        if (kj !== null) value = kj / 4.184;
      }
      return value;
    };
    const hasAny = (read, per) => [...MAIN, ['energy-kcal']].some(([key]) => read(key, per) !== null);
    // Powders and the like may only have values for the prepared product.
    for (const form of ['', '_prepared']) {
      const read = reader(form);
      const has = { '100g': hasAny(read, '100g'), serving: hasAny(read, 'serving') };
      if (has['100g'] || has.serving) return { read, has, serving, prepared: form !== '' };
    }
    return null;
  }

  // Values that cannot be true, whatever the product. Small margins allow for
  // rounding; 100 ml of a dense liquid such as honey can weigh about 145 g.
  function impossible(facts, unit) {
    // Products with per-serving values only are scaled to 100 when the serving's
    // weight is known. When it is not, only the checks between values can run.
    const per = facts.has['100g'] ? '100g' : 'serving';
    const scale = per === '100g' ? 1 : facts.serving > 0 ? 100 / facts.serving : 0;
    const at = (key) => facts.read(key, per);
    const most = unit === 'ml' ? 150 : 100;
    const found = [];
    for (const [key, measure, en, ar] of [...MAIN, ...OTHERS]) {
      const value = at(key);
      if (value === null) continue;
      if (value < 0) found.push([en + ': below zero.', ar + ': القيمة أقل من صفر.']);
      else if (measure !== 'kcal' && value * scale > most) {
        found.push([en + ': more than ' + most + ' g per 100 ' + unit + '.', ar + ': أكثر من ' + most + ' غ لكل 100 ' + UNIT_AR[unit] + '.']);
      }
    }
    const [protein, fat, carbs, saturated, sugars] = ['proteins', 'fat', 'carbohydrates', 'saturated-fat', 'sugars'].map(at);
    if (!found.length && (protein + fat + carbs) * scale > most + 3) {
      found.push(['Protein, fats and carbs add up to more than ' + most + ' g per 100 ' + unit + '.', 'مجموع البروتين والدهون والكربوهيدرات أكثر من ' + most + ' غ لكل 100 ' + UNIT_AR[unit] + '.']);
    }
    if (saturated !== null && fat !== null && saturated > fat + 0.5) found.push(['Saturated fat is more than the total fats.', 'الدهون المشبعة أكثر من مجموع الدهون.']);
    if (sugars !== null && carbs !== null && sugars > carbs + 0.5) found.push(['Sugars are more than the total carbs.', 'السكريات أكثر من مجموع الكربوهيدرات.']);
    // Pure fat, the richest food there is, has about 900 kcal per 100 g.
    if (at('energy-kcal') * scale > 910 * (most / 100)) found.push(['Calories are higher than any food can have.', 'السعرات الحرارية أعلى مما يمكن لأي غذاء.']);
    return found;
  }

  function warning(problems) {
    const box = el('div', 'nu-warn');
    const list = el('ul');
    for (const problem of problems) list.append(both('li', '', problem));
    box.append(both('strong', '', MSG.wrong), list, both('p', '', MSG.wrongAdvice));
    return box;
  }

  function amount(value, unit) {
    const shown = unit === 'kcal' ? String(Math.round(value)) : number(value * PER_GRAM[unit]);
    return unit === 'kcal' ? [shown, shown] : [shown + ' ' + unit, shown + ' ' + UNIT_AR[unit]];
  }

  function factRows(list, facts, per, main) {
    const body = el('tbody', main ? 'nu-main' : '');
    for (const [key, unit, en, ar] of list) {
      const value = facts.read(key, per);
      if (value === null && !main) continue;
      const row = el('tr');
      const name = both('th', '', [en, ar]);
      name.scope = 'row';
      row.append(name, value === null ? both('td', 'nu-none', MSG.notListed) : both('td', '', amount(value, unit)));
      body.append(row);
    }
    return body;
  }

  function factsPanel(product, entered) {
    const panel = el('section', 'nu-nutrition');
    const facts = factReader(product);
    if (!facts) {
      panel.append(both('p', 'nu-basis-note', MSG.noFacts));
      return panel;
    }

    const unit = facts.prepared ? scoreUnit(product) : baseUnit(product);
    const problems = impossible(facts, unit);
    if (problems.length) panel.append(warning(problems));

    const toggle = el('div', 'nu-basis');
    const box = el('div', 'nu-facts');
    const buttons = {
      serving: both('button', '', ['Per serving', 'للحصة']),
      '100g': both('button', '', ['Per 100 ' + unit, 'لكل 100 ' + UNIT_AR[unit]]),
    };

    function draw(per) {
      for (const [key, button] of Object.entries(buttons)) button.setAttribute('aria-pressed', String(key === per));
      const size = el('p');
      if (per === 'serving') {
        const text = product.serving_size || product.serving_quantity + ' ' + unit;
        size.append(both('span', '', ['Serving size: ', 'حجم الحصة: ']), el('bdi', '', text));
      } else {
        size.append(both('span', '', ['Amount per 100 ' + unit, 'الكمية لكل 100 ' + UNIT_AR[unit]]));
      }
      const table = el('table');
      table.append(factRows(MAIN, facts, per, true));
      const others = factRows(OTHERS, facts, per, false);
      if (others.childElementCount) table.append(others);
      box.replaceChildren(both('h2', '', MSG.factsTitle), size, table);
    }

    for (const [key, button] of Object.entries(buttons)) {
      button.type = 'button';
      button.disabled = !facts.has[key];
      button.addEventListener('click', () => { basis = key; draw(key); });
      toggle.append(button);
    }
    panel.append(toggle);
    if (!facts.has.serving && !entered) panel.append(both('p', 'nu-basis-note', MSG.noServing));
    if (!facts.has['100g']) panel.append(both('p', 'nu-basis-note', MSG.noPer100));
    if (facts.prepared) panel.append(both('p', 'nu-basis-note', MSG.prepared));
    panel.append(box);
    draw(facts.has[basis] ? basis : facts.has['100g'] ? '100g' : 'serving');
    return panel;
  }

  /* ---------- Numbers typed in from the label ---------- */

  const form = $('nu-form');
  const formError = $('nu-form-error');
  // Form boxes and the database keys they fill. Salt is handled apart.
  const BOXES = { calories: 'energy-kcal', fat: 'fat', saturated: 'saturated-fat', sugars: 'sugars', fiber: 'fiber', protein: 'proteins' };
  const SALT_PER_SODIUM = 2.5;
  let formCode = null; // the barcode the form was last filled for
  let formProduct = {};

  // Reads 1.5, 1,5 and ١٫٥ alike. Empty gives null, anything unreadable NaN.
  function typed(name) {
    const text = form.elements[name].value.trim()
      .replace(/[٠-٩]/g, (digit) => digit.charCodeAt(0) - 0x660)
      .replace(/[,٫،]/, '.');
    if (!text) return null;
    return /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  }

  function chosenType() {
    return form.elements.type.value;
  }

  function fitForm() {
    const type = chosenType();
    form.elements.sweeteners.closest('label').hidden = type !== 'drink';
    $('nu-numbers').hidden = type === 'water';
  }

  function labelButton(text, product, code) {
    const button = both('button', 'nu-btn nu-enter' + (text === 'edit' ? ' nu-plain' : ''), MSG[text]);
    button.type = 'button';
    button.addEventListener('click', () => {
      openForm(product, code);
      if (text === 'scanLabel') photoFile.click();
    });
    return button;
  }

  function labelButtons(product, code) {
    const box = el('div', 'nu-actions nu-enter');
    const type = labelButton('enter', product, code);
    type.classList.add('nu-plain');
    box.append(labelButton('scanLabel', product, code), type);
    return box;
  }

  function openForm(product, code) {
    if (code !== formCode) {
      form.reset();
      clearPhoto();
      formCode = code;
      formProduct = product;
      const type = window.nutriType(product.categories_tags || []);
      if (type) form.elements.type.value = type;
      $('nu-type-note').hidden = !type;
      // Start from what the database has. Powders and noodles are scored as
      // prepared, so their dry values would give a wrong score.
      const facts = factReader(product);
      const dry = (product.misc_tags || []).includes('en:nutriscore-missing-prepared-nutrition-data');
      if (facts && facts.has['100g'] && !dry) {
        const fill = (name, value) => { if (value !== null) form.elements[name].value = number(value); };
        for (const [name, key] of Object.entries(BOXES)) fill(name, facts.read(key, '100g'));
        const salt = facts.read('salt', '100g');
        if (salt !== null) fill('salt', salt / SALT_PER_SODIUM * 1000);
      }
    }
    clearErrors();
    fitForm();
    show('nu-label');
    $('nu-label').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function clearErrors() {
    formError.replaceChildren();
    form.querySelectorAll('[aria-invalid]').forEach((box) => box.removeAttribute('aria-invalid'));
  }

  function formFails(message, boxes = []) {
    for (const name of boxes) form.elements[name].setAttribute('aria-invalid', 'true');
    formError.replaceChildren(...message.map((line) => both('p', '', line)));
    if (boxes.length) form.elements[boxes[0]].focus();
  }

  function calculate(event) {
    event.preventDefault();
    clearErrors();
    const type = chosenType();
    if (!type) return formFails([MSG.pickType]);

    const { product_name, product_name_en, product_name_ar, brands, quantity } = formProduct;
    const unit = type === 'drink' || type === 'water' ? 'ml' : 'g';
    const product = { product_name, product_name_en, product_name_ar, brands, quantity, product_quantity_unit: unit };
    let noFiber = false;
    const values = {};

    if (type !== 'water') {
      const needed = ['amount', 'calories', 'saturated', 'sugars', 'salt', 'protein'];
      if (type === 'fat') needed.push('fat'); // its score uses the share of saturated fat
      const read = {};
      for (const name of ['amount', ...Object.keys(BOXES), 'salt']) read[name] = typed(name);
      const wrong = Object.keys(read).filter((name) => Number.isNaN(read[name]) || (read[name] === null && needed.includes(name)));
      if (read.amount === 0) wrong.unshift('amount');
      if (wrong.length) return formFails([MSG.badNumbers], wrong);

      const per100 = 100 / read.amount;
      for (const [name, key] of Object.entries(BOXES)) {
        if (read[name] !== null) values[key + '_100g'] = read[name] * per100;
      }
      const salt = (form.elements.saltUnit.value === 'sodium' ? read.salt / 1000 * SALT_PER_SODIUM : read.salt) * per100;
      values.salt_100g = salt;
      values.sodium_100g = salt / SALT_PER_SODIUM;
      noFiber = read.fiber === null;
      if (read.amount !== 100) product.serving_quantity = read.amount;
      product.nutriments = values;
      const problems = impossible(factReader(product), unit);
      if (problems.length) return formFails([MSG.recheck, ...problems]);
    }

    product.nutriscore_data = window.nutriGrade(type, {
      energy: values['energy-kcal_100g'] * 4.184,
      saturated: values['saturated-fat_100g'],
      fat: values.fat_100g,
      sugars: values.sugars_100g,
      salt: values.salt_100g,
      proteins: values.proteins_100g,
      fiber: values.fiber_100g || 0,
      fruits: Number(form.elements.fruits.value),
      sweeteners: form.elements.sweeteners.checked,
    });
    product.nutrition_grades = product.nutriscore_data.grade;
    showProduct(product, formCode, { noFiber });
    window.scrollTo(0, 0);
  }

  /* ---------- Numbers read from a photo of the label ---------- */

  const photoFile = $('nu-photo-file');
  const photoState = $('nu-photo-state');
  const photoBar = $('nu-photo-bar');
  const photoView = $('nu-photo-view');
  const PHOTO_MAX = 3200; // longest side; phones run out of memory on more
  const FROM_LABEL = { amount: 'amount', calories: 'calories', fat: 'fat', saturated: 'saturated', sodium: 'salt', sugars: 'sugars', fiber: 'fiber', protein: 'protein' };
  let reader = null;

  function stopReader() {
    if (reader) reader.terminate(); // also frees the memory the reader took
    reader = null;
    photoBar.hidden = true;
  }

  function clearDoubts() {
    form.querySelectorAll('.nu-doubt').forEach((field) => field.classList.remove('nu-doubt'));
  }

  function clearPhoto() {
    stopReader();
    clearDoubts();
    photoState.replaceChildren();
    if (photoView.src) URL.revokeObjectURL(photoView.src);
    photoView.removeAttribute('src');
    photoView.hidden = true;
  }

  function photoSays(key) {
    photoState.replaceChildren(both('p', 'nu-photo-' + key, MSG[key]));
  }

  async function pixels(picture) {
    await picture.decode();
    const scale = Math.min(1, PHOTO_MAX / Math.max(picture.naturalWidth, picture.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(picture.naturalWidth * scale);
    canvas.height = Math.round(picture.naturalHeight * scale);
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = pen.getImageData(0, 0, canvas.width, canvas.height);
    canvas.width = 0; // iPhones keep canvas memory until told otherwise
    return { data, width, height };
  }

  async function readPhoto() {
    const file = photoFile.files[0];
    photoFile.value = ''; // so that the same photo can be picked again
    if (!file) return;
    clearPhoto();
    clearErrors();
    photoView.src = URL.createObjectURL(file);
    photoView.hidden = false;
    photoSays('reading');
    const worker = reader = new Worker('/nutri/label-worker.js');
    const end = (key) => { if (reader === worker) { stopReader(); photoSays(key); } };
    worker.onerror = () => end('readerFailed');
    worker.onmessage = ({ data }) => {
      if (reader !== worker) return;
      if (data.failed) return end(data.failed === 'load' ? 'readerFailed' : 'readNone');
      if (data.result) { stopReader(); return fillFromLabel(data.result); }
      const key = data.step === 'load' ? 'gettingReader' : 'reading';
      if (!photoState.querySelector('.nu-photo-' + key)) photoSays(key);
      photoBar.hidden = false;
      photoBar.value = data.progress;
    };
    let image;
    try { image = await pixels(photoView); } catch (error) { return end('readNone'); }
    if (reader === worker) worker.postMessage(image, [image.data.buffer]);
  }

  // Every box is replaced, so no number from the database or an earlier photo is
  // left among those of this label. What was not read stays empty and marked.
  function fillFromLabel({ values, check }) {
    const names = Object.keys(FROM_LABEL);
    if (names.filter((name) => name in values).length < 3) return photoSays('readNone');
    form.elements.saltUnit.value = 'sodium';
    let marked = 0;
    for (const name of names) {
      const box = form.elements[FROM_LABEL[name]];
      box.value = name in values ? String(values[name]) : '';
      if (!(name in values) || check.includes(name)) { box.closest('.nu-field').classList.add('nu-doubt'); marked++; }
    }
    photoSays(marked ? 'readSome' : 'readAll');
  }

  $('nu-photo-take').addEventListener('click', () => photoFile.click());
  photoFile.addEventListener('change', readPhoto);
  form.addEventListener('input', ({ target }) => {
    const field = target.closest('.nu-field');
    if (field) field.classList.remove('nu-doubt');
  });

  form.addEventListener('submit', calculate);
  form.addEventListener('change', fitForm);
  form.addEventListener('input', clearErrors);
  $('nu-form-cancel').addEventListener('click', () => { stopReader(); show('nu-result'); });

  /* ---------- Buttons ---------- */

  $('nu-open').addEventListener('click', startCamera);
  $('nu-next').addEventListener('click', startCamera);
  flash.addEventListener('click', toggleFlash);
  $('nu-stop').addEventListener('click', () => { stopCamera(); show('nu-start'); });

  // Phones freeze the camera in the background, so close it and offer a fresh start.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && stream) { stopCamera(); show('nu-start'); }
  });
})();
