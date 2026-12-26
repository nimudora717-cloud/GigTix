// Netlify Function (v2): Fetch and parse Note RSS feed for https://note.com/urakata_ojiji
// Cached at CDN edge for 30 minutes so new Note articles appear automatically with minimal requests.

const NOTE_RSS_URL = 'https://note.com/urakata_ojiji/rss';

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : '';
}

function cleanExcerpt(html) {
  return String(html || '')
    .replace(/<a[^>]*>続きをみる<\/a>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
}

function fmtDate(pubDate) {
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default async (req) => {
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  try {
    const res = await fetch(NOTE_RSS_URL, {
      headers: { 'User-Agent': 'GigTix-NoteFeed/1.0' }
    });
    if (!res.ok) throw new Error('RSS_HTTP_' + res.status);
    const xml = await res.text();

    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const items = itemMatches.slice(0, 6).map(block => {
      const title = extractTag(block, 'title').slice(0, 120);
      const rawLink = extractTag(block, 'link');
      const link = /^https:\/\/note\.com\/[A-Za-z0-9_./-]+$/.test(rawLink) ? rawLink : '';
      const rawThumb = extractTag(block, 'media:thumbnail');
      const thumb = /^https:\/\/[A-Za-z0-9.-]+\/[^\s"'<>]+$/.test(rawThumb) ? rawThumb : '';
      const excerpt = cleanExcerpt(extractTag(block, 'description'));
      const date = fmtDate(extractTag(block, 'pubDate'));
      return title && link ? { title, link, thumb, excerpt, date } : null;
    }).filter(Boolean);

    return new Response(JSON.stringify({
      profileUrl: 'https://note.com/urakata_ojiji',
      items
    }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=1800, s-maxage=1800'
      }
    });
  } catch {
    return new Response(JSON.stringify({ error: 'FEED_UNAVAILABLE', items: [] }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }
};
