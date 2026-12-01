'use strict';
(function () {
  const host = window.chrome && window.chrome.webview;
  const send = msg => { if (host) host.postMessage(JSON.stringify(msg)); };
  const $ = id => document.getElementById(id);

  function esc(val) {
    return String(val ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function safeKey(val) { return String(val ?? '').replace(/[^a-zA-Z0-9_-]/g, ''); }
  function safeThumbCss(val) {
    const raw = String(val || '#ccc');
    return /["<>\\;]|javascript:|expression\s*\(/i.test(raw) ? '#cccccc' : raw;
  }

  const state = {
    tab: 'default',
    builtIn: [],
    custom: [],
    theme: 'beach',
    params: {},
    hostState: {
      wallpaperDisabled: false,
      gamingMode: true,
      randomMode: false,
      randomIntervalMin: 60,
      randomSelected: [],
      multiMonitor: true,
      crossScreen: true,
      secondaryScale: 100,
      lowPowerMode: false,
      pauseOnMaximized: true,
      avoidWidgets: true,
      uiTheme: 'auto'
    },
    screen: { w: 1920, h: 1080, monitors: 1 },
    icons: null,
    hasPickedMedia: false
  };

  function allThemes() { return state.builtIn.concat(state.custom); }
  function themeById(id) { return allThemes().find(t => t.id === id); }

  function applyUiTheme() {
    const pref = state.hostState.uiTheme || 'auto';
    const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyUiTheme);

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function defaultsOf(th) {
    const d = { brightness: 100 };
    if (th && th.adaptive) d.adaptive = 1;
    if (th && th.builderConfig && typeof th.builderConfig === 'object') {
      Object.assign(d, th.builderConfig);
    }
    if (th && Array.isArray(th.groups)) {
      for (const g of th.groups) {
        for (const p of (g.params || [])) d[p.key] = p.default;
      }
    }
    return d;
  }

  function valuesOf(th) {
    return Object.assign(defaultsOf(th), (th && state.params[th.id]) || {});
  }

  function fmtVal(p, v) {
    if (Array.isArray(p.options)) return String(p.options[v] ?? '');
    if (p.format === 'times') return '×' + Number(v).toFixed(2);
    if (p.format === 'percent') return Math.round(Number(v) * 100) + '%';
    const num = Number.isInteger(p.step) ? String(Math.round(Number(v))) : Number(v).toFixed(2);
    return p.unit ? (num + ' ' + p.unit) : num;
  }

  function isRandomIncluded(id) {
    const sel = state.hostState.randomSelected || [];
    return sel.length === 0 || sel.includes(id);
  }

  function toggleRandomSelection(id) {
    const readyIds = allThemes().filter(t => t.status === 'ready').map(t => t.id);
    let cur = (state.hostState.randomSelected && state.hostState.randomSelected.length)
      ? state.hostState.randomSelected.slice()
      : readyIds.slice();
    if (cur.includes(id)) {
      if (cur.length <= 1) { showToast('Оставьте хотя бы одну тему для случайного режима'); return; }
      cur = cur.filter(x => x !== id);
    } else {
      cur.push(id);
    }
    state.hostState.randomSelected = cur;
    send({ t: 'updateHostState', randomSelected: cur });
    renderGrid();
  }

  function renderToolbarAndHeader() {
    const hs = state.hostState;
    $('gamingMode').checked = !!hs.gamingMode;
    $('randomMode').checked = !!hs.randomMode;
    $('randomInterval').disabled = !hs.randomMode;
    $('randomInterval').value = String(hs.randomIntervalMin || 60);
    $('wallpaperToggle').textContent = hs.wallpaperDisabled ? 'Включить обои' : 'Отключить обои';

    $('multiMonitor').checked = !!hs.multiMonitor;
    $('crossScreen').checked = !!hs.crossScreen;
    $('secondaryScale').value = String(hs.secondaryScale || 100);
    $('lowPowerMode').checked = !!hs.lowPowerMode;
    $('pauseOnMaximized').checked = !!hs.pauseOnMaximized;
    $('avoidWidgets').checked = !!hs.avoidWidgets;
    $('uiTheme').value = hs.uiTheme || 'auto';
    applyUiTheme();
  }

  function renderTabs() {
    document.querySelectorAll('.subtab').forEach(btn => {
      btn.classList.toggle('on', btn.dataset.tab === state.tab);
    });
    const isSettings = state.tab === 'settings';
    $('themeToolbar').hidden = isSettings;
    $('themeGrid').hidden = isSettings;
    $('settingsPane').hidden = !isSettings;
    if (!isSettings) renderGrid();
  }

  function renderGrid() {
    const grid = $('themeGrid');
    if (state.tab === 'custom') {
      let html = `
        <div class="card-slot">
          <div style="height:22px"></div>
          <button class="action-card" id="actCreateBuilder" type="button">
            <div class="icon-circle">+</div>
            <div><b>Новая тема</b><span>Конструктор за 30 секунд: ваше фото или видео + островки вокруг значков + погода</span></div>
          </button>
        </div>
        <div class="card-slot">
          <div style="height:22px"></div>
          <button class="action-card" id="actImportZip" type="button">
            <div class="icon-circle">↓</div>
            <div><b>Импорт локальной темы</b><span>Загрузить .zip архив или .html файл темы (совместимо с deskland.json)</span></div>
          </button>
        </div>
        <div class="card-slot">
          <div style="height:22px"></div>
          <button class="action-card" id="actImportFolder" type="button">
            <div class="icon-circle">📂</div>
            <div><b>Импорт папки с темой</b><span>Подключить рабочую папку вашей темы с быстрой перезагрузкой файлов</span></div>
          </button>
        </div>`;
      for (const th of state.custom) html += renderThemeCard(th, true);
      grid.innerHTML = html;
      return;
    }

    const list = state.builtIn.filter(t => (t.tab || 'default') === state.tab);
    grid.innerHTML = list.map(th => renderThemeCard(th, false)).join('');
  }

  function renderThemeCard(th, isCustom) {
    const ready = th.status === 'ready';
    const on = th.id === state.theme;
    const inc = ready && isRandomIncluded(th.id);
    const rndDisabled = !ready || !state.hostState.randomMode;
    const sid = esc(th.id);
    const sname = esc(th.name);
    const sthumb = esc(safeThumbCss(th.thumb));
    return `
      <div class="card-slot">
        <button class="rnd-check${inc ? ' included' : ''}" type="button" data-rnd="${sid}" ${rndDisabled ? 'disabled' : ''} title="${state.hostState.randomMode ? 'Участвует в случайном режиме' : 'Включите случайный режим, чтобы выбирать темы'}">✓</button>
        <div class="theme-card${on ? ' on' : ''}${ready ? '' : ' soon'}" data-id="${sid}" data-ready="${ready}" role="button" tabindex="0">
          <div class="title-row">
            <span class="t-name">${sname}</span>
          </div>
          <div class="thumb" style="background:${sthumb}">
            ${!ready ? '<span class="soon-pill">Пакет 2</span>' : ''}
            ${isCustom ? `
              <div class="card-mini-actions">
                ${th.canReload ? `<button class="mini-btn" type="button" data-reload="${sid}" title="Перезагрузить файлы темы">↻</button>` : ''}
                <button class="mini-btn" type="button" data-del="${sid}" title="Удалить тему">✕</button>
              </div>` : ''}
          </div>
        </div>
      </div>`;
  }

  function previewUrlOf(th) {
    if (!th || !th.page) return 'flat.html?preview=1';
    const p = String(th.page);
    return p + (p.includes('?') ? '&preview=1' : '?preview=1');
  }

  function layoutPreview() {
    const frame = $('previewFrame');
    const box = $('previewBox');
    const stageW = $('stage').clientWidth || 320;
    const dpr = window.devicePixelRatio || 1;
    const sw = Math.round((state.screen.w || 1920) / dpr);
    const sh = Math.round((state.screen.h || 1080) / dpr);
    const k = Math.min(stageW / sw, 196 / sh);
    box.style.width = Math.floor(sw * k) + 'px';
    box.style.height = Math.floor(sh * k) + 'px';
    frame.style.width = sw + 'px';
    frame.style.height = sh + 'px';
    frame.style.transform = `scale(${k})`;
  }
  window.addEventListener('resize', layoutPreview);

  function postToPreview(msg) {
    const fw = $('previewFrame').contentWindow;
    if (fw) fw.postMessage(JSON.stringify(msg), '*');
  }

  window.addEventListener('message', ev => {
    const fw = $('previewFrame').contentWindow;
    if (!fw || ev.source !== fw) return;
    let m = ev.data;
    if (typeof m === 'string') { try { m = JSON.parse(m); } catch (e) { return; } }
    if (m && m.t === 'ready') {
      const th = themeById(state.theme);
      if (th) postToPreview({ t: 'settings', v: valuesOf(th) });
      if (state.icons) postToPreview(state.icons);
    }
  });

  function renderSidebar() {
    const th = themeById(state.theme) || state.builtIn[0];
    if (!th) return;
    const vals = valuesOf(th);
    $('themeName').textContent = th.name;
    $('adaptiveRow').hidden = !th.adaptive;
    $('adaptiveToggle').checked = vals.adaptive !== 0;

    const iconCount = state.icons && Array.isArray(state.icons.r) ? state.icons.r.length : 0;
    $('previewFoot').textContent = iconCount > 0
      ? `Предпросмотр · значков на столе: ${iconCount}`
      : 'Предпросмотр';

    const brightnessGroup = {
      name: 'Оформление',
      params: [{
        key: 'brightness',
        label: 'Яркость обоев',
        hint: 'Затемните обои, чтобы легче читать имена файлов. 100% сохраняет исходные цвета.',
        min: 30, max: 100, step: 1, default: 100, unit: '%'
      }]
    };
    const groups = [brightnessGroup].concat(Array.isArray(th.groups) ? th.groups : []);
    $('controls').innerHTML = groups.map(g => `
      <div class="group">
        <h3>${esc(g.name)}</h3>
        ${(g.params || []).map(p => {
          const pk = safeKey(p.key);
          if (!pk) return '';
          const cur = vals[pk] !== undefined ? vals[pk] : p.default;
          return `
            <div class="param" id="p-${pk}">
              <div class="row">
                <span class="label">${esc(p.label)}${p.hint ? `<span class="hint">${esc(p.hint)}</span>` : ''}</span>
                <span class="val" id="v-${pk}">${esc(fmtVal(p, cur))}</span>
              </div>
              ${Array.isArray(p.options) ? `
                <div class="opts" data-key="${pk}">
                  ${p.options.map((opt, idx) => `<button type="button" data-opt="${idx}" class="${Number(cur) === idx ? 'on' : ''}">${esc(opt)}</button>`).join('')}
                </div>` : `
                <input type="range" data-key="${pk}" min="${Number(p.min ?? 0)}" max="${Number(p.max ?? 100)}" step="${Number(p.step ?? 1)}" value="${Number(cur ?? 0)}" title="Двойной клик — сбросить по умолчанию">
              `}
            </div>`;
        }).join('')}
      </div>
    `).join('');

    $('controls').querySelectorAll('input[type=range]').forEach(updateRangeFill);
  }

  function updateRangeFill(inp) {
    const denom = (Number(inp.max) - Number(inp.min)) || 1;
    const pct = ((Number(inp.value) - Number(inp.min)) / denom) * 100;
    inp.style.setProperty('--p', Math.max(0, Math.min(100, pct)) + '%');
  }

  function findParamDef(th, key) {
    if (key === 'brightness') return { key: 'brightness', min: 30, max: 100, step: 1, default: 100, unit: '%' };
    for (const g of (th.groups || [])) for (const p of (g.params || [])) if (safeKey(p.key) === key) return p;
    return null;
  }

  let flushTimer = 0, pendingBatch = {};
  function setParamValue(key, val) {
    const th = themeById(state.theme);
    if (!th) return;
    if (key === 'adaptive') {
      $('adaptiveToggle').checked = val === 1;
    } else {
      const p = findParamDef(th, key);
      if (!p) return;
      if (Array.isArray(p.options)) {
        document.querySelectorAll(`.opts[data-key="${key}"] button`).forEach(b => b.classList.toggle('on', Number(b.dataset.opt) === val));
      } else {
        const inp = document.querySelector(`input[data-key="${key}"]`);
        if (inp) { inp.value = val; updateRangeFill(inp); }
      }
      const vEl = $('v-' + key);
      if (vEl) vEl.textContent = fmtVal(p, val);
    }
    (state.params[th.id] = state.params[th.id] || {})[key] = val;
    pendingBatch[key] = val;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      const b = pendingBatch; pendingBatch = {};
      for (const k in b) send({ t: 'set', theme: th.id, key: k, value: b[k] });
      postToPreview({ t: 'settings', v: b });
      flashSaved();
    }, 30);
  }

  function flashSaved() {
    const el = $('savedStatus');
    el.textContent = 'Сохранено ✓';
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      el.textContent = 'Изменения сохраняются автоматически и сразу применяются к рабочему столу';
    }, 1500);
  }

  function showSelectedTheme(reloadIframe) {
    const th = themeById(state.theme) || state.builtIn[0];
    if (!th) return;
    renderGrid();
    renderSidebar();
    layoutPreview();
    if (reloadIframe !== false) {
      clearTimeout(flushTimer); pendingBatch = {};
      $('previewFrame').src = previewUrlOf(th);
    }
  }

  $('collectionTabs').addEventListener('click', e => {
    const btn = e.target.closest('.subtab');
    if (!btn) return;
    state.tab = btn.dataset.tab;
    renderTabs();
  });

  $('themeGrid').addEventListener('click', e => {
    const rndBtn = e.target.closest('[data-rnd]');
    if (rndBtn) { toggleRandomSelection(rndBtn.dataset.rnd); return; }

    const relBtn = e.target.closest('[data-reload]');
    if (relBtn) { e.stopPropagation(); send({ t: 'reloadCustomTheme', id: relBtn.dataset.reload }); return; }

    const delBtn = e.target.closest('[data-del]');
    if (delBtn) { e.stopPropagation(); send({ t: 'deleteCustomTheme', id: delBtn.dataset.del }); return; }

    if (e.target.closest('#actCreateBuilder')) { openBuilderModal(); return; }
    if (e.target.closest('#actImportZip')) { send({ t: 'importLocalTheme', folder: false }); return; }
    if (e.target.closest('#actImportFolder')) { send({ t: 'importLocalTheme', folder: true }); return; }

    const card = e.target.closest('.theme-card');
    if (!card) return;
    if (card.dataset.ready !== 'true') {
      showToast('Эта тема войдёт в следующий пакет с детальной художественной прорисовкой');
      return;
    }
    const id = card.dataset.id;
    if (id === state.theme && !state.hostState.wallpaperDisabled) return;
    state.theme = id;
    send({ t: 'theme', id });
    showSelectedTheme(true);
  });

  $('controls').addEventListener('input', e => {
    if (e.target.dataset.key) setParamValue(e.target.dataset.key, Number(e.target.value));
  });
  $('controls').addEventListener('click', e => {
    const opt = e.target.closest('[data-opt]');
    if (opt) setParamValue(opt.closest('.opts').dataset.key, Number(opt.dataset.opt));
  });
  $('controls').addEventListener('dblclick', e => {
    if (e.target.dataset.key) {
      const th = themeById(state.theme);
      const p = findParamDef(th, e.target.dataset.key);
      if (p) setParamValue(safeKey(p.key), p.default);
    }
  });

  $('adaptiveToggle').addEventListener('change', e => setParamValue('adaptive', e.target.checked ? 1 : 0));
  $('reseedBtn').addEventListener('click', () => {
    const seed = Math.floor(Math.random() * 1e6);
    (state.params[state.theme] = state.params[state.theme] || {}).seed = seed;
    send({ t: 'set', theme: state.theme, key: 'seed', value: seed });
    postToPreview({ t: 'settings', v: { seed } });
    flashSaved();
  });

  $('gamingMode').addEventListener('change', e => send({ t: 'updateHostState', gamingMode: e.target.checked }));
  $('randomMode').addEventListener('change', e => {
    state.hostState.randomMode = e.target.checked;
    $('randomInterval').disabled = !e.target.checked;
    send({ t: 'updateHostState', randomMode: e.target.checked });
    renderGrid();
  });
  $('randomInterval').addEventListener('change', e => send({ t: 'updateHostState', randomIntervalMin: Number(e.target.value) }));
  $('wallpaperToggle').addEventListener('click', () => send({ t: 'updateHostState', wallpaperDisabled: !state.hostState.wallpaperDisabled }));

  $('autostart').addEventListener('change', e => send({ t: 'autostart', v: e.target.checked }));
  $('multiMonitor').addEventListener('change', e => send({ t: 'updateHostState', multiMonitor: e.target.checked }));
  $('crossScreen').addEventListener('change', e => send({ t: 'updateHostState', crossScreen: e.target.checked }));
  $('secondaryScale').addEventListener('change', e => send({ t: 'updateHostState', secondaryScale: Number(e.target.value) }));
  $('pauseOnMaximized').addEventListener('change', e => send({ t: 'updateHostState', pauseOnMaximized: e.target.checked }));
  $('lowPowerMode').addEventListener('change', e => send({ t: 'updateHostState', lowPowerMode: e.target.checked }));
  $('avoidWidgets').addEventListener('change', e => send({ t: 'updateHostState', avoidWidgets: e.target.checked }));
  $('uiTheme').addEventListener('change', e => {
    state.hostState.uiTheme = e.target.value;
    applyUiTheme();
    send({ t: 'updateHostState', uiTheme: e.target.value });
  });
  $('openDataFolderBtn').addEventListener('click', () => send({ t: 'openStorageRoot' }));
  $('folderFooterBtn').addEventListener('click', () => send({ t: 'openDataFolder' }));

  const modals = window.initLexDeskModals({ $, send, host, state, renderTabs, showToast });
  const openBuilderModal = modals.openBuilderModal;
  const showShareModal = modals.showShareModal;

  function onHostMessage(m) {
    if (!m || !m.t) return;
    if (m.t === 'init') {
      state.params = m.params || {};
      state.custom = m.customThemes || [];
      Object.assign(state.hostState, m.state || {});
      state.screen = m.screen || state.screen;
      $('autostart').checked = !!m.autostart;
      if (m.dataDir) $('dataDirLabel').textContent = 'Путь данных: ' + m.dataDir + ' · Снимки: ' + (m.shareDir || '');
      state.theme = (themeById(m.theme) || {}).status === 'ready' ? m.theme : 'beach';
      renderToolbarAndHeader();
      renderTabs();
      showSelectedTheme(true);
    } else if (m.t === 'hostState') {
      Object.assign(state.hostState, m.state || {});
      renderToolbarAndHeader();
      if (state.tab !== 'settings') renderGrid();
    } else if (m.t === 'themeChanged') {
      if (m.state) Object.assign(state.hostState, m.state);
      if (m.params) state.params = m.params;
      state.theme = m.id;
      renderToolbarAndHeader();
      showSelectedTheme(true);
    } else if (m.t === 'customThemes') {
      state.custom = m.list || [];
      if (m.params) state.params = m.params;
      if (state.tab === 'custom') renderGrid();
    } else if (m.t === 'pickedMedia') {
      state.hasPickedMedia = !!m.ok;
      $('bMediaLabel').textContent = m.name || 'Файл выбран';
    } else if (m.t === 'icons') {
      state.icons = m;
      postToPreview(m);
      const cnt = Array.isArray(m.r) ? m.r.length : 0;
      $('previewFoot').textContent = cnt > 0 ? `Предпросмотр · значков на столе: ${cnt}` : 'Предпросмотр';
    } else if (m.t === 'autostart') {
      $('autostart').checked = !!m.v;
    } else if (m.t === 'recProgress') {
      $('shareVidText').textContent = m.p < 1 ? ('Запись ' + Math.round(m.p * 100) + '%') : 'Сохранение…';
    } else if (m.t === 'shareResult') {
      showShareModal(m);
    } else if (m.t === 'toast') {
      showToast(m.msg || '');
    }
  }

  function mockBrowserInit() {
    const r = [];
    for (let c = 0; c < 3; c++) for (let row = 0; row < 7; row++) r.push([12 + c * 82, 12 + row * 100, 88 + c * 82, 104 + row * 100]);
    onHostMessage({ t: 'init', theme: 'beach', params: {}, state: state.hostState, customThemes: [], screen: { w: 1920, h: 1080 }, autostart: false });
    onHostMessage({ t: 'icons', vis: true, r });
  }

  fetch('themes.json').then(r => r.json()).then(reg => {
    state.builtIn = reg.themes || [];
    if (host) {
      host.addEventListener('message', ev => onHostMessage(JSON.parse(ev.data)));
      send({ t: 'hello' });
    } else {
      mockBrowserInit();
    }
  }).catch(() => showToast('Не удалось загрузить каталог тем'));
})();
