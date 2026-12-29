// The tab page: start a tab (host), assign or claim items, pay, and the host's panel.
// The host comes first: they enter the receipt, assign what they know, and send the link for the rest.
import { HOST, SLACK, compute, people as peopleOf, itemsTotal, tidyName, calmName, slotsOf, extrasParts } from './split.mjs';
import { installMotion, still, dur, ease, anim, EXIT_EASE, liveY, hold } from './motion.mjs';
import { patch, swap, roll } from './page.mjs';

const API = '/api/tab';
const LIVE = 'https://apiece.netlify.app';
const $ = (s) => document.querySelector(s);
const app = $('#app'), headEl = $('#head'), heroEl = $('#hero'), dockEl = $('#dock'), dockIn = $('#dockIn');

/* ---------- Small helpers ---------- */
const fmt = (c) => (c < 0 ? '−' : '') + '$' + (Math.abs(Math.round(c)) / 100).toFixed(2);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const toCents = (v) => { const n = Number(String(v).replace(/[$,\s]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const dollars = (c) => (c == null || Number.isNaN(c) ? '' : (c / 100).toFixed(2));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
/* Every screen has the same parts in the same places: a title that says what this is, a line that says what to
   do, one number, the lines behind it, and one button that says what happens next. The number and the button
   hold still from screen to screen; see page.mjs for how the rest moves. */
let shown = null, heroWas = null;
function page({ id, h, sub = '', hero = null, label = '', html = '', go = '', under = '', cls = '' }) {
  const turn = shown !== id, first = shown == null;
  const draw = () => {
    document.body.className = cls;
    patch(headEl, `<h1 class="h" data-key="h" data-fade tabindex="-1">${h}</h1><p class="sub" data-key="s" data-fade>${sub}</p>`);
    heroEl.hidden = hero == null;
    if (hero != null) {
      const text = fmt(hero);
      roll(heroEl.querySelector('.big'), text, heroWas == null || hero > heroWas);
      const say = `${label.replace(/<[^>]+>/g, '')}: ${text}`;
      const el = heroEl.firstElementChild; if (el.textContent !== say) el.textContent = say;
      patch(heroEl.querySelector('.label'), label);
      heroEl.querySelector('.big').classList.toggle('none', Math.round(hero) === 0);
    }
    heroWas = hero;
    patch(app, html);
    patch(dockIn, `${go}<div class="under">${under}</div>`); // always there, so the button's place never changes
    dockEl.hidden = !go && !under;
    if (turn && !first) window.scrollTo(0, 0);
  };
  shown = id;
  if (first) { draw(); return; }
  swap(draw, turn);
  // Say the new screen's name to a screen reader, unless a field took the focus.
  if (turn && (document.activeElement === document.body || !document.activeElement)) headEl.querySelector('h1').focus({ preventScroll: true });
}
const goBtn = (label, act, extra = '') => `<button type="button" class="btn" data-key="go" data-act="${act}" ${extra}><span>${label}</span></button>`;
function back(label) { $('#brand').hidden = !!label || !!tabId; $('#backBtn').hidden = !label; $('#backBtn span').textContent = label || ''; }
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
const TICK = '<svg class="tick" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9.5l4 4L15 5"/></svg>';
const CHEV = '<svg class="go" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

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
    <div class="adorn">${w.pre ? `<span aria-hidden="true"${w.pre.length > 1 ? ' class="wide-pre"' : ''}>${w.pre}</span>` : ''}<input id="${pre}${k}" class="in" value="${esc(v || '')}" placeholder="${w.ph}" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="80" ${k === 'zelle' ? 'inputmode="email"' : k === 'applecash' ? 'inputmode="tel"' : ''}></div>`;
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
  saveDraft(); renderStart();
}

function renderStart() {
  $('#meBtn').hidden = true;
  back(S.step === 'photo' ? '' : 'Back');
  if (S.step === 'review') return renderReview();
  if (S.step === 'people') return renderPeople();
  if (S.busy) return renderReading();
  const recent = readJSON('tab-recent', []).filter((x) => x && /^[a-z0-9]{10}$/.test(x.id));
  const d = readJSON('tab-draft', null);
  const has = hasDraft(d);
  // The phone's own menu offers the camera, the photo library and files, so the button names what all three do.
  // (No `capture`: it would open the camera only, and plenty of receipts are already in someone's photos.)
  page({
    id: 'photo', h: 'Split the bill',
    html: `<ol class="steps" role="list">${['Add a photo of the receipt', 'Everyone picks what they had', 'You get paid back'].map((x, k) => `<li data-key="step${k}">${x}</li>`).join('')}</ol>
      ${has ? `<h2 data-key="h-draft">Not finished</h2><ul class="rows" data-key="draft"><li class="line"><span class="nm">${esc(d.title || 'Your last receipt')}</span><button type="button" class="text" data-act="discard">Discard</button><button type="button" class="text strong" data-act="resume">Continue</button></li></ul>` : ''}
      ${recent.length ? `<h2 data-key="h-recent">Your tabs</h2><ul class="rows">${recent.map((x) => `<li data-key="r${x.id}"><a class="line" href="/t/${x.id}"><span class="nm">${esc(x.title)}<small>${new Date(x.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}${x.host ? ', you paid' : x.payer ? `, ${esc(x.payer)} paid` : ''}</small></span><span class="n">${fmt(x.charge || 0)}</span>${CHEV}</a></li>`).join('')}</ul>` : ''}`,
    go: '<input id="photo" type="file" accept="image/*" class="sr" aria-label="Photo of the receipt"><label class="btn" data-key="go" for="photo"><span>Add a photo</span></label>',
    under: '<button type="button" class="text" data-act="type">Type it in instead</button>',
  });
}

// While it's read: your own photo with a light passing over it, so the wait is spent looking at the thing being read.
function renderReading() {
  page({
    id: 'reading', h: 'Reading the receipt', sub: S.warming ? 'This is slower than usual. It can take a minute or so.' : 'This takes a few seconds.',
    html: `<div class="reading" data-key="reading">${S.preview ? `<img src="${S.preview}" alt="">` : ''}<i aria-hidden="true"></i></div>`,
    under: S.warming ? '<button type="button" class="text" data-act="type">Type it in instead</button>' : '',
  });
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
  S.busy = true; S.warming = false; renderStart();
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
}
function matchNote() {
  const n = reviewNumbers();
  if (!n.printed) return '';
  return Math.abs(n.printed - n.inSub - n.sum) < 1 ? 'The items match the receipt.'
    : `<span class="strong">These add up to ${fmt(n.sub)}, but the receipt says ${fmt(n.printed)}.</span>`;
}
function reviewWarn(n) {
  if (!(n.charge > 0)) return '';
  if (n.charge < n.sub) return 'The total is less than the items. Check it.';
  if (n.tax != null && !(n.tax >= 0 && n.tax + n.fees <= n.charge - n.sum)) return 'The tax doesn’t fit between the items and the total. Check it.';
  return '';
}
/* Checking the receipt. Redrawn on every keystroke: patch() leaves the field being typed in alone. */
function renderReview() {
  syncCharge();
  const rc = S.receipt || {}, n = reviewNumbers(), has = n.charge > 0;
  const rest = has && n.charge >= n.sub ? extrasParts({ charge: n.charge, tax: n.tax, fees: n.fees, items: [{ cents: n.sum }] })
    .map(([label, c]) => [label, label === 'Fees' || n.tax == null ? c - n.inSub : c]).filter(([, c]) => c > 0) : []; // fees printed with the items are already in the subtotal
  const tip = n.tax != null && has ? n.charge - n.sum - n.tax - n.fees : null;
  const canTip = !(!S.auto && S.base == null && S.receipt) && n.sub > 0; // otherwise the receipt already has the tip
  const notes = [];
  if (rc.gratuity) notes.push(`The receipt already includes a ${fmt(Math.round(rc.gratuity * 100))} gratuity.`);
  if (rc.tip && rc.tip_included_in_total === false) notes.push(`Includes the ${fmt(Math.round(rc.tip * 100))} tip written below the total.`);
  const soft = (label, c, key) => `<li class="line soft" data-key="${key}"><span class="nm">${label}</span><span class="n">${fmt(c)}</span></li>`;
  const field = (id, label, value, cls = '') => `<li class="line ${cls}" data-key="f-${id}"><label class="nm" for="${id}">${label}</label><span class="adorn"><span aria-hidden="true">$</span><input id="${id}" class="in n" inputmode="decimal" value="${esc(value)}" placeholder="0.00" autocomplete="off"></span></li>`;
  const chip = (v, label) => `<button type="button" data-act="tip" data-v="${v}" aria-pressed="${String(S.tip) === String(v)}">${label}</button>`;
  const warn = reviewWarn(n);
  page({
    id: 'review', h: S.receipt ? 'Check the receipt' : 'Type in the receipt', sub: S.receipt ? 'Tap any line that’s wrong to fix it.' : 'Add each line, then the tip.',
    hero: has ? n.charge : n.sub, label: !has ? 'Total so far' : tip > 0 ? `Total to split, with ${fmt(tip)} tip` : 'Total to split',
    html: `<ul class="rows" id="itemsEdit">${S.items.map(itemRow).join('')}</ul>
      <div class="between"><p id="matchNote" class="note" role="status">${matchNote()}</p><button type="button" class="text strong" data-act="addline">Add a line</button></div>
      <ul class="rows" id="reviewStatus">
        ${soft('Subtotal', n.sub, 'sub-line')}
        ${rest.filter(([label]) => label !== 'Tax' && label !== 'Tip').map(([label, c]) => soft(label, c, 'x-' + label)).join('')}
        ${S.tax || S.askTax ? field('tax', 'Tax', S.tax) : ''}
        ${canTip ? `<li class="line" data-key="tip-line" id="tipLine"><span class="nm" id="tipQ">Tip</span><span class="tips" role="group" aria-labelledby="tipQ"><i data-own aria-hidden="true"></i>${TIPS.map((p) => chip(p, p + '%')).join('')}${chip('custom', 'Other')}</span></li>${S.tip === 'custom' ? field('tipAmt', 'Tip amount', S.tipCents ? dollars(S.tipCents) : '') : ''}` : tip > 0 ? soft('Tip', tip, 'tip-line') : ''}
        ${field('charge', 'Total on the card', S.charge, 'strong')}
        <li class="line" data-key="f-name"><label class="nm" for="tTitle">Name this tab</label><input id="tTitle" class="in" value="${esc(S.title)}" placeholder="Friday dinner" maxlength="60" autocomplete="off"></li>
      </ul>
      <div id="reviewWarn" role="status">${warn ? `<p class="note strong">${warn}</p>` : ''}</div>
      ${notes.map((x) => `<p class="note">${esc(x)}</p>`).join('')}
      <div class="links">${S.photo ? '<button type="button" class="text" data-act="photo">See the photo</button>' : ''}${S.tax || S.askTax ? '' : '<button type="button" class="text" data-act="addtax">Add the tax</button>'}<button type="button" class="text" data-act="restart">Start over</button></div>`,
    go: goBtn('Next: add people', 'toPeople'),
    under: canTip && !S.tip && !(tip > 0) && has && S.auto ? '<button type="button" class="text" data-act="totip">No tip yet. <b>Add one</b></button>' : '',
  });
  const el = $('#charge');
  if (el !== document.activeElement && el.value !== S.charge) el.value = S.charge;
  underline();
}
// The line under the chosen tip slides to it.
function underline() {
  const i = app.querySelector('.tips i'), b = app.querySelector('.tips [aria-pressed="true"]');
  if (!i) return;
  i.style.opacity = b ? 1 : 0;
  if (b) i.style.transform = `translateX(${b.offsetLeft + (b.offsetWidth - 24) / 2}px)`;
}
// A line reads as a line until it's tapped: scanned lines are nearly always right, so they don't start as a form.
const isRead = (it) => !!S.receipt && !it.open && it.name.trim() && it.price;
const uid = (it) => (it.u ||= Math.random().toString(36).slice(2, 9)); // follows a line when others are removed
const itemRow = (it, k) => (isRead(it) ? `<li data-key="l${uid(it)}"><button type="button" class="line" data-act="editline" data-k="${k}" aria-label="Edit ${esc(it.name)}, ${fmt(toCents(it.price))}">
    <span class="nm">${esc(it.name)}${it.qty > 1 ? ` <span class="x">×${esc(it.qty)}</span>` : ''}</span><span class="n">${fmt(toCents(it.price))}</span></button></li>`
  : `<li class="ie" data-key="e${uid(it)}" data-k="${k}">
  <input class="in" data-f="name" aria-label="Item ${k + 1} name" value="${esc(it.name)}" placeholder="Item ${k + 1}" maxlength="60" autocomplete="off">
  <button type="button" class="text" data-act="delline" data-k="${k}" aria-label="Remove item ${k + 1}">Remove</button>
  <label class="adorn qty"><span>Qty</span><input class="in" data-f="qty" aria-label="Item ${k + 1} quantity" inputmode="numeric" value="${esc(it.qty)}"></label>
  <label class="adorn"><span aria-hidden="true">$</span><input class="in n" data-f="price" aria-label="Item ${k + 1} line total in dollars" inputmode="decimal" value="${esc(it.price)}" placeholder="Line total"></label></li>`);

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
      <details class="more-ways" ${extra ? 'open' : ''}><summary class="text">Add Cash App, PayPal, Zelle or Apple Cash</summary>${WAYS.slice(1).map((k) => payField(k, from[k], pre, other ? `Their ${PAY[k].field}` : undefined)).join('')}</details>`;
  const you = `<label class="f" for="hostName">Your name</label><input id="hostName" class="in" value="${esc(S.hostName)}" maxlength="24" autocomplete="given-name" placeholder="First name">`;
  const mine = WAYS.filter((k) => S[k]);
  const set = !S.editMe && profile.name && S.hostName.trim() && mine.length;
  const payee = other ? `<label class="f" for="payerName">Who paid</label><input id="payerName" class="in" value="${esc(S.payer.name)}" maxlength="24" autocomplete="off" autocapitalize="words" placeholder="Their name">${ways}${you}`
    : set ? `<ul class="rows"><li class="line"><span class="nm">${esc(S.hostName)}<small>${esc(mine.map((k) => PAY[k].name).join(', '))}</small></span><button type="button" class="text" data-act="editme">Change</button></li></ul>`
      : `${you}${ways}`;
  page({
    id: 'people', h: 'Who was there?', sub: 'Add who you can. Anyone you miss can add themselves.',
    html: `<form id="addForm" class="addrow" autocomplete="off"><label class="sr" for="addName">Add people</label><input id="addName" class="in" placeholder="Name, or several with commas" maxlength="200" enterkeyhint="done" autocapitalize="words"><button class="text strong" type="submit">Add</button></form>
      <ul class="rows" id="chips">${S.people.map((n, k) => `<li class="line" data-key="n-${esc(n.toLowerCase())}"><span class="nm">${esc(n)}</span><button type="button" class="text" data-act="delname" data-k="${k}" aria-label="Remove ${esc(n)}">Remove</button></li>`).join('')}</ul>
      ${groups.length || known.length ? `<h2 data-key="h-known">People you’ve split with</h2><ul class="rows">
        ${groups.map((c) => `<li data-key="c-${esc(c.id)}"><button type="button" class="line" data-act="addcrew" data-id="${esc(c.id)}"><span class="nm">${esc(c.names.slice(0, 3).join(', '))}${c.names.length > 3 ? ` and ${c.names.length - 3} more` : ''}</span><span class="act">Add all</span></button></li>`).join('')}
        ${known.map((n) => `<li data-key="n-${esc(n.toLowerCase())}"><button type="button" class="line" data-act="addknown" data-n="${esc(n)}"><span class="nm">${esc(n)}</span><span class="act">Add</span></button></li>`).join('')}</ul>` : ''}
      <h2 data-key="h-payee">${other ? 'Who gets paid back' : 'How you get paid back'}</h2>
      <div data-key="payee-${other}">${payee}</div>
      <div class="asks" data-key="asks"><p class="note">${other ? 'You paid after all? <button type="button" class="text strong" data-act="paidby" data-v="me">Switch back</button>' : 'Someone else paid? <button type="button" class="text strong" data-act="paidby" data-v="other">Set it up for them</button>'}</p>
      <p class="note">${S.mode === 'even' ? 'Splitting evenly between everyone. <button type="button" class="text strong" data-act="mode" data-v="items">Split by item</button>' : 'Everyone shared everything? <button type="button" class="text strong" data-act="mode" data-v="even">Split it evenly</button>'}</p></div>`,
    go: goBtn('Create the tab', 'create'), under: '<p class="text">Next, you get a code to show the table</p>',
  });
}
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'addForm') return;
  e.preventDefault();
  const names = $('#addName').value.split(/[,\n]/).map((n) => n.replace(/\s+/g, ' ').trim().slice(0, 24)).filter(Boolean);
  if (names.length) { $('#addName').value = ''; addNames(names); $('#addName').focus(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'photo' && e.target.files && e.target.files[0]) scanPhoto(e.target.files[0]); });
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
  if (row) { S.items[Number(row.dataset.k)][e.target.dataset.f] = e.target.value; renderReview(); saveDraft(); return; }
  if (e.target.id === 'charge') { S.charge = e.target.value; S.auto = !S.charge.trim(); S.tip = null; renderReview(); } // cleared: work it out again
  if (e.target.id === 'tax') { S.tax = e.target.value; renderReview(); }
  if (e.target.id === 'tipAmt') { const c = toCents(e.target.value); S.tipCents = c > 0 ? c : 0; S.auto = true; renderReview(); }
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
  if (other && S.payer.name.trim().toLowerCase() === S.hostName.trim().toLowerCase()) { toast('You’re both the payer and yourself. If you paid, tap “Switch back”.'); return; }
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
    renderAll(); poll();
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
  if (a === 'addline') { S.items.push({ name: '', qty: 1, price: '', open: true }); saveDraft(); renderReview(); const ins = app.querySelectorAll('.ie'); ins[ins.length - 1].querySelector('input').focus(); }
  if (a === 'editline') { const k = Number(b.dataset.k); S.items[k].open = true; renderReview(); const el = app.querySelector(`.ie[data-k="${k}"] [data-f="price"]`); if (el) { el.focus(); el.select(); } }
  if (a === 'tip') {
    const v = b.dataset.v === 'custom' ? 'custom' : Number(b.dataset.v);
    S.tip = S.tip === v ? null : v; S.auto = true; saveDraft(); renderReview();
    if (S.tip === 'custom') $('#tipAmt').focus();
    saveDraft();
  }
  if (a === 'totip') { const t = $('#tipLine'); if (t.scrollIntoView) t.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }); }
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

