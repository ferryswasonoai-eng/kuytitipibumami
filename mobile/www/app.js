/* KuyTitip v4 — aplikasi admin jastip (Supabase + cache offline di HP) */
(() => {
'use strict';

/* ================= Utilities ================= */
const CFG = window.KT_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const view = $('#view');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = String(v ?? '').trim().replace(/\s/g, '').replace(/^Rp/i, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');      // 1.250,5 → 1250.5
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');   // 1.500.000 → 1500000
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
};
/* Input angka biaya: pemisah ribuan otomatis (1.250.000), desimal pakai koma */
const fmtMoneyVal = (v, dec = 0) => (v === '' || v == null || String(v).trim() === '') ? '' : num(v).toLocaleString('id-ID', { maximumFractionDigits: dec });
function formatMoneyLive(el) {
  const dec = +(el.dataset.dec || 0);
  let raw = el.value;
  if (dec && /\.$/.test(raw) && !raw.includes(',')) raw = raw.slice(0, -1) + ',';
  const caret = el.selectionStart ?? raw.length;
  const digitsBefore = raw.slice(0, caret).replace(/[^\d,]/g, '').length;
  let s = raw.replace(/[^\d,]/g, '');
  let [i, ...rest] = s.split(',');
  i = i.replace(/^0+(?=\d)/, '');
  let out = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (dec && s.includes(',')) out += ',' + rest.join('').slice(0, dec);
  if (out === raw) return;
  el.value = out;
  let pos = 0, seen = 0;
  while (pos < out.length && seen < digitsBefore) { if (/[\d,]/.test(out[pos])) seen++; pos++; }
  try { el.setSelectionRange(pos, pos); } catch (e) { /* type tidak mendukung */ }
}
function formatMoneyInputs(root = document) {
  $$('input[data-money]', root).forEach((el) => { el.value = fmtMoneyVal(el.value, +(el.dataset.dec || 0)); });
}
// Format ulang angka setiap kali isi layar diganti (termasuk render ulang tanpa pindah halaman)
new MutationObserver((muts) => { if (muts.some((m) => m.addedNodes.length)) formatMoneyInputs(view); }).observe(view, { childList: true });
(() => {
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    configurable: true, enumerable: desc.enumerable, get() { return desc.get.call(this); },
    set(v) { desc.set.call(this, this.dataset && this.dataset.money !== undefined && typeof v === 'number' ? fmtMoneyVal(v, +(this.dataset.dec || 0)) : v); },
  });
})();
const NO_DEC = new Set(['IDR', 'JPY', 'KRW', 'VND']);
const fmtIDR = (n) => 'Rp ' + Math.round(num(n)).toLocaleString('id-ID');
const fmtCur = (n, cur) => cur === 'IDR' ? fmtIDR(n)
  : `${cur} ${num(n).toLocaleString('id-ID', { maximumFractionDigits: NO_DEC.has(cur) ? 0 : 2 })}`;
const fmtRate = (r) => num(r).toLocaleString('id-ID', { maximumFractionDigits: r < 10 ? 4 : 2 });
const fmtDate = (t) => t ? new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtDateTime = (t) => t ? new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const fmtAgo = (t) => {
  if (!t) return 'belum pernah';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'baru saja';
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return fmtDate(t);
};
const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugin = (name) => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins[name]) || null;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  const d = new Date();
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-${s}`;
}
function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d;
}
const fmtPhone = (p) => { const d = normPhone(p); return d ? '+' + d : ''; };

const CURRENCIES = [
  ['IDR', 'Rupiah'], ['THB', 'Baht Thailand'], ['SGD', 'Dolar Singapura'], ['MYR', 'Ringgit Malaysia'],
  ['JPY', 'Yen Jepang'], ['KRW', 'Won Korea'], ['AUD', 'Dolar Australia'], ['USD', 'Dolar AS'],
  ['EUR', 'Euro'], ['GBP', 'Pound Inggris'], ['CNY', 'Yuan Tiongkok'], ['HKD', 'Dolar Hong Kong'],
  ['TWD', 'Dolar Taiwan'], ['VND', 'Dong Vietnam'], ['PHP', 'Peso Filipina'], ['SAR', 'Riyal Saudi'],
  ['AED', 'Dirham UEA'], ['TRY', 'Lira Turki'], ['NZD', 'Dolar Selandia Baru'], ['CHF', 'Franc Swiss'],
];
const curOptions = (sel, withName = false) => CURRENCIES.map(([c, n]) =>
  `<option value="${c}" ${c === sel ? 'selected' : ''}>${withName ? `${c} — ${n}` : c}</option>`).join('');

const STATUSES = [
  ['menunggu', 'Menunggu konfirmasi'], ['baru', 'Baru'], ['dibeli', 'Sudah dibeli'],
  ['dikirim', 'Dikirim'], ['selesai', 'Selesai'], ['batal', 'Batal'],
];
const statusLabel = (s) => (STATUSES.find((x) => x[0] === s) || STATUSES[1])[1];
const SOURCES = { admin: 'Admin', wa: 'WhatsApp', web: 'Web' };
const ROLES = [['owner', 'Owner'], ['order', 'Admin order'], ['shopper', 'Shopper / packing'], ['pending', 'Menunggu persetujuan'], ['disabled', 'Nonaktif']];
const roleLabel = (r) => (ROLES.find((x) => x[0] === r) || [r, r])[1];
const PAY_METHODS = ['Transfer', 'QRIS', 'Tunai', 'Lainnya'];

function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ================= Local storage (IndexedDB = cache offline) ================= */
const STORES = ['kv', 'customers', 'products', 'orders', 'payments', 'photos', 'admins', 'events'];
const DATA_TABLES = ['events', 'products', 'customers', 'orders', 'payments'];
let dbp;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open('kuytitip', 3);
    r.onupgradeneeded = () => {
      const d = r.result;
      STORES.forEach((s) => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' }); });
      if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const DB = {
  all: (s) => tx(s, 'readonly', (st) => req(st.getAll())),
  get: (s, id) => tx(s, 'readonly', (st) => req(st.get(id))),
  put: (s, v) => tx(s, 'readwrite', (st) => req(st.put(v))),
  add: (s, v) => tx(s, 'readwrite', (st) => req(st.add(v))),
  del: (s, id) => tx(s, 'readwrite', (st) => req(st.delete(id))),
  clear: (s) => tx(s, 'readwrite', (st) => req(st.clear())),
  putMany: (s, arr) => tx(s, 'readwrite', (st) => { arr.forEach((v) => st.put(v)); }),
  delMany: (s, ids) => tx(s, 'readwrite', (st) => { ids.forEach((id) => st.delete(id)); }),
};
const kvGet = async (k) => { const r = await DB.get('kv', k); return r ? r.v : undefined; };
const kvPut = (k, v) => DB.put('kv', { id: k, v });

/* ================= Supabase client ================= */
const supa = (window.supabase && CFG.supabaseUrl && CFG.supabaseKey)
  ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kt-auth', detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 5 } },
    })
  : null;
let ME = null; // { id, name, role, email }
const isOwner = () => ME?.role === 'owner';
const canSell = () => ['owner', 'order'].includes(ME?.role);
const isShopper = () => ME?.role === 'shopper';

/* ================= Settings (bersama = di server, lokal = di HP) ================= */
const DEFAULT_TEMPLATE =
`Halo Kak {nama} 👋
Berikut rincian titipan *#{kode}*{trip}:

{rincian}

Subtotal barang: {subtotal}
Potongan diskon: {potongan}
Ongkir: {ongkir}
*Total: {total}*
Sudah dibayar: {dibayar}
*Sisa tagihan: {sisa}*

Cek status pesanan: {lacak}

Terima kasih sudah titip di {usaha} 🙏`;

const DEFAULT_SHARED = {
  business: 'KuyTitip', ownerWa: '', trip: '', currency: 'THB',
  fee: { type: 'percent', value: 10 }, shipPerKg: 0, rounding: 1000, lockedRates: {},
  template: DEFAULT_TEMPLATE, poOpen: true, poDeadline: '', poNote: '', webUrl: CFG.webUrl || '',
};
let S = { ...DEFAULT_SHARED };       // pengaturan bersama (diatur owner)
let L = { rates: {} };               // kurs live yang di-cache HP ini
function applyShared(data) {
  S = { ...DEFAULT_SHARED, ...(data || {}) };
  S.fee = { ...DEFAULT_SHARED.fee, ...(S.fee || {}) };
  S.lockedRates = S.lockedRates || {};
  if (!S.template) S.template = DEFAULT_TEMPLATE;
  if (!S.webUrl) S.webUrl = CFG.webUrl || '';
}
async function loadLocalSettings() {
  applyShared(await kvGet('shared'));
  L = { rates: {}, ...((await kvGet('local')) || {}) };
}
const saveLocal = () => kvPut('local', L);
async function saveShared() {
  const data = { ...S };
  await kvPut('shared', data);
  await Sync.enqueue({ table: 'settings', kind: 'upsert', id: 'main', row: { id: 'main', data } });
  renderChrome();
}

/* ================= Exchange rates ================= */
async function fetchJSON(url, ms = 9000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function fetchRate(cur) {
  if (cur === 'IDR') return 1;
  const sources = [
    ['open.er-api.com', async () => { const j = await fetchJSON(`https://open.er-api.com/v6/latest/${cur}`); if (j.result !== 'success') throw 0; return j.rates.IDR; }],
    ['frankfurter', async () => (await fetchJSON(`https://api.frankfurter.dev/v1/latest?base=${cur}&symbols=IDR`)).rates.IDR],
    ['frankfurter', async () => (await fetchJSON(`https://api.frankfurter.app/latest?from=${cur}&to=IDR`)).rates.IDR],
  ];
  for (const [src, fn] of sources) {
    try {
      const rate = num(await fn());
      if (rate > 0) { L.rates[cur] = { rate, at: Date.now(), src }; await saveLocal(); renderChrome(); return rate; }
    } catch (e) { /* coba sumber berikutnya */ }
  }
  throw new Error('Kurs gagal diambil — cek koneksi internet');
}
/* ================= Event jastip (Bangkok, Australia, Jepang, ...) ================= */
let EVENTS = [];
let CUR_EV = '';
const EV_STATUS = [['draft', 'Draft (belum tampil)'], ['open', 'PO dibuka'], ['closed', 'PO ditutup'], ['done', 'Selesai (arsip)']];
const evStatusLabel = (st) => (EV_STATUS.find((x) => x[0] === st) || EV_STATUS[0])[1];
async function loadEvents() {
  EVENTS = (await DB.all('events')).sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1)
    || ['open', 'closed', 'draft', 'done'].indexOf(a.status) - ['open', 'closed', 'draft', 'done'].indexOf(b.status)
    || num(a.sort) - num(b.sort) || (a.name || '').localeCompare(b.name || ''));
}
const evById = (id) => EVENTS.find((e) => e.id === id);
const activeEvents = () => EVENTS.filter((e) => e.status !== 'done');
const curEv = () => evById(CUR_EV) || EVENTS.find((e) => e.status === 'open') || activeEvents()[0] || EVENTS[0] || null;
async function setCurEv(id) { CUR_EV = id; await kvPut('curEvent', id); renderChrome(); }
function evCfg(ev) {
  ev = ev === undefined ? curEv() : ev;
  if (!ev) return { currency: S.currency || 'THB', fee: { ...S.fee }, shipPerKg: num(S.shipPerKg), rounding: num(S.rounding) };
  return { currency: ev.currency || 'THB', fee: { type: ev.feeType || 'percent', value: num(ev.feeValue) }, shipPerKg: num(ev.shipPerKg), rounding: num(ev.rounding) };
}
const evLabel = (ev) => ev ? `${ev.flag ? ev.flag + ' ' : ''}${ev.name}` : 'Tanpa event';
const evChips = (sel, attr = 'data-evf', withAll = true) => `<div class="chips">${withAll ? `<button class="chip ${!sel ? 'on' : ''}" ${attr}="">Semua event</button>` : ''}${activeEvents().map((e) =>
  `<button class="chip ${e.id === sel ? 'on' : ''}" ${attr}="${e.id}">${esc(evLabel(e))}</button>`).join('')}</div>`;
const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function fmtRangeD(a, b) {
  const d = (x) => { const t = new Date(x + 'T00:00:00'); return `${t.getDate()} ${MONTHS_ID[t.getMonth()]} ${t.getFullYear()}`; };
  if (a && b) return `${d(a)} – ${d(b)}`;
  return a ? `mulai ${d(a)}` : b ? `s/d ${d(b)}` : '';
}
function eventCode(ev) { return (ev && ev.code ? ev.code.toUpperCase() + '-' : '') + newCode(); }
const lockedRate = (cur, ev) => {
  ev = ev || curEv();
  if (ev && ev.currency === cur && num(ev.lockedRate)) return num(ev.lockedRate);
  const other = EVENTS.find((e) => e.currency === cur && num(e.lockedRate) && e.status === 'open');
  return other ? num(other.lockedRate) : num(S.lockedRates && S.lockedRates[cur]);
};
const rateOf = (cur) => cur === 'IDR' ? 1 : (lockedRate(cur) || num(L.rates[cur] && L.rates[cur].rate));
async function ensureRate(cur, maxAgeH = 6) {
  if (cur === 'IDR') return 1;
  if (lockedRate(cur)) return lockedRate(cur);
  const r = L.rates[cur];
  if (r && Date.now() - r.at < maxAgeH * 3600e3) return r.rate;
  try { return await fetchRate(cur); } catch (e) { return r ? r.rate : 0; }
}

/* ================= Pricing ================= */
function roundUp(v, step) { step = num(step); return step > 0 ? Math.ceil(v / step) * step : Math.round(v); }
function calcSell({ buy, rate, weightG, fee, shipPerKg, rounding }) {
  const modal = num(buy) * num(rate);
  const feeAmt = fee.type === 'flat' ? num(fee.value) : modal * num(fee.value) / 100;
  const ship = num(weightG) / 1000 * num(shipPerKg);
  const raw = modal + feeAmt + ship;
  return { modal, fee: feeAmt, ship, raw, sell: roundUp(raw, rounding) };
}
const itemRate = (it) => num(it.rate) || rateOf(it.buyCur);
const itemSellIDR = (it) => it.sellCur === 'IDR' || !it.sellCur ? num(it.sellPrice)
  : (num(it.sellIDR) || num(it.sellPrice) * rateOf(it.sellCur));
const liveSellIDR = (it) => it.sellCur === 'IDR' || !it.sellCur ? num(it.sellPrice) : num(it.sellPrice) * rateOf(it.sellCur);
// potongan diskon per item (Rp, untuk baris itu) — tidak boleh melebihi harga barisnya
const lineGross = (it) => itemSellIDR(it) * (num(it.qty) || 0);
const lineDisc = (it) => Math.min(Math.max(0, num(it.disc)), lineGross(it));
const lineNet = (it) => lineGross(it) - lineDisc(it);
const pendingItems = (o) => (o.items || []).filter((x) => !x.bought && !x.soldOut);
function orderTotals(o, paid = 0) {
  let subtotal = 0, modal = 0, qty = 0, soldOutValue = 0, soldOutCount = 0, itemDisc = 0;
  (o.items || []).forEach((it) => {
    const q = num(it.qty) || 0;
    if (it.soldOut) { soldOutValue += lineNet(it); soldOutCount += 1; return; }  // barang habis tidak ditagih
    qty += q;
    subtotal += itemSellIDR(it) * q;
    itemDisc += lineDisc(it);
    modal += num(it.buyPrice) * itemRate(it) * q;
  });
  const shipping = num(o.shipping);
  const discount = num(o.discount);           // diskon tambahan untuk seluruh pesanan
  const totalDisc = itemDisc + discount;      // total potongan diskon
  const total = Math.max(0, subtotal - itemDisc + shipping - discount);
  paid = num(paid);
  return { qty, subtotal, itemDisc, shipping, discount, totalDisc, total, paid, due: Math.max(0, total - paid), over: Math.max(0, paid - total), modal, profit: subtotal - totalDisc - modal, soldOutValue, soldOutCount };
}
// status otomatis: semua barang sudah dibeli / habis → "Sudah dibeli"
function autoBoughtStatus(o) {
  const items = o.items || [];
  const done = items.length && items.every((x) => x.bought || x.soldOut) && items.some((x) => x.bought);
  if (done && o.status === 'baru') o.status = 'dibeli';
  if (!done && o.status === 'dibeli') o.status = 'baru';
}
async function paidMap() {
  const m = {};
  (await DB.all('payments')).forEach((p) => { if (!p.deleted) m[p.orderId] = (m[p.orderId] || 0) + num(p.amount); });
  return m;
}
async function paidOf(orderId) {
  return (await DB.all('payments')).filter((p) => p.orderId === orderId && !p.deleted).reduce((a, p) => a + num(p.amount), 0);
}

/* ================= Row mapping (HP ⇄ database) ================= */
const MAP = {
  products: [['id', 'id'], ['name', 'name', 'str'], ['brand', 'brand', 'str'], ['description', 'description', 'str'],
    ['buyPrice', 'buy_price', 'num'], ['buyCur', 'buy_cur', 'cur'], ['sellPrice', 'sell_price', 'num'], ['weight', 'weight', 'num'],
    ['photo', 'photo', 'nul'], ['note', 'note', 'str'], ['published', 'published', 'bool'], ['sort', 'sort', 'int'], ['createdAt', 'created_at', 'ts'],
    ['category', 'category', 'str'], ['events', 'events', 'arr'], ['badge', 'badge', 'str'], ['featured', 'featured', 'boolf'], ['photos', 'photos', 'arr']],
  customers: [['id', 'id'], ['name', 'name', 'str'], ['phone', 'phone', 'str'], ['city', 'city', 'str'], ['address', 'address', 'str'],
    ['note', 'note', 'str'], ['createdAt', 'created_at', 'ts']],
  orders: [['id', 'id'], ['code', 'code', 'str'], ['customerId', 'customer_id', 'nul'], ['trip', 'trip', 'str'], ['status', 'status', 'str'],
    ['source', 'source', 'src'], ['items', 'items', 'json'], ['receipts', 'receipts', 'json'], ['shipping', 'shipping', 'num0'],
    ['discount', 'discount', 'num0'], ['subtotal', 'subtotal', 'num0'], ['total', 'total', 'num0'], ['note', 'note', 'str'],
    ['pic', 'pic', 'nul'], ['picName', 'pic_name', 'nul'], ['createdAt', 'created_at', 'ts'], ['eventId', 'event_id', 'nul']],
  events: [['id', 'id'], ['code', 'code', 'str'], ['name', 'name', 'str'], ['title', 'title', 'str'], ['country', 'country', 'str'],
    ['flag', 'flag', 'str'], ['currency', 'currency', 'cur'], ['lockedRate', 'locked_rate', 'num'], ['feeType', 'fee_type', 'str'],
    ['feeValue', 'fee_value', 'num0'], ['shipPerKg', 'ship_per_kg', 'num0'], ['rounding', 'rounding', 'num0'], ['poStart', 'po_start', 'date'],
    ['poEnd', 'po_end', 'date'], ['eta', 'eta', 'str'], ['note', 'note', 'str'], ['tagline', 'tagline', 'str'], ['color', 'color', 'str'],
    ['banner', 'banner', 'nul'], ['status', 'status', 'str'], ['sort', 'sort', 'int'], ['createdAt', 'created_at', 'ts']],
  payments: [['id', 'id'], ['orderId', 'order_id', 'str'], ['amount', 'amount', 'num0'], ['method', 'method', 'str'],
    ['note', 'note', 'str'], ['createdAt', 'created_at', 'ts']],
};
function toRow(table, o) {
  const row = {};
  for (const [l, r, t] of MAP[table]) {
    let v = o[l];
    if (t === 'str') v = v == null ? '' : String(v);
    else if (t === 'nul') v = v === '' || v == null ? null : v;
    else if (t === 'num') v = v == null || String(v).trim() === '' ? null : num(v);
    else if (t === 'num0') v = num(v);
    else if (t === 'int') v = Math.round(num(v));
    else if (t === 'bool') v = v !== false;
    else if (t === 'boolf') v = !!v;
    else if (t === 'arr') v = Array.isArray(v) ? v : [];
    else if (t === 'date') v = v ? String(v).slice(0, 10) : null;
    else if (t === 'json') v = Array.isArray(v) ? v : [];
    else if (t === 'ts') v = new Date(v || Date.now()).toISOString();
    else if (t === 'cur') v = v || 'THB';
    else if (t === 'src') v = ['admin', 'wa', 'web'].includes(v) ? v : 'admin';
    row[r] = v;
  }
  row.deleted = !!o.deleted;
  return row;
}
function fromRow(table, r) {
  const o = {};
  for (const [l, k, t] of MAP[table]) {
    let v = r[k];
    if (t === 'ts') v = Date.parse(v) || Date.now();
    else if (t === 'num') v = v == null ? '' : v;
    else if (t === 'json' || t === 'arr') v = Array.isArray(v) ? v : [];
    else if (t === 'nul' || t === 'date') v = v ?? '';
    else if (t === 'boolf') v = !!v;
    o[l] = v;
  }
  o.updatedAt = Date.parse(r.updated_at) || 0;
  o.updatedByName = r.updated_by_name || '';
  o.deleted = !!r.deleted;
  if (table === 'orders') o.trackToken = r.track_token || '';
  return o;
}

/* ================= Sinkronisasi ================= */
const Sync = {
  online: navigator.onLine, flushing: false, pulling: false, lastSync: 0, pending: 0, failed: 0, realtime: 'off', lastError: '',
  async enqueue(op) {
    if (op.kind === 'upsert') {
      const old = (await DB.all('outbox')).filter((x) => x.table === op.table && x.id === op.id && x.kind === 'upsert' && !x.failed);
      if (old.length) await DB.delMany('outbox', old.map((x) => x.seq));
    }
    op.at = Date.now(); this.lastLocal = op.at;
    await DB.add('outbox', op);
    this.updateStatus();
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 300);
  },
  isTransient(err) {
    if (!err) return false;
    const m = String(err.message || err.error_description || err.error || err);
    if (!navigator.onLine) return true;
    if (/fetch|network|timeout|load failed|aborted|ECONN|socket/i.test(m)) return true;
    if (/jwt|PGRST30/i.test(m + ' ' + (err.code || ''))) return true;
    const st = num(err.status || err.statusCode);
    return st >= 500 || st === 401 || st === 429;
  },
  async run(op) {
    try {
      let error;
      if (op.table === 'photo') {
        const p = await DB.get('photos', op.id);
        if (!p || !p.data) return 'ok';
        const blob = await (await fetch(p.data)).blob();
        ({ error } = await supa.storage.from('photos').upload(op.id + '.jpg', blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' }));
        if (error && (/exist|duplicate/i.test(error.message || '') || String(error.statusCode) === '409')) error = null;
        if (!error) { p.uploaded = true; await DB.put('photos', p); }
      } else if (op.kind === 'upsert') {
        ({ error } = await supa.from(op.table).upsert(op.row, { onConflict: 'id' }));
        if (error && error.code === '42501') {
          // upsert juga memeriksa izin INSERT (mis. shopper) — untuk baris yang sudah ada, coba UPDATE biasa
          const { id, created_at, ...patch } = op.row;
          const r2 = await supa.from(op.table).update(patch).eq('id', op.id).select('id');
          if (!r2.error && r2.data && r2.data.length) error = null;
        }
      } else if (op.kind === 'insert') {
        ({ error } = await supa.from(op.table).upsert(op.row, { onConflict: 'id', ignoreDuplicates: true }));
      } else if (op.kind === 'update') {
        ({ error } = await supa.from(op.table).update(op.patch).eq('id', op.id));
      }
      if (error && op.row && /Could not find the '(\w+)' column|column "?(\w+)"? of relation .* does not exist/i.test(error.message || '')) {
        // database belum diperbarui (schema.sql lama) → kirim tanpa kolom baru, tandai agar owner menjalankan ulang schema.sql
        const m = (error.message || '').match(/'(\w+)' column|column "?(\w+)"?/i); const col = m && (m[1] || m[2]);
        if (col && col in op.row) { delete op.row[col]; this.schemaWarn = col; await DB.put('outbox', op); return this.run(op); }
      }
      if (!error) return 'ok';
      if (this.isTransient(error)) return 'retry';
      if (op.table === 'orders' && error.code === '23505' && /code/i.test(error.message || '')) {
        const o = await DB.get('orders', op.id);
        const code = newCode();
        if (o) { o.code = code; await DB.put('orders', o); }
        op.row.code = code;
        return this.run(op);
      }
      return error.message || 'Gagal disimpan';
    } catch (e) {
      return this.isTransient(e) || /fetch/i.test(String(e)) ? 'retry' : String(e.message || e);
    }
  },
  async flush() {
    if (this.flushing || !supa || !ME) return false;
    this.flushing = true;
    let progressed = false;
    try {
      const ops = await DB.all('outbox');
      for (const op of ops) {
        if (op.failed) continue;
        const res = await this.run(op);
        if (res === 'ok') { await DB.del('outbox', op.seq); progressed = true; this.online = true; }
        else if (res === 'retry') {
          if (!navigator.onLine) { this.online = false; break; }
          if (op.table === 'photo') continue;  // foto lambat/gagal jangan menahan data lain
          op.tries = (op.tries || 0) + 1;
          if (op.tries >= 8) { op.failed = true; op.error = 'Server tidak merespons setelah beberapa kali percobaan'; }
          await DB.put('outbox', op);
          break;
        }
        else { op.failed = true; op.error = res; await DB.put('outbox', op); toast('Gagal sinkron: ' + res, 4000); }
      }
    } finally {
      this.flushing = false;
      this.updateStatus();
    }
    return progressed;
  },
  async applyRemote(table, rows, pendingIds) {
    const puts = [], dels = [];
    for (const r of rows) {
      if (pendingIds && pendingIds.has(table + ':' + r.id)) continue;
      if (r.deleted) dels.push(r.id); else puts.push(fromRow(table, r));
    }
    if (puts.length) await DB.putMany(table, puts);
    if (dels.length) await DB.delMany(table, dels);
    return puts.length + dels.length;
  },
  async pendingIds() {
    return new Set((await DB.all('outbox')).map((o) => o.table + ':' + o.id));
  },
  async pull({ full = false } = {}) {
    if (this.pulling || !supa || !ME) return 0;
    this.pulling = true;
    let changed = 0;
    try {
      const lp = full ? {} : ((await kvGet('lastPull')) || {});
      const pending = await this.pendingIds();
      const errs = [];
      for (const t of DATA_TABLES) {
        // satu tabel gagal tidak boleh menghentikan tabel lain
        try {
          let from = 0; let max = lp[t];
          const page = 500;
          for (;;) {
            let q = supa.from(t).select('*').order('updated_at', { ascending: true }).range(from, from + page - 1);
            if (lp[t]) q = q.gt('updated_at', new Date(Date.parse(lp[t]) - 120000).toISOString());
            const { data, error } = await q;
            if (error) throw error;
            changed += await this.applyRemote(t, data, pending);
            if (data.length) { const last = data[data.length - 1].updated_at; if (!max || Date.parse(last) > Date.parse(max)) max = last; }
            if (data.length < page) break;
            from += page;
          }
          if (max) lp[t] = max;
        } catch (e) {
          if (this.isTransient(e)) throw e;
          errs.push(`${t}: ${e.message || e}`);
        }
      }
      const { data: st, error: e2 } = await supa.from('settings').select('*').eq('id', 'main').maybeSingle();
      if (e2) throw e2;
      if (st && !pending.has('settings:main')) { applyShared(st.data); await kvPut('shared', S); }
      const { data: ad, error: e3 } = await supa.from('admins').select('id,name,role,email');
      if (e3) throw e3;
      if (ad) {
        await DB.clear('admins'); await DB.putMany('admins', ad);
        const mine = ad.find((a) => a.id === ME.id);
        if (mine && (mine.role !== ME.role || mine.name !== ME.name)) {
          const roleChanged = mine.role !== ME.role;
          ME = mine; await kvPut('me', ME);
          if (roleChanged) {
            toast('Peran Anda sekarang: ' + roleLabel(ME.role), 4000);
            if (!['owner', 'order', 'shopper'].includes(ME.role)) { viewPending(); return changed; }
            changed++;
          }
        }
      }
      await kvPut('lastPull', lp);
      this.lastSync = Date.now();
      this.online = true;
      this.lastError = errs.join(' · ');
      if (errs.length) console.warn('Sinkron sebagian gagal:', this.lastError);
    } catch (e) {
      if (this.isTransient(e)) this.online = false;
      else this.lastError = String(e.message || e);
      throw e;
    } finally {
      this.pulling = false;
      this.updateStatus();
    }
    return changed;
  },
  subscribe() {
    if (!supa || this.channel) return;
    this.channel = supa.channel('kt-sync')
      .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => this.onRemote(payload))
      .subscribe((status) => {
        this.realtime = status === 'SUBSCRIBED' ? 'on' : 'off';
        this.updateStatus();
        if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) this.resubscribe();
      });
  },
  resubscribe() {
    clearTimeout(this._rs);
    this._rs = setTimeout(async () => {
      if (!ME || this.realtime === 'on') return;
      try { if (this.channel) await supa.removeChannel(this.channel); } catch (e) { /* abaikan */ }
      this.channel = null; this.subscribe();
      this.sync();  // ambil perubahan yang terlewat selama realtime putus
    }, 5000);
  },
  async onRemote(payload) {
    const t = payload.table; const r = payload.new;
    if (!r || !r.id) return;
    const pending = await this.pendingIds();
    if (t === 'settings') { if (pending.has('settings:main')) return; applyShared(r.data); await kvPut('shared', S); }
    else if (t === 'admins') { await DB.put('admins', r); if (r.id === ME?.id && r.role !== ME.role) { this.pull().catch(() => {}); } }
    else if (DATA_TABLES.includes(t)) { if (!(await this.applyRemote(t, [r], pending))) return; }
    else return;
    this.lastSync = Date.now();
    onDataChanged(t);
  },
  async sync() {
    if (this._syncing) return; this._syncing = true;
    try {
      await this.flush();
      try { const c = await this.pull(); if (c) onDataChanged('*'); } catch (e) { /* offline / dicatat di lastError */ }
    } finally { this._syncing = false; this.updateStatus(); }
  },
  start() {
    if (this.started) return;
    this.started = true;
    this.subscribe();
    window.addEventListener('online', () => { this.online = true; this.sync(); });
    window.addEventListener('offline', () => { this.online = false; this.updateStatus(); });
    setInterval(() => this.sync(), 30000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { this.sync(); if (this.realtime !== 'on') this.resubscribe(); } });
    const App = plugin('App');
    if (App) App.addListener('appStateChange', (s) => { if (s.isActive) { this.sync(); if (this.realtime !== 'on') this.resubscribe(); } });
  },
  async updateStatus() {
    const ops = await DB.all('outbox');
    this.pending = ops.filter((o) => !o.failed).length;
    this.failed = ops.filter((o) => o.failed).length;
    const b = $('#syncBtn');
    if (!b || !ME) return;
    b.hidden = false;
    const off = !navigator.onLine || !this.online;
    b.className = 'sync-chip ' + (this.failed || this.lastError ? 'err' : off ? 'off' : this.pending ? 'pending' : 'ok');
    $('.txt', b).textContent = this.failed ? `${this.failed} gagal` : off ? 'Offline' : this.pending ? `${this.pending} antre` : this.lastError ? 'Cek sinkron' : 'Sinkron';
  },
};

/* Simpan & hapus data: tulis ke HP dulu, lalu antre untuk dikirim ke server */
async function saveRow(table, obj) {
  await DB.put(table, obj);
  await Sync.enqueue({ table, kind: 'upsert', id: obj.id, row: toRow(table, obj) });
}
async function removeRow(table, obj) {
  obj.deleted = true;
  await Sync.enqueue({ table, kind: 'upsert', id: obj.id, row: toRow(table, obj) });
  await DB.del(table, obj.id);
}
async function addPayment(p) {
  await DB.put('payments', p);
  await Sync.enqueue({ table: 'payments', kind: 'insert', id: p.id, row: toRow('payments', p) });
}
function finalizeOrder(o) {
  (o.items || []).forEach((it) => {
    it.qty = num(it.qty);
    it.rate = itemRate(it) || '';
    it.sellIDR = liveSellIDR(it) || num(it.sellIDR);
  });
  const t = orderTotals(o);
  o.subtotal = t.subtotal; o.total = t.total;
  return o;
}

/* Rerender saat ada perubahan dari admin lain */
const BOOT_AT = Date.now();
let FORM_OPEN = false;
let FORM_DIRTY = false;  // ada isian yang belum disimpan → jangan gambar ulang layar
const inForm = () => FORM_OPEN || FORM_DIRTY || (document.activeElement && view.contains(document.activeElement) && document.activeElement.matches('input, textarea, select'));
async function onDataChanged() {
  await loadEvents();
  updateBadge();
  renderChrome();
  if (inForm()) { if (!onDataChanged._told && Date.now() - (Sync.lastLocal || 0) > 5000 && Date.now() - BOOT_AT > 10000) { onDataChanged._told = true; toast('Ada data baru dari admin lain — tampil setelah Anda selesai'); setTimeout(() => { onDataChanged._told = false; }, 20000); } return; }
  if (sheet.open || !ME || document.body.classList.contains('noauth')) return;
  clearTimeout(onDataChanged._t);
  onDataChanged._t = setTimeout(() => {
    const y = window.scrollY;
    route({ keepScroll: true }).then(() => window.scrollTo(0, y));
  }, 500);
}
async function updateBadge() {
  const n = (await DB.all('orders')).filter((o) => o.status === 'menunggu').length;
  const b = $('#orderBadge');
  b.hidden = !n || isShopper();
  b.textContent = n;
}

