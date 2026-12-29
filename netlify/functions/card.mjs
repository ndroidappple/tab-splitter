// The picture on a shared tab's link: the mascot with everyone's name. If it can't be drawn (or the tab
// is gone), it sends the plain picture instead, so a link never shows up without one.

import { read, validId } from '../lib/core.mjs';
import { tabStore } from '../lib/store.mjs';
import { namesCard } from '../lib/names-card.mjs';

export async function handleCard(req, store) {
  const [, id, picture] = new URL(req.url).pathname.match(/^\/card\/([a-z0-9]+)\/(claim|pay)-[a-z0-9]+\.png$/) || [];
  try {
    const cur = validId(id) ? await read(store, id) : null;
    const png = cur && await namesCard(cur.data, picture);
    if (png) return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
  } catch (e) { console.error('names card', e); }
  return new Response(null, { status: 302, headers: { location: `/cards/${picture || 'claim'}.jpg`, 'cache-control': 'no-store' } });
}

export default async (req, context) => handleCard(req, tabStore(context));

export const config = { path: '/card/:id/:file' };
