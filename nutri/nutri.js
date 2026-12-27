// Nutri Scanner: camera -> barcode -> Open Food Facts lookup -> A-E score.
// The score is the grade stored in the database; nothing is calculated here.
(function () {
  const API = 'https://world.openfoodfacts.org/api/v2/product/';
  const FIELDS = 'product_name,product_name_ar,product_name_en,brands,quantity,nutrition_grades';
  const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  const SCAN_EVERY_MS = 150;
  const LOOKUP_TIMEOUT_MS = 12000;

  const $ = (id) => document.getElementById(id);
  const video = $('nu-video');
  const out = $('nu-out');
  const retry = $('nu-retry');

  // [English, Arabic]
  const MSG = {
    loading: ['Looking up the product…', 'جارٍ البحث عن المنتج…'],
    notFound: ['This product is not in the database.', 'هذا المنتج غير موجود في قاعدة البيانات.'],
    noScore: ['This product has no score yet.', 'لا يوجد تقييم لهذا المنتج بعد.'],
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
  };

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
    for (const panel of ['nu-start', 'nu-scan', 'nu-result']) $(panel).hidden = panel !== id;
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
    if (code) nodes.push(codeLine(code));
    showResult(nodes, onRetry);
  }

  /* ---------- Camera ---------- */

  function stopCamera() {
    run++;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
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

  function showProduct(product, code) {
    const grade = String(product.nutrition_grades || '').toUpperCase();
    const nodes = [];

    if (/^[A-E]$/.test(grade)) {
      const scale = el('div', 'nu-scale');
      scale.setAttribute('role', 'img');
      scale.setAttribute('aria-label', MSG.score[window.siteLang() === 'en' ? 0 : 1] + ': ' + grade);
      for (const letter of 'ABCDE') scale.append(el('span', letter === grade ? 'is-on' : '', letter));
      nodes.push(scale);
    } else {
      nodes.push(both('p', 'nu-msg', MSG.noScore));
    }

    const any = product.product_name || product.product_name_en || product.product_name_ar;
    const name = both('p', 'nu-name', [
      product.product_name_en || any || MSG.unnamed[0],
      product.product_name_ar || any || MSG.unnamed[1],
    ]);
    name.querySelectorAll('span').forEach((span) => { span.dir = 'auto'; });
    nodes.push(name);

    const details = [product.brands, product.quantity].filter(Boolean);
    if (details.length) {
      const meta = el('p', 'nu-meta');
      details.forEach((text, i) => {
        if (i) meta.append(' · ');
        meta.append(el('bdi', '', text));
      });
      nodes.push(meta);
    }
    nodes.push(codeLine(code));
    showResult(nodes);
  }

  /* ---------- Buttons ---------- */

  $('nu-open').addEventListener('click', startCamera);
  $('nu-next').addEventListener('click', startCamera);
  $('nu-stop').addEventListener('click', () => { stopCamera(); show('nu-start'); });

  // Phones freeze the camera in the background, so close it and offer a fresh start.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && stream) { stopCamera(); show('nu-start'); }
  });
})();
