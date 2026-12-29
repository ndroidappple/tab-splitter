// Run with: npm run test:page   (needs jsdom: npm i --no-save jsdom)
// Drives the real page code, one phone at a time, against the real server code.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { handle, keyFor, HOST } from '../netlify/lib/core.mjs';
import { compute } from '../public/split.mjs';
import { fakeStore } from './fake-store.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(here('../public/index.html'), 'utf8');
const appUrl = pathToFileURL(here('../public/app.mjs')).href;
const store = fakeStore();
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
let phoneCount = 0;

async function serve(url, init = {}) {
  const req = new Request('https://tab.test' + url, init);
  if (new URL(req.url).pathname === '/api/tab') return handle(req, store);
  return new Response(JSON.stringify({ error: 'not here' }), { status: 404 });
}

// Opens the page at `path` on a fresh "phone" and returns helpers for it.
async function phone(path, userAgent) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => console.log('PAGE ERROR:', e.stack.split('\n').slice(0, 3).join(' | ')));
  const dom = new JSDOM(html, { url: 'https://tab.test' + path, virtualConsole: vc });
  const w = dom.window;
  const D = w.HTMLDialogElement.prototype;
  D.showModal = function () { this.setAttribute('open', ''); };
  D.close = function () { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  w.scrollTo = () => {};
  if (userAgent) Object.defineProperty(w.navigator, 'userAgent', { value: userAgent });
  w.open = () => null;
  w.confirm = () => true;
  w.navigator.sendBeacon = (url, blob) => { blob.text().then((body) => serve(url, { method: 'POST', body })); return true; };
  const shared = [];
  Object.defineProperty(w.navigator, 'share', { value: async (what) => { shared.push(what); }, configurable: true });
  Object.assign(globalThis, { window: w, document: w.document, location: w.location, history: w.history, localStorage: w.localStorage, confirm: w.confirm });
  Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
  globalThis.fetch = (url, init) => serve(String(url), init);
  await import(appUrl + '?phone=' + (++phoneCount));
  await tick(30);
  const $ = (s) => w.document.querySelector(s);
  const click = async (sel) => { const el = typeof sel === 'string' ? $(sel) : sel; assert.ok(el, `nothing matches ${sel}`); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await tick(30); };
  const type = async (sel, value) => { const el = typeof sel === 'string' ? $(sel) : sel; assert.ok(el, `nothing matches ${sel}`); el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(); };
  const submit = async (sel) => { $(sel).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(30); };
  const settle = () => tick(400); // let queued claims save
  const text = (sel = 'body') => $(sel).textContent.replace(/\s+/g, ' ');
  return { w, $, click, type, submit, settle, text, shared };
}

// Phones share Node's globals; switch them back before using an earlier phone again.
function use(ph) {
  const w = ph.w;
  Object.assign(globalThis, { window: w, document: w.document, location: w.location, history: w.history, localStorage: w.localStorage });
  Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
}

let failures = 0;
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failures++; console.log('FAIL', name, '\n    ', e.stack.split('\n').slice(0, 4).join('\n     ')); } };

const WILD = [['Fried Cheese Curds', 2, '24.00'], ['Large Margherita', 1, '25.00'], ['Large Sausage & Pesto', 1, '27.00'], ['Large Hot Honey', 1, '27.00'],
  ['Von Stiehl Cherry Cider DRFT', 2, '16.00'], ['New Glarus Tailwagger DRFT', 1, '7.00'], ['Bloody Mary', 1, '10.00'], ['Diet Coke', 1, '4.00']];
let tabId, hostKey;
const raw = () => store.raw(keyFor(tabId));
const pid = (name) => Object.entries(raw().people).find(([, v]) => v.name === name)[0];
const iid = (name) => raw().items.find((i) => i.name === name).id;