/* ======================================================================
   A tab
   ====================================================================== */
let T = null;
let view = 'items';
let editFor = null; // whose items the item controls change, when not your own
let editReturn = null; // where Done goes once editing someone else's items
const pend = new Map(); // even split: "item|person" -> 1 (in) or 0 (out), not yet saved
let pendOps = []; // itemized: slot changes not yet saved, in order
const openCards = new Set(); // person cards the viewer has expanded
let showLeft = false; // the folded list of unclaimed items has been opened
let landed = false; // whether this person has been shown where they start: their bill, or the items if they have none
let fixing = false; // came to the items from the bill, so Back returns to it
let sheet = null;
let lastActivity = Date.now();
let payReturn = null; // { amt, how } while someone is off paying
const leaving = new Set(); // people the host removed, hidden while Undo is offered; sent when it goes
/* Undo for a payment: marking paid undoes with "unpaid"; undoing a payment puts the same amount back.
   Offered only when that gets the person back exactly as they were. */
const undoPaid = (p) => (T.people[p] && T.people[p].paid == null ? () => act({ op: 'unpaid', p }, 'No longer marked as paid') : undefined);
function undoUnpaid(p) {
  const was = T.people[p];
  if (!was || !was.paid || was.waived || (was.ok && !isHost)) return undefined;
  return () => act({ op: 'paid', p, amount: was.paid, how: 'other' }, 'Marked as paid again');
}
function removePerson(p) {
  const name = nameOf(p);
  leaving.add(p); openCards.delete(p);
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
  if (came.length) toast(came.length > 2 ? `${came.slice(0, -1).join(', ')} and ${came.at(-1)} are in` : `${came.join(' and ')} ${came.length > 1 ? 'are' : 'is'} in`);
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
      renderMissing(); return;
    }
    if (!r.ok) throw new Error(String(r.status));
    online(true);
    if (!d.same) accept(d);
  } catch (e) {
    online(false);
    if (!T) page({ id: 'offline', h: 'Can’t load the tab', sub: 'Check your connection. It will keep trying.' });
  } finally { polling = false; schedulePoll(); }
}
function renderMissing() {
  back('');
  page({ id: 'missing', h: 'Tab not found', sub: 'This link doesn’t match a tab. Check it with whoever sent it.', go: '<a class="btn" data-key="go" href="/"><span>Start a new tab</span></a>' });
}

