// The card a tab's link turns into in Messages, WhatsApp, Slack and so on: a big picture with a title
// that says what to do next. Those apps never run the page's JavaScript, so the words have to be in
// the HTML when it leaves the server. Apple's rules (TN3156): keep the brand out of the title
// (og:site_name carries it), keep words out of the picture, and make the picture 900px or wider.

import { HOST, SLACK, compute } from '../../public/split.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt = (c) => '$' + (c / 100).toFixed(2);

const ALT = {
  claim: 'A smiling receipt surrounded by pizza, a taco, beer and wine, each one checked off',
  pay: 'A smiling receipt catching gold coins',
  done: 'A happy receipt with a green check mark and confetti',
};

/** What the card says. `person` is who a personal link is for; `pay` marks a nudge to pay. */
export function cardFor(T, { person, pay } = {}) {
  const C = compute(T);
  const payer = T.payer.name;
  // Tabs nobody named are called "Tab" or "Tab · Dec 29".
  const name = !T.title || T.title === 'Tab' ? '' : T.title.replace(/^Tab · (.+)$/, '$1 tab');
  const lead = (what) => (name ? `${name}: ${what}` : what[0].toUpperCase() + what.slice(1));
  const forTab = name ? ` for ${name}` : '';
  const description = `${payer} paid ${fmt(T.charge)}. No app or account needed.`;
  const card = (picture, title) => ({ picture, title, description });

  const r = person && person !== HOST ? C.byId[person] : null;
  if (r && r.owed > SLACK) return card('pay', `${r.p.name}, pay ${payer} ${fmt(r.owed)}${forTab}`);
  if (r && r.p.paid != null) return card('done', `${r.p.name}, you’re all set${forTab}`);
  if (C.allPaid) return card('done', lead('all settled up'));
  if (pay || T.closed || (C.allClaimed && T.mode !== 'even')) return card('pay', lead(`pay ${payer} back`));
  if (T.mode === 'even') return card('pay', lead(`pay ${payer} your share`));
  return card('claim', lead(`pick your items, pay ${payer}`));
}

export function cardTags(card, origin, url) {
  const img = `${origin}/cards/${card.picture}.jpg`;
  return `<title>${esc(card.title)}</title>
<meta name="description" content="${esc(card.description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Splitty">
<meta property="og:title" content="${esc(card.title)}">
<meta property="og:description" content="${esc(card.description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(ALT[card.picture])}">
<meta name="twitter:card" content="summary_large_image">`;
}

/** Swaps the page's general card for this tab's, between the two link-card comments in index.html. */
export const withCard = (html, tags) => html.replace(/(<!-- link-card -->)[\s\S]*?(<!-- \/link-card -->)/, (_, a, b) => `${a}\n${tags}\n${b}`);
