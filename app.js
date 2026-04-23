'use strict';

/* ── Storage ── */
const STORAGE_KEY = 'pantry-items-v1';

function loadItems() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveItems(items) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

/* ── State ── */
let items = loadItems();
let editingId = null;
let deleteTargetId = null;
let currentView = 'pantry';

/* ── DOM refs ── */
const $ = id => document.getElementById(id);

const itemsGrid     = $('items-grid');
const emptyState    = $('empty-state');
const shoppingList  = $('shopping-list');
const shoppingEmpty = $('shopping-empty');
const searchInput   = $('search');
const filterCat     = $('filter-category');
const filterStatus  = $('filter-status');
const modalOverlay  = $('modal-overlay');
const confirmOverlay = $('confirm-overlay');
const itemForm      = $('item-form');
const modalTitle    = $('modal-title');
const statTotal     = $('stat-total');
const statInStock   = $('stat-instock');
const statLow       = $('stat-low');
const statOut       = $('stat-out');

/* ── Helpers ── */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function getStatus(item) {
  if (item.quantity <= 0) return 'out';
  if (item.quantity < item.minQuantity) return 'low';
  return 'in-stock';
}

function statusLabel(status) {
  return { 'in-stock': 'In Stock', low: 'Low Stock', out: 'Out of Stock' }[status];
}

function needToBuy(item) {
  const deficit = item.minQuantity - item.quantity;
  return deficit > 0 ? deficit : item.minQuantity || 1;
}

/* ── Category filter population ── */
function refreshCategoryFilter() {
  const cats = [...new Set(items.map(i => i.category))].sort();
  const current = filterCat.value;
  filterCat.innerHTML = '<option value="">All Categories</option>' +
    cats.map(c => `<option${c === current ? ' selected' : ''}>${c}</option>`).join('');
}

/* ── Render pantry grid ── */
function renderPantry() {
  const q = searchInput.value.trim().toLowerCase();
  const cat = filterCat.value;
  const status = filterStatus.value;

  let filtered = items.filter(item => {
    if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) return false;
    if (cat && item.category !== cat) return false;
    if (status && getStatus(item) !== status) return false;
    return true;
  });

  // sort: out → low → in-stock, then alphabetical
  const order = { out: 0, low: 1, 'in-stock': 2 };
  filtered.sort((a, b) => {
    const sd = order[getStatus(a)] - order[getStatus(b)];
    return sd !== 0 ? sd : a.name.localeCompare(b.name);
  });

  itemsGrid.innerHTML = filtered.map(item => {
    const st = getStatus(item);
    const badge = `<span class="status-badge status-${st}">${statusLabel(st)}</span>`;
    const notes = item.notes ? `<p class="item-notes">${escHtml(item.notes)}</p>` : '';
    return `
      <article class="item-card" data-id="${item.id}">
        <div class="item-card-top">
          <span class="item-name">${escHtml(item.name)}</span>
          <span class="item-category">${escHtml(item.category)}</span>
        </div>
        <div class="item-qty-row">
          <span class="qty-display">${formatQty(item.quantity)}</span>
          <span class="qty-unit">${escHtml(item.unit)}</span>
          <div class="card-qty-controls">
            <button aria-label="Decrease" data-id="${item.id}" data-action="dec">−</button>
            <button aria-label="Increase" data-id="${item.id}" data-action="inc">+</button>
          </div>
        </div>
        ${badge}
        <span class="qty-min">Min: ${formatQty(item.minQuantity)} ${escHtml(item.unit)}</span>
        ${notes}
        <div class="item-actions">
          <button class="btn-edit" data-id="${item.id}">Edit</button>
          <button class="btn-del"  data-id="${item.id}">Delete</button>
        </div>
      </article>`;
  }).join('');

  const hasItems = filtered.length > 0;
  emptyState.classList.toggle('hidden', hasItems || items.length > 0);
  if (items.length === 0) emptyState.classList.remove('hidden');
  else emptyState.classList.toggle('hidden', hasItems);
}

function formatQty(n) {
  return Number.isInteger(n) ? n : parseFloat(n.toFixed(2));
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ── Render shopping list ── */
function renderShopping() {
  const needItems = items
    .filter(i => getStatus(i) !== 'in-stock')
    .sort((a, b) => {
      const order = { out: 0, low: 1 };
      const sd = order[getStatus(a)] - order[getStatus(b)];
      return sd !== 0 ? sd : a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
    });

  if (needItems.length === 0) {
    shoppingList.innerHTML = '';
    shoppingEmpty.classList.remove('hidden');
    return;
  }
  shoppingEmpty.classList.add('hidden');

  // Group by category
  const groups = {};
  needItems.forEach(item => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });

  shoppingList.innerHTML = Object.entries(groups).map(([cat, catItems]) => `
    <div class="shopping-group-title">${escHtml(cat)}</div>
    ${catItems.map(item => {
      const st = getStatus(item);
      const need = needToBuy(item);
      return `
        <div class="shopping-item ${st}-status" data-id="${item.id}">
          <input type="checkbox" class="shopping-check" aria-label="Mark ${escHtml(item.name)} as bought" />
          <span class="shopping-item-name">${escHtml(item.name)}</span>
          <span class="shopping-item-detail">Have: ${formatQty(item.quantity)} ${escHtml(item.unit)}</span>
          <span class="shopping-item-need ${st === 'out' ? 'out-need' : 'low-need'}">
            Buy: ${formatQty(need)} ${escHtml(item.unit)}
          </span>
        </div>`;
    }).join('')}
  `).join('');
}