/* ================= Photos ================= */
const photoCache = new Map();
const photoUrl = (id) => /^https?:|^data:/.test(id) ? id : `${CFG.supabaseUrl}/storage/v1/object/public/photos/${encodeURIComponent(id)}.jpg`;
async function compressImage(file, max = 1280, q = 0.75) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}
async function savePhotos(files, opt = {}) {
  const ids = [];
  for (const f of files) {
    const data = await compressImage(f, opt.max || 1280, opt.q || 0.75);
    const id = 'ph_' + uid();
    await DB.put('photos', { id, data, uploaded: false });
    photoCache.set(id, data);
    await Sync.enqueue({ table: 'photo', kind: 'upload', id });
    ids.push(id);
  }
  return ids;
}
async function hydratePhotos(root = view) {
  for (const img of $$('img[data-pid]', root)) {
    const id = img.dataset.pid;
    if (!id) continue;
    let d = photoCache.get(id);
    if (!d && !/^https?:/.test(id)) { const p = await DB.get('photos', id); d = p && p.data; if (d) photoCache.set(id, d); }
    img.onerror = () => {
      img.onerror = null;
      if (img.classList.contains('thumb')) { const d = document.createElement('div'); d.className = 'thumb'; d.textContent = '📦'; img.replaceWith(d); }
      else { img.removeAttribute('src'); img.style.background = 'var(--bg-2)'; }
    };
    img.src = d || photoUrl(id);
  }
}
function openLightbox(src) {
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `<img src="${src}" alt="">`;
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}
const photoTiles = (ids, removable) => (ids || []).map((id) =>
  `<div class="photo"><img data-pid="${esc(id)}" data-zoom alt="">${removable ? `<button type="button" data-rm-photo="${esc(id)}" aria-label="Hapus foto">✕</button>` : ''}</div>`).join('');
const photoAdd = (key, label = 'Galeri') =>
  `<label class="photo-add">📷<br>Kamera<input type="file" accept="image/*" capture="environment" data-add-photo="${key}"></label>` +
  `<label class="photo-add">🖼️<br>${label}<input type="file" accept="image/*" multiple data-add-photo="${key}"></label>`;
const thumbOf = (it) => (it.photos && it.photos[0]) || it.productPhoto || '';
const thumbHTML = (pid, zoom) => pid ? `<img class="thumb" data-pid="${esc(pid)}" ${zoom ? 'data-zoom' : ''} alt="">` : '<div class="thumb">📦</div>';

/* ================= Sheet (bottom dialog) ================= */
const sheet = $('#sheet');
function openSheet(html, onMount) {
  sheet.innerHTML = `<div class="sheet-inner">${html}</div>`;
  if (!sheet.open) sheet.showModal();
  sheet.onclick = (e) => { if (e.target === sheet) closeSheet(); };
  sheet.onclose = null;
  onMount && onMount(sheet);
  formatMoneyInputs(sheet);
}
function closeSheet() { if (sheet.open) sheet.close(); }
function confirmSheet(msg, okLabel = 'Ya, lanjut', danger = true, sub = '') {
  return new Promise((res) => {
    let done = false;
    const fin = (v) => { if (!done) { done = true; res(v); } };
    openSheet(`<h3>${esc(msg)}</h3>${sub ? `<p class="muted" style="white-space:pre-line">${esc(sub)}</p>` : ''}<div class="btn-col">
      <button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button>
      <button class="btn ghost" data-no>Batal</button></div>`, (s) => {
      $('[data-ok]', s).onclick = () => { fin(true); closeSheet(); };
      $('[data-no]', s).onclick = () => { fin(false); closeSheet(); };
      s.onclose = () => fin(false);
    });
  });
}

/* ================= External / WhatsApp ================= */
function openExternal(url) {
  if (isNative()) window.location.href = url;
  else window.open(url, '_blank');
}
function openWA(phone, text) {
  openExternal(`https://wa.me/${normPhone(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`);
}
async function shareText(title, text) {
  const Share = plugin('Share');
  try {
    if (Share) return await Share.share({ title, text, dialogTitle: title });
    if (navigator.share) return await navigator.share({ title, text });
  } catch (e) { return; }
  try { await navigator.clipboard.writeText(text); toast('Teks disalin ke clipboard'); } catch (e) { toast('Tidak bisa menyalin'); }
}
const webBase = () => { const u = S.webUrl || CFG.webUrl || ''; return u && !u.endsWith('/') ? u + '/' : u; };
const trackLink = (o) => o.trackToken && webBase() ? `${webBase()}lacak.html?k=${encodeURIComponent(o.code)}&t=${encodeURIComponent(o.trackToken)}` : '';

