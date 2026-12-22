(() => {
  const $ = s => document.querySelector(s);
  // Chrome Web Store 公開後、ここにストア URL を貼るだけでボタンが自動で有効化されます
  const STORE_URL = '';
  const ZIP_URL = './KeyDeck-v0.13.1.zip';
  const ZIP_NAME = 'KeyDeck-v0.13.1.zip';
  const store = {
    get(k, d) { try { const v = localStorage.getItem('kd_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('kd_' + k, JSON.stringify(v)); } catch {} }
  };

  let mode = 'youtube';
  let key = 0;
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

  function setStatus(text) {
    $('#statusBox').textContent = text;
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
    if (workletNode) workletNode.port.postMessage({ key, db: getDb(), protect: getProtect() });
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

  function stopPlayback(resetPos) {
    if (sourceNode) {
      sourceNode.onended = null;
      try { sourceNode.stop(); } catch {}
      try { sourceNode.disconnect(); } catch {}
      sourceNode = null;
    }
    if (isPlaying && ctx) offsetSec = Math.min(audioBuffer?.duration || 0, ctx.currentTime - startAt);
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
    sourceNode.loop = $('#loopChk').checked;
    sourceNode.connect(workletNode);
    startAt = ctx.currentTime - offsetSec;
    sourceNode.start(0, offsetSec);
    isPlaying = true;
    $('#playBtn').textContent = '❚❚ 一時停止';
    sourceNode.onended = () => {
      if (isPlaying && !$('#loopChk').checked) {
        isPlaying = false; offsetSec = 0; $('#playBtn').textContent = '▶ 再生'; updateSeekUI(); updateEnginePill();
      }
    };
    tickSeek();
    updateEnginePill();
  }

  function updateSeekUI() {
    if (!audioBuffer) return;
    const dur = audioBuffer.duration || 1;
    const cur = isPlaying && ctx ? (ctx.currentTime - startAt) % dur : offsetSec;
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

  function extractYtId(input) {
    const s = (input || '').trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
    try {
      const u = new URL(s);
      if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0];
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const m = u.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    } catch {}
    return '';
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
      playerVars: { controls: 1, fs: 1, rel: 0, modestbranding: 1, playsinline: 1 }
    });
  }

  function loadYoutubeVideo(urlOrId, savedKey, title = '') {
    const id = extractYtId(urlOrId);
    if (!id) { setStatus('有効な YouTube URL を入力してください。'); return; }
    currentTrackKey = 'yt:' + id;
    currentYtUrl = `https://www.youtube.com/watch?v=${id}`;
    currentYtTitle = title || currentYtTitle || ('YouTube ' + id);
    mountYtPlayer(id);
    key = typeof savedKey === 'number' ? savedKey : store.get('key_' + currentTrackKey, 0);
    drawControls();
    pushLocalParams();
    if (extActive) sendToExt('set');
    if (!extActive) {
      setStatus(extConnected
        ? '動画を読み込みました。ブラウザ右上の KeyDeck 拡張アイコン →「開始」を押すとキー変更が有効になります。'
        : '動画を読み込みました。YouTube のキー変更を行うには、下の手順から KeyDeck 拡張機能を追加してください。');
    } else {
      setStatus(`再生準備完了: ${currentYtTitle}`);
    }
  }

  async function runSearchOrLoad() {
    const q = ($('#ytQuery').value || '').trim();
    if (!q) return;
    const directId = extractYtId(q);
    if (directId) {
      $('#searchResults').classList.add('hidden');
      currentYtTitle = '';
      loadYoutubeVideo(directId);
      return;
    }
    const box = $('#searchResults');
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
    if (!list.length) {
      box.innerHTML = '<div style="font-size:12px;color:var(--muted)">動画を選んで「＋ 保存」すると曲ごとのキーを記憶できます。</div>';
      return;
    }
    box.innerHTML = '';
    list.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'set-item';
      row.innerHTML = `<span class="title"></span><span class="set-key">${item.key > 0 ? '+' : ''}${item.key}</span><button class="set-del" title="削除">×</button>`;
      row.querySelector('.title').textContent = item.title;
      row.querySelector('.title').onclick = () => {
        $('#ytQuery').value = item.url;
        loadYoutubeVideo(item.url, item.key, item.title);
      };
      row.querySelector('.set-del').onclick = () => { list.splice(idx, 1); store.set('setlist', list); renderSetlist(); };
      box.append(row);
    });
  }

  $('#ytGo').onclick = runSearchOrLoad;
  $('#ytQuery').addEventListener('keydown', e => { if (e.key === 'Enter') runSearchOrLoad(); });
  $('#ytAdd').onclick = () => {
    const url = currentYtUrl || $('#ytQuery').value.trim(), id = extractYtId(url);
    if (!id) { setStatus('保存する動画を選択するか、YouTube URL を入力してください。'); return; }
    const title = prompt('セットリストに表示する曲名', currentYtTitle || ('YouTube ' + id));
    if (!title) return;
    const list = store.get('setlist', []);
    list.push({ title, url: `https://www.youtube.com/watch?v=${id}`, id, key });
    store.set('setlist', list);
    renderSetlist();
  };

  // ---- Optional Extension Bridge (works seamlessly if KeyDeck13 is installed) ----
  function sendToExt(type) {
    window.postMessage({
      source: 'keydeck-page', type, key, db: getDb(), hq: getHq(), protect: getProtect(), sinkId: getSink()
    }, '*');
  }
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== 'keydeck-ext') return;
    if (e.data.type === 'ready') { extConnected = true; sendToExt('status'); updateEnginePill(); }
    else if (e.data.type === 'reply') {
      extConnected = true;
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
    store.set('db', getDb()); store.set('protect', getProtect()); store.set('hq', getHq()); store.set('sink', getSink());
    drawControls();
    pushLocalParams();
    if (mode === 'youtube' && extActive) sendToExt('set');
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

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.onclick = () => {
      mode = btn.dataset.mode;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      $('#paneLocal').classList.toggle('hidden', mode !== 'local');
      $('#paneYoutube').classList.toggle('hidden', mode !== 'youtube');
      if (mode === 'youtube') { stopPlayback(false); sendToExt('status'); }
      updateEnginePill();
    };
  });

  $('#dbRange').value = store.get('db', -3);
  $('#protect').value = String(store.get('protect', 2));
  $('#quality').value = store.get('hq', true) ? 'hq' : 'live';
  drawControls();
  renderSetlist();
  loadSinks(store.get('sink', ''));
  updateEnginePill();
  sendToExt('status');
})();