/* ── Stats ── */
function renderStats() {
  const total = items.length;
  const out = items.filter(i => getStatus(i) === 'out').length;
  const low = items.filter(i => getStatus(i) === 'low').length;
  const inStock = total - out - low;
  statTotal.textContent   = total;
  statInStock.textContent = inStock;
  statLow.textContent     = low;
  statOut.textContent     = out;
}

/* ── Full render ── */
function render() {
  refreshCategoryFilter();
  renderStats();
  renderPantry();
  renderShopping();
}

/* ── Modal helpers ── */
function openModal(title, item = null) {
  modalTitle.textContent = title;
  $('field-id').value       = item ? item.id : '';
  $('field-name').value     = item ? item.name : '';
  $('field-category').value = item ? item.category : '';
  $('field-unit').value     = item ? item.unit : 'items';
  $('field-qty').value      = item ? item.quantity : 0;
  $('field-min').value      = item ? item.minQuantity : 1;
  $('field-notes').value    = item ? item.notes : '';
  clearValidation();
  modalOverlay.classList.remove('hidden');
  $('field-name').focus();
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  editingId = null;
}

function clearValidation() {
  itemForm.querySelectorAll('.invalid').forEach(el => el.classList.remove('invalid'));
}

function validateForm() {
  let valid = true;
  const nameEl = $('field-name');
  const catEl  = $('field-category');
  if (!nameEl.value.trim()) { nameEl.classList.add('invalid'); valid = false; }
  if (!catEl.value)          { catEl.classList.add('invalid');  valid = false; }
  return valid;
}

/* ── CRUD ── */
function saveItem(e) {
  e.preventDefault();
  if (!validateForm()) return;

  const id       = $('field-id').value;
  const name     = $('field-name').value.trim();
  const category = $('field-category').value;
  const unit     = $('field-unit').value;
  const quantity = Math.max(0, parseFloat($('field-qty').value) || 0);
  const minQty   = Math.max(0, parseFloat($('field-min').value) || 0);
  const notes    = $('field-notes').value.trim();

  if (id) {
    const idx = items.findIndex(i => i.id === id);
    if (idx !== -1) {
      items[idx] = { ...items[idx], name, category, unit, quantity, minQuantity: minQty, notes, updatedAt: Date.now() };
      toast('Item updated');
    }
  } else {
    items.push({ id: uid(), name, category, unit, quantity, minQuantity: minQty, notes, createdAt: Date.now(), updatedAt: Date.now() });
    toast('Item added');
  }

  saveItems(items);
  closeModal();
  render();
}

function deleteItem(id) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  deleteTargetId = id;
  $('confirm-msg').textContent = `Delete "${item.name}" from your pantry? This cannot be undone.`;
  confirmOverlay.classList.remove('hidden');
}

function confirmDelete() {
  items = items.filter(i => i.id !== deleteTargetId);
  saveItems(items);
  confirmOverlay.classList.add('hidden');
  deleteTargetId = null;
  toast('Item deleted');
  render();
}

function adjustQty(id, delta) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  item.quantity = Math.max(0, parseFloat((item.quantity + delta).toFixed(2)));
  item.updatedAt = Date.now();
  saveItems(items);
  render();
}

/* ── Copy shopping list ── */
function copyShoppingList() {
  const needItems = items.filter(i => getStatus(i) !== 'in-stock');
  if (needItems.length === 0) { toast('Nothing to copy — pantry is full!'); return; }

  const groups = {};
  needItems.forEach(item => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });

  const text = Object.entries(groups).map(([cat, catItems]) =>
    `${cat}:\n` + catItems.map(i => `  • ${i.name} — buy ${formatQty(needToBuy(i))} ${i.unit}`).join('\n')
  ).join('\n\n');

  navigator.clipboard.writeText(text).then(() => toast('Shopping list copied!')).catch(() => toast('Copy failed'));
}

/* ── Toast ── */
let toastContainer;
function getToastContainer() {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  getToastContainer().appendChild(el);
  setTimeout(() => {
    el.classList.add('fade-out');
    el.addEventListener('animationend', () => el.remove());
  }, 2400);
}

/* ── View switching ── */
function switchView(view) {
  currentView = view;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  $(`view-${view}`).classList.add('active');
  document.querySelector(`[data-view="${view}"]`).classList.add('active');
}

/* ── Event listeners ── */

// Nav
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

// Add item button
$('btn-add').addEventListener('click', () => {
  editingId = null;
  openModal('Add Item');
});

