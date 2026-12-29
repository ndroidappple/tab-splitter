// The tab page: start a tab (host), assign or claim items, pay, and the host's panel.
// The host comes first: they enter the receipt, assign what they know, and send the link for the rest.
import { HOST, SLACK, PALETTE, compute, people as peopleOf, itemsTotal, tidyName, calmName, slotsOf, extrasParts } from './split.mjs';
import { LOGOS } from './logos.mjs';
import { installMotion, still, dur, ease, anim, collapse, EXIT_EASE, liveY, hold } from './motion.mjs';

const API = '/api/tab';
const LIVE = 'https://tabsplitterns.netlify.app';
const $ = (s) => document.querySelector(s);
const app = $('#app');

/* ---------- Small helpers ---------- */
const fmt = (c) => (c < 0 ? '−' : '') + '$' + (Math.abs(Math.round(c)) / 100).toFixed(2);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const initial = (n) => (Array.from(String(n).trim())[0] || '?').toUpperCase();
const pc = (p) => PALETTE[((p && p.color) || 0) % PALETTE.length];
const av = (p, cls = '') => `<span class="av ${cls}" style="--pc:${pc(p)}" aria-hidden="true">${esc(initial(p.name))}</span>`;
const toCents = (v) => { const n = Number(String(v).replace(/[$,\s]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const dollars = (c) => (c == null || Number.isNaN(c) ? '' : (c / 100).toFixed(2));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
function setHTML(el, html) { if (el._h !== html) { el._h = html; el.innerHTML = html; } }
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
const readJSON = (k, d) => { try { return JSON.parse(store.get(k) || '') ?? d; } catch (e) { return d; } };
/* Toast: a pill that rises over the dock. A tap puts it away (unless it offers Undo, so a near miss
   can't commit what Undo would take back); so does a swipe down or to either side, which it follows.
   Undo toasts stay 6 s, others 3 s. `done` runs once it goes without Undo. */
let toastEl = null, toastT;
function toast(msg, { undo, done } = {}) {
  const root = $('#toasts'), host = dlg.open && !closing ? dlg : document.body;
  if (root.parentNode !== host) host.appendChild(root); // over an open sheet, which sits in the top layer
  if (toastEl) dismissToast(toastEl);
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="msg">${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}`;
  el._done = done; el._undo = !!undo;
  if (undo) el.querySelector('button').addEventListener('click', () => { el._done = null; undo(); dismissToast(el); });
  swipeAway(el);
  root.appendChild(el); toastEl = el;
  clearTimeout(toastT); toastT = setTimeout(() => dismissToast(el), undo ? 6000 : 3000);
}
function dismissToast(el, thrown) {
  if (!el || el._gone) return;
  el._gone = true;
  if (toastEl === el) { toastEl = null; clearTimeout(toastT); }
  if (el._done) { const d = el._done; el._done = null; d(); }
  if (still()) { el.remove(); return; }
  if (!thrown) el.classList.add('leaving');
  setTimeout(() => el.remove(), dur('exit') + 40);
}
function swipeAway(el) {
  let g = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false };
  });
  el.addEventListener('pointermove', (e) => {
    if (!g || g.id !== e.pointerId) return;
    g.dx = e.clientX - g.x; g.dy = Math.max(0, e.clientY - g.y); // down only: up has nowhere to go
    if (!g.on && Math.max(Math.abs(g.dx), g.dy) < 6) return;
    if (!g.on) { g.on = true; el.style.animation = 'none'; el.style.transition = 'none'; }
    el.style.transform = `translate(${g.dx}px, ${g.dy}px)`;
    el.style.opacity = String(1 - Math.min(0.6, Math.max(Math.abs(g.dx), g.dy) / 200));
  });
  const up = (e) => {
    if (!g || g.id !== e.pointerId) return;
    const d = g; g = null;
    if (!d.on) { if (e.type === 'pointerup' && !el._undo) dismissToast(el); return; } // a tap
    if (e.type === 'pointerup' && Math.max(Math.abs(d.dx), d.dy) > 44) {
      // Off the way it was thrown.
      el.style.transition = still() ? 'none' : `transform ${dur('exit')}ms ${EXIT_EASE}, opacity ${dur('exit')}ms ${EXIT_EASE}`;
      el.style.transform = Math.abs(d.dx) > d.dy ? `translateX(${Math.sign(d.dx) * (el.offsetWidth + 40)}px)` : `translateY(${d.dy + 60}px)`;
      el.style.opacity = '0';
      dismissToast(el, true);
    } else {
      el.style.transition = `transform ${dur('slide')}ms ${ease('slide')}, opacity ${dur('slide')}ms ${ease('slide')}`;
      el.style.transform = ''; el.style.opacity = '';
    }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}
const CHECK = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEV = '<svg class="go" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- Ways to get paid back ---------- */
const WAYS = ['venmo', 'cashapp', 'paypal', 'zelle', 'applecash'];
// Apple Cash is only on Apple's devices (an iPad says it's a Mac, but has a touch screen).
const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const waysHere = () => WAYS.filter((k) => T.payer[k] && (k !== 'applecash' || APPLE));
const PAY = {
  venmo: { name: 'Venmo', field: 'Venmo username', pre: '@', ph: 'username', url: (h, c, note) => `https://venmo.com/${encodeURIComponent(h)}?txn=pay&amount=${dollars(c)}&note=${encodeURIComponent(note)}&audience=private` },
  cashapp: { name: 'Cash App', field: 'Cash App $cashtag', pre: '$', ph: 'cashtag', url: (h, c) => `https://cash.app/$${encodeURIComponent(h)}/${dollars(c)}` },
  paypal: { name: 'PayPal', field: 'PayPal.Me name', pre: 'paypal.me/', ph: 'name', url: (h, c) => `https://paypal.me/${encodeURIComponent(h)}/${dollars(c)}USD` },
  zelle: { name: 'Zelle', field: 'Zelle email or phone', pre: '', ph: 'you@example.com' },
  // Apple has no link that starts a payment, so this opens Messages to the payer, where Apple Cash is under +.
  applecash: { name: 'Apple Cash', field: 'Apple Cash phone number', pre: '', ph: '(555) 123-4567', url: (h) => { const d = h.replace(/\D/g, ''); return `sms:+${d.length === 10 ? '1' : ''}${d}`; } },
};
const wayName = (how) => (PAY[how] ? PAY[how].name : 'payment');
// The fields for each way, in the setup step and in the host's settings.
function payField(k, v, pre = '', label = PAY[k].field) {
  const w = PAY[k];
  return `<label class="f" for="${pre}${k}">${label}</label>
    <div class="adorn">${w.pre ? `<span aria-hidden="true">${w.pre}</span>` : ''}<input id="${pre}${k}" class="in" value="${esc(v || '')}" placeholder="${w.ph}" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="80" ${k === 'zelle' ? 'inputmode="email"' : k === 'applecash' ? 'inputmode="tel"' : ''}></div>`;
}

/* ---------- Where we are ---------- */
const m = location.pathname.match(/^\/t\/([a-z0-9]{10})\/?$/);
let tabId = m ? m[1] : new URLSearchParams(location.search).get('t');
if (tabId && !/^[a-z0-9]{10}$/.test(tabId)) tabId = null;
if (tabId && location.hash.startsWith('#h=')) {
  store.set('tab-host:' + tabId, location.hash.slice(3));
  history.replaceState(null, '', location.pathname + location.search);
}
let hostKey = tabId ? store.get('tab-host:' + tabId) : null;
let isHost = false;
const paidIt = () => me === HOST; // this phone is the person who paid (the host may be setting it up for them)
const payerYou = (you, them = esc(T.payer.name)) => (paidIt() ? you : them);
let me = tabId ? store.get('tab-me:' + tabId) : null;
const linkPerson = new URLSearchParams(location.search).get('p');

let DEVICE = store.get('tab-device');
if (!DEVICE || !/^[a-z0-9]{4,24}$/.test(DEVICE)) { DEVICE = Math.random().toString(36).slice(2, 12).padEnd(10, '0'); store.set('tab-device', DEVICE); }

// Tabs this phone has hosted or joined, newest first, for the start screen.
function rememberTab() {
  if (!T || !me) return;
  const list = readJSON('tab-recent', []).filter((x) => x && x.id !== tabId);
  list.unshift({ id: tabId, title: T.title || 'Tab', charge: T.charge, host: paidIt(), payer: isHost && !paidIt() ? T.payer.name : undefined, t: T.created || Date.now() });
  store.set('tab-recent', JSON.stringify(list.slice(0, 8)));
}

// The people on tabs this phone has hosted, newest first, so the next tab with them is one tap. Kept on this
// phone only. One entry per tab, updated as people join it.
function rememberCrew() {
  if (!T || !isHost) return;
  const names = peopleOf(T).filter((p) => p.id !== me).map((p) => p.name);
  if (!names.length) return;
  const list = readJSON('tab-crews', []).filter((x) => x && x.id !== tabId);
  const at = readJSON('tab-crews', []).findIndex((x) => x && x.id === tabId);
  list.splice(Math.max(0, at), 0, { id: tabId, names });
  store.set('tab-crews', JSON.stringify(list.slice(0, 12)));
}
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function crews() {
  const seen = new Set();
  return readJSON('tab-crews', []).filter((x) => x && Array.isArray(x.names) && x.names.length).filter((x) => {
    const k = x.names.map((n) => n.toLowerCase()).sort().join('|');
    return seen.has(k) ? false : seen.add(k);
  });
}

/* ---------- Talking to the server ---------- */
function body(extra) { return Object.assign({ t: tabId, device: DEVICE, actor: me || undefined, key: hostKey || undefined }, extra); }
async function post(b) {
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b), keepalive: true });
  let d = {};
  try { d = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) { const err = new Error(d.error || 'Couldn’t save that. Check your connection.'); err.status = r.status; throw err; }
  online(true);
  return d;
}
function beacon(extra) {
  const text = JSON.stringify(body(extra));
  try { if (navigator.sendBeacon && navigator.sendBeacon(API, new Blob([text], { type: 'text/plain' }))) return; } catch (e) { /* fall through */ }
  fetch(API, { method: 'POST', body: text, keepalive: true }).catch(() => {});
}
const track = (type, extra) => beacon(Object.assign({ op: 'event', type }, extra));
function online(ok) { $('#netbar').hidden = ok; }

/* ======================================================================
   Starting a tab: receipt, then people. Each step is a history entry, so Back goes back a step,
   and the draft is saved as it's typed, so a reload or a stray swipe loses nothing.
   ====================================================================== */
const profile = readJSON('tab-profile', {});
const S = {
  step: 'photo', title: '', items: [], charge: '', tax: '', receipt: null, check: null, scan: null, busy: false, photo: null,
  hostName: profile.name || '', venmo: profile.venmo || '', cashapp: profile.cashapp || '', paypal: profile.paypal || '', zelle: profile.zelle || '', applecash: profile.applecash || '',
  private: !!profile.private, people: [], mode: 'items',
  // The total is worked out from the rest (auto) until someone types what the card was charged. base is the
  // receipt's own total before a tip, when it has one; tip is a percentage, 'custom' (tipCents), or none.
  auto: true, base: null, tip: null, tipCents: 0,
  paidBy: 'me', payer: { name: '', venmo: '', cashapp: '', paypal: '', zelle: '', applecash: '' }, // payer is used when someone else paid
};
const DRAFT = ['title', 'items', 'charge', 'tax', 'receipt', 'check', 'scan', 'hostName', ...WAYS, 'private', 'people', 'mode', 'paidBy', 'payer', 'auto', 'base', 'tip', 'tipCents'];
const hasDraft = (d) => d && ((d.items || []).some((it) => it.name || it.price) || (d.people || []).length);
function saveDraft() { store.set('tab-draft', JSON.stringify(Object.assign({ at: Date.now() }, Object.fromEntries(DRAFT.map((k) => [k, S[k]]))))); }
const draft = !tabId ? readJSON('tab-draft', null) : null;
const STEPS = { photo: 0, review: 1, people: 2 };
// Each entry also counts how deep into setup it is, so the Back button knows whether the entry
// before it is a setup step (go back to it) or somewhere else (step back without leaving the site).
function go(step, push = true) {
  S.step = step;
  if (push) history.pushState({ step, depth: ((history.state && history.state.depth) || 0) + 1 }, '');
  saveDraft(); renderStart(); window.scrollTo(0, 0);
}

function renderStart() {
  $('#title').textContent = 'Splitty';
  $('#subtitle').textContent = '';
  $('#meBtn').hidden = true;
  $('#newBtn').hidden = true;
  $('#backBtn').hidden = S.step === 'photo';
  $('#dock').hidden = true;
  if (S.step === 'review') return renderReview();
  if (S.step === 'people') return renderPeople();
  if (S.busy) return renderReading();
  const recent = readJSON('tab-recent', []).filter((x) => x && /^[a-z0-9]{10}$/.test(x.id));
  const d = readJSON('tab-draft', null);
  app.innerHTML = `
    <section class="hero">
      <h1>Split the bill<br>in a minute.</h1>
      <p class="lede">Snap the receipt. Everyone taps what they had and pays you back, tax and tip included.</p>
    </section>
    ${hasDraft(d) ? `<div class="card resume"><div><b>Pick up where you left off</b><span class="muted">${esc(d.title || 'Your last receipt')} · ${plural((d.items || []).filter((it) => it.name).length, 'item')}</span></div>
      <div class="row2"><button type="button" class="btn sm soft" data-act="resume">Continue</button><button type="button" class="btn sm ghost" data-act="discard">Discard</button></div></div>` : ''}
    <div class="stack">
      <label class="btn wide big" for="photo">Take a photo of the receipt</label>
      <input id="photo" type="file" accept="image/*" class="sr">
      <button type="button" class="btn ghost wide" data-act="type">Type the items instead</button>
    </div>
    ${recent.length ? `<h2 class="group">Your tabs</h2><div class="rows">${recent.map((x) => `<a class="list-row" href="/t/${x.id}"><span class="grow"><b>${esc(x.title)}</b><small class="muted">${new Date(x.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${fmt(x.charge || 0)}${x.host ? ' · you paid' : x.payer ? ` · ${esc(x.payer)} paid` : ''}</small></span>${CHEV}</a>`).join('')}</div>` : ''}`;
  $('#photo').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) scanPhoto(f); });
}