// ---------- Nick starts the tab by typing the receipt ----------
const nick = await phone('/');
await step('start screen offers a photo or typing', async () => {
  assert.match(nick.text('main'), /Add a photo of the receipt.*Everyone picks what they had.*They pay you back/);
  assert.equal(nick.text('#dockIn label[for="photo"]'), 'Add a photo', 'it covers the camera, the library and files');
  assert.equal(nick.$('#photo').hasAttribute('capture'), false);
  assert.equal(nick.text('#brand'), 'Apiece — split your receipts.');
  await nick.click('[data-act="type"]');
  assert.equal(nick.w.document.querySelectorAll('.ie').length, 2);
});
await step('Back, in the header, steps back a screen and is hidden on the start screen', async () => {
  assert.equal(nick.$('#backBtn').hidden, false, 'shown on Check the receipt');
  await nick.click('#backBtn');
  await nick.settle();
  assert.match(nick.text('main'), /Add a photo of the receipt.*Everyone picks what they had.*They pay you back/);
  assert.equal(nick.$('#backBtn').hidden, true, 'hidden on the start screen');
  await nick.click('[data-act="type"]');
  assert.equal(nick.w.document.querySelectorAll('.ie').length, 2, 'the lines are still there');
});
await step('typing the Wild Tomato receipt shows tax, fees and tip as the difference', async () => {
  for (let k = 2; k < WILD.length; k++) await nick.click('[data-act="addline"]');
  const rows = nick.w.document.querySelectorAll('.ie');
  for (const [k, [name, qty, price]] of WILD.entries()) {
    await nick.type(rows[k].querySelector('[data-f="name"]'), name);
    await nick.type(rows[k].querySelector('[data-f="qty"]'), String(qty));
    await nick.type(rows[k].querySelector('[data-f="price"]'), price);
  }
  await nick.type('#tTitle', 'Wild Tomato');
  await nick.type('#charge', '180.09');
  assert.match(nick.text('#reviewStatus'), /Subtotal ?\$140\.00 .*Tax, fees and tip ?\$40\.09/);
  // Tax is only asked about, never required; adding it names the tip as well
  assert.equal(nick.$('#tax'), null);
  await nick.click('[data-act="addtax"]');
  await nick.type('#tax', '12.09');
  assert.match(nick.text('#hero'), /with \$28\.00 tip: \$180\.09/);
  await nick.type('#tax', '99');
  assert.match(nick.text('#reviewWarn'), /tax doesn’t fit/);
  await nick.type('#tax', '12.09');
  const draft = JSON.parse(nick.w.localStorage.getItem('tab-draft'));
  assert.equal(draft.items.length, WILD.length, 'the receipt is saved as it is typed');
  assert.equal(draft.charge, '180.09');
});
await step('adding people and creating the tab makes Nick the host', async () => {
  await nick.click('[data-act="toPeople"]');
  await nick.type('#hostName', 'Nick');
  await nick.type('#venmo', '@nick-szambelan');
  for (const n of ['Anna', 'Ben']) { nick.$('#addName').value = n; await nick.submit('#addForm'); }
  assert.match(nick.text('#chips'), /Anna.*Ben/);
  await nick.click('[data-act="create"]');
  const m = nick.w.location.pathname.match(/^\/t\/([a-z0-9]{10})$/);
  assert.ok(m, nick.w.location.pathname);
  tabId = m[1];
  hostKey = nick.w.localStorage.getItem('tab-host:' + tabId);
  assert.ok(hostKey);
  assert.ok(!nick.$('#sheet').hasAttribute('open'), 'no chooser: the tab opens straight away');
  assert.ok(nick.$('#dockIn [data-act="share"]'), 'sharing the link is one tap from the tab');
  assert.equal(nick.w.localStorage.getItem('tab-draft'), null, 'the draft is gone once the tab exists');
  assert.equal(raw().charge, 18009);
  assert.equal(raw().tax, 1209);
  assert.equal(raw().payer.venmo, 'nick-szambelan');
  assert.match(nick.text('main'), /People/);
});
await step('Back is on the tab screen too', async () => {
  assert.equal(nick.$('#backBtn').hidden, false);
});
await step('Nick claims his own items and adds Ben’s for him', async () => {
  await nick.click('[data-act="view"][data-v="items"]');
  assert.match(nick.text('#head'), /What did you have\?Tap your own, then tap a name/);
  await nick.click(`[data-act="assignto"][data-p="${pid('Anna')}"]`);
  assert.match(nick.text('#head'), /What did Anna have\?/);
  await nick.click(`[data-act="assignto"][data-p="${HOST}"]`);
  await nick.click(`[data-act="toggle"][data-i="${iid('Large Sausage & Pesto')}"]`);
  await nick.click(`[data-act="toggle"][data-i="${iid('Bloody Mary')}"]`);
  await nick.click(`[data-act="slot"][data-i="${iid('Von Stiehl Cherry Cider DRFT')}"][data-owner=""]`);
  await nick.click('#dockIn [data-act="editdone"]');
  await nick.click(`[data-act="editfor"][data-p="${pid('Ben')}"]`);
  assert.match(nick.text('#head'), /What did Ben have\?/);
  await nick.click(`[data-act="toggle"][data-i="${iid('Large Hot Honey')}"]`);
  await nick.click(`[data-act="toggle"][data-i="${iid('New Glarus Tailwagger DRFT')}"]`);
  assert.match(nick.text('#hero'), /Ben’s total, with tax and tip: \$\d/);
  await nick.click('#dockIn [data-act="editdone"]');
  const benCard = nick.$(`details.pc[data-p="${pid('Ben')}"]`);
  assert.ok(benCard && !benCard.open, 'person cards start collapsed');
  assert.match(benCard.querySelector('summary').textContent, /Ben\s*owes\s*\$/);
  benCard.open = true; benCard.dispatchEvent(new nick.w.Event('toggle'));
  assert.match(nick.text('main'), /Large Hot Honey/); // shown on Ben's card in People
  await nick.settle();
  const T = raw();
  assert.deepEqual(T.slots[iid('Large Hot Honey')], [[pid('Ben')]]);
  assert.equal(T.by[iid('Large Hot Honey')][pid('Ben')], HOST);
  assert.deepEqual(T.slots[iid('Bloody Mary')], [[HOST]]);
});

