(() => {
  const $ = s => document.querySelector(s);
  // Chrome Web Store 公開後、ここにストア URL を貼るだけでボタンが自動で有効化されます
  const STORE_URL = '';
  const LATEST_EXT_VERSION = '0.13.2';
  const ZIP_URL = './KeyDeck-v0.13.2.zip';
  const ZIP_NAME = 'KeyDeck-v0.13.2.zip';
  const store = {
    get(k, d) { try { const v = localStorage.getItem('kd_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('kd_' + k, JSON.stringify(v)); } catch {} }
  };

  let mode = 'youtube';
  let key = 0;
  let playbackSpeed = 1.0;
  let abA = null, abB = null;
  let currentTrackKey = '', currentYtTitle = '', currentYtUrl = '';
  let ctx = null, workletNode = null, workletHq = null;
  // Local file playback state
  let sourceNode = null, audioBuffer = null, isPlaying = false, startAt = 0, offsetSec = 0, rafId = 0;
  // Chrome Extension bridge state (YouTube mode)
  let extConnected = false, extActive = false;

  const getProtect = () => Number($('#protect').value);
  const getHq = () => $('#quality').value === 'hq';
  const getDb = () => Number($('#dbRange').value);
  const getSink = () => $('#sink').value || '';

  let toastTimer = 0;
  function showToast(text) {
    const el = $('#toastBar');
    if (!el || !text) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }
  function shakeEl(el) {
    if (!el) return;
    el.classList.remove('input-shake');
    void el.offsetWidth;
    el.classList.add('input-shake');
    setTimeout(() => el.classList.remove('input-shake'), 420);
  }
  function spawnBurst(x, y) {
    const colors = ['#3ea6ff', '#ffffff', '#60a5fa', '#22c55e'];
    for (let i = 0; i < 10; i++) {
      const dot = document.createElement('span');
      dot.className = 'burst-dot';
      const angle = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.35;
      const dist = 24 + Math.random() * 28;
      dot.style.left = (x - 3.5) + 'px';
      dot.style.top = (y - 3.5) + 'px';
      dot.style.background = colors[i % colors.length];
      dot.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
      dot.style.setProperty('--dy', Math.round(Math.sin(angle) * dist) + 'px');
      document.body.append(dot);
      setTimeout(() => dot.remove(), 650);
    }
  }
  document.addEventListener('pointerdown', e => {
    const target = e.target.closest('.btn');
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
  function setStatus(text, toast = false) {
    $('#statusBox').textContent = text;
    if (toast) showToast(text);
  }
  function setStatusWithLink(prefix, linkText, href, suffix = '') {
    const box = $('#statusBox');
    box.textContent = '';
    if (prefix) box.append(document.createTextNode(prefix));
    const a = document.createElement('a');
    a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.textContent = linkText;
    box.append(a);
    if (suffix) box.append(document.createTextNode(suffix));
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  function updateEnginePill() {
    const pill = $('#enginePill'), stopBtn = $('#extStopBtn'), note = $('#extNote');
    const live = extActive || isPlaying;
    pill.classList.toggle('live', live);
    if (extActive) {
      pill.textContent = '● キー変更中（拡張連携）';
    } else if (isPlaying) {
      pill.textContent = '● ローカル音源 再生中';
    } else if (extConnected) {
      pill.textContent = '拡張連携 準備OK';
    } else {
      pill.textContent = '拡張機能 未検出';
    }
    const isYt = mode === 'youtube';
    if (stopBtn) stopBtn.classList.toggle('hidden', !(isYt && extActive));
    if (note) {
      note.classList.toggle('hidden', !isYt);
      note.classList.toggle('ready', extConnected);
      if (extActive) {
        note.innerHTML = '<strong>● 拡張機能でキー変更中</strong><br>このパネルのキー変更・プリセット・出力先がリアルタイムに反映されます。';
      } else if (extConnected) {
        note.innerHTML = '<strong>✓ KeyDeck 拡張機能と連携済み</strong><br>ブラウザ右上の <strong>KeyDeck アイコン →「開始」</strong> を押すとキー変更が始まります。';
      } else {
        if (STORE_URL) {
          note.innerHTML = `<strong>YouTube のキー変更には KeyDeck 拡張機能が必要です</strong><br>ブラウザ右上の KeyDeck アイコンから「開始」すると自動連携します。<br><a href="${STORE_URL}" target="_blank" rel="noopener">Chrome ウェブストアで追加（無料） →</a>`;
        } else {
          note.innerHTML = `<strong>YouTube のキー変更には KeyDeck 拡張機能が必要です</strong><br>先行版 ZIP を導入し、ブラウザ右上の KeyDeck アイコンから「開始」すると自動連携します。<div class="ext-note-actions"><a class="ext-dl-inline" href="${ZIP_URL}" download="${ZIP_NAME}">⬇ 拡張機能をダウンロード（無料）</a><a href="#howToUse">30秒導入手順を見る ↓</a></div>`;
        }
      }
    }
    $('#quality').disabled = extActive;
  }

  function drawControls() {
    $('#keyOut').textContent = (key > 0 ? '+' : '') + key;
    $('#dbOut').textContent = getDb() + ' dB';
    $('#keyDown').disabled = key <= -12;
    $('#keyUp').disabled = key >= 12;
    const rate = ctx?.sampleRate || 48000;
    $('#delayHint').textContent = `内部遅延 約${Math.round((getHq() ? 9088 : 4096) * 1000 / rate)}ms（${(rate / 1000).toFixed(1)} kHz時）`;
  }

  // ---- Output Device Selection ----
  async function loadSinks(selected) {
    const sel = $('#sink'), permBtn = $('#permBtn');
    if (!navigator.mediaDevices?.enumerateDevices) { permBtn.classList.add('hidden'); return; }
    try {
      const list = (await navigator.mediaDevices.enumerateDevices())
        .filter(d => d.kind === 'audiooutput' && d.deviceId && !['default', 'communications'].includes(d.deviceId) && d.label);
      sel.innerHTML = '<option value="">既定の出力</option>';
      for (const d of list) {
        const o = document.createElement('option');
        o.value = d.deviceId; o.textContent = d.label; sel.append(o);
      }
      permBtn.classList.toggle('hidden', list.length > 0);
      sel.value = selected && list.some(d => d.deviceId === selected) ? selected : '';
    } catch {
      permBtn.classList.remove('hidden');
    }
  }

  $('#permBtn').onclick = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach(t => t.stop());
      await loadSinks(store.get('sink', ''));
      setStatus('出力デバイス一覧を取得しました。');
    } catch (e) {
      setStatus('許可が得られませんでした: ' + e.message);
    }
  };

  // ---- AudioWorklet Engine (shared by local playback & extension-free tab capture) ----
  async function ensureEngine() {
    const wantHq = getHq();
    if (ctx && workletNode && workletHq === wantHq) return;
    if (ctx) { await ctx.close().catch(() => {}); ctx = null; workletNode = null; }
    const sinkId = getSink();
    const opts = sinkId
      ? [{ latencyHint: 'playback', sampleRate: 48000, sinkId }, { latencyHint: 'playback', sinkId }, { latencyHint: 'playback', sampleRate: 48000 }, { latencyHint: 'playback' }]
      : [{ latencyHint: 'playback', sampleRate: 48000 }, { latencyHint: 'playback' }];
    for (const o of opts) { try { ctx = new AudioContext(o); break; } catch {} }
    if (!ctx) ctx = new AudioContext();
    await ctx.audioWorklet.addModule('./shift.js');
    workletNode = new AudioWorkletNode(ctx, 'keydeck', {
      processorOptions: { hq: wantHq },
      outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit'
    });
    workletNode.connect(ctx.destination);
    workletHq = wantHq;
    pushLocalParams();
    drawControls();
  }

  function pushLocalParams() {
    if (!workletNode) return;
    // Compensate pitch shift when local playbackSpeed != 1.0 so tempo changes independently of key
    const speedComp = playbackSpeed !== 1 ? -12 * Math.log2(playbackSpeed) : 0;
    workletNode.port.postMessage({ key: key + speedComp, db: getDb(), protect: getProtect() });
  }

  async function applyLocalSink() {
    if (!ctx || typeof ctx.setSinkId !== 'function') return;
    try {
      await ctx.setSinkId(getSink());
      setStatus('出力先を切り替えました: ' + ($('#sink').selectedOptions[0]?.textContent || '既定の出力'));
    } catch (e) {
      setStatus('出力先の切り替えに失敗しました: ' + e.message);
    }
  }

  // ---- Extension Stop Button & Guide Shortcuts ----
  if ($('#extStopBtn')) {
    $('#extStopBtn').onclick = () => {
      sendToExt('stop');
      setStatus('キー変更を停止しました。');
    };
  }
  if ($('#guideLocalBtn')) {
    $('#guideLocalBtn').onclick = () => {
      document.querySelector('.tab-btn[data-mode="local"]')?.click();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }
  if ($('#mobileLocalJump')) {
    $('#mobileLocalJump').onclick = () => {
      document.querySelector('.tab-btn[data-mode="local"]')?.click();
    };
  }
  if (STORE_URL && $('#storeLinkBtn')) {
    $('#storeLinkBtn').href = STORE_URL;
    $('#storeLinkBtn').removeAttribute('download');
    $('#storeLinkBtn').target = '_blank';
    $('#storeLinkBtn').rel = 'noopener';
    $('#storeLinkBtn').textContent = 'Chrome ウェブストアで追加（無料）';
    if ($('#storeSubNote')) $('#storeSubNote').textContent = 'Chrome / Edge / Brave 対応';
  }
  if ($('#copyExtUrlBtn')) {
    const copyBtn = $('#copyExtUrlBtn');
    const defaultLabel = copyBtn.textContent;
    copyBtn.onclick = async () => {
      const targetUrl = 'chrome://extensions';
      let ok = false;
      try {
        await navigator.clipboard.writeText(targetUrl);
        ok = true;
      } catch {
        const ta = document.createElement('textarea');
        ta.value = targetUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { ok = document.execCommand('copy'); } catch {}
        ta.remove();
      }
      copyBtn.classList.toggle('copied', ok);
      copyBtn.textContent = ok ? '✓ コピーしました！アドレスバーに貼り付けてください' : 'コピー失敗：chrome://extensions を手入力してください';
      setTimeout(() => {
        copyBtn.classList.remove('copied');
        copyBtn.textContent = defaultLabel;
      }, 2400);
    };
  }

  // ---- Local File Player ----
  function setBarProgress(fillEl, thumbEl, pct) {
    const p = Math.max(0, Math.min(100, pct));
    fillEl.style.width = p + '%';
    thumbEl.style.left = p + '%';
  }

  function getLocalCurrentTime() {
    if (!audioBuffer) return 0;
    const dur = audioBuffer.duration || 1;
    if (!isPlaying || !ctx) return offsetSec;
    const elapsed = (ctx.currentTime - startAt) * playbackSpeed;
    return $('#loopChk').checked ? ((offsetSec + elapsed) % dur + dur) % dur : Math.min(dur, offsetSec + elapsed);
  }

  function stopPlayback(resetPos) {
    if (isPlaying && ctx) offsetSec = getLocalCurrentTime();
    if (sourceNode) {
      sourceNode.onended = null;
      try { sourceNode.stop(); } catch {}
      try { sourceNode.disconnect(); } catch {}
      sourceNode = null;
    }
    if (resetPos) offsetSec = 0;
    isPlaying = false;
    cancelAnimationFrame(rafId);
    $('#playBtn').textContent = '▶ 再生';
    updateSeekUI();
    updateEnginePill();
  }

  async function startPlayback() {
    if (!audioBuffer) return;
    await ensureEngine();
    if (ctx.state === 'suspended') await ctx.resume();
    if (offsetSec >= audioBuffer.duration - 0.05) offsetSec = 0;
    sourceNode = ctx.createBufferSource();
    sourceNode.buffer = audioBuffer;
    sourceNode.playbackRate.value = playbackSpeed;
    sourceNode.loop = $('#loopChk').checked;
    sourceNode.connect(workletNode);
    startAt = ctx.currentTime;
    sourceNode.start(0, offsetSec);
    isPlaying = true;
    $('#playBtn').textContent = '❚❚ 一時停止';
    sourceNode.onended = () => {
      if (isPlaying && !$('#loopChk').checked) {
        isPlaying = false; offsetSec = 0; $('#playBtn').textContent = '▶ 再生'; updateSeekUI(); updateEnginePill();
      }
    };
    pushLocalParams();
    tickSeek();
    updateEnginePill();
  }

  function updateSeekUI() {
    if (!audioBuffer) return;
    const dur = audioBuffer.duration || 1;
    const cur = getLocalCurrentTime();
    if (isPlaying && abA !== null && abB !== null && cur >= abB) {
      offsetSec = abA;
      stopPlayback(false);
      offsetSec = abA;
      startPlayback();
      return;
    }
    const pct = (cur / dur) * 100;
    $('#seekBar').value = Math.round(pct * 10);
    setBarProgress($('#localFill'), $('#localThumb'), pct);
    $('#timeLabel').textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
  }

  function tickSeek() {
    updateSeekUI();
    if (isPlaying) rafId = requestAnimationFrame(tickSeek);
  }

  async function loadAudioFile(file) {
    if (!file) return;
    stopPlayback(true);
    setStatus(`読み込み中: ${file.name}`);
    try {
      await ensureEngine();
      audioBuffer = await ctx.decodeAudioData(await file.arrayBuffer());
      currentTrackKey = 'file:' + file.name;
      key = store.get('key_' + currentTrackKey, 0);
      drawControls(); pushLocalParams();
      $('#trackName').textContent = `${file.name}（${fmtTime(audioBuffer.duration)}）`;
      $('#playBtn').disabled = false; $('#stopBtn').disabled = false; $('#seekBar').disabled = false;
      abA = null; abB = null; updateAbUI();
      updateSeekUI();
      setStatus(`準備完了（${(ctx.sampleRate / 1000).toFixed(1)} kHz）`);
    } catch (e) {
      setStatus('読み込み失敗: ' + e.message);
    }
  }

  const dz = $('#dropzone'), fi = $('#fileInput');
  dz.onclick = () => fi.click();
  fi.onchange = () => loadAudioFile(fi.files[0]);
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('drag'); };
  dz.ondragleave = () => dz.classList.remove('drag');
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove('drag'); loadAudioFile(e.dataTransfer.files[0]); };

  $('#playBtn').onclick = () => isPlaying ? stopPlayback(false) : startPlayback();
  $('#stopBtn').onclick = () => stopPlayback(true);
  $('#loopChk').onchange = () => { if (sourceNode) sourceNode.loop = $('#loopChk').checked; };
  $('#seekBar').oninput = () => {
    if (!audioBuffer) return;
    offsetSec = (Number($('#seekBar').value) / 1000) * audioBuffer.duration;
    if (isPlaying) { stopPlayback(false); startPlayback(); }
    else updateSeekUI();
  };

  // ---- YouTube Search + Native Player ----
  let ytPlayer = null, ytReady = !!(window.YT && window.YT.Player), ytPendingId = '';

  window.onYouTubeIframeAPIReady = () => {
    ytReady = true;
    if (ytPendingId) mountYtPlayer(ytPendingId);
  };

  const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
  const YT_HOSTS = new Set([
    'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
    'youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com'
  ]);

  function extractYtId(input) {
    const s = String(input || '').trim();
    if (YT_ID_RE.test(s)) return s;
    const normalized = /^(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\//i.test(s)
      ? 'https://' + s
      : s;
    try {
      const u = new URL(normalized);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
      const host = u.hostname.toLowerCase();
      if (!YT_HOSTS.has(host)) return '';
      let candidate = '';
      if (host === 'youtu.be') {
        candidate = u.pathname.slice(1).split('/')[0];
      } else if (u.searchParams.get('v')) {
        candidate = u.searchParams.get('v');
      } else {
        const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
        if (m) candidate = m[1];
      }
      return YT_ID_RE.test(candidate) ? candidate : '';
    } catch {}
    return '';
  }

  function sanitizeSetlistItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = String(raw.title ?? raw.t ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
    const id = extractYtId(raw.id || raw.url || raw.u || '');
    const safeTitle = title || (id ? 'YouTube ' + id : '');
    if (!safeTitle) return null;
    const rawKey = Number(raw.key ?? raw.k ?? 0);
    const safeKey = Number.isFinite(rawKey) ? Math.max(-12, Math.min(12, Math.round(rawKey))) : 0;
    return {
      title: safeTitle,
      url: id ? `https://www.youtube.com/watch?v=${id}` : '',
      id,
      key: safeKey
    };
  }

  function compareSemver(a, b) {
    const pa = String(a || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  function checkExtVersion(ver) {
    const banner = $('#extUpdateBanner');
    if (!banner || STORE_URL) return;
    // Show update banner if installed extension is older than LATEST_EXT_VERSION (or predates version reporting)
    const outdated = !ver || compareSemver(ver, LATEST_EXT_VERSION) < 0;
    banner.classList.toggle('hidden', !outdated);
  }

  function decodeHtml(s) {
    const t = document.createElement('textarea');
    t.innerHTML = s || '';
    return t.value;
  }

  function mountYtPlayer(id) {
    if (!ytReady || !window.YT?.Player) { ytPendingId = id; return; }
    ytPendingId = '';
    if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
      ytPlayer.loadVideoById(id);
      return;
    }
    $('#ytPlayerMount').innerHTML = '<div id="ytInner"></div>';
    ytPlayer = new YT.Player('ytInner', {
      videoId: id, width: '100%', height: '100%',
      playerVars: { controls: 1, fs: 1, rel: 0, modestbranding: 1, playsinline: 1 },
      events: {
        onReady: () => syncYtPlayerTitle(),
        onStateChange: () => syncYtPlayerTitle()
      }
    });
  }

  function syncYtPlayerTitle() {
    try {
      const data = ytPlayer?.getVideoData?.();
      if (data && data.title && (!currentYtTitle || currentYtTitle.startsWith('YouTube '))) {
        currentYtTitle = data.title;
      }
    } catch {}
  }

  async function fetchYtOembedTitle(id) {
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}&format=json`);
      if (!res.ok) return '';
      const data = await res.json();
      return (data && data.title) ? String(data.title) : '';
    } catch { return ''; }
  }

  function findSetlistMatchByIdOrTitle(id, title) {
    const list = store.get('setlist', []);
    if (id) {
      const byId = list.find(item => (item.id && item.id === id) || extractYtId(item.url || '') === id);
      if (byId) return byId;
    }
    if (title) {
      const norm = title.trim().toLowerCase();
      const byTitle = list.find(item => (item.title || '').trim().toLowerCase() === norm);
      if (byTitle) return byTitle;
    }
    return null;
  }

  function loadYoutubeVideo(urlOrId, savedKey, title = '') {
    const id = extractYtId(urlOrId);
    if (!id) { setStatus('有効な YouTube URL を入力してください。'); return; }
    const matched = findSetlistMatchByIdOrTitle(id, title);
    currentTrackKey = 'yt:' + id;
    currentYtUrl = `https://www.youtube.com/watch?v=${id}`;
    currentYtTitle = title || matched?.title || currentYtTitle || ('YouTube ' + id);
    mountYtPlayer(id);
    if (!title && !matched?.title) {
      fetchYtOembedTitle(id).then(t => {
        if (t && currentTrackKey === 'yt:' + id && (!currentYtTitle || currentYtTitle.startsWith('YouTube '))) {
          currentYtTitle = t;
        }
      });
    }
    if (typeof savedKey === 'number') {
      key = savedKey;
    } else if (matched && typeof matched.key === 'number') {
      key = matched.key;
    } else {
      key = store.get('key_' + currentTrackKey, 0);
    }
    drawControls();
    pushLocalParams();
    abA = null; abB = null; updateAbUI();
    if (ytPlayer && typeof ytPlayer.setPlaybackRate === 'function') {
      try { ytPlayer.setPlaybackRate(playbackSpeed); } catch {}
    }
    if (extActive) sendToExt('set');
    renderSetlist();
    const keyInfo = matched ? `（セトリ記憶キー ${key > 0 ? '+' : ''}${key} を自動適用）` : '';
    if (!extActive) {
      setStatus(extConnected
        ? `動画を読み込みました${keyInfo}。ブラウザ右上の KeyDeck 拡張アイコン →「開始」を押すとキー変更が有効になります。`
        : `動画を読み込みました${keyInfo}。YouTube のキー変更を行うには、下の手順から KeyDeck 拡張機能を追加してください。`);
    } else {
      setStatus(`再生準備完了: ${currentYtTitle}${keyInfo}`);
    }
  }

  async function runSearchOrLoad(forceYtApi = false) {
    const q = ($('#ytQuery').value || '').trim();
    if (!q) return;
    const hitBox = $('#setlistHitBox');
    if (hitBox) hitBox.classList.add('hidden');

    const directId = extractYtId(q);
    if (directId) {
      $('#searchResults').classList.add('hidden');
      currentYtTitle = '';
      loadYoutubeVideo(directId);
      return;
    }

    // 1) Check local setlist first to avoid consuming YouTube Search API quota
    if (!forceYtApi) {
      const qLow = q.toLowerCase();
      const hits = store.get('setlist', []).filter(item => (item.title || '').toLowerCase().includes(qLow));
      if (hits.length && hitBox) {
        const exactWithUrl = hits.find(h => (h.title || '').trim().toLowerCase() === qLow && extractYtId(h.url || ''));
        if (exactWithUrl && hits.length === 1) {
          $('#searchResults').classList.add('hidden');
          $('#ytQuery').value = exactWithUrl.url;
          loadYoutubeVideo(exactWithUrl.url, exactWithUrl.key, exactWithUrl.title);
          return;
        }
        hitBox.innerHTML = '';
        const head = document.createElement('div');
        head.className = 'setlist-hit-head';
        head.innerHTML = `<span>📌 <strong>セトリから ${hits.length} 件ヒット</strong></span>`;
        const ytFallbackBtn = document.createElement('button');
        ytFallbackBtn.type = 'button';
        ytFallbackBtn.className = 'tool-chip';
        ytFallbackBtn.textContent = 'YouTube で新しく検索する';
        ytFallbackBtn.onclick = () => runSearchOrLoad(true);
        head.append(ytFallbackBtn);

        const listEl = document.createElement('div');
        listEl.className = 'setlist-hit-list';
        hits.slice(0, 6).forEach(item => {
          const row = document.createElement('div');
          row.className = 'setlist-hit-item';
          const hasUrl = !!extractYtId(item.url || '');
          const kStr = (item.key > 0 ? '+' : '') + (item.key || 0);
          row.innerHTML = `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600"></span><span class="set-key">${kStr}</span><span style="font-size:11px;color:${hasUrl ? 'var(--accent)' : 'var(--muted)'}">${hasUrl ? '▶ 即再生' : 'URL未登録'}</span>`;
          row.querySelector('span').textContent = item.title;
          row.onclick = () => {
            hitBox.classList.add('hidden');
            if (hasUrl) {
              $('#ytQuery').value = item.url;
              loadYoutubeVideo(item.url, item.key, item.title);
            } else {
              $('#ytQuery').value = item.title + ' カラオケ';
              runSearchOrLoad(true);
            }
          };
          listEl.append(row);
        });
        hitBox.append(head, listEl);
        hitBox.classList.remove('hidden');
        setStatus(`セトリから ${hits.length} 件見つかりました。クリックすると保存キーで即再生します。`);
        return;
      }
    }

    const box = $('#searchResults');
    box.innerHTML = '<div class="sr-skeleton" style="grid-column:1/-1;height:140px"></div>';
    box.classList.remove('hidden');
    setStatus(`「${q}」を検索中…`);
    try {
      const res = await fetch(`/.netlify/functions/yt-search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        box.classList.add('hidden');
        const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
        const reason = data.error === 'QUOTA_EXCEEDED'
          ? '本日の検索回数が上限に達したため、YouTube の URL を直接入力してください。 '
          : data.error === 'API_KEY_NOT_SET'
          ? 'サイト内検索は現在準備中です。YouTube の URL を直接入力してください。 '
          : '検索に失敗しました。YouTube の URL を直接入力してください。 ';
        setStatusWithLink(reason, `YouTube で「${q}」を開く →`, ytUrl);
        return;
      }
      const items = data.items || [];
      if (!items.length) {
        box.classList.add('hidden');
        setStatus('該当する動画が見つかりませんでした。別のキーワードでお試しください。');
        return;
      }
      box.innerHTML = '';
      items.forEach(item => {
        const title = decodeHtml(item.title);
        const card = document.createElement('div');
        card.className = 'sr-card';
        card.innerHTML = `<img class="sr-thumb" alt=""><div class="sr-body"><div class="sr-title"></div><div class="sr-ch"></div></div>`;
        card.querySelector('.sr-thumb').src = item.thumb;
        card.querySelector('.sr-title').textContent = title;
        card.querySelector('.sr-ch').textContent = decodeHtml(item.channel);
        card.onclick = () => {
          box.classList.add('hidden');
          $('#ytQuery').value = `https://www.youtube.com/watch?v=${item.id}`;
          loadYoutubeVideo(item.id, undefined, title);
        };
        box.append(card);
      });
      box.classList.remove('hidden');
      setStatus(`${items.length} 件ヒットしました。再生したい動画をクリックしてください。`);
    } catch {
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      setStatusWithLink('検索に接続できませんでした。YouTube の URL を直接入力してください。 ', `YouTube で「${q}」を開く →`, ytUrl);
    }
  }

  function renderSetlist() {
    const list = store.get('setlist', []), box = $('#setlist');
    const q = ($('#setlistSearch')?.value || '').trim().toLowerCase();
    const filtered = list
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !q || (item.title || '').toLowerCase().includes(q));
    if ($('#setlistCount')) {
      $('#setlistCount').textContent = q ? `${filtered.length} / ${list.length}曲` : `${list.length}曲`;
    }
    if (!list.length) {
      box.innerHTML = '<div style="font-size:12px;color:var(--muted)">動画を選んで「＋ 保存」すると曲ごとのキーとオケ URL を記憶できます。</div>';
      return;
    }
    if (!filtered.length) {
      box.innerHTML = '<div style="font-size:12px;color:var(--muted)">検索に一致する曲がセトリ内にありません。</div>';
      return;
    }
    const curId = extractYtId(currentYtUrl || '');
    box.innerHTML = '';
    filtered.forEach(({ item, idx }) => {
      const itemId = extractYtId(item.id || item.url || '');
      const hasUrl = !!itemId;
      const isPlayingItem = !!(curId && itemId && curId === itemId);
      const row = document.createElement('div');
      row.className = 'set-item' + (isPlayingItem ? ' playing' : '');

      const titleEl = document.createElement('span');
      titleEl.className = 'title';
      titleEl.textContent = String(item.title || '無題');

      const playThis = () => {
        if (hasUrl) {
          const ytUrl = `https://www.youtube.com/watch?v=${itemId}`;
          $('#ytQuery').value = ytUrl;
          loadYoutubeVideo(ytUrl, Number(item.key || 0), item.title);
        } else {
          $('#ytQuery').value = item.title + ' カラオケ';
          setStatus(`「${item.title}」はオケ URL 未登録です。「＋URL」で登録するか、上の検索ボタンから探してください。`);
        }
      };
      row.onclick = e => { if (!e.target.closest('button, a')) playThis(); };

      const keyNum = Number.isFinite(Number(item.key)) ? Math.max(-12, Math.min(12, Math.round(Number(item.key)))) : 0;
      const keyEl = document.createElement('span');
      keyEl.className = 'set-key' + (keyNum === 0 ? ' zero' : '');
      keyEl.textContent = (keyNum > 0 ? '+' : '') + keyNum;

      row.append(titleEl, keyEl);

      if (hasUrl) {
        const ytLink = document.createElement('a');
        ytLink.className = 'set-act has-url';
        ytLink.href = `https://www.youtube.com/watch?v=${itemId}`;
        ytLink.target = '_blank';
        ytLink.rel = 'noopener noreferrer';
        ytLink.title = 'YouTube で開く';
        ytLink.textContent = '↗ YT';
        row.append(ytLink);
      }

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'set-act';
      editBtn.title = 'オケの YouTube URL を設定・変更';
      editBtn.textContent = hasUrl ? 'URL編集' : '＋URL';
      editBtn.onclick = () => {
        const nextUrl = prompt(`「${item.title}」のオケ YouTube URL を入力`, hasUrl ? `https://www.youtube.com/watch?v=${itemId}` : '');
        if (nextUrl === null) return;
        const trimmed = nextUrl.trim();
        const newId = extractYtId(trimmed);
        if (trimmed && !newId) { setStatus('YouTube の URL のみ登録できます。'); return; }
        list[idx].url = newId ? `https://www.youtube.com/watch?v=${newId}` : '';
        list[idx].id = newId || '';
        store.set('setlist', list);
        renderSetlist();
        setStatus(newId ? `「${item.title}」のオケ URL を保存しました。` : `「${item.title}」の URL をクリアしました。`);
      };

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'set-del';
      delBtn.title = '削除';
      delBtn.textContent = '×';
      delBtn.onclick = () => {
        row.classList.add('row-collapsing');
        setTimeout(() => { list.splice(idx, 1); store.set('setlist', list); renderSetlist(); }, 190);
      };

      row.append(editBtn, delBtn);
      box.append(row);
    });
  }
  if ($('#setlistSearch')) $('#setlistSearch').addEventListener('input', renderSetlist);

  $('#ytGo').onclick = () => runSearchOrLoad(false);
  $('#ytQuery').addEventListener('keydown', e => { if (e.key === 'Enter') runSearchOrLoad(false); });
  $('#ytAdd').onclick = async ev => {
    const url = currentYtUrl || $('#ytQuery').value.trim(), id = extractYtId(url);
    if (!id) { shakeEl($('#ytQuery')); setStatus('保存する動画を選択するか、YouTube URL を入力してください。', true); return; }
    const rect = $('#ytAdd').getBoundingClientRect();
    const bx = ev?.clientX || (rect.left + rect.width / 2);
    const by = ev?.clientY || (rect.top + rect.height / 2);
    syncYtPlayerTitle();
    let title = (currentYtTitle && !currentYtTitle.startsWith('YouTube ')) ? currentYtTitle : '';
    if (!title) title = await fetchYtOembedTitle(id);
    if (!title) {
      const manual = prompt('セットリストに表示する曲名', 'YouTube ' + id);
      if (!manual) return;
      title = manual.trim();
    }
    const list = store.get('setlist', []);
    const existing = list.find(item => (item.id && item.id === id) || extractYtId(item.url || '') === id);
    if (existing) {
      existing.title = title;
      existing.key = key;
      existing.url = `https://www.youtube.com/watch?v=${id}`;
      existing.id = id;
      store.set('setlist', list);
      renderSetlist();
      spawnBurst(bx, by);
      setStatus(`「${title}」（キー ${key > 0 ? '+' : ''}${key}）を更新しました。`, true);
      return;
    }
    list.push({ title, url: `https://www.youtube.com/watch?v=${id}`, id, key });
    store.set('setlist', list);
    renderSetlist();
    spawnBurst(bx, by);
    const cnt = $('#setlistCount');
    if (cnt) { cnt.classList.remove('pulse-confirm'); void cnt.offsetWidth; cnt.classList.add('pulse-confirm'); }
    setStatus(`「${title}」（キー ${key > 0 ? '+' : ''}${key}）をセトリに保存しました。`, true);
  };

  // ---- Optional Extension Bridge (works seamlessly if KeyDeck is installed) ----
  function sendToExt(type) {
    window.postMessage({
      source: 'keydeck-page', type, key, db: getDb(), hq: getHq(), protect: getProtect(), sinkId: getSink()
    }, window.location.origin);
  }
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== window.location.origin || !e.data || e.data.source !== 'keydeck-ext') return;
    if (e.data.type === 'ready') {
      extConnected = true;
      checkExtVersion(e.data.version || '');
      sendToExt('status');
      updateEnginePill();
    } else if (e.data.type === 'reply') {
      extConnected = true;
      if (e.data.version !== undefined) checkExtVersion(e.data.version);
      const wasActive = extActive;
      extActive = !!(e.data.res && e.data.res.tab !== null && e.data.res.tab !== undefined);
      if (!wasActive && extActive) {
        sendToExt('set');
        setStatus('拡張機能でキー変更を開始しました！このまま自由にキー調整できます。');
      }
      updateEnginePill();
    }
  });
  window.addEventListener('focus', () => { if (mode === 'youtube') sendToExt('status'); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === 'youtube') sendToExt('status'); });

  // ---- Shared Controls ----
  function onParamChange(newKey) {
    key = Math.max(-12, Math.min(12, newKey));
    if (currentTrackKey) store.set('key_' + currentTrackKey, key);
    // Sync key back into setlist automatically if current track is saved in setlist
    const curId = extractYtId(currentYtUrl || '');
    if (curId) {
      const list = store.get('setlist', []);
      let changed = false;
      list.forEach(item => {
        if ((item.id && item.id === curId) || extractYtId(item.url || '') === curId) {
          if (item.key !== key) { item.key = key; changed = true; }
        }
      });
      if (changed) { store.set('setlist', list); renderSetlist(); }
    }
    store.set('db', getDb()); store.set('protect', getProtect()); store.set('hq', getHq()); store.set('sink', getSink());
    drawControls();
    pushLocalParams();
    if (mode === 'youtube' && extActive) sendToExt('set');
  }

  // ---- Speed Control ----
  function applySpeed(newSpeed) {
    const clamped = Math.max(0.5, Math.min(2, Number(newSpeed) || 1));
    if (mode === 'local' && isPlaying && ctx) {
      offsetSec = getLocalCurrentTime();
      startAt = ctx.currentTime;
    }
    playbackSpeed = clamped;
    if ($('#speedOut')) $('#speedOut').textContent = clamped.toFixed(2) + 'x';
    document.querySelectorAll('#speedPresets button').forEach(b => {
      b.classList.toggle('active', Math.abs(Number(b.dataset.s) - clamped) < 0.01);
    });
    if (sourceNode) {
      try { sourceNode.playbackRate.value = clamped; } catch {}
    }
    pushLocalParams();
    if (ytPlayer && typeof ytPlayer.setPlaybackRate === 'function') {
      try { ytPlayer.setPlaybackRate(clamped); } catch {}
    }
  }
  document.querySelectorAll('#speedPresets button').forEach(b => {
    b.onclick = () => applySpeed(Number(b.dataset.s));
  });

  // ---- A-B Repeat ----
  function getCurrentTimeSec() {
    if (mode === 'local') return audioBuffer ? getLocalCurrentTime() : null;
    if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
      try { return Number(ytPlayer.getCurrentTime()); } catch {}
    }
    return null;
  }
  function updateAbUI() {
    const lbl = $('#abStateLabel'), info = $('#abInfo');
    const btnA = $('#abSetA'), btnB = $('#abSetB');
    if (!lbl || !info) return;
    btnA?.classList.toggle('active', abA !== null);
    btnB?.classList.toggle('active', abB !== null);
    if (abA !== null && abB !== null) {
      lbl.textContent = 'ON';
      info.textContent = `リピート中: A ${fmtTime(abA)} 〜 B ${fmtTime(abB)}`;
    } else if (abA !== null) {
      lbl.textContent = 'A設定済';
      info.textContent = `A点: ${fmtTime(abA)}（次に「B点を設定」を押してください）`;
    } else {
      lbl.textContent = 'OFF';
      info.textContent = '再生中に A点 → B点 を押すとその区間を繰り返し再生します';
    }
  }
  if ($('#abSetA')) {
    $('#abSetA').onclick = () => {
      const t = getCurrentTimeSec();
      if (t === null) { setStatus('A-B リピートを設定するには先に音源または動画を再生してください。'); return; }
      abA = t;
      if (abB !== null && abB <= abA + 0.5) abB = null;
      updateAbUI();
    };
  }
  if ($('#abSetB')) {
    $('#abSetB').onclick = () => {
      const t = getCurrentTimeSec();
      if (t === null) { setStatus('A-B リピートを設定するには先に音源または動画を再生してください。'); return; }
      if (abA === null) abA = 0;
      if (t <= abA + 0.5) { setStatus('B点は A点 より後の位置で設定してください。'); return; }
      abB = t;
      updateAbUI();
      setStatus(`A-B リピートを開始しました（${fmtTime(abA)} 〜 ${fmtTime(abB)}）`);
    };
  }
  if ($('#abClear')) {
    $('#abClear').onclick = () => { abA = null; abB = null; updateAbUI(); };
  }
  setInterval(() => {
    if (mode !== 'youtube' || abA === null || abB === null || !ytPlayer) return;
    try {
      if (typeof ytPlayer.getPlayerState === 'function' && ytPlayer.getPlayerState() === 1) {
        const cur = ytPlayer.getCurrentTime();
        if (cur >= abB) ytPlayer.seekTo(abA, true);
      }
    } catch {}
  }, 220);

  // ---- Setlist URL Share / Export / Import ----
  function encodeSetlist(list) {
    const compact = list.map(i => ({ t: i.title, u: i.url || '', id: i.id || '', k: Number(i.key || 0) }));
    const bytes = new TextEncoder().encode(JSON.stringify(compact));
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeSetlist(str) {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 200).map(sanitizeSetlistItem).filter(Boolean);
  }
  function checkSharedSetlistHash() {
    const m = location.hash.match(/setlist=([A-Za-z0-9_-]+)/);
    if (!m) return;
    try {
      const incoming = decodeSetlist(m[1]);
      if (!incoming.length) return;
      const current = store.get('setlist', []);
      if (!current.length || confirm(`共有URLから ${incoming.length} 曲のセットリストを取り込みますか？（既存リストに追加されます）`)) {
        const merged = [...current];
        incoming.forEach(item => {
          if (!merged.some(x => x.title === item.title && x.url === item.url)) merged.push(item);
        });
        store.set('setlist', merged);
        renderSetlist();
        setStatus(`共有URLから ${incoming.length} 曲のセットリストを読み込みました。`);
      }
      history.replaceState(null, '', location.pathname + location.search);
    } catch {}
  }
  if ($('#shareSetlistBtn')) {
    $('#shareSetlistBtn').onclick = async () => {
      const list = store.get('setlist', []);
      if (!list.length) { setStatus('共有するセットリストがまだありません。曲を「＋ 保存」してください。'); return; }
      const url = `${location.origin}${location.pathname}#setlist=${encodeSetlist(list)}`;
      try {
        await navigator.clipboard.writeText(url);
        setStatus(`セットリスト共有 URL（${list.length} 曲）をクリップボードにコピーしました！`, true);
      } catch {
        prompt('この URL をコピーして共有してください', url);
      }
    };
  }
  if ($('#exportSetlistBtn')) {
    $('#exportSetlistBtn').onclick = () => {
      const list = store.get('setlist', []);
      if (!list.length) { setStatus('書き出すセットリストがありません。'); return; }
      const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), setlist: list }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `keydeck-setlist-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setStatus(`セットリスト（${list.length} 曲）を JSON ファイルで書き出しました。`);
    };
  }
  if ($('#importSetlistBtn') && $('#importSetlistFile')) {
    $('#importSetlistBtn').onclick = () => $('#importSetlistFile').click();
    $('#importSetlistFile').onchange = async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        let items = [];
        if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
          const parsed = JSON.parse(text);
          const arr = Array.isArray(parsed) ? parsed : (parsed.setlist || []);
          items = arr.slice(0, 200).map(sanitizeSetlistItem).filter(Boolean);
        } else {
          items = text.split(/\r?\n/).slice(0, 200).map(s => sanitizeSetlistItem({ title: s })).filter(Boolean);
        }
        if (!items.length) { setStatus('読み込める曲が見つかりませんでした。'); return; }
        const merged = [...store.get('setlist', []), ...items];
        store.set('setlist', merged);
        renderSetlist();
        setStatus(`${items.length} 曲をセットリストに読み込みました。`);
      } catch (err) {
        setStatus('セットリストの読み込みに失敗しました: ' + err.message);
      }
      e.target.value = '';
    };
  }

  $('#keyDown').onclick = () => onParamChange(key - 1);
  $('#keyUp').onclick = () => onParamChange(key + 1);
  document.querySelectorAll('.presets button').forEach(b => b.onclick = () => onParamChange(Number(b.dataset.k)));
  $('#protect').onchange = () => onParamChange(key);
  $('#dbRange').oninput = () => onParamChange(key);
  $('#quality').onchange = async () => {
    const wasPlaying = isPlaying;
    if (wasPlaying) stopPlayback(false);
    workletHq = null;
    onParamChange(key);
    if (wasPlaying) await startPlayback();
  };
  $('#sink').onchange = async () => {
    onParamChange(key);
    await applyLocalSink();
  };

  window.addEventListener('keydown', e => {
    if (e.altKey && e.shiftKey && e.key === 'ArrowUp') { e.preventDefault(); onParamChange(key + 1); }
    if (e.altKey && e.shiftKey && e.key === 'ArrowDown') { e.preventDefault(); onParamChange(key - 1); }
  });

  document.querySelectorAll('.tab-btn[data-mode]').forEach(btn => {
    btn.onclick = () => {
      mode = btn.dataset.mode;
      document.querySelectorAll('.tab-btn[data-mode]').forEach(b => b.classList.toggle('active', b === btn));
      $('#paneLocal').classList.toggle('hidden', mode !== 'local');
      $('#paneYoutube').classList.toggle('hidden', mode !== 'youtube');
      if (mode === 'youtube') { stopPlayback(false); sendToExt('status'); }
      updateEnginePill();
    };
  });

  // ---- Interactive Spotlight Tour ----
  const TOUR_STEPS = [
    {
      sel: '.url-bar',
      title: 'まずはここで検索',
      body: 'YouTube で曲名を検索するか、YouTube の URL を貼り付けてカラオケ動画を読み込みます。'
    },
    {
      sel: '#ytAdd',
      title: 'こちらでセットリストに登録可能',
      body: '「＋ 保存」を押すと動画タイトルと現在のキーをそのまま記憶します。次回からは下のセトリから 1 クリックで再生できます。'
    },
    {
      sel: '#extNote',
      title: '拡張機能はこちらから',
      body: 'YouTube のリアルタイムキー変更には KeyDeck 拡張機能（無料）が必要です。ここからダウンロードして、右上のアイコンから「開始」を押すと自動連携します。'
    },
    {
      sel: '.key-box',
      title: 'ここでキーを自由に調整！',
      body: '±12 半音のキー変更や、下の速度調整・A-B 区間リピートをリアルタイムで操作できます。'
    }
  ];
  let tourIdx = -1;

  function positionTourStep() {
    if (tourIdx < 0 || tourIdx >= TOUR_STEPS.length) return;
    const step = TOUR_STEPS[tourIdx];
    const target = document.querySelector(step.sel);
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
    if (top + popH > window.innerHeight - 12) {
      top = Math.max(12, r.top - popH - 14);
    }
    let left = r.left + r.width / 2 - popW / 2;
    left = Math.max(12, Math.min(window.innerWidth - popW - 12, left));
    pop.style.top = top + 'px';
    pop.style.left = left + 'px';
  }

  function showTourStep(idx) {
    if (idx < 0 || idx >= TOUR_STEPS.length) { endTour(); return; }
    // Ensure YouTube tab is active so all tour targets are visible
    if (mode !== 'youtube') document.querySelector('.tab-btn[data-mode="youtube"]')?.click();
    tourIdx = idx;
    const step = TOUR_STEPS[idx];
    const target = document.querySelector(step.sel);
    if (!target) { endTour(); return; }
    $('#tourBackdrop')?.classList.remove('hidden');
    $('#tourHighlight')?.classList.remove('hidden');
    $('#tourPopover')?.classList.remove('hidden');
    $('#tourStepTag').textContent = `STEP ${idx + 1} / ${TOUR_STEPS.length}`;
    $('#tourTitle').textContent = step.title;
    $('#tourBody').textContent = step.body;
    $('#tourPrevBtn')?.classList.toggle('hidden', idx === 0);
    $('#tourNextBtn').textContent = idx === TOUR_STEPS.length - 1 ? 'はじめる ✓' : '次へ →';
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(positionTourStep, 60);
    setTimeout(positionTourStep, 300);
  }

  function endTour() {
    tourIdx = -1;
    $('#tourBackdrop')?.classList.add('hidden');
    $('#tourHighlight')?.classList.add('hidden');
    $('#tourPopover')?.classList.add('hidden');
    store.set('onboarded_v1', true);
  }

  if ($('#openOnboardingBtn')) $('#openOnboardingBtn').onclick = () => showTourStep(0);
  if ($('#tourSkipBtn')) $('#tourSkipBtn').onclick = endTour;
  if ($('#tourBackdrop')) $('#tourBackdrop').onclick = endTour;
  if ($('#tourPrevBtn')) $('#tourPrevBtn').onclick = () => showTourStep(tourIdx - 1);
  if ($('#tourNextBtn')) $('#tourNextBtn').onclick = () => showTourStep(tourIdx + 1);
  window.addEventListener('resize', () => { if (tourIdx >= 0) positionTourStep(); });
  window.addEventListener('scroll', () => { if (tourIdx >= 0) positionTourStep(); }, { passive: true });
  window.addEventListener('keydown', e => { if (tourIdx >= 0 && e.key === 'Escape') endTour(); });

  if (!store.get('onboarded_v1', false)) {
    setTimeout(() => showTourStep(0), 350);
  }

  $('#dbRange').value = store.get('db', -3);
  $('#protect').value = String(store.get('protect', 2));
  $('#quality').value = store.get('hq', true) ? 'hq' : 'live';
  drawControls();
  renderSetlist();
  checkSharedSetlistHash();
  // Handle deep-link from Repertoire page (?play=<ytId>&key=<k>&title=<t>)
  (() => {
    const qp = new URLSearchParams(location.search);
    const playId = extractYtId(qp.get('play') || '');
    const playTitle = (qp.get('title') || '').trim();
    const hasKey = qp.has('key');
    const playKey = hasKey ? Math.max(-12, Math.min(12, parseInt(qp.get('key'), 10) || 0)) : undefined;
    if (playId) {
      $('#ytQuery').value = `https://www.youtube.com/watch?v=${playId}`;
      loadYoutubeVideo(playId, playKey, playTitle);
      history.replaceState(null, '', location.pathname + location.hash);
    } else if (playTitle) {
      $('#ytQuery').value = playTitle + ' カラオケ';
      if (typeof playKey === 'number') onParamChange(playKey);
      setStatus(`持ち曲「${playTitle}」（キー ${playKey > 0 ? '+' : ''}${playKey || 0}）をセットしました。検索ボタンを押してオケを選んでください。`);
      history.replaceState(null, '', location.pathname + location.hash);
    }
  })();
  loadSinks(store.get('sink', ''));
  updateEnginePill();
  updateAbUI();
  sendToExt('status');
})();
