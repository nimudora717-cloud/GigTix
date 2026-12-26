// Netlify Function (v2): Real-time viewer song poll backed by Netlify Blobs.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const POLL_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DATA_IMG_RE = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_BG_IMAGE_LEN = 480000; // ~350KB binary
const MAX_BODY_BYTES = 600000;
const MAX_VOTES_PER_POLL = 10000;

function sanitizeTheme(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const accent = HEX_COLOR_RE.test(String(raw.accent || '')) ? String(raw.accent) : '#2563eb';
  const accent2 = HEX_COLOR_RE.test(String(raw.accent2 || '')) ? String(raw.accent2) : accent;
  const bg = HEX_COLOR_RE.test(String(raw.bg || '')) ? String(raw.bg) : '#eef6ff';
  const text = HEX_COLOR_RE.test(String(raw.text || '')) ? String(raw.text) : '#0f172a';
  const bgBlur = Math.max(0, Math.min(24, Math.round(Number(raw.bgBlur ?? 4) || 0)));
  const cardAlpha = Math.max(40, Math.min(98, Math.round(Number(raw.cardAlpha ?? 86) || 86)));
  const rawImg = String(raw.bgImage || '');
  const bgImage = (rawImg.length <= MAX_BG_IMAGE_LEN && DATA_IMG_RE.test(rawImg)) ? rawImg : '';
  return { accent, accent2, bg, text, bgBlur, cardAlpha, bgImage };
}