/* ---------- Rendering a tab ----------
   Every screen answers three questions in the same three places: what is this (the title), what do I do
   (the line under it), and what happens next (the button, which says so). */
const when = () => new Date(T.created || Date.now()).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const unnamed = () => /^Tab( ·|$)/.test(T.title || 'Tab');
const forWhat = () => (unnamed() ? `the bill on ${when()}` : esc(T.title));
const list = (names) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const named = (ps) => [...ps].sort((a, b) => (b === me) - (a === me)).map(shortName); // you first
const few = (names) => (names.length > 3 ? `${names.length} people` : list(names));

function renderAll() {
  if (!tabId) return renderStart();
  if (!T) return;
  if (!me && linkPerson && T.people[linkPerson]) setMe(linkPerson, true);
  const C = compute_();
  document.title = T.title || 'Tab';
  const mp = me && T.people[me];
  const btn = $('#meBtn');
  btn.hidden = !mp;
  if (mp) { btn.textContent = `You’re ${mp.name}`; btn.setAttribute('aria-label', `You’re ${mp.name}. Change`); }
  if (mp && !landed) { landed = true; if (!isHost) view = hasBill(C.byId[me]) ? 'bill' : 'items'; }
  if (mp && view === 'bill' && !hasBill(C.byId[me])) view = isHost ? 'people' : 'items';
  if (view === 'people' && !showAll()) view = 'items';
  if (!mp) { back(''); page(joinPage(C)); if (sheet) closeSheet(); return; }
  if (view !== 'bill') showLines = false;
  back(view === 'people' && isHost ? 'Your tabs' : view === 'bill' ? (isHost ? 'Back' : '') : isHost || (T && editFor) ? 'Back' : fixing && hasBill(C.byId[me]) ? 'Your bill' : readJSON('tab-recent', []).length > 1 ? 'Your tabs' : '');
  page(view === 'bill' ? billPage(C) : view === 'people' ? (isHost ? hostPage(C) : tabPage(C)) : itemsPage(C));
  if (sheet) renderSheet(C);
}

function joinPage(C) {
  const names = people().filter((p) => p.id !== HOST || isHost);
  return {
    id: 'join', h: 'Who are you?', sub: `${esc(T.payer.name)} paid for ${forWhat()}. ${names.length ? 'Tap your name.' : T.closed ? 'This tab is closed, so nobody new can join.' : 'Add your name to start.'}`,
    html: `<ul class="rows names">${names.map((p) => {
      const r = C.byId[p.id];
      return `<li data-key="p-${p.id}"><button type="button" class="line name-btn" data-act="pick" data-p="${p.id}"><span class="nm">${esc(p.name)}</span>${p.paid != null && r.owed <= SLACK ? '<span class="who">Paid</span>' : ''}${CHEV}</button></li>`;
    }).join('')}</ul>
      ${T.closed ? '' : `<form id="joinForm" autocomplete="off"><label class="f" for="joinName">${names.length ? 'Not listed?' : 'Your name'}</label><div class="addrow">
      <input id="joinName" class="in" placeholder="Type your name" maxlength="24" enterkeyhint="go" autocapitalize="words">
      <button class="text strong" type="submit">Join</button></div></form>`}`,
  };
}

// Whose items the item controls change: the host can switch to picking for someone else.
const who = () => (editFor && T.people[editFor] ? editFor : me);
const shortName = (p) => (p === me ? 'You' : p === HOST ? T.payer.name : nameOf(p));

/* Picking. The list keeps the receipt's order and nothing moves while you tap: yours gains a tick and
   weight, and everyone else's steps back. */
