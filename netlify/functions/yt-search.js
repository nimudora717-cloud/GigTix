// Netlify Function: YouTube Data API v3 search proxy with in-memory + CDN cache.
// Requires environment variable: YOUTUBE_API_KEY
const cache = new Map();
const TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_CACHE = 200;

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=3600'
  };
  const noCacheHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };

  // Allow requests originating from gigtix.jp (and Netlify preview domains)
  const origin = event.headers?.origin || event.headers?.Origin || '';
  const referer = event.headers?.referer || event.headers?.Referer || '';
  const src = origin || referer;
  if (src && !/^https:\/\/(www\.)?gigtix\.jp(\/|$)|^https:\/\/[a-z0-9-]+--gigtix\.netlify\.app(\/|$)|^https:\/\/gigtix\.netlify\.app(\/|$)/i.test(src)) {
    return { statusCode: 403, headers: noCacheHeaders, body: JSON.stringify({ error: 'FORBIDDEN' }) };
  }

  const q = (event.queryStringParameters?.q || '').trim();
  if (!q || q.length > 100) {
    return { statusCode: 400, headers: noCacheHeaders, body: JSON.stringify({ error: 'INVALID_QUERY' }) };
  }

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return { statusCode: 503, headers: noCacheHeaders, body: JSON.stringify({ error: 'API_KEY_NOT_SET' }) };
  }

  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return { statusCode: 200, headers, body: JSON.stringify({ items: hit.items, cached: true }) };
  }

  try {
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: '6',
      q,
      key: apiKey
    });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
    const data = await res.json();

    if (!res.ok) {
      const reason = data?.error?.errors?.[0]?.reason || '';
      if (res.status === 403 && /quota/i.test(reason)) {
        return { statusCode: 429, headers: noCacheHeaders, body: JSON.stringify({ error: 'QUOTA_EXCEEDED' }) };
      }
      return { statusCode: 502, headers: noCacheHeaders, body: JSON.stringify({ error: 'UPSTREAM_ERROR' }) };
    }

    const items = (data.items || [])
      .filter(it => it?.id?.videoId)
      .map(it => ({
        id: it.id.videoId,
        title: it.snippet?.title || '',
        channel: it.snippet?.channelTitle || '',
        thumb: it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url || ''
      }));

    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, { at: Date.now(), items });

    return { statusCode: 200, headers, body: JSON.stringify({ items, cached: false }) };
  } catch {
    return { statusCode: 500, headers: noCacheHeaders, body: JSON.stringify({ error: 'FETCH_FAILED' }) };
  }
};