await step('a drink several people had: + once per person in the item sheet', async () => {
  await nick.click('[data-act="view"][data-v="items"]');
  const cider = iid('Von Stiehl Cherry Cider DRFT');
  await nick.click(`[data-act="item"][data-i="${cider}"]`); // Split, beside the one he has
  // Nick already has one; give the other to Ben, then take it back off
  await nick.click(`#sheetBody [data-act="s-inc"][data-p="${pid('Ben')}"]`);
  await nick.settle();
  assert.deepEqual(raw().slots[cider], [[HOST], [pid('Ben')]]);
  assert.ok(nick.$(`#sheetBody [data-act="s-inc"][data-p="${pid('Anna')}"]`).disabled, 'no open ones left');
  await nick.click(`#sheetBody [data-act="s-dec"][data-p="${pid('Ben')}"]`);
  await nick.settle();
  assert.deepEqual(raw().slots[cider], [[HOST], []]);
  await nick.click('#sheetBody [data-act="close-sheet"]');
  await nick.click('#dockIn [data-act="editdone"]');
});

// ---------- Anna opens the group link ----------
const anna = await phone('/t/PLACEHOLDER'.replace('PLACEHOLDER', tabId));
let annaOwed;
await step('the items keep the receipt’s order, with who has what and what’s left', async () => {
  use(nick);
  await nick.click('[data-act="view"][data-v="items"]');
  const names = [...nick.w.document.querySelectorAll('.item .nm')].map((x) => x.textContent.trim());
  assert.deepEqual([...new Set(names)].slice(0, 3), WILD.slice(0, 3).map(([n]) => n));
  const row = (name) => [...nick.w.document.querySelectorAll('.item')].filter((x) => x.textContent.includes(name));
  assert.ok(row('Bloody Mary')[0].classList.contains('mine'));
  assert.ok(row('Hot Honey')[0].classList.contains('theirs') && /Ben/.test(row('Hot Honey')[0].textContent));
  assert.deepEqual(row('Cherry Cider').map((x) => x.classList.contains('mine')), [true, false], 'his, then the one that’s left');
  assert.match(row('Cherry Cider')[1].textContent, /1 left/);
  await nick.click('#dockIn [data-act="editdone"]');
  use(anna);
});