function itemsPage(C) {
  const even = T.mode === 'even', t = who(), r = C.byId[t], mine = t === me, payer = esc(T.payer.name);
  const strip = isHost && !T.closed ? `<div class="tabs" role="group" aria-label="Whose items" data-key="tabs">${people().map((p) => `<button type="button" data-act="assignto" data-p="${p.id}" aria-pressed="${p.id === t}">${p.id === me ? 'You' : esc(p.name)}</button>`).join('')}</div>` : '';
  const sub = T.closed ? 'This tab is closed, so items can’t change.'
    : r.locked ? `${mine ? 'You’ve' : `${esc(nameOf(t))} has`} already paid, so changes here won’t move ${mine ? 'your' : 'their'} total.`
    : even ? `It’s split evenly. Tap anything ${mine ? 'you' : 'they'} didn’t have.`
      : !mine ? 'Tap to add or take off.' : isHost ? 'Tap your own, then tap a name to pick for them.' : `${paidIt() ? 'You' : payer} paid. Tap everything you had.`;
  const owes = t !== HOST && r.p.paid != null;
  const own = !isHost && !editFor;
  const next = own ? (r.total ? goBtn(canPay(r) ? 'Review and pay' : 'See your bill', 'mine') : '') : goBtn('Done', 'editdone');
  const see = own && showAll() ? '<div class="links"><button type="button" class="text" data-act="view" data-v="people">See what everyone had</button></div>' : '';
  return {
    id: 'items', h: `What did ${mine ? 'you' : esc(nameOf(t))} have?`, sub,
    hero: owes && r.owed > SLACK ? r.owed : r.total, label: `${mine ? 'Your' : `${esc(nameOf(t))}’s`} ${owes && r.owed > SLACK ? 'part, still to pay' : 'total, with tax and tip'}`,
    html: `${strip}<ul class="rows">${T.items.map((it) => itemRows(it, C, t)).join('')}</ul>${see}`,
    go: next, under: own && !r.total ? '<p class="text">Nothing picked yet</p>' : '',
  };
}

// "with Ben and Nick", "Ben", "Everyone but Ben"
function sharedWith(ps, t) {
  const rest = ps.filter((p) => p !== t).map(shortName);
  return ps.includes(t) ? (rest.length ? `with ${rest.length > 2 ? `${rest.length} others` : list(rest)}` : '') : rest.length > 2 ? `${rest[0]} and ${rest.length - 1} others` : list(rest);
}
function itemRows(it, C, t) {
  const inf = C.info[it.id], even = T.mode === 'even', name = esc(it.name), forName = t === me ? '' : ` for ${esc(nameOf(t))}`;
  const by = !editFor && T.by && T.by[it.id] && T.by[it.id][t];
  const added = by && by !== t ? `${even ? 'changed' : 'added'} by ${shortName(by) === 'You' ? 'you' : esc(shortName(by))}` : '';
  // One line on the page. `slot` lines are one of several on the receipt; the rest are a single item.
  const line = (key, { on, taken, label, n = 1, note, cents, act, aria, split }) => `<li class="item${on ? ' mine' : taken ? ' theirs' : ''}" data-key="${key}">
    <button type="button" class="pick" ${act} aria-pressed="${on}" aria-label="${aria}" ${T.closed ? 'disabled' : ''}>${TICK}<span class="nm">${label}${n > 1 ? ` <span class="x">×${n}</span>` : ''}${added && on ? `<small>${added[0].toUpperCase() + added.slice(1)}</small>` : ''}</span></button>
    ${split && !T.closed ? `<button type="button" class="who" data-act="item" data-i="${it.id}" ${split}>${note || 'Split'}</button>` : note ? `<span class="who">${note}</span>` : ''}
    <span class="n">${fmt(cents)}</span></li>`;
  if (even || it.qty < 2) {
    const on = count(it, t) > 0, ps = inf.ent.map(([id]) => id), all = even && ps.length >= people().length;
    const outs = even && !all ? people().filter((p) => !ps.includes(p.id)).map((p) => shortName(p.id)) : [];
    const note = even ? (all ? '' : outs.length < 3 && ps.length ? `not ${list(outs.map((x) => (x === 'You' ? 'you' : esc(x))))}` : ps.length ? `${ps.length} people` : 'nobody') : esc(sharedWith(ps, t));
    return line(`i${it.id}`, { on, taken: ps.length > 0, label: name, note, cents: on ? inf.out[t] : it.cents, act: `data-act="toggle" data-i="${it.id}"`, aria: name + forName, split: on && !even ? `aria-label="Who shared ${name}"` : '' });
  }
  // Several on the receipt: a line for yours, one for what's left, and one for each other person or group.
  const unit = it.cents / it.qty, groups = new Map();
  inf.slots.forEach((ps, k) => { const g = ps.join('+'); if (!groups.has(g)) groups.set(g, { ps, ks: [] }); groups.get(g).ks.push(k); });
  const rank = ({ ps }) => (ps.includes(t) ? 0 : ps.length ? 2 : 1);
  const rows = [...groups.values()].sort((a, b) => rank(a) - rank(b));
  const open = groups.has('');
  return rows.map(({ ps, ks }) => {
    const on = ps.includes(t), n = ks.length, k = on ? ks[n - 1] : ks[0], g = ps.join('+');
    const key = !g || (g === t && !open && n === 1) ? 'open' : g; // the last one left ticks where it is
    const aria = !g ? `Take one ${name}${forName}, ${n} left` : on ? `${name}${n > 1 ? `, ${n}` : ''}: tap to give one back${forName}` : `${name}, ${esc(sharedWith(ps, t))}: tap if ${t === me ? 'you' : esc(nameOf(t))} shared it`;
    return line(`s${it.id}-${key}`, {
      on, taken: !!g, label: name, n: g ? n : 1, note: g ? esc(sharedWith(ps, t)) : `${n} left`, cents: !g ? unit : on ? unit * n / ps.length : unit * n,
      act: `data-act="slot" data-i="${it.id}" data-k="${k}" data-owner="${g}"`, aria, split: on ? `aria-label="Who shared ${name}"` : '',
    });
  }).join('');
}

// Where someone stands, in a few words: [class, words].
function statusOf(r) {
  const p = r.p;
  if (p.id === HOST) return ['', r.lines.length || T.closed || T.pool ? 'paid the bill' : 'paid, not picked yet'];
  if (p.waived && r.settled) return ['mine', p.paid ? `paid ${fmt(p.paid)}, rest let go` : 'let go'];
  if (p.paid != null && r.owed <= SLACK) return p.ok ? ['mine', 'paid'] : ['', p.id === me ? 'marked paid' : 'says they paid']; // the tick waits for the payer's word
  if (p.paid != null) return ['', `still owes ${fmt(r.owed)}`];
  if (!r.total) return ['theirs', p.here ? 'opened it, not picked yet' : 'hasn’t opened it yet'];
  return ['', p.id === me ? 'owe' : 'owes'];
}

/* The host's screen. What it says and what its button does follow the tab: show the code, wait, deal with
   what nobody picked, collect, close. */
