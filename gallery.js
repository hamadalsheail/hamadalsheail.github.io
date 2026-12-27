// Renders the gallery grid from the generated manifest, then hands the new
// figures to the shared lightbox.
(function () {
  const grid = document.getElementById('gallery-grid');
  const empty = document.getElementById('gallery-empty');
  if (!grid) return;

  const photos = Array.isArray(window.GALLERY) ? window.GALLERY : [];

  if (!photos.length) {
    empty.hidden = false;
    return;
  }

  const frag = document.createDocumentFragment();
  photos.forEach((photo, i) => {
    const fig = document.createElement('figure');
    const img = document.createElement('img');
    // Sizes and loading go before src: without them every photo starts out
    // zero-high, counts as visible, and downloads at once.
    img.loading = i < 6 ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.width = photo.width;
    img.height = photo.height;
    img.alt = photo.alt || '';
    if (photo.altAr) img.dataset.altAr = photo.altAr;
    const small = (w) => photo.src.replace('img/gallery/', 'img/w/' + w + '/').replace(/\.\w+$/, '.webp') + ' ' + w + 'w';
    img.sizes = '(max-width: 620px) calc(100vw - 2.5rem), (max-width: 900px) 50vw, 25vw';
    img.srcset = small(500) + ', ' + small(1100) + ', ' + photo.src + ' ' + photo.width + 'w';
    img.src = photo.src;
    fig.appendChild(img);
    frag.appendChild(fig);
  });
  grid.appendChild(frag);

  if (typeof window.initLightbox === 'function') window.initLightbox();
})();