// While it's read: your own photo with a light passing over it, so the wait is spent looking at the thing being read.
function renderReading() {
  app.innerHTML = `<section class="reading" role="status" aria-live="polite">
    <div class="reading-photo">${S.preview ? `<img src="${S.preview}" alt="">` : ''}<i aria-hidden="true"></i></div>
    <h1>${S.warming ? 'Waking up the reader…' : 'Reading the items…'}</h1>
    ${S.warming ? '<p class="lede">This can take up to a minute when Splitty hasn’t been used in a while.</p><button type="button" class="btn ghost" data-act="type">Type the items instead</button>' : ''}
  </section>`;
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85).split(',')[1]; // re-encoding drops the photo's location data
  } finally { URL.revokeObjectURL(url); }
}

let scanRun = 0; // bumped when someone gives up on a scan, so a late answer doesn't replace what they typed
async function scanPhoto(file) {
  const run = ++scanRun;
  if (S.preview) URL.revokeObjectURL(S.preview);
  S.preview = URL.createObjectURL ? URL.createObjectURL(file) : null;
  S.busy = true; S.warming = false; renderStart(); window.scrollTo(0, 0);
  try {
    const image = await shrink(file);
    // 503 means Netlify hasn't given the server its AI key yet. That lags for up to a minute after a
    // deploy or a quiet spell, so say so and keep retrying; typing the items stays available meanwhile.
    let r, d;
    for (let attempt = 0; ; attempt++) {
      // A dropped connection (Safari's "Load failed", often from switching apps mid-scan) is retried too.
      try { r = await fetch('/api/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image }) }); } catch (err) { r = null; }
      d = r ? await r.json().catch(() => ({})) : {};
      if (run !== scanRun) return;
      if ((r && r.status !== 503) || attempt >= 18) break; // about 90 seconds in all
      if (!S.warming) { S.warming = true; renderStart(); }
      await new Promise((res) => setTimeout(res, 5000));
      if (run !== scanRun) return;
    }
    S.warming = false;
    if (!r) throw new Error('Lost the connection while reading the receipt. Try again, or type the items.');
    if (!r.ok) throw new Error(d.error || 'Couldn’t read that receipt. Try again, or type the items.');
    const rc = d.receipt || {};
    S.receipt = rc; S.check = d.check; S.scan = d.model;
    S.title = calmName(rc.merchant || '');
    S.items = (rc.items || []).map((it) => ({ name: calmName(tidyName(it.name || '', it.quantity || 1)), qty: it.quantity || 1, price: dollars(Math.round((it.price || 0) * 100)) }));
    S.charge = dollars(d.charge);
    // A tip already on the receipt, or a card charge above its total, means the total is final. Otherwise the
    // photo was taken before the tip, which is the usual case in the US, so the tip buttons add to that total.
    const final = rc.tip > 0 || rc.gratuity > 0 || (rc.card_charge != null && rc.total != null && rc.card_charge > rc.total);
    S.auto = !final && d.charge != null; S.base = S.auto ? d.charge : null; S.tip = null; S.tipCents = 0;
    S.tax = rc.tax != null ? dollars(Math.round(rc.tax * 100)) : '';
    S.photo = 'data:image/jpeg;base64,' + image; // kept in memory so the lines can be checked against it
    S.busy = false;
    go('review');
  } catch (e) {
    if (run !== scanRun) return;
    S.busy = false; S.warming = false; renderStart();
    // Server messages already say what to do next; a photo the phone can't open throws an Event, not an Error.
    toast((e && e.message) || 'Couldn’t open that photo. Try again, or type the items.');
  }
}

function reviewNumbers() {
  const sum = S.items.reduce((s, it) => s + (toCents(it.price) || 0), 0);
  const rc = S.receipt;
  const inSub = rc && Array.isArray(rc.fees) ? rc.fees.filter((f) => f.listed_with_items).reduce((s, f) => s + Math.round(f.amount * 100), 0) : 0;
  const printed = rc ? Math.round(((rc.subtotal ?? rc.total) || 0) * 100) : null;
  const tax = S.tax.trim() ? toCents(S.tax) : null;
  const fees = rc && Array.isArray(rc.fees) ? rc.fees.reduce((s, f) => s + Math.round((f.amount || 0) * 100), 0) : 0;
  return { sum, printed, inSub, sub: sum + inSub, charge: toCents(S.charge), tax, fees };
}
const TIPS = [18, 20, 22];
const tipOf = (n) => (S.tip === 'custom' ? S.tipCents : S.tip ? Math.round(n.sub * S.tip / 100) : 0);
// Keeps the total in step with the items, the tax and the tip, until someone types their own.
function syncCharge() {
  if (!S.auto) return;
  const n = reviewNumbers(), before = S.base ?? (n.sum + (n.tax || 0) + n.fees);
  S.charge = before > 0 ? dollars(before + tipOf(n)) : '';
  const el = $('#charge');
  if (el && el !== document.activeElement) el.value = S.charge;
}
// The dock keeps the number everyone splits in view. Whether the items match the receipt sits with the items.
function reviewDock() {
  const n = reviewNumbers();
  const has = Number.isFinite(n.charge) && n.charge > 0;
  const tip = n.tax != null && has ? n.charge - n.sum - n.tax - n.fees : null;
  const note = !has ? 'Add the prices first' : tip > 0 ? `Includes ${fmt(tip)} tip` : tip === 0 ? (tipHtml() ? 'No tip yet. <button type="button" class="link in-line" data-act="totip">Add one</button>' : 'No tip added') : 'Tax and tip included';
  showDock(`<div class="dock-sum" aria-live="polite"><span>Total to split</span><strong class="money">${fmt(has ? n.charge : n.sub)}</strong><small class="money">${note}</small></div>
    <button type="button" class="btn" data-act="toPeople">Next</button>`, 'review', has ? n.charge : n.sub);
}
function matchNote() {
  const n = reviewNumbers();
  if (!n.printed) return '';
  return Math.abs(n.printed - n.inSub - n.sum) < 1 ? '<span class="ok-text">✓ Matches the receipt</span>'
    : `<span class="warn-text money">These add up to ${fmt(n.sub)}. The receipt says ${fmt(n.printed)}.</span>`;
}
// Between the items and the total: the subtotal, fees and tip as they stand. The tax and the total are fields.
const restOf = (n) => (n.charge > 0 && n.charge >= n.sub ? extrasParts({ charge: n.charge, tax: n.tax, fees: n.fees, items: [{ cents: n.sum }] })
  .map(([label, c]) => [label, label === 'Fees' || n.tax == null ? c - n.inSub : c]) : []); // fees printed with the items are already in the subtotal
function reviewStatus() {
  const n = reviewNumbers();
  const line = (label, c) => `<li><span>${label}</span><span class="money">${fmt(c)}</span></li>`;
  const showTip = S.tip == null; // with a tip button on, its amount sits beside the buttons
  return `<ul class="lines">${line('Subtotal', n.sub)}${restOf(n).filter(([label, c]) => c > 0 && label !== 'Tax' && (label !== 'Tip' || showTip)).map(([label, c]) => line(label, c)).join('')}</ul>`;
}
function reviewWarn() {
  const n = reviewNumbers();
  if (!(n.charge > 0)) return '';
  if (n.charge < n.sub) return '<p class="banner warn">The total is less than the items. Check it.</p>';
  if (n.tax != null && !(n.tax >= 0 && n.tax + n.fees <= n.charge - n.sum)) return '<p class="banner warn">The tax doesn’t fit between the items and the total. Check it.</p>';
  return '';
}
function tipHtml() {
  const n = reviewNumbers();
  if ((!S.auto && S.base == null && S.receipt) || !n.sub) return ''; // the receipt already has the tip
  const chip = (v, label, sub) => `<button type="button" class="tip" data-act="tip" data-v="${v}" aria-pressed="${String(S.tip) === String(v)}"><b>${label}</b><small class="money">${sub}</small></button>`;
  return `<p class="tip-q" id="tipQ">Left a tip?</p><div class="tips" role="group" aria-labelledby="tipQ">${TIPS.map((p) => chip(p, p + '%', fmt(Math.round(n.sub * p / 100)))).join('')}${chip('custom', 'Other', S.tip === 'custom' && S.tipCents ? fmt(S.tipCents) : 'Amount')}</div>
    ${S.tip === 'custom' ? `<div class="adorn tip-amt"><span aria-hidden="true">$</span><input id="tipAmt" class="in money" inputmode="decimal" aria-label="Tip in dollars" value="${S.tipCents ? dollars(S.tipCents) : ''}" placeholder="Tip" autocomplete="off"></div>` : ''}`;
}
const reviewParts = () => [['#reviewStatus', reviewStatus()], ['#reviewWarn', reviewWarn()], ['#matchNote', matchNote()], ['#tipBox', tipHtml()]];
function refreshReview() {
  syncCharge();
  for (const [sel, h] of reviewParts()) if (sel !== '#tipBox' || !$('#tipAmt') || document.activeElement !== $('#tipAmt')) setHTML($(sel), h); // never under a finger that's typing
  reviewDock();
}
function renderReview() {
  syncCharge();
  const rc = S.receipt || {};
  const notes = [];
  if (rc.gratuity) notes.push(`This receipt already includes a ${fmt(Math.round(rc.gratuity * 100))} gratuity, so no extra tip is needed.`);
  if (rc.tip && rc.tip_included_in_total === false) notes.push(`Includes the ${fmt(Math.round(rc.tip * 100))} tip written below the total.`);
  app.innerHTML = `
    <h1>${S.receipt ? 'Look right?' : 'Add the items'}</h1>
    <div class="title-row"><label class="sr" for="tTitle">Name this tab</label>
      <input id="tTitle" class="title-in" value="${esc(S.title)}" placeholder="Name this tab" maxlength="60" autocomplete="off">
      ${S.photo ? `<button type="button" class="photo-chip" data-act="photo"><img src="${S.photo}" alt=""><span>See photo</span></button>` : ''}</div>
    ${S.receipt ? '<p class="note intro">Tap anything that’s off to fix it.</p>' : ''}
    <div class="items-edit${S.receipt ? ' read' : ''}" id="itemsEdit">${S.items.map(itemRow).join('')}</div>
    <div class="under-items"><p id="matchNote" class="note" role="status" aria-live="polite"></p><button type="button" class="link" data-act="addline">+ Add a line</button></div>
    <div class="card totals">
      <div id="reviewStatus" role="status" aria-live="polite"></div>
      ${S.tax || S.askTax ? `<label class="tot-line" for="tax"><span>Tax</span><span class="adorn"><span aria-hidden="true">$</span><input id="tax" class="in money" inputmode="decimal" value="${esc(S.tax)}" placeholder="0.00" autocomplete="off"></span></label>` : ''}
      <div id="tipBox"></div>
      <label class="tot-line big" for="charge"><span>Total</span><span class="adorn"><span aria-hidden="true">$</span><input id="charge" class="in money" inputmode="decimal" value="${esc(S.charge)}" placeholder="0.00" autocomplete="off"></span></label>
      <div id="reviewWarn" role="status" aria-live="polite"></div>
      ${notes.map((n) => `<p class="note">${esc(n)}</p>`).join('')}
      ${S.tax || S.askTax ? '' : '<p class="note ask">Want tax shown separately? <button type="button" class="link" data-act="addtax">Add the tax</button></p>'}
    </div>
    <div class="sh-foot"><button type="button" class="link" data-act="restart">Start over</button></div>`;
  for (const [sel, h] of reviewParts()) setHTML($(sel), h);
  reviewDock();
}
// A line reads as a line until it's tapped: scanned lines are nearly always right, so they don't start as a form.
const isRead = (it) => !!S.receipt && !it.open && it.name.trim() && it.price;
const itemRow = (it, k) => (isRead(it) ? `<button type="button" class="il" data-act="editline" data-k="${k}" aria-label="Edit ${esc(it.name)}, ${fmt(toCents(it.price))}">
    <span class="il-q">${esc(it.qty)}</span><span class="il-n">${esc(it.name)}</span><span class="money">${fmt(toCents(it.price))}</span></button>`
  : `<div class="ie" data-k="${k}">
  <input class="in ie-name" data-f="name" aria-label="Item ${k + 1} name" value="${esc(it.name)}" placeholder="Item ${k + 1}" maxlength="60" autocomplete="off">
  <button type="button" class="x" data-act="delline" data-k="${k}" aria-label="Remove item ${k + 1}">×</button>
  <div class="ie-sub">
    <label class="adorn sm"><span>Qty</span><input class="in" data-f="qty" aria-label="Item ${k + 1} quantity" inputmode="numeric" value="${esc(it.qty)}"></label>
    <label class="adorn sm price"><span>$</span><input class="in money" data-f="price" aria-label="Item ${k + 1} line total in dollars" inputmode="decimal" value="${esc(it.price)}" placeholder="Line total"></label>
  </div></div>`);

/* Names are optional (anyone with the link can add themselves), and the people you split with before are one
   tap away. Who gets paid is a form the first time and a line after that; the two rare cases, someone else
   paid and an even split, are asked about quietly at the end. */
function renderPeople() {
  const other = S.paidBy === 'other';
  const taken = (n) => S.people.some((x) => sameName(x, n)) || (S.hostName && sameName(S.hostName, n)) || (other && S.payer.name && sameName(S.payer.name, n));
  const groups = crews().filter((c) => c.names.length > 1 && c.names.some((n) => !taken(n))).slice(0, 3);
  const known = [...new Map(crews().flatMap((c) => c.names).map((n) => [n.toLowerCase(), n])).values()].filter((n) => !taken(n)).slice(0, 8);
  const extra = WAYS.slice(1).some((k) => (other ? S.payer[k] : S[k]));
  const pre = other ? 'p_' : '', from = other ? S.payer : S;
  const ways = `${payField('venmo', from.venmo, pre, other ? 'Their Venmo username' : undefined)}
      <details class="more-ways" ${extra ? 'open' : ''}><summary>Cash App, PayPal, Zelle or Apple Cash</summary>${WAYS.slice(1).map((k) => payField(k, from[k], pre, other ? `Their ${PAY[k].field}` : undefined)).join('')}</details>`;
  const you = `<label class="f" for="hostName" style="margin-top:0">Your name</label><input id="hostName" class="in" value="${esc(S.hostName)}" maxlength="24" autocomplete="given-name" placeholder="Your name">`;
  const mine = WAYS.filter((k) => S[k]);
  const set = !S.editMe && profile.name && S.hostName.trim() && mine.length;
  const payee = other ? `<div class="card">
      <label class="f" for="payerName" style="margin-top:0">Who paid</label><input id="payerName" class="in" value="${esc(S.payer.name)}" maxlength="24" autocomplete="off" autocapitalize="words" placeholder="Their name">
      ${ways}</div>
    <div class="card">${you}</div>`
    : set ? `<div class="card payee"><span class="grow"><b>${esc(S.hostName)}</b><small class="muted">${esc(mine.map((k) => PAY[k].name).join(', '))}</small></span><button type="button" class="link" data-act="editme">Change</button></div>`
      : `<div class="card">${you}${ways}</div>`;
  app.innerHTML = `
    <h1>Who was there?</h1>
    <p class="lede">Add who you can. Anyone else adds themselves from the link.</p>
    ${groups.length ? `<div class="crews">${groups.map((c) => `<button type="button" class="crew" data-act="addcrew" data-id="${esc(c.id)}"><b>${esc(c.names.slice(0, 3).join(', '))}${c.names.length > 3 ? ` +${c.names.length - 3}` : ''}</b><small>Same group again</small></button>`).join('')}</div>` : ''}
    <form id="addForm" class="row2" autocomplete="off"><label class="sr" for="addName">Add people</label><input id="addName" class="in" placeholder="Name (or several, with commas)" maxlength="200" enterkeyhint="done" autocapitalize="words"><button class="btn soft" type="submit" style="flex:0 0 auto">Add</button></form>
    ${known.length ? `<div class="chips known" role="group" aria-label="People you’ve split with">${known.map((n) => `<button type="button" class="chip add" data-act="addknown" data-n="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>` : ''}
    <div class="chips" id="chips">${S.people.map((n, k) => `<span class="chip">${av({ name: n, color: k + 1 })}${esc(n)}<button type="button" data-act="delname" data-k="${k}" aria-label="Remove ${esc(n)}">×</button></span>`).join('')}</div>
    <h2>${other ? 'Who gets paid back' : 'You get paid back'}</h2>
    ${payee}
    <p class="note ask">${other ? 'You paid after all? <button type="button" class="link" data-act="paidby" data-v="me">Switch back to you</button>' : 'Someone else paid? <button type="button" class="link" data-act="paidby" data-v="other">Set it up for them</button>'}</p>
    <p class="note ask">${S.mode === 'even' ? 'Splitting evenly between everyone. <button type="button" class="link" data-act="mode" data-v="items">Split by what each had</button>' : 'Everyone shared everything? <button type="button" class="link" data-act="mode" data-v="even">Split it evenly</button>'}</p>
`;
  showDock('<button type="button" class="btn wide" data-act="create">Create the tab</button>', 'people');
  $('#addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const names = $('#addName').value.split(/[,\n]/).map((n) => n.replace(/\s+/g, ' ').trim().slice(0, 24)).filter(Boolean);
    if (names.length) { addNames(names); $('#addName').focus(); }
  });
}
function addNames(names) {
  for (const n of names) if (!S.people.some((x) => sameName(x, n)) && !(S.hostName && sameName(S.hostName, n))) S.people.push(n);
  saveDraft(); renderPeople();
}

// The field already shows @ or $, so a typed one is dropped.
function dropPrefix(e) {
  const k = e.target.id.replace(/^p_/, ''), w = PAY[k];
  if (w && (k === 'venmo' || k === 'cashapp') && e.target.value.startsWith(w.pre)) e.target.value = e.target.value.slice(1);
}
document.addEventListener('input', dropPrefix, true);
app.addEventListener('input', (e) => {
  if (tabId) return;
  const row = e.target.closest('.ie');
  if (row) { S.items[Number(row.dataset.k)][e.target.dataset.f] = e.target.value; refreshReview(); saveDraft(); return; }
  if (e.target.id === 'charge') { S.charge = e.target.value; S.auto = !S.charge.trim(); S.tip = null; refreshReview(); } // cleared: work it out again
  if (e.target.id === 'tax') { S.tax = e.target.value; refreshReview(); }
  if (e.target.id === 'tipAmt') { const c = toCents(e.target.value); S.tipCents = c > 0 ? c : 0; S.auto = true; refreshReview(); }
  if (e.target.id === 'tTitle') S.title = e.target.value;
  if (e.target.id === 'hostName') S.hostName = e.target.value;
  if (WAYS.includes(e.target.id)) S[e.target.id] = e.target.value;
  if (e.target.id === 'payerName') S.payer.name = e.target.value;
  if (e.target.id.startsWith('p_') && WAYS.includes(e.target.id.slice(2))) S.payer[e.target.id.slice(2)] = e.target.value;
  saveDraft();
});

function validItems() {
  const out = [];
  for (const [k, it] of S.items.entries()) {
    if (!it.name.trim() && !it.price) continue;
    const cents = toCents(it.price), qty = Number(it.qty || 1);
    if (!it.name.trim()) throw new Error(`Line ${k + 1} needs a name`);
    if (!Number.isInteger(cents) || cents < 0) throw new Error(`Check the price on line ${k + 1}`);
    if (!Number.isInteger(qty) || qty < 1) throw new Error(`Check the quantity on line ${k + 1}`);
    out.push({ name: it.name.trim(), qty, cents });
  }
  if (!out.length) throw new Error('Add at least one item');
  return out;
}

async function createTab() {
  let items;
  try { items = validItems(); } catch (e) { toast(e.message); return; }
  const charge = toCents(S.charge);
  if (!Number.isInteger(charge) || charge <= 0) { toast('Enter what the card was charged'); go('review'); return; }
  const { tax, fees } = reviewNumbers();
  if (tax != null && !(tax >= 0)) { toast('Check the tax'); go('review'); return; }
  const other = S.paidBy === 'other';
  if (other && !S.payer.name.trim()) { toast('Enter who paid'); $('#payerName').focus(); return; }
  if (!S.hostName.trim()) { toast('Enter your name'); $('#hostName').focus(); return; }
  if (other && S.payer.name.trim().toLowerCase() === S.hostName.trim().toLowerCase()) { toast('You’re both the payer and yourself. If you paid, tap “Switch back to you”.'); return; }
  const btn = document.querySelector('[data-act="create"]'); btn.disabled = true;
  try {
    const title = S.title.trim() || `Tab · ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
    const mine = Object.fromEntries(WAYS.map((k) => [k, (S[k] || '').trim()]));
    const payer = other ? { hostName: S.payer.name.trim(), ...Object.fromEntries(WAYS.map((k) => [k, (S.payer[k] || '').trim()])), organizer: S.hostName.trim() } : { hostName: S.hostName.trim(), ...mine };
    const d = await post({ op: 'create', title, ...payer, items, charge, tax, fees, people: S.people, mode: S.mode, private: S.private, device: DEVICE, scan: S.scan || 'typed' });
    // Your profile stays yours, even when the tab is for someone else.
    store.set('tab-profile', JSON.stringify({ name: S.hostName.trim(), ...mine, private: S.private }));
    store.set('tab-draft', null);
    tabId = d.id; hostKey = d.hostKey; me = d.state.organizer || HOST; isHost = true;
    store.set('tab-host:' + tabId, hostKey); store.set('tab-me:' + tabId, me);
    history.pushState(null, '', '/t/' + tabId);
    T = d.state; view = 'people';
    rememberTab(); rememberCrew();
    renderAll(); poll(); window.scrollTo(0, 0);
  } catch (e) { toast(e.message); btn.disabled = false; }
}

function startClick(e) {
  if (tabId) return;
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'type') { scanRun++; S.busy = false; S.warming = false; S.receipt = null; S.scan = null; S.base = null; if (!S.items.length) S.items = [{ name: '', qty: 1, price: '' }, { name: '', qty: 1, price: '' }]; go('review'); app.querySelector('.ie input').focus(); }
  if (a === 'resume') { Object.assign(S, readJSON('tab-draft', {})); go('review'); }
  if (a === 'discard') { const was = store.get('tab-draft'); store.set('tab-draft', null); renderStart(); toast('Draft discarded', { undo: () => { store.set('tab-draft', was); renderStart(); } }); }
  if (a === 'photo') openSheet({ type: 'photo' });
  if (a === 'addline') { S.items.push({ name: '', qty: 1, price: '', open: true }); saveDraft(); renderStart(); const ins = app.querySelectorAll('.ie'); ins[ins.length - 1].querySelector('input').focus(); }
  if (a === 'editline') { const k = Number(b.dataset.k); S.items[k].open = true; renderReview(); const el = app.querySelector(`.ie[data-k="${k}"] [data-f="price"]`); if (el) { el.focus(); el.select(); } }
  if (a === 'tip') {
    const v = b.dataset.v === 'custom' ? 'custom' : Number(b.dataset.v);
    S.tip = S.tip === v ? null : v; S.auto = true; saveDraft(); refreshReview();
    if (S.tip === 'custom') $('#tipAmt').focus();
    saveDraft();
  }
  if (a === 'totip') { const t = $('#tipBox'); if (t.scrollIntoView) t.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }); }
  if (a === 'addknown') addNames([b.dataset.n]);
  if (a === 'addcrew') { const c = crews().find((x) => x.id === b.dataset.id); if (c) addNames(c.names); }
  if (a === 'editme') { S.editMe = true; renderPeople(); $('#hostName').focus(); }
  if (a === 'paidby') { S.paidBy = b.dataset.v; saveDraft(); renderPeople(); if (S.paidBy === 'other') $('#payerName').focus(); }
  if (a === 'mode') { S.mode = b.dataset.v; saveDraft(); renderPeople(); }
  if (a === 'delline') { S.items.splice(Number(b.dataset.k), 1); saveDraft(); renderStart(); }
  if (a === 'toPeople') { try { validItems(); } catch (err) { toast(err.message); return; } const c = toCents(S.charge); if (!Number.isInteger(c) || c <= 0) { toast('Enter what the card was charged'); $('#charge').focus(); return; } S.items.forEach((it) => { it.open = false; }); go('people'); }
  if (a === 'addtax') { S.askTax = true; renderReview(); $('#tax').focus(); }
  if (a === 'restart') {
    const was = JSON.stringify(S);
    Object.assign(S, { items: [], charge: '', tax: '', askTax: false, receipt: null, check: null, scan: null, title: '', photo: null, auto: true, base: null, tip: null, tipCents: 0 });
    store.set('tab-draft', null); go('photo');
    toast('Started over', { undo: () => { Object.assign(S, JSON.parse(was)); go('review'); } });
  }
  if (a === 'delname') { S.people.splice(Number(b.dataset.k), 1); saveDraft(); renderPeople(); }
  if (a === 'create') createTab();
}
app.addEventListener('click', startClick);

