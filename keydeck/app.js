(() => {
  const $ = s => document.querySelector(s);
  // Chrome Web Store 公開後、ここにストア URL を貼るだけでボタンが自動で有効化されます
  const STORE_URL = '';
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
  // Extension-free tab capture state (getDisplayMedia)
  let tabStream = null, tabSource = null;
  // Optional extension bridge state (still supported transparently if installed)
  let extConnected = false, extActive = false;

  const getProtect = () => Number($('#protect').value);
  const getHq = () => $('#quality').value === 'hq';
  const getDb = () => Number($('#dbRange').value);
  const getSink = () => $('#sink').value || '';

  function setStatus(htmlOrText, isHtml = false) {
    if (isHtml) $('#statusBox').innerHTML = htmlOrText;
    else $('#statusBox').textContent = htmlOrText;
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  function updateEnginePill() {
    const pill = $('#enginePill'), btn = $('#tabCapBtn'), note = $('#extNote');
    const live = !!tabStream || extActive || isPlaying;
    pill.classList.toggle('live', live);
    if (tabStream) {
      pill.textContent = `● キー変更中 (${(ctx?.sampleRate || 48000) / 1000} kHz)`;
      btn.textContent = '■ キー変更を停止';
      btn.className = 'btn btn-live capture-cta';
    } else if (extActive) {
      pill.textContent = '● キー変更中（拡張連携）';
      btn.textContent = '■ キー変更を停止';
      btn.className = 'btn btn-live capture-cta';
    } else if (isPlaying) {
      pill.textContent = '● ローカル音源 再生中';
      btn.textContent = '▶ キー変更を開始';
      btn.className = 'btn btn-primary capture-cta';
    } else if (extConnected) {
      pill.textContent = '拡張連携 準備OK';
      btn.textContent = '▶ キー変更を開始（1クリック）';
      btn.className = 'btn btn-primary capture-cta';
    } else {
      pill.textContent = 'キー変更 停止中';
      btn.textContent = '▶ 拡張なしで試す（タブ共有）';
      btn.className = 'btn btn-primary capture-cta';
    }
    const isYt = mode === 'youtube';
    btn.classList.toggle('hidden', !isYt);
    if (note) {
      note.classList.toggle('hidden', !isYt);
      note.classList.toggle('ready', extConnected);
      if (extConnected) {
        note.innerHTML = '<strong>✓ KeyDeck 拡張機能と連携済み</strong><br>共有ダイアログなしで、上のボタンから 1 クリックで開始できます。';
      } else {
        const storeHref = STORE_URL || '#howToUse';
        const storeTarget = STORE_URL ? ' target="_blank" rel="noopener"' : '';
        note.innerHTML = `<strong>おすすめ：</strong>KeyDeck 拡張機能を入れると、毎回の「タブ共有」なしで <strong>1クリック即動作</strong> します。<br><a href="${storeHref}"${storeTarget}>${STORE_URL ? 'Chrome ウェブストアで追加（無料） →' : 'くわしい使い方・導入方法を見る ↓'}</a>`;
      }
    }
    $('#quality').disabled = !!tabStream || extActive;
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

  // ---- Extension-free Tab Audio Capture (getDisplayMedia + preferCurrentTab + suppressLocalAudioPlayback) ----
  function stopTabCapture() {
    if (tabSource) { try { tabSource.disconnect(); } catch {} tabSource = null; }
    if (tabStream) { tabStream.getTracks().forEach(t => t.stop()); tabStream = null; }
    updateEnginePill();
  }

  async function startTabCapture() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStatus('お使いのブラウザはタブ音声キャプチャに未対応です。Chrome / Edge / Brave をご利用ください。');
      return;
    }
    try {
      setStatus('共有ダイアログで「このタブ（gigtix.jp）」を選び、「共有」を押してください…');
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          suppressLocalAudioPlayback: true
        },
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        systemAudio: 'exclude'
      });
      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        stream.getTracks().forEach(t => t.stop());
        setStatus('音声が取得できませんでした。共有画面で「このタブの音声も共有する」をオンにして再度お試しください。');
        return;
      }
      stopTabCapture();
      await ensureEngine();
      if (ctx.state === 'suspended') await ctx.resume();
      tabStream = stream;
      tabSource = ctx.createMediaStreamSource(stream);
      tabSource.connect(workletNode);
      pushLocalParams();
      stream.getTracks().forEach(t => { t.onended = () => { if (tabStream === stream) { stopTabCapture(); setStatus('キー変更を停止しました。'); } }; });
      updateEnginePill();
      setStatus('キー変更を開始しました！このまま動画を再生・全画面表示して自由に移調できます。');
    } catch (e) {
      if (e.name === 'NotAllowedError') setStatus('共有がキャンセルされました。');
      else setStatus('開始できませんでした: ' + e.message);
    }
  }

  $('#tabCapBtn').onclick = () => {
    if (tabStream) { stopTabCapture(); setStatus('キー変更を停止しました。'); }
    else if (extActive) { sendToExt('stop'); setStatus('キー変更を停止しました。'); }
    else if (extConnected) { sendToExt('start'); setStatus('拡張機能でキー変更を開始しました！このまま自由にキー調整できます。'); }
    else startTabCapture();
  };

  if ($('#guideTryTabBtn')) {
    $('#guideTryTabBtn').onclick = () => {
      document.querySelector('.tab-btn[data-mode="youtube"]')?.click();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      startTabCapture();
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
    $('#storeLinkBtn').target = '_blank';
    $('#storeLinkBtn').rel = 'noopener';
    $('#storeLinkBtn').textContent = 'Chrome ウェブストアで追加（無料）';
    if ($('#storeSubNote')) $('#storeSubNote').textContent = 'Chrome / Edge / Brave 対応';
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
    if (!tabStream && !extActive) {
      setStatus(extConnected
        ? '動画を読み込みました。右の「▶ キー変更を開始（1クリック）」を押すと即スタートします。'
        : '動画を読み込みました。右の「▶ 拡張なしで試す（タブ共有）」を押すか、下の手順で拡張機能を追加してください。');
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
          ? '本日の無料検索上限に達しました。'
          : data.error === 'API_KEY_NOT_SET'
          ? 'サイト内検索の API キーが未設定です。'
          : '検索に失敗しました。';
        setStatus(`${reason} <a href="${ytUrl}" target="_blank" rel="noopener">YouTube で「${q.replace(/</g, '&lt;')}」を開く →</a>（URL をコピーして上の欄に貼ればすぐ再生できます）`, true);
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
      setStatus(`検索に接続できませんでした。<a href="${ytUrl}" target="_blank" rel="noopener">YouTube で検索する →</a>`, true);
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
      extActive = !!(e.data.res && e.data.res.tab !== null && e.data.res.tab !== undefined);
      updateEnginePill();
    }
  });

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
      else { stopTabCapture(); }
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