await step('Anna sees the names Nick added and taps hers', async () => {
  assert.match(anna.text('main'), /Who are you\?/);
  assert.match(anna.text('main'), /Anna/);
  assert.ok(anna.$('#meBtn').hidden && anna.$('#dock').hidden, 'just the names');
  await anna.click(`[data-act="pick"][data-p="${pid('Anna')}"]`);
  assert.match(anna.text('#head'), /What did you have\?Nick paid\. Tap everything you had\./, 'nothing is hers yet, so she gets the items');
  assert.match(anna.text('#dockIn'), /Nothing picked yet/);
  assert.equal(anna.$('#dockIn .btn'), null, 'no button until there is something to do with it');
});
await step('Anna claims her pizza and cider, and shares the curds with Nick', async () => {
  await anna.click(`[data-act="toggle"][data-i="${iid('Large Margherita')}"]`);
  const cider = iid('Von Stiehl Cherry Cider DRFT');
  // Nick's cider isn't hers: tapping it asks whether she shared it, and changes nothing yet
  await anna.click(`[data-act="slot"][data-i="${cider}"][data-owner="${HOST}"]`);
  assert.match(anna.text('#sheetBody'), /Did you share this Von Stiehl Cherry Cider DRFT\?/);
  await anna.click('#sheetBody [data-act="close-sheet"]');
  assert.deepEqual(raw().slots[cider], [[HOST], []]);
  await anna.click(`[data-act="slot"][data-i="${cider}"][data-owner=""]`);
  const owners = [...anna.w.document.querySelectorAll(`[data-act="slot"][data-i="${cider}"]`)].map((b) => b.dataset.owner);
  assert.deepEqual(owners, [pid('Anna'), HOST], 'one each, nothing open, hers first');
  // Both curds were shared with Nick: she takes one, then ticks both of them on the first, then "same for all"
  await anna.click(`[data-act="slot"][data-i="${iid('Fried Cheese Curds')}"][data-owner=""]`);
  await anna.click(`[data-act="item"][data-i="${iid('Fried Cheese Curds')}"]`);
  assert.match(anna.text('#sheetBody'), /How many each person had/);
  await anna.click('#sheetBody [data-act="s-pick"][data-k="0"]');
  await anna.click(`#sheetBody [data-act="s-toggle"][data-p="${HOST}"]`);
  await anna.click('#sheetBody [data-act="s-all"]');
  await anna.settle();
  await anna.click('#sheetBody [data-act="close-sheet"]');
  await anna.settle();
  const C = compute(raw());
  annaOwed = C.byId[pid('Anna')].total;
  assert.ok(Math.abs(annaOwed - 4500 * 18009 / 14000) < 1);
  assert.match(anna.text('#hero'), new RegExp('\\$' + (annaOwed / 100).toFixed(2)));
});
await step('the Pay button opens Venmo with the exact amount, and coming back marks her paid', async () => {
  assert.equal(anna.text('#dockIn [data-act="mine"]'), 'Review and pay');
  await anna.click('#dockIn [data-act="mine"]');
  const page = anna.text('main');
  assert.match(page, /You owe Nick/);
  assert.match(page, /Large Margherita.*Tax.*Tip/);
  assert.doesNotMatch(page, /Hot Honey/, 'nobody else’s items');
  const a = anna.$('#dockIn a[data-act="pay"][data-how="venmo"]');
  assert.equal(a.textContent, 'Pay with Venmo');
  assert.match(a.href, /^https:\/\/venmo\.com\/nick-szambelan\?txn=pay&amount=/);
  assert.ok(a.href.includes('amount=' + (annaOwed / 100).toFixed(2)));
  await anna.click(a);
  Object.defineProperty(anna.w.document, 'hidden', { value: false, configurable: true });
  anna.w.document.dispatchEvent(new anna.w.Event('visibilitychange'));
  Object.defineProperty(anna.w.document, 'hidden', { value: true, configurable: true });
  await new Promise((r) => setTimeout(r, 30));
  assert.match(anna.text('#sheetBody'), /Did your Venmo payment go through\?/);
  await anna.click('#sheetBody [data-act="paidyes"]');
  const p = raw().people[pid('Anna')];
  assert.equal(p.paid, annaOwed);
  assert.equal(p.lock, annaOwed);
  assert.match(anna.text('main'), /You and Nick are square.*Nick can see you marked it paid/);
  await anna.click('main [data-act="wrong"], #dockIn [data-act="wrong"]');
  assert.match(anna.text('#sheetBody'), /Unmark as paid.*doesn’t move any money/);
  await anna.click('#sheetBody [data-act="close-sheet"]');
  assert.ok(raw().log.some((e) => e.type === 'pay_tapped' && e.person === pid('Anna')));
});

