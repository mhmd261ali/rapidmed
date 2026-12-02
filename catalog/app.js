(function () {
  var API = String(window.CATALOG_API_URL || 'http://localhost:4000').replace(/\/$/, '');

  var state = {
    items: [],
    categories: [],
    query: '',
    category: 'All',
    sort: 'name',
    inStockOnly: false,
    loaded: false,
  };

  var els = {
    listView: document.getElementById('list-view'),
    detailView: document.getElementById('detail-view'),
    search: document.getElementById('search'),
    sort: document.getElementById('sort'),
    inStock: document.getElementById('in-stock'),
    chips: document.getElementById('category-chips'),
    filter: document.getElementById('category-filter'),
    popup: document.getElementById('category-popup'),
    options: document.getElementById('category-options'),
    closeCategories: document.getElementById('category-close'),
    count: document.getElementById('result-count'),
    status: document.getElementById('status'),
    grid: document.getElementById('grid'),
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

  function imageUrl(item) {
    return API + '/api/catalog/' + item.id + '/image';
  }

  function photoHtml(item, className) {
    if (item.hasImage) {
      return '<img src="' + esc(imageUrl(item)) + '" alt="" loading="lazy" onerror="this.remove()" />';
    }
    var initial = esc((item.title || '?').trim().charAt(0).toUpperCase() || '?');
    return '<span class="no-photo" aria-hidden="true">' + initial + '</span>';
  }

  // ---------- list ----------

  function visibleItems() {
    var needle = state.query.trim().toLowerCase();
    var list = state.items.filter(function (item) {
      if (state.category !== 'All' && item.category !== state.category) return false;
      if (state.inStockOnly && !(Number(item.quantity) > 0)) return false;
      if (!needle) return true;
      return [item.title, item.summary, item.description, item.category]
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
  }

  function openCategories() {
    renderChips();
    els.popup.hidden = false;
    els.filter.setAttribute('aria-expanded', 'true');
  }

  function closeCategoryPopup() {
    els.popup.hidden = true;
    els.filter.setAttribute('aria-expanded', 'false');
  }

  function renderList() {
    renderChips();
    var list = visibleItems();
    els.count.textContent = state.loaded
      ? list.length + (list.length === 1 ? ' item' : ' items')
      : '';
    if (!state.loaded) return;
    els.status.textContent = list.length ? '' : 'No equipments match your search and filters.';
    els.grid.innerHTML = list
      .map(function (item) {
        return (
          '<button type="button" class="card" data-id="' + item.id + '">' +
            '<span class="card-photo">' + photoHtml(item) + '</span>' +
            '<span class="card-body">' +
              '<span class="card-title">' + esc(item.title) + '</span>' +
              '<span class="card-price">' + esc(money(item.price)) + '</span>' +
              (Number(item.quantity) > 0 ? '' : '<span class="out">Out of stock</span>') +
            '</span>' +
          '</button>'
        );
      })
      .join('');
  }

  // ---------- detail ----------

  function renderDetail(item) {
    var inStock = Number(item.quantity) > 0;
    var summary = String(item.summary || '').trim();
    var description = String(item.description || '').trim();
    els.detail.innerHTML =
      '<div class="detail-photo">' + photoHtml(item) + '</div>' +
      '<div class="detail-info">' +
        '<h1>' + esc(item.title) + '</h1>' +
        '<div class="badges">' +
          '<span class="badge">' + esc(item.category || '') + '</span>' +
          '<span class="badge ' + (inStock ? 'stock' : 'out') + '">' + (inStock ? 'In stock' : 'Out of stock') + '</span>' +
        '</div>' +
        '<div class="detail-price">' + esc(money(item.price)) + '</div>' +
        '<h2>Small description</h2>' +
        (summary ? '<p class="summary">' + esc(summary) + '</p>' : '<p class="empty">—</p>') +
        '<h2>Description</h2>' +
        (description ? '<p>' + esc(description) + '</p>' : '<p class="empty">—</p>') +
        '<dl>' +
          '<dt>Category</dt><dd>' + esc(item.category || '—') + '</dd>' +
          '<dt>Price</dt><dd>' + esc(money(item.price)) + '</dd>' +
        '</dl>' +
      '</div>';
  }

  function showList() {
    els.detailView.hidden = true;
    els.listView.hidden = false;
    els.filter.hidden = false;
    document.title = 'Rapid Med — Equipment Catalog';
  }

  function showDetail(id) {
    els.listView.hidden = true;
    els.detailView.hidden = false;
    els.filter.hidden = true;
    closeCategoryPopup();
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
    renderList();
  });
  els.sort.addEventListener('change', function () {
    state.sort = els.sort.value;
    renderList();
  });
  els.inStock.addEventListener('change', function () {
    state.inStockOnly = els.inStock.checked;
    renderList();
  });
  els.chips.addEventListener('click', function (event) {
    var button = event.target.closest('[data-category]');
    if (!button) return;
    state.category = button.getAttribute('data-category');
    renderList();
  });
  els.options.addEventListener('click', function (event) {
    var button = event.target.closest('[data-category]');
    if (!button) return;
    state.category = button.getAttribute('data-category');
    closeCategoryPopup();
    renderList();
  });
  els.filter.addEventListener('click', openCategories);
  els.closeCategories.addEventListener('click', closeCategoryPopup);
  els.popup.addEventListener('click', function (event) {
    if (event.target.closest('[data-close-categories]')) closeCategoryPopup();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeCategoryPopup();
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