// Form submit
itemForm.addEventListener('submit', saveItem);

// Modal close buttons
$('btn-close-modal').addEventListener('click', closeModal);
$('btn-cancel').addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });

// Confirm delete
$('btn-confirm-delete').addEventListener('click', confirmDelete);
$('btn-cancel-delete').addEventListener('click', () => confirmOverlay.classList.add('hidden'));
$('btn-close-confirm').addEventListener('click', () => confirmOverlay.classList.add('hidden'));
confirmOverlay.addEventListener('click', e => { if (e.target === confirmOverlay) confirmOverlay.classList.add('hidden'); });

// Copy list
$('btn-copy-list').addEventListener('click', copyShoppingList);

// Filters & search
searchInput.addEventListener('input', renderPantry);
filterCat.addEventListener('change', renderPantry);
filterStatus.addEventListener('change', renderPantry);

// Clear invalid on input
$('field-name').addEventListener('input', () => $('field-name').classList.remove('invalid'));
$('field-category').addEventListener('change', () => $('field-category').classList.remove('invalid'));

// Qty +/− in form
document.querySelectorAll('.qty-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const input = $(btn.dataset.target);
    const step = parseFloat(input.step) || 1;
    let val = parseFloat(input.value) || 0;
    val = btn.dataset.action === 'inc' ? val + step : Math.max(0, val - step);
    input.value = parseFloat(val.toFixed(2));
  });
});

// Delegated events on grid (edit, delete, qty controls)
itemsGrid.addEventListener('click', e => {
  const btn = e.target.closest('[data-id]');
  if (!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;

  if (action === 'inc') { adjustQty(id, 1); return; }
  if (action === 'dec') { adjustQty(id, -1); return; }
  if (btn.classList.contains('btn-edit')) {
    const item = items.find(i => i.id === id);
    if (item) openModal('Edit Item', item);
    return;
  }
  if (btn.classList.contains('btn-del')) {
    deleteItem(id);
  }
});

// Shopping list checkbox toggle
shoppingList.addEventListener('change', e => {
  if (e.target.classList.contains('shopping-check')) {
    e.target.closest('.shopping-item').classList.toggle('checked', e.target.checked);
  }
});

// Keyboard shortcuts
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeModal();
    confirmOverlay.classList.add('hidden');
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

/* ── Seed demo data if empty ── */
function seedDemoData() {
  if (items.length > 0) return;
  const demo = [
    { name: 'Basmati Rice',       category: 'Grains & Pasta',        unit: 'kg',    quantity: 2,   minQuantity: 1   },
    { name: 'Spaghetti',          category: 'Grains & Pasta',        unit: 'packs', quantity: 1,   minQuantity: 2   },
    { name: 'Chopped Tomatoes',   category: 'Canned & Jarred',       unit: 'cans',  quantity: 4,   minQuantity: 3   },
    { name: 'Kidney Beans',       category: 'Canned & Jarred',       unit: 'cans',  quantity: 0,   minQuantity: 2   },
    { name: 'Whole Milk',         category: 'Dairy & Eggs',          unit: 'L',     quantity: 1,   minQuantity: 2   },
    { name: 'Free Range Eggs',    category: 'Dairy & Eggs',          unit: 'items', quantity: 6,   minQuantity: 6   },
    { name: 'Cheddar Cheese',     category: 'Dairy & Eggs',          unit: 'g',     quantity: 200, minQuantity: 150 },
    { name: 'Chicken Breast',     category: 'Meat & Fish',           unit: 'kg',    quantity: 0,   minQuantity: 0.5 },
    { name: 'Tinned Tuna',        category: 'Canned & Jarred',       unit: 'cans',  quantity: 3,   minQuantity: 2   },
    { name: 'Plain Flour',        category: 'Baking',                unit: 'kg',    quantity: 0.5, minQuantity: 1   },
    { name: 'Caster Sugar',       category: 'Baking',                unit: 'kg',    quantity: 1,   minQuantity: 0.5 },
    { name: 'Olive Oil',          category: 'Spices & Condiments',   unit: 'L',     quantity: 0.8, minQuantity: 0.5 },
    { name: 'Salt',               category: 'Spices & Condiments',   unit: 'g',     quantity: 400, minQuantity: 200 },
    { name: 'Black Pepper',       category: 'Spices & Condiments',   unit: 'g',     quantity: 30,  minQuantity: 20  },
    { name: 'Orange Juice',       category: 'Beverages',             unit: 'L',     quantity: 0,   minQuantity: 1   },
    { name: 'Coffee',             category: 'Beverages',             unit: 'g',     quantity: 250, minQuantity: 200 },
    { name: 'Washing-Up Liquid',  category: 'Cleaning & Household',  unit: 'bottles', quantity: 1, minQuantity: 1  },
  ];
  const now = Date.now();
  items = demo.map(d => ({ ...d, id: uid(), notes: '', createdAt: now, updatedAt: now }));
  saveItems(items);
}

/* ── Init ── */
seedDemoData();
render();