/* ================= Chrome (header/tabbar) ================= */
function renderChrome() {
  $('#brandName').textContent = S.business || 'KuyTitip';
  const chip = $('#rateChip');
  const ev = curEv();
  const cur = evCfg(ev).currency;
  const r = rateOf(cur);
  if (ME && ev) {
    chip.hidden = false;
    chip.textContent = `${ev.flag || '✈️'} ${ev.code || ev.name}${cur !== 'IDR' && r ? ` · ${lockedRate(cur, ev) ? '🔒' : ''}${fmtIDR(r)}` : ''}`;
    chip.title = cur !== 'IDR' && r ? `1 ${cur} = ${fmtIDR(r)} — ketuk untuk ganti event` : 'Ketuk untuk ganti event';
  } else chip.hidden = true;
}
function setTab(tab) { $$('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab)); }

/* ================= Login / pending ================= */
function viewLogin(mode = 'login', msg = '') {
  document.body.classList.add('noauth');
  FORM_OPEN = false;
  if (!supa) {
    view.innerHTML = `<div class="auth-wrap"><div class="alert err">Konfigurasi Supabase tidak ditemukan (config.js).</div></div>`;
    return;
  }
  const signup = mode === 'signup';
  view.innerHTML = `<div class="auth-wrap">
    <img class="auth-logo-img" src="logo.png" alt="KuyTitipIbuMami">
    <h1 class="page-title center">${esc(S.business || 'KuyTitip')}</h1>
    <p class="page-sub center">${signup ? 'Daftar sebagai admin baru. Owner perlu menyetujui akun Anda.' : 'Masuk sebagai admin'}</p>
    ${msg ? `<div class="alert ${/berhasil/i.test(msg) ? 'ok' : 'err'}">${esc(msg)}</div>` : ''}
    <form class="card" id="authForm">
      ${signup ? `<div class="field"><label class="req">Nama</label><input class="input" id="aName" autocomplete="name" required></div>` : ''}
      <div class="field"><label class="req">Email</label><input class="input" id="aEmail" type="email" autocomplete="email" required></div>
      <div class="field"><label class="req">Password</label><input class="input" id="aPass" type="password" minlength="6" autocomplete="${signup ? 'new-password' : 'current-password'}" required>
        ${signup ? '<div class="help">Minimal 6 karakter.</div>' : ''}</div>
      <button class="btn primary" id="aSubmit" type="submit">${signup ? 'Daftar' : 'Masuk'}</button>
    </form>
    <button class="btn ghost" id="aToggle">${signup ? 'Sudah punya akun? Masuk' : 'Admin baru? Daftar di sini'}</button>
  </div>`;
  $('#aToggle').onclick = () => viewLogin(signup ? 'login' : 'signup');
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#aEmail').value.trim(); const password = $('#aPass').value;
    const btn = $('#aSubmit'); btn.disabled = true; btn.textContent = 'Memproses…';
    try {
      if (signup) {
        const name = $('#aName').value.trim();
        const { data, error } = await supa.auth.signUp({ email, password, options: { data: { name } } });
        if (error) throw error;
        if (!data.session) return viewLogin('login', 'Pendaftaran berhasil. Cek email untuk konfirmasi, lalu masuk. (Owner bisa mematikan konfirmasi email di Supabase.)');
      } else {
        const { error } = await supa.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      await afterAuth();
    } catch (err) {
      const m = String(err.message || err);
      const nice = /invalid login/i.test(m) ? 'Email atau password salah.'
        : /not confirmed/i.test(m) ? 'Email belum dikonfirmasi. Cek inbox Anda, atau minta owner mematikan konfirmasi email.'
        : /already registered|already exists/i.test(m) ? 'Email ini sudah terdaftar — silakan masuk.'
        : /fetch|network/i.test(m) ? 'Tidak ada koneksi internet. Login pertama butuh internet.'
        : m;
      viewLogin(mode, nice);
      $('#aEmail').value = email;
    }
  };
}
function viewPending(msg = '') {
  document.body.classList.add('noauth');
  const disabled = ME?.role === 'disabled';
  view.innerHTML = `<div class="auth-wrap">
    <h1 class="page-title center">${msg ? 'Belum bisa masuk' : disabled ? 'Akun dinonaktifkan' : 'Menunggu persetujuan'}</h1>
    ${msg ? `<div class="alert err">${esc(msg)}</div>` : `<div class="alert ${disabled ? 'err' : 'info'}">${disabled
      ? 'Akun Anda sudah dinonaktifkan oleh owner.'
      : `Halo ${esc(ME?.name || '')}, akun Anda sudah terdaftar. Minta owner membuka menu <b>Saya → Kelola admin</b> dan memberi Anda peran.`}</div>`}
    <div class="btn-col"><button class="btn primary" id="pRetry">Cek lagi</button><button class="btn ghost" id="pOut">Keluar</button></div></div>`;
  $('#pRetry').onclick = () => afterAuth();
  $('#pOut').onclick = () => logout();
}
async function logout() {
  const ops = (await DB.all('outbox')).length;
  if (ops && !(await confirmSheet(`${ops} perubahan belum terkirim ke server`, 'Tetap keluar', true, 'Perubahan itu akan hilang kalau Anda keluar sekarang.'))) return;
  try { await supa.auth.signOut(); } catch (e) { /* offline */ }
  for (const s of [...STORES, 'outbox']) await DB.clear(s);
  photoCache.clear(); ME = null;
  location.hash = '#/beranda';
  location.reload();
}

async function afterAuth() {
  if (!supa) return viewLogin();
  const { data: { session } } = await supa.auth.getSession();
  if (!session) return viewLogin();
  let me = await kvGet('me');
  if (me && me.id !== session.user.id) {
    for (const s of [...STORES, 'outbox']) if (s !== 'kv') await DB.clear(s);
    await DB.delMany('kv', ['me', 'lastPull']);
    me = null;
  }
  try {
    const { data, error } = await supa.from('admins').select('id,name,role,email').eq('id', session.user.id).maybeSingle();
    if (error) {
      if (/relation|does not exist|schema cache|PGRST20|42P01/i.test(`${error.message} ${error.code}`)) {
        return viewPending('Database Supabase belum disiapkan. Owner perlu menjalankan file supabase/schema.sql di SQL Editor.');
      }
      if (!Sync.isTransient(error)) throw error;
    }
    if (data) { me = data; await kvPut('me', me); }
    else if (!error) return viewPending('Data admin tidak ditemukan. Pastikan schema.sql sudah dijalankan sebelum mendaftar, lalu daftar ulang dengan email lain.');
  } catch (e) {
    if (!me) return viewLogin('login', 'Tidak bisa terhubung ke server: ' + (e.message || e));
  }
  if (!me) return viewLogin('login', 'Butuh internet untuk login pertama kali.');
  ME = me;
  if (!['owner', 'order', 'shopper'].includes(ME.role)) return viewPending();
  document.body.classList.remove('noauth');
  CUR_EV = (await kvGet('curEvent')) || '';
  await loadEvents();
  renderChrome();
  await migrateV1();
  Sync.updateStatus();
  Sync.start();
  if (!(await kvGet('lastPull'))) {
    view.innerHTML = `<div class="empty"><div class="big">⏳</div>Mengunduh data dari server…</div>`;
    await Sync.flush();
    try { await Sync.pull({ full: true }); } catch (e) { toast('Gagal mengambil data: ' + (e.message || e), 4000); }
    await loadEvents(); renderChrome();
  } else {
    Sync.pull().then((c) => { if (c) onDataChanged(); }).catch(() => {});
  }
  Sync.flush();
  updateBadge();
  if (!location.hash || location.hash === '#/') location.replace('#/beranda');
  await route();
  ensureRate(evCfg().currency).then(renderChrome).catch(() => {});
}

/* Data lama (versi 1, hanya di HP) → kirim ke server sekali saja */
async function migrateV1() {
  if (await kvGet('migratedV2')) return;
  const v1 = await DB.get('kv', 'settings');
  if (canSell()) {
    const [customers, products, orders, photos] = await Promise.all([DB.all('customers'), DB.all('products'), DB.all('orders'), DB.all('photos')]);
    for (const ph of photos) if (!ph.uploaded) await Sync.enqueue({ table: 'photo', kind: 'upload', id: ph.id });
    for (const c of customers) { c.phone = normPhone(c.phone); await saveRow('customers', c); }
    for (const p of products) { p.description = p.description || ''; if (p.published === undefined) p.published = true; await saveRow('products', p); }
    for (const o of orders) {
      if (num(o.paid) > 0) await addPayment({ id: 'pay_' + uid(), orderId: o.id, amount: num(o.paid), method: '', note: 'Data lama', createdAt: o.createdAt || Date.now() });
      delete o.paid;
      o.source = o.source || 'admin';
      finalizeOrder(o);
      await saveRow('orders', o);
    }
    if (customers.length + products.length + orders.length) toast(`Mengirim data lama (${orders.length} pesanan) ke server…`, 3500);
  }
  if (v1 && isOwner()) {
    const { id, rates, ...rest } = v1;
    if (rates) { L.rates = { ...rates, ...L.rates }; await saveLocal(); }
    try {
      const { data } = await supa.from('settings').select('data').eq('id', 'main').maybeSingle();
      applyShared({ ...(data ? data.data : S), ...rest });
    } catch (e) { applyShared({ ...S, ...rest }); }
    await saveShared();
  }
  if (v1) await DB.del('kv', 'settings');
  await kvPut('migratedV2', true);
}

/* ================= Mini charts (SVG) ================= */
const DONUT_STATUSES = [['menunggu', 'Menunggu', '#E5484D'], ['baru', 'Baru', '#3E63DD'], ['dibeli', 'Sudah dibeli', '#D97706'], ['dikirim', 'Dikirim', '#2B9A66'], ['selesai', 'Selesai', '#8E4EC6']];
function ringSVG(pct, size = 104) {
  const r = 42, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct));
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${v}% terbayar">
    <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent-soft)" stroke-width="10"/>
    <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round"
      stroke-dasharray="${(c * v / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/></svg>`;
}
function donutSVG(counts, size = 120) {
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const r = 40, c = 2 * Math.PI * r; let off = 0;
  const gap = counts.filter((x) => x > 0).length > 1 ? 1.6 : 0;
  const segs = counts.map((n, i) => {
    if (!n) return '';
    const len = c * n / total;
    const seg = `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${DONUT_STATUSES[i][2]}" stroke-width="16"
      stroke-dasharray="${Math.max(0.1, len - gap).toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 50 50)"><title>${DONUT_STATUSES[i][1]}: ${n}</title></circle>`;
    off += len; return seg;
  }).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="Komposisi status pesanan">${segs}
    <text x="50" y="49" text-anchor="middle" font-size="16" font-weight="800" fill="var(--ink)">${counts.reduce((a, b) => a + b, 0)}</text>
    <text x="50" y="62" text-anchor="middle" font-size="7.5" fill="var(--ink-2)">pesanan</text></svg>`;
}
function lineSVG(labels, values) {
  const W = 320, H = 140, pl = 26, pr = 10, pt = 14, pb = 24;
  const max = Math.max(1, ...values); const step = (W - pl - pr) / Math.max(1, values.length - 1);
  const x = (i) => pl + i * step; const y = (v) => pt + (H - pt - pb) * (1 - v / max);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const ticks = [0, Math.ceil(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Jumlah pesanan per hari">
    <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map((t) => `<line x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)" stroke-width="1"/><text x="${pl - 6}" y="${y(t) + 3}" text-anchor="end" font-size="9" fill="var(--muted)">${t}</text>`).join('')}
    <polygon points="${x(0)},${y(0)} ${pts} ${x(values.length - 1)},${y(0)}" fill="url(#ga)"/>
    <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="#fff" stroke="var(--accent)" stroke-width="2"/>`).join('')}
    ${labels.map((l, i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="var(--muted)">${l}</text>`).join('')}
    ${values.map((v, i) => `<rect data-tip="${labels[i]}: ${v} pesanan" data-x="${x(i)}" data-y="${y(v)}" x="${x(i) - step / 2}" y="0" width="${step}" height="${H}" fill="transparent"/>`).join('')}
  </svg>`;
}
function bindTip(box) {
  if (!box) return;
  const tip = $('.chart-tip', box); const svg = $('svg', box);
  const show = (t) => {
    const r = svg.getBoundingClientRect(); const k = r.width / 320;
    tip.textContent = t.dataset.tip; tip.style.left = (num(t.dataset.x) * k) + 'px'; tip.style.top = (num(t.dataset.y) * k) + 'px'; tip.style.opacity = 1;
  };
  $$('[data-tip]', box).forEach((t) => { t.addEventListener('mouseenter', () => show(t)); t.addEventListener('touchstart', () => show(t), { passive: true }); });
  box.addEventListener('mouseleave', () => { tip.style.opacity = 0; });
}

/* ================= Views: Beranda + Kalkulator ================= */
const DEFAULT_CATEGORIES = [['Skincare', '🧴'], ['Vitamin & Suplemen', '💊'], ['Herbal & Wellness', '🌿'], ['Parfum', '🌸'], ['Fashion', '👕'],
  ['Tas & Aksesori', '👜'], ['Sepatu', '👟'], ['Makanan & Snack', '🍫'], ['Tumbler & Lifestyle', '🥤'], ['Anak & Bayi', '🧸']].map(([name, icon]) => ({ name, icon }));
const categories = () => (Array.isArray(S.categories) && S.categories.length ? S.categories : DEFAULT_CATEGORIES);
const catIcon = (n) => (categories().find((c) => c.name === n) || {}).icon || '🛍️';

function pickEventSheet() {
  if (!EVENTS.length) { if (isOwner()) location.hash = '#/event/baru'; else toast('Belum ada event jastip'); return; }
  openSheet(`<h3>Pilih event aktif</h3><p class="muted small" style="margin-top:-6px">Kalkulator, pesanan baru & daftar belanja memakai pengaturan event ini.</p>
    <div class="pick">${activeEvents().map((e) => `<button class="list-item" data-pick-ev="${e.id}">
      <div class="ev-flag">${esc(e.flag || '✈️')}</div><div style="flex:1;min-width:0"><div class="title">${esc(e.name)} <span class="muted small">${esc(e.code)}</span></div>
      <div class="sub">${esc(evStatusLabel(e.status))} · ${esc(e.currency)}${e.poStart || e.poEnd ? ' · ' + esc(fmtRangeD(e.poStart, e.poEnd)) : ''}</div></div>
      ${e.id === curEv()?.id ? '<span class="badge pay-lunas">Aktif</span>' : ''}</button>`).join('')}</div>
    <div class="btn-col">${isOwner() ? '<a class="btn" href="#/event" data-close>Kelola event</a>' : ''}<button class="btn ghost" data-close>Tutup</button></div>`, (sh) => {
    $$('[data-close]', sh).forEach((b) => b.addEventListener('click', closeSheet));
    $$('[data-pick-ev]', sh).forEach((b) => b.onclick = async () => { await setCurEv(b.dataset.pickEv); closeSheet(); toast('Event aktif: ' + evLabel(curEv())); route({ keepScroll: true }); });
  });
}

function eventHero(ev, extra = '') {
  if (!ev) return `<section class="ev-hero"><div class="ev-hero-in"><span class="ev-pill">EVENT</span><h1>Belum ada event</h1>
    <p>${isOwner() ? 'Buat event jastip pertama (mis. Bangkok, Jepang).' : 'Minta owner membuat event jastip.'}</p>${isOwner() ? '<a class="btn primary sm" href="#/event/baru" style="width:auto;margin-top:10px">+ Buat event</a>' : ''}</div></section>`;
  const bg = ev.banner ? `<div class="ev-hero-bg" style="background-image:url('${esc(photoCache.get(ev.banner) || photoUrl(ev.banner))}')"></div>` : `<div class="ev-hero-bg fb"></div><div class="ev-hero-flag">${esc(ev.flag || '✈️')}</div>`;
  return `<section class="ev-hero" style="--ev:${esc(ev.color || '#ef3b2d')}">${bg}<div class="ev-hero-fade"></div>
    <div class="ev-hero-in"><span class="ev-pill">${esc(ev.title || 'OPEN JASTIP')}</span>
      <h1${(ev.name || "").length > 12 ? " class=\"long\"" : ""}>${esc(ev.name)}</h1>
      <div class="ev-dates">${esc(fmtRangeD(ev.poStart, ev.poEnd) || 'Jadwal belum diisi')}</div>
      <div class="ev-meta"><span class="badge ${ev.status === 'open' ? 'pay-lunas' : ev.status === 'closed' ? 'st-dibeli' : 'st-batal'}">${esc(evStatusLabel(ev.status))}</span>
        <span>${esc(ev.currency)} · fee ${ev.feeType === 'flat' ? fmtIDR(ev.feeValue) : num(ev.feeValue) + '%'}</span></div>
      ${extra}</div></section>`;
}

async function viewHome() {
  setTab('beranda');
  const [allOrders, pm] = await Promise.all([DB.all('orders'), paidMap()]);
  const evSel = viewHome.ev ?? (curEv()?.id || '');
  const ev = evById(evSel);
  const orders = allOrders.filter((o) => !evSel || o.eventId === evSel || (!o.eventId && ev && o.trip === ev.name));
  const scope = orders.filter((o) => !['batal', 'menunggu'].includes(o.status));
  let omzet = 0, profit = 0, due = 0, aktif = 0;
  scope.forEach((o) => { const t = orderTotals(o, pm[o.id]); omzet += t.total; profit += t.profit; due += t.due; if (o.status !== 'selesai') aktif++; });
  const waiting = orders.filter((o) => o.status === 'menunggu').length;
  const toBuy = orders.filter((o) => ['baru', 'dibeli'].includes(o.status)).reduce((a, o) => a + (o.items || []).filter((i) => !i.bought && !i.soldOut).reduce((b, i) => b + num(i.qty), 0), 0);
  let qtyAll = 0, qtyBought = 0;
  scope.forEach((o) => (o.items || []).forEach((i) => { if (i.soldOut) return; qtyAll += num(i.qty); if (i.bought || ['dikirim', 'selesai'].includes(o.status)) qtyBought += num(i.qty); }));
  const pct = qtyAll ? Math.round(qtyBought / qtyAll * 100) : 0;
  const paidAll = scope.reduce((a, o) => a + Math.min(num(pm[o.id]), orderTotals(o).total), 0);
  const payPct = omzet ? Math.round(paidAll / omzet * 100) : 0;
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });
  const perDay = days.map((d) => orders.filter((o) => o.status !== 'batal' && o.createdAt >= d.getTime() && o.createdAt < d.getTime() + 864e5).length);
  const stCount = DONUT_STATUSES.map(([k]) => orders.filter((o) => o.status === k).length);
  const stTotal = stCount.reduce((a, b) => a + b, 0);
  const recent = orders.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 4);
  const cmap = Object.fromEntries((await DB.all('customers')).map((x) => [x.id, x]));
  const cfgEv = ev || curEv();
  const cfg = evCfg(cfgEv);
  const c = { cur: cfg.currency || 'IDR', fee: { ...cfg.fee }, ship: cfg.shipPerKg, round: cfg.rounding };

  view.innerHTML = `
    <p class="eyebrow">Dashboard</p>
    <h1 class="page-title">Halo, ${esc(ME.name || 'Admin')} 👋</h1>
    <p class="page-sub">${esc(roleLabel(ME.role))} · ${activeEvents().filter((e) => e.status === 'open').length} event PO dibuka</p>
    ${waiting && !isShopper() ? `<a class="alert warn" href="#/pesanan?f=masuk">🔔 ${waiting} pesanan web menunggu konfirmasi →</a>` : ''}
    ${EVENTS.length ? evChips(evSel, 'data-evh') : ''}
    ${ev ? eventHero(ev) : !EVENTS.length ? eventHero(null) : ''}

    <section class="hero-red">
      <div class="lbl">Progres belanja${ev ? ' · ' + esc(ev.name) : ' · semua event'}</div>
      <div class="big">${pct}<small>%</small></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="mini">
        <div><b>${aktif}</b><span>Pesanan aktif</span></div>
        <div><b>${waiting}</b><span>Menunggu</span></div>
        <a href="#/belanja" style="color:inherit;text-decoration:none"><div><b>${toBuy}</b><span>Belum dibeli ›</span></div></a>
      </div>
    </section>

    ${isShopper() ? '' : `<div class="dash-grid">
      <section class="card"><div class="card-head"><h2>Omzet</h2></div>
        <div class="stat-value" style="font-size:clamp(1rem,4.6vw,1.25rem);font-weight:800;white-space:nowrap">${fmtIDR(omzet)}</div>
        <div class="muted small" style="margin-top:6px">Profit ≈ <b style="color:var(--ok)">${fmtIDR(profit)}</b></div>
        <div class="muted small" style="margin-top:2px">Belum dibayar <b style="color:var(--accent)">${fmtIDR(due)}</b></div></section>
      <section class="card"><div class="card-head"><h2>Pembayaran</h2></div>
        <div class="ring-wrap">${ringSVG(payPct)}<div class="ring-val">${payPct}%<small>terbayar</small></div></div></section>
    </div>`}

    <section class="card">
      <div class="card-head"><h2>Tren pesanan</h2><span class="muted small">7 hari terakhir</span></div>
      <div class="chart-box" id="trend">${lineSVG(days.map((d) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })), perDay)}<div class="chart-tip"></div></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Status pesanan</h2><a href="#/pesanan?f=semua">Lihat semua</a></div>
      ${stTotal ? `<div class="donut-row"><div id="donut">${donutSVG(stCount)}</div>
        <div class="legend">${DONUT_STATUSES.map(([k, l, col], i) => `<div><i style="background:${col}"></i><span>${l}</span><b>${stCount[i]}</b><span class="small" style="flex:0 0 38px;text-align:right">${Math.round(stCount[i] / stTotal * 100)}%</span></div>`).join('')}</div></div>`
      : '<p class="muted">Belum ada pesanan.</p>'}
    </section>

    ${recent.length ? `<section class="card recent">
      <div class="card-head"><h2>Pesanan terbaru</h2><a href="#/pesanan">Lihat semua</a></div>
      ${recent.map((o) => { const cu = cmap[o.customerId]; const oe = evById(o.eventId); return `<a class="list-item" href="#/pesanan/${o.id}">
        <div class="avatar">${esc(oe?.flag || (cu?.name || '?').slice(0, 1).toUpperCase())}</div>
        <div style="flex:1;min-width:0"><div class="title">${esc(cu?.name || 'Tanpa customer')}</div>
          <div class="sub">#${esc(o.code)} · ${statusLabel(o.status)} · ${fmtAgo(o.createdAt)}</div></div>
        ${o.status === 'menunggu' ? '<span class="dot-new" title="Baru masuk"></span>' : ''}
        ${isShopper() ? '' : `<div class="amount small">${fmtIDR(orderTotals(o, pm[o.id]).total)}</div>`}</a>`; }).join('')}
    </section>` : ''}

    <p class="eyebrow">Alat bantu</p>
    <h1 class="page-title">Kalkulator jastip</h1>
    <p class="page-sub">${cfgEv ? `Memakai pengaturan event <b>${esc(evLabel(cfgEv))}</b>.` : 'Hitung kurs dan fee jastip per item.'}${isOwner() && cfgEv ? ' Simpan untuk mengubah markup bawaan event ini.' : ''}</p>

    <section class="card" id="cDomestic" hidden>
      <h2>🇮🇩 Event dalam negeri</h2>
      <p class="hint">Belanja dalam Rupiah — tidak perlu kurs. Isi diskon toko/outlet bila ada, ongkir per kg untuk kurir ke kota buyer.</p>
      <button class="btn sm" type="button" id="cToForeign">Hitung dengan mata uang asing</button>
    </section>
    <section class="card" id="cKurs">
      <h2>Kurs</h2>
      <p class="hint">Kurs terkini diambil otomatis, bisa diganti manual.</p>
      <div class="field"><label>Mata uang belanja</label>
        <select class="input" id="cCur">${curOptions(c.cur, true)}</select></div>
      <div class="field"><label>Kurs ke IDR</label>
        <div class="row"><input class="input grow" id="cRate" data-money data-dec="4" inputmode="decimal" value="${rateOf(c.cur) || ''}" placeholder="mis. 487">
        <button class="btn sm" id="cRefresh" type="button">↻ Perbarui</button></div>
        <div class="help" id="cRateInfo"></div></div>
    </section>

    <section class="card">
      <h2>Fee jastip</h2>
      <p class="hint">Persen dihitung dari harga beli (sudah dalam Rupiah), atau langsung nilai flat per item.</p>
      <div class="field"><label>Jenis fee</label>
        <div class="seg" id="cFeeType"><button type="button" data-v="percent">Persen (%)</button><button type="button" data-v="flat">Flat (Rp)</button></div></div>
      <div class="field"><label id="cFeeLbl">Nilai fee</label><input class="input" id="cFee" data-money data-dec="2" inputmode="decimal" value="${c.fee.value}"></div>
      <div class="two">
        <div class="field"><label>Ongkir per kg (Rp)</label><input class="input" id="cShip" data-money inputmode="decimal" value="${c.ship || ''}" placeholder="0"></div>
        <div class="field"><label>Pembulatan ke atas</label>
          <select class="input" id="cRound">${[0, 500, 1000, 5000, 10000].map((v) => `<option value="${v}" ${v === num(c.round) ? 'selected' : ''}>${v ? fmtIDR(v) : 'Tanpa'}</option>`).join('')}</select></div>
      </div>
    </section>

    <section class="card">
      <h2>Coba hitung</h2>
      <div class="two">
        <div class="field"><label id="cBuyLbl">Harga beli</label><input class="input" id="cBuy" data-money data-dec="2" inputmode="decimal" placeholder="0"></div>
        <div class="field"><label>Berat (gram)</label><input class="input" id="cWeight" data-money inputmode="decimal" placeholder="0"></div>
      </div>
      <div class="field"><label>Diskon toko / outlet (%) <span class="muted">— opsional</span></label><input class="input" id="cDisc" data-money data-dec="2" inputmode="decimal" placeholder="mis. 30"></div>
      <div class="result" id="cResult"></div>
      ${isOwner() && cfgEv ? `<div class="toggle-row" style="margin-top:12px;padding-bottom:4px"><span>Kunci kurs untuk event ${esc(cfgEv.name)}</span>
        <label class="switch"><input type="checkbox" id="cLock" ${num(cfgEv.lockedRate) ? 'checked' : ''}><span></span></label></div>` : ''}
      <div class="btn-col" style="margin-top:14px">
        ${isOwner() && cfgEv ? `<button class="btn primary" id="cSave" type="button">Simpan sebagai markup bawaan ${esc(cfgEv.name)}</button>` : ''}
        <button class="btn" id="cCopy" type="button">Bagikan harga ini</button>
      </div>
    </section>`;

  const el = (id) => $('#' + id);
  const setFeeType = (t) => {
    c.fee.type = t;
    $$('#cFeeType button').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
    el('cFeeLbl').textContent = t === 'flat' ? 'Fee per item (Rp)' : 'Fee (%) dari harga beli';
  };
  const info = () => {
    const r = L.rates[c.cur];
    const lk = lockedRate(c.cur, cfgEv);
    el('cRateInfo').textContent = lk ? `🔒 Dikunci owner: ${fmtIDR(lk)}${r ? ` · kurs pasar ${fmtRate(r.rate)} (${fmtAgo(r.at)})` : ''}`
      : r ? `Sumber: ${r.src} · diperbarui ${fmtAgo(r.at)}` : 'Belum ada kurs — tekan Perbarui (butuh internet) atau isi manual.';
    el('cBuyLbl').textContent = c.cur === 'IDR' ? 'Harga label (Rp)' : `Harga beli (${c.cur})`;
    const dom = c.cur === 'IDR';
    el('cDomestic').hidden = !dom; el('cKurs').hidden = dom;
    if (dom) el('cRate').value = 1;
    if (el('cLock')) el('cLock').closest('.toggle-row').hidden = dom;
  };
  const recalc = () => {
    const rate = num(el('cRate').value);
    c.fee.value = num(el('cFee').value); c.ship = num(el('cShip').value); c.round = num(el('cRound').value);
    const disc = Math.min(100, Math.max(0, num(el('cDisc').value)));
    const buyNet = num(el('cBuy').value) * (1 - disc / 100);
    const r = calcSell({ buy: buyNet, rate, weightG: el('cWeight').value, fee: c.fee, shipPerKg: c.ship, rounding: c.round });
    c.last = r;
    el('cResult').innerHTML = `
      ${disc ? `<div class="line"><span>Setelah diskon ${disc.toLocaleString('id-ID')}%</span><b>${fmtCur(buyNet, c.cur)}</b></div>` : ''}
      <div class="line"><span>${c.cur === 'IDR' ? 'Modal' : `Modal (${esc(c.cur)} → IDR)`}</span><b>${fmtIDR(r.modal)}</b></div>
      <div class="line"><span>Fee jastip</span><b>${fmtIDR(r.fee)}</b></div>
      <div class="line"><span>Ongkir (berat)</span><b>${fmtIDR(r.ship)}</b></div>
      <div class="line total"><span>Harga jual</span><b>${fmtIDR(r.sell)}</b></div>`;
  };
  const refresh = async (force) => {
    if (c.cur === 'IDR') { info(); recalc(); return; }
    el('cRateInfo').textContent = 'Mengambil kurs…';
    try {
      if (force) await fetchRate(c.cur); else await ensureRate(c.cur);
      const v = force && !lockedRate(c.cur, cfgEv) ? L.rates[c.cur]?.rate : rateOf(c.cur);
      if (v) el('cRate').value = v; else toast('Kurs belum tersedia — isi manual');
    } catch (e) { toast(e.message); }
    info(); recalc();
  };
  setFeeType(c.fee.type); info(); recalc();
  $$('#cFeeType button').forEach((b) => b.onclick = () => { setFeeType(b.dataset.v); recalc(); });
  ['cFee', 'cShip', 'cBuy', 'cWeight', 'cRate', 'cDisc'].forEach((id) => el(id).oninput = recalc);
  el('cRound').onchange = recalc;
  el('cRate').onchange = async () => {
    const v = num(el('cRate').value);
    if (v > 0 && !lockedRate(c.cur, cfgEv)) { L.rates[c.cur] = { rate: v, at: Date.now(), src: 'manual' }; await saveLocal(); info(); renderChrome(); }
  };
  el('cCur').onchange = () => { c.cur = el('cCur').value; el('cRate').value = rateOf(c.cur) || ''; info(); recalc(); refresh(false); };
  el('cRefresh').onclick = () => refresh(true);
  el('cToForeign').onclick = () => { el('cCur').value = 'THB'; el('cCur').onchange(); };
  if (el('cSave')) el('cSave').onclick = async () => {
    const e = { ...cfgEv };
    const v = num(el('cRate').value);
    Object.assign(e, { currency: c.cur, feeType: c.fee.type, feeValue: c.fee.value, shipPerKg: c.ship, rounding: c.round, lockedRate: c.cur !== 'IDR' && el('cLock').checked && v > 0 ? v : '' });
    await saveRow('events', e); await loadEvents(); renderChrome(); info();
    toast(`Markup bawaan ${e.name} disimpan ✓`);
  };
  el('cCopy').onclick = () => {
    const r = c.last;
    if (!r || !num(el('cBuy').value)) return toast('Isi harga beli dulu');
    shareText('Harga jastip', `Harga ${c.cur} ${el('cBuy').value} → harga jastip ${fmtIDR(r.sell)} (kurs ${fmtRate(num(el('cRate').value))})`);
  };
  bindTip($('#trend'));
  $$('[data-evh]').forEach((b) => b.onclick = async () => { viewHome.ev = b.dataset.evh; if (b.dataset.evh) await setCurEv(b.dataset.evh); viewHome(); });
  if (!rateOf(c.cur) || (!lockedRate(c.cur, cfgEv) && L.rates[c.cur] && Date.now() - L.rates[c.cur].at > 6 * 3600e3)) refresh(false);
}

/* ================= Views: Event jastip ================= */
async function viewEvents() {
  setTab('saya');
  const [orders] = await Promise.all([DB.all('orders')]);
  view.innerHTML = `
    <button class="back" onclick="location.hash='#/saya'">‹ Saya</button>
    <p class="eyebrow">Event jastip</p>
    <h1 class="page-title">Event</h1>
    <p class="page-sub">Setiap event punya mata uang, kurs, fee, ongkir & periode PO sendiri. Event berstatus <b>PO dibuka</b> atau <b>ditutup</b> tampil di web buyer.</p>
    ${EVENTS.length ? EVENTS.map((e) => { const n = orders.filter((o) => o.eventId === e.id && o.status !== 'batal').length; return `
      <a class="ev-card" href="#/event/${e.id}" style="--ev:${esc(e.color || '#ef3b2d')}">
        ${e.banner ? `<img data-pid="${esc(e.banner)}" alt="">` : `<span class="ev-card-flag">${esc(e.flag || '✈️')}</span>`}
        <div class="ev-card-in"><small>${esc(e.title || 'OPEN JASTIP')} · ${esc(e.code)}</small><b>${esc(e.name)}</b>
          <span>${esc(fmtRangeD(e.poStart, e.poEnd) || 'Jadwal belum diisi')}</span>
          <span class="badge ${e.status === 'open' ? 'pay-lunas' : e.status === 'closed' ? 'st-dibeli' : 'st-batal'}">${esc(evStatusLabel(e.status))}</span> <span class="small">${n} pesanan · ${esc(e.currency)}</span></div></a>`; }).join('')
    : '<div class="empty"><div class="big">✈️</div>Belum ada event.</div>'}
    ${isOwner() ? `<button class="fab" aria-label="Event baru" onclick="location.hash='#/event/baru'">+</button>` : ''}`;
  await hydratePhotos();
}

async function viewEventForm(id) {
  setTab('saya');
  if (!isOwner()) { toast('Hanya owner yang bisa mengubah event'); location.replace('#/event'); return; }
  let e = id ? evById(id) : null;
  if (id && !e) { location.replace('#/event'); return; }
  e = e ? { ...e } : { id: 'ev_' + uid(), code: '', name: '', title: 'OPEN JASTIP', country: '', flag: '', currency: 'THB', lockedRate: '', feeType: 'percent', feeValue: 10,
    shipPerKg: 0, rounding: 1000, poStart: '', poEnd: '', eta: '', note: '', tagline: 'Produk original langsung dari tokonya', color: '#ef3b2d', banner: '', status: 'draft', sort: EVENTS.length + 1, createdAt: Date.now() };
  // draf: isian & banner tetap aman walau Android menutup aplikasi saat membuka galeri/kamera
  const dKey = 'event:' + (id || 'new');
  const draft = Draft.get(dKey);
  if (draft) { if (!id && draft.id) e.id = draft.id; Object.assign(e, draft.e || {}); }
  if (e.banner && !photoCache.get(e.banner)) { const ph = await DB.get('photos', e.banner); if (ph && ph.data) photoCache.set(e.banner, ph.data); }
  const COLORS = ['#ef3b2d', '#1d3a8a', '#c8102e', '#0f766e', '#7c3aed', '#d97706', '#be185d', '#111827'];
  const FLAGS = ['🇹🇭', '🇯🇵', '🇰🇷', '🇦🇺', '🇸🇬', '🇲🇾', '🇨🇳', '🇭🇰', '🇹🇼', '🇻🇳', '🇺🇸', '🇬🇧', '🇫🇷', '🇹🇷', '🇸🇦', '🇮🇩'];
  view.innerHTML = `
    <button class="back" onclick="location.hash='#/event'">‹ Event</button>
    <p class="eyebrow">${id ? 'Ubah event' : 'Event baru'}</p>
    <h1 class="page-title">${esc(e.name || 'Event jastip baru')}</h1>
    ${draft ? `<div class="alert warn" id="draftBar" style="display:flex;align-items:center;gap:10px;justify-content:space-between;margin-bottom:12px"><span>📝 Isian yang belum disimpan dipulihkan.</span><button class="btn sm" type="button" id="draftDrop">Buang</button></div>` : ''}
    <div id="evPreview"></div>
    <section class="card">
      <h2>Identitas event</h2>
      <div class="two">
        <div class="field"><label class="req">Nama kota</label><input class="input" id="eName" value="${esc(e.name)}" placeholder="mis. Bangkok"></div>
        <div class="field"><label class="req">Kode singkat</label><input class="input" id="eCode" value="${esc(e.code)}" maxlength="5" placeholder="mis. BKK" style="text-transform:uppercase"></div>
      </div>
      <div class="two">
        <div class="field"><label>Label</label><select class="input" id="eTitle">${['OPEN JASTIP', 'OPEN PO', 'JASTIP', 'PRE-ORDER'].map((t) => `<option ${t === e.title ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label>Negara</label><input class="input" id="eCountry" value="${esc(e.country)}" placeholder="mis. Thailand"></div>
      </div>
      <div class="field"><label>Bendera</label><div class="chips" style="flex-wrap:wrap">${FLAGS.map((f) => `<button type="button" class="chip ${f === e.flag ? 'on' : ''}" data-flag="${f}" style="font-size:1.2rem;padding:6px 10px">${f}</button>`).join('')}</div></div>
      <div class="field"><label>Warna tema</label><div class="row" style="flex-wrap:wrap">${COLORS.map((col) => `<button type="button" class="swatch ${col === e.color ? 'on' : ''}" data-color="${col}" style="background:${col}" aria-label="${col}"></button>`).join('')}</div></div>
      <div class="field"><label>Tagline (tampil di web)</label><input class="input" id="eTag" value="${esc(e.tagline)}"></div>
      <div class="field"><label>Foto banner kota (opsional)</label>
        <div class="photos" id="eBanner"></div>
        <div class="help">Pakai foto kota milik sendiri atau yang boleh dipakai. Tanpa foto, web memakai warna tema + bendera.</div></div>
    </section>
    <section class="card">
      <h2>Periode & status PO</h2>
      <div class="two">
        <div class="field"><label>Mulai PO</label><input class="input" type="date" id="eStart" value="${esc(e.poStart)}"></div>
        <div class="field"><label>Tutup PO</label><input class="input" type="date" id="eEnd" value="${esc(e.poEnd)}"></div>
      </div>
      <div class="field"><label>Status</label><select class="input" id="eStatus">${EV_STATUS.map(([k, l]) => `<option value="${k}" ${k === e.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>Estimasi tiba</label><input class="input" id="eEta" value="${esc(e.eta)}" placeholder="mis. akhir November 2026"></div>
      <div class="field"><label>Info PO (tampil di web)</label><textarea class="input" id="eNote" placeholder="mis. DP 50%, pelunasan saat barang tiba.">${esc(e.note)}</textarea></div>
    </section>
    <section class="card">
      <h2>Harga & markup</h2>
      <div class="two">
        <div class="field"><label>Mata uang belanja</label><select class="input" id="eCur">${curOptions(e.currency)}</select></div>
        <div class="field"><label>Kurs dikunci (opsional)</label><input class="input" id="eRate" data-money data-dec="4" inputmode="decimal" value="${esc(e.lockedRate)}" placeholder="kosong = kurs live"></div>
      </div>
      <div class="two">
        <div class="field"><label>Jenis fee</label><select class="input" id="eFeeType"><option value="percent" ${e.feeType === 'percent' ? 'selected' : ''}>Persen (%)</option><option value="flat" ${e.feeType === 'flat' ? 'selected' : ''}>Flat (Rp)</option></select></div>
        <div class="field"><label>Nilai fee</label><input class="input" id="eFee" data-money data-dec="2" inputmode="decimal" value="${esc(e.feeValue)}"></div>
      </div>
      <div class="two">
        <div class="field"><label>Ongkir per kg (Rp)</label><input class="input" id="eShip" data-money inputmode="decimal" value="${esc(e.shipPerKg)}"></div>
        <div class="field"><label>Pembulatan</label><select class="input" id="eRound">${[0, 500, 1000, 5000, 10000].map((v) => `<option value="${v}" ${v === num(e.rounding) ? 'selected' : ''}>${v ? fmtIDR(v) : 'Tanpa'}</option>`).join('')}</select></div>
      </div>
    </section>
    <div class="btn-col">
      <button class="btn primary" id="eSave">Simpan event</button>
      ${id ? `<button class="btn" id="eActive">Jadikan event aktif di HP ini</button>${webBase() ? '<button class="btn" id="eShare">Bagikan link katalog event</button>' : ''}<button class="btn danger" id="eDel">Hapus event</button>` : ''}
    </div>`;
  const preview = () => { $('#evPreview').innerHTML = eventHero({ ...e, name: $('#eName').value || 'Nama event', title: $('#eTitle').value, poStart: $('#eStart').value, poEnd: $('#eEnd').value, status: $('#eStatus').value, currency: $('#eCur').value, feeType: $('#eFeeType').value, feeValue: num($('#eFee').value) }); };
  const drawBanner = async () => { $('#eBanner').innerHTML = e.banner ? photoTiles([e.banner], true) : photoAdd('banner', 'Galeri'); await hydratePhotos($('#eBanner')); preview(); };
  await drawBanner();
  ['eName', 'eTitle', 'eStart', 'eEnd', 'eStatus', 'eCur', 'eFeeType', 'eFee'].forEach((k) => { $('#' + k).addEventListener('input', preview); $('#' + k).addEventListener('change', preview); });
  $$('[data-flag]').forEach((b) => b.onclick = () => { e.flag = b.dataset.flag; $$('[data-flag]').forEach((x) => x.classList.toggle('on', x === b)); preview(); });
  $$('[data-color]').forEach((b) => b.onclick = () => { e.color = b.dataset.color; $$('[data-color]').forEach((x) => x.classList.toggle('on', x === b)); preview(); });
  const readEv = () => ({ name: $('#eName').value, code: $('#eCode').value, title: $('#eTitle').value, country: $('#eCountry').value, tagline: $('#eTag').value, poStart: $('#eStart').value, poEnd: $('#eEnd').value,
    status: $('#eStatus').value, eta: $('#eEta').value, note: $('#eNote').value, currency: $('#eCur').value, lockedRate: $('#eRate').value, feeType: $('#eFeeType').value, feeValue: $('#eFee').value,
    shipPerKg: $('#eShip').value, rounding: $('#eRound').value, flag: e.flag, color: e.color, banner: e.banner });
  const saveDraft = () => { clearTimeout(saveDraft._t); saveDraft._t = setTimeout(() => { if ($('#eName')) Draft.set(dKey, { id: e.id, e: readEv() }); }, 250); };
  view.querySelectorAll('section.card').forEach((sec) => { sec.addEventListener('input', saveDraft); sec.addEventListener('change', saveDraft); });
  $$('[data-flag], [data-color]').forEach((b) => b.addEventListener('click', () => { FORM_DIRTY = true; saveDraft(); }));
  if (draft) FORM_DIRTY = true;
  const dd = $('#draftDrop'); if (dd) dd.onclick = () => { Draft.del(dKey); FORM_DIRTY = false; route(); };
  $('#eBanner').onchange = async (ev2) => {
    if (!ev2.target.dataset.addPhoto || !ev2.target.files || !ev2.target.files[0]) return;
    FORM_DIRTY = true;
    try { const ids = await savePhotos([ev2.target.files[0]]); e.banner = ids[0]; await drawBanner(); saveDraft(); toast('Banner ditambahkan — tekan Simpan event'); }
    catch (er) { toast('Foto gagal dibaca: ' + (er.message || er), 4000); }
  };
  $('#eBanner').addEventListener('click', (ev2) => { const rm = ev2.target.closest('[data-rm-photo]'); if (rm) { ev2.preventDefault(); e.banner = ''; drawBanner(); saveDraft(); } });
  $('#eSave').onclick = async () => {
    const name = $('#eName').value.trim(); const code = $('#eCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!name || !code) return toast('Nama & kode event wajib diisi');
    if (EVENTS.some((x) => x.id !== e.id && (x.code || '').toUpperCase() === code)) return toast('Kode ' + code + ' sudah dipakai event lain');
    Object.assign(e, { name, code, title: $('#eTitle').value, country: $('#eCountry').value.trim(), tagline: $('#eTag').value.trim(), poStart: $('#eStart').value, poEnd: $('#eEnd').value,
      status: $('#eStatus').value, eta: $('#eEta').value.trim(), note: $('#eNote').value.trim(), currency: $('#eCur').value, lockedRate: num($('#eRate').value) || '',
      feeType: $('#eFeeType').value, feeValue: num($('#eFee').value), shipPerKg: num($('#eShip').value), rounding: num($('#eRound').value) });
    await saveRow('events', e); await loadEvents(); Draft.del(dKey); FORM_DIRTY = false;
    if (!CUR_EV) await setCurEv(e.id);
    renderChrome(); toast('Event disimpan ✓'); location.hash = '#/event';
  };
  const on = (sel, fn) => { const x = $(sel); if (x) x.onclick = fn; };
  on('#eActive', async () => { await setCurEv(e.id); toast('Event aktif: ' + evLabel(e)); });
  on('#eShare', () => shareText(`${e.title} ${e.name}`, `${e.title} ${e.name}${e.poStart || e.poEnd ? ' (' + fmtRangeD(e.poStart, e.poEnd) + ')' : ''} — ${S.business}\n${webBase()}?e=${encodeURIComponent((e.code || '').toLowerCase())}`));
  on('#eDel', async () => {
    const n = (await DB.all('orders')).filter((o) => o.eventId === e.id).length;
    if (n) return toast(`Event masih punya ${n} pesanan — ubah status ke "Selesai (arsip)" saja`);
    if (!(await confirmSheet(`Hapus event ${e.name}?`, 'Hapus'))) return;
    await removeRow('events', e); await loadEvents(); renderChrome(); location.hash = '#/event';
  });
}

/* ================= Views: Pesanan ================= */
async function viewOrders(params) {
  setTab('pesanan');
  if (params && params.get('f')) viewOrders.filter = params.get('f');
  const [orders, customers, pm] = await Promise.all([DB.all('orders'), DB.all('customers'), paidMap()]);
  const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const waiting = orders.filter((o) => o.status === 'menunggu').length;
  const f = viewOrders.filter || (waiting && !isShopper() ? 'masuk' : 'aktif');
  const q = (viewOrders.q || '').toLowerCase();
  const match = (o) => {
    const t = orderTotals(o, pm[o.id]);
    switch (f) {
      case 'masuk': return o.status === 'menunggu';
      case 'saya': return o.pic === ME.id && !['selesai', 'batal'].includes(o.status);
      case 'aktif': return !['selesai', 'batal', 'menunggu'].includes(o.status);
      case 'belum': return t.due > 0 && !['batal', 'menunggu'].includes(o.status);
      case 'semua': return true;
      default: return o.status === f;
    }
  };
  const evf = viewOrders.ev ?? '';
  const list = orders.filter(match).filter((o) => !evf || o.eventId === evf)
    .filter((o) => !q || [o.code, o.trip, cmap[o.customerId]?.name, cmap[o.customerId]?.phone, ...(o.items || []).map((i) => i.name)].join(' ').toLowerCase().includes(q))
    .sort((a, b) => b.createdAt - a.createdAt);
  const filters = [['masuk', `Masuk${waiting ? ` (${waiting})` : ''}`], ['saya', 'Pesanan saya'], ['aktif', 'Aktif'], ...(isShopper() ? [] : [['belum', 'Belum lunas']]),
    ...STATUSES.filter(([k]) => k !== 'menunggu'), ['semua', 'Semua']];

  view.innerHTML = `
    <p class="eyebrow">Pesanan</p>
    <h1 class="page-title">Daftar titipan</h1>
    <div class="row" style="margin-bottom:12px"><a class="btn sm" href="#/belanja">🛒 Daftar belanja</a></div>
    ${EVENTS.length > 1 ? evChips(evf, 'data-evo') : ''}
    <div class="search"><input class="input" id="oq" placeholder="Cari kode, customer, nomor, barang…" value="${esc(viewOrders.q || '')}"></div>
    <div class="chips">${filters.map(([k, l]) => `<button class="chip ${k === f ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    <div id="olist">${list.length ? list.map((o) => {
      const t = orderTotals(o, pm[o.id]); const cu = cmap[o.customerId];
      return `<a class="list-item" href="#/pesanan/${o.id}">
        <div class="avatar">${esc(evById(o.eventId)?.flag || (cu?.name || '?').slice(0, 1).toUpperCase())}</div>
        <div style="flex:1;min-width:0">
          <div class="title">${esc(cu?.name || 'Tanpa customer')}</div>
          <div class="sub">#${esc(o.code)} · ${t.qty} barang${o.trip ? ' · ' + esc(o.trip) : ''}${o.picName ? ' · 👤 ' + esc(o.picName) : ''}</div>
          <div style="margin-top:6px"><span class="badge st-${o.status}">${statusLabel(o.status)}</span>
          <span class="badge src-${o.source || 'admin'}">${SOURCES[o.source] || 'Admin'}</span>
          ${o.status === 'menunggu' || isShopper() ? '' : `<span class="badge ${t.due > 0 ? 'pay-belum' : 'pay-lunas'}">${t.due > 0 ? 'Belum lunas' : 'Lunas'}</span>`}</div>
        </div>
        ${isShopper() ? '' : `<div class="amount">${fmtIDR(t.total)}</div>`}</a>`;
    }).join('') : `<div class="empty"><div class="big">🛍️</div>Belum ada pesanan di sini.${canSell() ? '<br>Tekan <b>+</b> untuk mencatat titipan baru.' : ''}</div>`}</div>
    ${canSell() ? `<button class="fab" aria-label="Pesanan baru" onclick="location.hash='#/pesanan/baru'">+</button>` : ''}`;
  $$('[data-evo]').forEach((b) => b.onclick = () => { viewOrders.ev = b.dataset.evo; viewOrders(); });
  $$('[data-f]').forEach((b) => b.onclick = () => { viewOrders.filter = b.dataset.f; if (location.hash.includes('?')) location.replace('#/pesanan'); else viewOrders(); });
  const qi = $('#oq');
  qi.oninput = () => { viewOrders.q = qi.value; clearTimeout(viewOrders._t); viewOrders._t = setTimeout(async () => { await viewOrders(); const n = $('#oq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
}

function blankItem(ev) {
  const cur = evCfg(ev).currency || 'THB';
  return { id: uid(), name: '', qty: 1, weight: '', buyPrice: '', buyCur: cur, sellPrice: '', sellCur: 'IDR', rate: rateOf(cur) || '', photos: [], note: '' };
}

async function viewOrderForm(id) {
  setTab('pesanan');
  if (!canSell()) { toast('Peran Anda tidak bisa mengubah pesanan'); location.replace(id ? '#/pesanan/' + id : '#/pesanan'); return; }
  const customers = await DB.all('customers');
  let o; const isNew = !id;
  if (id) {
    o = await DB.get('orders', id);
    if (!o) { location.hash = '#/pesanan'; return; }
    o = JSON.parse(JSON.stringify(o));
  } else {
    const ev0 = curEv();
    o = { id: 'o_' + uid(), code: eventCode(ev0), eventId: ev0?.id || '', customerId: viewOrderForm.presetCustomer || '', trip: ev0?.name || '', status: 'baru', source: 'wa', items: [], receipts: [], shipping: '', discount: '', note: '', pic: ME.id, picName: ME.name, createdAt: Date.now() };
    viewOrderForm.presetCustomer = '';
  }
  o.items.forEach((it) => { it.photos = it.photos || []; if (!num(it.rate)) it.rate = rateOf(it.buyCur) || ''; });
  o.receipts = o.receipts || [];
  const baseUpdatedAt = o.updatedAt || 0;
  const oEv = () => evById(o.eventId) || null;
  const oCfg = () => evCfg(oEv());
  const paidSoFar = isNew ? 0 : await paidOf(o.id);
  const custName = () => customers.find((c) => c.id === o.customerId)?.name;

  const itemHTML = (it, i) => `
    <div class="item-card" data-i="${i}">
      <div class="item-head"><b>Barang ${i + 1}</b>
        <div class="row"><button type="button" class="icon-btn" data-act="rm-item" aria-label="Hapus barang">🗑️</button></div></div>
      ${it.productId ? `<div class="field"><label>Nama barang</label><div class="linked-name"><b>${esc(it.name)}</b><span class="tag ok">✓ dari menu Produk</span></div></div>`
        : `<div class="alert warn unlinked"><b>⚠ Belum terdaftar di menu Produk.</b> Barang ini tidak akan muncul saat dicari di Produk. Simpan ke Produk dulu sebelum pesanan disimpan.
            <button type="button" class="btn sm primary" data-act="to-product" style="margin-top:8px">Simpan ke menu Produk</button></div>
          <div class="field"><label class="req">Nama barang</label><input class="input" data-k="name" value="${esc(it.name)}" placeholder="mis. Tofu Precious Moisturizing"></div>`}
      <div class="two">
        <div class="field"><label class="req">Qty</label><input class="input" data-k="qty" inputmode="numeric" value="${esc(it.qty)}"></div>
        <div class="field"><label>Berat satuan (gram)</label><input class="input" data-k="weight" data-money inputmode="decimal" value="${esc(it.weight)}"></div>
      </div>
      <div class="field">
        <div class="money-row"><label class="req label-row">Harga beli satuan</label><label class="label-row">Mata uang</label></div>
        <div class="money-row"><input class="input" data-k="buyPrice" data-money data-dec="2" inputmode="decimal" value="${esc(it.buyPrice)}" placeholder="0">
          <select class="input" data-k="buyCur">${curOptions(it.buyCur)}</select></div>
        <div class="help" data-help="buy"></div>
      </div>
      <div class="field">
        <div class="money-row"><label class="req label-row">Harga jual satuan</label><label class="label-row">Mata uang</label></div>
        <div class="money-row"><input class="input" data-k="sellPrice" data-money data-dec="2" inputmode="decimal" value="${esc(it.sellPrice)}" placeholder="0">
          <select class="input" data-k="sellCur">${curOptions(it.sellCur || 'IDR')}</select></div>
        <div class="help" data-help="sell">Isi dalam ${esc(it.sellCur || 'IDR')} (harga ke customer)</div>
      </div>
      <div class="field"><label>Potongan diskon item ini (Rp)</label><input class="input" data-k="disc" data-money inputmode="decimal" value="${esc(it.disc || '')}" placeholder="0">
        <div class="help">Total potongan untuk baris ini (bukan per pcs). Kosongkan bila tidak ada.</div></div>
      <div class="field"><label>Catatan barang</label><input class="input" data-k="note" value="${esc(it.note || '')}" placeholder="Varian, warna, ukuran…"></div>
      <button type="button" class="btn" data-act="quick">Hitung harga jual (cepat)</button>
      <details class="calc"><summary>Hitung harga jual</summary><div class="calc-body">
        <div class="two">
          <div class="field"><label data-rate-lbl>Kurs ${esc(it.buyCur)} → IDR</label><input class="input" data-c="rate" data-money data-dec="4" inputmode="decimal" value="${esc(it.rate)}"></div>
          <div class="field"><label>Ongkir/kg (Rp)</label><input class="input" data-c="ship" data-money inputmode="decimal" value="${esc(oCfg().shipPerKg || '')}"></div>
        </div>
        <div class="two">
          <div class="field"><label>Jenis fee</label><select class="input" data-c="feeType"><option value="percent" ${oCfg().fee.type === 'percent' ? 'selected' : ''}>Persen</option><option value="flat" ${oCfg().fee.type === 'flat' ? 'selected' : ''}>Flat (Rp)</option></select></div>
          <div class="field"><label>Nilai fee</label><input class="input" data-c="fee" data-money data-dec="2" inputmode="decimal" value="${esc(oCfg().fee.value)}"></div>
        </div>
        <div class="result" data-calc-result></div>
        <button type="button" class="btn primary" data-act="apply" style="margin-top:12px">Pakai harga ini</button>
      </div></details>
      <div class="field" style="margin-top:14px;margin-bottom:0"><label>Foto barang</label>
        <div class="photos">${it.productPhoto && !it.photos.length ? `<div class="photo"><img data-pid="${esc(it.productPhoto)}" data-zoom alt=""></div>` : ''}${photoTiles(it.photos, true)}${photoAdd('item:' + i)}</div></div>
    </div>`;

  view.innerHTML = `
    <button class="back" onclick="history.back()">‹ Kembali</button>
    <p class="eyebrow">${isNew ? 'Pesanan baru' : 'Ubah pesanan'}${oEv() ? ' · ' + esc(evLabel(oEv())) : ''}</p>
    <h1 class="page-title">#${esc(o.code)}</h1>
    <section class="card">
      <div class="field"><label class="req">Customer</label>
        <button type="button" class="btn" id="pickCust" style="justify-content:space-between"><span id="custLbl">${esc(custName() || 'Pilih customer…')}</span><span>›</span></button></div>
      <div class="two">
        <div class="field"><label>Event</label><select class="input" id="oEvent">${EVENTS.filter((x) => x.status !== 'done' || x.id === o.eventId).map((x) => `<option value="${x.id}" ${x.id === o.eventId ? 'selected' : ''}>${esc(evLabel(x))}</option>`).join('')}${!o.eventId ? `<option value="" selected>${esc(o.trip || 'Tanpa event')}</option>` : ''}</select></div>
        <div class="field"><label>Status</label><select class="input" id="oStatus">${STATUSES.filter(([k]) => k !== 'menunggu' || o.status === 'menunggu').map(([k, l]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      ${o.source === 'web' ? '<p class="help">Sumber: pesanan dari web katalog</p>' : `<div class="field" style="margin-bottom:0"><label>Sumber pesanan</label>
        <div class="seg" id="oSrc"><button type="button" data-v="wa">WhatsApp</button><button type="button" data-v="admin">Langsung / lainnya</button></div></div>`}
    </section>

    <div id="items"></div>
    <div class="btn-col" style="margin-bottom:16px">
      <button type="button" class="btn primary" id="addFromProduct">＋ Tambah barang dari menu Produk</button>
      <p class="help" style="text-align:center;margin:0">Barang belum ada? Buat produknya dulu dari daftar pilihan — langsung tersimpan di menu Produk.</p>
    </div>

    <section class="card">
      <h2>Pembayaran</h2>
      <div class="two">
        <div class="field"><label>Ongkir ke customer (Rp)</label><input class="input" id="oShip" data-money inputmode="decimal" value="${esc(o.shipping)}" placeholder="0"></div>
        <div class="field"><label>Diskon pesanan (Rp)</label><input class="input" id="oDisc" data-money inputmode="decimal" value="${esc(o.discount)}" placeholder="0"></div>
      </div>
      ${isNew ? `<div class="field"><label>DP / pembayaran awal (Rp)</label>
        <div class="row"><input class="input grow" id="oPaid" data-money inputmode="decimal" placeholder="0"><button type="button" class="btn sm" id="payFull">Lunas</button></div></div>
        <div class="field"><label>Metode</label><select class="input" id="oPayMethod">${PAY_METHODS.map((m) => `<option>${m}</option>`).join('')}</select></div>`
      : `<p class="help" style="margin-top:-4px">Sudah dibayar ${fmtIDR(paidSoFar)}. Tambah pembayaran dari halaman detail pesanan.</p>`}
      <div class="result" id="oSum"></div>
    </section>

    <section class="card">
      <h2>Foto struk</h2>
      <p class="hint">Simpan bukti belanja untuk rekap modal.</p>
      <div class="photos" id="receipts">${photoTiles(o.receipts, true)}${photoAdd('receipt', 'Struk')}</div>
      <div class="field" style="margin-top:14px;margin-bottom:0"><label>Catatan</label><textarea class="input" id="oNote" placeholder="Varian, warna, request khusus…">${esc(o.note)}</textarea></div>
    </section>

    <div class="btn-col">
      <button type="button" class="btn primary" id="saveOrder">Simpan pesanan</button>
      <button type="button" class="btn wa" id="saveSend">Simpan & kirim nota WhatsApp</button>
    </div>`;

  const itemsEl = $('#items');
  const cardOf = (i) => $(`.item-card[data-i="${i}"]`, itemsEl);
  const renderItems = async () => {
    itemsEl.innerHTML = o.items.length ? o.items.map(itemHTML).join('')
      : `<section class="card empty-items"><div class="big">🛍️</div><b>Belum ada barang</b><p class="help">Pilih barang dari menu Produk. Kalau barangnya belum ada, buat produk baru di daftar pilihan.</p></section>`;
    formatMoneyInputs(itemsEl);
    o.items.forEach((_, i) => updateItemHelp(i));
    await hydratePhotos(itemsEl);
  };
  const calcFor = (i, quick) => {
    const it = o.items[i]; const card = cardOf(i);
    const g = (k) => card && $(`[data-c="${k}"]`, card);
    const rate = quick ? itemRate(it) : num(g('rate')?.value) || itemRate(it);
    const cfg = oCfg();
    const fee = quick ? cfg.fee : { type: g('feeType')?.value || cfg.fee.type, value: num(g('fee')?.value) };
    const ship = quick ? cfg.shipPerKg : num(g('ship')?.value);
    return calcSell({ buy: it.buyPrice, rate, weightG: it.weight, fee, shipPerKg: ship, rounding: cfg.rounding });
  };
  const updateItemHelp = (i) => {
    const it = o.items[i]; const card = cardOf(i); if (!card) return;
    const r = itemRate(it);
    $('[data-help="buy"]', card).textContent = it.buyCur === 'IDR'
      ? 'Isi dalam IDR'
      : `Isi dalam ${it.buyCur}${r ? ` · ≈ ${fmtIDR(num(it.buyPrice) * r)} (kurs ${fmtRate(r)})` : ' · kurs belum ada'}`;
    const calc = calcFor(i);
    const box = $('[data-calc-result]', card);
    if (box) box.innerHTML = `
      <div class="line"><span>Modal</span><b>${fmtIDR(calc.modal)}</b></div>
      <div class="line"><span>Fee</span><b>${fmtIDR(calc.fee)}</b></div>
      <div class="line"><span>Ongkir berat</span><b>${fmtIDR(calc.ship)}</b></div>
      <div class="line total"><span>Harga jual</span><b>${fmtIDR(calc.sell)}</b></div>`;
  };
  const updateSum = () => {
    o.shipping = $('#oShip').value; o.discount = $('#oDisc').value;
    o.items.forEach((it) => { it.sellIDR = liveSellIDR(it) || num(it.sellIDR); });
    const paid = isNew ? num($('#oPaid').value) : paidSoFar;
    const t = orderTotals(o, paid);
    $('#oSum').innerHTML = `
      <div class="line"><span>Subtotal (${t.qty} barang)</span><b>${fmtIDR(t.subtotal)}</b></div>
      ${t.itemDisc ? `<div class="line"><span>Potongan diskon item</span><b>− ${fmtIDR(t.itemDisc)}</b></div>` : ''}
      ${t.discount ? `<div class="line"><span>Diskon pesanan</span><b>− ${fmtIDR(t.discount)}</b></div>` : ''}
      <div class="line"><span>Ongkir</span><b>${fmtIDR(t.shipping)}</b></div>
      <div class="line total"><span>Total tagihan</span><b>${fmtIDR(t.total)}</b></div>
      ${t.totalDisc ? `<div class="line"><span>Total potongan diskon</span><b style="color:var(--ok)">${fmtIDR(t.totalDisc)}</b></div>` : ''}
      <div class="line"><span>Sisa tagihan</span><b>${fmtIDR(t.due)}</b></div>
      <div class="line"><span>Modal · estimasi profit</span><b>${fmtIDR(t.modal)} · ${fmtIDR(t.profit)}</b></div>`;
  };
  const applySell = (i, calc, rate) => {
    const it = o.items[i];
    if (!num(it.buyPrice)) return toast('Isi harga beli dulu');
    if (!rate) return toast('Kurs belum ada — buka Beranda untuk mengambil kurs');
    it.rate = rate; it.sellCur = 'IDR'; it.sellPrice = calc.sell; it.sellIDR = calc.sell;
    const card = cardOf(i);
    $('[data-k="sellPrice"]', card).value = calc.sell;
    $('[data-k="sellCur"]', card).value = 'IDR';
    $('[data-help="sell"]', card).textContent = 'Isi dalam IDR (harga ke customer)';
    updateItemHelp(i); updateSum();
    toast(`Harga jual ${fmtIDR(calc.sell)}`);
  };

  itemsEl.addEventListener('input', (e) => {
    const card = e.target.closest('.item-card'); if (!card) return;
    const i = +card.dataset.i; const k = e.target.dataset.k;
    if (k) o.items[i][k] = e.target.value;
    if (e.target.dataset.c === 'rate') o.items[i].rate = e.target.value;
    updateItemHelp(i); updateSum();
  });
  itemsEl.addEventListener('change', async (e) => {
    const card = e.target.closest('.item-card'); if (!card) return;
    if (e.target.dataset.addPhoto) return addPhoto(e.target);
    const i = +card.dataset.i; const k = e.target.dataset.k; const it = o.items[i];
    if (k === 'buyCur') {
      it.buyCur = e.target.value;
      it.rate = await ensureRate(it.buyCur) || '';
      const ri = $('[data-c="rate"]', card); if (ri) ri.value = it.rate;
      const rl = $('[data-rate-lbl]', card); if (rl) rl.textContent = `Kurs ${it.buyCur} → IDR`;
      updateItemHelp(i); updateSum();
    } else if (k === 'sellCur') {
      it.sellCur = e.target.value; it.sellIDR = '';
      if (it.sellCur !== 'IDR') await ensureRate(it.sellCur);
      $('[data-help="sell"]', card).textContent = `Isi dalam ${it.sellCur} (harga ke customer)`;
      updateSum();
    } else if (e.target.dataset.c) updateItemHelp(i);
  });
  itemsEl.addEventListener('click', async (e) => {
    const zoom = e.target.closest('[data-zoom]'); if (zoom && zoom.src) return openLightbox(zoom.src);
    const card = e.target.closest('.item-card'); if (!card) return;
    const i = +card.dataset.i; const it = o.items[i];
    const rm = e.target.closest('[data-rm-photo]');
    if (rm) { e.preventDefault(); it.photos = it.photos.filter((p) => p !== rm.dataset.rmPhoto); return renderItems(); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'rm-item') { o.items.splice(i, 1); await renderItems(); updateSum(); }
    else if (act === 'quick') applySell(i, calcFor(i, true), itemRate(it));
    else if (act === 'apply') applySell(i, calcFor(i), num($('[data-c="rate"]', card).value) || itemRate(it));
    else if (act === 'to-product') {
      if (!it.name.trim()) { toast('Isi nama barang dulu'); return $('[data-k="name"]', card)?.focus(); }
      const same = (await DB.all('products')).find((p) => p.name.trim().toLowerCase() === it.name.trim().toLowerCase());
      if (same) {
        it.productId = same.id; it.name = same.name; it.productPhoto = it.productPhoto || same.photo || '';
        toast('Sudah ada di menu Produk — barang dihubungkan ✓');
      } else {
        const p = await quickProductSheet({ evId: o.eventId, name: it.name.trim(), buyPrice: it.buyPrice, buyCur: it.buyCur, sellPrice: liveSellIDR(it) || it.sellPrice, weight: it.weight, photo: it.photos[0] || '', note: it.note });
        if (!p) return;
        it.productId = p.id; it.name = p.name; it.productPhoto = p.photo || '';
      }
      await renderItems(); updateSum();
    }
  });

  async function addPhoto(input) {
    const files = Array.from(input.files || []); if (!files.length) return;
    toast('Memproses foto…');
    const ids = await savePhotos(files);
    const key = input.dataset.addPhoto;
    if (key === 'receipt') { o.receipts.push(...ids); renderReceipts(); }
    else { const i = +key.split(':')[1]; o.items[i].photos.push(...ids); await renderItems(); }
    toast(`${ids.length} foto ditambahkan`);
  }
  const renderReceipts = async () => {
    $('#receipts').innerHTML = photoTiles(o.receipts, true) + photoAdd('receipt', 'Struk');
    await hydratePhotos($('#receipts'));
  };
  $('#receipts').addEventListener('change', (e) => { if (e.target.dataset.addPhoto) addPhoto(e.target); });
  $('#receipts').addEventListener('click', (e) => {
    const zoom = e.target.closest('[data-zoom]'); if (zoom && zoom.src) return openLightbox(zoom.src);
    const rm = e.target.closest('[data-rm-photo]');
    if (rm) { e.preventDefault(); o.receipts = o.receipts.filter((p) => p !== rm.dataset.rmPhoto); renderReceipts(); }
  });
  const srcSeg = $('#oSrc');
  const setSrc = (v) => { o.source = v; if (srcSeg) $$('button', srcSeg).forEach((b) => b.classList.toggle('on', b.dataset.v === v)); };
  if (srcSeg) { setSrc(o.source === 'admin' ? 'admin' : 'wa'); $$('button', srcSeg).forEach((b) => b.onclick = () => setSrc(b.dataset.v)); }

  $('#oEvent').onchange = async () => {
    const ne = evById($('#oEvent').value); if (!ne) return;
    o.eventId = ne.id;
    o.items.forEach((it) => { if (!num(it.buyPrice) && !it.productId) { it.buyCur = ne.currency; it.rate = rateOf(ne.currency) || ''; } });
    await renderItems(); updateSum();
    toast('Pengaturan harga mengikuti event ' + ne.name);
  };
  $('#addFromProduct').onclick = () => pickProduct(o.eventId, async (p) => {
    const it = { ...blankItem(oEv()), name: p.name, productId: p.id, productPhoto: p.photo || '', buyPrice: p.buyPrice || '', buyCur: p.buyCur || oCfg().currency, weight: p.weight || '', sellPrice: p.sellPrice || '', sellCur: 'IDR' };
    it.rate = await ensureRate(it.buyCur) || '';
    o.items.push(it);
    await renderItems(); updateSum(); toast('Barang ditambahkan');
    cardOf(o.items.length - 1)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, { allowCreate: true });

  $('#pickCust').onclick = () => pickCustomer(customers, (c) => { o.customerId = c.id; $('#custLbl').textContent = c.name; });
  ['oShip', 'oDisc', 'oPaid'].forEach((k) => { const el = $('#' + k); if (el) el.oninput = updateSum; });
  const pf = $('#payFull'); if (pf) pf.onclick = () => { $('#oPaid').value = orderTotals(o).total; updateSum(); };

  const save = async () => {
    const evSel = evById($('#oEvent').value);
    if (evSel) { o.eventId = evSel.id; o.trip = evSel.name; if (isNew && !o.code.startsWith(evSel.code.toUpperCase() + '-')) o.code = eventCode(evSel); }
    o.status = $('#oStatus').value; o.note = $('#oNote').value;
    o.items = o.items.filter((it) => it.name.trim() || num(it.buyPrice) || num(it.sellPrice));
    if (!o.customerId) { toast('Pilih customer dulu'); return null; }
    if (!o.items.length) { await renderItems(); toast('Tambahkan minimal 1 barang dari menu Produk'); return null; }
    const unl = o.items.findIndex((it) => !it.productId);
    if (unl >= 0) { await renderItems(); toast(`Barang ${unl + 1} belum terdaftar di menu Produk — tekan "Simpan ke menu Produk" dulu`, 4500); cardOf(unl)?.scrollIntoView({ block: 'center' }); return null; }
    const bad = o.items.findIndex((it) => !it.name.trim() || !(num(it.qty) > 0));
    if (bad >= 0) { await renderItems(); toast(`Lengkapi nama & qty barang ${bad + 1}`); cardOf(bad)?.scrollIntoView({ block: 'center' }); return null; }
    if (['dibeli', 'dikirim', 'selesai'].includes(o.status) && pendingItems(o).length) { toast(`Status "${statusLabel(o.status)}" belum bisa: ${pendingItems(o).length} barang belum dibeli. Centang ✓ / tandai Habis di detail pesanan.`, 4500); return null; }
    // Cek apakah admin lain baru saja mengubah pesanan ini
    if (!isNew && navigator.onLine) {
      try {
        const { data } = await supa.from('orders').select('updated_at,updated_by,updated_by_name').eq('id', o.id).maybeSingle();
        if (data && Date.parse(data.updated_at) > baseUpdatedAt + 1000 && data.updated_by !== ME.id) {
          const ok = await confirmSheet(`Pesanan ini baru diubah oleh ${data.updated_by_name || 'admin lain'} (${fmtDateTime(Date.parse(data.updated_at))})`,
            'Tetap simpan (timpa)', true, 'Pilih Batal untuk membuka versi terbaru tanpa menyimpan perubahan Anda.');
          if (!ok) { FORM_OPEN = false; await Sync.pull().catch(() => {}); location.replace('#/pesanan/' + o.id); return null; }
        }
      } catch (e) { /* offline: lanjut simpan */ }
    }
    if (o.status !== 'menunggu' && !o.pic) { o.pic = ME.id; o.picName = ME.name; }
    finalizeOrder(o);
    await saveRow('orders', o);
    if (isNew && num($('#oPaid').value) > 0) {
      await addPayment({ id: 'pay_' + uid(), orderId: o.id, amount: num($('#oPaid').value), method: $('#oPayMethod').value, note: 'DP awal', createdAt: Date.now(), updatedByName: ME.name });
    }
    FORM_OPEN = false;
    return o;
  };
  $('#saveOrder').onclick = async () => { if (await save()) { toast('Pesanan disimpan ✓'); location.replace('#/pesanan/' + o.id); } };
  $('#saveSend').onclick = async () => {
    if (!(await save())) return;
    const cu = await DB.get('customers', o.customerId);
    location.replace('#/pesanan/' + o.id);
    if (cu?.phone) openWA(cu.phone, buildNota(o, cu, await paidOf(o.id))); else toast('Nomor WA customer belum diisi');
  };

  await renderItems(); updateSum(); await hydratePhotos($('#receipts'));
  FORM_OPEN = true;
  if (viewOrderForm.openPicker) { viewOrderForm.openPicker = false; $('#addFromProduct').click(); }
  [...new Set(o.items.map((it) => it.buyCur))].forEach((cur) => ensureRate(cur).then(() => {
    if (!$('#items')) return;
    o.items.forEach((it, i) => {
      if (it.buyCur !== cur || num(it.rate)) return;
      it.rate = rateOf(cur) || '';
      const ri = cardOf(i) && $('[data-c="rate"]', cardOf(i)); if (ri) ri.value = it.rate;
      updateItemHelp(i);
    });
    updateSum(); renderChrome();
  }));
}

async function pickProduct(evId, onPick, opt = {}) {
  const inEv = (p) => !evId || !(p.events || []).length || p.events.includes(evId);
  // produk event ini di atas, produk event lain tetap bisa dipilih (ditandai)
  const products = (await DB.all('products')).sort((a, b) => (inEv(b) - inEv(a)) || (a.brand || '').localeCompare(b.brand || '') || a.name.localeCompare(b.name));
  if (!products.length && !opt.allowCreate) return toast('Katalog produk masih kosong');
  const create = async (name) => { closeSheet(); const p = await quickProductSheet({ evId, name }); if (p) await onPick(p); };
  openSheet(`<h3>Pilih produk</h3><input class="input" id="pq" placeholder="Cari produk / brand…">
    ${opt.allowCreate ? '<button type="button" class="btn" id="pNew" style="margin:10px 0">＋ Produk baru (simpan ke menu Produk)</button>' : ''}
    <div class="pick" id="plist"></div>
    <button class="btn ghost" data-close>Tutup</button>`, (s) => {
    const draw = () => {
      const q = $('#pq', s).value.toLowerCase();
      const hit = products.filter((p) => !q || (p.name + ' ' + (p.brand || '')).toLowerCase().includes(q));
      if (!hit.length && opt.allowCreate) {
        $('#plist', s).innerHTML = `<div class="empty">${q ? `“${esc($('#pq', s).value.trim())}” belum ada di menu Produk.` : 'Menu Produk masih kosong.'}
          <button type="button" class="btn primary" data-new-from-q style="margin-top:12px">＋ Buat produk ${q ? `“${esc($('#pq', s).value.trim())}”` : 'baru'}</button></div>`;
        return;
      }
      $('#plist', s).innerHTML = hit.slice(0, 80).map((p) => `
        <button class="list-item" data-pid-pick="${p.id}">${thumbHTML(p.photo)}
        <div style="flex:1;min-width:0"><div class="title">${esc(p.name)}</div><div class="sub">${p.brand ? esc(p.brand) : ''}${p.buyPrice ? ' · beli ' + fmtCur(p.buyPrice, p.buyCur) : ''}${inEv(p) ? '' : ` · <span style="color:var(--warn)">${esc((p.events || []).map((id) => evById(id)?.name).filter(Boolean).join(', ') || 'event lain')}</span>`}</div></div>
        <div class="amount">${p.sellPrice ? fmtIDR(p.sellPrice) : ''}</div></button>`).join('') || '<div class="empty">Tidak ditemukan</div>';
      hydratePhotos(s);
    };
    draw();
    $('#pq', s).oninput = draw;
    $('[data-close]', s).onclick = closeSheet;
    const pn = $('#pNew', s); if (pn) pn.onclick = () => create($('#pq', s).value.trim());
    $('#plist', s).onclick = async (e) => {
      if (e.target.closest('[data-new-from-q]')) return create($('#pq', s).value.trim());
      const b = e.target.closest('[data-pid-pick]'); if (!b) return;
      closeSheet();
      await onPick(products.find((x) => x.id === b.dataset.pidPick));
    };
  });
}

/* Buat produk cepat dari form pesanan — langsung tersimpan di menu Produk.
   Resolve: produk tersimpan (atau produk lama bernama sama), atau null bila batal. */
function quickProductSheet(pre = {}) {
  return new Promise(async (resolve) => {
    let done = false; const finish = (v) => { if (done) return; done = true; resolve(v); };
    const ev = evById(pre.evId) || null; const cfg = evCfg(ev);
    const all = await DB.all('products');
    const brands = [...new Set(all.filter((p) => !pre.evId || (p.events || []).includes(pre.evId)).map((p) => (p.brand || '').trim()).filter(Boolean))].sort().slice(0, 12);
    const cur0 = pre.buyCur || cfg.currency || 'IDR';
    let photo = pre.photo || '';
    openSheet(`<h3>Produk baru</h3>
      <p class="help" style="margin-top:-6px">Tersimpan di menu Produk${ev ? ' · event ' + esc(evLabel(ev)) : ''}, lalu langsung masuk ke pesanan.</p>
      <div class="field"><label class="req">Nama produk</label><input class="input" id="qpName" value="${esc(pre.name || '')}" placeholder="mis. Tofu Precious Moisturizing"></div>
      <div class="two">
        <div class="field"><label>Brand</label><input class="input" id="qpBrand" autocapitalize="characters" value="${esc(pre.brand || '')}"></div>
        <div class="field"><label>Kategori</label><select class="input" id="qpCat"><option value="">—</option>${categories().map((c) => `<option>${esc(c.name)}</option>`).join('')}</select></div>
      </div>
      ${brands.length ? `<div class="chips" style="flex-wrap:wrap;margin:-6px 0 12px">${brands.map((b) => `<button type="button" class="chip" data-qb="${esc(b)}">${esc(b)}</button>`).join('')}</div>` : ''}
      <div class="field">
        <div class="money-row"><label class="label-row">Harga beli satuan</label><label class="label-row">Mata uang</label></div>
        <div class="money-row"><input class="input" id="qpBuy" data-money data-dec="2" inputmode="decimal" value="${esc(pre.buyPrice || '')}" placeholder="0"><select class="input" id="qpCur">${curOptions(cur0)}</select></div>
      </div>
      <div class="field"><label class="req">Harga jual (Rp)</label>
        <div class="row"><input class="input grow" id="qpSell" data-money inputmode="decimal" value="${esc(pre.sellPrice || '')}" placeholder="0"><button type="button" class="btn sm" id="qpCalc">Hitung</button></div>
        <div class="help" id="qpHelp">Hitung memakai kurs & fee event.</div></div>
      <div class="field"><label>Foto (opsional)</label><div class="photos" id="qpPh"></div></div>
      <div class="field"><label>Deskripsi singkat</label><input class="input" id="qpDesc" value="${esc(pre.note || '')}" placeholder="Varian, ukuran, isi…"></div>
      <div class="alert warn" id="qpDup" hidden></div>
      <div class="btn-col"><button class="btn primary" id="qpSave">Simpan ke Produk & tambahkan</button><button class="btn ghost" id="qpCancel">Batal</button></div>`, async (s) => {
      formatMoneyInputs(s);
      const drawPh = async () => { $('#qpPh', s).innerHTML = photo ? photoTiles([photo], true) : photoAdd('qp', 'Galeri'); await hydratePhotos($('#qpPh', s)); };
      await drawPh();
      $('#qpPh', s).onchange = async (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; photo = (await savePhotos([f]))[0]; drawPh(); };
      $('#qpPh', s).onclick = (e) => { if (e.target.closest('[data-rm-photo]')) { e.preventDefault(); photo = ''; drawPh(); } };
      $$('[data-qb]', s).forEach((b) => b.onclick = () => { $('#qpBrand', s).value = b.dataset.qb; });
      $('#qpCalc', s).onclick = async () => {
        const cur = $('#qpCur', s).value; const buy = num($('#qpBuy', s).value);
        if (!buy) return toast('Isi harga beli dulu');
        const rate = cur === 'IDR' ? 1 : (lockedRate(cur, ev) || await ensureRate(cur));
        if (!rate) return toast('Kurs belum ada — cek koneksi');
        const c = calcSell({ buy, rate, weightG: 0, fee: cfg.fee, shipPerKg: 0, rounding: cfg.rounding });
        $('#qpSell', s).value = c.sell; formatMoneyInputs(s);
        $('#qpHelp', s).textContent = `Modal ${fmtIDR(c.modal)} + fee ${fmtIDR(c.fee)} = ${fmtIDR(c.sell)}`;
      };
      $('#qpCancel', s).onclick = () => { finish(null); closeSheet(); };
      $('#qpSave', s).onclick = async () => {
        const name = $('#qpName', s).value.trim();
        if (!name) { toast('Isi nama produk'); return $('#qpName', s).focus(); }
        if (!num($('#qpSell', s).value)) { toast('Isi harga jual'); return $('#qpSell', s).focus(); }
        const same = all.find((p) => p.name.trim().toLowerCase() === name.toLowerCase());
        if (same) {
          const box = $('#qpDup', s);
          box.hidden = false;
          box.innerHTML = `<b>"${esc(same.name)}" sudah ada di menu Produk.</b> Pakai produk itu supaya tidak dobel, atau ubah nama produk baru.
            <button type="button" class="btn sm primary" id="qpUse" style="margin-top:8px">Pakai produk yang sudah ada</button>`;
          $('#qpUse', s).onclick = () => { finish(same); closeSheet(); };
          box.scrollIntoView({ block: 'center' });
          return;
        }
        const p = { id: 'p_' + uid(), name, brand: $('#qpBrand', s).value.trim(), category: $('#qpCat', s).value, description: $('#qpDesc', s).value.trim(),
          buyPrice: num($('#qpBuy', s).value) || '', buyCur: $('#qpCur', s).value, sellPrice: num($('#qpSell', s).value), weight: pre.weight || '',
          photo, photos: photo ? [photo] : [], note: '', events: pre.evId ? [pre.evId] : [], badge: '', featured: false, published: true, sort: 0, createdAt: Date.now() };
        await saveRow('products', p);
        finish(p); closeSheet(); toast('Produk tersimpan di menu Produk ✓');
      };
      $('#qpName', s).oninput = () => { $('#qpDup', s).hidden = true; };
      sheet.onclose = () => finish(null);
      $('#qpName', s).focus();
    });
  });
}

function pickCustomer(customers, onPick) {
  openSheet(`<h3>Pilih customer</h3>
    <input class="input" id="cq" placeholder="Cari nama / nomor (mis. 4 digit terakhir)…">
    <div class="pick" id="clist"></div>
    <div class="btn-col"><button class="btn primary" id="newCust">+ Customer baru</button><button class="btn ghost" data-close>Tutup</button></div>`, (s) => {
    const draw = () => {
      const q = $('#cq', s).value.toLowerCase().trim();
      const qd = q.replace(/\D/g, '');
      $('#clist', s).innerHTML = customers.filter((c) => !q || c.name.toLowerCase().includes(q) || (qd && (c.phone || '').includes(qd)))
        .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 80)
        .map((c) => `<button class="list-item" data-cid="${c.id}"><div class="avatar">${esc(c.name.slice(0, 1).toUpperCase())}</div>
          <div><div class="title">${esc(c.name)}</div><div class="sub">${esc(fmtPhone(c.phone) || '—')}${c.city ? ' · ' + esc(c.city) : ''}</div></div></button>`).join('')
        || '<div class="empty">Belum ada — tambahkan di bawah.</div>';
    };
    draw();
    $('#cq', s).oninput = draw;
    $('[data-close]', s).onclick = closeSheet;
    $('#clist', s).onclick = (e) => { const b = e.target.closest('[data-cid]'); if (!b) return; onPick(customers.find((c) => c.id === b.dataset.cid)); closeSheet(); };
    $('#newCust', s).onclick = () => {
      const v = $('#cq', s).value.trim();
      customerSheet(null, (c) => { if (!customers.find((x) => x.id === c.id)) customers.push(c); onPick(c); }, /^\+?[\d\s-]{6,}$/.test(v) ? { phone: v } : { name: v });
    };
  });
}

function readBanks(keepEmpty = false) {
  return $$('#bankRows .bank-row').map((r) => ({ bank: $('[data-b=bank]', r).value.trim(), number: $('[data-b=number]', r).value.replace(/[^\d\- ]/g, '').trim(), name: $('[data-b=name]', r).value.trim() }))
    .filter((b) => keepEmpty || b.number);
}
const bankLines = () => (S.banks || []).filter((b) => b.number).map((b) => `${b.bank || 'Rek.'} ${b.number}${b.name ? ' a.n. ' + b.name : ''}`);
function soldOutMessage(o, cu, paid = 0) {
  const t = orderTotals(o, paid);
  const ev = evById(o.eventId);
  const so = o.items.filter((it) => it.soldOut); const ok = o.items.filter((it) => !it.soldOut);
  const L = [];
  L.push(`Halo Kak ${(cu?.name || '').split(' ')[0] || ''} 🙏`.replace('Kak  ', 'Kak '));
  L.push(`Update pesanan *#${o.code}*${ev ? ` (Jastip ${ev.name})` : o.trip ? ` (${o.trip})` : ''}:`);
  L.push('');
  L.push('Mohon maaf, barang berikut *HABIS / sold out* di toko:');
  so.forEach((it) => L.push(`❌ ${it.name}${it.note ? ` (${it.note})` : ''} × ${num(it.qty)} — ${fmtIDR(lineNet(it))}`));
  if (ok.length) {
    L.push(''); L.push('Barang yang tetap kami belikan:');
    ok.forEach((it) => L.push(`✅ ${it.name}${it.note ? ` (${it.note})` : ''} × ${num(it.qty)} — ${fmtIDR(lineNet(it))}${lineDisc(it) ? ` (sudah dipotong diskon ${fmtIDR(lineDisc(it))})` : ''}`));
    L.push(''); L.push(`*Total pesanan sekarang: ${fmtIDR(t.total)}*`);
    if (t.paid) L.push(`Sudah dibayar: ${fmtIDR(t.paid)}`);
    if (t.over > 0) L.push(`Kelebihan bayar *${fmtIDR(t.over)}* akan kami *refund*, atau bisa dialihkan ke produk lain — Kakak pilih yang mana? 😊`);
    else if (t.due > 0) L.push(`Sisa tagihan: *${fmtIDR(t.due)}*`);
  } else {
    L.push(''); L.push(t.paid ? `Pembayaran Kakak *${fmtIDR(t.paid)}* akan kami *refund* penuh, atau bisa dialihkan ke produk lain — Kakak pilih yang mana? 😊` : 'Pesanan ini kami batalkan ya Kak.');
  }
  L.push(''); L.push('Mohon maaf atas ketidaknyamanannya 🙏');
  const lk = trackLink(o); if (lk) L.push('Lacak pesanan: ' + lk);
  L.push(''); L.push(S.business || '');
  return L.join('\n').trim();
}
function soldOutSheet(o, cu, paid, done) {
  openSheet(`<h3>Kabari customer</h3>
    <p class="hint">Pesan otomatis untuk ${esc(cu?.name || 'customer')} — boleh diubah sebelum dikirim.</p>
    <textarea class="input" id="soMsg" rows="12">${esc(soldOutMessage(o, cu, paid))}</textarea>
    <div class="btn-col" style="margin-top:12px">
      <button class="btn wa" id="soSend">Kirim via WhatsApp</button>
      <button class="btn" id="soCopy">Salin / bagikan</button>
      <button class="btn ghost" data-close>Nanti saja</button></div>`, (sh) => {
    const fin = () => { closeSheet(); done && done(); };
    $('[data-close]', sh).onclick = fin;
    $('#soSend', sh).onclick = () => { if (!cu?.phone) return toast('Nomor WA customer belum diisi'); openWA(cu.phone, $('#soMsg', sh).value); fin(); };
    $('#soCopy', sh).onclick = () => { shareText('Update pesanan #' + o.code, $('#soMsg', sh).value); };
  });
}
function buildNota(o, cu, paid = 0) {
  const t = orderTotals(o, paid);
  const rincian = o.items.filter((it) => !it.soldOut).map((it, i) => {
    const unit = itemSellIDR(it); const d = lineDisc(it);
    return `${i + 1}. ${it.name}${it.note ? ` (${it.note})` : ''} × ${num(it.qty)} @ ${fmtIDR(unit)} = ${fmtIDR(lineGross(it))}${d ? `\n    Potongan diskon: −${fmtIDR(d)} → *${fmtIDR(lineNet(it))}*` : ''}`;
  }).join('\n') + (o.items.some((it) => it.soldOut) ? '\n\n❌ Habis / tidak terbeli (tidak ditagih):\n' + o.items.filter((it) => it.soldOut).map((it) => `• ${it.name} × ${num(it.qty)}`).join('\n') : '');
  const lacak = trackLink(o);
  const map = {
    nama: cu?.name || '', kode: o.code, trip: o.trip ? ` (${o.trip})` : '', rincian,
    subtotal: fmtIDR(t.subtotal), ongkir: fmtIDR(t.shipping), diskon: fmtIDR(t.discount), potongan: t.totalDisc ? '−' + fmtIDR(t.totalDisc) : fmtIDR(0), total: fmtIDR(t.total),
    dibayar: fmtIDR(t.paid), sisa: fmtIDR(t.due), status: statusLabel(o.status), usaha: S.business || '',
    lacak, katalog: webBase(), rekening: bankLines().join('\n'), event: evById(o.eventId) ? evLabel(evById(o.eventId)) : (o.trip || ''),
  };
  let tpl = S.template || DEFAULT_TEMPLATE;
  if (!lacak) tpl = tpl.split('\n').filter((l) => !l.includes('{lacak}')).join('\n');
  if (!bankLines().length) tpl = tpl.split('\n').filter((l) => !l.includes('{rekening}')).join('\n');
  else if (!tpl.includes('{rekening}') && t.due > 0) tpl += '\n\nPembayaran ke:\n{rekening}';
  let txt = tpl.replace(/\{(\w+)\}/g, (m, k) => (k in map ? map[k] : m));
  if (!t.totalDisc) txt = txt.split('\n').filter((l) => !/^Potongan diskon: Rp 0$/.test(l)).join('\n');
  else if (!/\{potongan\}/.test(tpl) && !/\{diskon\}/.test(tpl)) txt = txt.replace('*Total:', `Total potongan diskon: −${fmtIDR(t.totalDisc)}\n*Total:`);
  return txt.replace(/\n{3,}/g, '\n\n');
}

async function viewOrderDetail(id) {
  setTab('pesanan');
  const o = await DB.get('orders', id);
  if (!o) { view.innerHTML = `<button class="back" onclick="location.hash='#/pesanan'">‹ Pesanan</button><div class="empty"><div class="big">🔍</div>Pesanan tidak ditemukan (mungkin sudah dihapus).</div>`; return; }
  o.items = o.items || []; o.receipts = o.receipts || [];
  const cu = await DB.get('customers', o.customerId);
  const pays = (await DB.all('payments')).filter((p) => p.orderId === id && !p.deleted).sort((a, b) => a.createdAt - b.createdAt);
  const paid = pays.reduce((a, p) => a + num(p.amount), 0);
  const t = orderTotals(o, paid);
  const link = trackLink(o);
  view.innerHTML = `
    <button class="back" onclick="location.hash='#/pesanan'">‹ Pesanan</button>
    <p class="eyebrow">#${esc(o.code)}${o.trip ? ' · ' + esc(o.trip) : ''}</p>
    <h1 class="page-title">${esc(cu?.name || 'Tanpa customer')}</h1>
    <p class="page-sub">${fmtDate(o.createdAt)} · <span class="badge st-${o.status}">${statusLabel(o.status)}</span>
      <span class="badge src-${o.source || 'admin'}">${SOURCES[o.source] || 'Admin'}</span>
      ${o.status === 'menunggu' || isShopper() ? '' : `<span class="badge ${t.due > 0 ? 'pay-belum' : 'pay-lunas'}">${t.due > 0 ? 'Belum lunas' : 'Lunas'}</span>`}<br>
      <span class="small">${cu?.phone ? esc(fmtPhone(cu.phone)) + ' · ' : ''}${o.picName ? `Ditangani: <b>${esc(o.picName)}</b>` : 'Belum ada PIC'}${o.updatedByName ? ` · diubah ${esc(o.updatedByName)} ${fmtAgo(o.updatedAt)}` : ''}</span></p>

    ${o.status === 'menunggu' && canSell() ? `<div class="alert warn"><b>Pesanan dari web — perlu konfirmasi.</b><br>Cek ketersediaan barang, harga, dan ongkir, lalu konfirmasi. Kalau perlu penyesuaian, pilih Ubah pesanan dulu.</div>
      <div class="btn-col" style="margin-bottom:16px"><button class="btn primary" id="confirmO">Konfirmasi & ambil pesanan ini</button><button class="btn danger" id="rejectO">Tolak / batalkan</button></div>` : ''}
    ${o.status !== 'menunggu' && o.pic !== ME.id && !['selesai', 'batal'].includes(o.status) ? `<button class="btn" id="takeO" style="margin-bottom:16px">👤 ${o.pic ? 'Ambil alih' : 'Ambil'} pesanan ini</button>` : ''}

    ${o.status === 'menunggu' ? '' : `<section class="card">
      <h2>Ubah status</h2>
      <div class="chips" style="flex-wrap:wrap">${STATUSES.filter(([k]) => k !== 'menunggu').map(([k, l]) => `<button class="chip ${k === o.status ? 'on' : ''}" data-st="${k}">${l}</button>`).join('')}</div>
    </section>`}

    <section class="card">
      <h2>Barang</h2>
      ${o.items.map((it, i) => `
        <div class="list-item ${it.bought ? 'done' : ''} ${it.soldOut ? 'soldout' : ''}" style="border:0;padding:10px 0;margin:0;border-bottom:1px solid var(--line);border-radius:0;background:none">
          ${thumbHTML(thumbOf(it), true)}
          <div style="flex:1;min-width:0"><div class="title">${it.soldOut ? '<span class="badge so-badge">HABIS</span> ' : it.bought ? '<span class="badge ok-badge">✓ Sudah dibeli</span> ' : ''}${esc(it.name)}</div>
            <div class="sub">${num(it.qty)} × ${fmtIDR(itemSellIDR(it))}${lineDisc(it) ? ` · <span style="color:var(--ok)">diskon −${fmtIDR(lineDisc(it))}</span>` : ''}${isShopper() || !num(it.buyPrice) ? '' : ` · beli ${fmtCur(it.buyPrice, it.buyCur)}`}${it.weight ? ` · ${num(it.weight)} g` : ''}${it.note ? ` · ${esc(it.note)}` : ''}</div></div>
          ${['baru', 'dibeli'].includes(o.status) ? `<div class="item-acts">${it.bought ? '' : `<button class="so-btn ${it.soldOut ? 'on' : ''}" data-so="${i}" aria-label="Tandai habis / tidak terbeli">${it.soldOut ? 'Habis ✕' : 'Habis?'}</button>`}${it.soldOut ? '' : `<button class="check ${it.bought ? 'on' : ''}" data-buy="${i}" aria-label="Tandai sudah dibeli">✓</button>`}</div>`
            : `<div class="amount">${it.soldOut ? '<s>' + fmtIDR(lineNet(it)) + '</s>' : fmtIDR(lineNet(it))}</div>`}
        </div>`).join('')}
      ${t.soldOutCount ? `<div class="alert warn" style="margin-top:12px"><b>${t.soldOutCount} barang habis / tidak terbeli</b> (${fmtIDR(t.soldOutValue)}) — tidak ditagih.
        ${t.over > 0 ? `<br>Customer <b>kelebihan bayar ${fmtIDR(t.over)}</b> → refund atau alihkan ke produk lain.` : ''}
        <div class="btn-col" style="margin-top:10px">${isShopper() ? '' : '<button class="btn wa" id="notifySO">📣 Kabari customer via WhatsApp</button>'}${t.over > 0 && canSell() ? `<button class="btn" id="refundSO">Catat refund ${fmtIDR(t.over)}</button>` : ''}</div></div>` : ''}
      <div class="result" style="margin-top:14px">
        <div class="line"><span>Subtotal</span><b>${fmtIDR(t.subtotal)}</b></div>
        ${t.totalDisc ? `<div class="line"><span>Total potongan diskon</span><b>− ${fmtIDR(t.totalDisc)}</b></div>` : ''}
        <div class="line"><span>Ongkir</span><b>${fmtIDR(t.shipping)}</b></div>
        <div class="line total"><span>Total</span><b>${fmtIDR(t.total)}</b></div>
        ${isShopper() ? '' : `<div class="line"><span>Sudah dibayar</span><b>${fmtIDR(t.paid)}</b></div>
        <div class="line"><span>${t.over > 0 ? 'Kelebihan bayar' : 'Sisa'}</span><b>${fmtIDR(t.over > 0 ? t.over : t.due)}</b></div>
        <div class="line"><span>Modal · profit</span><b>${fmtIDR(t.modal)} · ${fmtIDR(t.profit)}</b></div>`}
      </div>
    </section>

    ${isShopper() ? '' : `<section class="card">
      <h2>Pembayaran</h2>
      ${pays.length ? pays.map((p) => `<div class="pay-row"><div><b>${fmtIDR(p.amount)}</b>${p.method ? ` · ${esc(p.method)}` : ''}
          <div class="muted small">${fmtDateTime(p.createdAt)}${p.updatedByName ? ' · ' + esc(p.updatedByName) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div></div>
          ${isOwner() ? `<button class="btn sm danger" data-unpay="${p.id}">Batalkan</button>` : ''}</div>`).join('') : '<p class="muted">Belum ada pembayaran.</p>'}
      ${canSell() && o.status !== 'batal' ? `<div class="btn-col" style="margin-top:12px"><button class="btn" id="addPay">+ Catat pembayaran</button></div>` : ''}
    </section>`}

    <section class="card"><h2>Struk & foto belanja</h2>
      <div class="photos" id="dReceipts">${photoTiles(o.receipts)}${photoAdd('receipt', 'Struk')}</div></section>
    ${o.note ? `<section class="card"><h2>Catatan</h2><p style="white-space:pre-wrap;margin:0">${esc(o.note)}</p></section>` : ''}

    <div class="btn-col">
      ${isShopper() ? '' : '<button class="btn wa" id="sendWA">Kirim nota ke WhatsApp</button><button class="btn wa-outline" id="sendInv">📄 Kirim invoice PDF via WhatsApp</button><button class="btn" id="shareNota">Bagikan / salin nota</button>'}
      <button class="btn" id="printLabel">🏷️ Cetak label pengiriman (100×150 mm)</button>
      ${link ? '<button class="btn" id="copyTrack">Bagikan link lacak pesanan</button>' : ''}
      ${canSell() ? `<a class="btn" href="#/pesanan/${o.id}/edit">Ubah pesanan</a>` : ''}
      ${isOwner() ? '<button class="btn danger" id="delOrder">Hapus pesanan</button>' : ''}
    </div>`;
  await hydratePhotos();
  view.onclick = (e) => { const z = e.target.closest('[data-zoom]'); if (z && z.src) openLightbox(z.src); };
  const reload = () => viewOrderDetail(id);
  const save = async (msg) => { if (!isShopper()) finalizeOrder(o); await saveRow('orders', o); if (msg) toast(msg); reload(); updateBadge(); };
  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
  on('#confirmO', async () => {
    o.status = 'baru'; o.pic = ME.id; o.picName = ME.name;
    await save('Pesanan dikonfirmasi ✓');
    if (cu?.phone && await confirmSheet('Kirim nota ke customer sekarang?', 'Kirim via WhatsApp', false)) openWA(cu.phone, buildNota(o, cu, paid));
  });
  on('#rejectO', async () => { if (await confirmSheet(`Tolak pesanan #${o.code}?`, 'Tolak')) { o.status = 'batal'; o.pic = ME.id; o.picName = ME.name; await save('Pesanan ditolak'); } });
  on('#takeO', async () => { o.pic = ME.id; o.picName = ME.name; await save('Pesanan sekarang Anda tangani'); });
  $$('[data-st]').forEach((b) => b.onclick = async () => {
    const to = b.dataset.st; if (to === o.status) return;
    const pend = pendingItems(o);
    if (['dibeli', 'dikirim', 'selesai'].includes(to)) {
      if (pend.length) return confirmSheet(`Belum bisa ubah ke "${statusLabel(to)}"`, 'Mengerti', false,
        `${pend.length} dari ${o.items.length} barang belum dibeli: ${pend.map((x) => x.name).slice(0, 3).join(', ')}${pend.length > 3 ? ', …' : ''}. Centang ✓ bila sudah dibeli, atau tandai Habis bila tidak terbeli.`);
      if (o.items.length && o.items.every((x) => x.soldOut)) return confirmSheet('Semua barang habis', 'Mengerti', false, 'Tidak ada barang yang dibeli. Ubah status ke "Batal" dan catat refund bila sudah dibayar.');
    }
    const tt = orderTotals(o, paid);
    const notes = { dibeli: 'Semua barang sudah dibeli / ditandai habis.', dikirim: 'Pastikan barang benar-benar sudah dikirim ke customer.' + (tt.due > 0 ? ` Masih ada sisa tagihan ${fmtIDR(tt.due)}.` : ''),
      selesai: 'Pesanan dianggap sudah diterima customer.' + (tt.due > 0 ? ` ⚠️ Masih ada sisa tagihan ${fmtIDR(tt.due)}.` : ''), batal: 'Pesanan dibatalkan.' + (tt.paid > 0 ? ` Sudah ada pembayaran ${fmtIDR(tt.paid)} — jangan lupa refund.` : ''), baru: 'Pesanan kembali ke status Baru.' };
    if (!(await confirmSheet(`Ubah status #${o.code}: ${statusLabel(o.status)} → ${statusLabel(to)}?`, `Ya, ubah ke ${statusLabel(to)}`, to === 'batal', notes[to] || ''))) return;
    o.status = to; await save('Status: ' + statusLabel(o.status));
  });
  $$('[data-buy]').forEach((b) => b.onclick = async () => {
    const it = o.items[+b.dataset.buy]; it.bought = !it.bought; if (it.bought) it.soldOut = false;
    autoBoughtStatus(o);
    await save();
  });
  $$('[data-so]').forEach((b) => b.onclick = async () => {
    const it = o.items[+b.dataset.so];
    if (!it.soldOut && !(await confirmSheet(`Tandai "${it.name}" habis / tidak terbeli?`, 'Ya, habis', false, 'Barang ini tidak ditagih ke customer. Total pesanan dihitung ulang.'))) return;
    it.soldOut = !it.soldOut; if (it.soldOut) it.bought = false;
    autoBoughtStatus(o);
    finalizeOrder(o); await saveRow('orders', o); updateBadge();
    if (o.items.every((x) => x.soldOut)) toast('Semua barang habis — pertimbangkan batalkan pesanan & refund', 4000);
    if (it.soldOut && cu?.phone && !isShopper()) soldOutSheet(o, cu, paid, reload); else reload();
  });
  on('#notifySO', () => soldOutSheet(o, cu, paid, reload));
  on('#refundSO', async () => {
    const over = orderTotals(o, paid).over;
    if (!(await confirmSheet(`Catat refund ${fmtIDR(over)} ke ${cu?.name || 'customer'}?`, 'Catat refund', false, 'Dicatat sebagai pembayaran minus (metode Refund).'))) return;
    await addPayment({ id: 'pay_' + uid(), orderId: o.id, amount: -over, method: 'Refund', note: 'Barang habis', createdAt: Date.now() });
    toast('Refund dicatat ✓'); reload();
  });
  $$('[data-unpay]').forEach((b) => b.onclick = async () => {
    const p = pays.find((x) => x.id === b.dataset.unpay);
    if (!(await confirmSheet(`Batalkan pembayaran ${fmtIDR(p.amount)}?`, 'Batalkan pembayaran'))) return;
    await DB.del('payments', p.id);
    await Sync.enqueue({ table: 'payments', kind: 'update', id: p.id, patch: { deleted: true } });
    toast('Pembayaran dibatalkan'); reload();
  });
  on('#addPay', () => paymentSheet(o, t, reload));
  $('#dReceipts').onchange = async (e) => {
    if (!e.target.dataset.addPhoto) return;
    const ids = await savePhotos(Array.from(e.target.files || []));
    o.receipts = [...o.receipts, ...ids]; await save(`${ids.length} foto ditambahkan`);
  };
  on('#sendWA', () => cu?.phone ? openWA(cu.phone, buildNota(o, cu, paid)) : toast('Nomor WA customer belum diisi'));
  on('#shareNota', () => shareText('Nota #' + o.code, buildNota(o, cu, paid)));
  on('#sendInv', () => sendInvoice(o, cu, pays));
  on('#printLabel', () => printLabel(o, cu));
  on('#copyTrack', () => shareText('Lacak pesanan #' + o.code, link));
  on('#delOrder', async () => {
    if (!(await confirmSheet(`Hapus pesanan #${o.code}?`, 'Hapus'))) return;
    await removeRow('orders', o); toast('Pesanan dihapus'); location.hash = '#/pesanan';
  });
}

function paymentSheet(o, t, done) {
  openSheet(`<h3>Catat pembayaran</h3>
    <p class="muted">Sisa tagihan ${fmtIDR(t.due)}</p>
    <div class="field"><label class="req">Jumlah (Rp)</label><div class="row"><input class="input grow" id="pyAmt" data-money inputmode="decimal" value="${t.due || ''}"><button class="btn sm" id="pyFull" type="button">Lunasi</button></div></div>
    <div class="field"><label>Metode</label><select class="input" id="pyMethod">${PAY_METHODS.map((m) => `<option>${m}</option>`).join('')}</select></div>
    <div class="field"><label>Catatan</label><input class="input" id="pyNote" placeholder="mis. DP 50%, pelunasan"></div>
    <div class="btn-col"><button class="btn primary" id="pySave">Simpan pembayaran</button><button class="btn ghost" data-close>Batal</button></div>`, (s) => {
    $('[data-close]', s).onclick = closeSheet;
    $('#pyFull', s).onclick = () => { $('#pyAmt', s).value = t.due; };
    $('#pySave', s).onclick = async () => {
      const amount = num($('#pyAmt', s).value);
      if (!(amount > 0)) return toast('Isi jumlah pembayaran');
      await addPayment({ id: 'pay_' + uid(), orderId: o.id, amount, method: $('#pyMethod', s).value, note: $('#pyNote', s).value.trim(), createdAt: Date.now(), updatedByName: ME.name });
      closeSheet(); toast('Pembayaran dicatat ✓'); done();
    };
  });
}

/* ================= Views: Daftar belanja (gabungan semua pesanan) ================= */
async function viewShopping() {
  setTab('pesanan');
  const [orders, customers] = await Promise.all([DB.all('orders'), DB.all('customers')]);
  const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const active = orders.filter((o) => ['baru', 'dibeli'].includes(o.status));
  const evS = viewShopping.ev ?? (curEv()?.id || '');
  const evObj = evById(evS);
  const trip = evObj ? evObj.name : '';
  const showDone = !!viewShopping.showDone;
  const groups = new Map();
  active.filter((o) => !evS || o.eventId === evS || (!o.eventId && o.trip === trip)).forEach((o) => (o.items || []).forEach((it, idx) => {
    const key = it.productId || it.name.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, { key, name: it.name, photo: thumbOf(it), buy: num(it.buyPrice) ? fmtCur(it.buyPrice, it.buyCur) : '', rows: [] });
    groups.get(key).rows.push({ o, it, idx });
  }));
  const list = [...groups.values()].map((g) => ({ ...g, qty: g.rows.reduce((a, r) => a + num(r.it.qty), 0), left: g.rows.filter((r) => !r.it.bought && !r.it.soldOut).reduce((a, r) => a + num(r.it.qty), 0), so: g.rows.filter((r) => r.it.soldOut).reduce((a, r) => a + num(r.it.qty), 0) }))
    .filter((g) => showDone || g.left > 0)
    .sort((a, b) => (a.left === 0) - (b.left === 0) || a.name.localeCompare(b.name));
  const totalLeft = list.reduce((a, g) => a + g.left, 0);

  view.innerHTML = `
    <button class="back" onclick="location.hash='#/pesanan'">‹ Pesanan</button>
    <p class="eyebrow">Untuk shopper</p>
    <h1 class="page-title">Daftar belanja</h1>
    <p class="page-sub">Gabungan semua pesanan yang sudah dikonfirmasi. Centang saat barang sudah dibeli — status pesanan ikut berubah otomatis.</p>
    ${EVENTS.length ? evChips(evS, 'data-evs') : ''}
    <div class="row between" style="margin-bottom:12px"><b>${totalLeft} barang belum dibeli</b>
      <button class="btn sm" id="toggleDone">${showDone ? 'Sembunyikan yang selesai' : 'Tampilkan yang selesai'}</button></div>
    ${list.length ? list.map((g) => `
      <div class="group ${g.left === 0 ? 'done' : ''}">
        <button class="group-head" data-group="${esc(g.key)}">
          ${thumbHTML(g.photo)}
          <div style="flex:1;min-width:0"><div class="title">${esc(g.name)}</div>
            <div class="sub">${g.left === 0 ? (g.so === g.qty ? '<b style="color:var(--warn)">Habis semua</b>' : 'Semua sudah dibeli') : `Beli <b>${g.left}</b> dari ${g.qty}`}${g.so && g.so < g.qty ? ` · <b style="color:var(--warn)">${g.so} habis</b>` : ''}${g.buy ? ' · ' + esc(g.buy) : ''} · ${g.rows.length} pesanan</div></div>
          <span class="check ${g.left === 0 ? 'on' : ''}">✓</span>
        </button>
        <div class="group-rows">${g.rows.map((r) => `
          <div class="group-row ${r.it.bought ? 'done' : ''} ${r.it.soldOut ? 'soldout' : ''}">
            <button class="gr-main" data-o="${r.o.id}" data-i="${r.idx}" ${r.it.soldOut ? 'disabled' : ''}>
              <span class="check ${r.it.bought ? 'on' : ''}">✓</span>
              <span class="name" style="flex:1">${r.it.soldOut ? '<span class="badge so-badge">HABIS</span> ' : r.it.bought ? '<span class="badge ok-badge">✓ Dibeli</span> ' : ''}${esc(cmap[r.o.customerId]?.name || '?')} · #${esc(r.o.code)}${r.it.note ? ` · <i>${esc(r.it.note)}</i>` : ''}</span>
              <b>× ${num(r.it.qty)}</b></button>
            ${r.it.bought ? '' : `<button class="so-btn ${r.it.soldOut ? 'on' : ''}" data-so-o="${r.o.id}" data-so-i="${r.idx}">${r.it.soldOut ? 'Habis ✕' : 'Habis?'}</button>`}
          </div>`).join('')}</div>
      </div>`).join('') : `<div class="empty"><div class="big">🎉</div>Tidak ada barang yang perlu dibeli.</div>`}
    ${list.length ? '<button class="btn" id="shareList" style="margin-top:6px">Bagikan daftar belanja</button>' : ''}`;
  await hydratePhotos();

  const setBought = async (pairs, val) => {
    const byOrder = new Map();
    pairs.forEach(({ oid, idx }) => { if (!byOrder.has(oid)) byOrder.set(oid, []); byOrder.get(oid).push(idx); });
    for (const [oid, idxs] of byOrder) {
      const o = await DB.get('orders', oid); if (!o) continue;
      idxs.forEach((i) => { const it = o.items[i]; if (it && !it.soldOut) it.bought = val; });
      autoBoughtStatus(o);
      await saveRow('orders', o);
    }
    viewShopping();
  };
  $$('[data-evs]').forEach((b) => b.onclick = () => { viewShopping.ev = b.dataset.evs; viewShopping(); });
  $('#toggleDone').onclick = () => { viewShopping.showDone = !showDone; viewShopping(); };
  $$('.gr-main').forEach((b) => b.onclick = () => {
    const o = active.find((x) => x.id === b.dataset.o); const it = o.items[+b.dataset.i];
    setBought([{ oid: o.id, idx: +b.dataset.i }], !it.bought);
  });
  $$('[data-so-o]').forEach((b) => b.onclick = async () => {
    const o = await DB.get('orders', b.dataset.soO); if (!o) return; const it = o.items[+b.dataset.soI];
    if (!it.soldOut && !(await confirmSheet(`"${it.name}" untuk ${cmap[o.customerId]?.name || 'customer'} habis?`, 'Ya, habis', false, 'Tidak ditagih ke customer. Admin bisa mengabari customer dari detail pesanan.'))) return;
    it.soldOut = !it.soldOut; if (it.soldOut) it.bought = false;
    autoBoughtStatus(o); if (!isShopper()) finalizeOrder(o);
    await saveRow('orders', o); toast(it.soldOut ? 'Ditandai habis — kabari customer dari detail pesanan' : 'Tanda habis dibatalkan'); viewShopping();
  });
  $$('[data-group]').forEach((b) => b.onclick = () => {
    const g = list.find((x) => x.key === b.dataset.group);
    setBought(g.rows.map((r) => ({ oid: r.o.id, idx: r.idx })), g.left > 0);
  });
  const sl = $('#shareList');
  if (sl) sl.onclick = () => shareText('Daftar belanja', `🛒 Daftar belanja${trip ? ' ' + trip : ''}\n\n` +
    list.filter((g) => g.left > 0).map((g) => `☐ ${g.name} × ${g.left}${g.buy ? ` (${g.buy})` : ''}`).join('\n'));
}

/* ================= Views: Produk ================= */
async function viewProducts() {
  setTab('produk');
  const q = (viewProducts.q || '').toLowerCase();
  const all = await DB.all('products');
  const evP = viewProducts.ev ?? '';
  const inEv = all.filter((p) => !evP || !(p.events || []).length || p.events.includes(evP));
  const catsUsed = [...new Set(inEv.map((p) => p.category).filter(Boolean))];
  const catSel = viewProducts.cat || '';
  const brand = viewProducts.brand || '';
  const brands = [...new Set(inEv.map((p) => p.brand).filter(Boolean))].sort();
  const sel = isOwner() ? viewProducts.sel : null;   // mode pilih banyak (Set id) — null = mode biasa
  const products = inEv.filter((p) => (!catSel || p.category === catSel) && (!brand || p.brand === brand) && (!q || (p.name + ' ' + (p.brand || '') + ' ' + (p.category || '')).toLowerCase().includes(q)))
    .sort((a, b) => (a.brand || '').localeCompare(b.brand || '') || num(a.sort) - num(b.sort) || a.name.localeCompare(b.name));
  view.innerHTML = `
    <p class="eyebrow">Katalog</p>
    <h1 class="page-title">Produk</h1>
    <p class="page-sub">Katalog ini juga tampil di web untuk buyer (produk yang ditandai tampil & punya harga jual).</p>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px">${webBase() ? `<button class="btn sm" id="shareCat">🔗 Bagikan link katalog</button>` : ''}<button class="btn sm" id="dlCat">📄 Download katalog PDF</button>${isOwner() && all.length && !sel ? '<button class="btn sm" id="selStart">☑ Pilih &amp; hapus</button>' : ''}</div>
    <div class="search"><input class="input" id="pq" placeholder="Cari produk / brand…" value="${esc(viewProducts.q || '')}"></div>
    ${EVENTS.length ? evChips(evP, 'data-evp') : ''}
    ${catsUsed.length ? `<div class="chips">${['', ...catsUsed].map((c) => `<button class="chip ${c === catSel ? 'on' : ''}" data-cat="${esc(c)}">${c ? esc(catIcon(c) + ' ' + c) : 'Semua kategori'}</button>`).join('')}</div>` : ''}
    ${brands.length > 1 ? `<div class="chips">${['', ...brands].map((b) => `<button class="chip ${b === brand ? 'on' : ''}" data-brand="${esc(b)}">${b ? esc(b) : 'Semua brand'}</button>`).join('')}</div>` : ''}
    ${sel ? `<div class="sel-head"><b>${sel.size} dipilih</b><button class="btn sm" type="button" id="selAll">${products.length && products.every((p) => sel.has(p.id)) ? 'Batal pilih semua' : `Pilih semua (${products.length})`}</button></div>` : ''}
    ${products.length ? products.map((p) => `
      <a class="list-item ${sel && sel.has(p.id) ? 'picked' : ''}" ${sel ? `href="#" data-pick="${p.id}"` : `href="#/produk/${p.id}"`}>
        ${sel ? `<span class="check ${sel.has(p.id) ? 'on' : ''}">✓</span>` : ''}
        ${thumbHTML(p.photo)}
        <div style="flex:1;min-width:0"><div class="title">${esc(p.name)}</div>
          <div class="sub">${(p.events || []).map((id) => esc(evById(id)?.flag || '')).join('')} ${p.brand ? esc(p.brand) : ''}${p.category ? ' · ' + esc(p.category) : ''}${num(p.buyPrice) && !isShopper() ? ' · beli ' + fmtCur(p.buyPrice, p.buyCur) : ''}${p.published === false ? ' · <b>tersembunyi</b>' : ''}</div>
          ${p.badge || p.featured ? `<div style="margin-top:4px">${p.badge ? `<span class="badge st-menunggu">${esc(p.badge)}</span> ` : ''}${p.featured ? '<span class="badge pay-lunas">Pilihan</span>' : ''}</div>` : ''}</div>
        <div class="amount">${num(p.sellPrice) ? fmtIDR(p.sellPrice) : ''}</div>
        ${!sel && webBase() && p.published !== false && num(p.sellPrice) ? `<button class="share-mini" type="button" data-share-prod="${p.id}" aria-label="Bagikan link produk">🔗</button>` : ''}</a>`).join('')
    : `<div class="empty"><div class="big">📦</div>Belum ada produk.</div>`}
    ${sel ? `<div class="sel-bar"><button class="btn ghost" type="button" id="selCancel">Batal</button><button class="btn danger" type="button" id="selDel" ${sel.size ? '' : 'disabled'}>🗑 Hapus ${sel.size || ''} produk</button></div>`
      : canSell() ? `<button class="fab" aria-label="Produk baru" onclick="location.hash='#/produk/baru'">+</button>` : ''}`;
  await hydratePhotos();
  const qi = $('#pq');
  qi.oninput = () => { viewProducts.q = qi.value; clearTimeout(viewProducts._t); viewProducts._t = setTimeout(async () => { await viewProducts(); const n = $('#pq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  $$('[data-brand]').forEach((b) => b.onclick = () => { viewProducts.brand = b.dataset.brand; viewProducts(); });
  $$('[data-cat]').forEach((b) => b.onclick = () => { viewProducts.cat = b.dataset.cat; viewProducts(); });
  $$('[data-evp]').forEach((b) => b.onclick = () => { viewProducts.ev = b.dataset.evp; viewProducts.cat = ''; viewProducts.brand = ''; viewProducts(); });
  view.onclick = async (e) => {
    const pk = e.target.closest('[data-pick]');
    if (pk && sel) { e.preventDefault(); const id = pk.dataset.pick; sel.has(id) ? sel.delete(id) : sel.add(id); viewProducts.keepY = scrollY; return viewProducts(); }
    const b = e.target.closest('[data-share-prod]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const p = await DB.get('products', b.dataset.shareProd); if (p) shareProduct(p, evP);
  };
  if (viewProducts.keepY != null) { window.scrollTo(0, viewProducts.keepY); viewProducts.keepY = null; }
  const on = (s, fn) => { const x = $(s); if (x) x.onclick = fn; };
  on('#selStart', () => { viewProducts.sel = new Set(); viewProducts(); });
  on('#selCancel', () => { viewProducts.sel = null; viewProducts.keepY = scrollY; viewProducts(); });
  on('#selAll', () => { const allOn = products.every((p) => sel.has(p.id)); products.forEach((p) => allOn ? sel.delete(p.id) : sel.add(p.id)); viewProducts.keepY = scrollY; viewProducts(); });
  on('#selDel', async () => {
    const picked = all.filter((p) => sel.has(p.id));
    if (!picked.length) return;
    const names = picked.slice(0, 5).map((p) => '• ' + p.name).join('\n') + (picked.length > 5 ? `\n• … dan ${picked.length - 5} lainnya` : '');
    if (!(await confirmSheet(`Hapus ${picked.length} produk?`, `Hapus ${picked.length} produk`, true, `${names}\n\nProduk hilang dari aplikasi semua admin & web buyer. Pesanan yang sudah ada tidak berubah.`))) return;
    for (const p of picked) await removeRow('products', p);
    viewProducts.sel = null;
    toast(`${picked.length} produk dihapus ✓`);
    viewProducts();
  });
  $('#dlCat').onclick = catalogSheet;
  const sc = $('#shareCat'); if (sc) sc.onclick = () => { const e = evById(evP) || curEv(); shareText('Katalog ' + S.business, `${e ? `${e.title} ${e.name}${e.poStart || e.poEnd ? ' (' + fmtRangeD(e.poStart, e.poEnd) + ')' : ''}` : 'Katalog jastip'} — ${S.business}\n${webBase()}${e ? '?e=' + encodeURIComponent(e.code.toLowerCase()) : ''}`); };
}

function shareProduct(p, evHint) {
  const ev = (p.events || []).length ? (evHint && p.events.includes(evHint) ? evById(evHint) : evById(p.events[0])) : (evById(evHint) || curEv());
  const price = num(p.sellPrice) ? ' — ' + fmtIDR(p.sellPrice) : '';
  const desc = (p.description || '').split('\n').filter(Boolean).slice(0, 3).join('\n');
  shareText(p.name, `${ev ? `${ev.flag || ''} ${ev.title} ${ev.name}\n` : ''}*${p.name}*${p.brand ? ' (' + p.brand + ')' : ''}${price}${desc ? '\n' + desc : ''}\n\nLihat & pesan: ${webBase()}?${ev ? 'e=' + encodeURIComponent((ev.code || '').toLowerCase()) + '&' : ''}p=${encodeURIComponent(p.id)}`);
}

/* Saran isian (pengganti <datalist> — di Android tampil seperti dropdown tertutup & membingungkan) */
const SUGGEST = { banks: ['BCA', 'BRI', 'Mandiri', 'BNI', 'BSI', 'CIMB Niaga', 'Permata', 'Bank Jago', 'SeaBank', 'blu by BCA', 'DANA', 'OVO', 'GoPay', 'ShopeePay'] };
function showSuggest(inp) {
  const list = SUGGEST[inp.dataset.suggest] || [];
  let box = inp.nextElementSibling && inp.nextElementSibling.classList.contains('sug') ? inp.nextElementSibling : null;
  if (!box) { box = document.createElement('div'); box.className = 'sug chips'; inp.insertAdjacentElement('afterend', box); }
  const q = inp.value.trim().toLowerCase();
  const hits = list.filter((x) => !q || x.toLowerCase().includes(q)).filter((x) => x.toLowerCase() !== q).slice(0, q ? 10 : 30);
  const isNew = q && !list.some((x) => x.toLowerCase() === q);
  box.innerHTML = hits.map((x) => `<button type="button" class="chip" data-sug="${esc(x)}">${esc(x)}</button>`).join('')
    + (isNew ? `<span class="sug-new">✓ "${esc(inp.value.trim())}" akan ditambahkan sebagai baru</span>` : '');
  box.hidden = !box.innerHTML;
}
document.addEventListener('focusin', (e) => { if (e.target.matches && e.target.matches('input[data-suggest]')) showSuggest(e.target); });
document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('input[data-suggest]')) showSuggest(e.target); });
document.addEventListener('focusout', (e) => {
  if (!(e.target.matches && e.target.matches('input[data-suggest]'))) return;
  const box = e.target.nextElementSibling;
  setTimeout(() => { if (box && box.classList.contains('sug') && document.activeElement !== e.target) box.hidden = true; }, 200);
});
document.addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('[data-sug]')) e.preventDefault(); });  // jangan hilangkan fokus
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-sug]'); if (!b) return;
  const box = b.closest('.sug'); const inp = box && box.previousElementSibling;
  if (!inp) return;
  inp.value = b.dataset.sug; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  box.hidden = true;
});

/* ================= Tempel teks produk dari WhatsApp ================= */
function parseProductText(text, opt = {}) {
  const brands = (opt.brands || []).filter(Boolean);
  const cats = (opt.categories || []).map((c) => c.name);
  const CUR = [['THB', /฿|\bthb\b|\bbaht\b/i], ['AUD', /a\$|\baud\b/i], ['JPY', /¥|\byen\b|\bjpy\b/i], ['SGD', /s\$|\bsgd\b/i], ['MYR', /\brm\b|\bmyr\b|\bringgit\b/i], ['KRW', /₩|\bkrw\b|\bwon\b/i], ['USD', /us\$|\busd\b/i], ['HKD', /hk\$|\bhkd\b/i], ['EUR', /€|\beur\b/i], ['GBP', /£|\bgbp\b/i]];
  const curOf = (s) => (CUR.find(([, re]) => re.test(s)) || [])[0] || '';
  const amount = (s) => {
    // ambil angka pertama; dukung 155.000 · 155,5 · 155k · 155rb · 1,2jt · 1.2 juta
    const m = String(s).match(/(\d[\d.,]*)\s*(jt|juta|k|rb|ribu)?\b/i);
    if (!m) return 0;
    let raw = m[1]; const unit = (m[2] || '').toLowerCase();
    let v;
    if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) v = Number(raw.replace(/[.,]/g, ''));
    else v = Number(raw.replace(',', '.'));
    if (!isFinite(v)) return 0;
    if (unit === 'k' || unit === 'rb' || unit === 'ribu') v *= 1000;
    if (unit === 'jt' || unit === 'juta') v *= 1000000;
    return Math.round(v * 100) / 100;
  };
  const isIdrPrice = (s) => /\brp\.?\s*\d|\d\s*(k|rb|ribu|jt|juta)\b|\bidr\b/i.test(s);
  const weightOf = (s) => { const m = s.match(/(\d[\d.,]*)\s*(kg|kilo|gram|gr|g)\b/i); if (!m) return 0; let v = Number(m[1].replace(',', '.')); if (/^k/i.test(m[2])) v *= 1000; return Math.round(v); };
  const out = { fields: {} };
  const F = out.fields;
  const desc = [];
  let inDesc = false;
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/[*_~`]/g, '').replace(/\s+$/, ''));
  const KEYS = [
    ['name', /^(nama( produk| barang)?|produk|item|barang)$/i],
    ['brand', /^(brand|merk|merek|toko)$/i],
    ['buy', /^(harga beli|modal|beli|harga toko|harga asli|harga normal)$/i],
    ['sell', /^(harga jual|harga jastip|harga|hrg|price|jual)$/i],
    ['weight', /^(berat|weight|bobot)$/i],
    ['category', /^(kategori|category|jenis)$/i],
    ['desc', /^(deskripsi|desc|keterangan|ket|detail|info|catatan)$/i],
  ];
  for (const line0 of lines) {
    const line = line0.trim().replace(/^[•\-–·▪️🔸🔹✅✨📌👉]+\s*/u, '');
    if (!line) { if (inDesc || desc.length) desc.push(''); continue; }
    const kv = line.match(/^([A-Za-z][A-Za-z ]{1,20}?)\s*[:=]\s*(.*)$/);
    const key = kv ? (KEYS.find(([, re]) => re.test(kv[1].trim())) || [])[0] : '';
    if (key) {
      const v = kv[2].trim();
      inDesc = false;
      if (key === 'name') F.name = v;
      else if (key === 'brand') F.brand = v;
      else if (key === 'weight') F.weight = weightOf(v) || amount(v) || '';
      else if (key === 'category') F.category = cats.find((c) => c.toLowerCase() === v.toLowerCase()) || cats.find((c) => c.toLowerCase().includes(v.toLowerCase()) || v.toLowerCase().includes(c.toLowerCase())) || v;
      else if (key === 'desc') { inDesc = true; if (v) desc.push(v); }
      else if (key === 'buy' || key === 'sell') {
        const c = curOf(v);
        if (c && c !== 'IDR') { F.buyPrice = amount(v); F.buyCur = c; }
        else if (key === 'buy') { F.buyPrice = amount(v); if (isIdrPrice(v)) F.buyCur = 'IDR'; }
        else F.sellPrice = amount(v);
      }
      continue;
    }
    if (inDesc) { desc.push(line0.trim()); continue; }
    // baris tanpa label
    if (F.sellPrice == null && isIdrPrice(line) && line.length < 40) { F.sellPrice = amount(line.replace(/^.*?(rp\.?)/i, '$1')); continue; }
    const c = curOf(line);
    if (F.buyPrice == null && c && /\d/.test(line) && line.length < 40) { F.buyPrice = amount(line); F.buyCur = c; continue; }
    if (F.weight == null && /^((berat|weight|bobot)\s+)?(\d[\d.,]*)\s*(kg|kilo|gram|gr|g)\b/i.test(line) && line.length < 30) { F.weight = weightOf(line); continue; }
    if (!F.name) { F.name = line; continue; }
    desc.push(line0.trim());
  }
  // brand dari awal nama bila cocok dengan brand yang sudah ada
  if (!F.brand && F.name) {
    const b = brands.slice().sort((a, b2) => b2.length - a.length).find((x) => F.name.toLowerCase().startsWith(x.toLowerCase() + ' ') || F.name.toLowerCase() === x.toLowerCase());
    if (b) F.brand = b;
  }
  if (!F.category && cats.length) {
    const hay = (F.name + ' ' + desc.join(' ')).toLowerCase();
    const hit = [['Skincare', /serum|toner|lotion|moistur|cream|krim|sunscreen|spf|cleanser|facial|masker|mask|skincare/], ['Parfum', /parfum|perfume|edp|edt|cologne/], ['Sepatu', /sepatu|shoes|sneaker|sandal/], ['Tas & Aksesori', /\btas\b|bag|dompet|wallet|pouch/], ['Vitamin & Suplemen', /vitamin|suplemen|supplement|fish oil|kapsul|capsule/], ['Makanan & Snack', /snack|cokelat|coklat|chocolate|biskuit|keripik|permen|candy/], ['Fashion', /kaos|baju|shirt|dress|jaket|jacket|hoodie|celana/]].find(([n, re]) => cats.includes(n) && re.test(hay));
    if (hit) F.category = hit[0];
  }
  while (desc.length && !desc[0]) desc.shift();
  while (desc.length && !desc[desc.length - 1]) desc.pop();
  if (desc.length) F.description = desc.join('\n').replace(/\n{3,}/g, '\n\n');
  Object.keys(F).forEach((k) => { if (F[k] == null || F[k] === '' || F[k] === 0) delete F[k]; });
  return F;
}

const MAX_PHOTOS = 5;   // foto per produk
const Draft = {
  key: (k) => 'kt-draft:' + k,
  get(k) { try { return JSON.parse(localStorage.getItem(this.key(k)) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(this.key(k), JSON.stringify({ ...v, at: Date.now() })); } catch (e) { /* penuh / tidak tersedia */ } },
  del(k) { try { localStorage.removeItem(this.key(k)); } catch (e) { /* abaikan */ } },
};

async function viewProductForm(id) {
  setTab('produk');
  let p = id ? await DB.get('products', id) : null;
  if (id && !p) { location.hash = '#/produk'; return; }
  const ro = !canSell();
  const ev0 = viewProducts.ev ? evById(viewProducts.ev) : curEv();
  p = p ? { ...p, events: [...(p.events || [])], photos: [...(p.photos || [])] } : { id: 'p_' + uid(), name: '', brand: '', description: '', buyPrice: '', buyCur: evCfg(ev0).currency, sellPrice: '', weight: '', photo: '', note: '', published: true, sort: 0, createdAt: Date.now(),
    category: viewProducts.cat || '', events: ev0 ? [ev0.id] : [], badge: '', featured: false };
  const pEv = () => evById(p.events[0]) || curEv();
  const brands = [...new Set((await DB.all('products')).map((x) => (x.brand || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  SUGGEST.brands = brands;
  // draf: isian tetap aman walau pindah ke WhatsApp / kamera atau aplikasi ditutup sistem
  const dKey = 'product:' + (id || 'new');
  const draft = ro ? null : Draft.get(dKey);
  if (draft) {
    if (!id && draft.id) p.id = draft.id;
    Object.assign(p, draft.p || {});
  }
  // daftar foto: [0] = foto utama (dipakai kartu katalog, pesanan & invoice)
  p.photos = (p.photos && p.photos.length ? p.photos : (p.photo ? [p.photo] : [])).filter(Boolean).slice(0, MAX_PHOTOS);
  view.innerHTML = `
    <button class="back" onclick="location.hash='#/produk'">‹ Produk</button>
    <p class="eyebrow">${id ? (ro ? 'Produk' : 'Ubah produk') : 'Produk baru'}</p>
    <h1 class="page-title">${esc(p.name || 'Produk baru')}</h1>
    ${draft ? `<div class="alert warn" id="draftBar" style="display:flex;align-items:center;gap:10px;justify-content:space-between;margin-bottom:12px"><span>📝 Isian yang belum disimpan dipulihkan.</span><button class="btn sm" type="button" id="draftDrop">Buang</button></div>` : ''}
    ${ro ? '' : `<button class="btn" type="button" id="pPaste" style="margin-bottom:12px">📋 Tempel teks dari WhatsApp — isi otomatis</button>`}
    <fieldset ${ro ? 'disabled' : ''} style="border:0;padding:0;margin:0;min-width:0">
    <section class="card">
      <div class="field"><label>Foto produk <span class="muted">(maks. 5 — foto pertama jadi foto utama)</span></label><div class="photos" id="pPhoto"></div></div>
      <div class="field"><label class="req">Nama produk</label><input class="input" id="pName" value="${esc(p.name)}"></div>
      <div class="field"><label>Brand / toko</label><input class="input" id="pBrand" data-suggest="brands" autocomplete="off" autocapitalize="characters" placeholder="Ketik brand baru / pilih" value="${esc(p.brand)}"></div>
      <div class="two">
        <div class="field"><label>Kategori</label><select class="input" id="pCat"><option value="">— Pilih kategori —</option>${categories().map((c) => `<option value="${esc(c.name)}" ${c.name === p.category ? 'selected' : ''}>${esc(c.icon + ' ' + c.name)}</option>`).join('')}${p.category && !categories().some((c) => c.name === p.category) ? `<option selected>${esc(p.category)}</option>` : ''}</select></div>
        <div class="field"><label>Berat (gram)</label><input class="input" id="pWeight" data-money inputmode="decimal" value="${esc(p.weight)}"></div>
      </div>
      <div class="field"><label>Deskripsi (tampil di web)</label><textarea class="input" id="pDesc">${esc(p.description)}</textarea></div>
      <div class="field"><label>Tersedia di event</label>
        <div class="chips" style="flex-wrap:wrap" id="pEvents">${EVENTS.filter((e) => e.status !== 'done' || p.events.includes(e.id)).map((e) => `<button type="button" class="chip ${p.events.includes(e.id) ? 'on' : ''}" data-pev="${e.id}">${esc(evLabel(e))}</button>`).join('') || '<span class="muted small">Belum ada event</span>'}</div>
        <div class="help">Tidak dipilih = tampil di semua event.</div></div>
      <div class="two">
        <div class="field"><label>Label di web</label><select class="input" id="pBadge">${['', 'Best Seller', 'Ready JKT', 'Baru', 'Promo', 'Limited'].map((b) => `<option value="${b}" ${b === p.badge ? 'selected' : ''}>${b || 'Tanpa label'}</option>`).join('')}</select></div>
        <div class="toggle-row" style="padding-top:28px"><span>Produk pilihan</span><label class="switch"><input type="checkbox" id="pFeat" ${p.featured ? 'checked' : ''}><span></span></label></div>
      </div>
      ${isShopper() ? '' : `<div class="field">
        <div class="money-row"><label class="label-row">Harga beli</label><label class="label-row">Mata uang</label></div>
        <div class="money-row"><input class="input" id="pBuy" data-money data-dec="2" inputmode="decimal" value="${esc(p.buyPrice)}"><select class="input" id="pCur">${curOptions(p.buyCur || 'THB')}</select></div>
      </div>`}
      <div class="field"><label>Harga jual (Rp)</label>
        <div class="row"><input class="input grow" id="pSell" data-money inputmode="decimal" value="${esc(p.sellPrice)}">${ro ? '' : '<button class="btn sm" id="pCalc" type="button">Hitung</button>'}</div>
        <div class="help" id="pHelp"></div></div>
      <div class="toggle-row"><span>Tampilkan di web katalog</span><label class="switch"><input type="checkbox" id="pPub" ${p.published !== false ? 'checked' : ''}><span></span></label></div>
      ${isShopper() ? '' : `<div class="field"><label>Catatan internal</label><textarea class="input" id="pNote">${esc(p.note)}</textarea></div>`}
    </section></fieldset>
    <div class="btn-col">
      ${ro ? '' : '<button class="btn primary" id="pSave">Simpan produk</button>'}
      ${id && webBase() && p.published !== false ? '<button class="btn" id="pShare">🔗 Bagikan link produk</button>' : ''}
      ${id && canSell() ? '<button class="btn" id="pOrder">Buat pesanan dengan produk ini</button>' : ''}
      ${id && isOwner() ? '<button class="btn danger" id="pDel">Hapus produk</button>' : ''}
    </div>`;
  const drawPhoto = async () => {
    p.photo = p.photos[0] || '';
    $('#pPhoto').innerHTML = p.photos.map((ph, i) => `<div class="photo ${i === 0 ? 'main' : ''}"><img data-pid="${esc(ph)}" data-zoom alt="">${i === 0 && p.photos.length > 1 ? '<span class="ph-main">Utama</span>' : ''}${ro ? '' : `<button type="button" data-rm-photo="${esc(ph)}" aria-label="Hapus foto">✕</button>${i > 0 ? `<button type="button" class="ph-star" data-main-photo="${i}" aria-label="Jadikan foto utama">★</button>` : ''}`}</div>`).join('')
      + (ro ? (p.photos.length ? '' : '<span class="muted">Belum ada foto</span>') : (p.photos.length < MAX_PHOTOS ? photoAdd('product') : ''));
    await hydratePhotos($('#pPhoto'));
  };
  const help = () => {
    if (!$('#pBuy')) return;
    const r = rateOf($('#pCur').value);
    const b = num($('#pBuy').value);
    $('#pHelp').textContent = b && $('#pCur').value !== 'IDR' ? (r ? `Modal ≈ ${fmtIDR(b * r)} (kurs ${fmtRate(r)})` : 'Kurs belum ada') : '';
  };
  await drawPhoto(); help();
  ensureRate(p.buyCur || 'THB').then(() => $('#pHelp') && help());
  view.onclick = (e) => { const z = e.target.closest('[data-zoom]'); if (z && z.src && !e.target.closest('[data-rm-photo]')) openLightbox(z.src); };
  if (ro) return;
  if (draft) FORM_DIRTY = true;
  const readForm = () => ({ name: $('#pName').value, brand: $('#pBrand').value, weight: $('#pWeight').value, description: $('#pDesc').value, buyPrice: $('#pBuy') ? $('#pBuy').value : p.buyPrice, buyCur: $('#pCur') ? $('#pCur').value : p.buyCur,
    sellPrice: $('#pSell').value, note: $('#pNote') ? $('#pNote').value : p.note, published: $('#pPub').checked, category: $('#pCat').value, badge: $('#pBadge').value, featured: $('#pFeat').checked, photo: p.photos[0] || '', photos: p.photos, events: p.events });
  const saveDraft = () => { clearTimeout(saveDraft._t); saveDraft._t = setTimeout(() => { if ($('#pName')) Draft.set(dKey, { id: p.id, p: readForm() }); }, 250); };
  const fs = $('fieldset', view); fs.addEventListener('input', saveDraft); fs.addEventListener('change', saveDraft);
  const dd = $('#draftDrop'); if (dd) dd.onclick = () => { Draft.del(dKey); FORM_DIRTY = false; route(); };
  $('#pPhoto').onchange = async (e) => {
    if (!e.target.dataset.addPhoto) return;
    FORM_DIRTY = true;
    const files = Array.from(e.target.files || []).slice(0, MAX_PHOTOS - p.photos.length);
    if ((e.target.files || []).length > files.length) toast(`Maksimal ${MAX_PHOTOS} foto per produk`);
    const ids = await savePhotos(files); p.photos = [...p.photos, ...ids].slice(0, MAX_PHOTOS); drawPhoto(); saveDraft();
  };
  $('#pPhoto').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm-photo]');
    if (rm) { e.preventDefault(); p.photos = p.photos.filter((x) => x !== rm.dataset.rmPhoto); drawPhoto(); saveDraft(); return; }
    const mn = e.target.closest('[data-main-photo]');
    if (mn) { e.preventDefault(); const i = +mn.dataset.mainPhoto; p.photos = [p.photos[i], ...p.photos.filter((_, j) => j !== i)]; drawPhoto(); saveDraft(); toast('Foto utama diganti'); }
  });
  $$('[data-pev]').forEach((b) => b.onclick = () => {
    const id = b.dataset.pev; p.events = p.events.includes(id) ? p.events.filter((x) => x !== id) : [...p.events, id];
    b.classList.toggle('on', p.events.includes(id)); FORM_DIRTY = true; saveDraft();
  });
  $('#pPaste').onclick = () => openSheet(`<h3>Tempel teks produk</h3>
    <p class="hint">Salin pesan/catatan produk dari WhatsApp, lalu tempel di sini. Nama, brand, harga, berat, kategori & deskripsi diisi otomatis — cek lagi sebelum menyimpan.</p>
    <textarea class="input" id="pasteTxt" rows="9" placeholder="Contoh:&#10;TOFU Precious Moisturizing 500ml&#10;Harga: Rp 155.000&#10;Harga beli: 390 THB&#10;Berat: 550 gr&#10;Body lotion niacinamide…"></textarea>
    <div class="btn-col" style="margin-top:12px">
      <button class="btn" type="button" id="pasteClip">📋 Tempel dari clipboard</button>
      <button class="btn primary" type="button" id="pasteGo">Isi formulir</button>
      <button class="btn ghost" type="button" data-close>Batal</button></div>`, (sh) => {
    $('[data-close]', sh).onclick = closeSheet;
    $('#pasteClip', sh).onclick = async () => {
      try { const t = await navigator.clipboard.readText(); if (t) $('#pasteTxt', sh).value = t; else toast('Clipboard kosong'); }
      catch (e) { toast('Tekan lama kolom teks lalu pilih Tempel'); $('#pasteTxt', sh).focus(); }
    };
    $('#pasteGo', sh).onclick = () => {
      const f = parseProductText($('#pasteTxt', sh).value, { brands, categories: categories() });
      const set = (sel, v) => { const el = $(sel); if (!el || v == null || v === '') return 0; el.value = v; el.classList.add('autofilled'); setTimeout(() => el.classList.remove('autofilled'), 2500); return 1; };
      let n = 0;
      n += set('#pName', f.name); n += set('#pBrand', f.brand); n += set('#pDesc', f.description);
      n += set('#pWeight', f.weight); n += set('#pSell', f.sellPrice);
      if (f.category) { if (![...$('#pCat').options].some((o) => o.value === f.category)) $('#pCat').insertAdjacentHTML('beforeend', `<option>${esc(f.category)}</option>`); n += set('#pCat', f.category); }
      if ($('#pBuy')) { n += set('#pBuy', f.buyPrice); if (f.buyCur && [...$('#pCur').options].some((o) => o.value === f.buyCur)) { $('#pCur').value = f.buyCur; ensureRate(f.buyCur).then(help); } }
      formatMoneyInputs(view); help();
      closeSheet();
      FORM_DIRTY = true; saveDraft();
      $('.page-title').textContent = $('#pName').value || 'Produk baru';
      toast(n ? `${n} kolom terisi otomatis — cek lagi sebelum simpan` : 'Tidak ada yang bisa dibaca — isi manual ya');
    };
    setTimeout(() => $('#pasteTxt', sh).focus(), 100);
  });
  $('#pBuy').oninput = help;
  $('#pCur').onchange = async () => { await ensureRate($('#pCur').value); help(); };
  $('#pCalc').onclick = () => {
    const cur = $('#pCur').value; const r = rateOf(cur);
    if (!num($('#pBuy').value)) return toast('Isi harga beli dulu');
    if (!r) return toast('Kurs belum ada');
    const cfg = evCfg(pEv());
    const c = calcSell({ buy: $('#pBuy').value, rate: r, weightG: $('#pWeight').value, fee: cfg.fee, shipPerKg: cfg.shipPerKg, rounding: cfg.rounding });
    $('#pSell').value = c.sell; toast(`Harga jual ${fmtIDR(c.sell)}`);
  };
  $('#pSave').onclick = async () => {
    const name = $('#pName').value.trim(); if (!name) return toast('Nama produk wajib diisi');
    Object.assign(p, { name, brand: $('#pBrand').value.trim(), weight: $('#pWeight').value, description: $('#pDesc').value.trim(), buyPrice: $('#pBuy').value, buyCur: $('#pCur').value, sellPrice: $('#pSell').value, note: $('#pNote').value, published: $('#pPub').checked,
      category: $('#pCat').value, badge: $('#pBadge').value, featured: $('#pFeat').checked, photo: p.photos[0] || '', photos: p.photos.slice(0, MAX_PHOTOS) });
    await saveRow('products', p);
    Draft.del(dKey); FORM_DIRTY = false;
    toast('Produk disimpan ✓'); location.hash = '#/produk';
  };
  const po = $('#pOrder');
  if (po) po.onclick = () => { viewOrderForm.openPicker = true; location.hash = '#/pesanan/baru'; };
  const psh = $('#pShare');
  if (psh) psh.onclick = () => shareProduct({ ...p, ...readForm() }, viewProducts.ev);
  const pd = $('#pDel');
  if (pd) pd.onclick = async () => { if (!(await confirmSheet(`Hapus produk "${p.name}"?`, 'Hapus'))) return; await removeRow('products', p); Draft.del(dKey); FORM_DIRTY = false; toast('Produk dihapus'); location.hash = '#/produk'; };
}

/* ================= Views: Customer ================= */
async function viewCustomers() {
  setTab('customer');
  const [customers, orders, pm] = await Promise.all([DB.all('customers'), DB.all('orders'), paidMap()]);
  const q = (viewCustomers.q || '').toLowerCase().trim();
  const qd = q.replace(/\D/g, '');
  const stat = {};
  orders.filter((o) => !['batal', 'menunggu'].includes(o.status)).forEach((o) => { const t = orderTotals(o, pm[o.id]); const s = stat[o.customerId] ||= { n: 0, due: 0 }; s.n++; s.due += t.due; });
  const list = customers.filter((c) => !q || (c.name + ' ' + (c.city || '')).toLowerCase().includes(q) || (qd.length >= 3 && (c.phone || '').includes(qd))).sort((a, b) => a.name.localeCompare(b.name));
  view.innerHTML = `
    <p class="eyebrow">Pelanggan</p>
    <h1 class="page-title">Customer</h1>
    <div class="search"><input class="input" id="cq" placeholder="Cari nama, nomor, kota…" value="${esc(viewCustomers.q || '')}"></div>
    ${list.length ? list.map((c) => { const s = stat[c.id] || { n: 0, due: 0 }; return `
      <a class="list-item" href="#/customer/${c.id}">
        <div class="avatar">${esc(c.name.slice(0, 1).toUpperCase())}</div>
        <div style="flex:1;min-width:0"><div class="title">${esc(c.name)}</div>
          <div class="sub">${esc(fmtPhone(c.phone) || '—')}${c.city ? ' · ' + esc(c.city) : ''} · ${s.n} pesanan</div></div>
        ${s.due > 0 && !isShopper() ? `<span class="badge pay-belum">${fmtIDR(s.due)}</span>` : ''}</a>`; }).join('')
    : `<div class="empty"><div class="big">👥</div>Belum ada customer.</div>`}
    ${canSell() ? '<button class="fab" aria-label="Customer baru" id="addC">+</button>' : ''}`;
  const ac = $('#addC'); if (ac) ac.onclick = () => customerSheet(null, () => viewCustomers());
  const qi = $('#cq');
  qi.oninput = () => { viewCustomers.q = qi.value; clearTimeout(viewCustomers._t); viewCustomers._t = setTimeout(async () => { await viewCustomers(); const n = $('#cq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
}

function customerSheet(c, onSaved, prefill = {}) {
  const isNew = !c;
  c = c ? { ...c } : { id: 'c_' + uid(), name: prefill.name || '', phone: prefill.phone || '', city: '', address: '', note: '', createdAt: Date.now() };
  openSheet(`<h3>${isNew ? 'Customer baru' : 'Ubah customer'}</h3>
    <div class="field"><label class="req">Nama</label><input class="input" id="sName" value="${esc(c.name)}"></div>
    <div class="field"><label>No. WhatsApp</label><input class="input" id="sPhone" inputmode="tel" value="${esc(c.phone ? fmtPhone(c.phone) : '')}" placeholder="08xx / +62xx"></div>
    <div class="field"><label>Kota</label><input class="input" id="sCity" value="${esc(c.city)}"></div>
    <div class="field"><label>Alamat kirim</label><textarea class="input" id="sAddr">${esc(c.address)}</textarea></div>
    <div class="btn-col"><button class="btn primary" id="sSave">Simpan</button><button class="btn ghost" data-close>Batal</button></div>`, (s) => {
    $('[data-close]', s).onclick = closeSheet;
    $('#sSave', s).onclick = async () => {
      const name = $('#sName', s).value.trim(); if (!name) return toast('Nama wajib diisi');
      const phone = normPhone($('#sPhone', s).value);
      const city = $('#sCity', s).value.trim(); const address = $('#sAddr', s).value.trim();
      if (phone) {
        const dup = (await DB.all('customers')).find((x) => x.phone === phone && x.id !== c.id);
        if (dup) {
          if (await confirmSheet(`Nomor ini sudah terdaftar atas nama ${dup.name}`, `Pakai customer ${dup.name}`, false, 'Satu nomor WhatsApp = satu customer, supaya riwayat dan tagihan tidak terpecah.')) { onSaved && onSaved(dup); }
          return;
        }
      }
      Object.assign(c, { name, phone, city, address });
      await saveRow('customers', c); closeSheet(); toast('Customer disimpan ✓'); onSaved && onSaved(c);
    };
  });
}

async function viewCustomerDetail(id) {
  setTab('customer');
  const c = await DB.get('customers', id);
  if (!c) { location.hash = '#/customer'; return; }
  const [all, pm] = await Promise.all([DB.all('orders'), paidMap()]);
  const orders = all.filter((o) => o.customerId === id).sort((a, b) => b.createdAt - a.createdAt);
  let total = 0, due = 0;
  orders.filter((o) => !['batal', 'menunggu'].includes(o.status)).forEach((o) => { const t = orderTotals(o, pm[o.id]); total += t.total; due += t.due; });
  view.innerHTML = `
    <button class="back" onclick="location.hash='#/customer'">‹ Customer</button>
    <p class="eyebrow">Customer</p>
    <h1 class="page-title">${esc(c.name)}</h1>
    <section class="card">
      <div class="kv"><span>WhatsApp</span><span>${esc(fmtPhone(c.phone) || '—')}</span></div>
      <div class="kv"><span>Kota</span><span>${esc(c.city || '—')}</span></div>
      <div class="kv"><span>Alamat</span><span style="white-space:pre-wrap">${esc(c.address || '—')}</span></div>
      ${isShopper() ? '' : `<div class="kv"><span>Total belanja</span><span>${fmtIDR(total)}</span></div>
      <div class="kv"><span>Belum dibayar</span><span>${fmtIDR(due)}</span></div>`}
    </section>
    <div class="btn-col" style="margin-bottom:18px">
      ${c.phone ? `<button class="btn wa" id="chat">Chat WhatsApp</button>` : ''}
      ${canSell() ? `<button class="btn primary" id="newO">+ Pesanan untuk ${esc(c.name)}</button>
      <div class="two"><button class="btn" id="edit">Ubah</button>${isOwner() ? '<button class="btn danger" id="del">Hapus</button>' : ''}</div>` : ''}
    </div>
    <h2 style="margin-bottom:10px">Riwayat pesanan</h2>
    ${orders.map((o) => { const t = orderTotals(o, pm[o.id]); return `<a class="list-item" href="#/pesanan/${o.id}">
      <div style="flex:1"><div class="title">#${esc(o.code)}</div><div class="sub">${fmtDate(o.createdAt)} · ${t.qty} barang</div>
      <div style="margin-top:6px"><span class="badge st-${o.status}">${statusLabel(o.status)}</span> <span class="badge src-${o.source || 'admin'}">${SOURCES[o.source] || 'Admin'}</span></div></div>
      <div class="amount">${fmtIDR(t.total)}</div></a>`; }).join('') || '<div class="empty">Belum ada pesanan.</div>'}`;
  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
  on('#chat', () => openWA(c.phone, `Halo Kak ${c.name} 👋`));
  on('#newO', () => { viewOrderForm.presetCustomer = c.id; location.hash = '#/pesanan/baru'; });
  on('#edit', () => customerSheet(c, () => viewCustomerDetail(id)));
  on('#del', async () => {
    if (orders.length) return toast('Customer masih punya pesanan — hapus pesanannya dulu');
    if (!(await confirmSheet(`Hapus customer ${c.name}?`, 'Hapus'))) return;
    await removeRow('customers', c); toast('Customer dihapus'); location.hash = '#/customer';
  });
}

/* ================= Views: Saya (akun, sinkron, pengaturan) ================= */
/* ================= Flyer promo / seasonal (popup di web buyer) ================= */
const toLocalDT = (iso) => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const fromLocalDT = (v) => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? '' : d.toISOString(); };
const fmtDT = (iso) => { const d = new Date(iso); return isNaN(d) ? '-' : d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\./g, ':'); };
function promoState(pr) {
  if (!pr || !pr.image) return ['Belum ada flyer', 'muted'];
  if (pr.active === false) return ['Nonaktif', 'muted'];
  const now = Date.now(), s = pr.start ? Date.parse(pr.start) : 0, e = pr.end ? Date.parse(pr.end) : Infinity;
  if (now < s) return ['Terjadwal · mulai ' + fmtDT(pr.start), 'warn'];
  if (now > e) return ['Sudah berakhir', 'muted'];
  return ['🟢 Sedang tayang di web', 'ok'];
}
async function viewPromo() {
  setTab('saya');
  if (!isOwner()) { toast('Hanya owner yang bisa mengatur flyer promo'); location.replace('#/saya'); return; }
  const today = new Date(); const at = (h, m = 0) => { const d = new Date(today); d.setHours(h, m, 0, 0); return d.toISOString(); };
  let pr = { image: '', title: '', start: at(10), end: at(22), cta: 'Join WAG', link: '', active: true, ...(S.promo || {}) };
  const draft = Draft.get('promo');
  if (draft && draft.pr) pr = { ...pr, ...draft.pr };
  if (pr.image && !photoCache.get(pr.image)) { const ph = await DB.get('photos', pr.image); if (ph && ph.data) photoCache.set(pr.image, ph.data); }
  const [stTxt, stCls] = promoState(S.promo);
  view.innerHTML = `
    <button class="back" onclick="location.hash='#/saya'">‹ Saya</button>
    <p class="eyebrow">Web buyer</p>
    <h1 class="page-title">Flyer promo</h1>
    <p class="page-sub">Flyer muncul sebagai popup saat buyer pertama kali membuka web katalog, hanya selama jadwal tayang.</p>
    ${draft ? `<div class="alert warn" style="display:flex;align-items:center;gap:10px;justify-content:space-between"><span>📝 Isian yang belum disimpan dipulihkan.</span><button class="btn sm" type="button" id="prDrop">Buang</button></div>` : ''}
    <div class="alert ${stCls === 'ok' ? 'ok' : stCls === 'warn' ? 'warn' : 'info'}"><b>Status saat ini:</b> ${esc(stTxt)}${S.promo && S.promo.image ? `<div class="small">${esc(S.promo.title || 'Flyer')} · ${esc(fmtDT(S.promo.start))} – ${esc(fmtDT(S.promo.end))}</div>` : ''}</div>
    <section class="card">
      <h2>Flyer / poster</h2>
      <div class="photos" id="prImg"></div>
      <div class="help">Pakai gambar portrait (mis. 1080×1350 atau 1080×1920). Teks di flyer tetap tajam karena disimpan resolusi tinggi.</div>
      <div class="field" style="margin-top:12px"><label>Nama promo</label><input class="input" id="prTitle" value="${esc(pr.title)}" placeholder="mis. Promo 10.10 — Diskon 10%"></div>
    </section>
    <section class="card">
      <h2>Jadwal tayang</h2>
      <div class="field"><label>Mulai</label><input class="input" type="datetime-local" id="prStart" value="${esc(toLocalDT(pr.start))}"></div>
      <div class="field"><label>Selesai</label><input class="input" type="datetime-local" id="prEnd" value="${esc(toLocalDT(pr.end))}"></div>
      <div class="chips" style="flex-wrap:wrap"><button type="button" class="chip" data-pr-preset="today">Hari ini 10:00–22:00</button><button type="button" class="chip" data-pr-preset="3d">3 hari dari sekarang</button><button type="button" class="chip" data-pr-preset="7d">7 hari dari sekarang</button></div>
      <div class="toggle-row" style="margin-top:8px"><span>Aktifkan flyer</span><label class="switch"><input type="checkbox" id="prActive" ${pr.active !== false ? 'checked' : ''}><span></span></label></div>
    </section>
    <section class="card">
      <h2>Tombol di popup</h2>
      <div class="field"><label>Teks tombol</label><input class="input" id="prCta" value="${esc(pr.cta)}" placeholder="mis. Join WAG"></div>
      <div class="field"><label>Link tombol</label><input class="input" id="prLink" inputmode="url" value="${esc(pr.link)}" placeholder="https://chat.whatsapp.com/…"></div>
      <div class="help">Kosongkan link bila popup cukup menampilkan flyer saja.</div>
    </section>
    <div class="btn-col" style="margin-bottom:16px">
      <button class="btn primary" id="prSave">Simpan & tayangkan</button>
      ${S.promo && S.promo.image ? '<button class="btn danger" id="prOff">Hentikan flyer sekarang</button>' : ''}
    </div>`;
  const read = () => ({ image: pr.image, title: $('#prTitle').value.trim(), start: fromLocalDT($('#prStart').value), end: fromLocalDT($('#prEnd').value), cta: $('#prCta').value.trim(), link: $('#prLink').value.trim(), active: $('#prActive').checked });
  const saveDraft = () => { clearTimeout(saveDraft._t); saveDraft._t = setTimeout(() => { if ($('#prTitle')) Draft.set('promo', { pr: read() }); }, 250); };
  const drawImg = async () => { $('#prImg').innerHTML = pr.image ? `<div class="photo" style="width:160px;height:auto;aspect-ratio:auto"><img data-pid="${esc(pr.image)}" data-zoom alt="" style="width:100%;height:auto;object-fit:contain"><button type="button" data-rm-photo="1" aria-label="Hapus">✕</button></div>` : photoAdd('flyer', 'Galeri'); await hydratePhotos($('#prImg')); };
  await drawImg();
  view.querySelectorAll('section.card').forEach((sec) => { sec.addEventListener('input', () => { FORM_DIRTY = true; saveDraft(); }); sec.addEventListener('change', () => { FORM_DIRTY = true; saveDraft(); }); });
  if (draft) FORM_DIRTY = true;
  const dd = $('#prDrop'); if (dd) dd.onclick = () => { Draft.del('promo'); FORM_DIRTY = false; route(); };
  $('#prImg').onchange = async (ev) => {
    const f = ev.target.files && ev.target.files[0]; if (!f) return;
    FORM_DIRTY = true;
    try { const ids = await savePhotos([f], { max: 1600, q: 0.86 }); pr.image = ids[0]; await drawImg(); saveDraft(); toast('Flyer ditambahkan — tekan Simpan'); }
    catch (e) { toast('Gambar gagal dibaca: ' + (e.message || e), 4000); }
  };
  $('#prImg').addEventListener('click', (ev) => { if (ev.target.closest('[data-rm-photo]')) { ev.preventDefault(); pr.image = ''; drawImg(); saveDraft(); } });
  $$('[data-pr-preset]').forEach((b) => b.onclick = () => {
    const now = new Date(); let s, e;
    if (b.dataset.prPreset === 'today') { s = new Date(now); s.setHours(10, 0, 0, 0); e = new Date(now); e.setHours(22, 0, 0, 0); }
    else { s = now; e = new Date(now.getTime() + (b.dataset.prPreset === '3d' ? 3 : 7) * 864e5); }
    $('#prStart').value = toLocalDT(s.toISOString()); $('#prEnd').value = toLocalDT(e.toISOString()); FORM_DIRTY = true; saveDraft();
  });
  $('#prSave').onclick = async () => {
    const v = read();
    if (!v.image) return toast('Upload flyer dulu');
    if (!v.start || !v.end) return toast('Isi jadwal mulai & selesai');
    if (Date.parse(v.end) <= Date.parse(v.start)) return toast('Jam selesai harus setelah jam mulai');
    if (v.link && !/^https?:\/\//i.test(v.link)) v.link = 'https://' + v.link;
    S.promo = { ...v, id: (S.promo && S.promo.image === v.image && S.promo.id) || 'pr_' + uid(), updatedAt: Date.now() };
    await saveShared(); Draft.del('promo'); FORM_DIRTY = false;
    toast(promoState(S.promo)[0].replace('🟢 ', '') + ' ✓', 3000); viewPromo();
  };
  const off = $('#prOff'); if (off) off.onclick = async () => {
    if (!(await confirmSheet('Hentikan flyer promo sekarang?', 'Hentikan', true, 'Popup tidak akan muncul lagi di web buyer.'))) return;
    S.promo = { ...S.promo, active: false, updatedAt: Date.now() }; await saveShared(); Draft.del('promo'); FORM_DIRTY = false; toast('Flyer dihentikan'); viewPromo();
  };
}

async function viewSettings() {
  setTab('saya');
  const admins = (await DB.all('admins')).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const ops = await DB.all('outbox');
  const failed = ops.filter((o) => o.failed);
  const pendingAdmins = admins.filter((a) => a.role === 'pending').length;
  const off = !navigator.onLine || !Sync.online;
  view.innerHTML = `
    <p class="eyebrow">Akun & pengaturan</p>
    <h1 class="page-title">Saya</h1>
    <section class="card">
      <div class="row"><div class="avatar">${esc((ME.name || '?').slice(0, 1).toUpperCase())}</div>
        <div style="flex:1;min-width:0"><div class="title"><b>${esc(ME.name)}</b></div><div class="sub muted small" style="word-break:break-all">${esc(ME.email || '')} · ${esc(roleLabel(ME.role))}</div></div>
        <button class="btn sm" id="logout">Keluar</button></div>
    </section>

    <section class="card">
      <h2>Sinkronisasi</h2>
      <div class="kv"><span>Status</span><span>${off ? 'Offline — perubahan disimpan di HP' : 'Online'}${Sync.realtime === 'on' ? ' · realtime' : ''}</span></div>
      <div class="kv"><span>Terakhir sinkron</span><span>${fmtAgo(Sync.lastSync)}</span></div>
      <div class="kv"><span>Menunggu dikirim</span><span>${ops.length - failed.length}</span></div>
      ${failed.length ? `<div class="alert err" style="margin-top:12px"><b>${failed.length} perubahan gagal dikirim</b>${failed.slice(0, 5).map((f) => `<div class="small">• ${esc(f.table)} ${esc(f.id)}: ${esc(f.error)}</div>`).join('')}</div>
        <div class="two"><button class="btn" id="retryFailed">Coba lagi</button><button class="btn danger" id="dropFailed">Buang</button></div>` : ''}
      ${Sync.schemaWarn ? `<div class="alert warn" style="margin-top:12px"><b>Database perlu diperbarui</b><div class="small">Owner: jalankan ulang file <b>supabase/schema.sql</b> di Supabase SQL Editor (kolom <code>${esc(Sync.schemaWarn)}</code> belum ada). Sementara itu data tetap tersimpan, kecuali bagian baru tersebut.</div></div>` : ''}
      ${Sync.lastError ? `<div class="alert err" style="margin-top:12px"><b>Sebagian data gagal diunduh</b><div class="small" style="word-break:break-word">${esc(Sync.lastError)}</div><div class="small" style="margin-top:4px">Kirim tangkapan layar ini ke pengelola aplikasi bila terus muncul.</div></div>` : ''}
      <div class="two" style="margin-top:12px"><button class="btn" id="syncNow">↻ Sinkron sekarang</button><button class="btn" id="syncFull">⤓ Unduh ulang semua</button></div>
    </section>

    ${isNative() ? `<section class="card">
      <h2>WhatsApp di HP ini</h2>
      <p class="hint">Dipakai untuk kirim invoice PDF langsung ke chat customer.</p>
      <select class="input" id="waPkg">${[['', 'Otomatis (WhatsApp, lalu WA Business)'], ['com.whatsapp', 'WhatsApp'], ['com.whatsapp.w4b', 'WhatsApp Business']].map(([v, l]) => `<option value="${v}" ${v === waPkg() ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </section>` : ''}

    <section class="card"><div class="card-head"><h2>Event jastip</h2><a href="#/event">${isOwner() ? 'Kelola' : 'Lihat'} →</a></div>
      ${EVENTS.length ? EVENTS.filter((e) => e.status !== 'done').map((e) => `<div class="kv"><span>${esc(evLabel(e))}</span><span>${esc(evStatusLabel(e.status))}${e.id === curEv()?.id ? ' · <b style="color:var(--accent)">aktif</b>' : ''}</span></div>`).join('') : '<p class="muted">Belum ada event.</p>'}
      <button class="btn" id="pickEv" style="margin-top:12px">Ganti event aktif</button>
    </section>

    ${isOwner() ? `<section class="card"><div class="card-head"><h2>🎁 Flyer promo web</h2><a href="#/promo">Atur →</a></div>
      <p class="hint" style="margin-bottom:6px">Popup flyer seasonal saat buyer membuka web katalog.</p>
      <div class="kv"><span>Status</span><span>${esc(promoState(S.promo)[0])}</span></div></section>` : ''}

    ${webBase() ? `<section class="card"><h2>Web untuk buyer</h2>
      <p class="hint">Katalog + keranjang. Pesanan dari web masuk ke tab Pesanan sebagai <b>Masuk</b>.</p>
      <div class="kv"><span>Link</span><span class="small" style="word-break:break-all">${esc(webBase())}</span></div>
      <button class="btn" id="shareWeb" style="margin-top:12px">Bagikan link katalog</button></section>` : ''}

    ${isOwner() ? `
    <section class="card">
      <h2>Kelola admin ${pendingAdmins ? `<span class="badge st-menunggu">${pendingAdmins} baru</span>` : ''}</h2>
      <p class="hint">Admin baru mendaftar dari aplikasi (tombol "Admin baru? Daftar di sini"), lalu Anda beri peran di sini.</p>
      ${admins.map((a) => `<div class="pay-row"><div style="min-width:0"><b>${esc(a.name)}</b>${a.id === ME.id ? ' (Anda)' : ''}<div class="muted small" style="word-break:break-all">${esc(a.email || '')}</div></div>
        <select class="input" data-role="${a.id}" style="width:auto;min-height:44px;padding:8px 36px 8px 12px" ${a.id === ME.id ? 'disabled' : ''}>${ROLES.map(([k, l]) => `<option value="${k}" ${k === a.role ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('')}
      <button class="btn ghost" id="viewLog" style="margin-top:12px">📜 Lihat log aktivitas</button>
    </section>

    <section class="card">
      <h2>Profil usaha</h2>
      <div class="field"><label>Nama usaha</label><input class="input" id="sBiz" value="${esc(S.business)}"></div>
      <div class="field"><label>No. WhatsApp usaha (penerima order web)</label><input class="input" id="sWa" inputmode="tel" value="${esc(S.ownerWa ? fmtPhone(S.ownerWa) : '')}"></div>
      <div class="field"><label>Kota pengirim (untuk label pengiriman)</label><input class="input" id="sCity" value="${esc(S.senderCity || '')}" placeholder="mis. KAB. TANGERANG" autocapitalize="characters"></div>
      <div class="field"><label>Link web buyer</label><input class="input" id="sWeb" value="${esc(S.webUrl)}"></div>
    </section>

    <section class="card">
      <h2>Rekening pembayaran</h2>
      <p class="hint">Tampil di invoice PDF dan nota WhatsApp (variabel {rekening}). Maksimal 3 rekening / e-wallet.</p>

      <div id="bankRows"></div>
      <button class="btn sm" type="button" id="bankAdd" style="margin-bottom:12px">+ Tambah rekening</button>
      <div class="field"><label>Gambar QRIS (opsional)</label><div class="photos" id="qrisPh"></div>
        <div class="help">Upload foto/screenshot QRIS toko (GoBiz, DANA Bisnis, bank, dll). Tampil di invoice PDF di samping rekening. Pastikan QR terlihat utuh & tajam.</div></div>
      <div class="field" style="margin-bottom:0"><label>Catatan pembayaran (opsional)</label><textarea class="input" id="sInv" rows="2" placeholder="mis. Kirim bukti transfer via WhatsApp ya kak">${esc(S.invoiceNote || '')}</textarea></div>
    </section>

    <section class="card">
      <h2>Kategori produk</h2>
      <p class="hint">Satu baris satu kategori: emoji lalu nama. Dipakai di aplikasi & web buyer.</p>
      <textarea class="input" id="sCats" style="min-height:220px">${esc(categories().map((c) => `${c.icon} ${c.name}`).join('\n'))}</textarea>
    </section>

    <section class="card">
      <h2>Template nota WhatsApp</h2>
      <p class="hint">Kode: {nama} {kode} {trip} {event} {rincian} {subtotal} {ongkir} {diskon} {total} {dibayar} {sisa} {status} {lacak} {katalog} {usaha} {rekening}</p>
      <textarea class="input" id="sTpl" style="min-height:240px">${esc(S.template)}</textarea>
      <button class="btn ghost" id="sTplReset" style="margin-top:8px">Kembalikan ke template bawaan</button>
    </section>
    <button class="btn primary" id="sSave" style="margin-bottom:16px">Simpan pengaturan (untuk semua admin)</button>`
    : `<section class="card"><h2>Pengaturan usaha</h2>
      <div class="kv"><span>Usaha</span><span>${esc(S.business)}</span></div>
      <div class="kv"><span>Event aktif di HP ini</span><span>${esc(evLabel(curEv()))}</span></div>
      <p class="help">Diatur oleh owner.</p></section>`}

    <section class="card">
      <h2>Kurs</h2>
      ${CURRENCIES.filter(([c]) => c !== 'IDR' && (lockedRate(c) || L.rates[c])).map(([c]) => `<div class="kv"><span>1 ${c}</span><span>${fmtIDR(rateOf(c))} <span class="muted small">· ${lockedRate(c) ? '🔒 dikunci owner' : fmtAgo(L.rates[c].at)}</span></span></div>`).join('') || '<p class="muted">Belum ada — buka Kalkulator di Beranda.</p>'}
    </section>

    ${isShopper() ? '' : `<section class="card">
      <h2>Ekspor data</h2>
      <p class="hint">Data utama tersimpan di server (Supabase). Ekspor ini untuk laporan atau cadangan tambahan.</p>
      <div class="btn-col">
        <button class="btn" id="bCsv">Ekspor rekap pesanan (.csv)</button>
        <button class="btn" id="bExport">Ekspor cadangan (.json)</button>
      </div>
    </section>`}
    <p class="muted small center">KuyTitip v4 · Supabase · kurs: open.er-api.com / Frankfurter</p>`;

  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
  on('#logout', logout);
  on('#pickEv', pickEventSheet);
  on('#syncNow', async () => { toast('Menyinkronkan…'); await Sync.flush(); try { await Sync.pull(); toast('Sinkron selesai ✓'); } catch (e) { toast('Gagal: ' + (e.message || e)); } viewSettings(); });
  const wp = $('#waPkg'); if (wp) wp.onchange = () => { try { localStorage.setItem('kt-wa-pkg', wp.value); } catch (e) { /* abaikan */ } FORM_DIRTY = false; toast('Disimpan untuk HP ini ✓'); };
  on('#syncFull', async () => {
    toast('Mengunduh ulang semua data…');
    await Sync.flush();
    try { await Sync.pull({ full: true }); await loadEvents(); renderChrome(); onDataChanged('*'); toast(Sync.lastError ? 'Selesai, ada bagian yang gagal' : 'Data sudah terbaru ✓'); }
    catch (e) { toast('Gagal: ' + (e.message || e), 4000); }
    viewSettings();
  });
  on('#retryFailed', async () => { for (const f of failed) { delete f.failed; delete f.error; await DB.put('outbox', f); } await Sync.flush(); viewSettings(); });
  on('#dropFailed', async () => {
    if (!(await confirmSheet('Buang perubahan yang gagal?', 'Buang', true, 'Data di HP akan diganti dengan versi server.'))) return;
    await DB.delMany('outbox', failed.map((f) => f.seq)); await kvPut('lastPull', {});
    await Sync.pull({ full: true }).catch(() => {}); viewSettings();
  });
  on('#shareWeb', () => shareText('Katalog ' + S.business, `Katalog jastip ${S.business}:\n${webBase()}`));
  on('#bCsv', exportCSV);
  on('#bExport', exportBackup);
  if (!isOwner()) return;
  $$('[data-role]').forEach((sel) => sel.onchange = async () => {
    const a = admins.find((x) => x.id === sel.dataset.role);
    if (sel.value === 'owner' && !(await confirmSheet(`Jadikan ${a.name} owner?`, 'Ya, jadikan owner', false, 'Owner punya akses penuh termasuk menghapus data dan mengelola admin.'))) { sel.value = a.role; return; }
    a.role = sel.value; await DB.put('admins', a);
    await Sync.enqueue({ table: 'admins', kind: 'update', id: a.id, patch: { role: a.role } });
    toast(`${a.name}: ${roleLabel(a.role)}`);
  });
  on('#viewLog', showLog);
  const bankRow = (b = {}) => `<div class="bank-row">
      <div class="two"><div class="field"><label>Bank / e-wallet</label><input class="input" data-b="bank" data-suggest="banks" autocomplete="off" value="${esc(b.bank || '')}" placeholder="BCA"></div>
        <div class="field"><label>No. rekening</label><input class="input" data-b="number" inputmode="numeric" value="${esc(b.number || '')}" placeholder="1234567890"></div></div>
      <div class="row" style="gap:8px;align-items:flex-end"><div class="field grow" style="margin-bottom:0"><label>Atas nama</label><input class="input" data-b="name" value="${esc(b.name || '')}" placeholder="Nama pemilik rekening"></div>
        <button class="btn sm danger" type="button" data-bank-rm aria-label="Hapus rekening">✕</button></div></div>`;
  const br = $('#bankRows');
  if (br) {
    const draw = (list) => { br.innerHTML = list.map(bankRow).join(''); $('#bankAdd').hidden = list.length >= 3; };
    draw((S.banks && S.banks.length) ? S.banks : [{}]);
    $('#bankAdd').onclick = () => { const l = readBanks(true); if (l.length < 3) { l.push({}); draw(l); } };
    br.onclick = (e) => { const rm = e.target.closest('[data-bank-rm]'); if (!rm) return; rm.closest('.bank-row').remove(); if (!$('.bank-row', br)) draw([{}]); $('#bankAdd').hidden = false; FORM_DIRTY = true; };
  }
  let qris = S.qris || '';
  const qp = $('#qrisPh');
  if (qp) {
    const drawQ = async () => { qp.innerHTML = qris ? `<div class="photo" style="width:150px;height:auto;aspect-ratio:auto"><img data-pid="${esc(qris)}" data-zoom alt="QRIS" style="width:100%;height:auto;object-fit:contain"><button type="button" data-rm-photo="1" aria-label="Hapus QRIS">✕</button></div>` : photoAdd('qris', 'Galeri'); await hydratePhotos(qp); };
    await drawQ();
    qp.onchange = async (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; FORM_DIRTY = true; qris = (await savePhotos([f], { max: 1400, q: 0.92 }))[0]; await drawQ(); toast('QRIS ditambahkan — tekan Simpan pengaturan'); };
    qp.addEventListener('click', (e) => { if (e.target.closest('[data-rm-photo]')) { e.preventDefault(); qris = ''; FORM_DIRTY = true; drawQ(); } });
  }
  on('#sTplReset', () => { $('#sTpl').value = DEFAULT_TEMPLATE; });
  on('#sSave', async () => {
    Object.assign(S, {
      business: $('#sBiz').value.trim() || 'KuyTitip', ownerWa: normPhone($('#sWa').value),
      webUrl: $('#sWeb').value.trim(), senderCity: $('#sCity').value.trim(), invoiceNote: $('#sInv').value.trim(), banks: readBanks(), qris, template: $('#sTpl').value || DEFAULT_TEMPLATE,
      categories: $('#sCats').value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const m = l.match(/^(\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Extended_Pictographic}]*)\s*(.+)$/u);
        return m ? { icon: m[1], name: m[2].trim() } : { icon: '🛍️', name: l };
      }),
    });
    await saveShared(); toast('Pengaturan disimpan untuk semua admin ✓');
  });
}

async function showLog() {
  openSheet('<h3>Log aktivitas</h3><div class="pick" id="logList"><p class="muted">Memuat…</p></div><button class="btn ghost" data-close>Tutup</button>', async (s) => {
    $('[data-close]', s).onclick = closeSheet;
    try {
      const { data, error } = await supa.from('activity_log').select('*').order('at', { ascending: false }).limit(150);
      if (error) throw error;
      $('#logList', s).innerHTML = data.map((l) => `<div class="log-row"><b>${esc(l.admin_name || '—')}</b> · ${esc(l.action)} <b>${esc(l.ref_label || '')}</b>${l.detail ? ` · ${esc(l.detail)}` : ''}<div class="muted small">${fmtDateTime(Date.parse(l.at))}</div></div>`).join('') || '<p class="muted">Belum ada aktivitas.</p>';
    } catch (e) { $('#logList', s).innerHTML = `<p class="muted">Butuh internet untuk melihat log. (${esc(e.message || e)})</p>`; }
  });
}

/* ================= Invoice PDF ================= */
let _jspdf;
function loadJsPDF() {
  if (window.jspdf) return Promise.resolve(window.jspdf);
  return _jspdf ||= new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = 'vendor/jspdf.umd.min.js';
    sc.onload = () => res(window.jspdf); sc.onerror = () => { _jspdf = null; rej(new Error('Modul PDF gagal dimuat')); };
    document.head.appendChild(sc);
  });
}
async function imgDataUrl(src) {
  try { const b = await (await fetch(src)).blob(); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(''); fr.readAsDataURL(b); }); } catch (e) { return ''; }
}
const nfmt = (n) => Math.round(num(n)).toLocaleString('id-ID');
// foto barang → JPEG kecil persegi untuk PDF (lokal dulu, lalu server)
async function pdfThumb(id, size = 240, ratio = 1) {
  if (!id) return '';
  try {
    let src = photoCache.get(id);
    if (!src && !/^https?:|^data:/.test(id)) { const ph = await DB.get('photos', id); if (ph && ph.data) src = ph.data; }
    if (!src) src = photoUrl(id);
    const blob = await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob);
    const CWp = size, CHp = Math.round(size / ratio);
    const c = document.createElement('canvas'); c.width = CWp; c.height = CHp;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, CWp, CHp);
    const k = Math.max(CWp / bmp.width, CHp / bmp.height);  // isi penuh (crop tengah)
    const w = bmp.width * k, h = bmp.height * k;
    g.drawImage(bmp, (CWp - w) / 2, (CHp - h) / 2, w, h);
    return c.toDataURL('image/jpeg', 0.78);
  } catch (e) { return ''; }
}
// gambar utuh (tanpa crop) untuk PDF — dipakai QRIS
async function pdfImage(id, maxPx = 1000) {
  if (!id) return null;
  try {
    let src = photoCache.get(id);
    if (!src && !/^https?:|^data:/.test(id)) { const ph = await DB.get('photos', id); if (ph && ph.data) src = ph.data; }
    if (!src) src = photoUrl(id);
    const bmp = await createImageBitmap(await (await fetch(src)).blob());
    const k = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/jpeg', 0.95), w: c.width, h: c.height };
  } catch (e) { return null; }
}
// font PDF standar hanya mendukung huruf Latin — buang emoji & karakter lain agar tidak jadi simbol aneh
const pdfTxt = (x) => String(x ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[^\x09\x0A\x20-\xFF\u2013\u2014\u2026\u2022]/gu, '').replace(/[ \t]+$/gm, '').trim();
async function buildInvoicePDF(o, cu, pays) {
  const { jsPDF } = await loadJsPDF();
  const paid = pays.reduce((a, p) => a + num(p.amount), 0);
  const t = orderTotals(o, paid);
  const ev = evById(o.eventId);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 14, CW = W - M * 2;
  const RED = [239, 59, 45], INK = [22, 26, 38], GREY = [110, 116, 130], LINE = [190, 196, 206];
  const HEAD = [220, 230, 242], GREEN = [207, 232, 200];
  let y = M;
  // header
  const logo = await imgDataUrl('logo.png');
  if (logo) doc.addImage(logo, 'PNG', M, y, 18, 18);
  const lx = logo ? M + 22 : M;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...INK); doc.text(pdfTxt(S.business || 'KuyTitip'), lx, y + 7);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GREY);
  doc.text('Jastip ori · langsung dari tokonya', lx, y + 12);
  if (S.ownerWa) doc.text('WhatsApp ' + fmtPhone(S.ownerWa), lx, y + 16.5);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.setTextColor(...RED); doc.text('INVOICE', W - M, y + 8, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY);
  doc.text('No. ' + o.code, W - M, y + 13.5, { align: 'right' });
  doc.text(new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), W - M, y + 18, { align: 'right' });
  y += 24;
  doc.setDrawColor(...RED); doc.setLineWidth(0.8); doc.line(M, y, W - M, y);
  y += 7;
  // info pelanggan & pesanan
  const col2 = M + CW / 2 + 4;
  const kv = (x, yy, k, v, bold) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GREY); doc.text(k, x, yy); doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(10.5); doc.setTextColor(...INK); doc.text(String(v || '-'), x + 26, yy); };
  kv(M, y, 'Nama', pdfTxt(cu?.name), true); kv(col2, y, 'No. Order', o.code, true); y += 6;
  kv(M, y, 'No. Telp', cu?.phone ? fmtPhone(cu.phone) : '-'); kv(col2, y, 'Tgl. Order', fmtDate(o.createdAt)); y += 6;
  const addr = [cu?.address, cu?.city].filter(Boolean).join(', ');
  if (addr) { const a = doc.splitTextToSize(pdfTxt(addr), CW / 2 - 30); kv(M, y, 'Alamat', a[0]); }
  kv(col2, y, 'Event', pdfTxt(ev ? `Jastip ${ev.name}` : (o.trip || '-'))); y += 9;
  // tabel barang (gaya kartu: header gradasi merah, foto, kategori, total pelunasan menonjol)
  const prodMap = Object.fromEntries((await DB.all('products')).map((x) => [x.id, x]));
  const mix = (c1, c2, k) => c1.map((v, j) => Math.round(v + (c2[j] - v) * k));
  const grad = (x, yy, w, h, r, c1, c2) => {
    doc.saveGraphicsState();
    doc.roundedRect(x, yy, w, h, r, r, null); doc.clip(); doc.discardPath();
    const n = 48;
    for (let k = 0; k < n; k++) { doc.setFillColor(...mix(c1, c2, k / (n - 1))); doc.rect(x + (w * k) / n, yy, w / n + 0.3, h, 'F'); }
    doc.restoreGraphicsState();
  };
  const R1 = [233, 57, 56], R2 = [241, 79, 112];       // merah → pink (header & kotak total)
  const P1 = [253, 228, 228], P2 = [252, 214, 222];    // pink muda (bar total)
  const SEP = [238, 236, 241], DARK = [196, 38, 46];
  const cols = [{ h: 'No.', w: 14, a: 'center' }, { h: 'Nama Item', w: 84, a: 'left' }, { h: 'Jumlah', w: 22, a: 'center' }, { h: 'Harga Satuan', w: 32, a: 'right' }, { h: 'Total Harga', w: CW - 152, a: 'right' }];
  const xs = []; cols.reduce((x, c) => { xs.push(x); return x + c.w; }, M);
  const colX = (i) => cols[i].a === 'right' ? xs[i] + cols[i].w - 3 : cols[i].a === 'center' ? xs[i] + cols[i].w / 2 : xs[i] + 3;
  const put = (txt, i, yy) => doc.text(txt, colX(i), yy, { align: cols[i].a === 'left' ? 'left' : cols[i].a });
  const tableTop = y;
  grad(M, y, CW, 10, 3, R1, R2);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
  cols.forEach((c, i) => put(c.h, i, y + 6.4));
  y += 10;
  const items = (o.items || []).filter((it) => it.name || num(it.qty));
  const thumbs = await Promise.all(items.map((it) => pdfThumb((it.photos && it.photos[0]) || it.productPhoto || prodMap[it.productId]?.photo)));
  const withPh = thumbs.some(Boolean);
  const TH = 15;  // ukuran foto (mm)
  items.forEach((it, i) => {
    const unit = itemSellIDR(it); const q = num(it.qty);
    const tx = withPh ? TH + 5 : 0;
    const cat = pdfTxt([prodMap[it.productId]?.category, it.note].filter(Boolean).join(' · '));
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.8);
    const name = doc.splitTextToSize(pdfTxt(it.name + (it.soldOut ? ' (HABIS)' : '')) || '-', cols[1].w - 4 - tx).slice(0, 3);
    const textH = name.length * 4.3 + (cat ? 4.4 : 0);
    const h = Math.max(withPh ? TH + 5 : 11, textH + 6);
    if (y + h > 262) { doc.addPage(); y = M; }
    const mid = y + h / 2;
    // nomor dalam badge
    doc.setFillColor(253, 232, 232); doc.roundedRect(xs[0] + cols[0].w / 2 - 3.3, mid - 3.3, 6.6, 6.6, 1.6, 1.6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...DARK); doc.text(String(i + 1), xs[0] + cols[0].w / 2, mid + 1.2, { align: 'center' });
    // foto
    if (withPh) {
      const ix = xs[1] + 2, iy = mid - TH / 2;
      doc.setDrawColor(...SEP); doc.setFillColor(248, 248, 250); doc.setLineWidth(0.2); doc.roundedRect(ix - 0.5, iy - 0.5, TH + 1, TH + 1, 1.8, 1.8, 'FD');
      if (thumbs[i]) doc.addImage(thumbs[i], 'JPEG', ix, iy, TH, TH);
    }
    // nama + kategori
    const nx = xs[1] + 3 + tx; let ny = mid - textH / 2 + 3.2;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.8); doc.setTextColor(...INK); doc.text(name, nx, ny);
    if (cat) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(cat, nx, ny + name.length * 4.3 + 0.2); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...INK);
    put(String(q), 2, mid + 1.2); put('Rp ' + nfmt(unit), 3, mid + 1.2);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); put(it.soldOut ? 'HABIS' : 'Rp ' + nfmt(lineNet(it)), 4, mid + (lineDisc(it) && !it.soldOut ? -0.6 : 1.2));
    if (lineDisc(it) && !it.soldOut) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(23, 145, 95); put('diskon -' + nfmt(lineDisc(it)), 4, mid + 3.6); doc.setTextColor(...INK); }
    y += h;
    doc.setDrawColor(...SEP); doc.setLineWidth(0.3); doc.line(M + 1, y, M + CW - 1, y);
  });
  // ringkasan
  const sx = xs[3];  // garis ringkasan mulai dari kolom harga satuan
  const sumRow = (label, val, bold) => {
    const h = 7.5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY);
    doc.text(label, xs[3] + cols[3].w - 3, y + 5, { align: 'right' });
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 10 : 9.5); doc.setTextColor(...INK);
    doc.text(val, M + CW - 3, y + 5, { align: 'right' });
    y += h;
    doc.setDrawColor(...SEP); doc.setLineWidth(0.3); doc.line(sx, y, M + CW - 1, y);
  };
  y += 1;
  sumRow('Sub Total', 'Rp ' + nfmt(t.subtotal), true);
  sumRow('Ongkir', t.shipping ? 'Rp ' + nfmt(t.shipping) : '-');
  if (t.totalDisc) sumRow('Total potongan diskon', '- Rp ' + nfmt(t.totalDisc));
  sumRow(pays.length > 1 ? 'Sudah dibayar' : 'DP', t.paid ? '- Rp ' + nfmt(t.paid) : '-');
  y += 2.5;
  // bar total pelunasan
  const BH = 13, BW = 48;
  grad(M, y, CW, BH, 3.5, P1, P2);
  grad(M + CW - BW, y, BW, BH, 3.5, R1, R2);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(255, 255, 255);
  doc.text('Rp ' + nfmt(t.due), M + CW - BW / 2, y + BH / 2 + 2, { align: 'center' });
  doc.setFontSize(12.5); doc.setTextColor(...DARK);
  const lx2 = M + CW - BW - 5;
  doc.text('TOTAL PELUNASAN', lx2, y + BH / 2 + 1.6, { align: 'right' });
  // ikon tas belanja
  const bw = doc.getTextWidth('TOTAL PELUNASAN');
  const ix = lx2 - bw - 9, iy = y + BH / 2 - 3;
  doc.setDrawColor(...R1); doc.setLineWidth(0.7); doc.roundedRect(ix + 1.6, iy - 1.6, 2.8, 3.4, 1.3, 1.3, 'S');
  doc.setFillColor(...R1); doc.roundedRect(ix, iy, 6, 5.4, 1, 1, 'F');
  doc.setFillColor(255, 255, 255); doc.circle(ix + 1.8, iy + 1.5, 0.35, 'F'); doc.circle(ix + 4.2, iy + 1.5, 0.35, 'F');
  y += BH;
  // bingkai tipis seluruh tabel
  doc.setDrawColor(246, 214, 214); doc.setLineWidth(0.3); doc.roundedRect(M, tableTop, CW, y - tableTop, 3.5, 3.5, 'S');
  y += 6;
  if (t.due <= 0) {
    doc.setDrawColor(23, 145, 95); doc.setTextColor(23, 145, 95); doc.setLineWidth(0.8);
    doc.roundedRect(M, y, 34, 11, 2, 2); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text('LUNAS', M + 17, y + 7.6, { align: 'center' });
    y += 17;
  }
  // riwayat pembayaran
  if (pays.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...INK); doc.text('Riwayat pembayaran', M, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY);
    pays.forEach((p) => { doc.text(pdfTxt(`${fmtDate(p.createdAt)} · ${p.method || 'Transfer'}${p.note ? ' · ' + p.note : ''}`), M, y); doc.text('Rp ' + nfmt(p.amount), M + 90, y, { align: 'right' }); y += 4.6; });
    y += 3;
  }
  const banks = (S.banks || []).filter((b) => b.number);
  const qr = S.qris ? await pdfImage(S.qris, 1000) : null;
  if (banks.length || S.invoiceNote || qr) {
    // QRIS di kolom kanan kotak pembayaran (lebar 44 mm, tinggi ikut proporsi, maks 62 mm)
    let qw = 0, qh = 0;
    if (qr) { qw = 44; qh = qw * qr.h / qr.w; if (qh > 62) { qh = 62; qw = qh * qr.w / qr.h; } }
    const textW = CW - 8 - (qr ? qw + 8 : 0);
    const note = S.invoiceNote ? doc.splitTextToSize(pdfTxt(S.invoiceNote), textW) : [];
    const h = Math.max(10 + banks.length * 10 + (note.length ? note.length * 4.6 + 2 : 0), qr ? qh + 15 : 0);
    if (y + h > 280) { doc.addPage(); y = M; }
    doc.setFillColor(253, 236, 234); doc.roundedRect(M, y, CW, h, 2, 2, 'F');
    if (qr) {
      const qx = M + CW - 4 - qw;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...RED); doc.text('Scan QRIS', qx + qw / 2, y + 6, { align: 'center' });
      doc.setFillColor(255, 255, 255); doc.rect(qx - 1, y + 8.5, qw + 2, qh + 2, 'F');
      doc.addImage(qr.data, 'JPEG', qx, y + 9.5, qw, qh);
    }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...RED); doc.text(t.due > 0 ? 'Pembayaran / pelunasan ke' : 'Info pembayaran', M + 4, y + 6);
    let yy = y + 12;
    banks.forEach((b) => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...INK);
      doc.text(pdfTxt(b.bank || 'Rekening'), M + 4, yy);
      doc.text(pdfTxt(b.number), M + 42, yy);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY);
      if (b.name) doc.text(pdfTxt('a.n. ' + b.name), M + 42, yy + 4.2);
      yy += 10;
    });
    if (!banks.length && qr) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...INK); doc.text(doc.splitTextToSize('Scan kode QRIS di samping dengan aplikasi e-wallet atau m-banking, lalu masukkan nominal sesuai tagihan.', textW), M + 4, yy); yy += 14; }
    if (note.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...INK); doc.text(note, M + 4, yy); }
    y += h + 5;
  }
  const lk = trackLink(o);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GREY);
  if (lk) { doc.text('Lacak pesanan:', M, 284); doc.setTextColor(...RED); doc.textWithLink(lk.length > 95 ? lk.slice(0, 95) + '…' : lk, M + 22, 284, { url: lk }); }
  doc.setTextColor(...GREY); doc.text(pdfTxt(`Terima kasih telah berbelanja di ${S.business || 'kami'}`), W - M, 289, { align: 'right' });
  const safe = (x) => String(x || '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-');
  return { doc, name: `Invoice-${o.code}${cu?.name ? '-' + safe(cu.name) : ''}.pdf` };
}
const waSharePlugin = () => { try { return plugin('WaShare') || (window.Capacitor && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin('WaShare') : null); } catch (e) { return null; } };
const waPkg = () => { try { return localStorage.getItem('kt-wa-pkg') || ''; } catch (e) { return ''; } };
/* ================= Label pengiriman thermal 100×150 mm (hitam-putih) ================= */
const LABEL_ICONS = {
  clip: { d: 'M9 3.5h6v3H9z M6 5.5h12v16H6z M9 11h6 M9 14.5h6 M9 18h4', stroke: true },
  user: { d: 'M12 3.5a4.2 4.2 0 1 1 0 8.4a4.2 4.2 0 1 1 0-8.4z M3.5 21.5c0-4.6 3.8-7.6 8.5-7.6s8.5 3 8.5 7.6z' },
  store: { d: 'M3 9.5l2-5.5h14l2 5.5z M4.5 10.5h15V21h-15z', cut: 'M10 21v-5.5h4V21z' },
  phone: { d: 'M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z' },
  arrow: { d: 'M3 12h17 M13.5 5.5L20 12l-6.5 6.5', stroke: true },
};
function iconPng(name, px = 96, color = '#000') {
  const ic = LABEL_ICONS[name];
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d'); g.scale(px / 24, px / 24);
  g.fillStyle = color; g.strokeStyle = color; g.lineWidth = 2; g.lineJoin = g.lineCap = 'round';
  const path = new Path2D(ic.d);
  if (ic.stroke) g.stroke(path); else g.fill(path);
  if (ic.cut) { g.globalCompositeOperation = 'destination-out'; g.fill(new Path2D(ic.cut)); }
  return c.toDataURL('image/png');
}
async function grayLogo(px = 240) {
  try {
    const bmp = await createImageBitmap(await (await fetch('logo.png')).blob());
    const c = document.createElement('canvas'); c.width = c.height = px;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, px, px); g.drawImage(bmp, 0, 0, px, px);
    const d = g.getImageData(0, 0, px, px); const a = d.data;
    for (let i = 0; i < a.length; i += 4) {   // abu-abu kontras tinggi supaya jelas di printer thermal
      let y = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2];
      y = Math.max(0, Math.min(255, (y - 128) * 1.6 + 128));
      a[i] = a[i + 1] = a[i + 2] = y;
    }
    g.putImageData(d, 0, 0); return c.toDataURL('image/png');
  } catch (e) { return ''; }
}
async function buildLabelPDF(o, cu) {
  const { jsPDF } = await loadJsPDF();
  const doc = new jsPDF({ unit: 'mm', format: [100, 150] });
  const L = 6, R = 94, W = R - L;
  const fitText = (txt, maxW, size, min = 7) => { let s2 = size; doc.setFontSize(s2); while (s2 > min && doc.getTextWidth(txt) > maxW) { s2 -= 0.5; doc.setFontSize(s2); } return s2; };
  const pill = (x, y, label, icon) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
    const w = doc.getTextWidth(label) + 13;
    doc.setFillColor(0, 0, 0); doc.roundedRect(x, y, w, 7, 1.6, 1.6, 'F');
    doc.addImage(iconPng(icon, 96, '#fff'), 'PNG', x + 1.8, y + 1.1, 4.8, 4.8);
    doc.setTextColor(255, 255, 255); doc.text(label, x + 9, y + 4.9);
    doc.setTextColor(0, 0, 0);
  };
  doc.setDrawColor(0, 0, 0); doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.6); doc.roundedRect(2.5, 2.5, 95, 145, 3, 3);
  // header: logo + nama usaha + tagline
  let y = 5.5;
  const logo = await grayLogo();
  if (logo) doc.addImage(logo, 'PNG', L, y, 16, 16);
  doc.setFont('helvetica', 'bold'); fitText(pdfTxt(S.business || 'KuyTitipIbuMami'), W - 20, 17, 11);
  doc.text(pdfTxt(S.business || 'KuyTitipIbuMami'), L + 19, y + 8.2);
  doc.setFont('helvetica', 'italic'); doc.setFontSize(9.5); doc.text('Happy Shopping & Salam Tajir', L + 19, y + 13.6);
  y = 24; doc.setLineWidth(0.4); doc.line(2.5, y, 97.5, y);
  // nomor pesanan
  y += 3; doc.setLineWidth(0.5); doc.roundedRect(L, y, W, 19, 2, 2);
  doc.addImage(iconPng('clip'), 'PNG', L + 3, y + 3.5, 12, 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.text('No. Pesanan', L + 18.5, y + 6.2);
  doc.setFont('helvetica', 'bold'); fitText(o.code, W - 22, 24, 12); doc.text(o.code, L + 18.5, y + 15.4);
  y += 22; doc.setLineWidth(0.4); doc.line(2.5, y, 97.5, y);
  // penerima & pengirim
  y += 3; const colW = W / 2 - 3, xR = L + W / 2 + 3;
  pill(L, y, 'Penerima', 'user'); pill(xR, y, 'Pengirim', 'store');
  const topCols = y + 11;
  // kiri
  let yl = topCols;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5);
  const nm = doc.splitTextToSize(pdfTxt(cu?.name || '-'), colW).slice(0, 2); doc.text(nm, L, yl); yl += nm.length * 4.8 + 1;
  doc.addImage(iconPng('phone'), 'PNG', L, yl - 3.3, 4, 4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(cu?.phone ? fmtPhone(cu.phone).replace(/^\+62/, '+62 ').replace(/(\d{3})(\d{4})(\d+)$/, '$1 $2 $3') : '-', L + 5.5, yl); yl += 5.5;
  const addr = pdfTxt(cu?.address && cu?.city && cu.address.toLowerCase().includes(cu.city.toLowerCase()) ? cu.address : [cu?.address, cu?.city].filter(Boolean).join(', '));
  let asz = 9; doc.setFontSize(asz); let al = doc.splitTextToSize(addr || 'Alamat belum diisi', colW);
  while (al.length > 8 && asz > 7) { asz -= 0.5; doc.setFontSize(asz); al = doc.splitTextToSize(addr, colW); }
  al = al.slice(0, 9); doc.text(al, L, yl); yl += al.length * asz * 0.42;
  // kanan
  let yr = topCols;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5);
  const sn = doc.splitTextToSize(pdfTxt(S.business || '-'), colW).slice(0, 2); doc.text(sn, xR, yr); yr += sn.length * 4.8 + 1;
  if (S.ownerWa) { doc.addImage(iconPng('phone'), 'PNG', xR, yr - 3.3, 4, 4); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(fmtPhone(S.ownerWa).replace(/^\+62/, '+62 ').replace(/(\d{3})(\d{4})(\d+)$/, '$1 $2 $3'), xR + 5.5, yr); yr += 5.5; }
  if (S.senderCity) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(doc.splitTextToSize(pdfTxt(S.senderCity.toUpperCase()), colW).slice(0, 2), xR, yr); yr += 5; }
  const colEnd = Math.max(yl, yr, topCols + 30) + 1;
  doc.setLineDashPattern([1, 1], 0); doc.setLineWidth(0.3); doc.line(L + W / 2, y + 1, L + W / 2, colEnd); doc.setLineDashPattern([], 0);
  y = colEnd + 2; doc.setLineWidth(0.4); doc.line(L, y, R, y);
  // kota pengirim → kota tujuan
  y += 3; const bw = 38;
  doc.setLineWidth(0.5); doc.roundedRect(L, y, bw, 13, 2, 2); doc.roundedRect(R - bw, y, bw, 13, 2, 2);
  doc.addImage(iconPng('arrow'), 'PNG', L + bw + 2.5, y + 2.5, W - 2 * bw - 5, 8);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text('Kota Pengirim', L + 2.5, y + 4.6); doc.text('Kota Tujuan', R - bw + 2.5, y + 4.6);
  doc.setFont('helvetica', 'bold');
  const kp = pdfTxt((S.senderCity || '-').toUpperCase()); fitText(kp, bw - 5, 11, 7); doc.text(kp, L + 2.5, y + 10.4);
  const kt = pdfTxt((cu?.city || '-').toUpperCase()); fitText(kt, bw - 5, 11, 7); doc.text(kt, R - bw + 2.5, y + 10.4);
  y += 16; doc.setLineWidth(0.4); doc.line(L, y, R, y);
  // tabel barang
  y += 3;
  const cols = [{ h: '#', w: 7, a: 'center' }, { h: 'Nama Produk', w: 50, a: 'left' }, { h: 'Variasi', w: 20, a: 'center' }, { h: 'Qty', w: W - 77, a: 'center' }];
  const xs = []; cols.reduce((x, c) => { xs.push(x); return x + c.w; }, L);
  const cx = (i) => cols[i].a === 'left' ? xs[i] + 2 : xs[i] + cols[i].w / 2;
  doc.setLineWidth(0.4); doc.setFillColor(235, 235, 235); doc.rect(L, y, W, 7, 'FD');
  xs.slice(1).forEach((x) => doc.line(x, y, x, y + 7));
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); cols.forEach((c, i) => doc.text(c.h, cx(i), y + 4.8, { align: c.a === 'left' ? 'left' : 'center' }));
  y += 7;
  const items = (o.items || []).filter((it) => (it.name || num(it.qty)) && !it.soldOut);
  const maxY = 141; let shown = 0;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  for (const [i, it] of items.entries()) {
    const nm2 = doc.splitTextToSize(pdfTxt(it.name) || '-', cols[1].w - 4).slice(0, 2);
    const vr = doc.splitTextToSize(pdfTxt(it.note) || '-', cols[2].w - 3).slice(0, 2);
    const h = Math.max(nm2.length, vr.length) * 3.9 + 3.2;
    if (y + h > maxY - (i < items.length - 1 ? 5 : 0)) break;
    doc.rect(L, y, W, h); xs.slice(1).forEach((x) => doc.line(x, y, x, y + h));
    doc.text(String(i + 1), cx(0), y + 4.6, { align: 'center' }); doc.text(nm2, cx(1), y + 4.6);
    doc.text(vr, cx(2), y + 4.6, { align: 'center' }); doc.setFont('helvetica', 'bold'); doc.text(String(num(it.qty)), cx(3), y + 4.6, { align: 'center' }); doc.setFont('helvetica', 'normal');
    y += h; shown++;
  }
  if (shown < items.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(8.5); doc.text(`+ ${items.length - shown} barang lainnya (lihat nota)`, L, y + 4); y += 5; }
  const totQty = items.reduce((a, it) => a + num(it.qty), 0);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
  doc.text(`Total ${totQty} pcs${evById(o.eventId) ? ' · Jastip ' + pdfTxt(evById(o.eventId).name) : ''}`, L, 145.2);
  doc.text(new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }), R, 145.2, { align: 'right' });
  const safe = (x) => String(x || '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-');
  return { doc, name: `Label-${o.code}${cu?.name ? '-' + safe(cu.name) : ''}.pdf` };
}
async function printLabel(o, cu) {
  if (!cu || !(cu.address || cu.city)) toast('Alamat customer belum lengkap — label tetap dibuat', 3000);
  let r;
  try { r = await buildLabelPDF(o, cu); } catch (e) { console.error(e); return toast('Gagal membuat label: ' + (e.message || e), 4000); }
  const Fs = plugin('Filesystem'); const Share = plugin('Share');
  if (isNative() && Fs && Share) {
    try {
      const w = await Fs.writeFile({ path: r.name, data: r.doc.output('datauristring').split(',')[1], directory: 'CACHE' });
      toast('Pilih aplikasi printer thermal Anda');
      await Share.share({ title: 'Label ' + o.code, files: [w.uri], dialogTitle: 'Cetak label pengiriman' });
    } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('Gagal membagikan: ' + (e.message || e), 4000); }
    return;
  }
  const blob = r.doc.output('blob'); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ================= Katalog PDF (2 kolom × 5 baris per halaman) ================= */
