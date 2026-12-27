// Lightbox for every photograph on the page.
// Exposed as window.initLightbox() so the gallery can re-run it after rendering.
(function () {
  const SELECTOR =
    '.hero-strip figure, .grid figure, .about figure, .showcase-image, .gallery-grid figure, .post-cover, .post-body figure, .post-body p > img';

  const box = document.getElementById('lightbox');
  if (!box) return;

  const img = document.getElementById('lb-img');
  const cap = document.getElementById('lb-cap');
  const closeBtn = box.querySelector('.lb-close');
  const prevBtn = box.querySelector('.lb-prev');
  const nextBtn = box.querySelector('.lb-next');

  let images = [];
  let index = 0;
  let lastFocused = null;
  let closeTimer = 0;
  const isArabic = () => document.documentElement.lang === 'ar';

  function show(i) {
    if (!images.length) return;
    index = (i + images.length) % images.length;
    const source = images[index];
    img.src = source.src; // the full-size file, not the small copy in the grid
    img.alt = source.alt;
    cap.textContent = source.alt;
  }

  function open(i) {
    clearTimeout(closeTimer); // reopened while still fading out
    lastFocused = document.activeElement;
    show(i);
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    // Focus the dialog, not a button — a stray Enter/Space shouldn't fire an action.
    // preventScroll: focusing a fixed-position element otherwise yanks the page to the top.
    box.focus({ preventScroll: true });
  }

  function close() {
    box.classList.remove('is-open');
    document.body.style.overflow = '';
    closeTimer = setTimeout(() => {
      box.hidden = true;
      img.src = '';
    }, 250);
    if (lastFocused) lastFocused.focus({ preventScroll: true });
  }

  // Photo descriptions follow the site language; those without an Arabic one
  // (data-alt-ar) keep what they have.
  function localize() {
    images.forEach((el) => {
      if (el.dataset.altAr) {
        if (el.dataset.altEn === undefined) el.dataset.altEn = el.alt;
        el.alt = isArabic() ? el.dataset.altAr : el.dataset.altEn;
      }
      const trigger = el.closest('[data-lb-bound]');
      if (trigger) trigger.setAttribute('aria-label', (isArabic() ? 'تكبير الصورة: ' : 'View larger: ') + el.alt);
    });
  }

  // Re-scannable: picks up figures added to the DOM after load.
  function collect() {
    const figures = Array.from(document.querySelectorAll(SELECTOR));
    const imgOf = (f) => (f.tagName === 'IMG' ? f : f.querySelector('img'));
    images = figures.map(imgOf).filter(Boolean);

    figures.forEach((trigger) => {
      if (trigger.dataset.lbBound) return;
      trigger.dataset.lbBound = 'true';
      const el = imgOf(trigger);
      if (!el) return;
      trigger.setAttribute('tabindex', '0');
      trigger.setAttribute('role', 'button');
      trigger.addEventListener('click', () => open(images.indexOf(el)));
      trigger.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open(images.indexOf(el));
        }
      });
    });
    localize();
  }

  closeBtn.addEventListener('click', close);
  prevBtn.addEventListener('click', () => show(index - 1));
  nextBtn.addEventListener('click', () => show(index + 1));
  box.addEventListener('click', (e) => {
    if (e.target === box || e.target === img.parentElement) close();
  });

  document.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    // In Arabic the photos run right to left, so the left arrow is "next".
    const forward = isArabic() ? 'ArrowLeft' : 'ArrowRight';
    const back = isArabic() ? 'ArrowRight' : 'ArrowLeft';
    if (e.key === forward) show(index + 1);
    if (e.key === back) show(index - 1);
  });

  document.addEventListener('langchange', localize);
  window.initLightbox = collect;
  collect();
})();
