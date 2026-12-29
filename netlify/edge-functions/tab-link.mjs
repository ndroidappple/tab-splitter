// Runs when someone (or Messages, building a link preview) opens /t/<tab id>. It takes the normal page
// and fills in that tab's link card before sending it on. Whatever goes wrong, the plain page still
// goes out: a missing preview is fine, a tab that won't open is not.

import { cardFor, cardTags, withCard } from '../lib/link-card.mjs';

export default async (req, context) => {
  const page = await context.next();
  const url = new URL(req.url);
  const m = url.pathname.match(/^\/t\/([a-z0-9]{10})\/?$/);
  if (!m || page.status !== 200) return page;
  const plain = page.clone();
  try {
    const r = await fetch(new URL(`/api/tab?t=${m[1]}`, url), { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return plain;
    const q = url.searchParams;
    const T = await r.json();
    const card = cardFor(T, { person: q.get('p'), pay: q.has('pay') });
    const headers = new Headers(page.headers);
    for (const h of ['etag', 'last-modified', 'content-length', 'content-encoding']) headers.delete(h); // they describe the plain page
    return new Response(withCard(await page.text(), cardTags(card, url.origin, url.origin + url.pathname + url.search, T)), { status: 200, headers });
  } catch (e) {
    console.error('link card', e);
    return plain;
  }
};

export const config = { path: '/t/*', method: 'GET', onError: 'bypass' };