/* ======================================================================
   A tab
   ====================================================================== */
let T = null;
let view = 'items';
let editFor = null; // whose items the item controls change, when not your own
let editReturn = null; // where Done goes once editing someone else's items
const pend = new Map(); // even split: "item|person" -> 1 (in) or 0 (out), not yet saved
let pendOps = []; // itemized: slot changes not yet saved, in order
const openPeople = new Set();
const openCards = new Set(); // person cards the viewer has expanded
let showLeft = false; // the folded list of unclaimed items has been opened
let landed = false; // whether this person has been shown where they start: their bill, or the items if they have none
let fixing = false; // came to the items from the bill, so Back returns to it
let sheet = null;
let lastActivity = Date.now();
let payReturn = null; // { amt, how } while someone is off paying
const leaving = new Set(); // people the host removed, hidden while Undo is offered; sent when it goes
let arrangement = null; // which items sat in "Needs someone" when the list was opened; rows stay put until you come back
let shownView = null; // the view on screen, so the switch's pill can slide from it
let popAfter = null; // the control just tapped, which pops once the page redraws

/* Undo for a payment: marking paid undoes with "unpaid"; undoing a payment puts the same amount back.
   Offered only when that gets the person back exactly as they were. */
const undoPaid = (p) => (T.people[p] && T.people[p].paid == null ? () => act({ op: 'unpaid', p }, 'Payment undone') : undefined);
function undoUnpaid(p) {
  const was = T.people[p];
  if (!was || !was.paid || was.waived || (was.ok && !isHost)) return undefined;
  return () => act({ op: 'paid', p, amount: was.paid, how: 'other' }, 'Payment put back');
}
async function removePerson(p) {
  const name = nameOf(p);
  const card = app.querySelector(`details.pc[data-p="${p}"]`);
  await collapse(card && card.closest('.person-card'));
  leaving.add(p); openPeople.delete(p); openCards.delete(p);
  if (editFor === p) editFor = null;
  renderAll();
  const send = () => { if (leaving.delete(p)) act({ op: 'remove', p }); };
  toast(`Removed ${name}. Their items are open again.`, { undo: () => { leaving.delete(p); renderAll(); }, done: send });
}

function units(i, p) {
  const k = i + '|' + p;
  if (pend.has(k)) return pend.get(k);
  return T.out && T.out[i] && T.out[i][p] ? 0 : 1;
}
const isOut = (i, p) => units(i, p) === 0;
// The tab as this phone sees it: saved slots plus taps that haven't synced yet.
function viewT() {
  if (!pendOps.length || T.mode === 'even') return T;
  const slots = {};
  for (const it of T.items) slots[it.id] = slotsOf(T, it).map((x) => x.slice());
  for (const c of pendOps) {
    const sl = slots[c.i]; if (!sl) continue;
    if (c.a === 'take') { const k = sl.findIndex((x) => !x.length); if (k >= 0) sl[k] = [c.p]; }
    if (c.a === 'join' && sl[c.k] && !sl[c.k].includes(c.p)) sl[c.k].push(c.p);
    if (c.a === 'leave' && sl[c.k]) sl[c.k] = sl[c.k].filter((x) => x !== c.p);
  }
  return Object.assign({}, T, { slots });
}
const slotsNow = (it) => slotsOf(viewT(), it);
const count = (it, p) => (T.mode === 'even' ? units(it.id, p) : slotsNow(it).filter((x) => x.includes(p)).length);
const people = () => peopleOf(T).filter((p) => !leaving.has(p.id));
const compute_ = () => compute(viewT(), { isOut });
const nameOf = (p) => (T.people[p] ? T.people[p].name : 'Someone');
const showAll = () => isHost || !T.private; // friends see everyone's totals unless the host keeps them private
const tabLink = (query = '') => `${location.origin}/t/${tabId}${query}`;