await step('friends can open People and see everyone’s breakdown, without host buttons', async () => {
  await anna.click('main [data-act="wrong"], #dockIn [data-act="wrong"]');
  await anna.click('#sheetBody [data-act="seetab"]');
  const t = anna.text('main');
  assert.match(t, /Ben/);
  assert.match(t, /Large Hot Honey/);
  assert.match(t, /Nick\s*paid the bill/);
  assert.equal(anna.$('[data-act="remind"]'), null);
  assert.equal(anna.$('[data-act="remove"]'), null);
  assert.equal(anna.$('[data-act="pool"]'), null);
  assert.equal(anna.$('#addPerson'), null);
  await anna.click('#backBtn');
  assert.match(anna.text('main'), /You and Nick are square/, 'Back returns to her bill');
});

// ---------- Ben opens his personal reminder link ----------
const ben = await phone(`/t/${tabId}?p=${pid('Ben')}`);
let benTotal;
await step('Ben’s personal link opens straight to his bill, and he can fix his items from it', async () => {
  assert.doesNotMatch(ben.text('main'), /Who are you\?/);
  assert.match(ben.text('main'), /You owe Nick/);
  assert.match(ben.text('main'), /1 item on the tab isn’t picked\. Had one\?/);
  await ben.click('main [data-act="wrong"], #dockIn [data-act="wrong"]');
  await ben.click('#sheetBody [data-act="fixitems"]');
  assert.match(ben.text('main'), /Added by Nick/);
  benTotal = compute(raw()).byId[pid('Ben')].total;
});
await step('"I paid another way" records $40, not the full amount', async () => {
  await ben.click('#dockIn [data-act="mine"]');
  assert.equal(ben.$('#dockIn [data-act="ways"]'), null, 'only Venmo is listed, so there is no other way to offer');
  await ben.click('#dockIn [data-act="other"]');
  ben.$('#amount').value = '40';
  await ben.submit('#amountForm');
  const p = raw().people[pid('Ben')];
  assert.equal(p.paid, 4000);
  assert.match(ben.text('main'), /You owe Nick.*Left after the \$40\.00 you paid/);
  assert.match(ben.text('main'), /You paid.*−\$40\.00/);
  assert.match(ben.text('main'), new RegExp('\\$' + ((benTotal - 4000) / 100).toFixed(2)));
});