function hostPage(C) {
  const others = C.res.filter((r) => r.p.id !== HOST && !leaving.has(r.p.id)), payer = esc(T.payer.name);
  const waiting = others.filter((r) => !r.lines.length && r.p.paid == null);
  const owing = others.filter((r) => !r.settled && r.owed > SLACK);
  const owed = owing.reduce((s, r) => s + r.owed, 0), loose = Math.max(0, C.pool), n = T.pool ? 0 : C.openItems.length; // with a pool set, what's left is dealt with
  const idle = !C.byId[HOST].lines.length; // whoever paid hasn't picked their own yet
  const fresh = !T.closed && !T.pool && (T.mode === 'even' ? !others.some((r) => r.p.paid != null) : !T.items.some((it) => C.info[it.id].ent.length));
  const you = (p) => (p.id === me ? 'You' : esc(p.name));
  const done_ = others.filter((r) => r.locked).map((r) => you(r.p)); // their totals can't move any more
  const unsure = others.filter((r) => r.p.paid > 0 && !r.p.ok); // friends who say they've paid; nobody has checked
  // What's owed so far, never what nobody has picked: some of that will turn out to be the payer's own.
  const at = { id: T.closed ? 'host-closed' : 'host', hero: owed || loose, label: owed > SLACK ? `${payerYou('Owed to you', `Owed to ${payer}`)}${loose > SLACK ? ` so far. ${fmt(loose)} isn’t picked yet` : ''}` : loose > SLACK ? (T.closed ? 'Never picked' : 'Not picked yet') : 'Left to collect' };
  if (T.closed) Object.assign(at, { h: 'This tab is closed', sub: owing.length ? `${few(owing.map((r) => you(r.p)))} can still pay.` : loose > SLACK ? 'Some of it was never picked.' : unsure.length ? 'Not every payment has been confirmed.' : 'Everything’s settled.', go: '<a class="btn" data-key="go" href="/"><span>Start a new tab</span></a>', under: '<button type="button" class="text" data-act="reopen">Reopen this one</button>' });
  else if (fresh) Object.assign(at, { h: 'Show this to the table', sub: T.mode === 'even' ? `They scan it, ${others.length ? 'tap' : 'add'} their name and see their share.` : `They scan it, ${others.length ? 'tap' : 'add'} their name and pick what they had.`, hero: null, go: goBtn(sends() ? 'Send the link instead' : 'Copy the link instead', 'share'), under: T.mode === 'even' ? '' : '<button type="button" class="text" data-act="view" data-v="items">Pick for everyone yourself</button>' });
  else if (n && !waiting.length && idle) Object.assign(at, { h: paidIt() ? 'Your turn to pick' : `What did ${payer} have?`, sub: paidIt() ? 'Everyone else has picked. Now tap what you had.' : `Everyone else has picked. Now pick for ${payer}.`, go: goBtn(paidIt() ? 'Pick what you had' : `Pick for ${payer}`, 'editfor', `data-p="${HOST}"`), under: `<button type="button" class="text" data-act="pool" data-v="spread">${paidIt() ? 'I had nothing. Split what’s left' : 'Split what’s left'}</button>` });
  else if (n && waiting.length) Object.assign(at, { h: `Waiting on ${few(waiting.map((r) => (r.p.id === me ? 'you' : esc(r.p.name))))}`, sub: waiting.length === 1 && waiting[0].p.id === me ? 'You haven’t picked yet.' : 'They haven’t picked yet.', go: goBtn(sends() ? 'Send the link' : 'Copy the link', 'share'), under: `${idle ? `<button type="button" class="text strong" data-act="editfor" data-p="${HOST}">${paidIt() ? 'Pick what you had' : `Pick for ${payer}`}</button>` : ''}<button type="button" class="text" data-act="qr">Show the code</button>` });
  else if (loose > SLACK) Object.assign(at, { h: n ? `${plural(n, 'item')} nobody picked` : 'Some of it isn’t covered', sub: `${n > 1 ? 'Say who had them, split them, or cover them.' : n ? 'Say who had it, split it, or cover it.' : 'Split it, or cover it.'}${done_.length ? ` ${few(done_)} already paid, so a split leaves them out.` : ''}`, go: goBtn(`Split ${n > 1 ? 'them' : 'it'} between ${done_.length ? 'the rest of you' : 'everyone'}`, 'pool', 'data-v="spread"'), under: `<button type="button" class="text" data-act="pool" data-v="cover">${payerYou('I’ll cover it', `${payer} covers it`)}</button>` });
  else if (owing.length) {
    const one = owing.length === 1 && owing[0].p, verb = owing.length === 1 && one.id !== me ? 'owes' : 'owe';
    Object.assign(at, { h: `${few(owing.map((r) => you(r.p)))} ${verb} ${payerYou('you')}`, sub: one && one.id === me ? 'Pay your part to finish.' : `Everything’s ${T.mode === 'even' || T.pool ? 'split' : 'picked'}. All that’s left is paying.`, go: one ? (one.id === me ? goBtn(payLabel(), 'mine') : goBtn(sends() ? `Send ${esc(one.name)} their bill` : `Copy ${esc(one.name)}’s bill link`, 'remind', `data-p="${one.id}"`)) : goBtn(sends() ? 'Send a reminder link' : 'Copy a reminder link', 'remindall') });
  } else if (unsure.length) {
    const next = unsure[0].p;
    Object.assign(at, { h: `${few(unsure.map((r) => esc(r.p.name)))} ${unsure.length === 1 ? 'says' : 'say'} they’ve paid`, sub: `${paidIt() ? 'Check that the money arrived' : `Check with ${payer}`}, then confirm.`, hero: unsure.reduce((s, r) => s + r.p.paid, 0), label: 'Marked paid, not confirmed yet', go: goBtn(`Confirm ${esc(next.name)}’s ${fmt(next.paid)}`, 'confirm', `data-p="${next.id}"`), under: '<button type="button" class="text" data-act="close">Close the tab</button>' });
  } else Object.assign(at, { h: 'Everyone’s square', sub: `Nothing left to collect.${T.pool === 'cover' ? ` ${payerYou('You', payer)} covered what nobody picked.` : ''}`, go: goBtn('Close the tab', 'close') });

  const row = (a, label) => `<li><button type="button" class="line" data-act="${a}"><span class="nm">${label}</span>${CHEV}</button></li>`;
  const noWay = !T.closed && !WAYS.some((k) => T.payer[k]);
  at.html = `${fresh ? qrHtml() : ''}
    ${noWay ? `<div class="notice" data-key="noway"><p>Friends can’t pay ${payerYou('you')} from here until you add Venmo or another app.</p><button type="button" class="text strong" data-act="settings">Add one</button></div>` : ''}
    ${n && !fresh && !T.closed ? leftHtml(C, n, loose, waiting.length > 0) : ''}
    ${T.pool === 'spread' ? '<p class="note" data-key="pool">What nobody picked is split between everyone who hasn’t paid. <button type="button" class="text strong" data-act="pool" data-v="none">Undo</button></p>' : ''}
    <h2 data-key="h-people">People</h2>
    <ul class="rows">${[...others, C.byId[HOST]].map((r) => personRow(r)).join('')}</ul>
    ${T.closed ? '' : `<form id="addPerson" class="addrow" autocomplete="off" data-key="addp"><label class="sr" for="addPersonName">Add someone</label>
      <input id="addPersonName" class="in" placeholder="Add someone" maxlength="24" autocapitalize="words"><button class="text strong" type="submit">Add</button></form>`}
    <h2 data-key="h-tab">This tab</h2><ul class="rows" data-key="tab-acts">
      ${T.closed ? '' : row('qr', 'Show the code')}
      ${`<li><button type="button" class="line" data-act="view" data-v="items"><span class="nm">${T.closed ? 'See the items' : 'Pick or change items'}</span>${CHEV}</button></li>`}
      ${owing.length && !T.closed ? row('remindall', sends() ? 'Send a reminder link' : 'Copy a reminder link') : ''}
      ${row('settings', 'Name, payment and privacy')}
      ${/^deploy-preview-/.test(location.hostname) ? `<li><a class="line" href="${LIVE}/t/${tabId}#h=${encodeURIComponent(hostKey)}"><span class="nm">Open on the live site</span>${CHEV}</a></li>` : ''}
      ${T.closed ? '' : row('close', 'Close the tab')}</ul>`;
  return at;
}
// What nobody has picked. While people are still picking it's folded: news, not a to-do list.
function leftHtml(C, n, loose, fold) {
  const items = `<ul class="rows">${C.openItems.map((it) => `<li class="line" data-key="o${it.id}"><span class="nm">${esc(it.name)}${T.mode !== 'even' && C.info[it.id].left > 1 ? ` <span class="x">×${C.info[it.id].left}</span>` : ''}</span><button type="button" class="text strong" data-act="assign" data-i="${it.id}">Who had it?</button></li>`).join('')}</ul>`;
  return fold ? `<details class="left" data-key="left" ${showLeft ? 'open' : ''}><summary class="line"><span class="nm">${plural(n, 'item')} not picked yet</span><span class="n">${fmt(loose)}</span>${CHEV}</summary>${items}</details>` : `<div data-key="left">${items}</div>`;
}

