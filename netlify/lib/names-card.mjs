// Draws the link picture with everyone's name, as lines on the app's wine red. The names are labels, not buttons:
// Messages opens the same page wherever the card is tapped, so they mustn't look tappable.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { people } from '../../public/split.mjs';

/* How many names fit. A card is about 300pt wide on an iPhone, so 4px here is 1pt there. Apple's smallest
   text is 11pt, which is 44px, and labels that size stack 6 to a side: 12. Fewer names are drawn bigger.
   Only a name too long for its label goes below that (MIN_TEXT), then loses its later words, then its end. */
export const MAX_NAMES = 12;
const SIZES = { 1: [68, 150], 2: [64, 140], 3: [60, 124], 4: [54, 108], 5: [50, 98], 6: [44, 86] }; // lines per column: [text, line height]
const MIN_TEXT = 37, EDGE = 84, GAP = 72, W = 1200, H = 630, COLUMN = (W - EDGE * 2 - GAP) / 2;

// netlify.toml packs these files with the function, at the same paths they have in the repo.
const asset = (path) => {
  for (const root of [process.cwd(), process.env.LAMBDA_TASK_ROOT, fileURLToPath(new URL('../../', import.meta.url))]) {
    try { if (root) return readFileSync(join(root, path)); } catch { /* try the next place */ }
  }
  throw new Error(`missing ${path}`);
};
let ready = null;
const load = () => (ready ||= (async () => {
  await initWasm(asset('node_modules/@resvg/resvg-wasm/index_bg.wasm'));
  return { font: asset('netlify/card/Inter-Bold-subset.otf'), widths: JSON.parse(asset('netlify/card/widths.json')) };
})().catch((e) => { ready = null; throw e; }));

const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

/** The names to draw, the payer last: [{ text }], or null when one can't be written in the card's font. */
export function labels(T, widths) {
  const all = people(T);
  if (all.length < 2) return null;
  const list = [...all.slice(1), all[0]].map((p) => ({
    text: Array.from(p.name.normalize('NFC')).filter((ch) => widths[ch] != null).join('').trim(), // drops emoji
  }));
  if (list.some((x) => !x.text)) return null;
  if (list.length <= MAX_NAMES) return list;
  return [...list.slice(0, MAX_NAMES - 1), { text: `+${list.length - MAX_NAMES + 1} more` }];
}

export function drawNames(list, widths) {
  const width = (s, size) => Array.from(s).reduce((w, ch) => w + widths[ch], 0) * size / 1000;
  const rows = Math.ceil(list.length / 2), [text, h] = SIZES[rows];
  const top = (H - rows * h) / 2;
  const out = list.map((x, k) => {
    let size = text, name = x.text;
    if (width(name, MIN_TEXT) > COLUMN) name = name.split(/[\s-]/)[0] || name;
    while (size > MIN_TEXT && width(name, size) > COLUMN) size -= 1;
    if (width(name, size) > COLUMN) {
      const chars = Array.from(name);
      while (width(chars.join('').trimEnd() + '…', size) > COLUMN) chars.pop();
      name = chars.join('').trimEnd() + '…';
    }
    // Down the first column, then the second, the way a list reads.
    const left = EDGE + Math.floor(k / rows) * (COLUMN + GAP), y = top + (k % rows) * h;
    return `<text x="${left}" y="${y + h / 2 + size * 0.36}" font-size="${size}">${esc(name)}</text><rect x="${left}" y="${y + h - 2}" width="${COLUMN}" height="2" opacity=".28"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#6E1A37"/><g font-family="Inter" font-weight="700" fill="#FFFFFF">${out.join('')}</g></svg>`;
}

/** A PNG of the card, or null when the names can't be drawn (the caller uses the plain picture). */
export async function namesCard(T) {
  const { font, widths } = await load();
  const list = labels(T, widths);
  if (!list) return null;
  const r = new Resvg(drawNames(list, widths), { font: { fontBuffers: [font], defaultFontFamily: 'Inter', loadSystemFonts: false } });
  try { return r.render().asPng(); } finally { r.free(); }
}