const catProductsFor = (all, evId, brand, withHidden) => all
  .filter((p) => !evId || !(p.events || []).length || p.events.includes(evId))
  .filter((p) => !brand || String(p.brand || '').trim().toUpperCase() === String(brand).trim().toUpperCase())
  .filter((p) => withHidden || p.published !== false)
  .sort((a, b) => String(a.brand || '').trim().toUpperCase().localeCompare(String(b.brand || '').trim().toUpperCase()) || num(a.sort) - num(b.sort) || (a.name || '').localeCompare(b.name || ''));
function catalogDefaults(ev, brand, prods) {
  const place = ev ? (ev.country && !/^indonesia$/i.test(ev.country) ? ev.country : ev.name || '') : '';
  const brands = [...new Set(prods.map((p) => String(p.brand || '').trim().toUpperCase()).filter(Boolean))];
  const cats = [...new Set(prods.map((p) => p.category).filter(Boolean))];
  return {
    title: (place ? 'Jastip ' + place : 'Katalog Jastip').toUpperCase(),
    sub: (brand || (brands.length === 1 ? brands[0] : brands.length && brands.length <= 3 ? brands.join(' · ') : 'Multi Brand')).toUpperCase(),
    tag: cats.length === 1 ? cats[0] + ' Collection' : cats.length && cats.length <= 3 ? cats.join(' · ') : 'Product Collection',
  };
}
function catalogSheet() {
  const st = { ev: viewProducts.ev || curEv()?.id || '', brand: viewProducts.brand || '', price: true, hidden: false, edited: {} };
  let all = [];
  openSheet(`<h3>📄 Download katalog PDF</h3>
    <p class="muted small" style="margin-top:-4px">2 kolom × 5 baris per halaman (10 produk). Lebih dari 10 produk otomatis lanjut ke halaman berikutnya.</p>
    ${EVENTS.length ? `<div class="field"><label>Event jastip</label><div id="cEvs"></div></div>` : ''}
    <div class="field"><label>Brand / toko</label><div id="cBrs"></div></div>
    <div class="field"><label>Judul</label><input class="input" id="cTitle" autocapitalize="characters"></div>
    <div class="field"><label>Subjudul (brand / nama toko)</label><input class="input" id="cSub" autocapitalize="characters"></div>
    <div class="field"><label>Keterangan kecil</label><input class="input" id="cTag"></div>
    <div class="toggle-row"><span>Tampilkan harga jual</span><label class="switch"><input type="checkbox" id="cPrice" checked><span></span></label></div>
    <div class="toggle-row"><span>Sertakan produk tersembunyi</span><label class="switch"><input type="checkbox" id="cHid"><span></span></label></div>
    <p class="muted" id="cInfo" style="margin:10px 0"></p>
    <div class="btn-col"><button class="btn primary" id="cGo">📄 Buat katalog PDF</button><button class="btn ghost" data-close>Tutup</button></div>`, async (s) => {
    $('[data-close]', s).onclick = closeSheet;
    all = await DB.all('products');
    const paint = () => {
      const evP = all.filter((p) => !st.ev || !(p.events || []).length || p.events.includes(st.ev)).filter((p) => st.hidden || p.published !== false);
      const brands = [...new Set(evP.map((p) => String(p.brand || '').trim().toUpperCase()).filter(Boolean))].sort();
      if (st.brand && !brands.includes(st.brand)) st.brand = '';
      const ce = $('#cEvs', s);
      if (ce) ce.innerHTML = `<div class="chips" style="flex-wrap:wrap">${activeEvents().map((e) => `<button type="button" class="chip ${e.id === st.ev ? 'on' : ''}" data-cev="${e.id}">${esc(evLabel(e))}</button>`).join('')}</div>`;
      $('#cBrs', s).innerHTML = `<div class="chips" style="flex-wrap:wrap">${['', ...brands].map((b) => `<button type="button" class="chip ${b === st.brand ? 'on' : ''}" data-cbr="${esc(b)}">${b ? esc(b) : 'Semua brand'}</button>`).join('')}</div>`;
      const prods = catProductsFor(all, st.ev, st.brand, st.hidden);
      const d = catalogDefaults(evById(st.ev), st.brand, prods);
      if (!st.edited.cTitle) $('#cTitle', s).value = d.title;
      if (!st.edited.cSub) $('#cSub', s).value = d.sub;
      if (!st.edited.cTag) $('#cTag', s).value = d.tag;
      const pages = Math.ceil(prods.length / 10);
      $('#cInfo', s).innerHTML = prods.length ? `<b>${prods.length} produk</b> → ${pages} halaman` : 'Tidak ada produk untuk pilihan ini.';
      $('#cGo', s).disabled = !prods.length;
      $$('[data-cev]', s).forEach((b) => b.onclick = () => { st.ev = b.dataset.cev; st.brand = ''; st.edited.cTitle = st.edited.cSub = st.edited.cTag = false; paint(); });
      $$('[data-cbr]', s).forEach((b) => b.onclick = () => { st.brand = b.dataset.cbr; st.edited.cSub = st.edited.cTag = false; paint(); });
    };
    ['cTitle', 'cSub', 'cTag'].forEach((id) => $('#' + id, s).oninput = () => { st.edited[id] = true; });
    $('#cPrice', s).onchange = (e) => { st.price = e.target.checked; };
    $('#cHid', s).onchange = (e) => { st.hidden = e.target.checked; paint(); };
    paint();
    $('#cGo', s).onclick = async () => {
      const prods = catProductsFor(all, st.ev, st.brand, st.hidden);
      const opt = { title: $('#cTitle', s).value.trim(), sub: $('#cSub', s).value.trim(), tag: $('#cTag', s).value.trim(), price: st.price, ev: evById(st.ev) };
      const btn = $('#cGo', s); btn.disabled = true; btn.textContent = 'Menyiapkan foto…';
      let r;
      try { r = await buildCatalogPDF(prods, opt, (k, n) => { btn.textContent = `Menyiapkan foto ${k}/${n}…`; }); }
      catch (e) { console.error(e); btn.disabled = false; btn.textContent = '📄 Buat katalog PDF'; return toast('Gagal membuat katalog: ' + (e.message || e), 4000); }
      closeSheet();
      await deliverPDF(r, 'Katalog ' + (opt.sub || opt.title), 'Kirim / simpan katalog');
    };
  });
}
async function buildCatalogPDF(prods, opt, onProg) {
  const { jsPDF } = await loadJsPDF();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 10;
  const INK = [28, 30, 36], GREY = [104, 106, 114], LIGHT = [150, 150, 158], GRID = [232, 229, 229], ACC = [190, 156, 126];
  const BADGE = [252, 226, 226], BADGE_T = [150, 52, 58];
  // warna pil harga pastel — satu warna per brand
  const PASTEL = [[252, 223, 226], [250, 242, 206], [221, 234, 250], [244, 232, 219], [226, 244, 229], [238, 228, 248]];
  const brandKey = (p) => String(p.brand || '').trim().toUpperCase();
  const brandsOrder = [...new Set(prods.map(brandKey))];
  const pillOf = (p) => PASTEL[Math.max(0, brandsOrder.indexOf(brandKey(p))) % PASTEL.length];
  const COLS = 2, ROWS = 5, PER = COLS * ROWS;
  const top = 49, bottom = H - 11;
  const rowH = (bottom - top) / ROWS, colW = (W - M * 2) / COLS;
  const phW = 41, phH = rowH - 12;
  // foto (paralel, 6 sekaligus)
  const thumbs = new Array(prods.length).fill('');
  for (let i = 0; i < prods.length; i += 6) {
    await Promise.all(prods.slice(i, i + 6).map(async (p, j) => { thumbs[i + j] = await pdfThumb((p.photos && p.photos[0]) || p.photo, 400, phW / phH); }));
    onProg && onProg(Math.min(i + 6, prods.length), prods.length);
  }
  // lebar teks termasuk spasi huruf
  const tw_ = (t, cs = 0) => doc.getTextWidth(t) + cs * Math.max(0, t.length - 1);
  const spaced = (t, y, size, color, cs, style = 'bold', font = 'helvetica') => {
    doc.setFont(font, style); doc.setFontSize(size); doc.setTextColor(...color);
    const w = tw_(t, cs); const x = (W - w) / 2; doc.text(t, x, y, { charSpace: cs }); return [x, x + w];
  };
  const clip1 = (t, maxW, cs = 0) => {
    if (tw_(t, cs) <= maxW) return t;
    while (t.length > 1 && tw_(t + '…', cs) > maxW) t = t.slice(0, -1);
    return t.replace(/[\s,.;:·-]+$/, '') + '…';
  };
  const fit = (txt, maxW, lines) => {
    let out = doc.splitTextToSize(txt, maxW);
    if (out.length > lines) { out = out.slice(0, lines); out[lines - 1] = clip1(out[lines - 1] + ' …', maxW).replace(/\s…$/, '…'); }
    return out;
  };
  const concise = (d) => pdfTxt(String(d || '').split('\n').map((l) => l.replace(/^[\s\-•*·✓✔]+/, '').trim()).filter(Boolean).join(' · '));
  const idrK = (v) => { v = Math.round(num(v)); return v % 1000 === 0 ? 'IDR ' + (v / 1000).toLocaleString('id-ID') + 'K' : 'IDR ' + v.toLocaleString('id-ID'); };
  const pages = Math.ceil(prods.length / PER) || 1;
  for (let pg = 0; pg < pages; pg++) {
    if (pg) doc.addPage();
    // ===== judul
    const title = pdfTxt(opt.title) || 'KATALOG';
    let ts = 32; doc.setFont('helvetica', 'bold'); doc.setFontSize(ts);
    while (ts > 16 && tw_(title, 0.5) > W - M * 2) doc.setFontSize(--ts);
    spaced(title, 22, ts, INK, 0.5);
    const sub = pdfTxt(opt.sub);
    if (sub) {
      let ss = 15; doc.setFont('times', 'bold'); doc.setFontSize(ss);
      while (ss > 9 && tw_(sub, 1.2) > W - 90) doc.setFontSize(--ss);
      const [x1, x2] = spaced(sub, 33, ss, ACC, 1.2, 'bold', 'times');
      doc.setDrawColor(...ACC); doc.setLineWidth(0.35);
      if (x1 - 6 > M + 22) doc.line(M + 22, 31.2, x1 - 6, 31.2);
      if (W - M - 22 > x2 + 6) doc.line(x2 + 6, 31.2, W - M - 22, 31.2);
    }
    const tag = pdfTxt(opt.tag);
    if (tag) spaced(tag, 40.5, 8.5, GREY, 0.6, 'normal');
    // ===== kartu
    const n = Math.min(PER, prods.length - pg * PER), usedRows = Math.ceil(n / COLS);
    for (let k = 0; k < n; k++) {
      const i = pg * PER + k; const p = prods[i];
      const r = Math.floor(k / COLS), c = k % COLS;
      const cx = M + c * colW, cy = top + r * rowH;
      // badge nomor
      doc.setFillColor(...BADGE); doc.circle(cx + 5.4, cy + 5.2, 3.2, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setTextColor(...BADGE_T);
      doc.text(String(i + 1).padStart(2, '0'), cx + 5.4, cy + 6.15, { align: 'center' });
      // foto
      const ix = cx + 5, iy = cy + 8.5;
      doc.saveGraphicsState(); doc.roundedRect(ix, iy, phW, phH, 2, 2, null); doc.clip(); doc.discardPath();
      if (thumbs[i]) doc.addImage(thumbs[i], 'JPEG', ix, iy, phW, phH, undefined, 'FAST');
      else { doc.setFillColor(246, 244, 242); doc.rect(ix, iy, phW, phH, 'F'); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...LIGHT); doc.text('Foto menyusul', ix + phW / 2, iy + phH / 2, { align: 'center' }); }
      doc.restoreGraphicsState();
      // teks (kanan foto, dengan margin dari garis pembatas)
      const tx = ix + phW + 5, tw = cx + colW - tx - 4.5;
      let y = cy + 11.5;
      const brand = pdfTxt(p.brand || '').toUpperCase();
      if (brand) {
        let bs = 15; doc.setFont('times', 'bold'); doc.setFontSize(bs);
        while (bs > 10 && tw_(brand, 0.3) > tw) doc.setFontSize(--bs);
        doc.setTextColor(...INK);
        if (tw_(brand, 0.3) <= tw) { doc.text(brand, tx, y, { charSpace: 0.3 }); y += 4.4; }
        else { const bl = fit(brand, tw, 2); doc.text(bl, tx, y - 1.5, { lineHeightFactor: 1.05 }); y += 2.9 + 3.6 * (bl.length - 1) + 1; }
      } else y -= 3;
      const cat = pdfTxt(p.category || '').toUpperCase();
      if (cat) { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.3); doc.setTextColor(...LIGHT); doc.text(clip1(cat, tw, 0.4), tx, y, { charSpace: 0.4 }); }
      y += 5.6;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.6); doc.setTextColor(...INK);
      const nm = fit(pdfTxt(p.name) || '-', tw, 2); doc.text(nm, tx, y, { lineHeightFactor: 1.18 }); y += nm.length * 4.0 + 1.4;
      const pillH = 7.4, pillY = cy + rowH - pillH - 4.2;
      const ds = concise(p.description);
      if (ds) {
        doc.setFontSize(8); doc.setTextColor(...GREY);
        const maxL = y <= pillY - 1.6 ? Math.min(3, Math.floor((pillY - 1.6 - y) / 3.45) + 1) : 0;
        if (maxL) doc.text(fit(ds, tw, maxL), tx, y, { lineHeightFactor: 1.22 });
      }
      // pil harga
      const price = opt.price && num(p.sellPrice) ? idrK(p.sellPrice) : 'Hubungi admin';
      doc.setFillColor(...pillOf(p)); doc.roundedRect(tx, pillY, tw, pillH, pillH / 2, pillH / 2, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...INK);
      doc.text(price, tx + tw / 2, pillY + 5.05, { align: 'center' });
    }
    // ===== garis tabel
    doc.setDrawColor(...GRID); doc.setLineWidth(0.3);
    const gh = usedRows * rowH;
    for (let r = 0; r < usedRows; r++) {
      const filled = Math.min(COLS, n - r * COLS);
      doc.rect(M, top + r * rowH, colW * filled, rowH);
      if (filled > 1) doc.line(M + colW, top + r * rowH, M + colW, top + (r + 1) * rowH);
    }
    void gh;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...LIGHT);
    doc.text(`${pg + 1} / ${pages}`, W - M, H - 4.5, { align: 'right' });
  }
  const safe = (x) => String(x || '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-');
  return { doc, name: `Katalog-${safe(opt.title) || 'Jastip'}${opt.sub ? '-' + safe(opt.sub) : ''}.pdf` };
}
async function deliverPDF(r, title, dialogTitle) {
  const Fs = plugin('Filesystem'); const Share = plugin('Share');
  if (isNative() && Fs && Share) {
    try {
      const w = await Fs.writeFile({ path: r.name, data: r.doc.output('datauristring').split(',')[1], directory: 'CACHE' });
      await Share.share({ title, files: [w.uri], dialogTitle });
    } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('Gagal membagikan: ' + (e.message || e), 4000); }
    return;
  }
  const blob = r.doc.output('blob'); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Katalog diunduh ✓');
}