function accept(st) {
  if (!st || typeof st.rev !== 'number') return;
  if (T && st.rev < T.rev) return;
  st.items = (st.items || []).map((it) => Object.assign({}, it, { name: tidyName(it.name, it.qty) }));
  st.payer = st.payer || {};
  const was = T;
  T = st;
  if (isHost) greet(was);
  if (me && !T.people[me]) { me = null; store.set('tab-me:' + tabId, null); toast('You’re no longer on this tab. Pick your name again.'); }
  if (editFor && !T.people[editFor]) editFor = null;
  renderAll();
}

// The host hears each person arrive the first time they open the tab, and the group is saved for next time.
function greet(was) {
  rememberCrew();
  if (!was) return;
  const came = peopleOf(T).filter((p) => p.here && p.id !== me && p.id !== HOST && !(was.people[p.id] && was.people[p.id].here)).map((p) => p.name);
  if (came.length && !app.querySelector('.invite')) toast(came.length > 2 ? `${came.slice(0, -1).join(', ')} and ${came.at(-1)} are in` : `${came.join(' and ')} ${came.length > 1 ? 'are' : 'is'} in`);
}

let flushT = null, flushing = false;
function scheduleFlush(ms = 250) { clearTimeout(flushT); flushT = setTimeout(flush, ms); }
async function flush() {
  if (flushing) { scheduleFlush(150); return; }
  if (!pend.size && !pendOps.length) return;
  flushing = true;
  try {
    if (pendOps.length) {
      const sent = pendOps.slice();
      const r = await post(body({ op: 'slots', changes: sent }));
      pendOps = pendOps.slice(sent.length);
      accept(r.state);
    }
    if (pend.size) {
      const changes = [...pend].map(([k, u]) => { const [i, p] = k.split('|'); return { i, p, u }; });
      const r = await post(body({ op: 'claims', changes }));
      changes.forEach((c) => { const k = c.i + '|' + c.p; if (pend.get(k) === c.u) pend.delete(k); });
      accept(r.state);
    }
  } catch (e) {
    if (e.status >= 400 && e.status < 500 && e.status !== 409) { pend.clear(); pendOps = []; toast(e.message); await poll(true); }
    else { if (e.status !== 409) online(false); scheduleFlush(e.status === 409 ? 400 : 3000); }
  } finally { flushing = false; }
}
async function act(b, okMsg, undo) {
  try { const r = await post(body(b)); accept(r.state); if (okMsg) toast(okMsg, { undo }); return r; } catch (e) { toast(e.message); poll(true); return null; }
}