// ---------- Nick, back on his host link, settles the rest ----------
const nick2 = await phone(`/t/${tabId}#h=${hostKey}`);
await step('the host link restores the host view', async () => {
  assert.match(nick2.text('main'), /1 item nobody picked.*Say who had it/);
  assert.match(nick2.text('main'), /Diet Coke/);
});
await step('Nick gives the Diet Coke to Ben and lets Ben’s remainder go', async () => {
  await nick2.click(`[data-act="assign"][data-i="${iid('Diet Coke')}"]`);
  assert.match(nick2.text('#sheetBody'), /Who had the Diet Coke\?/);
  await nick2.click(`#sheetBody [data-act="s-toggle"][data-p="${pid('Ben')}"]`);
  await nick2.click('#sheetBody [data-act="close-sheet"]');
  await nick2.settle();
  assert.deepEqual(raw().slots[iid('Diet Coke')], [[pid('Ben')]]);
  await nick2.click(`[data-act="waive"][data-p="${pid('Ben')}"]`);
  const C = compute(raw());
  assert.equal(C.byId[pid('Ben')].settled, true);
});
await step('a private reminder is just their own link, with no message around it', async () => {
  // Re-open Ben's remainder as owed to test the wording, then undo
  await nick2.click(`[data-act="unpaid"][data-p="${pid('Ben')}"]`);
  await nick2.click(`[data-act="remind"][data-p="${pid('Ben')}"]`);
  assert.deepEqual(nick2.shared.at(-1), { url: `https://tab.test/t/${tabId}?p=${pid('Ben')}` });
  await nick2.click('#app [data-act="remindall"]');
  assert.deepEqual(nick2.shared.at(-1), { url: `https://tab.test/t/${tabId}?pay=1` });
  await nick2.click('[data-act="qr"]');
  assert.match(nick2.text('#sheetBody'), /Show this to the table/);
  await nick2.click('#sheetBody [data-act="share"]');
  await nick2.click('#sheetBody [data-act="close-sheet"]');
  assert.deepEqual(nick2.shared.at(-1), { url: `https://tab.test/t/${tabId}` });
});
await step('a group link asks who you are once, then goes straight to your bill', async () => {
  const n = await phone(`/t/${tabId}?pay=1`);
  assert.match(n.text('main'), /Who are you\?.*Nick paid for Wild Tomato/);
  await n.click(`[data-act="pick"][data-p="${pid('Ben')}"]`);
  assert.ok(n.$('#dockIn a[data-act="pay"][data-how="venmo"]'));
  await n.click('main [data-act="wrong"], #dockIn [data-act="wrong"]');
  await n.click('#sheetBody [data-act="switch"]');
  assert.match(n.text('main'), /Who are you\?/, 'a wrong tap on a name can be undone');
  use(nick2);
});
await step('with no way to pay listed, the host is told and friends can still mark it paid; closing doesn’t lock them out', async () => {
  await handle(new Request('https://tab.test/api/tab', { method: 'POST', body: JSON.stringify({ t: tabId, op: 'setup', key: hostKey, venmo: '' }) }), store);
  const host = await phone(`/t/${tabId}#h=${hostKey}`);
  assert.match(host.text('main'), /Friends can’t pay you from here until you add Venmo/);
  await handle(new Request('https://tab.test/api/tab', { method: 'POST', body: JSON.stringify({ t: tabId, op: 'close', key: hostKey }) }), store);
  const b = await phone(`/t/${tabId}?p=${pid('Ben')}`);
  assert.equal(b.text('#dockIn [data-act="other"]'), 'I’ve paid Nick');
  await b.click('main [data-act="wrong"], #dockIn [data-act="wrong"]');
  assert.equal(b.$('#sheetBody [data-act="fixitems"]'), null, 'items are frozen');
  await handle(new Request('https://tab.test/api/tab', { method: 'POST', body: JSON.stringify({ t: tabId, op: 'reopen', key: hostKey }) }), store);
  await handle(new Request('https://tab.test/api/tab', { method: 'POST', body: JSON.stringify({ t: tabId, op: 'setup', key: hostKey, venmo: 'nick-szambelan' }) }), store);
  use(nick2);
});
await step('the host adds Cash App and keeps totals private: Ben sees only his own total and both ways to pay', async () => {
  await nick2.click('[data-act="settings"]');
  nick2.$('#cashapp').value = '$NickS';
  nick2.$('#sPrivate').checked = true;
  await nick2.submit('#settingsForm');
  assert.equal(raw().private, true);
  assert.equal(raw().payer.cashapp, 'NickS');
  const ben2 = await phone(`/t/${tabId}?p=${pid('Ben')}`);
  assert.ok(ben2.$('#dockIn a[data-how="venmo"]'));
  await ben2.click('main [data-act="wrong"], #dockIn [data-act="wrong"]');
  assert.equal(ben2.$('#sheetBody [data-act="seetab"]'), null);
  await ben2.click('#sheetBody [data-act="close-sheet"]');
  await ben2.click('#dockIn [data-act="ways"]');
  assert.match(ben2.$('#sheetBody a[data-how="cashapp"]').href, /^https:\/\/cash\.app\/\$NickS\/\d+\.\d\d$/);
  use(nick2);
  await nick2.click('[data-act="settings"]');
  nick2.$('#sPrivate').checked = false;
  await nick2.submit('#settingsForm');
  assert.equal(raw().private, false);
});
await step('Apple Cash opens Messages to the payer, and only Apple devices are offered it', async () => {
  const setup = (f) => handle(new Request('https://tab.test/api/tab', { method: 'POST', body: JSON.stringify({ t: tabId, op: 'setup', key: hostKey, ...f }) }), store);
  await setup({ applecash: '(555) 123-4567', zelle: 'n@example.com' });
  const ways = async (ua) => { const b = await phone(`/t/${tabId}?p=${pid('Ben')}`, ua); await b.click('#dockIn [data-act="ways"]'); return b; };
  const iphone = await ways('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)');
  assert.equal(iphone.$('#sheetBody [data-how="applecash"]').getAttribute('href'), 'sms:+15551234567');
  assert.match(iphone.text('#sheetBody'), /Pay with Cash App.*Copy Nick’s Zelle.*Open Messages for Apple Cash/);
  // Copying an address isn't paying: don't ask whether it went through until they've been to their bank app
  await iphone.click('#sheetBody [data-how="zelle"]');
  await tick(1700);
  assert.doesNotMatch(iphone.text('#sheetBody'), /go through\?/);
  const android = await ways('Mozilla/5.0 (Linux; Android 16)');
  assert.equal(android.$('#sheetBody [data-how="applecash"]'), null);
  assert.ok(android.$('#sheetBody [data-how="cashapp"]'));
  await setup({ applecash: '', zelle: '' });
  use(nick2);
});
await step('once everyone has paid and nothing is uncovered, the totals add up to the cent and the tab closes', async () => {
  const owed = compute(raw()).byId[pid('Ben')].owed;
  await nick2.click(`[data-act="markpaid"][data-p="${pid('Ben')}"]`);
  nick2.$('#amount').value = (owed / 100).toFixed(2);
  await nick2.submit('#amountForm');
  let C = compute(raw());
  if (Math.abs(C.pool) > 1) { await nick2.click('[data-act="pool"][data-v="spread"]'); C = compute(raw()); }
  assert.equal(C.res.reduce((s, r) => s + r.total, 0) + C.pool, 18009);
  assert.equal(C.allPaid, true, JSON.stringify({ pool: C.pool, res: C.res.map((r) => [r.p.name, r.total, r.owed, r.settled]) }));
  // Anna marked herself paid, so it's her word until Nick confirms it
  assert.match(nick2.text('main'), /Anna says they’ve paid.*Marked paid, not confirmed yet/);
  assert.doesNotMatch(nick2.text('main'), /Everyone’s square/);
  await nick2.click('#dockIn [data-act="confirm"]');
  assert.match(nick2.text('main'), /Everyone’s square/);
  await nick2.click('[data-act="close"]');
  await nick2.click('#sheetBody [data-act="close-yes"]');
  assert.equal(raw().closed, true);
  assert.match(nick2.text('main'), /This tab is closed/);
});