// The tab's QR code, drawn here from the friends' link (never the host's). The encoder loads the first time it's needed.
let qr = null;
function qrHtml() {
  if (!qr) import('./qr.mjs').then((x) => { if (!qr) { qr = x.qrSvg(tabLink()); renderAll(); } }, () => {});
  return `<div class="qr-box" data-key="qr">${qr || ''}</div>`;
}

function personRow(r) {
  const p = r.p, isMe = p.id === me, [cls, status] = statusOf(r), name = isMe ? 'You' : esc(p.name);
  const lines = r.lines.length
    ? `<ul class="mini">${r.lines.map((l) => `<li><span>${esc(l.label)}</span><span class="n">${fmt(l.cents)}</span></li>`).join('')}${r.extras.map((x) => `<li><span>${x.label}</span><span class="n">${fmt(x.amt)}</span></li>`).join('')}</ul>`
    : '<p class="note">Nothing picked yet.</p>';
  const btn = (label, act, cls_ = '') => `<button type="button" class="text ${cls_}" data-act="${act}" data-p="${p.id}">${label}</button>`;
  const owes = !r.settled && r.owed > SLACK, unsure = isHost && p.id !== HOST && p.paid != null && !p.ok;
  const acts = [];
  if (isHost && !T.closed) {
    if (isMe && !paidIt() && owes) acts.push(btn(payLabel(), 'mine', 'strong'));
    if (p.id !== HOST && !isMe && owes) acts.push(btn(sends() ? 'Send their bill' : 'Copy their bill link', 'remind', 'strong'));
    acts.push(btn('Change items', 'editfor'));
    if (p.id !== HOST) {
      if (owes) acts.push(btn('Mark paid', 'markpaid'));
      if (p.paid != null && r.owed > SLACK) acts.push(btn(`Let the ${fmt(r.owed)} go`, 'waive'));
      if (p.paid != null) acts.push(btn('Unmark as paid', 'unpaid'));
      if (p.id !== T.organizer) acts.push(btn(`Remove ${esc(p.name)}`, 'remove', 'warn'));
    }
  } else if (isMe && !isHost && !T.closed) acts.push(btn('Change what I had', 'editdone'));
  return `<li class="person ${cls}" data-key="p-${p.id}"><details class="pc" data-p="${p.id}" ${openCards.has(p.id) ? 'open' : ''}>
    <summary>${TICK}<span class="nm">${name}</span><span class="who">${status}</span>${r.total ? `<span class="n">${fmt(r.total)}</span>` : ''}</summary>
    ${lines}${r.locked ? `<p class="note">Locked when ${p.paid ? `${isMe ? 'you' : 'they'} paid` : 'it was let go'}, so later changes won’t move it.</p>` : ''}${acts.length ? `<div class="links">${acts.join('')}</div>` : ''}</details>
    ${unsure ? `<button type="button" class="text strong confirm" data-act="confirm" data-p="${p.id}">Got ${isMe ? 'your' : `${esc(p.name)}’s`} ${fmt(p.paid)}? Confirm</button>` : ''}</li>`;
}

// A friend looking at the whole tab.
function tabPage(C) {
  const bill = hasBill(C.byId[me]);
  return {
    id: 'tab', h: 'The whole tab', sub: `${esc(T.payer.name)} paid for ${forWhat()}. Tap a name to see what they had.`, hero: C.charge, label: 'Total, with tax and tip',
    html: `<ul class="rows">${C.res.filter((r) => r.p.id !== HOST).concat(C.byId[HOST]).map((r) => personRow(r)).join('')}</ul>`,
    go: goBtn(bill ? 'Back to your bill' : 'Pick what you had', 'tomine'),
  };
}

/* The bill: what they had, tax, tip, the total and one way to pay. It's where a friend lands, and where Pay
   goes. It uses the same lines as picking, so what wasn't yours fades and the rest closes up into the bill. */
const hasBill = (r) => me !== HOST && !!r && (r.total > 0 || r.p.paid != null);
let showLines = false; // a paid bill opened up again
function billPage(C) {
  const r = C.byId[me], payer = esc(T.payer.name), owes = canPay(r), ways = waysHere(), paid = r.p.paid || 0, letGo = r.p.waived || 0;
  const minus = (label, c) => `<li class="line soft"><span class="nm">${label}</span><span class="n">−${fmt(c)}</span></li>`;
  const lines = `<ul class="rows bill">${r.lines.map((l) => { const it = T.items.find((x) => x.id === l.item); return `<li class="line" data-key="${it && T.mode !== 'even' && it.qty > 1 ? billKey(it, C) : `i${l.item}`}"><span class="nm">${esc(l.label)}</span><span class="n">${fmt(l.cents)}</span></li>`; }).join('')}
      ${r.extras.map((x) => `<li class="line soft" data-key="x-${x.label}"><span class="nm">${x.label}</span><span class="n">${fmt(x.amt)}</span></li>`).join('')}
      ${paid ? minus(`You paid${r.p.ok ? `, ${payer} confirmed` : ''}`, paid) : ''}${letGo ? minus(`${payer} let go`, letGo) : ''}</ul>`;
  const wrong = '<button type="button" class="text" data-act="wrong">Something wrong?</button>';
  if (!owes) {
    return {
      id: showLines ? 'paid-lines' : 'paid', cls: showLines ? '' : 'calm', h: `You and ${payer} are square ${TICK}`, sub: `${paid ? `${payer} ${r.p.ok ? 'has confirmed it' : 'can see you marked it paid'}. ` : ''}Nothing left to do.`, hero: r.total,
      label: letGo ? `${payer} let ${fmt(letGo)} of this go` : `Paid for ${forWhat()}`,
      html: `${showLines ? lines : ''}<div class="links" data-key="links"><button type="button" class="text" data-act="lines">${showLines ? 'Hide what you had' : 'See what you had'}</button>${wrong}</div>`,
      under: '<a class="text" href="/">Split a bill of your own</a>',
    };
  }
  const open = C.openItems.length;
  const [go_, note] = payAction(ways[0], r.owed);
  return {
    id: 'bill', h: `You owe ${payer}`, sub: `For ${forWhat()}.${note ? ` ${note}` : ''}`, hero: r.owed, label: paid ? `Left after the ${fmt(paid)} you paid` : 'Tax and tip included',
    html: `${lines}${open && !T.closed && !T.pool ? `<p class="note" data-key="open">${plural(open, 'item')} on the tab ${open === 1 ? 'isn’t' : 'aren’t'} picked. Had one? <button type="button" class="text strong" data-act="fixitems">Add it</button></p>` : ''}`,
    go: go_, under: `${ways.length > 1 ? '<button type="button" class="text" data-act="ways">Pay another way</button>' : ways.length ? '<button type="button" class="text" data-act="other">I’ve already paid</button>' : ''}${wrong}`,
  };
}
// The line on the picking screen that a multi-item's bill line came from.
function billKey(it, C) {
  const solo = C.info[it.id].slots, open = solo.some((x) => !x.length), g = solo.find((x) => x.includes(me)) || [me];
  const n = solo.filter((x) => x.join('+') === g.join('+')).length;
  return `s${it.id}-${g.join('+') === me && !open && n === 1 ? 'open' : g.join('+')}`;
}
function showBill() { view = 'bill'; fixing = false; editFor = null; editReturn = null; renderAll(); }

// Whether this phone's person has something to pay. A closed tab stops item changes, not payments.
const canPay = (r) => me !== HOST && r.owed > SLACK;
const payLabel = () => `Pay ${esc(T.payer.name)}`;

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
const done = (label = 'Done') => `<button type="button" class="text" data-act="close-sheet">${label}</button>`;

