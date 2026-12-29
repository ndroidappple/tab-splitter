// How one screen becomes the next. Screens are written as HTML strings; patch() changes only what's
// different, so a line that was on the last screen is still the same line on this one, and swap() moves it
// to its new place. What's finished fades first, then what stays travels, then what's new arrives, so
// nothing crosses anything on the way. With Reduce Motion everything just lands.
//
// Elements that should be followed carry data-key. data-fade marks words that change in place.
// data-own marks an inline style the script looks after, which patch() leaves alone.

import { still } from './motion.mjs';

export const EASE = 'cubic-bezier(.32,.04,.12,1)';
const MS = 520, OUT = 170;

const keyOf = (n) => (n.nodeType === 1 ? n.dataset.key || n.id || null : null);

/** Makes `root` hold `html`, keeping every element that is in both. */
export function patch(root, html) {
  if (root._h === html) return;
  root._h = html;
  const t = document.createElement('template');
  t.innerHTML = html;
  sync(root, t.content);
}
function sync(a, b) {
  const keyed = new Map();
  for (const c of a.childNodes) { const k = keyOf(c); if (k) keyed.set(k, c); }
  let at = a.firstChild;
  for (const n of [...b.childNodes]) {
    const k = keyOf(n);
    let old = k ? keyed.get(k) : at;
    if (!k) while (old && keyOf(old)) old = old.nextSibling;
    if (old && old.nodeType === n.nodeType && old.nodeName === n.nodeName) {
      if (old === at) at = at.nextSibling; else a.insertBefore(old, at);
      if (n.nodeType === 1) { attributes(old, n); sync(old, n); } else if (old.nodeValue !== n.nodeValue) old.nodeValue = n.nodeValue;
    } else a.insertBefore(n, at);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}
function attributes(old, n) {
  for (const { name, value } of [...n.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  for (const { name } of [...old.attributes]) if (!n.hasAttribute(name) && !(name === 'style' && 'own' in old.dataset)) old.removeAttribute(name);
}

/** Runs `change` and animates from what was on screen to what is. `turn` is true when it's a different screen. */
export function swap(change, turn) {
  if (still()) { change(); return; }
  const all = () => document.querySelectorAll('main [data-key], #dockIn [data-key]');
  const was = new Map();
  for (const el of all()) {
    const r = el.getBoundingClientRect();
    if (r.width) was.set(el.dataset.key, { el, r, text: el.textContent, copy: 'fade' in el.dataset ? el.cloneNode(true) : null });
  }
  change();
  const now = [...all()];
  for (const el of now) if (el._move) { el._move.cancel(); el._move = null; }
  const places = now.map((el) => [el, el.getBoundingClientRect()]);
  const tall = innerHeight, seen = new Set();
  let fresh = 0;
  for (const [el, r] of places) {
    const k = el.dataset.key, a = was.get(k), dock = !!el.closest('#dockIn');
    seen.add(k);
    if (!r.width || r.top > tall || r.bottom < 0) continue;
    if (!a) {
      el._move = el.animate([{ opacity: 0, transform: dock ? 'none' : 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: turn ? 230 + Math.min(fresh++, 10) * 30 : 0, easing: EASE, fill: 'backwards' });
      continue;
    }
    if (a.text !== el.textContent && (a.copy || k === 'go')) {
      if (a.copy && !dock) ghost(a.copy, a.r, true);
      (k === 'go' ? el.firstElementChild : el).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: !a.copy ? 0 : Math.abs(a.r.top - r.top) > 40 ? 380 : 130, easing: 'ease-out', fill: 'backwards' });
      continue;
    }
    if (dock) continue; // the button never travels
    const x = a.r.left - r.left, y = a.r.top - r.top;
    if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) el._move = el.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: MS, delay: turn ? 100 : 0, easing: EASE, fill: 'backwards' });
  }
  was.forEach((a, k) => { if (!seen.has(k) && !a.el.isConnected && a.r.top < tall && a.r.bottom > 0) ghost(a.el, a.r); });
}
// Something that has gone, fading where it was. Lines fade underneath the number and the button.
function ghost(el, r, over) {
  if (!el.animate) return;
  el.removeAttribute('data-key'); el.removeAttribute('id');
  el.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  Object.assign(el.style, { position: 'absolute', margin: 0, left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: over ? 2 : 0 });
  document.getElementById(over ? 'ghostsOver' : 'ghosts').append(el);
  const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT, easing: 'ease-out', fill: 'forwards' });
  a.finished.catch(() => {}).then(() => el.remove());
}

/** Shows an amount, rolling only the digits that changed: up when it grows, down when it falls. */
export function roll(el, text, up) {
  const was = el.dataset.v;
  if (was === text) return;
  el.dataset.v = text;
  el.innerHTML = Array.from(text, (ch) => `<span>${ch}</span>`).join('');
  if (still() || was == null || !el.animate) return;
  Array.from(text).forEach((ch, i) => {
    if (was[was.length - text.length + i] === ch) return;
    el.children[i].animate([{ transform: `translateY(${up ? 45 : -45}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 400, delay: (text.length - 1 - i) * 22, easing: EASE, fill: 'backwards' });
  });
}