// ---------- A second dinner, on a phone that has hosted before ----------
await step('the tip buttons work out the total, the group comes back in one tap, and the QR comes before any chores', async () => {
  const again = await phone('/');
  again.w.localStorage.setItem('tab-crews', JSON.stringify([{ id: 'aaaaaaaaaa', names: ['Anna', 'Ben'] }]));
  await again.click('[data-act="type"]');
  const rows = again.w.document.querySelectorAll('.ie');
  await again.type(rows[0].querySelector('[data-f="name"]'), 'Pho');
  await again.type(rows[0].querySelector('[data-f="price"]'), '81.50');
  await again.click('[data-act="addtax"]');
  await again.type('#tax', '8.97');
  assert.equal(again.$('#charge').value, '90.47', 'the total follows the items and tax');
  await again.click('[data-act="tip"][data-v="20"]');
  assert.equal(again.$('#charge').value, '106.77');
  await again.click('[data-act="tip"][data-v="20"]');
  assert.equal(again.$('#charge').value, '90.47', 'tapping it again takes the tip off');
  await again.click('[data-act="tip"][data-v="custom"]');
  await again.type('#tipAmt', '10');
  assert.equal(again.$('#charge').value, '100.47');
  await again.type('#charge', '105');
  assert.match(again.text('#hero'), /with \$14\.53 tip/, 'a typed total wins, and the tip is what’s left');
  await again.click('[data-act="tip"][data-v="20"]');
  await again.click('[data-act="toPeople"]');
  await again.type('#hostName', 'Nick');
  await again.click('[data-act="addcrew"]');
  assert.match(again.text('#chips'), /Anna.*Ben/);
  assert.equal(again.$('[data-act="addknown"]'), null, 'nobody is offered twice');
  await again.click('[data-act="create"]');
  await again.settle();
  assert.ok(again.$('#app .qr-box svg.qr'));
  assert.equal(again.$('[data-act="assign"]'), null, 'no “Who had it?” list yet');
  assert.equal(store.raw(keyFor(again.w.location.pathname.slice(3))).charge, 10677);
  // Only this tab's entry: the simulated phones share globals, so an earlier one polling can save its group here too.
  const saved = JSON.parse(again.w.localStorage.getItem('tab-crews')).find((c) => c.id === again.w.location.pathname.slice(3));
  assert.deepEqual(saved.names, ['Anna', 'Ben']);
});