// One way to pay: what the button says, and a line about what it does when that isn't plain. With none
// listed, all there is to do is say you paid.
function payAction(k, amt, cls = 'btn') {
  const payer = esc(T.payer.name);
  const key = cls === 'btn' ? 'data-key="go"' : '';
  if (!k) return [`<button type="button" class="${cls}" ${key} data-act="other"><span>I’ve paid ${payer}</span></button>`, T.payer.applecash ? `${payer} takes Apple Cash, which needs an iPhone. Pay them however you usually do, then tap the button.` : `${payer} hasn’t added Venmo or another app. Pay them however you usually do, then tap the button.`];
  const shared = `class="${cls}" ${key} data-act="pay" data-how="${k}" data-amt="${amt}"`;
  const face = `<span>Pay with ${PAY[k].name}</span>`;
  if (k === 'zelle') return [`<button type="button" ${shared}><span>Copy ${payer}’s Zelle</span></button>`, `Copy ${esc(T.payer.zelle)}, then send the money with Zelle® in your bank app.`];
  if (k === 'applecash') return [`<a ${shared} href="${esc(PAY[k].url(T.payer[k]))}"><span>Open Messages for Apple Cash</span></a>`, `In your chat with ${payer}, tap +, then Apple Cash.`];
  return [`<a ${shared} href="${PAY[k].url(T.payer[k], amt, T.title || 'Tab')}" target="_blank" rel="noopener">${face}</a>`, ''];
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
    patch(b, `<div class="sh"><h2 id="sheetTitle">The receipt</h2><p class="sub">Pinch to zoom.</p><img class="receipt-img" src="${S.photo || ''}" alt="The receipt photo"><div class="sh-foot">${done()}</div></div>`);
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
      return `<li class="item${isIn(pid) ? ' mine' : ''}"><button type="button" class="pick" data-act="s-toggle" data-p="${pid}" aria-pressed="${isIn(pid)}" aria-label="${label} had ${even || it.qty < 2 ? esc(it.name) : `number ${k + 1}`}">${TICK}<span class="nm">${label}</span></button></li>`;
    }).join('');
    const title = `<h2 id="sheetTitle">Who had the ${esc(it.name)}?</h2>`;
    if (even || it.qty < 2) {
      const sub = even ? 'It’s split evenly between everyone ticked.' : `Tap everyone who had it. If that’s more than one, the ${fmt(it.cents)} is split evenly.`;
      patch(b, `<div class="sh">${title}<p class="sub">${sub}</p><ul class="rows">${rows}</ul><div class="sh-foot">${done()}</div></div>`);
      return;
    }
    if (s.ask && slot.length && !slot.includes(t)) { // tapped one that's someone else's: one question, nothing else
      const theirs = esc(list(slot.map(shortName)));
      patch(b, `<div class="sh"><h2 id="sheetTitle">Did ${t === me ? 'you' : esc(nameOf(t))} share this ${esc(it.name)}?</h2><p class="sub">${theirs} ${slot.length > 1 ? 'have' : 'has'} it now. Sharing splits the ${fmt(it.cents / it.qty)} evenly.</p>
        <div class="sh-foot"><button type="button" class="btn" data-act="s-yes"><span>Yes, split it</span></button>${done('No, it’s theirs')}</div></div>`);
      return;
    }
    // Several on the receipt: how many each person had, then (optionally) who shared a single one.
    const open = inf.slots.filter((x) => !x.length).length;
    const counts = order.map((pid) => {
      const p = T.people[pid], label = pid === me ? 'You' : esc(p.name);
      const n = inf.slots.filter((x) => x.includes(pid)).length;
      const shared = inf.slots.filter((x) => x.length > 1 && x.includes(pid)).length;
      return `<li class="line"><span class="nm">${label}${shared ? ` <span class="x">${shared} shared</span>` : ''}</span>
        <span class="stepper"><button type="button" data-act="s-dec" data-p="${pid}" aria-label="One fewer for ${label}" ${n ? '' : 'disabled'}>−</button><output aria-label="${label} has">${n}</output><button type="button" data-act="s-inc" data-p="${pid}" aria-label="One more for ${label}" ${open ? '' : 'disabled'}>+</button></span></li>`;
    }).join('');
    const strip = `<ul class="rows">${inf.slots.map((ps, j) => `<li><button type="button" class="line" data-act="s-pick" data-k="${j}" aria-pressed="${!!s.share && j === k}" aria-label="Number ${j + 1}: ${ps.length ? esc(list(named(ps))) : 'nobody yet'}. Tap to choose who shared it"><span class="nm">Number ${j + 1}</span><span class="who">${ps.length ? esc(list(named(ps))) : 'nobody yet'}</span></button></li>`).join('')}</ul>`;
    let share = '';
    if (s.share) {
      share += `<h3>Who shared number ${k + 1}?</h3><ul class="rows">${rows}</ul>
        ${slot.length ? `<button type="button" class="text strong" data-act="s-all">Same people for all ${it.qty}</button>` : ''}`;
    }
    patch(b, `<div class="sh">${title}
      <p class="sub">${it.qty} on the receipt, ${fmt(it.cents / it.qty)} each. ${open ? `${open} not picked yet.` : 'All picked.'}</p>
      <h3>How many each person had</h3><ul class="rows">${counts}</ul>
      <h3>Did two people share one?</h3><p class="sub">Tap it, then tap who shared it.</p>${strip}
      ${share}
      <div class="sh-foot">${done()}</div></div>`);
  } else if (s.type === 'qr') {
    patch(b, `<div class="sh"><h2 id="sheetTitle">Show this to the table</h2><p class="sub">They point their camera at it to open the tab.</p>${qrHtml()}
      <div class="sh-foot"><button type="button" class="btn" data-act="share"><span>${sends() ? 'Send the link instead' : 'Copy the link instead'}</span></button>${done()}</div></div>`);
  } else if (s.type === 'ways') {
    const r = C.byId[me];
    if (!canPay(r)) { closeSheet(); return; }
    const rest = waysHere().slice(1);
    patch(b, `<div class="sh"><h2 id="sheetTitle">Pay another way</h2><p class="sub">You owe ${esc(T.payer.name)} ${fmt(r.owed)}.</p>
      <ul class="rows">${rest.map((k) => { const [button, note] = payAction(k, r.owed, 'line'); return `<li>${button}${note ? `<p class="note">${note}</p>` : ''}</li>`; }).join('')}
      <li><button type="button" class="line" data-act="other"><span>I’ve already paid ${esc(T.payer.name)}</span></button></li></ul>
      <div class="sh-foot">${done('Cancel')}</div></div>`);
  } else if (s.type === 'wrong') {
    const row = (act, label, sub) => `<li><button type="button" class="line" data-act="${act}"><span class="nm">${label}<small>${sub}</small></span>${CHEV}</button></li>`;
    patch(b, `<div class="sh"><h2 id="sheetTitle">Something wrong?</h2><ul class="rows">
      ${T.closed ? '' : row('fixitems', 'Change what I had', C.byId[me].locked ? 'You’ve paid, so your total won’t change' : 'Add, remove or split an item')}
      ${showAll() ? row('seetab', 'See the whole tab', 'Everyone’s items and totals') : ''}
      ${C.byId[me].p.paid != null ? row('unpaid-me', 'Unmark as paid', `You marked ${fmt(C.byId[me].p.paid)} as paid. This doesn’t move any money.`) : ''}
      ${isHost ? '' : row('switch', `I’m not ${esc(T.people[me].name)}`, 'Pick a different name')}</ul>
      <div class="sh-foot">${done('Close')}</div></div>`);
  } else if (s.type === 'paycheck') {
    patch(b, `<div class="sh"><h2 id="sheetTitle">Did your ${wayName(s.how)} payment go through?</h2><p class="sub">Saying yes tells ${esc(T.payer.name)} you’ve paid. It doesn’t send any money.</p>
      <div class="sh-foot"><button type="button" class="btn" data-act="paidyes" data-amt="${s.amt}">Yes, I paid ${fmt(s.amt)}</button>${done('Not yet')}</div></div>`);
  } else if (s.type === 'other' || s.type === 'markpaid') {
    if (b.querySelector('#amount')) return; // keep what they're typing
    const who = s.type === 'other' ? me : s.p;
    const r = C.byId[who];
    b._h = null;
    b.innerHTML = `<div class="sh"><h2 id="sheetTitle">${s.type === 'other' ? 'How much did you send?' : `What did ${esc(nameOf(who))} pay?`}</h2>
      <p class="sub">${s.type === 'other' ? 'Cash, Apple Cash, anything. Put in what you actually sent.' : 'Put in what they actually paid you.'}</p>
      <form id="amountForm"><label class="sr" for="amount">Amount in dollars</label>
      <div class="adorn"><span aria-hidden="true">$</span><input id="amount" class="in n" inputmode="decimal" value="${dollars(Math.max(0, r.owed))}" autocomplete="off"></div>
      <div class="sh-foot"><button class="btn" type="submit">Save</button>${done('Cancel')}</div></form></div>`;
  } else if (s.type === 'close') {
    patch(b, `<div class="sh"><h2 id="sheetTitle">Close the tab?</h2><p class="sub">Nobody can change their items after this, but anyone who owes can still pay. You can reopen it.</p>
      <div class="sh-foot"><button type="button" class="btn" data-act="close-yes">Close the tab</button>${done('Cancel')}</div></div>`);
  } else if (s.type === 'settings') {
    if (b.querySelector('#settingsForm')) return; // keep what they're typing
    b._h = null;
    b.innerHTML = `<div class="sh"><h2 id="sheetTitle">Name, payment and privacy</h2>
      <form id="settingsForm" autocomplete="off">
      <label class="f" for="sTitle">Name of the tab</label><input id="sTitle" class="in" maxlength="60" value="${esc(T.title || '')}">
      <h3>How friends pay ${payerYou('you')}</h3>
      <p class="sub">Fill in any you use. The first one becomes their pay button.</p>
      ${WAYS.map((k) => payField(k, T.payer[k])).join('')}
      <label class="switch"><input type="checkbox" id="sPrivate" ${T.private ? 'checked' : ''}><span class="track" aria-hidden="true"></span><span class="nm">Keep totals private<small>Friends see only their own total. They can still see who picked each item.</small></span></label>
      <div class="sh-foot"><button class="btn" type="submit">Save</button>${done('Cancel')}</div></form>
      <div class="sh-foot"><button type="button" class="text" data-act="copyhost">Copy the host link, to manage this tab from another phone</button><button type="button" class="text" data-act="report">Open this tab’s activity as raw data</button></div></div>`;
  } else if (s.type === 'who') {
    if (b.querySelector('#renameInput')) return;
    const p = T.people[me];
    b._h = null;
    b.innerHTML = `<div class="sh"><h2 id="sheetTitle">You’re ${esc(p.name)}</h2><p class="sub">${me === HOST ? 'Fix how your name shows on the tab.' : 'Fix your name, or switch if this isn’t you.'}</p>
      <form id="renameForm"><label class="sr" for="renameInput">Your name</label><input id="renameInput" class="in" maxlength="24" value="${esc(p.name)}">
      <div class="sh-foot"><button class="btn" type="submit">Save name</button>
      ${me === HOST ? '' : `<button type="button" class="text" data-act="switch">I’m not ${esc(p.name)}</button>`}${done('Close')}</div></form></div>`;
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
  if (T.mode === 'even') { setUnits(it.id, p, units(it.id, p) > 0 ? 0 : 1); return; }
  const k = 0, sl = slotsNow(it);
  slotOp({ a: sl[k].includes(p) ? 'leave' : 'join', i: it.id, k, p });
}
const openMine = () => showBill();
function fixItems(to = 'items') { view = to; fixing = true; if (sheet) closeSheet(); renderAll(); }
function setMe(id, fromLink) {
  me = id;
  store.set('tab-me:' + tabId, id);
  if (id) beacon({ op: 'pick', p: id });
  landed = false;
  rememberTab();
  if (!fromLink) renderAll();
}
// Back to the list of people (or to your own items), from editing someone else's.
function editDone() {
  view = isHost || editReturn || editFor ? 'people' : 'items';
  editFor = null; editReturn = null;
  renderAll();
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
// Phones open their share menu, where you choose who gets it; browsers without one copy the link. The buttons say which.
const sends = () => !!navigator.share;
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
  if (how === 'zelle') return; // only copied so far: ask once they're back from their bank app
  setTimeout(() => { if (payReturn && !document.hidden) openSheet({ type: 'paycheck', amt: payReturn.amt, how: payReturn.how }); }, 1500);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(pollT); return; }
  lastActivity = Date.now();
  if (payReturn) openSheet({ type: 'paycheck', amt: payReturn.amt, how: payReturn.how });
  if (tabId && T) { poll(); if (pend.size || pendOps.length) scheduleFlush(50); }
});

