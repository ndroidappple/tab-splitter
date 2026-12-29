// Draws the link picture with everyone's name beside the mascot. The names are labels, not buttons:
// Messages opens the same page wherever the card is tapped, so they mustn't look tappable.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { PALETTE, people } from '../../public/split.mjs';

/* How many names fit. A card is about 300pt wide on an iPhone, so 4px here is 1pt there. Apple's smallest
   text is 11pt, which is 44px, and labels that size stack 6 to a side: 12. Fewer names are drawn bigger.
   Only a name too long for its label goes below that (MIN_TEXT), then loses its later words, then its end. */
export const MAX_NAMES = 12;
const SIZES = { 1: [60, 118], 2: [60, 118], 3: [56, 108], 4: [52, 98], 5: [48, 90], 6: [44, 82] }; // names per side: [text, label height]
const MIN_TEXT = 37, COLUMN = 364, EDGE = 20, W = 1200, H = 630;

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
  return { font: asset('netlify/card/Inter-Bold-subset.otf'), widths: JSON.parse(asset('netlify/card/widths.json')), stage: { claim: String(asset('netlify/card/claim.svg')), pay: String(asset('netlify/card/pay.svg')) } };
})().catch((e) => { ready = null; throw e; }));

const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

/** The names to draw, the payer last: [{ text, color }], or null when one can't be written in the card's font. */
export function labels(T, widths) {
  const all = people(T);
  if (all.length < 2) return null;
  const list = [...all.slice(1), all[0]].map((p) => ({
    text: Array.from(p.name.normalize('NFC')).filter((ch) => widths[ch] != null).join('').trim(), // drops emoji
    color: PALETTE[(p.color || 0) % PALETTE.length],
  }));
  if (list.some((x) => !x.text)) return null;
  if (list.length <= MAX_NAMES) return list;
  return [...list.slice(0, MAX_NAMES - 1), { text: `+${list.length - MAX_NAMES + 1} more` }];
}

export function drawNames(stage, list, widths) {
  const width = (s, size) => Array.from(s).reduce((w, ch) => w + widths[ch], 0) * size / 1000;
  const perSide = Math.ceil(list.length / 2);
  const [text, h] = SIZES[perSide];
  const gap = perSide > 5 ? 14 : perSide > 3 ? 20 : 34;
  const tilt = perSide <= 2 ? 3 : perSide <= 3 ? 2 : 0;
  const out = list.map((x, k) => {
    const side = k % 2, row = Math.floor(k / 2);
    const rows = side ? Math.floor(list.length / 2) : perSide;
    const dot = x.color ? h * 0.7 : 0, pad = h * 0.15, after = h * 0.28, before = dot ? pad + dot + h * 0.14 : after;
    const room = COLUMN - before - after;
    let size = text, name = x.text;
    if (width(name, MIN_TEXT) > room) name = name.split(/[\s-]/)[0] || name;
    while (size > MIN_TEXT && width(name, size) > room) size -= 1;
    if (width(name, size) > room) {
      const chars = Array.from(name);
      while (width(chars.join('').trimEnd() + '…', size) > room) chars.pop();
      name = chars.join('').trimEnd() + '…';
    }
    const w = before + width(name, size) + after;
    const cx = side ? W - EDGE - COLUMN / 2 : EDGE + COLUMN / 2;
    const cy = H / 2 + (row - (rows - 1) / 2) * (h + gap);
    const left = -w / 2, mid = size * 0.36; // half a capital's height, to centre it
    const lean = tilt * ((row + side) % 2 ? 1 : -1);
    return `<g transform="translate(${cx} ${cy}) rotate(${lean})"><rect x="${left}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="#FFFFFF"/>${
      dot ? `<circle cx="${left + pad + dot / 2}" r="${dot / 2}" fill="${x.color}"/><text x="${left + pad + dot / 2}" y="${dot * 0.2}" text-anchor="middle" font-size="${dot * 0.55}" fill="#FFFFFF">${esc(Array.from(name)[0].toUpperCase())}</text>` : ''
    }<text x="${left + before}" y="${mid}" font-size="${size}" fill="#2B211C">${esc(name)}</text></g>`;
  });
  return stage.replace('<!-- names -->', () => `<g font-family="Inter" font-weight="700">${out.join('')}</g>`);
}

/** A PNG of the card, or null when the names can't be drawn (the caller uses the plain picture). */
export async function namesCard(T, picture) {
  const { font, widths, stage } = await load();
  const list = labels(T, widths);
  if (!list) return null;
  const r = new Resvg(drawNames(stage[picture] || stage.claim, list, widths), { font: { fontBuffers: [font], defaultFontFamily: 'Inter', loadSystemFonts: false } });
  try { return r.render().asPng(); } finally { r.free(); }
}