let pollT = null, polling = false;
function schedulePoll() {
  clearTimeout(pollT);
  if (document.hidden || !T) return;
  const C = compute_();
  const mine = me && C.byId[me];
  const settledMe = me && me !== HOST && mine && mine.settled;
  const busy = Date.now() - lastActivity < 180000;
  const ms = T.closed ? 60000 : settledMe ? 60000 : busy ? 3000 : 15000;
  pollT = setTimeout(() => poll(), ms);
}
async function poll(full) {
  if (polling && !full) return;
  polling = true;
  try {
    const r = await fetch(`${API}?t=${tabId}` + (T && !full ? `&rev=${T.rev}` : ''), { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (r.status === 404) {
      if (hostKey && !T) {
        // A tab started on a preview: bring it over once, using the host key.
        try { const m = await post({ op: 'import', t: tabId, key: hostKey }); isHost = true; me = m.state.organizer || HOST; store.set('tab-me:' + tabId, me); view = 'people'; accept(m.state); toast('Your tab is on the live site now. Share the new link.'); return; } catch (e) { /* not importable */ }
      }
      renderMissing(d.error); return;
    }
    if (!r.ok) throw new Error(String(r.status));
    online(true);
    if (!d.same) accept(d);
  } catch (e) {
    online(false);
    if (!T) app.innerHTML = '<p class="muted" role="status">Can’t load the tab. Check your connection; it will keep trying.</p>';
  } finally { polling = false; schedulePoll(); }
}
function renderMissing(msg) {
  app.innerHTML = `<h1>Tab not found</h1><p class="lede">${esc(msg || 'Check the link.')}</p><a class="btn" href="/">Start a new tab</a>`;
  $('#dock').hidden = true;
  $('#backBtn').hidden = false;
}

/* ---------- Rendering a tab ---------- */
function renderAll() {
  if (!tabId) return renderStart();
  if (!T) return;
  if (!me && linkPerson && T.people[linkPerson]) setMe(linkPerson, true);
  const C = compute_();
  $('#title').textContent = document.title = T.title || 'Tab';
  $('#subtitle').textContent = `${fmt(T.charge)} · paid by ${T.payer.name}${T.closed ? ' · closed' : ''}`;
  const mp = me && T.people[me];
  // Checks and highlights take the colour of whoever the taps are for.
  const target = mp ? T.people[who()] : null;
  document.documentElement.style.setProperty('--me', target ? pc(target) : PALETTE[0]);
  $('#newBtn').hidden = false;
  $('#backBtn').hidden = false; // the home-screen app has no address bar, so the way back is on the page
  const btn = $('#meBtn');
  btn.hidden = !mp;
  if (mp) setHTML(btn, `${av(mp)}<span class="nm">${esc(mp.name)}${isHost ? ' · host' : ''}</span>`);
  // Picking a name and reading your bill get the whole screen: no header, no dock.
  if (mp && !landed) { landed = true; if (!isHost) view = hasBill(C.byId[me]) ? 'bill' : 'items'; }
  if (mp && view === 'bill' && !hasBill(C.byId[me])) view = isHost ? 'people' : 'items';
  if (view === 'people' && !showAll()) view = 'items';
  document.body.classList.toggle('focus', !isHost && (!mp || view === 'bill'));
  if (!mp) { renderJoin(C); $('#dock').hidden = true; if (sheet) closeSheet(); return; }
  if (view === 'bill') {
    setHTML(app, billHtml(C)); shownView = view; $('#dock').hidden = true;
    if (sheet) renderSheet(C);
    return;
  }
  let html = '';
  if (T.closed) html += canPay(C.byId[me]) ? `<p class="banner">This tab is closed to changes. You can still pay ${esc(T.payer.name)}.</p>` : `<p class="banner ok">This tab is closed. Thanks, everyone.</p>`;
  if (showAll()) {
    html += `<div class="seg" role="group" aria-label="View"><span class="seg-pill" style="--i:${view === 'people' ? 0 : 1}" aria-hidden="true"></span>
      <button type="button" data-act="view" data-v="people" aria-pressed="${view === 'people'}">${isHost ? 'Overview' : 'People'}</button>
      <button type="button" data-act="view" data-v="items" aria-pressed="${view === 'items'}">Items</button></div>`;
  }
  html += view === 'people' ? peoplePanel(C) : itemsList(C);
  setHTML(app, html);
  slidePill();
  renderDock(C);
  if (sheet) renderSheet(C);
  if (popAfter) { anim(app.querySelector(popAfter), [{ transform: 'scale(.82)' }, { transform: 'scale(1)' }], 'pop'); popAfter = null; }
}
// The switch's pill slides from where it was; the page under it changes at once.
function slidePill() {
  const pill = app.querySelector('.seg-pill');
  if (pill && shownView && shownView !== view) {
    const at = (v) => `translateX(calc(${v === 'people' ? 0 : 1} * (100% + 3px)))`;
    anim(pill, [{ transform: at(shownView) }, { transform: at(view) }], 'slide');
  }
  shownView = view;
}

function renderJoin(C) {
  const list = people().filter((p) => p.id !== HOST || isHost);
  setHTML(app, `
    <h1>Who are you?</h1>
    <p class="lede">${esc(T.payer.name)} paid${/^Tab( ·|$)/.test(T.title || 'Tab') ? ` ${fmt(T.charge)}` : ` for ${esc(T.title)}`}. Tap your name.</p>
    <div class="names">${list.map((p) => {
      const r = C.byId[p.id];
      const tag = p.paid != null && r.owed <= SLACK ? '<small class="pill ok">Paid</small>' : '';
      return `<button type="button" class="name-btn" data-act="pick" data-p="${p.id}">${av(p, 'lg')}<span><b>${esc(p.name)}</b>${tag}</span></button>`;
    }).join('')}</div>
    ${T.closed ? '' : `<form id="joinForm" class="row2" autocomplete="off"><label class="sr" for="joinName">Your name</label>
      <input id="joinName" class="in" placeholder="Not listed? Type your name" maxlength="24" enterkeyhint="go" autocapitalize="words">
      <button class="btn" type="submit" style="flex:0 0 auto">Join</button></form>`}`);
}

// Whose items the item controls change: the host can switch to editing someone else's.
const who = () => (editFor && T.people[editFor] ? editFor : me);
const shortName = (p) => (p === me ? 'You' : p === HOST ? T.payer.name : nameOf(p));

// "Nick ×4, Anna" or "Ryan, Haven & Christina" or "Everyone but Ben"
function holders(it, inf) {
  if (!inf.ent.length) return '';
  if (T.mode === 'even') {
    const all = people().length;
    if (inf.ent.length >= all) return 'Everyone';
    const outs = people().filter((p) => !inf.ent.some(([id]) => id === p.id)).map((p) => shortName(p.id));
    return outs.length <= 2 ? `Everyone but ${outs.join(' and ')}` : inf.ent.map(([id]) => shortName(id)).join(', ');
  }
  const groups = new Map();
  for (const sl of inf.slots) if (sl.length) { const k = sl.join('+'); groups.set(k, (groups.get(k) || 0) + 1); }
  return [...groups].map(([k, n]) => {
    const names = k.split('+').map(shortName);
    const who_ = names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0];
    return n > 1 ? `${who_} ×${n}` : who_;
  }).join(', ');
}

// The host taps items for one person at a time; this strip picks who.
function assignStrip(C) {
  const t = who();
  const list = people();
  return `<div class="assign"><p class="assign-label">${t === me ? 'Tapping for <b>you</b>. Tap a name to do theirs.' : `Editing <b>${esc(nameOf(t))}</b>’s items. Tap what they had.`}</p>
    <div class="assign-people" role="group" aria-label="Whose items">${list.map((p) => {
      const r = C.byId[p.id];
      return `<button type="button" class="who-chip" data-act="assignto" data-p="${p.id}" aria-pressed="${p.id === t}" style="--pc:${pc(p)}">${av(p)}<span><b>${p.id === me ? 'You' : esc(p.name)}</b><small class="money">${fmt(r ? r.total : 0)}</small></span></button>`;
    }).join('')}</div></div>`;
}

function itemsList(C) {
  const even = T.mode === 'even';
  const target = who();
  let html = '';
  if (isHost && !T.closed) html += assignStrip(C);
  else if (editFor && T.people[editFor]) {
    html += `<div class="banner edit" role="status"><span>Editing <b>${esc(nameOf(editFor))}</b>’s items. Tap to add or remove.</span>
      <button type="button" class="btn sm soft" data-act="editdone">Done</button></div>`;
  } else if (!T.closed) {
    if (even) html += `<p class="note intro">Untick anything you didn’t have.</p>`; // itemized: the bar below already says "Tap what you had"
  }
  // Rows sort into the two groups when you arrive, then stay where they are while you tap.
  const key = `${target}|${T.items.map((it) => it.id).join()}`;
  if (!arrangement || arrangement.key !== key) arrangement = { key, needs: new Set(T.items.filter((it) => !C.info[it.id].done).map((it) => it.id)) };
  const needs = T.items.filter((it) => arrangement.needs.has(it.id));
  const taken = T.items.filter((it) => !arrangement.needs.has(it.id));
  if (needs.length) {
    const left = needs.filter((it) => !C.info[it.id].done).length;
    html += `<h2 class="group">${even ? 'Nobody had these' : 'Needs someone'} <span class="count${left ? ' pend' : ' ok'}">${left || '✓'}</span></h2>
      <div class="rows">${needs.map((it) => itemRowHtml(it, C, target)).join('')}</div>`;
  }
  if (taken.length) {
    html += `<h2 class="group">${even ? 'Shared' : 'Claimed'} <span class="count ok">${taken.length}</span></h2>
      <div class="rows">${taken.map((it) => itemRowHtml(it, C, target)).join('')}</div>`;
  }
  return html;
}

function itemRowHtml(it, C, target) {
  const inf = C.info[it.id], even = T.mode === 'even';
  const mine = count(it, target) > 0;
  const forName = target === me ? '' : ` for ${nameOf(target)}`;
  const price = !even && it.qty > 1 ? `${fmt(it.cents / it.qty)} each` : fmt(it.cents);
  const meta = [`<span class="money">${price}</span>`];
  const h = holders(it, inf);
  meta.push(h ? `<span class="who">${esc(h)}</span>` : `<span class="st">${even ? 'Nobody' : 'No one yet'}</span>`);
  if (!even && it.qty > 1 && inf.left > 0 && inf.ent.length) meta.push(`<span class="st pend">${inf.left} of ${it.qty} left</span>`);
  const share = inf.out[target];
  if (mine && share != null && Math.round(share) !== it.cents) meta.push(`<b class="money">${target === me ? 'Yours' : esc(nameOf(target)) + '’s'} ${fmt(share)}</b>`);
  const addedBy = T.by && T.by[it.id] && T.by[it.id][target];
  if (!editFor && addedBy && addedBy !== target && (mine || even)) meta.push(`<span class="tag">${even ? 'Changed' : 'Added'} by ${esc(shortName(addedBy))}</span>`);
  const name = esc(it.name);
  if (!even && it.qty > 1) {
    return `<div class="row slotted${mine ? ' mine' : ''}"><div class="row-top">
      <button type="button" class="r-main" data-act="item" data-i="${it.id}" aria-label="${name}: who had each one">
        <span class="r-name">${name} <span class="muted">×${it.qty}</span></span><span class="r-meta">${meta.join('')}</span></button>
      ${T.closed ? '' : `<button type="button" class="mini" data-act="item" data-i="${it.id}" aria-label="Who had each ${name}">Edit</button>`}</div>
      ${slotsHtml(it, inf, target)}</div>`;
  }
  const ctl = T.closed ? ''
    : `<button type="button" class="mini" data-act="item" data-i="${it.id}" aria-label="Who shared ${name}">Split</button>
       <button type="button" class="tick" data-act="toggle" data-i="${it.id}" aria-pressed="${mine}" aria-label="${name}${forName}">${CHECK}</button>`;
  return `<div class="row${mine ? ' mine' : ''}">
    <button type="button" class="r-main" data-act="item" data-i="${it.id}" aria-label="${name}: who had it">
      <span class="r-name">${name}</span><span class="r-meta">${meta.join('')}</span></button>
    ${ctl}</div>`;
}

// One slot per unit on the receipt. A slot shows who had it: one initial, or
// two for a shared one ("H C"), or "+" when it's open.
function slotFace(ps) {
  if (!ps.length) return { face: '+', style: '' };
  const cols = ps.map((p) => pc(T.people[p]));
  const style = cols.length === 1 ? `--pc:${cols[0]}` : `--pc:${cols[0]};background:linear-gradient(135deg,${cols[0]} 50%,${cols[1]} 50%)`;
  const face = ps.length === 1 ? initial(T.people[ps[0]].name) : ps.length === 2 ? ps.map((p) => initial(T.people[p].name)).join('') : `${initial(T.people[ps[0]].name)}+${ps.length - 1}`;
  return { face: esc(face), style };
}
function slotsHtml(it, inf, target) {
  const name = esc(it.name);
  const slots = inf.slots.map((ps, k) => {
    const n = `${name} ${k + 1} of ${it.qty}`;
    const names = ps.map(shortName);
    const label = !ps.length ? `${n}: open, tap to take it${target === me ? '' : ` for ${esc(nameOf(target))}`}`
      : ps.includes(target) ? `${n}: ${esc(names.join(' and '))}. Tap to ${target === me ? 'give yours back' : `take ${esc(nameOf(target))} off`}`
        : `${n}: ${esc(names.join(' and '))}. Tap if ${target === me ? 'you' : esc(nameOf(target))} shared it`;
    const cls = !ps.length ? 'slot open' : ps.includes(target) ? 'slot mine' : 'slot taken';
    const { face, style } = slotFace(ps);
    return `<button type="button" class="${cls}${ps.length > 1 ? ' shared' : ''}" ${style ? `style="${style}"` : ''} data-act="slot" data-i="${it.id}" data-k="${k}" data-owner="${ps.join('+')}" aria-label="${label}" ${T.closed ? 'disabled' : ''}>${face}</button>`;
  }).join('');
  return `<div class="slots" role="group" aria-label="${name}, one per drink or plate">${slots}</div>`;
}

// [card style, words] for a person's status.
function statusOf(r) {
  const p = r.p;
  if (p.id === HOST) return ['', 'Paid the bill'];
  if (p.waived && r.settled) return ['done', p.paid ? `Paid ${fmt(p.paid)}, rest let go` : 'Let go'];
  if (p.paid != null && r.owed <= SLACK) return p.ok ? ['done', 'Paid ✓'] : ['check', isHost ? `Says they paid ${fmt(p.paid)}` : `Paid ${fmt(p.paid)}`];
  if (p.paid != null) return ['due', `Paid ${fmt(p.paid)}, owes ${fmt(r.owed)} more`];
  if (!r.total) return ['', 'No items yet'];
  return ['due', `Owes ${fmt(r.owed)}`];
}

// Where the bill stands: the payer's own share, what's back, what's owed, and what nobody has claimed.
function peoplePanel(C) {
  const others = C.res.filter((r) => r.p.id !== HOST && !leaving.has(r.p.id));
  let html = '';

  if (isHost && !T.closed && !WAYS.some((k) => T.payer[k])) {
    html += `<div class="card open-card"><div class="card-h"><h3>Friends can’t pay ${payerYou('you')} from here yet</h3></div>
      <p class="note">Add ${payerYou('your', `${esc(T.payer.name)}’s`)} Venmo, Cash App, PayPal, Zelle or Apple Cash and they’ll get a pay button with the amount filled in.</p>
      <div class="acts"><button type="button" class="btn sm soft" data-act="settings">Add a way to pay</button></div></div>`;
  }
  // Until someone picks something there is nothing for the host to chase: the next step is getting the table in.
  const fresh = isHost && !T.closed && !T.pool && (T.mode === 'even' ? !others.some((r) => r.p.paid != null) : !T.items.some((it) => C.info[it.id].ent.length));
  if (fresh) html += inviteCard();
  else if (C.openItems.length || Math.abs(C.pool) > SLACK) {
    const n = C.openItems.length;
    // While people are still picking, what's left is news, not a to-do list: it stays folded, with who you're waiting on.
    const waiting = T.closed ? [] : others.filter((r) => !r.lines.length && r.p.paid == null).map((r) => r.p.name);
    const fold = isHost && n > 0 && waiting.length > 0;
    if (fold && !C.byId[me].lines.length && !waiting.includes(nameOf(me))) waiting.unshift('you');
    const head = `<div class="card-h"><h3>${n ? `${plural(n, 'item')} not claimed yet` : 'Not covered yet'}</h3><b class="money">${fmt(C.pool)}</b></div>`;
    html += fold ? `<details class="card open-card left" ${showLeft ? 'open' : ''}><summary>${head}<p class="note">Waiting on ${esc(waiting.length > 3 ? `${waiting.slice(0, 2).join(', ')} and ${waiting.length - 2} more` : waiting.join(', ').replace(/, ([^,]*)$/, ' and $1'))}<span class="chev" aria-hidden="true"></span></p></summary>` : `<div class="card open-card">${head}`;
    if (n) {
      html += `<ul class="lines">${C.openItems.map((it) => {
        const inf = C.info[it.id];
        const what = T.mode !== 'even' && it.qty > 1 ? `${inf.left} × ${it.name}` : it.name;
        return `<li><span>${esc(what)}</span>${isHost ? `<button type="button" class="btn sm ghost" data-act="assign" data-i="${it.id}">Who had it?</button>` : `<button type="button" class="btn sm ghost" data-act="item" data-i="${it.id}">I had it</button>`}</li>`;
      }).join('')}</ul>`;
    }
    if (!T.closed && isHost && n < T.items.length) { // offered once someone has claimed something
      html += `<div class="acts"><button type="button" class="btn sm ghost" data-act="pool" data-v="spread">Split across everyone who hasn’t paid</button>
        <button type="button" class="btn sm ghost" data-act="pool" data-v="cover">${payerYou('I’ll cover it', `${esc(T.payer.name)} covers it`)}</button></div>`;
    }
    html += fold ? '</details>' : '</div>';
  } else if (T.pool) {
    html += `<p class="banner ok">${T.pool === 'spread' ? 'Anything unclaimed is split across everyone who hasn’t paid.' : `${payerYou('You’re', esc(T.payer.name) + ' is')} covering anything unclaimed.`}${isHost ? ' <button type="button" class="link" data-act="pool" data-v="none">Undo</button>' : ''}</p>`;
  }

  html += `<h2 class="group">People <span class="count">${others.length + 1}</span></h2>
    <div class="stack">${[C.byId[HOST], ...others].map((r) => personCard(r)).join('')}</div>
    ${T.closed || !isHost ? '' : `<form id="addPerson" class="row2" style="margin-top:12px" autocomplete="off"><label class="sr" for="addPersonName">Add someone</label>
      <input id="addPersonName" class="in" placeholder="Add someone" maxlength="24" autocapitalize="words"><button class="btn soft" type="submit" style="flex:0 0 auto">Add</button></form>`}`;

  if (!isHost) return html;
  const allDone = C.allPaid || (others.every((r) => r.settled || !r.total) && Math.abs(C.pool) <= SLACK);
  const owing = others.filter((r) => !r.settled && r.owed > SLACK).length;
  const row = (a, label, sub = '') => `<button type="button" class="list-row" data-act="${a}"><span class="grow"><b>${label}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</span>${CHEV}</button>`;
  html += `<h2 class="group">Tab</h2><div class="rows">
    ${owing && !T.closed ? row('remindall', 'Nudge the group', `${plural(owing, 'person owes', 'people owe')} ${payerYou('you')}`) : ''}
    ${T.closed ? '' : row('qr', 'Show the QR code')}
    ${row('settings', 'Tab settings')}
    ${row('newtab', 'Start a new tab')}
    ${/^deploy-preview-/.test(location.hostname) ? `<a class="list-row" href="${LIVE}/t/${tabId}#h=${encodeURIComponent(hostKey)}"><span class="grow"><b>Open on the live site</b></span>${CHEV}</a>` : ''}
    ${T.closed ? row('reopen', 'Reopen the tab') : row('close', 'Close the tab', allDone ? 'Everyone’s square' : '')}</div>`;
  return html;
}

// The tab's QR code, drawn here from the friends' link (never the host's). The encoder loads the first time it's needed.
let qr = null;
function qrHtml() {
  if (qr) return `<div class="qr-box">${qr}</div>`;
  import('./qr.mjs').then((x) => { if (!qr) { qr = x.qrSvg(tabLink()); renderAll(); } }, () => {});
  return '<div class="qr-box" aria-hidden="true"></div>';
}
function inviteCard() {
  const here = people().filter((p) => p.here && p.id !== me && p.id !== HOST);
  return `<div class="card invite">${qrHtml()}
    <h3>${T.mode === 'even' ? 'Let everyone pay up' : 'Let the table do it'}</h3>
    <p class="note">${T.mode === 'even' ? 'They scan this or open your link, and see their share.' : 'They scan this or open your link, and tap what they had.'}</p>
    ${here.length ? `<p class="arrived" role="status"><b>${esc(here.map((p) => p.name).join(', '))}</b> ${here.length > 1 ? 'are' : 'is'} in</p>` : ''}
    ${T.mode === 'even' ? '' : '<p class="note ask">Rather do it yourself? <button type="button" class="link" data-act="view" data-v="items">Pick for everyone</button></p>'}</div>`;
}

function personCard(r) {
  const p = r.p, isMe = p.id === me, [cls, status] = statusOf(r);
  const items = r.lines.length
    ? `<ul class="mini-items">${r.lines.map((l) => `<li><span>${esc(l.label)}</span><span class="money">${fmt(l.cents)}</span></li>`).join('')}
       ${r.extras.map((x) => `<li class="muted"><span>${x.label}</span><span class="money">${fmt(x.amt)}</span></li>`).join('')}</ul>`
    : '<p class="note" style="margin:6px 0 0 50px">No items yet.</p>';
  let acts = '';
  let more = '';
  if (!T.closed && !isHost) {
    if (p.id === me) {
      acts += `<button type="button" class="btn sm ghost" data-act="editdone">Edit my items</button>`;
      if (r.owed > SLACK && !r.settled) acts += `<button type="button" class="btn sm soft" data-act="mine">${payLabel()}</button>`;
    }
  } else if (T.closed) { // someone can still pay after the tab closes, so the host can still confirm it
    if (p.id !== HOST && p.paid != null && !p.ok) acts += `<button type="button" class="btn sm soft" data-act="confirm" data-p="${p.id}">Confirm ${fmt(p.paid)}</button>`;
  } else {
    const owes = !r.settled && r.owed > SLACK;
    if (p.id !== HOST && p.paid != null && !p.ok) acts += `<button type="button" class="btn sm soft" data-act="confirm" data-p="${p.id}">Confirm ${fmt(p.paid)}</button>`;
    else if (p.id !== HOST && p.id !== me && owes) acts += `<button type="button" class="btn sm soft" data-act="remind" data-p="${p.id}">Remind</button>`;
    acts += `<button type="button" class="btn sm ghost" data-act="editfor" data-p="${p.id}">${p.id === me ? 'Edit my items' : 'Edit items'}</button>`;
    if (p.id === me && !paidIt() && owes) acts += `<button type="button" class="btn sm soft" data-act="mine">${payLabel()}</button>`;
    if (p.id !== HOST) {
      if (p.paid != null && !p.ok && owes && p.id !== me) more += `<button type="button" class="btn sm ghost" data-act="remind" data-p="${p.id}">Remind</button>`;
      if (owes) more += `<button type="button" class="btn sm ghost" data-act="markpaid" data-p="${p.id}">Mark paid</button>`;
      if (p.paid != null && r.owed > SLACK) more += `<button type="button" class="btn sm ghost" data-act="waive" data-p="${p.id}">Let the ${fmt(r.owed)} go</button>`;
      if (p.paid != null) more += `<button type="button" class="btn sm ghost" data-act="unpaid" data-p="${p.id}">Undo payment</button>`;
      if (p.id !== T.organizer) more += `<button type="button" class="btn sm danger" data-act="remove" data-p="${p.id}">Remove ${esc(p.name)}</button>`;
    }
  }
  const n = r.lines.length;
  return `<div class="card person-card ${cls === 'due' && r.total ? 'due' : cls}">
    <details class="pc" data-p="${p.id}" ${openCards.has(p.id) ? 'open' : ''}>
    <summary class="pc-head">${av(p, 'md')}<span class="p-name"><b>${isMe ? 'You' : esc(p.name)}</b><small class="st-${cls || 'none'}">${esc(status)}${n ? ` · ${plural(n, 'item')}` : ''}</small></span><b class="money pc-total">${fmt(r.total)}</b><span class="chev" aria-hidden="true"></span></summary>
    ${items}
    ${r.locked ? '<p class="note" style="margin-left:50px">Locked when they paid, so later changes won’t move it.</p>' : ''}
    </details>
    ${acts ? `<div class="acts">${acts}${more ? `<details class="more-acts" data-p="${p.id}" ${openPeople.has(p.id) ? 'open' : ''}><summary class="btn sm ghost" aria-label="More for ${esc(p.name)}">More</summary><div class="acts">${more}</div></details>` : ''}</div>` : ''}
  </div>`;
}

function linesHtml(r) {
  if (!r.lines.length) return '<p class="note">Nothing claimed yet.</p>';
  return `<ul class="lines">${r.lines.map((l) => `<li><span>${esc(l.label)}</span><span class="money">${fmt(l.cents)}</span></li>`).join('')}
    ${r.extras.map((x) => `<li class="muted"><span>${x.label}</span><span class="money">${fmt(x.amt)}</span></li>`).join('')}
    <li class="tot"><span>Total</span><span class="money">${fmt(r.total)}</span></li></ul>`;
}

/* The bill: one person's page. What they had, tax, tip, the total and one way to pay. Everything else is
   a quiet line at the bottom. It's where a friend lands, and where Pay goes. */
const hasBill = (r) => me !== HOST && !!r && (r.total > 0 || r.p.paid != null);
function billHtml(C) {
  const r = C.byId[me], name = esc(r.p.name), payer = esc(T.payer.name), owes = canPay(r);
  const ways = waysHere();
  const already = (r.p.paid || 0), letGo = r.p.waived || 0;
  const top = owes ? `<h1><span>${already ? `${name}, you still owe ${payer}` : `${name}, you owe ${payer}`}</span><strong class="money">${fmt(r.owed)}</strong></h1>`
    : `<h1><span class="ok-text">✓ You’re all set, ${name}</span><strong class="money">${fmt(r.total)}</strong></h1>`;
  const minus = (label, c) => `<li><span>${label}</span><span class="money">−${fmt(c)}</span></li>`;
  const after = already || letGo ? `${already ? minus(`You paid${r.p.ok ? ` (${payer} confirmed it)` : ''}`, already) : ''}${letGo ? minus(`${payer} let go`, letGo) : ''}` : '';
  const open = C.openItems.length;
  const ask = owes && open && !T.closed && !T.pool ? `<p class="note ask">${plural(open, 'item')} on the tab ${open === 1 ? 'isn’t' : 'aren’t'} claimed. Had one? <button type="button" class="link" data-act="fixitems">Add it</button></p>` : '';
  return `<section class="bill">${top}
    ${linesHtml(r)}${after ? `<ul class="lines after">${after}</ul>` : ''}${ask}
    <div class="bill-foot">${owes ? payButton(ways[0], r.owed) : ''}
      <div class="bill-links">${owes && ways.length ? '<button type="button" class="link" data-act="ways">Pay another way</button>' : ''}
      <button type="button" class="link" data-act="wrong">Something wrong?</button></div>${owes && ways[0] === 'zelle' ? ZELLE_NOTICE : ''}</div></section>`;
}
function showBill() { view = 'bill'; fixing = false; editFor = null; editReturn = null; arrangement = null; renderAll(); window.scrollTo(0, 0); }

/* The dock is the one place each person's key number lives, pinned while they scroll. When that number
   changes (a claim, a payment, a fixed line) it counts to its new value and gives a small pop, so the
   change is seen without being looked for. Quick, and it never holds anything up. */
let dockKey = null, dockNum = null, dockTick = 0;
function showDock(html, key, num) {
  $('#dock').hidden = false;
  setHTML($('#dockIn'), html);
  $('#dockIn').classList.toggle('bare', !html.includes('dock-sum'));
  // The dock's solid button is the next step on every screen, so it glows. Every glow spins on one clock,
  // so a dock rebuilt mid-spin picks up where the last one was.
  const g = $('#dockIn > .btn:not(.ghost)');
  if (g && !g.classList.contains('glow')) { g.classList.add('glow'); g.style.setProperty('--glow-t', `${-(performance.now() % 3200)}ms`); }
  const el = $('#dockIn .dock-sum strong');
  const was = dockKey === key ? dockNum : null;
  dockKey = key; dockNum = num;
  if (!el || num == null || was == null || was === num || still()) return;
  const run = ++dockTick, t0 = performance.now(), ms = 260;
  el.textContent = fmt(was); // count from the old number, not a one-frame flash of the new one
  const step = (now) => {
    if (run !== dockTick) return;
    const k = Math.min(1, Math.max(0, (now - t0) / ms)), e = 1 - Math.pow(1 - k, 3); // a frame's clock can read just before t0
    el.textContent = fmt(Math.round(was + (num - was) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  anim(el, [{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], 'pop');
}
// Whether this phone's person has something to pay. A closed tab stops item changes, not payments.
const canPay = (r) => me !== HOST && r.owed > SLACK;
const payLabel = () => (T.payer.name.length <= 10 ? `Pay ${esc(T.payer.name)}` : 'Pay now');
function renderDock(C) {
  if (editFor && T.people[editFor]) {
    const r = C.byId[editFor];
    showDock(`<div class="dock-sum" aria-live="polite"><span>${esc(nameOf(editFor))}’s total</span><strong class="money">${fmt(r.total)}</strong><small>Tax and tip included</small></div>
      <button type="button" class="btn" data-act="editdone">Done</button>`, 'p:' + editFor, r.total);
    return;
  }
  const r = C.byId[me];
  let left, right = '', num = null;
  if (me === HOST) {
    const open = Math.max(0, C.pool), owed = C.res.reduce((s, x) => s + (x.p.id === HOST || x.settled ? 0 : Math.max(0, x.owed)), 0);
    num = C.collected;
    left = `<span>Paid back to you</span><strong class="money">${fmt(C.collected)}</strong><small class="money">${open > SLACK ? `${fmt(open)} not claimed yet` : owed > SLACK ? `${fmt(owed)} still owed` : 'Everyone’s square'}</small>`;
    right = T.closed ? '' : '<button type="button" class="btn" data-act="share">Share link</button>';
  } else if (r.p.paid != null && r.owed <= SLACK) {
    num = r.total;
    left = `<span>You’re all set</span><strong class="money">${fmt(r.total)}</strong><small>${r.p.ok ? `${esc(T.payer.name)} confirmed it` : 'Marked as paid'}</small>`;
    right = '<button type="button" class="btn ghost" data-act="mine">Details</button>';
  } else if (!r.total) {
    num = 0;
    left = `<span>Your total</span><strong class="money">$0.00</strong><small>${T.mode === 'even' ? 'Tap items you had' : 'Tap what you had'}</small>`;
  } else {
    num = r.owed;
    left = `<span>${r.p.paid != null ? 'Still to pay' : 'Your total'}</span><strong class="money">${fmt(r.owed)}</strong><small>Tax and tip included</small>`;
    right = `<button type="button" class="btn" data-act="mine">${payLabel()}</button>`;
  }
  showDock(`<div class="dock-sum" aria-live="polite">${left}</div>${right}`, 'p:' + me, num);
}

/* ---------- Sheets ---------- */
/* GymBuddy's sheet: rises from the bottom edge on the surface spring while the scrim fades in, slides
   back down however it closes, and moves to a new sheet by easing its height. */
const dlg = $('#sheet'), panel = $('#sheetPanel'), scrim = $('#scrim'), sheetWrap = $('#sheetWrap');
let closing = null, resizing = null;
const sheetC = () => (T ? compute_() : null);
function openSheet(s) {
  const b = $('#sheetBody');
  if (dlg.open && !closing) { // already up: swap what it shows, easing the height from wherever it is now
    const h0 = panel.offsetHeight;
    if (resizing) { resizing.cancel(); resizing = null; } // measure the new sheet's own height, not a resize in flight
    sheet = s; b._h = null; renderSheet(sheetC()); b.scrollTop = 0;
    const h1 = panel.offsetHeight;
    if (Math.abs(h1 - h0) > 1) {
      const a = resizing = anim(panel, [{ height: `${h0}px` }, { height: `${h1}px` }], 'surface');
      if (a) { panel.style.overflow = 'hidden'; a.finished.catch(() => {}).then(() => { if (resizing === a) { resizing = null; panel.style.overflow = ''; } }); }
    }
    anim(b, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 'enter');
    return;
  }
  // Reopened on its way out: rise from where it is rather than dropping back to the bottom edge.
  const from = closing ? `translateY(${liveY(panel)}px)` : 'translateY(100%)';
  const fade = closing ? getComputedStyle(scrim).opacity : 0;
  if (closing) { closing = null; stopSheetMotion(); }
  sheet = s; b._h = null; renderSheet(sheetC());
  // Hold the start pose inline before the dialog appears. Safari can paint a just-opened dialog a frame
  // before its animation starts, which flashes the whole sheet in place before it drops and slides up.
  // The inline pose covers that frame and is let go once the animation is really running.
  const moving = !still() && !!panel.animate;
  if (moving) { panel.style.transform = from; scrim.style.opacity = String(fade); }
  if (!dlg.open) {
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    // Safari focuses the first button inside and scrolls to show it while the panel is still below the
    // screen, which jolts the content mid-rise. Focus the panel itself and undo any such scroll before the first frame.
    panel.focus({ preventScroll: true });
    dlg.scrollTop = 0; sheetWrap.scrollTop = 0; b.scrollTop = 0;
  }
  fitSheet();
  if (!moving) return;
  const rise = anim(panel, [{ transform: from }, { transform: 'translateY(0)' }], 'surface');
  const dim = anim(scrim, [{ opacity: fade }, { opacity: 1 }], 'enter');
  const pose = String(fade);
  // Let go of the held pose once each animation is running, unless a finger has taken the sheet meanwhile.
  if (rise) rise.ready.then(() => { if (panel.style.transform === from) panel.style.transform = ''; }, () => {});
  else panel.style.transform = '';
  if (dim) dim.ready.then(() => { if (scrim.style.opacity === pose) scrim.style.opacity = ''; }, () => {});
  else scrim.style.opacity = '';
}
function stopSheetMotion() {
  for (const el of [panel, scrim]) if (el.getAnimations) el.getAnimations().forEach((x) => x.cancel());
  resizing = null;
  panel.style.transform = ''; panel.style.overflow = ''; scrim.style.opacity = '';
  dlg.classList.remove('exiting');
}
/** Closes the sheet. The page is usable again at once (the dialog closes now and only its slide down
    remains, untouchable); speed is a finger's px/ms when a flick closed it, so the slide carries on at
    that speed instead of starting again from rest. */
function closeSheet(speed = 0) {
  sheet = null;
  if (!dlg.open || closing) return;
  const tok = closing = {};
  const moving = !still() && !!panel.animate;
  const at = moving ? liveY(panel) : 0, scrim0 = moving ? getComputedStyle(scrim).opacity : 0; // mid-rise, mid-drag or at rest
  hold(panel, ['transform']); hold(scrim, ['opacity']);
  if (dlg.close) dlg.close(); else dlg.removeAttribute('open');
  document.body.appendChild($('#toasts'));
  const done = () => {
    if (closing !== tok) return; // reopened meanwhile
    closing = null;
    const b = $('#sheetBody'); b._h = null; b.innerHTML = '';
    stopSheetMotion();
  };
  if (!moving) { done(); return; }
  dlg.classList.add('exiting');
  const left = Math.max(1, panel.offsetHeight - at);
  let opts = { duration: dur('exit') + 20, easing: EXIT_EASE, fill: 'forwards' };
  if (speed > 0) {
    // Start at the finger's speed and never slower than a brisk exit; the curve's opening slope matches the release.
    const duration = Math.round(Math.min(240, Math.max(90, left / Math.max(speed, 1))));
    const y1 = Math.min(0.4, (0.4 * speed * duration) / left);
    opts = { duration, easing: `cubic-bezier(.4, ${y1.toFixed(3)}, 1, 1)`, fill: 'forwards' };
  }
  const a = panel.animate([{ transform: `translateY(${at}px)` }, { transform: 'translateY(100%)' }], opts);
  scrim.animate([{ opacity: scrim0 }, { opacity: 0 }], opts);
  a.finished.catch(() => {}).then(done);
}
dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); }); // Escape
// Belt and braces for browsers without overflow: clip: if anything scrolls the dialog, put it straight back.
for (const el of [dlg, sheetWrap]) el.addEventListener('scroll', () => { if (el.scrollTop) el.scrollTop = 0; });
scrim.addEventListener('click', () => closeSheet());

/* The sheet stays in the part of the screen the keyboard leaves visible. */
const vv = window.visualViewport;
function fitSheet() { if (!vv) return; sheetWrap.style.setProperty('--vv-top', `${vv.offsetTop}px`); sheetWrap.style.setProperty('--vv-h', `${vv.height}px`); }
if (vv) { vv.addEventListener('resize', fitSheet); vv.addEventListener('scroll', fitSheet); }

/* Drag down to close, from the grab bar and title, or from the content when it's scrolled to the top.
   Far (140 px or 35%) or fast (0.5 px/ms) closes from where the finger let go; otherwise it springs back.
   Text fields keep their own gestures. */
{
  const START = 8, FAR = 140, FLICK = 0.5;
  let g = null;
  panel.addEventListener('touchstart', (e) => {
    g = null;
    if (e.touches.length !== 1 || closing || e.target.closest('input, textarea, select')) return;
    for (let el = e.target; el && el !== panel; el = el.parentElement) if (el.scrollTop > 0) return; // scroll back up first
    g = { x: e.touches[0].clientX, y: e.touches[0].clientY, dy: 0, on: null, trail: [] };
  }, { passive: true });
  panel.addEventListener('touchmove', (e) => {
    if (!g || g.on === false) return;
    const p = e.touches[0];
    if (g.on === null) {
      const dx = p.clientX - g.x, dy = p.clientY - g.y;
      if (Math.hypot(dx, dy) < START) return;
      g.on = dy > 0 && dy > Math.abs(dx);
      if (!g.on) return;
      g.y += START; // the dead zone doesn't count, so the sheet doesn't jump when it starts following
      // Caught while still rising or springing back: hold it where it is and follow the finger from there.
      g.base = liveY(panel); g.fade = +getComputedStyle(scrim).opacity;
      hold(panel, ['transform']); hold(scrim, ['opacity']);
      panel.classList.add('dragging');
    }
    e.preventDefault();
    g.dy = Math.max(0, g.base + p.clientY - g.y);
    panel.style.transform = `translateY(${g.dy}px)`;
    // The dim picks up from where it was when caught and clears as the sheet reaches the bottom edge.
    const h = panel.offsetHeight, room = Math.max(1, h - g.base);
    scrim.style.opacity = String(Math.max(0, g.fade * (1 - Math.max(0, g.dy - g.base) / room)));
    g.trail.push([p.clientY, e.timeStamp]); if (g.trail.length > 5) g.trail.shift();
  }, { passive: false });
  const end = (e) => {
    const d = g; g = null;
    if (!d || !d.on) return;
    panel.classList.remove('dragging');
    const [a, z] = [d.trail[0], d.trail[d.trail.length - 1]];
    const speed = a && z && z[1] > a[1] ? (z[0] - a[0]) / (z[1] - a[1]) : 0;
    if (e.type === 'touchend' && (d.dy > Math.min(FAR, panel.offsetHeight * 0.35) || (speed > FLICK && d.dy > 24))) {
      if (sheet && sheet.type === 'paycheck') payReturn = null;
      closeSheet(Math.max(0, speed));
      return;
    }
    const at = panel.style.transform;
    panel.style.transform = ''; scrim.style.opacity = '';
    if (at) anim(panel, [{ transform: at }, { transform: 'translateY(0)' }], 'surface');
  };
  panel.addEventListener('touchend', end);
  panel.addEventListener('touchcancel', end);
}
const done = (label = 'Done') => `<button type="button" class="btn ghost wide" data-act="close-sheet">${label}</button>`;

// Zelle asks for this wherever its badge appears.
const ZELLE_NOTICE = '<p class="note fine">Zelle, the Zelle related marks, and the color purple are registered trademarks or otherwise claimed by Early Warning Services, LLC.</p>';
// The button for one way to pay, in that app's colours. With none listed, all there is to do is say you paid.
function payButton(k, amt) {
  const payer = esc(T.payer.name);
  if (!k) return `<p class="note center">${T.payer.applecash ? `${payer} takes Apple Cash, which needs an iPhone.` : `${payer} hasn’t added Venmo or another app.`} Pay them however you usually do, then mark it here.</p><button type="button" class="btn wide" data-act="other">I paid ${payer}</button>`;
  const shared = `class="btn wide pay-btn app-pay ${k}" data-act="pay" data-how="${k}" data-amt="${amt}" aria-label="Pay ${fmt(amt)} with ${PAY[k].name}"`;
  const face = `<span class="money">Pay ${fmt(amt)}</span>${LOGOS[k]}`;
  if (k === 'zelle') return `<button type="button" ${shared}>${face}</button><p class="note center">Copies ${esc(T.payer.zelle)}, to send with Zelle® in your bank app.</p>`;
  if (k === 'applecash') return `<a ${shared} href="${esc(PAY[k].url(T.payer[k]))}">${face}</a><p class="note center">Opens Messages to ${payer}. Tap +, then Apple Cash.</p>`;
  return `<a ${shared} href="${PAY[k].url(T.payer[k], amt, T.title || 'Tab')}" target="_blank" rel="noopener">${face}</a>`;
}
function tapPay(b) {
  const amt = Number(b.dataset.amt), how = b.dataset.how;
  if (how === 'zelle') copyText(T.payer.zelle, `Copied. Send ${fmt(amt)} with Zelle in your bank app.`);
  afterPay(amt, how);
}

function renderSheet(C) {
  const b = $('#sheetBody');
  const s = sheet;
  if (!s) return;
  if (s.type === 'photo') {
    setHTML(b, `<div class="sh"><h2 id="sheetTitle">The receipt</h2><p class="sub">Pinch to zoom.</p><img class="receipt-img" src="${S.photo || ''}" alt="The receipt photo"><div class="sh-foot">${done()}</div></div>`);
    return;
  }
  if (!T) return;
  if (s.type === 'item') {
    const it = T.items.find((x) => x.id === s.i); if (!it) { closeSheet(); return; }
    const inf = C.info[it.id], even = T.mode === 'even';
    const k = Math.min(s.k || 0, it.qty - 1);
    const t = who();
    const order = [t, ...people().map((p) => p.id).filter((id) => id !== t)];
    const slot = even ? null : inf.slots[k];
    const isIn = (pid) => (even ? units(it.id, pid) > 0 : slot.includes(pid));
    const rows = order.map((pid) => {
      const p = T.people[pid], label = pid === me ? 'You' : esc(p.name);
      return `<div class="prow">${av(p)}<span class="grow">${label}</span>
        <button type="button" class="tick" style="--me:${pc(p)}" data-act="s-toggle" data-p="${pid}" aria-pressed="${isIn(pid)}" aria-label="${label} had ${even || it.qty < 2 ? esc(it.name) : `number ${k + 1}`}">${CHECK}</button></div>`;
    }).join('');
    const title = `<h2 id="sheetTitle">${esc(it.name)} <span class="muted money">${fmt(it.cents)}</span></h2>`;
    if (even || it.qty < 2) {
      const sub = even ? 'Everyone ticked splits it evenly.' : 'Tick everyone who had it. It’s split evenly between them.';
      setHTML(b, `<div class="sh">${title}<p class="sub">${sub}</p>${rows}<div class="sh-foot">${done()}</div></div>`);
      return;
    }
    // Several on the receipt: how many each person had, then (optionally) who shared a single one.
    const open = inf.slots.filter((x) => !x.length).length;
    const counts = order.map((pid) => {
      const p = T.people[pid], label = pid === me ? 'You' : esc(p.name);
      const n = inf.slots.filter((x) => x.includes(pid)).length;
      const shared = inf.slots.filter((x) => x.length > 1 && x.includes(pid)).length;
      return `<div class="prow">${av(p)}<span class="grow">${label}${shared ? ` <span class="muted">(${shared} shared)</span>` : ''}</span>
        <span class="stepper"><button type="button" data-act="s-dec" data-p="${pid}" aria-label="One fewer for ${label}" ${n ? '' : 'disabled'}>−</button><output aria-label="${label} has">${n}</output><button type="button" data-act="s-inc" data-p="${pid}" aria-label="One more for ${label}" ${open ? '' : 'disabled'}>+</button></span></div>`;
    }).join('');
    const strip = `<div class="slots sheet-slots" role="group" aria-label="Each one on the receipt">${inf.slots.map((ps, j) => {
      const { face, style } = slotFace(ps);
      const cls = !ps.length ? 'open' : ps.includes(t) ? 'mine' : 'taken';
      return `<button type="button" class="slot ${cls}${ps.length > 1 ? ' shared' : ''}${s.share && j === k ? ' picked' : ''}" ${style ? `style="${style}"` : ''} data-act="s-pick" data-k="${j}" aria-pressed="${!!s.share && j === k}" aria-label="Number ${j + 1}: ${ps.length ? esc(ps.map(shortName).join(' and ')) : 'open'}. Tap to choose who shared it">${face}</button>`;
    }).join('')}</div>`;
    let share = '';
    if (s.ask && slot.length && !slot.includes(t)) {
      share += `<div class="banner"><p style="margin:0 0 8px">Number ${k + 1} is ${esc(slot.map(shortName).join(' and '))}’s. Did ${t === me ? 'you' : esc(nameOf(t))} share it?</p>
        <button type="button" class="btn sm" data-act="s-yes">Yes, ${t === me ? 'I' : esc(nameOf(t))} shared it</button></div>`;
    }
    if (s.share) {
      share += `<h3 class="sheet-h">Who shared number ${k + 1}?</h3>${rows}
        ${slot.length ? `<button type="button" class="btn ghost wide" data-act="s-all" style="margin-top:10px">Same people for all ${it.qty}</button>` : ''}`;
    }
    setHTML(b, `<div class="sh">${title}
      <p class="sub">${it.qty} on the receipt at ${fmt(it.cents / it.qty)} each. ${open ? `${open} still open.` : 'All accounted for.'}</p>
      ${strip}
      <h3 class="sheet-h">How many each person had</h3>${counts}
      ${share || '<p class="note">If two people shared one, tap it above to pick who.</p>'}
      <div class="sh-foot">${done()}</div></div>`);
  } else if (s.type === 'qr') {
    setHTML(b, `<div class="sh invite"><h2 id="sheetTitle">${esc(T.title || 'The tab')}</h2><p class="sub">Point a phone’s camera at this to open the tab.</p>${qrHtml()}
      <div class="sh-foot"><button type="button" class="btn wide" data-act="share">Share link</button>${done()}</div></div>`);
  } else if (s.type === 'mine') { // the payer's own share; everyone else has a bill
    const r = C.byId[me];
    setHTML(b, `<div class="sh"><h2 id="sheetTitle">Your share <span class="money">${fmt(r.total)}</span></h2>
      ${linesHtml(r)}<div class="sh-foot">${done('Close')}</div></div>`);
  } else if (s.type === 'ways') {
    const r = C.byId[me];
    if (!canPay(r)) { closeSheet(); return; }
    setHTML(b, `<div class="sh"><h2 id="sheetTitle">Pay another way</h2>
      <div class="sh-foot">${waysHere().slice(1).map((k) => payButton(k, r.owed)).join('')}
      <button type="button" class="btn ghost wide" data-act="other">I already paid ${esc(T.payer.name)}</button>${done('Cancel')}</div>
      ${T.payer.zelle ? ZELLE_NOTICE : ''}</div>`);
  } else if (s.type === 'wrong') {
    const row = (act, label, sub) => `<button type="button" class="list-row" data-act="${act}"><span class="grow"><b>${label}</b><small class="muted">${sub}</small></span>${CHEV}</button>`;
    setHTML(b, `<div class="sh"><h2 id="sheetTitle">Something wrong?</h2><div class="rows flat">
      ${T.closed ? '' : row('fixitems', 'Change what I had', 'Add, remove or split an item')}
      ${showAll() ? row('seetab', 'See the whole tab', 'Everyone’s items and totals') : ''}
      ${C.byId[me].p.paid != null ? row('unpaid-me', 'Undo my payment', `You marked ${fmt(C.byId[me].p.paid)} as paid`) : ''}
      ${isHost ? '' : row('switch', `I’m not ${esc(T.people[me].name)}`, 'Pick a different name')}</div>
      <div class="sh-foot">${done('Close')}</div></div>`);
  } else if (s.type === 'paycheck') {
    setHTML(b, `<div class="sh"><h2 id="sheetTitle">Did your ${wayName(s.how)} payment go through?</h2><p class="sub">Mark it so ${esc(T.payer.name)} knows you’re square.</p>
      <div class="sh-foot"><button type="button" class="btn wide" data-act="paidyes" data-amt="${s.amt}">Yes, I paid ${fmt(s.amt)}</button>${done('Not yet')}</div></div>`);
  } else if (s.type === 'other' || s.type === 'markpaid') {
    if (b.querySelector('#amount')) return; // keep what they're typing
    const who = s.type === 'other' ? me : s.p;
    const r = C.byId[who];
    b._h = null;
    b.innerHTML = `<div class="sh"><h2 id="sheetTitle">${s.type === 'other' ? 'How much did you send?' : `What did ${esc(nameOf(who))} pay?`}</h2>
      <p class="sub">${s.type === 'other' ? 'Cash, Apple Cash, anything. Put in what you actually sent.' : 'Put in what they actually paid you.'}</p>
      <form id="amountForm"><label class="sr" for="amount">Amount in dollars</label>
      <div class="adorn big"><span aria-hidden="true">$</span><input id="amount" class="in money" inputmode="decimal" value="${dollars(Math.max(0, r.owed))}" autocomplete="off"></div>
      <div class="sh-foot"><button class="btn wide" type="submit">Save</button>${done('Cancel')}</div></form></div>`;
  } else if (s.type === 'close') {
    setHTML(b, `<div class="sh"><h2 id="sheetTitle">Close the tab?</h2><p class="sub">Nobody can change their items after this. You can reopen it.</p>
      <div class="sh-foot"><button type="button" class="btn wide" data-act="close-yes">Close the tab</button>${done('Cancel')}</div></div>`);
  } else if (s.type === 'settings') {
    if (b.querySelector('#settingsForm')) return; // keep what they're typing
    b._h = null;
    b.innerHTML = `<div class="sh"><h2 id="sheetTitle">Tab settings</h2>
      <form id="settingsForm" autocomplete="off">
      <label class="f" for="sTitle">Name of the tab</label><input id="sTitle" class="in" maxlength="60" value="${esc(T.title || '')}">
      <h3 class="sheet-h">How friends pay ${payerYou('you')}</h3>
      <p class="sub">Fill in any you use. Friends get a button for each.</p>
      ${WAYS.map((k) => payField(k, T.payer[k])).join('')}
      <label class="switch" style="margin-top:18px"><input type="checkbox" id="sPrivate" ${T.private ? 'checked' : ''}><span class="track" aria-hidden="true"></span><span><b>Keep totals private</b><span>Friends see only their own total, not everyone’s.</span></span></label>
      <div class="sh-foot"><button class="btn wide" type="submit">Save</button>${done('Cancel')}</div></form>
      <div class="sh-foot"><button type="button" class="link" data-act="copyhost">Copy the host link, to manage this tab from another phone</button><button type="button" class="link" data-act="report">See the report</button></div></div>`;
  } else if (s.type === 'who') {
    if (b.querySelector('#renameInput')) return;
    const p = T.people[me];
    b._h = null;
    b.innerHTML = `<div class="sh"><h2 id="sheetTitle">You’re ${esc(p.name)}</h2><p class="sub">Fix your name, or switch if this isn’t you.</p>
      <form id="renameForm"><label class="sr" for="renameInput">Your name</label><input id="renameInput" class="in" maxlength="24" value="${esc(p.name)}">
      <div class="sh-foot"><button class="btn wide" type="submit">Save name</button>
      ${me === HOST ? '' : `<button type="button" class="btn ghost wide" data-act="switch">I’m not ${esc(p.name)}</button>`}${done('Close')}</div></form></div>`;
  }
}

/* ---------- Actions on a tab ---------- */
function setUnits(i, p, u) { // even split: in (1) or out (0)
  lastActivity = Date.now();
  pend.set(i + '|' + p, u > 0 ? 1 : 0);
  renderAll(); scheduleFlush();
}
function slotOp(op) { // itemized: take / join / leave a slot
  lastActivity = Date.now();
  pendOps.push(op);
  renderAll(); scheduleFlush();
}
// The tick on a single item: in or out (joining shares it with whoever has it).
function toggleItem(it, p) {
  popAfter = `[data-act="toggle"][data-i="${it.id}"]`;
  if (T.mode === 'even') { setUnits(it.id, p, units(it.id, p) > 0 ? 0 : 1); return; }
  const k = 0, sl = slotsNow(it);
  slotOp({ a: sl[k].includes(p) ? 'leave' : 'join', i: it.id, k, p });
}
const openMine = () => (me === HOST ? openSheet({ type: 'mine' }) : showBill());
function fixItems(to = 'items') { view = to; fixing = true; arrangement = null; if (sheet) closeSheet(); renderAll(); window.scrollTo(0, 0); }
function setMe(id, fromLink) {
  me = id;
  store.set('tab-me:' + tabId, id);
  if (id) beacon({ op: 'pick', p: id });
  landed = false;
  arrangement = null;
  rememberTab();
  if (!fromLink) { renderAll(); window.scrollTo(0, 0); }
}
// Back to the list of people (or to your own items), from editing someone else's.
function editDone() {
  const back = editReturn || (editFor && !isHost ? 'people' : null);
  editFor = null; editReturn = null; arrangement = null;
  if (back) view = back; else if (!isHost) view = 'items';
  renderAll(); window.scrollTo(0, 0);
}
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); return true; } catch (e) { toast('Couldn’t copy. Long-press to copy it instead.'); return false; }
}
/* Shares the bare link and nothing else. Messages turns it into a card whose title already says what to
   do (netlify/lib/link-card.mjs), so words around it would only say it twice. */
