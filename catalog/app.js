(function () {
  var API = String(window.CATALOG_API_URL || 'http://localhost:4000').replace(/\/$/, '');

  var PAGE_SIZE = 24;

  var state = {
    items: [],
    categories: [],
    subcategories: [],
    query: '',
    category: 'All',
    subcategory: 'All',
    sort: 'name',
    inStockOnly: false,
    newArrivalsOnly: false,
    page: 1,
    loaded: false,
  };

  var els = {
    listView: document.getElementById('list-view'),
    detailView: document.getElementById('detail-view'),
    search: document.getElementById('search'),
    sort: document.getElementById('sort'),
    inStock: document.getElementById('in-stock'),
    newArrivals: document.getElementById('new-arrivals'),
    chips: document.getElementById('category-chips'),
    subchips: document.getElementById('subcategory-chips'),
    filter: document.getElementById('category-filter'),
    subfilter: document.getElementById('subcategory-filter'),
    popup: document.getElementById('category-popup'),
    subpopup: document.getElementById('subcategory-popup'),
    options: document.getElementById('category-options'),
    suboptions: document.getElementById('subcategory-options'),
    closeCategories: document.getElementById('category-close'),
    closeSubcategories: document.getElementById('subcategory-close'),
    count: document.getElementById('result-count'),
    status: document.getElementById('status'),
    grid: document.getElementById('grid'),
    pager: document.getElementById('pager'),
    back: document.getElementById('back'),
    detailStatus: document.getElementById('detail-status'),
    detail: document.getElementById('detail'),
  };

  function money(value) {
    var amount = Number(value) || 0;
    return '$' + amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function imageUrl(item, imageId) {
    if (imageId != null) return API + '/api/catalog/' + item.id + '/images/' + imageId;
    return API + '/api/catalog/' + item.id + '/image';
  }

  function photoHtml(item, className) {
    if (item.hasImage) {
      return '<img src="' + esc(imageUrl(item)) + '" alt="" loading="lazy" onerror="this.remove()" />';
    }
    var initial = esc((item.title || '?').trim().charAt(0).toUpperCase() || '?');
    return '<span class="no-photo" aria-hidden="true">' + initial + '</span>';
  }

  function categoryChosen() {
    return state.category && state.category !== 'All';
  }

  function filterSubcategories() {
    if (!categoryChosen()) return [];
    return Array.from(
      new Set(
        state.items
          .filter(function (item) {
            return item.category === state.category;
          })
          .map(function (item) {
            return String(item.subcategory || '').trim();
          })
          .filter(Boolean),
      ),
    ).sort(function (a, b) {
      return a.localeCompare(b, undefined, { sensitivity: 'base' });
    });
  }

  // ---------- list ----------

  function visibleItems() {
    var needle = state.query.trim().toLowerCase();
    var list = state.items.filter(function (item) {
      if (state.category !== 'All' && item.category !== state.category) return false;
      if (state.subcategory !== 'All' && item.subcategory !== state.subcategory) return false;
      if (state.inStockOnly && !(Number(item.quantity) > 0)) return false;
      if (state.newArrivalsOnly && !item.newArrival) return false;
      if (!needle) return true;
      return [item.title, item.summary, item.description, item.category, item.subcategory, item.sizes]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
    if (state.sort === 'price-asc') list.sort(function (a, b) { return a.price - b.price || a.title.localeCompare(b.title); });
    else if (state.sort === 'price-desc') list.sort(function (a, b) { return b.price - a.price || a.title.localeCompare(b.title); });
    else list.sort(function (a, b) { return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }); });
    return list;
  }

  function renderChips() {
    var names = ['All'].concat(state.categories);
    els.chips.innerHTML = names
      .map(function (name) {
        return (
          '<button type="button" class="chip" data-category="' + esc(name) + '" aria-pressed="' +
          (state.category === name ? 'true' : 'false') + '">' + esc(name) + '</button>'
        );
      })
      .join('');
    els.options.innerHTML = names
      .map(function (name) {
        return (
          '<button type="button" class="category-option" data-category="' + esc(name) + '" aria-pressed="' +
          (state.category === name ? 'true' : 'false') + '">' + esc(name) + '</button>'
        );
      })
      .join('');
    els.filter.classList.toggle('active', state.category !== 'All');

    var showSubs = categoryChosen();
    if (!showSubs) {
      state.subcategory = 'All';
      els.subchips.innerHTML = '';
      els.subchips.hidden = true;
      els.suboptions.innerHTML = '';
      els.subfilter.hidden = true;
      els.subfilter.classList.remove('active');
      closeSubcategoryPopup();
      return;
    }

    var subNames = ['All'].concat(filterSubcategories());
    els.subchips.hidden = false;
    els.subfilter.hidden = false;
    els.subchips.innerHTML = subNames
      .map(function (name) {
        return (
          '<button type="button" class="chip" data-subcategory="' + esc(name) + '" aria-pressed="' +
          (state.subcategory === name ? 'true' : 'false') + '">' + esc(name) + '</button>'
        );
      })
      .join('');
    els.suboptions.innerHTML = subNames
      .map(function (name) {
        return (
          '<button type="button" class="category-option" data-subcategory="' + esc(name) + '" aria-pressed="' +
          (state.subcategory === name ? 'true' : 'false') + '">' + esc(name) + '</button>'
        );
      })
      .join('');
    els.subfilter.classList.toggle('active', state.subcategory !== 'All');
  }

  function openCategories() {
    closeSubcategoryPopup();
    renderChips();
    els.popup.hidden = false;
    els.filter.setAttribute('aria-expanded', 'true');
  }

  function closeCategoryPopup() {
    els.popup.hidden = true;
    els.filter.setAttribute('aria-expanded', 'false');
  }

  function openSubcategories() {
    if (!categoryChosen()) return;
    closeCategoryPopup();
    renderChips();
    els.subpopup.hidden = false;
    els.subfilter.setAttribute('aria-expanded', 'true');
  }

  function closeSubcategoryPopup() {
    els.subpopup.hidden = true;
    els.subfilter.setAttribute('aria-expanded', 'false');
  }

  function chooseCategory(name) {
    state.category = name;
    state.subcategory = 'All';
  }

  function pageCount(total) {
    return Math.max(1, Math.ceil(total / PAGE_SIZE));
  }

  function resetPage() {
    state.page = 1;
  }

  function renderPager(total) {
    var pages = pageCount(total);
    if (!els.pager) return;
    if (!state.loaded || total === 0 || pages <= 1) {
      els.pager.hidden = true;
      els.pager.innerHTML = '';
      return;
    }
    state.page = Math.min(Math.max(1, state.page), pages);
    var buttons = '';
    buttons +=
      '<button type="button" class="pager-btn" data-page="' +
      (state.page - 1) +
      '" ' +
      (state.page <= 1 ? 'disabled' : '') +
      ' aria-label="Previous page">‹</button>';
    for (var page = 1; page <= pages; page += 1) {
      buttons +=
        '<button type="button" class="pager-btn" data-page="' +
        page +
        '" aria-label="Page ' +
        page +
        '"' +
        (page === state.page ? ' aria-current="page"' : '') +
        '>' +
        page +
        '</button>';
    }
    buttons +=
      '<button type="button" class="pager-btn" data-page="' +
      (state.page + 1) +
      '" ' +
      (state.page >= pages ? 'disabled' : '') +
      ' aria-label="Next page">›</button>';
    buttons += '<span class="pager-meta">Page ' + state.page + ' of ' + pages + '</span>';
    els.pager.innerHTML = buttons;
    els.pager.hidden = false;
  }

  function renderList() {
    renderChips();
    var list = visibleItems();
    var pages = pageCount(list.length);
    if (state.page > pages) state.page = pages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * PAGE_SIZE;
    var pageItems = list.slice(start, start + PAGE_SIZE);
    var showingEnd = Math.min(start + pageItems.length, list.length);
    els.count.textContent = state.loaded
      ? list.length === 0
        ? '0 items'
        : list.length === 1
          ? '1 item'
          : 'Showing ' + (start + 1) + '–' + showingEnd + ' of ' + list.length + ' items'
      : '';
    if (!state.loaded) return;
    els.status.textContent = list.length ? '' : 'No equipments match your search and filters.';
    els.grid.innerHTML = pageItems
      .map(function (item) {
        var flags = '';
        if (item.newArrival) flags += '<span class="pill new">New arrival</span>';
        if (!(Number(item.quantity) > 0)) flags += '<span class="pill out">Out of stock</span>';
        else flags += '<span class="pill available">Available</span>';
        var facts =
          '<span class="card-fact"><span class="card-fact-label">Category</span><span class="card-fact-value">' +
          esc(item.category || '—') +
          '</span></span>' +
          '<span class="card-fact"><span class="card-fact-label">Sub-category</span><span class="card-fact-value">' +
          esc(item.subcategory || '—') +
          '</span></span>' +
          '<span class="card-fact"><span class="card-fact-label">Sizes</span><span class="card-fact-value">' +
          esc(item.sizes || '—') +
          '</span></span>';
        return (
          '<button type="button" class="card" data-id="' + item.id + '">' +
            '<span class="card-photo">' +
              photoHtml(item) +
              (flags ? '<span class="card-flags">' + flags + '</span>' : '') +
            '</span>' +
            '<span class="card-body">' +
              '<span class="card-title">' + esc(item.title) + '</span>' +
              '<span class="card-facts">' + facts + '</span>' +
              '<span class="card-price">' + esc(money(item.price)) + '</span>' +
            '</span>' +
          '</button>'
        );
      })
      .join('');
    renderPager(list.length);
  }

  // ---------- detail ----------

  function galleryHtml(item) {
    var images = Array.isArray(item.images) ? item.images : [];
    if (!images.length) {
      return '<div class="detail-photo">' + photoHtml(item) + '</div>';
    }
    var arrows =
      images.length > 1
        ? '<button type="button" class="gallery-nav prev" aria-label="Previous image">‹</button>' +
          '<button type="button" class="gallery-nav next" aria-label="Next image">›</button>'
        : '';
    return (
      '<div class="detail-gallery-wrap">' +
        '<div class="detail-gallery" tabindex="0" aria-label="Item images">' +
          images
            .map(function (image, index) {
              return (
                '<div class="detail-slide">' +
                  '<img src="' + esc(imageUrl(item, image.id)) + '" alt="" loading="' + (index === 0 ? 'eager' : 'lazy') + '" onerror="this.remove()" />' +
                  '<span class="slide-count">' + (index + 1) + ' / ' + images.length + '</span>' +
                '</div>'
              );
            })
            .join('') +
        '</div>' +
        arrows +
      '</div>'
    );
  }

  function bindGalleryNav() {
    var wrap = els.detail.querySelector('.detail-gallery-wrap');
    var gallery = els.detail.querySelector('.detail-gallery');
    if (!wrap || !gallery) return;
    var slides = gallery.querySelectorAll('.detail-slide');
    if (slides.length < 2) return;
    var prev = wrap.querySelector('.gallery-nav.prev');
    var next = wrap.querySelector('.gallery-nav.next');

    function slideWidth() {
      return gallery.clientWidth || 1;
    }

    function currentIndex() {
      return Math.round(gallery.scrollLeft / slideWidth());
    }

    function goTo(index) {
      var total = slides.length;
      var nextIndex = ((index % total) + total) % total;
      gallery.scrollTo({ left: nextIndex * slideWidth(), behavior: 'smooth' });
    }

    if (prev) {
      prev.addEventListener('click', function (event) {
        event.preventDefault();
        goTo(currentIndex() - 1);
      });
    }
    if (next) {
      next.addEventListener('click', function (event) {
        event.preventDefault();
        goTo(currentIndex() + 1);
      });
    }
  }

  function renderDetail(item) {
    var inStock = Number(item.quantity) > 0;
    var summary = String(item.summary || '').trim();
    var description = String(item.description || '').trim();
    var badges =
      (item.newArrival ? '<span class="badge new">New arrival</span>' : '') +
      '<span class="badge ' + (inStock ? 'stock' : 'out') + '">' + (inStock ? 'In stock' : 'Out of stock') + '</span>';
    els.detail.innerHTML =
      galleryHtml(item) +
      '<div class="detail-info">' +
        '<h1>' + esc(item.title) + '</h1>' +
        '<div class="badges">' + badges + '</div>' +
        '<div class="detail-price">' + esc(money(item.price)) + '</div>' +
        '<div class="detail-facts">' +
          '<div class="detail-fact"><span class="detail-fact-label">Category</span><span class="detail-fact-value">' + esc(item.category || '—') + '</span></div>' +
          '<div class="detail-fact"><span class="detail-fact-label">Sub-category</span><span class="detail-fact-value">' + esc(item.subcategory || '—') + '</span></div>' +
          '<div class="detail-fact"><span class="detail-fact-label">Sizes</span><span class="detail-fact-value">' + esc(item.sizes || '—') + '</span></div>' +
          '<div class="detail-fact"><span class="detail-fact-label">New arrival</span><span class="detail-fact-value">' + (item.newArrival ? 'Yes' : 'No') + '</span></div>' +
        '</div>' +
        '<h2>Small description</h2>' +
        (summary ? '<p class="summary">' + esc(summary) + '</p>' : '<p class="empty">—</p>') +
        '<h2>Description</h2>' +
        (description ? '<p>' + esc(description) + '</p>' : '<p class="empty">—</p>') +
      '</div>';
    bindGalleryNav();
  }

  function showList() {
    els.detailView.hidden = true;
    els.listView.hidden = false;
    els.filter.hidden = false;
    els.subfilter.hidden = !categoryChosen();
    document.title = 'Rapid Med — Equipment Catalog';
  }

  function showDetail(id) {
    els.listView.hidden = true;
    els.detailView.hidden = false;
    els.filter.hidden = true;
    els.subfilter.hidden = true;
    closeCategoryPopup();
    closeSubcategoryPopup();
    els.detail.innerHTML = '';
    var cached = state.items.find(function (item) { return item.id === id; });
    if (cached) {
      els.detailStatus.textContent = '';
      renderDetail(cached);
      document.title = cached.title + ' — Rapid Med Catalog';
      return;
    }
    els.detailStatus.textContent = 'Loading item…';
    fetch(API + '/api/catalog/' + id)
      .then(function (res) {
        if (!res.ok) throw new Error('Item not found.');
        return res.json();
      })
      .then(function (data) {
        els.detailStatus.textContent = '';
        renderDetail(data.item);
        document.title = data.item.title + ' — Rapid Med Catalog';
      })
      .catch(function () {
        els.detailStatus.textContent = 'Could not load this item.';
      });
  }

  function route() {
    var match = /^#\/item\/(\d+)$/.exec(window.location.hash || '');
    if (match) showDetail(Number(match[1]));
    else showList();
    window.scrollTo(0, 0);
  }

  // ---------- events ----------

  els.search.addEventListener('input', function () {
    state.query = els.search.value;
    resetPage();
    renderList();
  });
  els.sort.addEventListener('change', function () {
    state.sort = els.sort.value;
    resetPage();
    renderList();
  });
  els.inStock.addEventListener('change', function () {
    state.inStockOnly = els.inStock.checked;
    resetPage();
    renderList();
  });
  els.newArrivals.addEventListener('change', function () {
    state.newArrivalsOnly = els.newArrivals.checked;
    resetPage();
    renderList();
  });
  els.chips.addEventListener('click', function (event) {
    var button = event.target.closest('[data-category]');
    if (!button) return;
    chooseCategory(button.getAttribute('data-category'));
    resetPage();
    renderList();
  });
  els.subchips.addEventListener('click', function (event) {
    var button = event.target.closest('[data-subcategory]');
    if (!button) return;
    state.subcategory = button.getAttribute('data-subcategory');
    resetPage();
    renderList();
  });
  els.options.addEventListener('click', function (event) {
    var button = event.target.closest('[data-category]');
    if (!button) return;
    chooseCategory(button.getAttribute('data-category'));
    closeCategoryPopup();
    resetPage();
    renderList();
  });
  els.suboptions.addEventListener('click', function (event) {
    var button = event.target.closest('[data-subcategory]');
    if (!button) return;
    state.subcategory = button.getAttribute('data-subcategory');
    closeSubcategoryPopup();
    resetPage();
    renderList();
  });
  if (els.pager) {
    els.pager.addEventListener('click', function (event) {
      var button = event.target.closest('[data-page]');
      if (!button || button.disabled) return;
      var next = Number(button.getAttribute('data-page'));
      if (!Number.isFinite(next) || next < 1) return;
      state.page = next;
      renderList();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  els.filter.addEventListener('click', openCategories);
  els.subfilter.addEventListener('click', openSubcategories);
  els.closeCategories.addEventListener('click', closeCategoryPopup);
  els.closeSubcategories.addEventListener('click', closeSubcategoryPopup);
  els.popup.addEventListener('click', function (event) {
    if (event.target.closest('[data-close-categories]')) closeCategoryPopup();
  });
  els.subpopup.addEventListener('click', function (event) {
    if (event.target.closest('[data-close-subcategories]')) closeSubcategoryPopup();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      closeCategoryPopup();
      closeSubcategoryPopup();
    }
  });
  els.grid.addEventListener('click', function (event) {
    var card = event.target.closest('[data-id]');
    if (!card) return;
    window.location.hash = '#/item/' + card.getAttribute('data-id');
  });
  els.back.addEventListener('click', function () {
    if (window.history.length > 1) window.history.back();
    else window.location.hash = '#/';
  });
  window.addEventListener('hashchange', route);

  // ---------- load ----------

  fetch(API + '/api/catalog')
    .then(function (res) {
      if (!res.ok) throw new Error('Catalog request failed.');
      return res.json();
    })
    .then(function (data) {
      state.items = data.items || [];
      state.categories = data.categories || [];
      state.subcategories = data.subcategories || [];
      state.loaded = true;
      els.status.textContent = state.items.length ? '' : 'No equipments yet.';
      renderList();
      route();
    })
    .catch(function () {
      state.loaded = true;
      els.status.textContent = 'Could not load the catalog. Check that the API is running and CATALOG_API_URL in config.js is correct.';
      els.status.classList.add('error');
      renderList();
    });
})();
