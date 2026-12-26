(() => {
  const $ = s => document.querySelector(s);
  const REP_KEY = 'gigtix_repertoire_v1';
  const POLL_META_KEY = 'gigtix_active_poll_v1';
  const THEME_KEY = 'gigtix_rep_theme_v1';
  const VOTER_KEY = 'gigtix_voter_id_v1';
  const LOCAL_POLL_PREFIX = 'gigtix_local_poll_';
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;
  const DATA_IMG_RE = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const THEME_PRESETS = {
    blue:   { name: 'ブルー',   accent: '#2563eb', accent2: '#38cbff', bg: '#eef6ff', text: '#0f172a', bgBlur: 4, cardAlpha: 86 },
    pink:   { name: 'ピンク',   accent: '#e11d74', accent2: '#ff7eb3', bg: '#fff1f5', text: '#3b0a22', bgBlur: 4, cardAlpha: 86 },
    mint:   { name: 'ミント',   accent: '#059669', accent2: '#34f0b8', bg: '#ecfdf5', text: '#064e3b', bgBlur: 4, cardAlpha: 86 },
    orange: { name: 'オレンジ', accent: '#ea580c', accent2: '#ffcc3e', bg: '#fff7ed', text: '#431407', bgBlur: 4, cardAlpha: 86 },
    purple: { name: 'パープル', accent: '#7c3aed', accent2: '#f444ba', bg: '#f5f3ff', text: '#2e1065', bgBlur: 4, cardAlpha: 86 },
    red:    { name: 'レッド',   accent: '#ef4444', accent2: '#ff8a5b', bg: '#181115', text: '#faf5f5', bgBlur: 4, cardAlpha: 82 },
    white:  { name: 'ホワイト', accent: '#18181b', accent2: '#64748b', bg: '#f6f7fb', text: '#09090b', bgBlur: 4, cardAlpha: 88 },
    black:  { name: 'ブラック', accent: '#34daff', accent2: '#8a4bff', bg: '#0f121a', text: '#f8fafc', bgBlur: 4, cardAlpha: 82 }
  };

  function buildOpalGradient(bg, accent, accent2) {
    const [br, bgc, bb] = hexToRgb(bg);
    const [ar, ag, ab] = hexToRgb(accent);
    const [sr, sg, sb] = hexToRgb(accent2 || accent);
    const isLight = (br * 299 + bgc * 587 + bb * 114) / 1000 > 150;
    const a1 = isLight ? 0.22 : 0.26;
    const a2 = isLight ? 0.18 : 0.22;
    return [
      `radial-gradient(ellipse 75% 55% at 15% 10%, rgba(${ar},${ag},${ab},${a1}) 0%, transparent 65%)`,
      `radial-gradient(ellipse 70% 55% at 88% 18%, rgba(${sr},${sg},${sb},${a2}) 0%, transparent 65%)`,
      `radial-gradient(ellipse 80% 60% at 50% 95%, rgba(${ar},${ag},${ab},${(a1 * 0.65).toFixed(2)}) 0%, transparent 70%)`
    ].join(', ');
  }

  function hexToRgb(hex) {
    const h = HEX_RE.test(hex) ? hex.slice(1) : '181818';
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function applyViewerTheme(theme) {
    if (!theme || typeof theme !== 'object') return;
    const accent = HEX_RE.test(theme.accent) ? theme.accent : '#2563eb';
    const accent2 = HEX_RE.test(theme.accent2) ? theme.accent2 : accent;
    const bg = HEX_RE.test(theme.bg) ? theme.bg : '#0f0f0f';
    const text = HEX_RE.test(theme.text) ? theme.text : '#f1f1f1';
    const cardAlpha = Math.max(40, Math.min(98, Number(theme.cardAlpha ?? 84))) / 100;
    const [br, bgc, bb] = hexToRgb(bg);
    const [ar, ag, ab] = hexToRgb(accent);
    const isLight = (br * 299 + bgc * 587 + bb * 114) / 1000 > 150;

    document.body.classList.add('has-custom-theme');
    const r = document.documentElement.style;
    r.setProperty('--v-bg', bg);
    r.setProperty('--v-bg-grad', buildOpalGradient(bg, accent, accent2));
    r.setProperty('--v-text', text);
    r.setProperty('--v-accent', accent);
    r.setProperty('--v-bar-grad', `linear-gradient(90deg, ${accent}, ${accent2})`);
    r.setProperty('--v-accent-soft', `rgba(${ar},${ag},${ab},0.18)`);
    r.setProperty('--v-card-bg', isLight ? `rgba(255,255,255,${cardAlpha})` : `rgba(${Math.min(255, br + 12)},${Math.min(255, bgc + 12)},${Math.min(255, bb + 16)},${cardAlpha})`);
    r.setProperty('--v-border', isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.15)');

    const bgLayer = $('#viewerBgLayer'), dimLayer = $('#viewerBgDim');
    if (theme.bgImage && DATA_IMG_RE.test(theme.bgImage) && bgLayer && dimLayer) {
      const blurPx = Math.max(0, Math.min(24, Number(theme.bgBlur ?? 4)));
      bgLayer.style.backgroundImage = `url("${theme.bgImage}")`;
      bgLayer.classList.remove('hidden');
      dimLayer.style.background = isLight ? 'rgba(255,255,255,0.22)' : 'rgba(15,15,20,0.22)';
      dimLayer.style.backdropFilter = `blur(${blurPx}px)`;
      dimLayer.style.webkitBackdropFilter = `blur(${blurPx}px)`;
      dimLayer.classList.remove('hidden');
    }
  }

  async function compressBgImage(file) {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      let dataUrl = canvas.toDataURL('image/webp', 0.78);
      if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 420000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.75);
      }
      if (dataUrl.length > 460000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.55);
      }
      return dataUrl;
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }
  const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
  const YT_HOSTS = new Set([
    'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
    'youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com'
  ]);

  function extractYtId(input) {
    const s = String(input || '').trim();
    if (YT_ID_RE.test(s)) return s;
    const normalized = /^(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\//i.test(s)
      ? 'https://' + s : s;
    try {
      const u = new URL(normalized);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
      const host = u.hostname.toLowerCase();
      if (!YT_HOSTS.has(host)) return '';
      let candidate = '';
      if (host === 'youtu.be') candidate = u.pathname.slice(1).split('/')[0];
      else if (u.searchParams.get('v')) candidate = u.searchParams.get('v');
      else {
        const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
        if (m) candidate = m[1];
      }
      return YT_ID_RE.test(candidate) ? candidate : '';
    } catch {}
    return '';
  }

  function cleanStr(v, max) {
    return String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
  }

  let toastTimer = 0;
  function showToast(msg, isErr = false) {
    const el = $('#toastBar');
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.toggle('err', !!isErr);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function shakeInput(el) {
    if (!el) return;
    el.classList.remove('input-shake');
    void el.offsetWidth;
    el.classList.add('input-shake');
    el.focus();
    setTimeout(() => el.classList.remove('input-shake'), 420);
  }

  function spawnBurst(x, y, color) {
    const colors = [color || '#3ea6ff', '#ffffff', '#60a5fa', '#f472b6'];
    for (let i = 0; i < 12; i++) {
      const dot = document.createElement('span');
      dot.className = 'burst-dot';
      const angle = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.35;
      const dist = 28 + Math.random() * 34;
      dot.style.left = (x - 3.5) + 'px';
      dot.style.top = (y - 3.5) + 'px';
      dot.style.background = colors[i % colors.length];
      dot.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
      dot.style.setProperty('--dy', Math.round(Math.sin(angle) * dist) + 'px');
      document.body.append(dot);
      setTimeout(() => dot.remove(), 650);
    }
  }

  // Global subtle ripple for buttons & vote cards
  document.addEventListener('pointerdown', e => {
    const target = e.target.closest('.btn, .vote-card');
    if (!target || target.disabled) return;
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const wave = document.createElement('span');
    wave.className = 'ripple-wave';
    wave.style.width = wave.style.height = size + 'px';
    wave.style.left = (e.clientX - rect.left - size / 2) + 'px';
    wave.style.top = (e.clientY - rect.top - size / 2) + 'px';
    target.append(wave);
    setTimeout(() => wave.remove(), 520);
  });

  function renderSkeletons(container) {
    if (!container) return;
    container.innerHTML = '<div class="skeleton-card"></div>';
  }

  function pulseEl(el) {
    if (!el) return;
    el.classList.remove('pulse-confirm');
    void el.offsetWidth;
    el.classList.add('pulse-confirm');
    setTimeout(() => el.classList.remove('pulse-confirm'), 380);
  }

  function fmtKey(k) {
    const n = Number(k || 0);
    return n > 0 ? `+${n}` : String(n);
  }

  function encodeB64Url(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeB64Url(str) {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function getVoterId() {
    let id = '';
    try { id = localStorage.getItem(VOTER_KEY) || ''; } catch {}
    if (!id || id.length < 12) {
      id = 'v_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { localStorage.setItem(VOTER_KEY, id); } catch {}
    }
    return id;
  }

  function buildKeyDeckPlayUrl(song) {
    const qs = new URLSearchParams();
    if (song.ytId) qs.set('play', song.ytId);
    qs.set('key', String(song.key || 0));
    if (song.title) qs.set('title', song.title);
    return `/keydeck/?${qs.toString()}`;
  }

  function createYtThumb(ytId, cls = 'song-thumb', alt = '') {
    const safeId = extractYtId(ytId);
    if (!safeId) return null;
    const img = document.createElement('img');
    img.className = cls;
    img.src = `https://i.ytimg.com/vi/${safeId}/mqdefault.jpg`;
    img.alt = alt;
    img.loading = 'lazy';
    img.onerror = () => img.remove();
    return img;
  }

  // ---- Poll API with automatic local-preview fallback ----
  let isLocalDemoPoll = false;

  async function apiPollRequest(method, query, payload) {
    const url = `/.netlify/functions/poll${query ? '?' + query : ''}`;
    try {
      const res = await fetch(url, {
        method,
        headers: payload ? { 'Content-Type': 'application/json' } : undefined,
        body: payload ? JSON.stringify(payload) : undefined
      });
      if (res.status === 404 || res.status === 501) throw new Error('LOCAL_FALLBACK');
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) throw new Error('LOCAL_FALLBACK');
      const data = await res.json();
      if (!res.ok) return { ok: false, status: res.status, ...data };
      isLocalDemoPoll = false;
      return { ok: true, ...data };
    } catch (e) {
      if (e.message !== 'LOCAL_FALLBACK' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
        return { ok: false, error: 'NETWORK_ERROR' };
      }
      isLocalDemoPoll = true;
      return localPollFallback(method, query, payload);
    }
  }

  function localPollFallback(method, query, payload) {
    const load = id => { try { return JSON.parse(localStorage.getItem(LOCAL_POLL_PREFIX + id) || 'null'); } catch { return null; } };
    const save = (id, p) => { try { localStorage.setItem(LOCAL_POLL_PREFIX + id, JSON.stringify(p)); } catch {} };
    const pub = p => ({
      id: p.id, kind: p.kind || 'poll', title: p.title, hostName: p.hostName, theme: p.theme || null,
      showVoteCount: !!p.showVoteCount, closed: !!p.closed,
      createdAt: p.createdAt,
      totalVotes: (p.votes || []).reduce((a, b) => a + b, 0),
      songs: (p.songs || []).map((s, i) => ({ ...s, votes: (p.votes || [])[i] || 0 }))
    });
    if (method === 'GET') {
      const id = new URLSearchParams(query).get('id') || '';
      const p = load(id);
      return p ? { ok: true, poll: pub(p) } : { ok: false, error: 'NOT_FOUND' };
    }
    const act = payload?.action;
    if (act === 'create') {
      const id = 'demo_' + Math.random().toString(36).slice(2, 8);
      const adminToken = 'local_' + Math.random().toString(36).slice(2, 12);
      const p = {
        id, kind: 'poll', adminToken, title: payload.title || 'リクエスト',
        hostName: payload.hostName || '', theme: payload.theme || null, showVoteCount: !!payload.showVoteCount,
        songs: payload.songs || [],
        votes: (payload.songs || []).map(() => 0), voters: {}, closed: false, createdAt: Date.now()
      };
      save(id, p);
      return { ok: true, pollId: id, adminToken, poll: pub(p) };
    }
    if (act === 'createList') {
      const id = 'list_' + Math.random().toString(36).slice(2, 8);
      const p = {
        id, kind: 'list', title: payload.title || '持ち曲リスト',
        hostName: payload.hostName || '', theme: payload.theme || null, songs: payload.songs || [],
        votes: [], closed: false, createdAt: Date.now()
      };
      save(id, p);
      return { ok: true, listId: id, poll: pub(p) };
    }
    const p = load(payload?.pollId || '');
    if (!p) return { ok: false, error: 'NOT_FOUND' };
    if (act === 'vote') {
      if (p.closed) return { ok: false, error: 'POLL_CLOSED', poll: pub(p) };
      if (p.voters[payload.voterId] !== undefined) {
        return { ok: true, alreadyVoted: true, votedIdx: p.voters[payload.voterId], poll: pub(p) };
      }
      p.votes[payload.songIdx] = (p.votes[payload.songIdx] || 0) + 1;
      p.voters[payload.voterId] = payload.songIdx;
      save(p.id, p);
      return { ok: true, voted: true, votedIdx: payload.songIdx, poll: pub(p) };
    }
    if (act === 'close') p.closed = true;
    if (act === 'reopen') p.closed = false;
    if (act === 'reset') { p.votes = p.songs.map(() => 0); p.voters = {}; p.closed = false; }
    save(p.id, p);
    return { ok: true, poll: pub(p) };
  }

  // ---- Route Detection: Viewer Mode vs Editor Mode ----
  const params = new URLSearchParams(location.search);
  const pollParam = (params.get('poll') || '').trim();
  const listParam = (params.get('list') || '').trim();
  const viewHashMatch = location.hash.match(/view=([A-Za-z0-9_-]+)/);

  if (pollParam) {
    initPollViewer(pollParam);
  } else if (listParam) {
    initStoredListViewer(listParam);
  } else if (viewHashMatch) {
    initListViewer(viewHashMatch[1]);
  } else {
    initEditor();
  }

  // ═══════════════════════════════════════════════
  // 1. EDITOR MODE
  // ═══════════════════════════════════════════════
  function initEditor() {
    $('#editorView').classList.remove('hidden');
    $('#viewerView').classList.add('hidden');

    // Populate key selector (-12..+12)
    const keySel = $('#fKey');
    for (let k = -12; k <= 12; k++) {
      const opt = document.createElement('option');
      opt.value = String(k);
      opt.textContent = k === 0 ? '0（原曲キー）' : fmtKey(k);
      if (k === 0) opt.selected = true;
      keySel.append(opt);
    }

    let songs = [];
    try { songs = JSON.parse(localStorage.getItem(REP_KEY) || '[]'); } catch {}
    if (!Array.isArray(songs)) songs = [];

    let selectedIds = new Set();
    let activeTagFilter = '';
    let editingId = null;
    let activePollMeta = null;
    let catalogItems = [];
    let currentTheme = { preset: 'blue', ...THEME_PRESETS.blue, bgImage: '' };
    try {
      const savedTh = JSON.parse(localStorage.getItem(THEME_KEY) || 'null');
      if (savedTh && typeof savedTh === 'object') currentTheme = { ...currentTheme, ...savedTh };
    } catch {}
    try { activePollMeta = JSON.parse(localStorage.getItem(POLL_META_KEY) || 'null'); } catch {}
    let pollRefreshTimer = 0;

    function saveTheme() {
      try { localStorage.setItem(THEME_KEY, JSON.stringify(currentTheme)); } catch {}
    }

    function renderThemePreview() {
      if ($('#thAccent')) $('#thAccent').value = currentTheme.accent;
      if ($('#thBg')) $('#thBg').value = currentTheme.bg;
      if ($('#thText')) $('#thText').value = currentTheme.text;
      const blurPx = Math.max(0, Math.min(24, Number(currentTheme.bgBlur ?? 4)));
      if ($('#thBgBlur')) $('#thBgBlur').value = String(blurPx);
      if ($('#thBgBlurVal')) $('#thBgBlurVal').textContent = `${blurPx}px`;
      $('#bgControlsRow')?.classList.toggle('hidden', !currentTheme.bgImage);
      if ($('#bgDropTitle')) {
        $('#bgDropTitle').textContent = currentTheme.bgImage
          ? '✓ 背景イラスト設定済み（クリックまたはドロップで変更）'
          : '背景イラストをドラッグ＆ドロップ、またはクリックして選択';
      }
      const presetObj = THEME_PRESETS[currentTheme.preset];
      if ($('#themeSummaryTag')) {
        $('#themeSummaryTag').textContent = `${presetObj ? presetObj.name : 'カスタム'}${currentTheme.bgImage ? ' ＋ イラスト' : ''} ▾`;
      }
      document.querySelectorAll('#themeSwatches button').forEach(b => {
        b.classList.toggle('active', b.dataset.p === currentTheme.preset);
      });

      const box = $('#themePreviewBox'), dim = $('#themePreviewDim'), card = $('#themePreviewCard');
      if (!box || !dim || !card) return;
      const [br, bgc, bb] = hexToRgb(currentTheme.bg);
      const isLight = (br * 299 + bgc * 587 + bb * 114) / 1000 > 150;
      const [ar, ag, ab] = hexToRgb(currentTheme.accent);
      const accentIsLight = (ar * 299 + ag * 587 + ab * 114) / 1000 > 165;
      const safeBgImg = (currentTheme.bgImage && DATA_IMG_RE.test(currentTheme.bgImage)) ? currentTheme.bgImage : '';
      box.style.backgroundColor = currentTheme.bg;
      box.style.backgroundImage = safeBgImg
        ? `url("${safeBgImg}")`
        : buildOpalGradient(currentTheme.bg, currentTheme.accent, currentTheme.accent2 || currentTheme.accent);
      if (safeBgImg) {
        dim.style.background = isLight ? 'rgba(255,255,255,0.22)' : 'rgba(15,15,20,0.22)';
        dim.style.backdropFilter = `blur(${blurPx}px)`;
        dim.style.webkitBackdropFilter = `blur(${blurPx}px)`;
      } else {
        dim.style.background = 'transparent';
        dim.style.backdropFilter = 'none';
        dim.style.webkitBackdropFilter = 'none';
      }
      card.style.background = isLight ? 'rgba(255,255,255,0.88)' : `rgba(${Math.min(255, br + 12)},${Math.min(255, bgc + 12)},${Math.min(255, bb + 16)},0.84)`;
      card.style.color = currentTheme.text;
      if ($('#themePreviewBadge')) $('#themePreviewBadge').style.color = currentTheme.accent;
      if ($('#themePreviewPill')) {
        $('#themePreviewPill').style.background = `linear-gradient(90deg, ${currentTheme.accent}, ${currentTheme.accent2 || currentTheme.accent})`;
        $('#themePreviewPill').style.color = accentIsLight ? '#0f172a' : '#ffffff';
      }
    }

    if ($('#toggleCustomColorBtn')) {
      $('#toggleCustomColorBtn').onclick = () => $('#customColorsWrap')?.classList.toggle('hidden');
    }
    document.querySelectorAll('#themeSwatches button').forEach(btn => {
      btn.onclick = () => {
        const p = THEME_PRESETS[btn.dataset.p];
        if (!p) return;
        currentTheme = { ...currentTheme, ...p, preset: btn.dataset.p };
        saveTheme();
        renderThemePreview();
      };
    });
    ['thAccent', 'thBg', 'thText', 'thBgBlur'].forEach(id => {
      const el = $('#' + id);
      if (!el) return;
      el.addEventListener('input', () => {
        if (id === 'thAccent') { currentTheme.accent = el.value; currentTheme.preset = 'custom'; }
        if (id === 'thBg') { currentTheme.bg = el.value; currentTheme.preset = 'custom'; }
        if (id === 'thText') { currentTheme.text = el.value; currentTheme.preset = 'custom'; }
        if (id === 'thBgBlur') currentTheme.bgBlur = Number(el.value);
        saveTheme();
        renderThemePreview();
      });
    });

    async function handleBgFile(file) {
      if (!file) return;
      try {
        setEditorStatus('背景イラストを最適化中…');
        currentTheme.bgImage = await compressBgImage(file);
        saveTheme();
        renderThemePreview();
        setEditorStatus('背景イラストを設定しました！アンケートまたは閲覧用 URL を発行すると視聴者画面に反映されます。');
      } catch {
        setEditorStatus('画像の読み込みに失敗しました。PNG / JPEG / WebP をお試しください。');
      }
    }
    const bgDz = $('#bgDropzone'), bgFi = $('#bgFileInput');
    if (bgDz && bgFi) {
      bgDz.onclick = () => bgFi.click();
      bgFi.onchange = () => { handleBgFile(bgFi.files?.[0]); bgFi.value = ''; };
      bgDz.ondragover = e => { e.preventDefault(); bgDz.classList.add('drag'); };
      bgDz.ondragleave = () => bgDz.classList.remove('drag');
      bgDz.ondrop = e => { e.preventDefault(); bgDz.classList.remove('drag'); handleBgFile(e.dataTransfer?.files?.[0]); };
    }
    if ($('#clearBgBtn')) {
      $('#clearBgBtn').onclick = () => {
        currentTheme.bgImage = '';
        saveTheme();
        renderThemePreview();
        setEditorStatus('背景イラストを解除しました。');
      };
    }
    renderThemePreview();

    function refreshSuggestLists() {
      const titleList = $('#titleSuggestList');
      const artistList = $('#artistSuggestList');
      if (!titleList || !artistList) return;

      // Merge shared catalog + user's own songs
      const titleMap = new Map();
      const artistSet = new Set();
      catalogItems.forEach(it => {
        if (it.title && !titleMap.has(it.title)) titleMap.set(it.title, it.artist || '');
        if (it.artist) artistSet.add(it.artist);
      });
      songs.forEach(s => {
        if (s.title && !titleMap.has(s.title)) titleMap.set(s.title, s.artist || '');
        if (s.artist) artistSet.add(s.artist);
      });

      titleList.innerHTML = '';
      titleMap.forEach((artist, title) => {
        const opt = document.createElement('option');
        opt.value = title;
        if (artist) opt.label = artist;
        titleList.append(opt);
      });

      artistList.innerHTML = '';
      artistSet.forEach(artist => {
        const opt = document.createElement('option');
        opt.value = artist;
        artistList.append(opt);
      });
    }

    async function loadSharedCatalog() {
      try {
        const res = await fetch('/.netlify/functions/catalog');
        if (!res.ok) return;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return;
        const data = await res.json();
        if (Array.isArray(data.items)) {
          catalogItems = data.items;
          refreshSuggestLists();
        }
      } catch {}
    }

    function submitToCatalog(items) {
      const valid = items.filter(it => it && it.title && !String(it.artist || '').startsWith('サンプル')).map(it => ({
        title: it.title,
        artist: it.artist || ''
      }));
      if (!valid.length) return;
      fetch('/.netlify/functions/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: valid.slice(0, 50) })
      }).catch(() => {});
    }

    // Auto-fill artist when a suggested song title is selected
    $('#fTitle').addEventListener('change', () => {
      if ($('#fArtist').value.trim()) return;
      const t = $('#fTitle').value.trim();
      const hit = catalogItems.find(it => it.title === t && it.artist) || songs.find(s => s.title === t && s.artist);
      if (hit) $('#fArtist').value = hit.artist;
    });

    function saveSongs() {
      try { localStorage.setItem(REP_KEY, JSON.stringify(songs)); } catch {}
    }

    function setEditorStatus(msg, isErr = false) {
      if (msg) showToast(msg, isErr);
    }

    // ---- Collapsible Panels & Menu Dropdown ----
    function togglePanel(panelSel, btnSel, forceOpen) {
      const panel = $(panelSel), btn = $(btnSel);
      if (!panel) return;
      const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : panel.classList.contains('hidden');
      panel.classList.toggle('hidden', !shouldOpen);
      btn?.classList.toggle('open-active', shouldOpen);
    }

    $('#toggleAddBtn').onclick = () => {
      const willOpen = $('#addSongPanel').classList.contains('hidden');
      togglePanel('#addSongPanel', '#toggleAddBtn', willOpen);
      if (willOpen) $('#fTitle').focus();
    };
    $('#closeAddPanelBtn').onclick = () => { resetForm(); togglePanel('#addSongPanel', '#toggleAddBtn', false); };

    $('#togglePollBtn').onclick = () => {
      const willOpen = $('#pollPanel').classList.contains('hidden');
      togglePanel('#pollPanel', '#togglePollBtn', willOpen);
      if (willOpen && activePollMeta?.pollId) refreshAdminPoll(true);
    };
    $('#closePollPanelBtn').onclick = () => togglePanel('#pollPanel', '#togglePollBtn', false);

    const menuDrop = $('#moreMenuDropdown');
    $('#moreMenuBtn').onclick = e => {
      e.stopPropagation();
      menuDrop.classList.toggle('hidden');
    };
    document.addEventListener('click', () => menuDrop?.classList.add('hidden'));
    menuDrop?.addEventListener('click', () => menuDrop.classList.add('hidden'));

    function updateSelectedCount() {
      $('#selectedCount').textContent = String(selectedIds.size);
    }

    function renderTagFilters() {
      const tagMap = new Map();
      songs.forEach(s => (s.tags || []).forEach(t => tagMap.set(t, (tagMap.get(t) || 0) + 1)));
      const box = $('#filterTags');
      if (!box) return;
      box.innerHTML = '';
      if (!tagMap.size) return;
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'tag-chip' + (!activeTagFilter ? ' active' : '');
      allBtn.textContent = `すべて (${songs.length})`;
      allBtn.onclick = () => { activeTagFilter = ''; renderAll(); };
      box.append(allBtn);
      [...tagMap.entries()].sort((a, b) => b[1] - a[1]).forEach(([tag, cnt]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tag-chip' + (activeTagFilter === tag ? ' active' : '');
        b.textContent = `${tag} (${cnt})`;
        b.onclick = () => { activeTagFilter = activeTagFilter === tag ? '' : tag; renderAll(); };
        box.append(b);
      });
    }

    function getFilteredSongs() {
      const q = ($('#repSearch').value || '').trim().toLowerCase();
      return songs.filter(s => {
        if (activeTagFilter && !(s.tags || []).includes(activeTagFilter)) return false;
        if (!q) return true;
        const hay = `${s.title} ${s.artist || ''} ${(s.tags || []).join(' ')} ${s.memo || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    function renderList() {
      const listEl = $('#repList');
      const filtered = getFilteredSongs();
      $('#repCount').textContent = String(songs.length);
      listEl.innerHTML = '';

      if (!songs.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'font-size:13px;color:var(--muted);padding:20px 8px;text-align:center';
        empty.textContent = 'まだ持ち曲がありません。上のフォームから追加するか、「📥 KeyDeckから取り込む」を押してください。';
        listEl.append(empty);
        updateSelectedCount();
        return;
      }
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'font-size:13px;color:var(--muted);padding:16px 8px;text-align:center';
        empty.textContent = '条件に一致する曲がありません。';
        listEl.append(empty);
        return;
      }

      filtered.forEach(song => {
        const row = document.createElement('div');
        row.className = 'song-row' + (selectedIds.has(song.id) ? ' selected' : '');

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = selectedIds.has(song.id);
        chk.onchange = () => {
          if (chk.checked) selectedIds.add(song.id);
          else selectedIds.delete(song.id);
          row.classList.toggle('selected', chk.checked);
          updateSelectedCount();
        };

        const main = document.createElement('div');
        main.className = 'song-main';
        const titleEl = document.createElement('div');
        titleEl.className = 'song-title';
        titleEl.textContent = song.title;

        const metaEl = document.createElement('div');
        metaEl.className = 'song-meta';
        if (song.artist) {
          const ar = document.createElement('span');
          ar.textContent = song.artist;
          metaEl.append(ar);
        }
        (song.tags || []).forEach(t => {
          const sp = document.createElement('span');
          sp.className = 'mini-tag';
          sp.textContent = t;
          metaEl.append(sp);
        });
        if (song.memo) {
          const mm = document.createElement('span');
          mm.textContent = `📝 ${song.memo}`;
          metaEl.append(mm);
        }
        main.append(titleEl, metaEl);

        const keyBadge = document.createElement('div');
        keyBadge.className = 'key-badge' + ((song.key || 0) === 0 ? ' zero' : '');
        keyBadge.textContent = fmtKey(song.key);

        const actions = document.createElement('div');
        actions.className = 'song-actions';

        const kdLink = document.createElement('a');
        kdLink.className = 'btn btn-sm btn-accent';
        kdLink.href = buildKeyDeckPlayUrl(song);
        kdLink.textContent = '歌う';
        kdLink.title = 'KeyDeck でこの曲とキーを開く';
        actions.append(kdLink);

        if (song.ytId) {
          const ytLink = document.createElement('a');
          ytLink.className = 'btn btn-sm';
          ytLink.href = `https://www.youtube.com/watch?v=${song.ytId}`;
          ytLink.target = '_blank';
          ytLink.rel = 'noopener noreferrer';
          ytLink.textContent = 'YT';
          actions.append(ytLink);
        }

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm';
        editBtn.textContent = '編集';
        editBtn.onclick = () => startEditSong(song);
        actions.append(editBtn);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm btn-danger';
        delBtn.textContent = '×';
        delBtn.title = '削除';
        delBtn.onclick = () => {
          row.classList.add('row-collapsing');
          setTimeout(() => {
            songs = songs.filter(s => s.id !== song.id);
            selectedIds.delete(song.id);
            saveSongs();
            renderAll();
          }, 210);
        };
        actions.append(delBtn);

        // Full row clickable to toggle selection (ignoring clicks on buttons/links/checkbox)
        row.onclick = e => {
          if (e.target.closest('button, a, input')) return;
          chk.checked = !chk.checked;
          if (chk.checked) selectedIds.add(song.id);
          else selectedIds.delete(song.id);
          row.classList.toggle('selected', chk.checked);
          updateSelectedCount();
        };

        row.append(chk);
        const thumbEl = createYtThumb(song.origYtId, 'song-thumb', song.title);
        if (thumbEl) row.append(thumbEl);
        row.append(main, keyBadge, actions);
        listEl.append(row);
      });
      updateSelectedCount();
    }

    function renderAll() {
      refreshSuggestLists();
      renderTagFilters();
      renderList();
    }

    function resetForm() {
      editingId = null;
      $('#songForm').reset();
      $('#fKey').value = '0';
      $('#formHeading').textContent = '持ち曲を追加';
      $('#saveSongBtn').textContent = '＋ 持ち曲に追加';
      $('#cancelEditBtn').classList.add('hidden');
    }

    function startEditSong(song) {
      editingId = song.id;
      $('#fTitle').value = song.title || '';
      $('#fArtist').value = song.artist || '';
      $('#fKey').value = String(song.key || 0);
      $('#fOrigUrl').value = song.origYtId ? `https://www.youtube.com/watch?v=${song.origYtId}` : '';
      $('#fUrl').value = song.ytId ? `https://www.youtube.com/watch?v=${song.ytId}` : '';
      $('#fTags').value = (song.tags || []).join(', ');
      $('#fMemo').value = song.memo || '';
      $('#formHeading').textContent = '持ち曲を編集';
      $('#saveSongBtn').textContent = '✓ 変更を保存';
      $('#cancelEditBtn').classList.remove('hidden');
      togglePanel('#addSongPanel', '#toggleAddBtn', true);
      $('#fTitle').focus();
    }

    $('#cancelEditBtn').onclick = resetForm;

    document.querySelectorAll('#tagPresets button').forEach(btn => {
      btn.onclick = () => {
        const tag = btn.dataset.tag;
        const cur = ($('#fTags').value || '').split(/[,、\s]+/).map(s => s.trim()).filter(Boolean);
        if (!cur.includes(tag)) cur.push(tag);
        $('#fTags').value = cur.join(', ');
      };
    });

    $('#songForm').onsubmit = e => {
      e.preventDefault();
      const title = cleanStr($('#fTitle').value, 100);
      if (!title) { shakeInput($('#fTitle')); setEditorStatus('曲名を入力してください。', true); return; }
      const artist = cleanStr($('#fArtist').value, 80);
      const key = Math.max(-12, Math.min(12, parseInt($('#fKey').value, 10) || 0));
      const rawOrigUrl = ($('#fOrigUrl').value || '').trim();
      const origYtId = extractYtId(rawOrigUrl);
      if (rawOrigUrl && !origYtId) {
        shakeInput($('#fOrigUrl'));
        setEditorStatus('原曲（サムネ用）には YouTube の URL のみ登録できます。', true);
        return;
      }
      const rawUrl = ($('#fUrl').value || '').trim();
      const ytId = extractYtId(rawUrl);
      if (rawUrl && !ytId) {
        shakeInput($('#fUrl'));
        setEditorStatus('オケ URL には YouTube の URL のみ登録できます。', true);
        return;
      }
      const tags = ($('#fTags').value || '').split(/[,、]+/).map(s => cleanStr(s, 20)).filter(Boolean).slice(0, 5);
      const memo = cleanStr($('#fMemo').value, 120);

      if (editingId) {
        const target = songs.find(s => s.id === editingId);
        if (target) Object.assign(target, { title, artist, key, ytId, origYtId, tags, memo });
        setEditorStatus(`「${title}」を更新しました。`);
      } else {
        const id = 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        songs.unshift({ id, title, artist, key, ytId, origYtId, tags, memo });
        submitToCatalog([{ title, artist }]);
        setEditorStatus(`「${title}」（キー ${fmtKey(key)}）を持ち曲に追加しました。`);
      }
      saveSongs();
      resetForm();
      renderAll();
      pulseEl($('#repCount'));
    };

    $('#repSearch').addEventListener('input', renderList);

    // Selection helpers
    $('#selectAllBtn').onclick = () => {
      getFilteredSongs().forEach(s => selectedIds.add(s.id));
      renderList();
    };
    $('#clearSelBtn').onclick = () => {
      selectedIds.clear();
      renderList();
    };
    $('#pick4PollBtn').onclick = () => {
      const pool = getFilteredSongs();
      if (!pool.length) return;
      selectedIds.clear();
      const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(4, pool.length));
      shuffled.forEach(s => selectedIds.add(s.id));
      renderList();
      setEditorStatus(`ランダムに ${shuffled.length} 曲を選択しました。そのままアンケートを発行できます！`);
    };

    // Random 1-song picker
    function pickRandomSong() {
      const pool = getFilteredSongs();
      if (!pool.length) { setEditorStatus('持ち曲が登録されていません。'); return; }
      const pick = pool[Math.floor(Math.random() * pool.length)];
      const banner = $('#randomBanner');
      const oldThumb = banner.querySelector('.random-thumb');
      if (oldThumb) oldThumb.remove();
      const thumbEl = createYtThumb(pick.origYtId, 'random-thumb', pick.title);
      if (thumbEl) banner.prepend(thumbEl);
      $('#randomTitle').textContent = `${pick.title}${pick.artist ? ' / ' + pick.artist : ''}`;
      $('#randomMeta').textContent = `キー: ${fmtKey(pick.key)}${pick.tags?.length ? ' • ' + pick.tags.join(' / ') : ''}${pick.memo ? ' • ' + pick.memo : ''}`;
      $('#randomPlayLink').href = buildKeyDeckPlayUrl(pick);
      banner.classList.remove('hidden');
    }
    $('#randomPickBtn').onclick = pickRandomSong;
    $('#randomAgainBtn').onclick = pickRandomSong;

    // KeyDeck & Lyrics-to-Slides Sync
    $('#importKdBtn').onclick = () => {
      let kd = [];
      try { kd = JSON.parse(localStorage.getItem('kd_setlist') || '[]'); } catch {}
      if (!Array.isArray(kd) || !kd.length) {
        setEditorStatus('KeyDeck のセットリストが空です。KeyDeck 側で曲を「＋ 保存」してからお試しください。');
        return;
      }
      let added = 0;
      kd.forEach(item => {
        const title = cleanStr(item.title, 100);
        if (!title) return;
        const ytId = extractYtId(item.id || item.url || '');
        if (songs.some(s => (ytId && s.ytId === ytId) || s.title === title)) return;
        const key = Math.max(-12, Math.min(12, Math.round(Number(item.key || 0))));
        songs.push({
          id: 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
          title, artist: '', key, ytId, tags: ['KeyDeck'], memo: ''
        });
        added++;
      });
      saveSongs();
      renderAll();
      setEditorStatus(added > 0 ? `KeyDeck から ${added} 曲を持ち曲に取り込みました！` : 'KeyDeck の曲はすべて取り込み済みです。');
    };

    $('#sendSelectedKdBtn').onclick = () => {
      const chosen = songs.filter(s => selectedIds.has(s.id));
      const targets = chosen.length ? chosen : songs;
      if (!targets.length) { setEditorStatus('送る持ち曲がありません。'); return; }
      let kd = [];
      try { kd = JSON.parse(localStorage.getItem('kd_setlist') || '[]'); } catch {}
      if (!Array.isArray(kd)) kd = [];
      let added = 0;
      targets.forEach(s => {
        if (!kd.some(x => (s.ytId && x.id === s.ytId) || x.title === s.title)) {
          kd.push({
            title: s.title,
            url: s.ytId ? `https://www.youtube.com/watch?v=${s.ytId}` : '',
            id: s.ytId || '',
            key: s.key || 0
          });
          added++;
        }
      });
      try { localStorage.setItem('kd_setlist', JSON.stringify(kd)); } catch {}
      setEditorStatus(added > 0 ? `KeyDeck のセットリストへ ${added} 曲を送りました！` : '選択した曲はすでに KeyDeck に登録済みです。');
    };

    $('#sendSelectedSlidesBtn').onclick = () => {
      const chosen = songs.filter(s => selectedIds.has(s.id));
      const targets = chosen.length ? chosen : songs;
      if (!targets.length) { setEditorStatus('送る持ち曲がありません。'); return; }
      // Push to kd_setlist and open lyrics-to-slides?from=keydeck
      let kd = [];
      try { kd = JSON.parse(localStorage.getItem('kd_setlist') || '[]'); } catch {}
      if (!Array.isArray(kd)) kd = [];
      targets.forEach(s => {
        if (!kd.some(x => x.title === s.title)) {
          kd.push({ title: s.title, url: s.ytId ? `https://www.youtube.com/watch?v=${s.ytId}` : '', id: s.ytId || '', key: s.key || 0 });
        }
      });
      try { localStorage.setItem('kd_setlist', JSON.stringify(kd)); } catch {}
      location.href = '/lyrics-to-slides?from=keydeck';
    };

    // Export / Import (JSON, CSV, TSV, TXT with Shift-JIS auto-fallback)
    function parseDelimitedRows(text, delim) {
      const rows = [];
      let row = [], cell = '', inQuotes = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
          if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
          else if (ch === '"') inQuotes = false;
          else cell += ch;
        } else {
          if (ch === '"') inQuotes = true;
          else if (ch === delim) { row.push(cell.trim()); cell = ''; }
          else if (ch === '\r') { /* skip */ }
          else if (ch === '\n') { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; }
          else cell += ch;
        }
      }
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      return rows;
    }

    function parseSpreadsheetOrText(text, ext) {
      const cleaned = text.replace(/^\uFEFF/, '').trim();
      if (!cleaned) return [];
      const isTsv = ext === 'tsv' || (ext !== 'csv' && cleaned.split('\n')[0].includes('\t'));
      const isCsv = ext === 'csv' || isTsv || (ext !== 'txt' && cleaned.split('\n')[0].includes(','));

      if (isCsv) {
        const rows = parseDelimitedRows(cleaned, isTsv ? '\t' : ',');
        if (!rows.length) return [];
        const first = rows[0].map(c => c.toLowerCase());
        const findCol = re => first.findIndex(h => re.test(h));
        let idxTitle = findCol(/^(曲名|タイトル|楽曲|song|title|name|track)$|曲名|タイトル/);
        let idxArtist = findCol(/^(アーティスト|アーティスト名|歌手|歌手名|ボーカル|artist|singer)$|アーティスト|歌手/);
        const idxKey = findCol(/^(キー|key|移調)$|キー/);
        const idxTag = findCol(/^(タグ|ジャンル|カテゴリ|雰囲気|tag|tags|genre)$/);
        const idxOrig = findCol(/原曲|サムネ|mv|original/);
        const idxOke = findCol(/オケ|カラオケ|inst|伴奏|url|youtube|動画/);
        const idxMemo = findCol(/メモ|備考|note|memo/);
        const hasHeader = idxTitle >= 0 || idxArtist >= 0 || idxKey >= 0 || idxOke >= 0;
        if (!hasHeader) { idxTitle = 0; idxArtist = rows[0].length > 1 ? 1 : -1; }
        else if (idxTitle < 0) idxTitle = 0;

        const dataRows = hasHeader ? rows.slice(1) : rows;
        return dataRows.slice(0, 500).map(r => {
          const title = cleanStr(r[idxTitle], 100);
          if (!title) return null;
          const artist = idxArtist >= 0 ? cleanStr(r[idxArtist], 80) : '';
          let keyVal = 0;
          if (idxKey >= 0 && r[idxKey]) {
            const m = String(r[idxKey]).match(/[+-]?\d+/);
            if (m) keyVal = Math.max(-12, Math.min(12, parseInt(m[0], 10) || 0));
          }
          const origYtId = idxOrig >= 0 ? extractYtId(r[idxOrig] || '') : '';
          let ytId = idxOke >= 0 ? extractYtId(r[idxOke] || '') : '';
          if (idxOke === idxOrig) ytId = '';
          const tags = idxTag >= 0 && r[idxTag]
            ? String(r[idxTag]).split(/[,、/\s]+/).map(s => cleanStr(s, 20)).filter(Boolean).slice(0, 5)
            : [];
          const memo = idxMemo >= 0 ? cleanStr(r[idxMemo], 120) : '';
          return { title, artist, key: keyVal, ytId, origYtId, tags, memo };
        }).filter(Boolean);
      }

      // Plain text (1 line per song: "曲名 / アーティスト" or "曲名 - アーティスト" or "曲名（アーティスト）")
      return cleaned.split(/\r?\n/).slice(0, 500).map(rawLine => {
        const line = rawLine.replace(/^[\d０-９]+[.)．、\s]+/, '').replace(/^[・•\-*]\s+/, '').trim();
        if (!line) return null;
        let title = line, artist = '';
        const sep = line.match(/^(.+?)\s*(?:\/|／|\s-\s|\s—\s|\s\|\s|\t)\s*(.+)$/);
        const paren = !sep && line.match(/^(.+?)\s*[（(]([^()（）]+)[)）]\s*$/);
        if (sep) { title = sep[1]; artist = sep[2]; }
        else if (paren) { title = paren[1]; artist = paren[2]; }
        title = cleanStr(title, 100);
        artist = cleanStr(artist, 80);
        return title ? { title, artist, key: 0, ytId: '', origYtId: '', tags: [], memo: '' } : null;
      }).filter(Boolean);
    }

    async function readTextSmart(file) {
      const buf = await file.arrayBuffer();
      const utf8 = new TextDecoder('utf-8').decode(buf);
      if (utf8.includes('\uFFFD')) {
        try { return new TextDecoder('shift-jis').decode(buf); } catch {}
      }
      return utf8;
    }

    $('#exportRepBtn').onclick = () => {
      if (!songs.length) { setEditorStatus('書き出す持ち曲がありません。'); return; }
      const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), songs }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `gigtix-repertoire-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#importRepBtn').onclick = () => $('#importRepFile').click();
    $('#importRepFile').onchange = async e => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        const text = await readTextSmart(f);
        let parsed = [];
        if (ext === 'json' || text.trim().startsWith('{') || text.trim().startsWith('[')) {
          const data = JSON.parse(text);
          const arr = Array.isArray(data) ? data : (data.songs || []);
          parsed = arr.slice(0, 500).map(r => {
            const title = cleanStr(r.title, 100);
            if (!title) return null;
            return {
              title,
              artist: cleanStr(r.artist, 80),
              key: Math.max(-12, Math.min(12, Math.round(Number(r.key || 0)))),
              ytId: extractYtId(r.ytId || r.url || ''),
              origYtId: extractYtId(r.origYtId || r.origUrl || ''),
              tags: Array.isArray(r.tags) ? r.tags.slice(0, 5).map(t => cleanStr(t, 20)).filter(Boolean) : [],
              memo: cleanStr(r.memo, 120)
            };
          }).filter(Boolean);
        } else {
          parsed = parseSpreadsheetOrText(text, ext);
        }
        let added = 0;
        parsed.forEach((item, idx) => {
          if (songs.some(s => s.title === item.title && (s.artist || '') === (item.artist || ''))) return;
          songs.push({
            id: 's_' + Date.now().toString(36) + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
            ...item
          });
          added++;
        });
        saveSongs();
        renderAll();
        if (added > 0) submitToCatalog(parsed);
        setEditorStatus(added > 0
          ? `ファイルから ${added} 曲（曲名・アーティスト名等）を持ち曲に追加しました！`
          : '新しく追加できる曲が見つかりませんでした（すでに登録済みの曲はスキップされます）。');
      } catch {
        setEditorStatus('ファイルの読み込みに失敗しました（CSV / TSV / TXT / JSON に対応しています）。');
      }
      e.target.value = '';
    };

    // Viewer Read-Only List URL (supports custom theme & background image via Blobs)
    $('#copyViewUrlBtn').onclick = async () => {
      if (!songs.length) { setEditorStatus('公開する持ち曲がまだありません。'); return; }
      $('#copyViewUrlBtn').disabled = true;
      setEditorStatus('カスタムデザイン付きの閲覧用 URL を発行中…');
      const res = await apiPollRequest('POST', '', {
        action: 'createList',
        hostName: '',
        title: '持ち曲リスト',
        theme: currentTheme,
        songs: songs.slice(0, 200).map(s => ({ title: s.title, artist: s.artist || '', origYtId: s.origYtId || '' }))
      });
      $('#copyViewUrlBtn').disabled = false;
      let url = '';
      if (res.ok && res.listId) {
        url = `${location.origin}${location.pathname}?list=${encodeURIComponent(res.listId)}`;
      } else {
        const compact = {
          h: '',
          th: { accent: currentTheme.accent, bg: currentTheme.bg, text: currentTheme.text, bgBlur: currentTheme.bgBlur ?? 4 },
          s: songs.slice(0, 120).map(s => ({ t: s.title, a: s.artist || '', y: s.origYtId || '' }))
        };
        url = `${location.origin}${location.pathname}#view=${encodeB64Url(compact)}`;
      }
      if ($('#listUrlBox') && $('#listUrlInput')) {
        $('#listUrlBox').classList.remove('hidden');
        $('#listUrlInput').value = url;
        if ($('#openListPreviewBtn')) $('#openListPreviewBtn').href = url;
      }
      try {
        await navigator.clipboard.writeText(url);
        setEditorStatus('持ち曲一覧の視聴者閲覧用 URL を発行し、コピーしました！');
      } catch {
        setEditorStatus('持ち曲一覧の視聴者閲覧用 URL を発行しました！');
      }
    };
    if ($('#copyListUrlBtn')) {
      $('#copyListUrlBtn').onclick = async () => {
        try {
          await navigator.clipboard.writeText($('#listUrlInput').value);
          setEditorStatus('閲覧用 URL をコピーしました！');
        } catch {}
      };
    }

    // ---- Live Poll Creation & Admin Dashboard ----
    let lastAdminPollSig = '';
    function renderAdminPoll(poll, force = false) {
      if (!poll || !activePollMeta) return;
      const sig = JSON.stringify({ c: poll.closed, t: poll.totalVotes, v: poll.songs.map(s => s.votes) });
      if (!force && sig === lastAdminPollSig) return;
      lastAdminPollSig = sig;
      $('#activePollBox').classList.remove('hidden');
      const pollUrl = `${location.origin}${location.pathname}?poll=${encodeURIComponent(poll.id)}`;
      $('#pollUrlInput').value = pollUrl;
      $('#openPollPreviewBtn').href = pollUrl;
      $('#pollTotalBadge').textContent = `${poll.totalVotes} 票${poll.closed ? '（締切済）' : '（受付中）'}`;
      $('#toggleClosePollBtn').textContent = poll.closed ? '受付を再開' : '締切にする';

      const resBox = $('#adminPollResults');
      resBox.innerHTML = '';
      const sorted = poll.songs.map((s, idx) => ({ ...s, idx })).sort((a, b) => b.votes - a.votes);
      sorted.forEach((s, rank) => {
        const pct = poll.totalVotes > 0 ? Math.round((s.votes / poll.totalVotes) * 100) : 0;
        const item = document.createElement('div');
        item.className = 'poll-bar-item' + (rank === 0 && s.votes > 0 ? ' rank1' : '');

        const top = document.createElement('div');
        top.className = 'poll-bar-top';
        const left = document.createElement('span');
        left.textContent = `${rank + 1}位  ${s.title} (${fmtKey(s.key)})`;
        const right = document.createElement('span');
        right.style.whiteSpace = 'nowrap';
        right.textContent = `${s.votes}票 (${pct}%)`;
        top.append(left, right);

        const track = document.createElement('div');
        track.className = 'poll-bar-track';
        const fill = document.createElement('div');
        fill.className = 'poll-bar-fill';
        fill.style.width = pct + '%';
        track.append(fill);

        const foot = document.createElement('div');
        foot.style.cssText = 'margin-top:6px;display:flex;justify-content:flex-end';
        const playBtn = document.createElement('a');
        playBtn.className = 'btn btn-sm btn-accent';
        playBtn.href = buildKeyDeckPlayUrl(s);
        playBtn.textContent = '🎹 KeyDeckで歌う';
        foot.append(playBtn);

        item.append(top, track, foot);
        resBox.append(item);
      });
    }

    async function refreshAdminPoll(force = false) {
      if (!activePollMeta?.pollId) return;
      if (!force && (document.hidden || $('#pollPanel')?.classList.contains('hidden') || activePollMeta.closed)) return;
      const res = await apiPollRequest('GET', `id=${encodeURIComponent(activePollMeta.pollId)}`);
      if (res.ok && res.poll) {
        activePollMeta.closed = res.poll.closed;
        renderAdminPoll(res.poll, force);
      }
    }

    $('#createPollBtn').onclick = async () => {
      const chosen = songs.filter(s => selectedIds.has(s.id));
      if (chosen.length < 2) {
        setEditorStatus('アンケートを作るには、左のリストから 2 曲以上にチェックを入れてください。');
        return;
      }
      if (chosen.length > 30) {
        setEditorStatus('アンケート候補は最大 30 曲まで選択できます。');
        return;
      }
      $('#createPollBtn').disabled = true;
      setEditorStatus('アンケート URL を発行しています…');
      const res = await apiPollRequest('POST', '', {
        action: 'create',
        title: cleanStr($('#pollTitle').value, 80) || 'リクエスト',
        hostName: '',
        theme: currentTheme,
        showVoteCount: !!$('#pollShowVoteCount')?.checked,
        songs: chosen.map(s => ({ title: s.title, artist: s.artist, key: s.key, ytId: s.ytId, origYtId: s.origYtId || '', tags: s.tags }))
      });
      $('#createPollBtn').disabled = false;
      if (!res.ok) {
        setEditorStatus('アンケートの発行に失敗しました。少し時間をおいてお試しください。');
        return;
      }
      activePollMeta = { pollId: res.pollId, adminToken: res.adminToken, closed: false };
      try { localStorage.setItem(POLL_META_KEY, JSON.stringify(activePollMeta)); } catch {}
      renderAdminPoll(res.poll);
      const pollUrl = `${location.origin}${location.pathname}?poll=${encodeURIComponent(res.pollId)}`;
      try { await navigator.clipboard.writeText(pollUrl); } catch {}
      setEditorStatus(isLocalDemoPoll
        ? 'アンケート URL を発行しました！（※ローカルプレビューのため端末内デモ集計中。本番 Netlify では視聴者間でリアルタイム集計されます）'
        : 'アンケート URL を発行し、クリップボードにコピーしました！配信チャットや概要欄に貼ってください。');
      clearInterval(pollRefreshTimer);
      pollRefreshTimer = setInterval(refreshAdminPoll, 5000);
    };

    $('#copyPollUrlBtn').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('#pollUrlInput').value);
        setEditorStatus('アンケート URL をコピーしました！');
      } catch {}
    };
    $('#refreshPollBtn').onclick = () => refreshAdminPoll(true);
    $('#toggleClosePollBtn').onclick = async () => {
      if (!activePollMeta) return;
      const act = activePollMeta.closed ? 'reopen' : 'close';
      const res = await apiPollRequest('POST', '', { action: act, pollId: activePollMeta.pollId, adminToken: activePollMeta.adminToken });
      if (res.ok && res.poll) {
        activePollMeta.closed = res.poll.closed;
        renderAdminPoll(res.poll, true);
      }
    };
    $('#resetPollBtn').onclick = async () => {
      if (!activePollMeta || !confirm('現在の票数をすべて 0 にリセットしますか？')) return;
      const res = await apiPollRequest('POST', '', { action: 'reset', pollId: activePollMeta.pollId, adminToken: activePollMeta.adminToken });
      if (res.ok && res.poll) {
        activePollMeta.closed = false;
        renderAdminPoll(res.poll, true);
      }
    };
    if ($('#dismissPollBtn')) {
      $('#dismissPollBtn').onclick = () => {
        activePollMeta = null;
        lastAdminPollSig = '';
        clearInterval(pollRefreshTimer);
        try { localStorage.removeItem(POLL_META_KEY); } catch {}
        $('#activePollBox')?.classList.add('hidden');
        setEditorStatus('発行中アンケートの表示を片付けました。');
      };
    }

    renderAll();
    loadSharedCatalog();
    if (activePollMeta?.pollId) {
      refreshAdminPoll(true);
      pollRefreshTimer = setInterval(() => refreshAdminPoll(false), 5000);
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && activePollMeta?.pollId && !$('#pollPanel')?.classList.contains('hidden')) {
        refreshAdminPoll(false);
      }
    });

    // ---- Interactive Spotlight Tour ----
    const REP_TOUR_KEY = 'gigtix_rep_onboarded_v1';
    const TOUR_STEPS = [
      {
        sel: '#toggleAddBtn',
        title: 'ここから持ち曲を登録',
        body: '押すと入力フォームが開きます。曲名・キー・原曲（サムネ用）URL・オケ URL を登録でき、使い終わったらしまえます。'
      },
      {
        sel: '#togglePollBtn',
        title: '視聴者アンケート＆公開 URL',
        body: 'リストで曲にチェックを入れてここから視聴者投票 URL や閲覧用 URL を発行できます。集計結果もここに表示されます。'
      },
      {
        sel: '#randomPickBtn',
        title: '迷ったらランダム選曲',
        body: '「次なに歌おう？」と迷ったときに 1 クリックで抽選。そのまま KeyDeck で歌えます。'
      },
      {
        sel: '#moreMenuBtn',
        title: 'KeyDeck 連携・CSV 読込はメニューへ',
        body: 'KeyDeck との双方向連携、歌詞スライドへの送信、スプレッドシート（CSV）からの一括読み込みやバックアップ書き出しはここにまとめています。'
      }
    ];
    let tourIdx = -1;

    function positionTour() {
      if (tourIdx < 0 || tourIdx >= TOUR_STEPS.length) return;
      const target = document.querySelector(TOUR_STEPS[tourIdx].sel);
      const hl = $('#tourHighlight'), pop = $('#tourPopover');
      if (!target || !hl || !pop) return;
      const r = target.getBoundingClientRect();
      const pad = 6;
      hl.style.top = Math.max(4, r.top - pad) + 'px';
      hl.style.left = Math.max(4, r.left - pad) + 'px';
      hl.style.width = (r.width + pad * 2) + 'px';
      hl.style.height = (r.height + pad * 2) + 'px';
      const popW = Math.min(340, window.innerWidth - 24);
      const popH = pop.offsetHeight || 160;
      let top = r.bottom + 14;
      if (top + popH > window.innerHeight - 12) top = Math.max(12, r.top - popH - 14);
      const left = Math.max(12, Math.min(window.innerWidth - popW - 12, r.left + r.width / 2 - popW / 2));
      pop.style.top = top + 'px';
      pop.style.left = left + 'px';
    }

    function showTour(idx) {
      if (idx < 0 || idx >= TOUR_STEPS.length) { endTour(); return; }
      tourIdx = idx;
      const step = TOUR_STEPS[idx];
      const target = document.querySelector(step.sel);
      if (!target) { endTour(); return; }
      $('#tourBackdrop').classList.remove('hidden');
      $('#tourHighlight').classList.remove('hidden');
      $('#tourPopover').classList.remove('hidden');
      $('#tourStepTag').textContent = `STEP ${idx + 1} / ${TOUR_STEPS.length}`;
      $('#tourTitle').textContent = step.title;
      $('#tourBody').textContent = step.body;
      $('#tourPrevBtn').classList.toggle('hidden', idx === 0);
      $('#tourNextBtn').textContent = idx === TOUR_STEPS.length - 1 ? 'はじめる ✓' : '次へ →';
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(positionTour, 50);
      setTimeout(positionTour, 260);
    }

    function endTour() {
      tourIdx = -1;
      $('#tourBackdrop')?.classList.add('hidden');
      $('#tourHighlight')?.classList.add('hidden');
      $('#tourPopover')?.classList.add('hidden');
      try { localStorage.setItem(REP_TOUR_KEY, '1'); } catch {}
    }

    if ($('#openRepTourBtn')) $('#openRepTourBtn').onclick = () => showTour(0);
    if ($('#tourSkipBtn')) $('#tourSkipBtn').onclick = endTour;
    if ($('#tourBackdrop')) $('#tourBackdrop').onclick = endTour;
    if ($('#tourPrevBtn')) $('#tourPrevBtn').onclick = () => showTour(tourIdx - 1);
    if ($('#tourNextBtn')) $('#tourNextBtn').onclick = () => showTour(tourIdx + 1);
    window.addEventListener('resize', () => { if (tourIdx >= 0) positionTour(); });
    window.addEventListener('scroll', () => { if (tourIdx >= 0) positionTour(); }, { passive: true });
    window.addEventListener('keydown', e => { if (tourIdx >= 0 && e.key === 'Escape') endTour(); });

    let tourDone = false;
    try { tourDone = !!localStorage.getItem(REP_TOUR_KEY); } catch {}
    if (!tourDone) setTimeout(() => showTour(0), 300);
  }

  // ═══════════════════════════════════════════════
  // 2. VIEWER POLL MODE (?poll=<id>)
  // ═══════════════════════════════════════════════
  function initPollViewer(pollId) {
    $('#editorView').classList.add('hidden');
    $('#viewerView').classList.remove('hidden');

    const voterId = getVoterId();
    const votedStoreKey = 'gigtix_voted_' + pollId;
    let votedIdx = null;
    try {
      const v = localStorage.getItem(votedStoreKey);
      if (v !== null) votedIdx = Number(v);
    } catch {}

    let lastViewerSig = '';
    let viewerPollClosed = false;
    let viewerTimer = 0;

    function renderPoll(poll, force = false) {
      viewerPollClosed = !!poll.closed;
      if (poll.theme) applyViewerTheme(poll.theme);
      const showBars = votedIdx !== null || poll.closed;
      const sig = JSON.stringify({ b: showBars, v: votedIdx, c: poll.closed, t: poll.totalVotes, s: poll.songs.map(x => x.votes) });
      if (!force && sig === lastViewerSig) return;
      lastViewerSig = sig;
      const showCount = !!poll.showVoteCount;
      $('#viewerBadge').textContent = poll.closed ? '受付終了（結果発表）' : (votedIdx !== null ? 'リアルタイム集計中' : 'リクエスト受付中');
      $('#viewerBadge').classList.toggle('closed', !!poll.closed);
      $('#viewerTitle').textContent = poll.title || 'リクエスト';
      if (showBars) {
        $('#viewerSub').textContent = showCount
          ? `総投票数：${poll.totalVotes} 票 • リアルタイム自動更新中`
          : (poll.closed ? '最終結果（得票率ランキング）' : '投票ありがとうございます！リアルタイムで順位が更新されます');
      } else {
        $('#viewerSub').textContent = '聴きたい曲を 1 つタップして投票してください';
      }

      const listEl = $('#viewerSongList');
      listEl.innerHTML = '';

      // When showing results (after voting or closed), rank by percentage descending
      const ordered = poll.songs.map((s, idx) => ({ ...s, origIdx: idx }));
      if (showBars) ordered.sort((a, b) => (b.votes - a.votes) || (a.origIdx - b.origIdx));

      ordered.forEach((s, rank) => {
        const pct = poll.totalVotes > 0 ? Math.round((s.votes / poll.totalVotes) * 100) : 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vote-card' + (votedIdx === s.origIdx ? ' voted' : '');
        btn.disabled = showBars;

        const top = document.createElement('div');
        top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px';
        const leftWrap = document.createElement('div');
        leftWrap.style.cssText = 'display:flex;align-items:center;gap:10px;min-width:0;flex:1';

        if (showBars) {
          const rankBadge = document.createElement('span');
          rankBadge.style.cssText = 'font-family:Consolas,monospace;font-weight:900;font-size:14px;min-width:28px;text-align:center;color:var(--v-accent,var(--accent));flex-shrink:0';
          rankBadge.textContent = `${rank + 1}位`;
          leftWrap.append(rankBadge);
        }

        const thumbEl = createYtThumb(s.origYtId, 'song-thumb', s.title);
        if (thumbEl) leftWrap.append(thumbEl);
        const left = document.createElement('div');
        left.style.minWidth = '0';
        const tEl = document.createElement('div');
        tEl.style.cssText = 'font-size:15px;font-weight:700';
        tEl.textContent = s.title;
        left.append(tEl);
        if (s.artist) {
          const aEl = document.createElement('div');
          aEl.style.cssText = 'font-size:12px;opacity:.75';
          aEl.textContent = s.artist;
          left.append(aEl);
        }
        leftWrap.append(left);
        const right = document.createElement('div');
        right.style.cssText = 'font-size:14px;font-weight:800;color:var(--v-accent,var(--accent));white-space:nowrap;font-family:Consolas,monospace';
        if (showBars) {
          right.textContent = showCount ? `${pct}% (${s.votes}票)` : `${pct}%`;
        } else {
          right.textContent = '投票';
        }
        top.append(leftWrap, right);
        btn.append(top);

        if (showBars) {
          const track = document.createElement('div');
          track.className = 'poll-bar-track';
          const fill = document.createElement('div');
          fill.className = 'poll-bar-fill';
          fill.style.width = pct + '%';
          track.append(fill);
          btn.append(track);
        } else {
          btn.onclick = ev => {
            const rect = btn.getBoundingClientRect();
            const bx = ev.clientX || (rect.left + rect.width - 40);
            const by = ev.clientY || (rect.top + rect.height / 2);
            castVote(s.origIdx, bx, by);
          };
        }
        listEl.append(btn);
      });
    }

    async function castVote(songIdx, bx, by) {
      $('#viewerStatus').textContent = '投票を送信中…';
      const res = await apiPollRequest('POST', '', { action: 'vote', pollId, songIdx, voterId });
      if (!res.ok) {
        const msg = res.error === 'POLL_CLOSED' ? 'このアンケートは締め切られました。' : '投票に失敗しました。';
        $('#viewerStatus').textContent = msg;
        showToast(msg, true);
        if (res.poll) renderPoll(res.poll, true);
        return;
      }
      votedIdx = res.votedIdx ?? songIdx;
      try { localStorage.setItem(votedStoreKey, String(votedIdx)); } catch {}
      if (!res.alreadyVoted) {
        const accent = getComputedStyle(document.documentElement).getPropertyValue('--v-accent').trim() || '#3ea6ff';
        spawnBurst(bx, by, accent);
      }
      renderPoll(res.poll, true);
      startViewerRealtime();
      const msg = res.alreadyVoted ? 'すでに投票済みです。リアルタイム結果を表示しています。' : '✓ 投票ありがとう！リアルタイム結果を表示中です';
      $('#viewerStatus').textContent = msg;
      showToast(msg);
    }

    async function loadPoll(force = false) {
      if (!force && (document.hidden || viewerPollClosed)) return;
      const res = await apiPollRequest('GET', `id=${encodeURIComponent(pollId)}`);
      if (!res.ok || !res.poll) {
        $('#viewerTitle').textContent = 'アンケートが見つかりませんでした';
        $('#viewerSub').textContent = 'URL が間違っているか、期限切れの可能性があります。';
        clearInterval(viewerTimer);
        return;
      }
      renderPoll(res.poll, force);
      if (res.poll.closed) clearInterval(viewerTimer);
      else if (votedIdx !== null) startViewerRealtime();
      if (votedIdx === null && !res.poll.closed) {
        $('#viewerStatus').textContent = '1回線につき1回まで投票できます。';
      }
    }

    function startViewerRealtime() {
      if (viewerTimer || viewerPollClosed) return;
      viewerTimer = setInterval(() => loadPoll(false), 4000);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && votedIdx !== null && !viewerPollClosed) loadPoll(false);
    });

    renderSkeletons($('#viewerSongList'), 4);
    loadPoll(true);
  }

  // ═══════════════════════════════════════════════
  // 3. VIEWER READ-ONLY LIST MODE (?list=<id> or #view=...)
  // ═══════════════════════════════════════════════
  function renderReadOnlyList(host, songs, theme) {
    $('#editorView').classList.add('hidden');
    $('#viewerView').classList.remove('hidden');
    $('#viewerSearchWrap').classList.remove('hidden');
    if (theme) applyViewerTheme(theme);

    $('#viewerBadge').textContent = '持ち曲リスト';
    $('#viewerTitle').textContent = host ? `${host} の持ち曲リスト` : '持ち曲リスト';
    $('#viewerSub').textContent = `全 ${songs.length} 曲`;

    function render() {
      const q = ($('#viewerSearch').value || '').trim().toLowerCase();
      const filtered = songs.filter(s => {
        if (!q) return true;
        return `${s.title || ''} ${s.artist || ''}`.toLowerCase().includes(q);
      });
      const listEl = $('#viewerSongList');
      listEl.innerHTML = '';
      filtered.forEach(s => {
        const row = document.createElement('div');
        row.className = 'song-row';
        const thumbEl = createYtThumb(s.origYtId, 'song-thumb', cleanStr(s.title, 100));
        if (thumbEl) row.append(thumbEl);
        const main = document.createElement('div');
        main.className = 'song-main';
        const tEl = document.createElement('div');
        tEl.className = 'song-title';
        tEl.textContent = cleanStr(s.title, 100);
        main.append(tEl);
        if (s.artist) {
          const mEl = document.createElement('div');
          mEl.className = 'song-meta';
          mEl.textContent = cleanStr(s.artist, 80);
          main.append(mEl);
        }
        row.append(main);
        listEl.append(row);
      });
    }

    $('#viewerSearch').addEventListener('input', render);
    render();
    $('#viewerStatus').classList.add('hidden');
  }

  async function initStoredListViewer(listId) {
    $('#editorView').classList.add('hidden');
    $('#viewerView').classList.remove('hidden');
    renderSkeletons($('#viewerSongList'), 5);
    const res = await apiPollRequest('GET', `id=${encodeURIComponent(listId)}`);
    if (!res.ok || !res.poll) {
      $('#viewerTitle').textContent = '持ち曲リストが見つかりませんでした';
      $('#viewerSub').textContent = 'URL が間違っているか、期限切れの可能性があります。';
      return;
    }
    const p = res.poll;
    renderReadOnlyList(cleanStr(p.hostName, 40), p.songs || [], p.theme || null);
  }

  function initListViewer(encoded) {
    let data;
    try { data = decodeB64Url(encoded); } catch { data = null; }
    const songs = (Array.isArray(data?.s) ? data.s : []).map(s => ({
      title: s.t || '', artist: s.a || '', origYtId: s.y || ''
    }));
    renderReadOnlyList(cleanStr(data?.h, 40), songs, data?.th || null);
  }
})();
