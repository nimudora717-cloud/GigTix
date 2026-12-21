(() => {
  const $ = s => document.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('kd_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('kd_' + k, JSON.stringify(v)); } catch {} }
  };

  let mode = 'youtube';
  let key = 0;
  let currentTrackKey = '';
  let ctx = null, workletNode = null, sourceNode = null, audioBuffer = null;
  let isPlaying = false, startAt = 0, offsetSec = 0, rafId = 0, workletHq = null;
  let extConnected = false;

  const getProtect = () => Number($('#protect').value);
  const getHq = () => $('#quality').value === 'hq';
  const getDb = () => Number($('#dbRange').value);
  const getSink = () => $('#sink').value || '';

  function setStatus(msg) { $('#statusBox').textContent = msg; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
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

  // ---- Local AudioWorklet Engine ----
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
    try { await ctx.setSinkId(getSink()); } catch {}
  }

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
        isPlaying = false; offsetSec = 0; $('#playBtn').textContent = '▶ 再生'; updateSeekUI();
      }
    };
    tickSeek();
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

  // ---- YouTube Player (native controls for 100% synced UI auto-hide) ----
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

  function loadYoutubeVideo(urlOrId, savedKey) {
    const id = extractYtId(urlOrId);
    if (!id) { setStatus('有効な YouTube URL を入力してください。'); return; }
    currentTrackKey = 'yt:' + id;
    mountYtPlayer(id);
    key = typeof savedKey === 'number' ? savedKey : store.get('key_' + currentTrackKey, 0);
    drawControls();
    sendToExt('set');
    setStatus('読み込みました。YouTube プレイヤーから再生・全画面操作できます。');
  }

  function renderSetlist() {
    const list = store.get('setlist', []), box = $('#setlist');
    if (!list.length) {
      box.innerHTML = '<div style="font-size:12px;color:var(--muted)">URL を入れて「＋ 保存」すると曲ごとのキーを記憶できます。</div>';
      return;
    }
    box.innerHTML = '';
    list.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'set-item';
      row.innerHTML = `<span class="title"></span><span class="set-key">${item.key > 0 ? '+' : ''}${item.key}</span><button class="set-del" title="削除">×</button>`;
      row.querySelector('.title').textContent = item.title;
      row.querySelector('.title').onclick = () => { $('#ytUrl').value = item.url; loadYoutubeVideo(item.url, item.key); };
      row.querySelector('.set-del').onclick = () => { list.splice(idx, 1); store.set('setlist', list); renderSetlist(); };
      box.append(row);
    });
  }

  $('#ytLoad').onclick = () => loadYoutubeVideo($('#ytUrl').value);
  $('#ytUrl').addEventListener('keydown', e => { if (e.key === 'Enter') loadYoutubeVideo($('#ytUrl').value); });
  $('#ytAdd').onclick = () => {
    const url = $('#ytUrl').value.trim(), id = extractYtId(url);
    if (!id) { setStatus('保存する YouTube URL を入力してください。'); return; }
    const title = prompt('セットリストに表示する曲名', 'YouTube ' + id);
    if (!title) return;
    const list = store.get('setlist', []);
    list.push({ title, url, id, key });
    store.set('setlist', list);
    renderSetlist();
  };

  // ---- Automatic Extension Bridge ----
  function sendToExt(type) {
    window.postMessage({
      source: 'keydeck-page', type, key, db: getDb(), hq: getHq(), protect: getProtect(), sinkId: getSink()
    }, '*');
  }

  function updateExtUI(res) {
    extConnected = true;
    const active = res && res.tab !== null && res.tab !== undefined;
    const badge = $('#extBadge');
    badge.classList.add('ok');
    badge.textContent = active ? '● 拡張連携中' : '● 拡張接続済み';
    $('#extTitle').textContent = active
      ? 'KeyDeck 拡張と連携して音声処理中です'
      : 'KeyDeck 拡張を自動検出しました';
    $('#extDesc').textContent = active
      ? '右のパネルからキー・音量・出力先をリアルタイムに操作できます。'
      : 'ツールバーの KeyDeck 拡張アイコンから「このタブで開始」を 1 回押すと音声に反映されます。';
  }

  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== 'keydeck-ext') return;
    if (e.data.type === 'ready') { updateExtUI(null); sendToExt('status'); }
    else if (e.data.type === 'reply') updateExtUI(e.data.res);
  });

  // ---- Shared Controls ----
  function onParamChange(newKey) {
    key = Math.max(-12, Math.min(12, newKey));
    if (currentTrackKey) store.set('key_' + currentTrackKey, key);
    store.set('db', getDb()); store.set('protect', getProtect()); store.set('hq', getHq()); store.set('sink', getSink());
    drawControls();
    pushLocalParams();
    if (mode === 'youtube' && extConnected) sendToExt('set');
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
  $('#sink').onchange = async () => { onParamChange(key); await applyLocalSink(); };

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
    };
  });

  $('#dbRange').value = store.get('db', -3);
  $('#protect').value = String(store.get('protect', 2));
  $('#quality').value = store.get('hq', true) ? 'hq' : 'live';
  drawControls();
  renderSetlist();
  loadSinks(store.get('sink', ''));
  sendToExt('status');
})();
