/* Конструктор кейсов YARZ.PROD.
   Работает в двух режимах:
   • с сервером (python tools/admin.py) — сохраняет JSON, загружает картинки и сразу собирает сайт;
   • без сервера — позволяет собрать кейс и скачать JSON (картинки нужно положить вручную). */
(() => {
  'use strict';
  const svg = (d) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    back: svg('<rect x="6" y="2" width="8" height="8" rx="1.5" fill="currentColor"/><rect x="2" y="6" width="8" height="8" rx="1.5" fill="#fff"/>'),
    front: svg('<rect x="6" y="2" width="8" height="8" rx="1.5"/><rect x="2" y="6" width="8" height="8" rx="1.5" fill="currentColor"/>'),
    up: svg('<path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/>'),
    replace: svg('<path d="M13 8a5 5 0 0 1-8.6 3.5M3 8a5 5 0 0 1 8.6-3.5"/><path d="M11.8 1.8v2.9H8.9M4.2 14.2v-2.9h2.9"/>'),
    del: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const round = (n) => Math.round(n * 100) / 100;

  const STAGES = {
    'card':               { label: 'Карточка', ratio: 100, fixedRatio: true, bg: () => get('card.background') || '#15171a', width: 420, overlay: true },
    'devices':            { label: 'Устройства', ratio: 61.16, bg: () => '#f4f4f1', width: 760, visible: true },
    'task.panel':         { label: 'Задача', ratio: 43.94, bg: () => 'linear-gradient(180deg,#15171a,#292d33)', width: 900 },
    'task.panel.mobile':  { label: 'Задача (моб.)', ratio: 107.48, bg: () => 'linear-gradient(180deg,#15171a,#292d33)', width: 361 },
    'result.panel':       { label: 'Результат', ratio: 43.86, bg: () => 'linear-gradient(180deg,#15171a,#292d33)', width: 900 },
    'result.panel.mobile':{ label: 'Результат (моб.)', ratio: 78.39, bg: () => 'linear-gradient(180deg,#15171a,#292d33)', width: 361 },
  };

  const blank = () => ({
    slug: '', order: 10, published: true, hasPage: true, externalUrl: '', name: '', seoDescription: '',
    card: { title: '', subtitle: '', background: 'linear-gradient(180deg, #15171a 0%, #292d33 100%)', titleColor: '#ffffff', subtitleColor: '#777a76', captionTitle: '', captionText: '', layers: [] },
    hero: { title: '', titleWidth: 1154, description: '', meta: [{ label: 'Тип проекта:', value: '' }, { label: 'Направление:', value: '' }, { label: 'Формат:', value: 'Демонстрационный проект' }] },
    about: { lead: '', text: '' },
    devices: { ratio: 61.16, layers: [] },
    task: { text: '', panel: { ratio: 43.94, layers: [], mobile: { ratio: 107.48, layers: [] } } },
    solution: ['', '', ''],
    result: { text: '', panel: { ratio: 43.86, layers: [], mobile: { ratio: 78.39, layers: [] } } },
  });

  let state = blank();
  let originalSlug = '';
  let slugTouched = false;
  let hasApi = false;
  let cases = [];
  let dirty = false;
  const objectUrls = new Map(); // src -> blob url (режим без сервера)

  function get(path, obj = state) {
    return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }
  function set(path, value, obj = state) {
    const keys = path.split('.');
    let o = obj;
    keys.slice(0, -1).forEach((k) => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    o[keys[keys.length - 1]] = value;
  }
  function ensureStage(path) {
    let st = get(path);
    if (!st) { st = { ratio: STAGES[path].ratio, layers: [] }; set(path, st); }
    if (!Array.isArray(st.layers)) st.layers = [];
    if (path === 'card') st.ratio = 100;
    return st;
  }
  const imgUrl = (src) => objectUrls.get(src) || (/^(https?:|blob:|data:)/.test(src) ? src : '../' + String(src).replace(/^\//, ''));

  let toastTimer;
  function toast(msg, bad = false) {
    const t = $('[data-toast]');
    t.textContent = msg;
    t.classList.toggle('is-bad', bad);
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-on'), 3200);
  }
  function markDirty() { dirty = true; $('[data-status]').textContent = 'Есть несохранённые изменения'; }

  const TR = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'c',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
  const slugify = (s) => s.toLowerCase().split('').map((c) => (TR[c] ?? c)).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

  function fillFields() {
    $$('[data-f]').forEach((el) => {
      const v = get(el.dataset.f);
      if (el.type === 'checkbox') el.checked = v !== false;
      else el.value = v ?? '';
    });
    $$('[data-color-for]').forEach((el) => {
      const v = get(el.dataset.colorFor);
      if (/^#[0-9a-f]{6}$/i.test(v || '')) el.value = v;
    });
    $('[data-slug-preview]').textContent = state.slug || 'slug';
    togglePageSections();
  }
  function togglePageSections() {
    $$('[data-page-only]').forEach((s) => s.classList.toggle('is-off', state.hasPage === false));
    $('[data-external]').classList.toggle('is-off', state.hasPage !== false);
  }

  $('[data-form]').addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.colorFor) {
      set(el.dataset.colorFor, el.value);
      $(`[data-f="${el.dataset.colorFor}"]`).value = el.value;
      renderStage('card');
      return markDirty();
    }
    if (!el.dataset.f) return;
    const path = el.dataset.f;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.type === 'number') v = el.value === '' ? '' : Number(el.value);
    const prevName = state.name;
    set(path, v);

    if (path === 'slug') { slugTouched = true; state.slug = slugify(el.value) || ''; }
    if (path === 'name') {
      // автоподстановка, пока поля не трогали вручную
      if (!slugTouched) { state.slug = slugify(v); $('[data-f="slug"]').value = state.slug; }
      for (const p of ['card.title', 'card.captionTitle', 'about.lead']) {
        if (!get(p) || get(p) === prevName) { set(p, v); const f = $(`[data-f="${p}"]`); if (f) f.value = v; }
      }
      $('[data-heading]').textContent = v || 'Новый кейс';
    }
    if (path === 'card.subtitle' && (!state.card.captionText || state.card.captionText === e.target.dataset.prev)) {
      state.card.captionText = v; $('[data-f="card.captionText"]').value = v;
    }
    if (path === 'card.subtitle') e.target.dataset.prev = v;
    if (path === 'hasPage') togglePageSections();
    $('[data-slug-preview]').textContent = state.slug || 'slug';
    if (path.startsWith('card.')) renderStage('card');
    markDirty();
  });
  $('[data-f="slug"]').addEventListener('blur', (e) => { e.target.value = state.slug; });

  $$('[data-bg]').forEach((b) => b.addEventListener('click', () => {
    state.card.background = b.dataset.bg;
    $('[data-f="card.background"]').value = b.dataset.bg;
    const light = b.dataset.bg === '#ffd32a' || b.dataset.bg === '#ffffff';
    if (light && state.card.titleColor === '#ffffff') { state.card.titleColor = '#15171a'; state.card.subtitleColor = '#555555'; fillFields(); }
    if (!light && state.card.titleColor === '#15171a') { state.card.titleColor = '#ffffff'; state.card.subtitleColor = '#777a76'; fillFields(); }
    renderStage('card'); markDirty();
  }));

  function renderMeta() {
    const box = $('[data-meta]');
    box.innerHTML = '';
    (state.hero.meta ||= []).forEach((m, i) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = `<input placeholder="Подпись"><input placeholder="Значение"><button type="button" class="icon-btn" title="Удалить">${ICON.del}</button>`;
      const [a, b] = $$('input', row);
      a.value = m.label || ''; b.value = m.value || '';
      a.oninput = () => { m.label = a.value; markDirty(); };
      b.oninput = () => { m.value = b.value; markDirty(); };
      $('button', row).onclick = () => { state.hero.meta.splice(i, 1); renderMeta(); markDirty(); };
      box.appendChild(row);
    });
  }
  $('[data-add-meta]').onclick = () => { state.hero.meta.push({ label: '', value: '' }); renderMeta(); };

  function renderSolution() {
    const box = $('[data-solution]');
    box.innerHTML = '';
    (state.solution ||= []).forEach((text, i) => {
      const row = document.createElement('div');
      row.className = 'row row--solution';
      row.innerHTML = `<span class="num">${String(i + 1).padStart(2, '0')}</span><input placeholder="Что сделали"><button type="button" class="icon-btn" title="Выше">${ICON.up}</button><button type="button" class="icon-btn" title="Удалить">${ICON.del}</button>`;
      const inp = $('input', row);
      inp.value = text;
      inp.oninput = () => { state.solution[i] = inp.value; markDirty(); };
      const [up, del] = $$('button', row);
      up.onclick = () => { if (i) { [state.solution[i - 1], state.solution[i]] = [state.solution[i], state.solution[i - 1]]; renderSolution(); markDirty(); } };
      del.onclick = () => { state.solution.splice(i, 1); renderSolution(); markDirty(); };
      box.appendChild(row);
    });
  }
  $('[data-add-solution]').onclick = () => { state.solution.push(''); renderSolution(); $('[data-solution] .row:last-child input').focus(); };

  const selected = {}; // stagePath -> index

  function renderStage(path) {
    const host = $(`[data-stage="${path}"]`);
    if (!host) return;
    const cfg = STAGES[path];
    const st = ensureStage(path);
    host.innerHTML = '';
    host.className = 'stage-ed';

    const bar = document.createElement('div');
    bar.className = 'stage-ed__bar';
    bar.innerHTML = `
      ${cfg.fixedRatio ? '<span class="muted">Квадрат 1:1</span>' : `<label class="inline">Высота, % ширины <input type="number" step="any" min="10" max="250" value="${st.ratio}"></label>`}
      <button type="button" class="btn btn--ghost" data-add>+ Изображение</button>
      ${path.endsWith('.mobile') ? '<button type="button" class="btn btn--ghost" data-copy>Скопировать из десктопа</button>' : ''}
      <span class="muted hint">Перетаскивайте картинки мышью. Колесо мыши над выбранной картинкой — размер.</span>`;
    host.appendChild(bar);
    const ratioInput = $('input', bar);
    if (ratioInput) ratioInput.oninput = () => { st.ratio = Number(ratioInput.value) || cfg.ratio; canvas.style.aspectRatio = `100 / ${st.ratio}`; markDirty(); };
    $('[data-add]', bar).onclick = () => pickFiles(path);
    const copyBtn = $('[data-copy]', bar);
    if (copyBtn) copyBtn.onclick = () => {
      const src = get(path.replace(/\.mobile$/, ''));
      st.layers = clone(src.layers || []);
      renderStage(path); markDirty();
    };

    const wrap = document.createElement('div');
    wrap.className = 'stage-ed__wrap';
    wrap.style.maxWidth = cfg.width + 'px';
    const canvas = document.createElement('div');
    canvas.className = 'stage-ed__canvas' + (cfg.visible ? ' is-visible' : '');
    canvas.style.aspectRatio = `100 / ${st.ratio}`;
    canvas.style.background = cfg.bg();
    wrap.appendChild(canvas);
    host.appendChild(wrap);

    if (cfg.overlay) {
      const t = document.createElement('div');
      t.className = 'stage-ed__overlay';
      t.innerHTML = '<p class="o-title"></p><p class="o-sub"></p>';
      $('.o-title', t).textContent = state.card.title || state.name || 'Название';
      $('.o-title', t).style.color = state.card.titleColor;
      $('.o-sub', t).textContent = state.card.subtitle || 'Подзаголовок';
      $('.o-sub', t).style.color = state.card.subtitleColor;
      canvas.appendChild(t);
    }

    st.layers.forEach((layer, i) => {
      const el = document.createElement('div');
      el.className = 'l' + (selected[path] === i ? ' is-sel' : '') + (layer.crop ? ' l--crop' : '');
      const img = document.createElement('img');
      img.src = imgUrl(layer.src);
      img.alt = '';
      img.draggable = false;
      el.appendChild(img);
      applyLayerStyle(el, img, layer);
      el.addEventListener('pointerdown', (e) => startDrag(e, path, i, el, canvas));
      el.addEventListener('wheel', (e) => {
        if (selected[path] !== i) return;
        e.preventDefault();
        layer.w = round(Math.max(2, (layer.w || 30) * (e.deltaY < 0 ? 1.03 : 0.97)));
        applyLayerStyle(el, img, layer);
        syncRow(path, i);
        markDirty();
      }, { passive: false });
      canvas.appendChild(el);
    });

    // таблица слоёв
    const list = document.createElement('div');
    list.className = 'layers';
    if (!st.layers.length) list.innerHTML = '<p class="muted empty">Пока пусто. Нажмите «+ Изображение» и выберите файлы (PNG/JPG/WebP/SVG).</p>';
    st.layers.forEach((layer, i) => {
      const row = document.createElement('div');
      row.className = 'layer-row' + (selected[path] === i ? ' is-sel' : '');
      row.dataset.i = i;
      row.innerHTML = `
        <img class="thumb" alt="">
        <span class="name"></span>
        <label>X<input type="number" step="any" data-k="x"></label>
        <label>Y<input type="number" step="any" data-k="y"></label>
        <label>Ширина<input type="number" step="any" data-k="w"></label>
        <label>Скругл.<input type="number" step="any" data-k="r"></label>
        <label>Поворот<input type="number" step="any" data-k="rot"></label>
        <span class="row-actions">
          <button type="button" class="icon-btn" data-act="down" title="Назад (под другими слоями)">${ICON.back}</button>
          <button type="button" class="icon-btn" data-act="up" title="Вперёд (над другими слоями)">${ICON.front}</button>
          <button type="button" class="icon-btn" data-act="replace" title="Заменить картинку">${ICON.replace}</button>
          <button type="button" class="icon-btn" data-act="del" title="Удалить">${ICON.del}</button>
        </span>`;
      $('.thumb', row).src = imgUrl(layer.src);
      $('.name', row).textContent = String(layer.src).split('/').pop() + (layer.crop ? ' (обрезка)' : '');
      $$('input[data-k]', row).forEach((inp) => {
        inp.value = layer[inp.dataset.k] ?? '';
        inp.oninput = () => {
          const v = inp.value === '' ? undefined : Number(inp.value);
          if (v === undefined || (['r', 'rot'].includes(inp.dataset.k) && v === 0)) delete layer[inp.dataset.k]; else layer[inp.dataset.k] = v;
          const el = canvas.querySelectorAll('.l')[i];
          applyLayerStyle(el, $('img', el), layer);
          markDirty();
        };
      });
      row.addEventListener('focusin', () => select(path, i));
      row.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act) return select(path, i);
        if (act === 'del') { st.layers.splice(i, 1); delete selected[path]; }
        if (act === 'up' && i < st.layers.length - 1) { [st.layers[i], st.layers[i + 1]] = [st.layers[i + 1], st.layers[i]]; selected[path] = i + 1; }
        if (act === 'down' && i > 0) { [st.layers[i], st.layers[i - 1]] = [st.layers[i - 1], st.layers[i]]; selected[path] = i - 1; }
        if (act === 'replace') return pickFiles(path, i);
        renderStage(path); markDirty();
      });
      list.appendChild(row);
    });
    host.appendChild(list);
  }

  function applyLayerStyle(el, img, layer) {
    el.style.left = (layer.x || 0) + '%';
    el.style.top = `calc(${layer.y || 0} * var(--u))`;
    el.style.width = (layer.w || 30) + '%';
    el.style.rotate = layer.rot ? layer.rot + 'deg' : '';
    el.style.borderRadius = layer.r ? layer.r + 'px' : '';
    if (layer.crop) {
      el.style.height = `calc(${layer.h || 30} * var(--u))`;
      Object.assign(img.style, { position: 'absolute', left: layer.crop.left + '%', top: layer.crop.top + '%', width: layer.crop.width + '%', height: layer.crop.height + '%', maxWidth: 'none' });
    } else {
      el.style.height = '';
      img.style.borderRadius = layer.r ? layer.r + 'px' : '';
    }
  }

  function select(path, i) {
    if (selected[path] === i) return;
    selected[path] = i;
    const host = $(`[data-stage="${path}"]`);
    $$('.l', host).forEach((el, k) => el.classList.toggle('is-sel', k === i));
    $$('.layer-row', host).forEach((el, k) => el.classList.toggle('is-sel', k === i));
  }
  function syncRow(path, i) {
    const layer = get(path).layers[i];
    const row = $(`[data-stage="${path}"] .layer-row[data-i="${i}"]`);
    if (!row) return;
    $$('input[data-k]', row).forEach((inp) => { if (document.activeElement !== inp) inp.value = layer[inp.dataset.k] ?? ''; });
  }

  function startDrag(e, path, i, el, canvas) {
    if (e.button !== 0) return;
    e.preventDefault();
    select(path, i);
    const layer = get(path).layers[i];
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, ox = layer.x || 0, oy = layer.y || 0;
    el.setPointerCapture(e.pointerId);
    el.classList.add('is-drag');
    const move = (ev) => {
      const k = 100 / rect.width; // всё в % ширины
      layer.x = round(ox + (ev.clientX - sx) * k);
      layer.y = round(oy + (ev.clientY - sy) * k);
      if (ev.shiftKey) { layer.x = Math.round(layer.x); layer.y = Math.round(layer.y); }
      applyLayerStyle(el, $('img', el), layer);
      syncRow(path, i);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.classList.remove('is-drag');
      markDirty();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }

  let pickTarget = null;
  const fileInput = $('[data-file]');
  function pickFiles(path, replaceIndex) {
    if (!state.slug) { toast('Сначала укажите название и slug кейса', true); $('[data-f="name"]').focus(); return; }
    pickTarget = { path, replaceIndex };
    fileInput.multiple = replaceIndex === undefined;
    fileInput.value = '';
    fileInput.click();
  }
  fileInput.addEventListener('change', async () => {
    const { path, replaceIndex } = pickTarget || {};
    if (!path) return;
    const st = ensureStage(path);
    for (const file of fileInput.files) {
      let src;
      try { src = await uploadFile(file); } catch (err) { toast(err.message, true); continue; }
      const dims = await imageSize(imgUrl(src));
      if (replaceIndex !== undefined) {
        st.layers[replaceIndex].src = src;
      } else {
        const tall = dims && dims.h > dims.w * 1.3;
        const n = st.layers.length;
        st.layers.push({ src, x: round(8 + n * 6), y: round(6 + n * 4), w: tall ? 22 : 45 });
        selected[path] = st.layers.length - 1;
      }
    }
    renderStage(path);
    markDirty();
  });
  async function uploadFile(file) {
    const safe = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
    if (!hasApi) {
      const src = `assets/img/cases/${state.slug}/${safe}`;
      objectUrls.set(src, URL.createObjectURL(file));
      toast(`Без сервера: положите файл в ${src}`);
      return src;
    }
    const res = await fetch(`/api/upload?slug=${encodeURIComponent(state.slug)}&name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Не удалось загрузить файл');
    return data.src;
  }
  const imageSize = (url) => new Promise((res) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res(null); i.src = url; });

  function cleaned() {
    const c = clone(state);
    c.solution = (c.solution || []).map((s) => s.trim()).filter(Boolean);
    c.hero.meta = (c.hero.meta || []).filter((m) => (m.label || '').trim() || (m.value || '').trim());
    for (const p of ['task.panel', 'result.panel']) {
      const panel = get(p, c);
      if (panel && panel.mobile && !(panel.mobile.layers || []).length) delete panel.mobile;
    }
    c.externalUrl = (c.externalUrl || '').trim();
    if (!c.externalUrl) delete c.externalUrl;
    c.order = Number(c.order) || 0;
    return c;
  }
  function validate(c) {
    if (!c.name.trim()) return 'Укажите название кейса';
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.slug)) return 'Slug: только латиница в нижнем регистре, цифры и дефисы';
    if (c.slug !== originalSlug && cases.some((x) => x.slug === c.slug)) return `Кейс со slug «${c.slug}» уже есть`;
    if (c.hasPage && !c.hero.title.trim()) return 'Заполните заголовок первого экрана';
    if (c.externalUrl && !/^https?:\/\//.test(c.externalUrl)) return 'Внешняя ссылка должна начинаться с https://';
    return '';
  }

  async function save() {
    const c = cleaned();
    const err = validate(c);
    if (err) return toast(err, true);
    if (!hasApi) { download(c); toast('Сервер не запущен — JSON скачан. Положите его в content/cases/ и запустите сборку.'); return; }
    $('[data-save]').disabled = true;
    try {
      const res = await fetch(`/api/case?old=${encodeURIComponent(originalSlug)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      originalSlug = c.slug;
      dirty = false;
      $('[data-status]').textContent = 'Сохранено и собрано: ' + data.written.join(', ');
      toast('Готово! Страница собрана');
      await loadList();
      showOpenLink();
    } catch (e) {
      toast(e.message || 'Ошибка сохранения', true);
    } finally {
      $('[data-save]').disabled = false;
    }
  }
  function download(c = cleaned()) {
    const blob = new Blob([JSON.stringify(c, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${c.slug || 'case'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function remove() {
    if (!originalSlug || !hasApi) return;
    if (!confirm(`Удалить кейс «${state.name}»? Файл content/cases/${originalSlug}.json и его страница будут удалены. Картинки останутся.`)) return;
    const res = await fetch(`/api/delete?slug=${encodeURIComponent(originalSlug)}`, { method: 'POST' });
    const data = await res.json();
    if (!data.ok) return toast(data.error, true);
    toast('Кейс удалён');
    await loadList();
    openCase(null);
  }
  function showOpenLink() {
    const a = $('[data-open]');
    a.hidden = !(originalSlug && state.hasPage !== false);
    a.href = `../cases/${originalSlug}.html`;
    $('[data-delete]').hidden = !(originalSlug && hasApi);
  }

  $('[data-save]').onclick = save;
  $('[data-download]').onclick = () => download();
  $('[data-delete]').onclick = remove;
  $('[data-new]').onclick = () => { if (!dirty || confirm('Есть несохранённые изменения. Продолжить?')) openCase(null); };
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
  addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  async function loadList() {
    try {
      const res = await fetch('/api/cases', { cache: 'no-store' });
      const data = await res.json();
      hasApi = !!data.ok;
      cases = data.cases || [];
    } catch {
      hasApi = false;
      cases = [];
    }
    $('[data-mode]').innerHTML = hasApi
      ? '<span class="dot dot--ok"></span>Сервер подключён: сохранение и сборка в один клик'
      : '<span class="dot"></span>Без сервера. Запустите <code>python tools/admin.py</code>, чтобы сохранять кейсы автоматически.';
    const ul = $('[data-list]');
    ul.innerHTML = '';
    cases.forEach((c) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = c.slug === originalSlug ? 'is-active' : '';
      b.innerHTML = '<span class="sw"></span><span class="t"></span><small></small>';
      $('.sw', b).style.background = c.card?.background || '#15171a';
      $('.t', b).textContent = c.name || c.slug;
      $('small', b).textContent = (c.published === false ? 'черновик · ' : '') + (c.hasPage === false ? (c.externalUrl ? 'внешняя ссылка ↗' : 'только карточка') : `/cases/${c.slug}.html`);
      b.onclick = () => { if (!dirty || confirm('Есть несохранённые изменения. Открыть другой кейс?')) openCase(c); };
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  function openCase(c) {
    state = Object.assign(blank(), c ? clone(c) : {});
    // гарантируем вложенные структуры
    const b = blank();
    for (const k of ['card', 'hero', 'about', 'devices', 'task', 'result']) state[k] = Object.assign(clone(b[k]), state[k] || {});
    for (const k of ['task', 'result']) {
      state[k].panel = Object.assign(clone(b[k].panel), state[k].panel || {});
      if (!state[k].panel.mobile) state[k].panel.mobile = clone(b[k].panel.mobile);
    }
    if (!c) state.order = cases.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0) + 1;
    originalSlug = c ? c.slug : '';
    slugTouched = !!c;
    dirty = false;
    Object.keys(selected).forEach((k) => delete selected[k]);
    $('[data-heading]').textContent = state.name || 'Новый кейс';
    $('[data-status]').textContent = c ? `content/cases/${c.slug}.json` : 'Заполните поля и нажмите «Сохранить и собрать»';
    fillFields();
    renderMeta();
    renderSolution();
    Object.keys(STAGES).forEach(renderStage);
    showOpenLink();
    $$('[data-list] button').forEach((btn, i) => btn.classList.toggle('is-active', cases[i]?.slug === originalSlug));
    scrollTo({ top: 0, behavior: 'smooth' });
  }

  loadList().then(() => {
    const want = new URLSearchParams(location.search).get('case');
    openCase(cases.find((c) => c.slug === want) || null);
  });
})();
