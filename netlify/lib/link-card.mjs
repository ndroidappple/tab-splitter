// The card a tab's link turns into in Messages, WhatsApp, Slack and so on: a big picture with a title
// that says what to do next. Those apps never run the page's JavaScript, so the words have to be in
// the HTML when it leaves the server. Apple's rules (TN3156): keep the brand out of the title
// (og:site_name carries it), and make the picture 900px or wider. It also says to keep words out of the
// picture; the one exception here is people's names, sized to stay readable (names-card.mjs).

import { HOST, SLACK, compute, people } from '../../public/split.mjs';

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
  const card = (picture, title, names) => ({ picture, title, description, names });

  const r = person && person !== HOST ? C.byId[person] : null;
  if (r && r.owed > SLACK) return card('pay', `${r.p.name}, pay ${payer} ${fmt(r.owed)}${forTab}`);
  if (r && r.p.paid != null) return card('done', `${r.p.name}, you’re all set${forTab}`);
  if (C.allPaid) return card('done', lead('all settled up'));
  if (pay || T.closed) return card('pay', lead(`pay ${payer} back`), true);
  return card('claim', lead(T.mode === 'even' || C.allClaimed ? `see your share, pay ${payer}` : `pick your items, pay ${payer}`), true);
}

/** Where the picture with everyone's name is. The address changes when the names do, so nothing shows an old one. */
export function namesPicture(T, picture) {
  let h = 5381;
  for (const ch of people(T).map((p) => `${p.name}/${p.color}`).join('|')) h = (h * 33 + ch.codePointAt(0)) >>> 0;
  return `/card/${T.id}/${picture}-${h.toString(36)}.png`;
}

export function cardTags(card, origin, url, T) {
  const names = card.names && T && people(T).length > 1;
  const img = origin + (names ? namesPicture(T, card.picture) : `/cards/${card.picture}.jpg`);
  const alt = names ? `A smiling receipt with everyone’s name: ${people(T).map((p) => p.name).join(', ')}` : ALT[card.picture];
  return `<title>${esc(card.title)}</title>
<meta name="description" content="${esc(card.description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Splitty">
<meta property="og:title" content="${esc(card.title)}">
<meta property="og:description" content="${esc(card.description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:type" content="${names ? 'image/png' : 'image/jpeg'}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">`;
}

/** Swaps the page's general card for this tab's, between the two link-card comments in index.html. */
export const withCard = (html, tags) => html.replace(/(<!-- link-card -->)[\s\S]*?(<!-- \/link-card -->)/, (_, a, b) => `${a}\n${tags}\n${b}`);