async function sendInvoice(o, cu, pays) {
  toast('Membuat invoice PDF…');
  let r;
  try { r = await buildInvoicePDF(o, cu, pays); } catch (e) { console.error(e); return toast('Gagal membuat PDF: ' + (e.message || e), 4000); }
  const text = `Invoice #${o.code}${cu?.name ? ' — ' + cu.name : ''}`;
  const Fs = plugin('Filesystem'); const Share = plugin('Share');
  if (isNative() && Fs && Share) {
    let w;
    try {
      const b64 = r.doc.output('datauristring').split(',')[1];
      w = await Fs.writeFile({ path: r.name, data: b64, directory: 'CACHE' });
    } catch (e) { return toast('Gagal menyimpan PDF: ' + (e.message || e), 4000); }
    // langsung ke chat WhatsApp nomor customer (tanpa pilih kontak)
    const phone = normPhone(cu?.phone || '');
    const Wa = waSharePlugin();
    if (phone && Wa) {
      try { await Wa.sendFile({ path: w.uri, phone, mime: 'application/pdf', text, pkg: waPkg() }); return; }
      catch (e) { console.warn('WaShare:', e); toast('Tidak bisa langsung ke chat — pilih WhatsApp & kontak manual', 3500); }
    }
    try {
      if (!phone) toast('Nomor WA customer belum diisi — pilih kontak manual');
      await Share.share({ title: text, text, files: [w.uri], dialogTitle: 'Kirim invoice' });
    } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('Gagal membagikan: ' + (e.message || e), 4000); }
    return;
  }
  const blob = r.doc.output('blob');
  const file = new File([blob], r.name, { type: 'application/pdf' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: text, text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Invoice diunduh — lampirkan di WhatsApp');
}

async function saveFile(name, content, mime) {
  const Fs = plugin('Filesystem'); const Share = plugin('Share');
  if (isNative() && Fs) {
    try {
      const r = await Fs.writeFile({ path: name, data: content, directory: 'CACHE', encoding: 'utf8' });
      if (Share) await Share.share({ title: name, url: r.uri, dialogTitle: 'Simpan / kirim ' + name });
      else toast('Tersimpan: ' + r.uri, 4000);
      return;
    } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('Gagal menyimpan: ' + (e.message || e), 3500); return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function exportBackup() {
  const data = { app: 'kuytitip', version: 2, exportedAt: new Date().toISOString(), settings: S };
  for (const s of DATA_TABLES) data[s] = await DB.all(s);
  await saveFile(`kuytitip-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
}
async function exportCSV() {
  const [orders, customers, pm] = await Promise.all([DB.all('orders'), DB.all('customers'), paidMap()]);
  const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Kode', 'Tanggal', 'Trip', 'Sumber', 'PIC', 'Customer', 'No WA', 'Status pesanan', 'Barang', 'Status barang', 'Qty', 'Harga beli', 'Mata uang', 'Kurs', 'Modal (Rp)', 'Harga jual (Rp)', 'Subtotal (Rp)', 'Potongan diskon item (Rp)', 'Subtotal setelah diskon (Rp)', 'Total pesanan (Rp)', 'Dibayar (Rp)']];
  // nomor WA sebagai teks (+62 812-3456-7890) agar Excel tidak mengubahnya jadi 6E+12
  const phoneText = (p) => { const d = normPhone(p); if (!d) return ''; const r = d.slice(2); return '+' + d.slice(0, 2) + ' ' + [r.slice(0, 3), r.slice(3, 7), r.slice(7)].filter(Boolean).join('-'); };
  const itemSt = (it) => it.soldOut ? 'Habis' : it.bought ? 'Sudah dibeli' : 'Belum dibeli';
  orders.sort((a, b) => a.createdAt - b.createdAt).forEach((o) => {
    const t = orderTotals(o, pm[o.id]);
    (o.items || []).forEach((it, i) => {
      const r = itemRate(it); const sell = itemSellIDR(it);
      const ph = cmap[o.customerId]?.phone;
      rows.push([o.code, new Date(o.createdAt).toISOString().slice(0, 10), o.trip, SOURCES[o.source] || '', o.picName, cmap[o.customerId]?.name, ph ? phoneText(ph) : '', statusLabel(o.status), it.name, itemSt(it), num(it.qty), num(it.buyPrice), it.buyCur, r, Math.round(num(it.buyPrice) * r * num(it.qty)), Math.round(sell), Math.round(lineGross(it)), Math.round(lineDisc(it)), Math.round(lineNet(it)), i === 0 ? Math.round(t.total) : '', i === 0 ? Math.round(t.paid) : '']);
    });
  });
  await saveFile(`kuytitip-rekap-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + rows.map((r) => r.map(q).join(',')).join('\n'), 'text/csv');
}

/* ================= Router ================= */
const ROUTES = [
  [/^#\/beranda$/, viewHome],
  [/^#\/pesanan$/, (m, p) => viewOrders(p)],
  [/^#\/pesanan\/baru$/, () => viewOrderForm(null)],
  [/^#\/pesanan\/([\w-]+)\/edit$/, (m) => viewOrderForm(m[1])],
  [/^#\/pesanan\/([\w-]+)$/, (m) => viewOrderDetail(m[1])],
  [/^#\/belanja$/, viewShopping],
  [/^#\/produk$/, viewProducts],
  [/^#\/produk\/baru$/, () => viewProductForm(null)],
  [/^#\/produk\/([\w-]+)$/, (m) => viewProductForm(m[1])],
  [/^#\/customer$/, viewCustomers],
  [/^#\/customer\/([\w-]+)$/, (m) => viewCustomerDetail(m[1])],
  [/^#\/saya$/, viewSettings],
  [/^#\/promo$/, viewPromo],
  [/^#\/event$/, viewEvents],
  [/^#\/event\/baru$/, () => viewEventForm(null)],
  [/^#\/event\/([\w-]+)$/, (m) => viewEventForm(m[1])],
];
const TAB_ROOTS = ['#/beranda', '#/pesanan', '#/produk', '#/customer', '#/saya'];
async function route(opts = {}) {
  if (!ME || !['owner', 'order', 'shopper'].includes(ME.role)) return;
  if (!opts.keepScroll) closeSheet();
  FORM_OPEN = false; FORM_DIRTY = false;
  view.onclick = null;
  const full = location.hash || '#/beranda';
  const [h, qs] = full.split('?');
  const params = new URLSearchParams(qs || '');
  if (h !== '#/produk') viewProducts.sel = null;
  for (const [re, fn] of ROUTES) {
    const m = h.match(re);
    if (m) {
      try { await fn(m, params); formatMoneyInputs(view); } catch (e) { console.error(e); view.innerHTML = `<div class="empty"><div class="big">⚠️</div>Terjadi kesalahan: ${esc(e.message)}</div>`; }
      if (!opts.keepScroll) window.scrollTo(0, 0);
      return;
    }
  }
  location.replace('#/beranda');
}

/* ================= Boot ================= */
async function boot() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* noop */ }
  await loadLocalSettings();
  renderChrome();
  window.addEventListener('hashchange', () => route());
  document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('input[data-money]')) formatMoneyLive(e.target); }, true);
  ['input', 'change'].forEach((t) => view.addEventListener(t, (e) => { if (e.target.matches && e.target.matches('input, textarea, select') && !e.target.closest('.search, .chips')) FORM_DIRTY = true; }));
  $('#syncBtn').onclick = async () => {
    if (Sync.failed || Sync.lastError) { location.hash = '#/saya'; return; }
    toast('Menyinkronkan…'); await Sync.sync();
    if (Sync.failed || Sync.lastError) location.hash = '#/saya'; else toast('Data sudah terbaru ✓');
  };
  $('#rateChip').onclick = pickEventSheet;
  document.addEventListener('focusin', (e) => { if (e.target.matches('input:not([type=file]):not([type=checkbox]), textarea, select')) document.body.classList.add('typing'); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || !document.activeElement.matches('input, textarea, select')) document.body.classList.remove('typing'); }, 50));
  const App = plugin('App');
  if (App) {
    App.addListener('backButton', () => {
      if ($('.lightbox')) return $('.lightbox').remove();
      if (sheet.open) return closeSheet();
      const h = (location.hash || '#/beranda').split('?')[0];
      if (h === '#/beranda' || !ME) return App.exitApp();
      if (TAB_ROOTS.includes(h)) return location.replace('#/beranda');
      history.back();
    });
  }
  if (supa) supa.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT' && ME) { ME = null; viewLogin(); } });
  await afterAuth();
}
boot();
})();