function pageClick(e) {
  if (!tabId) { startClick(e); return; }
  if (!T) return;
  // A price or a name beside an item is part of its line.
  const b = e.target.closest('[data-act]') || (e.target.closest('.item') || app).querySelector(':scope > .pick'); if (!b || b.disabled) return;
  const a = b.dataset.act;
  lastActivity = Date.now();
  if (a === 'pick') { setMe(b.dataset.p); return; }
  if (a === 'view') { view = b.dataset.v; editFor = null; editReturn = null; renderAll(); return; }
  if (a === 'assignto') { editFor = b.dataset.p === me ? null : b.dataset.p; renderAll(); return; }
  if (a === 'tomine') { if (hasBill(compute_().byId[me])) showBill(); else { view = 'items'; renderAll(); } return; }
  if (a === 'lines') { showLines = !showLines; renderAll(); return; }
  const it = b.dataset.i && T.items.find((x) => x.id === b.dataset.i);
  if (a === 'item' && it) { openSheet({ type: 'item', i: it.id }); return; }
  if (a === 'slot' && it) {
    const k = Number(b.dataset.k), t = who(), sl = slotsNow(it)[k] || [];
    if (!sl.length) slotOp({ a: 'take', i: it.id, p: t });
    else if (sl.includes(t)) slotOp({ a: 'leave', i: it.id, k, p: t });
    else openSheet({ type: 'item', i: it.id, k, ask: true });
    return;
  }
  if (a === 'toggle' && it) toggleItem(it, who());
  if (a === 'editfor') { editFor = b.dataset.p === me ? null : b.dataset.p; editReturn = 'people'; view = 'items'; renderAll(); return; }
  if (a === 'editdone') { editDone(); return; }
  if (a === 'mine') { openMine(); return; }
  if (a === 'pay') { tapPay(b); return; }
  if (a === 'ways' || a === 'wrong' || a === 'other') { openSheet({ type: a }); return; }
  if (a === 'fixitems') { fixItems(); return; }
  if (a === 'assign' && it) { openSheet({ type: 'item', i: it.id }); return; }
  if (a === 'pool') act({ op: 'setup', pool: b.dataset.v === 'none' ? null : b.dataset.v }, b.dataset.v === 'spread' ? 'Split across everyone who hasn’t paid' : b.dataset.v === 'cover' ? payerYou('You’re covering it', `${T.payer.name} is covering it`) : 'Undone');
  if (a === 'remind') remind(b.dataset.p);
  if (a === 'remindall') remindAll();
  if (a === 'markpaid') openSheet({ type: 'markpaid', p: b.dataset.p });
  if (a === 'confirm') act({ op: 'confirm', p: b.dataset.p }, `Confirmed ${nameOf(b.dataset.p)}’s payment`);
  if (a === 'waive') act({ op: 'waive', p: b.dataset.p }, 'Let it go');
  if (a === 'unpaid') act({ op: 'unpaid', p: b.dataset.p }, 'No longer marked as paid', undoUnpaid(b.dataset.p));
  if (a === 'remove') removePerson(b.dataset.p);
  if (a === 'share') shareLink();
  if (a === 'settings') openSheet({ type: 'settings' });
  if (a === 'qr') openSheet({ type: 'qr' });
  if (a === 'newtab') { location.href = '/'; return; }
  if (a === 'report') window.open(`/api/report?t=${tabId}&key=${encodeURIComponent(hostKey)}`, '_blank', 'noopener');
  if (a === 'close') openSheet({ type: 'close' });
  if (a === 'reopen') act({ op: 'reopen' }, 'Tab reopened');
}
app.addEventListener('click', pageClick);
dockIn.addEventListener('click', pageClick);
app.addEventListener('toggle', (e) => {
  const d = e.target;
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
    if (people().some((p) => sameName(p.name, name))) { toast(`${name} is already on the tab`); return; }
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
  if (T && isHost && view !== 'people') { view = 'people'; renderAll(); return; }
  if (T && fixing && hasBill(compute_().byId[me])) { showBill(); return; }
  location.href = '/';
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
  if (a === 'unpaid-me') { closeSheet(); act({ op: 'unpaid', p: me }, 'No longer marked as paid', undoUnpaid(me)); return; }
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
    if (a === 's-yes') { closeSheet(); slotOp({ a: 'join', i: it.id, k, p: who() }); return; }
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
    renderStart();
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
