// Netlify Function (v2): Shared song & artist autocomplete catalog backed by Netlify Blobs.
// Stores only song titles, artist names, and registration counts (no personal data).
import { getStore } from '@netlify/blobs';

const CATALOG_KEY = 'popular_songs_v1';
const MAX_ENTRIES = 1000;
const MAX_BODY_BYTES = 32768;

function isAllowedOrigin(req, requireOrigin = false) {
  const src = req.headers.get('origin') || req.headers.get('referer') || '';
  if (!src) return !requireOrigin;
  return /^https:\/\/(www\.)?gigtix\.jp(\/|$)|^https:\/\/[a-z0-9-]+--gigtix\.netlify\.app(\/|$)|^https:\/\/gigtix\.netlify\.app(\/|$)|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(src);
}

function jsonRes(body, status = 200, cacheSec = 0) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheSec > 0 ? `public, max-age=${cacheSec}` : 'no-store'
    }
  });
}

function cleanStr(val, maxLen) {
  return String(val ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

export default async (req) => {
  if (!isAllowedOrigin(req, req.method === 'POST')) return jsonRes({ error: 'FORBIDDEN' }, 403);

  let store;
  try {
    store = getStore('repertoire-catalog');
  } catch {
    return jsonRes({ error: 'STORAGE_UNAVAILABLE' }, 503);
  }

  // GET: Return popular songs/artists (optional ?q= filter)
  if (req.method === 'GET') {
    const url = new URL(req.url);
    const q = cleanStr(url.searchParams.get('q') || '', 60).toLowerCase();
    const data = (await store.get(CATALOG_KEY, { type: 'json' })) || { items: [] };
    let items = Array.isArray(data.items) ? data.items : [];
    if (q) {
      items = items.filter(it =>
        (it.title || '').toLowerCase().includes(q) || (it.artist || '').toLowerCase().includes(q)
      );
    }
    items.sort((a, b) => (b.count || 0) - (a.count || 0));
    return jsonRes({ items: items.slice(0, 100) }, 200, q ? 30 : 300);
  }

  // POST: Record song title & artist registrations (deduped & count-incremented)
  if (req.method === 'POST') {
    const contentLen = Number(req.headers.get('content-length') || 0);
    if (contentLen > MAX_BODY_BYTES) return jsonRes({ error: 'PAYLOAD_TOO_LARGE' }, 413);
    let body;
    try {
      const rawText = await req.text();
      if (rawText.length > MAX_BODY_BYTES) return jsonRes({ error: 'PAYLOAD_TOO_LARGE' }, 413);
      body = JSON.parse(rawText);
    } catch { return jsonRes({ error: 'INVALID_JSON' }, 400); }
    const incoming = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];
    if (!incoming.length) return jsonRes({ ok: true, updated: 0 });

    const data = (await store.get(CATALOG_KEY, { type: 'json' })) || { items: [] };
    const map = new Map();
    (Array.isArray(data.items) ? data.items : []).forEach(it => {
      const k = `${(it.title || '').toLowerCase()}||${(it.artist || '').toLowerCase()}`;
      if (it.title) map.set(k, { title: it.title, artist: it.artist || '', count: Number(it.count || 1) });
    });

    const seenInReq = new Set();
    let updated = 0;
    incoming.forEach(raw => {
      const title = cleanStr(raw?.title, 100);
      const artist = cleanStr(raw?.artist, 80);
      if (!title || title.length < 2) return;
      const k = `${title.toLowerCase()}||${artist.toLowerCase()}`;
      if (seenInReq.has(k)) return;
      seenInReq.add(k);
      const cur = map.get(k);
      if (cur) cur.count = Math.min(999999, cur.count + 1);
      else map.set(k, { title, artist, count: 1 });
      updated++;
    });

    if (updated > 0) {
      const nextItems = [...map.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, MAX_ENTRIES);
      await store.setJSON(CATALOG_KEY, { items: nextItems, updatedAt: Date.now() });
    }
    return jsonRes({ ok: true, updated });
  }

  return jsonRes({ error: 'METHOD_NOT_ALLOWED' }, 405);
};
