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

  const q = (event.queryStringParameters?.q || '').trim();
  if (!q || q.length > 100) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'INVALID_QUERY' }) };
  }

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return { statusCode: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ error: 'API_KEY_NOT_SET' }) };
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
        return { statusCode: 429, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ error: 'QUOTA_EXCEEDED' }) };
      }
      return { statusCode: res.status, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ error: 'UPSTREAM_ERROR', detail: data?.error?.message || '' }) };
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
  } catch (e) {
    return { statusCode: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ error: 'FETCH_FAILED' }) };
  }
};