function isAllowedOrigin(req, requireOrigin = false) {
  const src = req.headers.get('origin') || req.headers.get('referer') || '';
  if (!src) return !requireOrigin;
  return /^https:\/\/(www\.)?gigtix\.jp(\/|$)|^https:\/\/[a-z0-9-]+--gigtix\.netlify\.app(\/|$)|^https:\/\/gigtix\.netlify\.app(\/|$)|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(src);
}

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function cleanStr(val, maxLen) {
  return String(val ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function getClientIp(req) {
  const nfIp = req.headers.get('x-nf-client-connection-ip');
  if (nfIp) return nfIp.trim();
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return req.headers.get('client-ip')?.trim() || '';
}

function hashKey(salt, val) {
  return crypto.createHash('sha256').update(`${salt}:${val}`).digest('hex').slice(0, 24);
}

function sanitizePollForPublic(poll) {
  const votes = Array.isArray(poll.votes) ? poll.votes : poll.songs.map(() => 0);
  const totalVotes = votes.reduce((a, b) => a + (Number(b) || 0), 0);
  return {
    id: poll.id,
    kind: poll.kind || 'poll',
    title: poll.title,
    hostName: poll.hostName,
    theme: poll.theme || null,
    showVoteCount: !!poll.showVoteCount,
    closed: !!poll.closed,
    createdAt: poll.createdAt,
    totalVotes,
    songs: poll.songs.map((s, idx) => ({
      title: s.title,
      artist: s.artist || '',
      key: s.key || 0,
      ytId: s.ytId || '',
      origYtId: s.origYtId || '',
      tags: Array.isArray(s.tags) ? s.tags : [],
      votes: Number(votes[idx] || 0)
    }))
  };
}

export default async (req) => {
  if (!isAllowedOrigin(req, req.method === 'POST')) {
    return jsonRes({ error: 'FORBIDDEN' }, 403);
  }

  let store;
  try {
    store = getStore('repertoire-polls');
  } catch {
    return jsonRes({ error: 'STORAGE_UNAVAILABLE' }, 503);
  }

  const url = new URL(req.url);

  // GET: Fetch poll state & vote counts
  if (req.method === 'GET') {
    const id = (url.searchParams.get('id') || '').trim();
    if (!POLL_ID_RE.test(id)) return jsonRes({ error: 'INVALID_ID' }, 400);
    const poll = await store.get(id, { type: 'json' });
    if (!poll) return jsonRes({ error: 'NOT_FOUND' }, 404);
    return jsonRes({ poll: sanitizePollForPublic(poll) });
  }

  if (req.method !== 'POST') {
    return jsonRes({ error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const contentLen = Number(req.headers.get('content-length') || 0);
  if (contentLen > MAX_BODY_BYTES) {
    return jsonRes({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  }

  let body;
  try {
    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) return jsonRes({ error: 'PAYLOAD_TOO_LARGE' }, 413);
    body = JSON.parse(rawText);
  } catch {
    return jsonRes({ error: 'INVALID_JSON' }, 400);
  }

  const action = String(body?.action || '');

  // POST action=create: Create a new viewer poll
  if (action === 'create') {
    const rawSongs = Array.isArray(body.songs) ? body.songs.slice(0, 30) : [];
    const songs = rawSongs
      .map(s => {
        const title = cleanStr(s?.title, 100);
        if (!title) return null;
        const artist = cleanStr(s?.artist, 80);
        const rawKey = Number(s?.key || 0);
        const key = Number.isFinite(rawKey) ? Math.max(-12, Math.min(12, Math.round(rawKey))) : 0;
        const ytId = YT_ID_RE.test(String(s?.ytId || '')) ? String(s.ytId) : '';
        const origYtId = YT_ID_RE.test(String(s?.origYtId || '')) ? String(s.origYtId) : '';
        const tags = Array.isArray(s?.tags)
          ? s.tags.slice(0, 5).map(t => cleanStr(t, 20)).filter(Boolean)
          : [];
        return { title, artist, key, ytId, origYtId, tags };
      })
      .filter(Boolean);

    if (songs.length < 2) {
      return jsonRes({ error: 'NEED_AT_LEAST_2_SONGS' }, 400);
    }

    const pollId = crypto.randomBytes(6).toString('base64url');
    const adminToken = crypto.randomBytes(18).toString('base64url');
    const poll = {
      id: pollId,
      kind: 'poll',
      adminToken,
      title: cleanStr(body.title, 80) || 'リクエスト',
      hostName: cleanStr(body.hostName, 40) || '',
      theme: sanitizeTheme(body.theme),
      showVoteCount: !!body.showVoteCount,
      songs,
      votes: songs.map(() => 0),
      voters: {},
      voterIps: {},
      closed: false,
      createdAt: Date.now()
    };

    await store.setJSON(pollId, poll);
    return jsonRes({
      pollId,
      adminToken,
      poll: sanitizePollForPublic(poll)
    }, 201);
  }

  // POST action=createList: Publish a custom-themed read-only repertoire list (supports background image)
  if (action === 'createList') {
    const rawSongs = Array.isArray(body.songs) ? body.songs.slice(0, 200) : [];
    const songs = rawSongs
      .map(s => {
        const title = cleanStr(s?.title, 100);
        if (!title) return null;
        const artist = cleanStr(s?.artist, 80);
        const origYtId = YT_ID_RE.test(String(s?.origYtId || '')) ? String(s.origYtId) : '';
        return { title, artist, key: 0, ytId: '', origYtId, tags: [] };
      })
      .filter(Boolean);

    if (!songs.length) return jsonRes({ error: 'NO_SONGS' }, 400);

    const listId = crypto.randomBytes(6).toString('base64url');
    const doc = {
      id: listId,
      kind: 'list',
      title: cleanStr(body.title, 80) || '持ち曲リスト',
      hostName: cleanStr(body.hostName, 40) || '',
      theme: sanitizeTheme(body.theme),
      songs,
      votes: [],
      closed: false,
      createdAt: Date.now()
    };
    await store.setJSON(listId, doc);
    return jsonRes({ listId, poll: sanitizePollForPublic(doc) }, 201);
  }

  // POST action=vote: Cast 1 vote per voterId
  if (action === 'vote') {
    const pollId = cleanStr(body.pollId, 20);
    const songIdx = Number(body.songIdx);
    const voterId = cleanStr(body.voterId, 64);
    if (!POLL_ID_RE.test(pollId) || !Number.isInteger(songIdx) || voterId.length < 8) {
      return jsonRes({ error: 'INVALID_PARAMS' }, 400);
    }
    const poll = await store.get(pollId, { type: 'json' });
    if (!poll) return jsonRes({ error: 'NOT_FOUND' }, 404);
    if (poll.closed) return jsonRes({ error: 'POLL_CLOSED', poll: sanitizePollForPublic(poll) }, 409);
    if (songIdx < 0 || songIdx >= poll.songs.length) {
      return jsonRes({ error: 'INVALID_SONG' }, 400);
    }

    const voterHash = hashKey(pollId, voterId);
    const clientIp = getClientIp(req);
    const ipHash = clientIp ? hashKey(`ip:${pollId}`, clientIp) : '';

    poll.voters = poll.voters || {};
    poll.voterIps = poll.voterIps || {};

    if (poll.voters[voterHash] !== undefined || (ipHash && poll.voterIps[ipHash] !== undefined)) {
      const prevIdx = poll.voters[voterHash] ?? poll.voterIps[ipHash];
      return jsonRes({
        alreadyVoted: true,
        votedIdx: prevIdx,
        poll: sanitizePollForPublic(poll)
      });
    }
    const currentTotal = (poll.votes || []).reduce((a, b) => a + (Number(b) || 0), 0);
    if (currentTotal >= MAX_VOTES_PER_POLL) {
      return jsonRes({ error: 'VOTE_LIMIT_REACHED', poll: sanitizePollForPublic(poll) }, 409);
    }

    poll.votes[songIdx] = (Number(poll.votes[songIdx]) || 0) + 1;
    poll.voters[voterHash] = songIdx;
    if (ipHash) poll.voterIps[ipHash] = songIdx;
    await store.setJSON(pollId, poll);
    return jsonRes({
      voted: true,
      votedIdx: songIdx,
      poll: sanitizePollForPublic(poll)
    });
  }

  // POST action=close | reopen | reset: Admin controls
  if (action === 'close' || action === 'reopen' || action === 'reset') {
    const pollId = cleanStr(body.pollId, 20);
    const adminToken = cleanStr(body.adminToken, 64);
    if (!POLL_ID_RE.test(pollId) || !adminToken) {
      return jsonRes({ error: 'INVALID_PARAMS' }, 400);
    }
    const poll = await store.get(pollId, { type: 'json' });
    if (!poll) return jsonRes({ error: 'NOT_FOUND' }, 404);
    if (poll.adminToken !== adminToken) {
      return jsonRes({ error: 'UNAUTHORIZED' }, 403);
    }
    if (action === 'close') poll.closed = true;
    if (action === 'reopen') poll.closed = false;
    if (action === 'reset') {
      poll.votes = poll.songs.map(() => 0);
      poll.voters = {};
      poll.voterIps = {};
      poll.closed = false;
    }
    await store.setJSON(pollId, poll);
    return jsonRes({ poll: sanitizePollForPublic(poll) });
  }

  return jsonRes({ error: 'UNKNOWN_ACTION' }, 400);
};