async function share(url, copied) {
  if (navigator.share) { try { await navigator.share({ url }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; } }
  return copyText(url, copied);
}
function shareLink() {
  track('share_tapped');
  share(tabLink(), 'Link copied. Paste it in the group chat.');
}
function remind(pid) { // their own link: the card has their name and amount, and it opens on their bill
  track('nudge_sent', { to: pid });
  share(tabLink(`?p=${pid}`), `${nameOf(pid)}’s link copied. Send it to them directly.`);
}
function remindAll() { // ?pay only changes the card, to one that asks for the money
  track('nudge_sent');
  share(tabLink('?pay=1'), 'Link copied. Paste it in the group chat.');
}
function afterPay(amt, how) {
  track('pay_tapped', { amount: Math.round(amt) });
  payReturn = { amt, how };
  setTimeout(() => { if (payReturn && !document.hidden) openSheet({ type: 'paycheck', amt: payReturn.amt, how: payReturn.how }); }, 1500);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(pollT); return; }
  lastActivity = Date.now();
  if (payReturn) openSheet({ type: 'paycheck', amt: payReturn.amt, how: payReturn.how });
  if (tabId && T) { poll(); if (pend.size || pendOps.length) scheduleFlush(50); }
});

app.addEventListener('click', (e) => {
  if (!tabId || !T) return;
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  lastActivity = Date.now();
  if (a === 'pick') { setMe(b.dataset.p); return; }
  if (a === 'view') { view = b.dataset.v; editFor = null; editReturn = null; arrangement = null; renderAll(); return; }
  if (a === 'assignto') { editFor = b.dataset.p === me ? null : b.dataset.p; arrangement = null; renderAll(); return; }
  const it = b.dataset.i && T.items.find((x) => x.id === b.dataset.i);
  if (a === 'item' && it) { openSheet({ type: 'item', i: it.id }); return; }
  if (a === 'slot' && it) {
    const k = Number(b.dataset.k), t = who(), sl = slotsNow(it)[k] || [];
    popAfter = `[data-act="slot"][data-i="${it.id}"][data-k="${k}"]`;
    if (!sl.length) slotOp({ a: 'take', i: it.id, p: t });
    else if (sl.includes(t)) slotOp({ a: 'leave', i: it.id, k, p: t });
    else { popAfter = null; openSheet({ type: 'item', i: it.id, k, ask: true, share: true }); }
    return;
  }
  if (a === 'toggle' && it) toggleItem(it, who());
  if (a === 'editfor') { editFor = b.dataset.p === me ? null : b.dataset.p; editReturn = 'people'; view = 'items'; arrangement = null; renderAll(); window.scrollTo(0, 0); return; }
  if (a === 'editdone') { if (!editFor && !isHost) { view = 'items'; arrangement = null; renderAll(); window.scrollTo(0, 0); } else editDone(); return; }
  if (a === 'mine') { openMine(); return; }
  if (a === 'pay') { tapPay(b); return; }
  if (a === 'ways' || a === 'wrong' || a === 'other') { openSheet({ type: a }); return; }
  if (a === 'fixitems') { fixItems(); return; }
  if (a === 'assign' && it) { view = 'items'; editFor = null; arrangement = null; renderAll(); openSheet({ type: 'item', i: it.id }); return; }
  if (a === 'pool') act({ op: 'setup', pool: b.dataset.v === 'none' ? null : b.dataset.v }, b.dataset.v === 'spread' ? 'Split across everyone who hasn’t paid' : b.dataset.v === 'cover' ? payerYou('You’re covering it', `${T.payer.name} is covering it`) : 'Undone');
  if (a === 'remind') remind(b.dataset.p);
  if (a === 'remindall') remindAll();
  if (a === 'markpaid') openSheet({ type: 'markpaid', p: b.dataset.p });
  if (a === 'confirm') act({ op: 'confirm', p: b.dataset.p }, `Confirmed ${nameOf(b.dataset.p)}’s payment`);
  if (a === 'waive') act({ op: 'waive', p: b.dataset.p }, 'Let it go');
  if (a === 'unpaid') act({ op: 'unpaid', p: b.dataset.p }, 'Payment undone', undoUnpaid(b.dataset.p));
  if (a === 'remove') removePerson(b.dataset.p);
  if (a === 'share') shareLink();
  if (a === 'settings') openSheet({ type: 'settings' });
  if (a === 'qr') openSheet({ type: 'qr' });
  if (a === 'newtab') { location.href = '/'; return; }
  if (a === 'report') window.open(`/api/report?t=${tabId}&key=${encodeURIComponent(hostKey)}`, '_blank', 'noopener');
  if (a === 'close') openSheet({ type: 'close' });
  if (a === 'reopen') act({ op: 'reopen' }, 'Tab reopened');
});
app.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.classList && d.classList.contains('more-acts')) { if (d.open) openPeople.add(d.dataset.p); else openPeople.delete(d.dataset.p); }
  if (d.classList && d.classList.contains('left')) showLeft = d.open;
  if (d.classList && d.classList.contains('pc')) { if (d.open) openCards.add(d.dataset.p); else openCards.delete(d.dataset.p); }
}, true);
app.addEventListener('submit', async (e) => {
  if (!tabId || !T) return;
  if (e.target.id === 'joinForm') {
    e.preventDefault();
    const name = $('#joinName').value.trim(); if (!name) return;
    const r = await act({ op: 'join', name });
    if (r && r.person) setMe(r.person);
  }
  if (e.target.id === 'addPerson') {
    e.preventDefault();
    const name = $('#addPersonName').value.trim(); if (!name) return;
    const r = await act({ op: 'add', name }, `Added ${name}`);
    if (r) { $('#addPersonName').value = ''; }
  }
});