// ---------- Nick sets up a tab for Phil, who paid ----------
let philTab;
const forPhil = await phone('/');
await step('setting up a tab for someone else who paid', async () => {
  await forPhil.click('[data-act="type"]');
  const rows = forPhil.w.document.querySelectorAll('.ie');
  await forPhil.type(rows[0].querySelector('[data-f="name"]'), 'Burger');
  await forPhil.type(rows[0].querySelector('[data-f="price"]'), '20.00');
  await forPhil.type(rows[1].querySelector('[data-f="name"]'), 'Salad');
  await forPhil.type(rows[1].querySelector('[data-f="price"]'), '20.00');
  await forPhil.type('#charge', '50.00');
  await forPhil.click('[data-act="toPeople"]');
  await forPhil.click('[data-act="paidby"][data-v="other"]');
  await forPhil.type('#payerName', 'Phil');
  await forPhil.type('#p_venmo', 'phil-v');
  await forPhil.type('#hostName', 'Nick');
  forPhil.$('#addName').value = 'Anna'; await forPhil.submit('#addForm');
  assert.equal(forPhil.$('#payerName').value, 'Phil', 'the payer stays filled in after adding people');
  await forPhil.click('[data-act="create"]');
  philTab = forPhil.w.location.pathname.slice(3);
  const T = store.raw(keyFor(philTab));
  assert.equal(T.payer.name, 'Phil');
  assert.equal(T.payer.venmo, 'phil-v');
  const nickId = Object.entries(T.people).find(([, v]) => v.name === 'Nick')[0];
  assert.equal(T.organizer, nickId);
  assert.notEqual(nickId, HOST);
  assert.equal(forPhil.w.localStorage.getItem('tab-me:' + philTab), nickId, 'this phone is Nick, not Phil');
  assert.equal(JSON.parse(forPhil.w.localStorage.getItem('tab-profile')).name, 'Nick', 'Nick’s saved name stays his');
  assert.equal(JSON.parse(forPhil.w.localStorage.getItem('tab-profile')).venmo, '', 'Phil’s Venmo isn’t saved as Nick’s');
  assert.match(forPhil.text('main'), /Phil\s*paid, not picked yet/);
  assert.doesNotMatch(forPhil.text('main'), /owes? you|Owed to you/i);
  assert.ok(!forPhil.$(`[data-act="remove"][data-p="${nickId}"]`), 'Nick can’t remove himself');
});
await step('Nick claims his own item and pays Phil from the host phone', async () => {
  const T = store.raw(keyFor(philTab));
  const nickId = T.organizer, burger = T.items.find((i) => i.name === 'Burger').id;
  await handle(new Request('https://tab.test/api/tab', { method: 'POST', body: JSON.stringify({ t: philTab, op: 'slots', actor: nickId, key: forPhil.w.localStorage.getItem('tab-host:' + philTab), changes: [{ i: burger, p: nickId, a: 'take' }] }) }), store);
  const after = store.raw(keyFor(philTab));
  assert.ok(!(after.by[burger] || {})[nickId], 'not marked “added by Phil”');
  assert.equal(compute(after).byId[nickId].total, 2500);
});
await step('reopening the tab on that phone keeps it as Nick', async () => {
  const back = await phone('/t/' + philTab + '#h=' + forPhil.w.localStorage.getItem('tab-host:' + philTab));
  await tick(100);
  const T = store.raw(keyFor(philTab));
  assert.equal(back.w.localStorage.getItem('tab-me:' + philTab), T.organizer);
  assert.match(back.text('main'), /Nick owe Phil|You owe Phil|Waiting on|Phil/);
  assert.ok(!back.$(`[data-act="remind"][data-p="${T.organizer}"]`), 'no reminding yourself');
});

console.log(failures ? `\n${failures} failed` : '\nall page steps passed');
process.exit(failures ? 1 : 0);
