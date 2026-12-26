// GigTix shared Dark / Light theme manager (with View Transitions wipe when supported)
(() => {
  const KEY = 'gigtix_theme_v1';
  const root = document.documentElement;

  function getSavedTheme() {
    try {
      const v = localStorage.getItem(KEY);
      if (v === 'light' || v === 'dark') return v;
    } catch {}
    return 'dark';
  }

  function applyTheme(mode) {
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    try { localStorage.setItem(KEY, mode); } catch {}
    const btn = document.getElementById('gigtixThemeBtn');
    if (btn) updateBtn(btn, mode);
    const mobTheme = document.getElementById('gigtixMobThemeBtn');
    if (mobTheme) updateMobThemeBtn(mobTheme, mode);
  }

  // Apply immediately before first paint to prevent flash
  applyTheme(getSavedTheme());

  // Inject shared light-mode CSS tokens & theme button styles once
  const style = document.createElement('style');
  style.id = 'gigtix-theme-style';
  style.textContent = `
    .gigtix-theme-btn {
      width: 34px; height: 34px; border-radius: 999px;
      border: 1px solid var(--border, #2a2a2a);
      background: var(--surface2, var(--surface, #181818));
      color: var(--text, #f1f1f1);
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; flex-shrink: 0; margin-left: 10px;
      transition: background .15s, border-color .15s, transform .1s ease;
    }
    .gigtix-theme-btn:hover, .gigtix-mob-btn:hover { border-color: var(--accent, var(--amber, #3ea6ff)); }
    .gigtix-theme-btn:active, .gigtix-mob-btn:active { transform: scale(0.92); }
    .gigtix-theme-btn svg, .gigtix-mob-btn svg { width: 16px; height: 16px; display: block; }

    /* Mobile-only compact navigation menu */
    .gigtix-mob-btn {
      display: none;
      width: 34px; height: 34px; border-radius: 999px;
      border: 1px solid var(--border, #2a2a2a);
      background: var(--surface2, var(--surface, #181818));
      color: var(--text, #f1f1f1);
      align-items: center; justify-content: center;
      cursor: pointer; flex-shrink: 0; margin-left: 8px;
      transition: background .15s, border-color .15s, transform .1s ease;
    }
    .gigtix-mob-drawer {
      position: fixed; top: 62px; right: 12px; z-index: 1100;
      width: 210px; padding: 6px;
      background: #1b1e26; border: 1px solid #323846; border-radius: 14px;
      box-shadow: 0 18px 44px rgba(0,0,0,0.58);
      display: flex; flex-direction: column; gap: 2px;
      transform-origin: top right;
      animation: gigtixMobPop .16s cubic-bezier(.2,.9,.3,1);
    }
    .gigtix-mob-drawer.hidden { display: none !important; }
    .gigtix-mob-drawer a {
      padding: 10px 12px; border-radius: 9px; text-decoration: none;
      font-size: 13.5px; font-weight: 600; color: var(--text, #f1f1f1);
      display: flex; align-items: center; justify-content: space-between;
      transition: background .12s;
    }
    .gigtix-mob-drawer a:hover { background: rgba(255,255,255,0.08); }
    .gigtix-mob-drawer a.active {
      background: rgba(62,166,255,0.14); color: var(--accent, #3ea6ff);
    }
    html[data-theme="light"] .gigtix-mob-drawer {
      background: #ffffff; border-color: #cbd5e1;
      box-shadow: 0 16px 40px rgba(15,23,42,0.16);
    }
    html[data-theme="light"] .gigtix-mob-drawer a { color: #0f172a; }
    html[data-theme="light"] .gigtix-mob-drawer a:hover { background: #f1f5f9; }
    html[data-theme="light"] .gigtix-mob-drawer a.active { background: #eff6ff; color: #1d4ed8; }
    @keyframes gigtixMobPop {
      from { opacity: 0; transform: scale(0.94) translateY(-4px); }
      to   { opacity: 1; transform: scale(1) translateY(0); }
    }
    .gigtix-mob-sep { height: 1px; background: var(--border, #2a2a2a); margin: 4px 6px; }
    .gigtix-mob-theme {
      width: 100%; padding: 10px 12px; border: 0; border-radius: 9px;
      background: transparent; color: var(--text, #f1f1f1);
      font: 600 13px inherit; cursor: pointer; text-align: left;
      display: flex; align-items: center; gap: 8px; transition: background .12s;
    }
    .gigtix-mob-theme:hover { background: rgba(255,255,255,0.08); }
    .gigtix-mob-theme svg { width: 15px; height: 15px; flex-shrink: 0; }
    html[data-theme="light"] .gigtix-mob-sep { background: #e2e8f0; }
    html[data-theme="light"] .gigtix-mob-theme { color: #0f172a; }
    html[data-theme="light"] .gigtix-mob-theme:hover { background: #f1f5f9; }
    @media (max-width: 768px) {
      .gigtix-mob-btn { display: inline-flex; }
      .gigtix-theme-btn { display: none !important; }
      header .nav-links, header .top-nav, nav .nav-links { display: none !important; }
    }

    html[data-theme="light"] {
      --bg: #f4f6fa;
      --black: #f4f6fa;
      --white: #0f172a;
      --surface: #ffffff;
      --surface2: #eef2f7;
      --surface3: #e2e8f0;
      --card: #ffffff;
      --border: #d8e0ec;
      --border-hi: #c4cfdf;
      --text: #0f172a;
      --muted: #526075;
      --accent: #2563eb;
      --amber: #2563eb;
      --amber2: #1d4ed8;
    }
    html[data-theme="light"] * { scrollbar-color: #cbd5e1 transparent; }
    html[data-theme="light"] *::-webkit-scrollbar-thumb { background: #cbd5e1; }
    html[data-theme="light"] *::-webkit-scrollbar-thumb:hover { background: #94a3b8; }

    html[data-theme="light"] body:not(.has-custom-theme) {
      background: #f4f6fa;
      color: #0f172a;
    }
    html[data-theme="light"] nav,
    html[data-theme="light"] header.topbar,
    html[data-theme="light"] header {
      background: rgba(255,255,255,0.94) !important;
      border-bottom-color: #d8e0ec !important;
    }
    html[data-theme="light"] .nav-cta,
    html[data-theme="light"] .btn-primary,
    html[data-theme="light"] .tab-btn.active {
      background: #0f172a !important;
      color: #ffffff !important;
    }
    html[data-theme="light"] .btn-primary:hover:not(:disabled),
    html[data-theme="light"] .nav-cta:hover { background: #1e293b !important; }
    html[data-theme="light"] .btn-ghost,
    html[data-theme="light"] .help-btn,
    html[data-theme="light"] .tool-chip,
    html[data-theme="light"] .tag-chip,
    html[data-theme="light"] .swatch-btn {
      background: #ffffff;
      border-color: #cbd5e1;
      color: #334155;
    }
    html[data-theme="light"] .btn-ghost:hover,
    html[data-theme="light"] .help-btn:hover,
    html[data-theme="light"] .tool-chip:hover,
    html[data-theme="light"] .tag-chip:hover { background: #eef2f7; color: #0f172a; border-color: #94a3b8; }
    html[data-theme="light"] .tool-chip.accent,
    html[data-theme="light"] .tag-chip.active,
    html[data-theme="light"] .swatch-btn.active {
      background: #eff6ff; border-color: #2563eb; color: #1d4ed8;
    }
    html[data-theme="light"] .btn-accent,
    html[data-theme="light"] .ext-dl-inline {
      background: #2563eb !important;
      border-color: #2563eb !important;
      color: #ffffff !important;
    }
    html[data-theme="light"] .btn-accent:hover:not(:disabled),
    html[data-theme="light"] .ext-dl-inline:hover { background: #1d4ed8 !important; }
    html[data-theme="light"] .btn-danger {
      background: #fef2f2; border-color: #fecaca; color: #dc2626;
    }
    html[data-theme="light"] .btn-danger:hover:not(:disabled) { background: #fee2e2; }

    /* Sections & Cards */
    html[data-theme="light"] #notes,
    html[data-theme="light"] #changelog,
    html[data-theme="light"] footer,
    html[data-theme="light"] .site-footer {
      background: #edf1f7;
      border-color: #d8e0ec;
    }
    html[data-theme="light"] .tool-visual {
      background: linear-gradient(135deg, #eef2f9 0%, #e3eaf5 100%);
    }
    html[data-theme="light"] .slide-mockup {
      background: #0f172a; color: #f8fafc; border-color: #cbd5e1;
      box-shadow: 0 10px 28px rgba(15,23,42,0.14);
    }
    html[data-theme="light"] .hero::before {
      background: radial-gradient(ellipse 70% 45% at 50% 0%, rgba(37,99,235,0.07) 0%, transparent 70%);
    }
    html[data-theme="light"] .panel,
    html[data-theme="light"] .card,
    html[data-theme="light"] .guide-card,
    html[data-theme="light"] .faq-list details,
    html[data-theme="light"] .form-card,
    html[data-theme="light"] .info-card,
    html[data-theme="light"] .changelog-item,
    html[data-theme="light"] .note-card,
    html[data-theme="light"] .block-card,
    html[data-theme="light"] .affiliate-card {
      background: #ffffff;
      border-color: #d8e0ec;
      box-shadow: 0 1px 3px rgba(15,23,42,0.04);
    }
    html[data-theme="light"] .block-header {
      background: #f8fafc;
      border-bottom-color: #e2e8f0;
    }

    /* KeyDeck specific controls */
    html[data-theme="light"] .engine-pill {
      background: #e2e8f0; color: #475569;
    }
    html[data-theme="light"] .engine-pill.live {
      background: #dcfce7; color: #15803d;
    }
    html[data-theme="light"] .key-box {
      background: #f1f5f9; border-color: #cbd5e1;
    }
    html[data-theme="light"] .key-step {
      background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1;
    }
    html[data-theme="light"] .key-step:hover:not(:disabled) { background: #e2e8f0; }
    html[data-theme="light"] .presets button,
    html[data-theme="light"] .speed-presets button,
    html[data-theme="light"] .ab-row button {
      background: #ffffff; border: 1px solid #cbd5e1; color: #334155;
    }
    html[data-theme="light"] .presets button:hover,
    html[data-theme="light"] .speed-presets button:hover,
    html[data-theme="light"] .ab-row button:hover { background: #eef2f7; color: #0f172a; }
    html[data-theme="light"] .speed-presets button.active,
    html[data-theme="light"] .ab-row button.active {
      background: #dbeafe; border-color: #2563eb; color: #1d4ed8;
    }
    html[data-theme="light"] .set-act {
      background: #f1f5f9; border-color: #cbd5e1; color: #475569;
    }
    html[data-theme="light"] .set-act.has-url {
      background: #eff6ff; border-color: #93c5fd; color: #1d4ed8;
    }
    html[data-theme="light"] .set-item.playing {
      background: #eff6ff; border-color: #2563eb;
    }
    html[data-theme="light"] .copy-chip {
      background: #eff6ff; border-color: #93c5fd; color: #1d4ed8;
    }
    html[data-theme="light"] .copy-chip:hover { background: #dbeafe; border-color: #2563eb; }
    html[data-theme="light"] .copy-chip.copied {
      background: #dcfce7; border-color: #86efac; color: #15803d;
    }
    html[data-theme="light"] .yt-time { color: #475569; }
    html[data-theme="light"] .yt-track { background: #cbd5e1; }
    html[data-theme="light"] .ext-update-banner {
      background: #fffbeb; border-color: #fcd34d; color: #92400e;
    }
    html[data-theme="light"] .setlist-hit-banner {
      background: #ecfdf5; border-color: #86efac; color: #065f46;
    }
    html[data-theme="light"] .setlist-hit-item {
      background: #ffffff; border-color: #bbf7d0; color: #0f172a;
    }
    html[data-theme="light"] .rights-box,
    html[data-theme="light"] .rights-notice,
    html[data-theme="light"] .rights-notice-box,
    html[data-theme="light"] .guide-safe {
      background: #eef2f7; border-color: #cbd5e1; color: #475569;
    }

    /* Repertoire & Inputs */
    html[data-theme="light"] .song-row,
    html[data-theme="light"] .set-item,
    html[data-theme="light"] .status,
    html[data-theme="light"] .status-note,
    html[data-theme="light"] .poll-bar-item,
    html[data-theme="light"] .theme-details,
    html[data-theme="light"] .color-row,
    html[data-theme="light"] .bg-dropzone,
    html[data-theme="light"] .dropzone,
    html[data-theme="light"] .url-bar input,
    html[data-theme="light"] .search-row input,
    html[data-theme="light"] .setlist-search-row input,
    html[data-theme="light"] .field input,
    html[data-theme="light"] .field select,
    html[data-theme="light"] .poll-url-box input,
    html[data-theme="light"] input[type="text"],
    html[data-theme="light"] input[type="email"],
    html[data-theme="light"] textarea,
    html[data-theme="light"] select {
      background: #f8fafc;
      border-color: #cbd5e1;
      color: #0f172a;
    }
    html[data-theme="light"] .song-row:hover,
    html[data-theme="light"] .set-item:hover {
      background: #f1f5f9;
      border-color: #94a3b8;
    }
    html[data-theme="light"] .song-row.selected {
      background: #eff6ff; border-color: #2563eb;
    }
    html[data-theme="light"] .random-banner {
      background: #eff6ff; border-color: #93c5fd;
    }
    html[data-theme="light"] .random-banner strong { color: #0f172a; }
    html[data-theme="light"] .random-banner small { color: #334155; }
    html[data-theme="light"] .poll-bar-track { background: #e2e8f0; }
    html[data-theme="light"] .toggle-slider { background: #cbd5e1; border-color: #94a3b8; }
    html[data-theme="light"] .autosave-badge {
      background: #dcfce7; border-color: #86efac; color: #15803d;
    }
    html[data-theme="light"] .skeleton-card,
    html[data-theme="light"] .sr-skeleton,
    html[data-theme="light"] .note-skeleton {
      background: linear-gradient(90deg, #e2e8f0 25%, #f1f5f9 50%, #e2e8f0 75%);
      background-size: 200% 100%;
    }
    html[data-theme="light"] .ext-note,
    html[data-theme="light"] .guide-card.recommended {
      background: #eff6ff;
      border-color: #bfdbfe;
      color: #1e3a8a;
    }
    html[data-theme="light"] .ext-note.ready {
      background: #ecfdf5;
      border-color: #a7f3d0;
      color: #065f46;
    }
    html[data-theme="light"] .mobile-notice {
      background: #eff6ff;
      border-color: #bfdbfe;
      color: #1e3a8a;
    }
    html[data-theme="light"] .mobile-notice strong { color: #0f172a; }
    html[data-theme="light"] .menu-dropdown,
    html[data-theme="light"] .tour-popover {
      background: #ffffff;
      border-color: #cbd5e1;
      color: #0f172a;
      box-shadow: 0 16px 40px rgba(15,23,42,0.16);
    }
    html[data-theme="light"] .tour-body { color: #475569; }
    html[data-theme="light"] .menu-item:hover { background: #f1f5f9; }
    html[data-theme="light"] .toast-bar {
      background: rgba(15, 23, 42, 0.92);
      color: #ffffff;
    }
    html[data-theme="light"] .mini-tag {
      background: #e2e8f0;
      color: #334155;
    }
    html[data-theme="light"] .cf-btn {
      background: #ffffff;
      color: #0f172a;
      border-color: #cbd5e1;
    }
    html[data-theme="light"] .cf-btn:hover { background: #eff6ff; border-color: #2563eb; }
    html[data-theme="light"] .note-card.pos-center {
      box-shadow: 0 18px 42px rgba(15,23,42,0.14);
    }

    ::view-transition-old(root),
    ::view-transition-new(root) {
      animation-duration: 0.32s;
      animation-timing-function: cubic-bezier(.22, 1, .36, 1);
    }
  `;
  document.head.append(style);

  const SUN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
  const MOON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const MENU_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  const CLOSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6l-12 12"/></svg>';

  function updateBtn(btn, mode) {
    const isLight = mode === 'light';
    btn.innerHTML = isLight ? MOON_SVG : SUN_SVG;
    btn.title = isLight ? 'ダークモードに切替' : 'ライトモードに切替';
    btn.setAttribute('aria-label', btn.title);
  }

  function updateMobThemeBtn(btn, mode) {
    const isLight = mode === 'light';
    btn.innerHTML = (isLight ? MOON_SVG : SUN_SVG) + '<span>' + (isLight ? 'ダークモードに切替' : 'ライトモードに切替') + '</span>';
  }

  function toggleTheme() {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    if (typeof document.startViewTransition === 'function') {
      document.startViewTransition(() => applyTheme(next));
    } else {
      applyTheme(next);
    }
  }

  function mountMobileMenu(host) {
    if (document.getElementById('gigtixMobBtn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'gigtixMobBtn';
    btn.className = 'gigtix-mob-btn';
    btn.innerHTML = MENU_SVG;
    btn.setAttribute('aria-label', 'メニューを開く');
    btn.setAttribute('aria-expanded', 'false');

    const drawer = document.createElement('div');
    drawer.id = 'gigtixMobDrawer';
    drawer.className = 'gigtix-mob-drawer hidden';
    const path = location.pathname.replace(/\/index\.html$/, '/');
    const items = [
      { label: 'GigTix トップ', href: '/', match: p => p === '/' || p === '/index.html' },
      { label: 'KeyDeck', href: '/keydeck', match: p => p.startsWith('/keydeck') },
      { label: 'UtaDeck', href: '/repertoire', match: p => p.startsWith('/repertoire') },
      { label: 'LyricDeck', href: '/lyrics-to-slides', match: p => p.startsWith('/lyrics-to-slides') },
      { label: 'お問い合わせ', href: '/contact.html', match: p => p.startsWith('/contact') }
    ];
    items.forEach(it => {
      const a = document.createElement('a');
      a.href = it.href;
      a.textContent = it.label;
      if (it.match(path)) a.classList.add('active');
      drawer.append(a);
    });

    const sep = document.createElement('div');
    sep.className = 'gigtix-mob-sep';
    const mobThemeBtn = document.createElement('button');
    mobThemeBtn.type = 'button';
    mobThemeBtn.id = 'gigtixMobThemeBtn';
    mobThemeBtn.className = 'gigtix-mob-theme';
    updateMobThemeBtn(mobThemeBtn, root.dataset.theme || 'dark');
    mobThemeBtn.onclick = () => toggleTheme();
    drawer.append(sep, mobThemeBtn);

    const closeDrawer = () => {
      drawer.classList.add('hidden');
      btn.innerHTML = MENU_SVG;
      btn.setAttribute('aria-expanded', 'false');
    };
    btn.onclick = e => {
      e.stopPropagation();
      const willOpen = drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden', !willOpen);
      btn.innerHTML = willOpen ? CLOSE_SVG : MENU_SVG;
      btn.setAttribute('aria-expanded', String(willOpen));
    };
    document.addEventListener('click', e => {
      if (!drawer.classList.contains('hidden') && !drawer.contains(e.target) && e.target !== btn) closeDrawer();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

    host.append(btn);
    document.body.append(drawer);
  }

  function mountButton() {
    if (document.getElementById('gigtixThemeBtn')) return;
    const host = document.querySelector('header.topbar, header, nav');
    if (!host) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'gigtixThemeBtn';
    btn.className = 'gigtix-theme-btn';
    updateBtn(btn, root.dataset.theme || 'dark');
    btn.onclick = toggleTheme;
    host.append(btn);
    mountMobileMenu(host);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountButton);
  } else {
    mountButton();
  }
})();