$('#meBtn').addEventListener('click', () => openSheet({ type: 'who' }));
/* Back, on every screen but the start screen. Setup goes back a step (through history when the step
   before is there, so the browser's own back stays in line). In a tab, it first finishes editing
   someone's items, then leaves for the start screen, which lists your tabs. */
const PREV = { review: 'photo', people: 'review' };
$('#backBtn').addEventListener('click', () => {
  if (sheet) { closeSheet(); return; }
  if (!tabId) {
    const prev = PREV[S.step];
    if (!prev) return;
    if (((history.state && history.state.depth) || 0) > 0) history.back();
    else { history.replaceState({ step: prev, depth: 0 }, ''); go(prev, false); }
    return;
  }
  if (T && editFor && T.people[editFor]) { editDone(); return; }
  if (T && view === 'bill') { view = 'people'; renderAll(); return; } // only the host sees Back here
  if (T && fixing && hasBill(compute_().byId[me])) { showBill(); return; }
  location.href = '/';
});
$('#dockIn').addEventListener('click', (e) => {
  if (!tabId) { startClick(e); return; } // setup steps keep their next step in the dock
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'mine') openMine();
  if (b.dataset.act === 'share') shareLink();
  if (b.dataset.act === 'editdone') editDone();
});
$('#sheetBody').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b || !sheet) return;
  const a = b.dataset.act, s = sheet;
  lastActivity = Date.now();
  if (a === 'close-sheet') { if (s.type === 'paycheck') payReturn = null; closeSheet(); return; }
  if (!T) return;
  if (a === 'share') { shareLink(); return; }
  if (a === 'report') { window.open(`/api/report?t=${tabId}&key=${encodeURIComponent(hostKey)}`, '_blank', 'noopener'); return; }
  if (a === 'copyhost') { copyText(`${location.origin}/t/${tabId}#h=${hostKey}`, 'Host link copied. Keep it somewhere private.'); return; }
  if (a === 'pay') { tapPay(b); return; }
  if (a === 'unpaid-me') { closeSheet(); act({ op: 'unpaid', p: me }, 'Payment undone', undoUnpaid(me)); return; }
  if (a === 'fixitems') { fixItems(); return; }
  if (a === 'seetab') { fixItems('people'); return; }
  if (a === 'other') { openSheet({ type: 'other' }); return; }
  if (a === 'paidyes') { payReturn = null; closeSheet(); act({ op: 'paid', p: me, amount: Number(b.dataset.amt), how: s.how || 'venmo' }, 'Marked as paid. Thanks!', undoPaid(me)); return; }
  if (a === 'close-yes') { closeSheet(); act({ op: 'close' }, 'Tab closed', () => act({ op: 'reopen' }, 'Tab reopened')); return; }
  if (a === 'switch') { closeSheet(); me = null; store.set('tab-me:' + tabId, null); renderAll(); return; }
  if (s.type === 'item') {
    const it = T.items.find((x) => x.id === s.i); if (!it) return;
    const k = Math.min(s.k || 0, it.qty - 1);
    if (a === 's-pick') { sheet.k = Number(b.dataset.k); sheet.ask = false; sheet.share = true; renderSheet(compute_()); return; }
    if (a === 's-inc') {
      if (!slotsNow(it).some((x) => !x.length)) { toast(`All ${it.qty} are taken. Lower someone first, or tap one to share it.`); return; }
      slotOp({ a: 'take', i: it.id, p: b.dataset.p });
    }
    if (a === 's-dec') {
      const pid = b.dataset.p, sl = slotsNow(it);
      // give back a solo one first, the last one they took
      let j = -1;
      sl.forEach((x, n) => { if (x.length === 1 && x[0] === pid) j = n; });
      if (j < 0) sl.forEach((x, n) => { if (x.includes(pid)) j = n; });
      if (j >= 0) slotOp({ a: 'leave', i: it.id, k: j, p: pid });
    }
    if (a === 's-yes') { sheet.ask = false; sheet.share = true; slotOp({ a: 'join', i: it.id, k, p: who() }); return; }
    if (a === 's-toggle') {
      const pid = b.dataset.p;
      if (T.mode === 'even') setUnits(it.id, pid, units(it.id, pid) > 0 ? 0 : 1);
      else slotOp({ a: slotsNow(it)[k].includes(pid) ? 'leave' : 'join', i: it.id, k, p: pid });
    }
    if (a === 's-all') {
      const ps = slotsNow(it)[k].slice();
      flush().then(() => act({ op: 'shareAll', i: it.id, ps }, `All ${it.qty} shared by ${ps.length}`));
    }
  }
});
$('#sheetBody').addEventListener('submit', (e) => {
  e.preventDefault();
  const s = sheet; if (!s) return;
  if (e.target.id === 'amountForm') {
    const c = toCents($('#amount').value);
    if (!Number.isInteger(c) || c <= 0) { toast('Enter an amount'); return; }
    const p = s.type === 'other' ? me : s.p;
    closeSheet();
    act({ op: 'paid', p, amount: c, how: 'other' }, s.type === 'other' ? 'Recorded. Thanks!' : `Marked ${nameOf(p)} as paid`, undoPaid(p));
  }
  if (e.target.id === 'renameForm') {
    const name = $('#renameInput').value.trim(); if (!name) return;
    closeSheet(); act({ op: 'rename', p: me, name }, 'Name updated');
  }
  if (e.target.id === 'settingsForm') {
    const f = { title: $('#sTitle').value.trim(), private: $('#sPrivate').checked };
    for (const k of WAYS) f[k] = $('#' + k).value.trim();
    act({ op: 'setup', ...f }, 'Settings saved').then((r) => { if (r) closeSheet(); });
  }
});
window.addEventListener('online', () => { if (tabId) { poll(); if (pend.size || pendOps.length) scheduleFlush(50); } });
window.addEventListener('pagehide', () => { if (pend.size || pendOps.length) flush(); if (toastEl) dismissToast(toastEl); }); // a pending remove goes now
window.addEventListener('popstate', (e) => {
  if (!tabId) { // a setup step
    const step = (e.state && e.state.step) || 'photo';
    S.step = step !== 'photo' && !S.items.length ? 'photo' : step;
    if (sheet) closeSheet();
    renderStart(); window.scrollTo(0, 0);
    return;
  }
  if (location.pathname === '/t/' + tabId) { if (sheet) closeSheet(); return; }
  location.reload();
});

/* ---------- Start ---------- */
async function start() {
  installMotion();
  if (!tabId) {
    // A reload keeps the step (it's in history); a fresh visit starts at the top and offers the draft.
    const step = history.state && history.state.step;
    if (step && hasDraft(draft)) { Object.assign(S, draft); S.step = STEPS[step] != null ? step : 'photo'; }
    else history.replaceState({ step: 'photo', depth: 0 }, '');
    renderStart();
    return;
  }
  if (hostKey) {
    let missing = false;
    let organizer;
    try { const d = await post({ op: 'checkhost', t: tabId, key: hostKey }); isHost = !!d.isHost; organizer = d.organizer; } catch (e) { isHost = false; missing = e.status === 404; }
    if (isHost) { me = organizer || HOST; store.set('tab-me:' + tabId, me); } else if (!missing) { hostKey = null; }
  }
  if (isHost) view = 'people';
  await poll(true);
  rememberTab();
  track('link_opened');
}
start();

// For tests
export const _debug = { get T() { return T; }, get me() { return me; }, get isHost() { return isHost; }, flush, itemsTotal };
