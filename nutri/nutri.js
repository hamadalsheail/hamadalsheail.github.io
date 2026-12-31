// Nutri Scanner: camera -> barcode -> Open Food Facts lookup -> A-E score.
// The score and the points behind it come from the database. When it has none, the
// numbers on the label can be typed in, or read from a photo by label-worker.js,
// and grade.js works the score out. One camera view does both: it finds a barcode
// by itself, and its round button photographs the nutrition facts.
// Products can also be collected into a meal, which meal.js scores.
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
  const shutter = $('nu-shutter');
  const PANELS = ['nu-start', 'nu-scan', 'nu-result', 'nu-label', 'nu-meal', 'nu-foods'];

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
    justKind: ['Only the kind of product is missing. Choose it to get the score.', 'لا ينقص إلا نوع المنتج. اختره لحساب التقييم.'],
    chooseKind: ['Choose the kind of product', 'اختر نوع المنتج'],
    complete: ['Complete the numbers', 'أكمل الأرقام'],
    fromDatabase: ['Calculated from the facts in the database. Fruit, vegetables and legumes were counted as under 40%.', 'حُسب التقييم من الحقائق المسجلة في قاعدة البيانات، واحتُسبت نسبة الفواكه والخضار والبقوليات أقل من 40%.'],
    noFiberListed: ['Fiber is not listed and was counted as zero, so the real score may be better.', 'الألياف غير مذكورة وحُسبت صفرًا، فقد يكون التقييم الحقيقي أفضل.'],
    noSweeteners: ['It was scored as having no sweeteners. If it has any, edit the numbers.', 'حُسب التقييم على أنه بلا مُحلّيات. إن كان يحتوي عليها، فعدّل الأرقام.'],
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
    mealStart: ['Rate a meal', 'قيّم وجبة'],
    amountEaten: ['Amount you eat', 'الكمية التي تتناولها'],
    amountHint: ['Weigh it the way the label counts it: dry for pasta and rice, for example.', 'احسبها كما يحسبها الملصق، فالمعكرونة والأرز مثلًا قبل الطبخ.'],
    addToMeal: ['Add to meal', 'أضف إلى الوجبة'],
    badAmount: ['Enter an amount above zero.', 'أدخل كمية أكبر من صفر.'],
    cannotAdd: ['To add this product to a meal, enter its label numbers first.', 'لإضافة هذا المنتج إلى وجبة، أدخل أرقام ملصقه أولًا.'],
    mealTitle: ['Meal score', 'تقييم الوجبة'],
    drinksTitle: ['Drinks score', 'تقييم المشروبات'],
    drinksApart: ['Drinks have their own scale, so they are scored apart from the food.', 'للمشروبات مقياس خاص، لذلك تُقيَّم وحدها.'],
    waterLeftOut: ['Plain water is left out of this score, because it would hide the sugar in the other drinks.', 'لا يدخل الماء في هذا التقييم، لأنه يخفي سكر المشروبات الأخرى.'],
    mealItems: ['In this meal', 'في هذه الوجبة'],
    mealTotal: ['Whole meal', 'الوجبة كاملة'],
    mealBasis: ['The foods are scored together, as if mixed into one dish. The letter rates the mix, not how much you eat, so check the calories too.', 'تُقيَّم الأطعمة معًا كأنها طبق واحد. والحرف يقيّم المزيج لا الكمية، فانظر إلى السعرات أيضًا.'],
    mealNoFiber: ['Fiber is missing for some products and counted as zero, so the real score may be better.', 'الألياف غير مذكورة لبعض المنتجات وحُسبت صفرًا، فقد يكون التقييم الحقيقي أفضل.'],
    mealDoubt: ['Some products have values that cannot be right, so this score may be wrong. They are marked below.', 'لبعض المنتجات قيم لا يمكن أن تكون صحيحة، فقد يكون التقييم خاطئًا. وهي محددة أدناه.'],
    noFood: ['Nothing in the list matches. Try a simpler word.', 'لا يوجد ما يطابق بحثك في القائمة. جرّب كلمة أبسط.'],
    plainFood: ['Typical values from the food database of the US Department of Agriculture. Cooked foods are plain, so add the oil, ghee and salt you cook with from the same list.', 'قيم معتادة من قاعدة بيانات الأغذية في وزارة الزراعة الأمريكية. الأطعمة المطبوخة بلا إضافات، فأضف من القائمة نفسها ما تطبخ به من زيت وسمن وملح.'],
    checkValues: ['Values look wrong', 'قيم غير صحيحة'],
    mealEmpty: ['Scan each product in the meal, or pick foods without a barcode from the list, and enter how much you eat. The page adds them up and gives the meal one score, with a separate one for drinks.', 'امسح كل منتج في الوجبة، أو اختر من القائمة الأطعمة التي بلا باركود، وأدخل الكمية التي تتناولها، فتجمعها الصفحة وتعطي الوجبة تقييمًا واحدًا، وللمشروبات تقييمًا منفصلًا.'],
    scanFirst: ['Scan first product', 'امسح أول منتج'],
    scanAnother: ['Add another product', 'أضف منتجًا آخر'],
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
  let aim = null; // the product whose label is wanted, or null
  let cameFrom = 'nu-start'; // the panel shown before the camera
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
    for (const panel of PANELS) $(panel).hidden = panel !== id;
  }

  function showResult(nodes, onRetry) {
    out.replaceChildren(...nodes);
    retry.hidden = !onRetry;
    retry.onclick = onRetry || null;
    $('nu-next').hidden = onRetry === startCamera; // both buttons would do the same
    $('nu-next').classList.toggle('nu-plain', Boolean(out.querySelector('.nu-actions.nu-enter')));
    show('nu-result');
    out.focus({ preventScroll: true });
  }

  // A product scanned from its label alone has no barcode to show.
  const LABEL_ONLY = 'label-';

  function codeLine(code) {
    const p = el('p', 'nu-code');
    if (code.startsWith(LABEL_ONLY)) return p;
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

  // target: { product, code } when only the nutrition facts of a known product are
  // wanted. Without it the camera takes a barcode or the facts, whichever comes.
  async function startCamera(target) {
    stopCamera();
    aim = target && target.product ? target : null;
    const back = PANELS.find((panel) => !$(panel).hidden);
    if (back !== 'nu-scan') cameFrom = back;
    $('nu-hint-any').hidden = Boolean(aim);
    $('nu-hint-label').hidden = !aim;
    shutter.disabled = true;
    if (!window.isSecureContext) return showMessage('insecure');
    if (!aim && !window.BarcodeDetectionAPI) return showMessage('noScanner');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return showMessage('noCamera');

    const current = run;
    show('nu-scan');
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (current !== run) return opened.getTracks().forEach((track) => track.stop());
      stream = opened;
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      if (current !== run) return;
      stopCamera();
      return showMessage(cameraError(error), { onRetry: aim ? () => startCamera(target) : startCamera });
    }
    if (current !== run) return;
    offerFlash();
    shutter.disabled = false;
    if (!aim) scan(current);
  }

  function closeCamera() {
    stopCamera();
    show(aim ? cameFrom : 'nu-start');
  }

  // Takes the part of the picture that the view shows, for label-worker.js.
  function takeLabel() {
    const { videoWidth: w, videoHeight: h } = video, view = video.getBoundingClientRect();
    if (!w || !h) return;
    const scale = Math.max(view.width / w, view.height / h);
    const width = Math.round(view.width / scale), height = Math.round(view.height / scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(video, (w - width) / 2, (h - height) / 2, width, height, 0, 0, width, height);
    const { product, code } = aim || { product: {}, code: LABEL_ONLY + Date.now() };
    if (!aim) out.replaceChildren(); // nothing to go back to but the start page
    stopCamera();
    openForm(product, code);
    canvas.toBlob((photo) => { canvas.width = 0; if (photo && formCode === code) readPhoto(photo); }, 'image/jpeg', 0.95);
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

  function gradeScale(grade) {
    const scale = el('div', 'nu-scale');
    scale.setAttribute('role', 'img');
    scale.setAttribute('aria-label', MSG.score[window.siteLang() === 'en' ? 0 : 1] + ': ' + grade);
    for (const letter of 'ABCDE') scale.append(el('span', letter === grade ? 'is-on nu-g-' + letter.toLowerCase() : '', letter));
    return scale;
  }

  // [English, Arabic]
  function productName(product) {
    const any = product.product_name || product.product_name_en || product.product_name_ar;
    return [product.product_name_en || any || MSG.unnamed[0], product.product_name_ar || any || MSG.unnamed[1]];
  }

  function nameNode(tag, className, names) {
    const node = both(tag, className, names);
    node.querySelectorAll('span').forEach((span) => { span.dir = 'auto'; });
    return node;
  }

  // entered: { type }, for numbers typed in from the label rather than read from the
  // database. A food from the list in foods.js has a portion as well.
  function showProduct(product, code, entered) {
    let grade = String(product.nutrition_grades || '').toUpperCase();
    const nodes = [];
    const known = entered || /^[A-E]$|^NOT-APPLICABLE$/.test(grade) ? null : fromDatabase(product);
    if (known && known.type && !known.missing.length) {
      const data = window.nutriGrade(known.type, { ...known.values, fiber: known.values.fiber || 0, fruits: 0 });
      product = { ...product, nutriscore_data: data, nutrition_grades: data.grade };
      grade = data.grade.toUpperCase();
    }

    if (/^[A-E]$/.test(grade)) {
      nodes.push(gradeScale(grade), whyLine(grade, product));
      if (entered && entered.portion) {
        nodes.push(both('p', 'nu-basis-note', MSG.plainFood));
      } else if (entered) {
        nodes.push(both('p', 'nu-basis-note', MSG.calculated));
        if (entered.noFiber) nodes.push(both('p', 'nu-basis-note', MSG.noFiber));
        nodes.push(labelButton('edit', product, code));
      } else if (known) {
        nodes.push(both('p', 'nu-basis-note', MSG.fromDatabase));
        if (known.values.fiber === null) nodes.push(both('p', 'nu-basis-note', MSG.noFiberListed));
        if (known.type === 'drink') nodes.push(both('p', 'nu-basis-note', MSG.noSweeteners));
        nodes.push(labelButton('edit', product, code));
      }
    } else if (grade === 'NOT-APPLICABLE') {
      nodes.push(both('p', 'nu-msg', MSG.notCovered));
    } else if (known) {
      // Most of it is in the database: ask only for the rest.
      const { missing } = known;
      const names = (language) => missing.map((name) => MISSING[name][language]);
      const text = missing.length
        ? ['The database is missing: ' + names(0).join(', ') + '. Add it from the package to get the score. The other numbers are already filled in.',
          'ينقص قاعدة البيانات: ' + names(1).join('، ') + '. أضف ما ينقص من العبوة لحساب التقييم، وبقية الأرقام معبأة.']
        : MSG.justKind;
      const button = both('button', 'nu-btn nu-enter', missing.length ? MSG.complete : MSG.chooseKind);
      button.type = 'button';
      button.addEventListener('click', () => openForm(product, code, missing));
      nodes.push(both('p', 'nu-msg', MSG.noScore), both('p', '', text), button);
    } else {
      nodes.push(both('p', 'nu-msg', MSG.noScore), both('p', '', MSG.canEnter), labelButtons(product, code));
    }

    const named = product.product_name || product.product_name_en || product.product_name_ar;
    if (named || !entered) nodes.push(nameNode('p', 'nu-name', productName(product)));

    const details = [product.brands, product.quantity].filter(Boolean);
    if (details.length) {
      const meta = el('p', 'nu-meta');
      details.forEach((text, i) => {
        if (i) meta.append(' · ');
        meta.append(el('bdi', '', text));
      });
      nodes.push(meta);
    }
    if (!(entered && entered.portion)) nodes.push(codeLine(code));
    if (/^[A-E]$/.test(grade)) nodes.push(mealAdder(product, code, entered));
    nodes.push(factsPanel(product, entered));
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

  const MISSING = {
    calories: ['calories', 'السعرات الحرارية'],
    fat: ['total fat', 'مجموع الدهون'],
    saturated: ['saturated fat', 'الدهون المشبعة'],
    salt: ['sodium or salt', 'الصوديوم أو الملح'],
    sugars: ['total sugars', 'مجموع السكريات'],
    protein: ['protein', 'البروتين'],
  };

  // Dry values of powders and noodles would give a wrong score.
  function soldDry(product) {
    return (product.misc_tags || []).includes('en:nutriscore-missing-prepared-nutrition-data');
  }

  // What the database has towards a score it did not give: { type, values, missing }.
  // Null when it has too little, or numbers that cannot be right.
  function fromDatabase(product) {
    const facts = factReader(product);
    if (!facts || !facts.has['100g'] || soldDry(product)) return null;
    const type = window.nutriType(product.categories_tags || []);
    const unit = type === 'drink' || type === 'water' ? 'ml' : baseUnit(product);
    if (impossible(facts, unit).length) return null;
    const { energy, saturated, fat, sugars, salt, proteins, fiber } = valuesPer100(product);
    const values = { energy, saturated, fat, sugars, salt, proteins, fiber };
    const needed = { calories: energy, saturated, salt, sugars, protein: proteins };
    if (type === 'fat') needed.fat = fat;
    const missing = type === 'water' ? [] : Object.keys(MISSING).filter((name) => needed[name] === null);
    return missing.length > 2 ? null : { type, values, missing };
  }

  // Reads 1.5, 1,5 and ١٫٥ alike. Empty gives null, anything unreadable NaN.
  function readNumber(input) {
    const text = input.value.trim()
      .replace(/[٠-٩]/g, (digit) => digit.charCodeAt(0) - 0x660)
      .replace(/[,٫،]/, '.');
    if (!text) return null;
    return /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  }

  function typed(name) {
    return readNumber(form.elements[name]);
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
    button.addEventListener('click', () => (text === 'scanLabel' ? startCamera({ product, code }) : openForm(product, code)));
    return button;
  }

  function labelButtons(product, code) {
    const box = el('div', 'nu-actions nu-enter');
    const type = labelButton('enter', product, code);
    type.classList.add('nu-plain');
    box.append(labelButton('scanLabel', product, code), type);
    return box;
  }

  // missing: the boxes the database left empty, when only they are asked for.
  function openForm(product, code, missing) {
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
      if (facts && facts.has['100g'] && !soldDry(product)) {
        // Numbers copied from a label per serving go back in the same way, so
        // that they match the package.
        const perServing = facts.has.serving && facts.serving > 0 && (product.misc_tags || []).includes('en:nutrition-data-per-serving');
        const per = perServing ? 'serving' : '100g';
        if (perServing) form.elements.amount.value = number(facts.serving);
        const fill = (name, value) => { if (value !== null) form.elements[name].value = number(value); };
        for (const [name, key] of Object.entries(BOXES)) fill(name, facts.read(key, per));
        const salt = facts.read('salt', per);
        if (salt !== null) fill('salt', salt / SALT_PER_SODIUM * 1000);
      }
    }
    clearErrors();
    fitForm();
    show('nu-label');
    $('nu-label').focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (!missing) return;
    if (!chosenType()) return formFails([MSG.pickType]);
    const size = form.elements.amount.value;
    if (missing.length) formFails([['Copy this from the package, for ' + size + ' g or ml.', 'انقل هذا الرقم من العبوة لكل ' + size + ' غ أو مل.']], missing);
  }

  function clearErrors() {
    formError.replaceChildren();
    form.querySelectorAll('[aria-invalid]').forEach((box) => box.removeAttribute('aria-invalid'));
    form.querySelectorAll('.nu-missing').forEach((part) => part.classList.remove('nu-missing'));
  }

  function formFails(message, boxes = []) {
    for (const name of boxes) form.elements[name].setAttribute('aria-invalid', 'true');
    // The message stands at the first part to correct, which is brought into
    // view: the form is longer than a phone screen.
    const kind = $('nu-kind');
    const [first] = form.querySelectorAll('[aria-invalid]');
    if (message[0] === MSG.pickType) {
      kind.classList.add('nu-missing');
      kind.querySelector('.nu-choices').before(formError);
    } else if (first) {
      form.querySelectorAll('[aria-invalid]').forEach((box) => box.closest('.nu-field').classList.add('nu-missing'));
      first.closest('.nu-field').before(formError);
    } else {
      form.querySelector('.nu-actions').before(formError);
    }
    formError.replaceChildren(...message.map((line) => both('p', '', line)));
    if (kind.classList.contains('nu-missing')) {
      form.elements.type[0].focus({ preventScroll: true });
      kind.scrollIntoView({ block: 'center' });
    } else if (first) {
      first.focus({ preventScroll: true });
      first.closest('.nu-field').scrollIntoView({ block: 'center' });
    }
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
    showProduct(product, formCode, { noFiber, type });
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

  async function readPhoto(file) {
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

  $('nu-photo-take').addEventListener('click', () => startCamera({ product: formProduct, code: formCode }));
  $('nu-photo-pick').addEventListener('click', () => photoFile.click());
  photoFile.addEventListener('change', () => {
    const file = photoFile.files[0];
    photoFile.value = ''; // so that the same photo can be picked again
    if (file) readPhoto(file);
  });
  form.addEventListener('input', ({ target }) => {
    const field = target.closest('.nu-field');
    if (field) field.classList.remove('nu-doubt');
  });

  form.addEventListener('submit', calculate);
  form.addEventListener('change', fitForm);
  form.addEventListener('input', clearErrors);
  $('nu-form-cancel').addEventListener('click', () => { stopReader(); show(out.children.length ? 'nu-result' : 'nu-start'); });

  /* ---------- Meal ---------- */

  const MEAL_KEY = 'nutriMeal';
  const KJ_PER_KCAL = 4.184;
  // meal.js's names for the values, and the database's.
  const PER_100 = { energy: 'energy', fat: 'fat', saturated: 'saturated-fat', carbs: 'carbohydrates', sugars: 'sugars', salt: 'salt', proteins: 'proteins', fiber: 'fiber' };
  // What a product must have to be scored, beside its fiber.
  const NEEDED = ['energy', 'saturated', 'sugars', 'salt', 'proteins'];
  let meal = loadMeal();
  let cleared = [];

  // Kept until the tab closes, so a reload does not lose a half-scanned meal.
  function loadMeal() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(MEAL_KEY));
      return Array.isArray(saved) ? saved.filter((item) => item && item.per100 && item.amount > 0) : [];
    } catch (error) {
      return [];
    }
  }

  function saveMeal() {
    try { sessionStorage.setItem(MEAL_KEY, JSON.stringify(meal)); } catch (error) { /* storage is off: the meal lasts until reload */ }
    const text = meal.length ? ['My meal (' + meal.length + ')', 'وجبتي (' + meal.length + ')'] : MSG.mealStart;
    for (const button of document.querySelectorAll('.nu-open-meal')) {
      button.replaceChildren(...both('span', '', text).childNodes);
    }
    $('nu-result-meal').hidden = !meal.length;
  }

  function productType(product, entered) {
    if (entered) return entered.type;
    const data = product.nutriscore_data || {};
    const is = (flag) => Boolean(Number(data[flag])); // the database mixes 1, '1' and true
    if (is('is_water')) return 'water';
    if (is('is_beverage')) return 'drink';
    if (is('is_cheese')) return 'cheese';
    if (is('is_fat_oil_nuts_seeds')) return 'fat';
    return is('is_red_meat_product') ? 'meat' : 'food';
  }

  // Values per 100 g or ml, as the product was scored; null for each one missing.
  function valuesPer100(product) {
    const stored = product.nutriments || {};
    const components = (product.nutriscore_data || {}).components || {};
    const parts = [...(components.negative || []), ...(components.positive || [])];
    const num = (value) => (value === undefined || value === null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
    const scored = (id) => num((parts.find((part) => part.id === id) || {}).value);
    const readForm = (suffix) => {
      const at = (key) => num(stored[key + suffix + '_100g']);
      const values = {};
      for (const [name, key] of Object.entries(PER_100)) values[name] = at(key);
      if (values.energy === null && at('energy-kcal') !== null) values.energy = at('energy-kcal') * KJ_PER_KCAL;
      if (values.salt === null && at('sodium') !== null) values.salt = at('sodium') * SALT_PER_SODIUM;
      return values;
    };
    // Powders are scored as prepared: use the set of values the score was built on.
    const energy = scored('energy');
    const forms = [readForm(''), readForm('_prepared')];
    const values = forms.find((form) => energy !== null && form.energy !== null && Math.abs(form.energy - energy) <= 1 + energy * 0.02)
      || forms.find((form) => form.energy !== null) || forms[0];
    values.fruits = Math.min(scored('fruits_vegetables_legumes') || 0, 100); // the database's estimates can pass 100
    return values;
  }

  function mealItem(product, code, entered) {
    const type = productType(product, entered);
    const water = type === 'water';
    const per100 = water ? {} : valuesPer100(product);
    const needed = type === 'fat' ? [...NEEDED, 'fat'] : NEEDED;
    if (!water && needed.some((key) => per100[key] === null)) return null;
    const facts = factReader(product);
    const unit = scoreUnit(product);
    const sweetener = (((product.nutriscore_data || {}).components || {}).negative || []).find((part) => part.id === 'non_nutritive_sweeteners');
    return {
      code,
      name: productName(product),
      grade: String(product.nutrition_grades).toUpperCase(),
      type,
      unit,
      per100,
      sweeteners: Boolean(sweetener && sweetener.points > 0),
      doubt: Boolean(facts && impossible(facts, facts.prepared ? unit : baseUnit(product)).length),
    };
  }

  function unitNode(unit) {
    return both('span', 'nu-unit', [unit, UNIT_AR[unit]]);
  }

  function amountInput(value) {
    const input = el('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.value = value;
    return input;
  }

  // The box under a scored product that puts it in the meal.
  function mealAdder(product, code, entered) {
    const item = mealItem(product, code, entered);
    if (!item) {
      const box = el('div', 'nu-adder');
      box.append(both('p', 'nu-basis-note', MSG.cannotAdd), labelButton('enter', product, code));
      return box;
    }
    const box = el('form', 'nu-adder');
    box.noValidate = true;
    const serving = Number(product.serving_quantity);
    const sameUnit = !product.serving_quantity_unit || product.serving_quantity_unit === item.unit;
    const input = amountInput(serving > 0 && sameUnit ? number(serving) : '');
    const label = el('label', 'nu-field');
    label.append(both('span', '', MSG.amountEaten), input, unitNode(item.unit));
    const error = el('div', 'nu-form-error');
    error.setAttribute('role', 'alert');
    const button = both('button', 'nu-btn', MSG.addToMeal);
    button.type = 'submit';
    box.append(label);
    if (entered && entered.portion) {
      const [size, en, ar] = entered.portion;
      box.append(both('p', 'nu-basis-note', [size + ' ' + item.unit + ' is about ' + en + '.', size + ' ' + UNIT_AR[item.unit] + ' تساوي تقريبًا: ' + ar + '.']));
    } else if (item.unit === 'g') {
      box.append(both('p', 'nu-basis-note', MSG.amountHint));
    }
    box.append(error, button);
    input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); error.replaceChildren(); });
    box.addEventListener('submit', (event) => {
      event.preventDefault();
      const eaten = readNumber(input);
      if (!(eaten > 0)) {
        input.setAttribute('aria-invalid', 'true');
        error.replaceChildren(both('p', '', MSG.badAmount));
        return input.focus();
      }
      // The same product again adds to its amount; its values may have been edited.
      const before = meal.findIndex((other) => other.code === code && other.unit === item.unit);
      if (before < 0) meal.push({ ...item, amount: eaten });
      else meal[before] = { ...item, amount: meal[before].amount + eaten };
      cleared = [];
      saveMeal();
      openMeal();
    });
    return box;
  }

  function mealScore(title, data, unit) {
    const grade = data.grade.toUpperCase();
    return [both('h2', 'nu-meal-title', title), gradeScale(grade), whyLine(grade, { nutriscore_data: data, product_quantity_unit: unit })];
  }

  // Redrawn whenever an amount changes; the list with the amounts is not, so
  // typing keeps its place.
  function drawScore(scoreBox, totalBox) {
    const result = window.nutriMeal(meal);
    const nodes = [];
    const note = (message) => nodes.push(both('p', 'nu-basis-note', message));
    if (result.food) {
      nodes.push(...mealScore(MSG.mealTitle, result.food, 'g'));
      note(MSG.mealBasis);
    }
    if (result.drinks) {
      const box = el('div', result.food ? 'nu-drinks' : '');
      box.append(...mealScore(MSG.drinksTitle, result.drinks, 'ml'));
      if (result.food) box.append(both('p', 'nu-basis-note', MSG.drinksApart));
      if (result.waterLeftOut) box.append(both('p', 'nu-basis-note', MSG.waterLeftOut));
      nodes.push(box);
    }
    if (result.food && result.totals.fiber === null) note(MSG.mealNoFiber);
    if (meal.some((item) => item.doubt)) nodes.push(both('p', 'nu-warn', MSG.mealDoubt));
    scoreBox.replaceChildren(...nodes);

    const { totals } = result;
    const sums = { 'saturated-fat': totals.saturated, carbohydrates: totals.carbs, 'energy-kcal': totals.energy === null ? null : totals.energy / KJ_PER_KCAL };
    const facts = { read: (key) => (key in sums ? sums[key] : key in totals ? totals[key] : null) };
    const amounts = [];
    if (result.foodAmount) amounts.push([number(result.foodAmount) + ' g of food', number(result.foodAmount) + ' غ من الطعام']);
    if (result.drinkAmount) amounts.push([number(result.drinkAmount) + ' ml of drinks', number(result.drinkAmount) + ' مل من المشروبات']);
    const calories = OTHERS.filter(([key]) => key === 'energy-kcal');
    const others = OTHERS.filter(([key]) => key !== 'energy-kcal');
    const table = el('table');
    table.append(factRows([...calories, ...MAIN], facts, 'meal', true), factRows(others, facts, 'meal', false));
    totalBox.replaceChildren(both('h2', '', MSG.mealTotal), both('p', '', [amounts.map((a) => a[0]).join(', '), amounts.map((a) => a[1]).join('، ')]), table);
  }

  function mealRow(item, redraw) {
    const row = el('li', 'nu-item');
    const badge = el('b', 'nu-badge nu-g-' + item.grade.toLowerCase(), item.grade);
    badge.lang = 'en';
    const name = nameNode('span', 'nu-item-name', item.name);
    if (item.doubt) name.append(both('small', 'nu-item-doubt', MSG.checkValues));
    const input = amountInput(number(item.amount));
    const label = el('label', 'nu-item-amount');
    const hidden = nameNode('span', 'nu-sr', [MSG.amountEaten[0] + ': ' + item.name[0], MSG.amountEaten[1] + ': ' + item.name[1]]);
    label.append(hidden, input, unitNode(item.unit));
    input.addEventListener('change', () => {
      const eaten = readNumber(input);
      if (eaten > 0) {
        item.amount = eaten;
        saveMeal();
        redraw();
      } else {
        input.value = number(item.amount);
      }
    });
    const remove = el('button', 'nu-item-remove');
    remove.type = 'button';
    remove.append(el('span', '', '×'), nameNode('span', 'nu-sr', ['Remove ' + item.name[0], 'احذف ' + item.name[1]]));
    remove.firstChild.setAttribute('aria-hidden', 'true');
    remove.addEventListener('click', () => {
      meal = meal.filter((other) => other !== item);
      saveMeal();
      drawMeal();
      $('nu-meal-out').focus({ preventScroll: true });
    });
    row.append(badge, name, label, remove);
    return row;
  }

  /* Foods without a barcode, from foods.js. */

  // Spelling variants that people type for the same Arabic word, and case.
  function plain(text) {
    return text.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  }

  function openFood([id, type, en, ar, values, fruits, portion]) {
    const [kcal, proteins, fat, carbs, fiber, sugars, saturated, salt] = [0, 1, 3, 2, 4, 5, 6, 7].map((i) => values[i]);
    const data = window.nutriGrade(type, { energy: kcal * KJ_PER_KCAL, proteins, fat, fiber, sugars, saturated, salt, fruits });
    showProduct({
      product_name_en: en,
      product_name_ar: ar,
      product_name: en,
      product_quantity_unit: type === 'drink' || type === 'water' ? 'ml' : 'g',
      serving_quantity: portion[0],
      nutrition_grades: data.grade,
      nutriscore_data: data,
      nutriments: {
        'energy-kcal_100g': kcal, energy_100g: kcal * KJ_PER_KCAL, proteins_100g: proteins, carbohydrates_100g: carbs, fat_100g: fat, fiber_100g: fiber,
        sugars_100g: sugars, 'saturated-fat_100g': saturated, salt_100g: salt, sodium_100g: salt / SALT_PER_SODIUM,
      },
    }, 'food:' + id, { type, portion });
    $('nu-result-meal').hidden = false; // the way back when the wrong food was picked
    window.scrollTo(0, 0);
  }

  function drawFoods() {
    const wanted = plain($('nu-food-search').value);
    const nodes = [];
    for (const [title, foods] of window.nutriFoods) {
      const found = foods.filter((food) => plain(food[2]).includes(wanted) || plain(food[3]).includes(wanted));
      if (!found.length) continue;
      const list = el('ul', 'nu-food-list');
      for (const food of found) {
        const button = both('button', '', [food[2], food[3]]);
        button.type = 'button';
        button.addEventListener('click', () => openFood(food));
        const row = el('li');
        row.append(button);
        list.append(row);
      }
      nodes.push(both('h3', '', title), list);
    }
    if (!nodes.length) nodes.push(both('p', '', MSG.noFood));
    $('nu-food-out').replaceChildren(...nodes);
  }

  function openFoods() {
    $('nu-food-search').value = '';
    drawFoods();
    show('nu-foods');
    $('nu-foods').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function drawMeal() {
    const nodes = [];
    if (meal.length) {
      const scoreBox = el('div');
      const totalBox = el('div', 'nu-facts');
      const redraw = () => drawScore(scoreBox, totalBox);
      const list = el('ul', 'nu-items');
      for (const item of meal) list.append(mealRow(item, redraw));
      redraw();
      nodes.push(scoreBox, both('h2', 'nu-meal-title', MSG.mealItems), list, totalBox);
    } else {
      nodes.push(both('h2', 'nu-meal-title', MSG.mealStart), both('p', '', MSG.mealEmpty));
    }
    $('nu-meal-out').replaceChildren(...nodes);
    $('nu-meal-scan').replaceChildren(...both('span', '', meal.length ? MSG.scanAnother : MSG.scanFirst).childNodes);
    $('nu-meal-clear').hidden = !meal.length;
    $('nu-meal-undo').hidden = !cleared.length;
    $('nu-meal-back').hidden = meal.length > 0;
  }

  function openMeal() {
    drawMeal();
    show('nu-meal');
    $('nu-meal-out').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  // Swaps the meal for another one, so clearing can be undone.
  function replaceMeal(next, old) {
    meal = next;
    cleared = old;
    saveMeal();
    openMeal();
  }

  $('nu-meal-scan').addEventListener('click', startCamera);
  $('nu-meal-food').addEventListener('click', openFoods);
  $('nu-food-search').addEventListener('input', drawFoods);
  $('nu-food-back').addEventListener('click', openMeal);
  $('nu-meal-clear').addEventListener('click', () => replaceMeal([], meal));
  $('nu-meal-undo').addEventListener('click', () => replaceMeal(cleared, []));
  $('nu-meal-back').addEventListener('click', () => show('nu-start'));
  document.querySelectorAll('.nu-open-meal').forEach((button) => button.addEventListener('click', openMeal));
  saveMeal(); // names the meal buttons

  /* ---------- Buttons ---------- */

  $('nu-open').addEventListener('click', startCamera);
  $('nu-next').addEventListener('click', startCamera);
  flash.addEventListener('click', toggleFlash);
  $('nu-stop').addEventListener('click', closeCamera);
  shutter.addEventListener('click', takeLabel);

  // Phones freeze the camera in the background, so close it and offer a fresh start.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && stream) closeCamera();
  });
})();
