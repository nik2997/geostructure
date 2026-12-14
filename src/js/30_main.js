function updateEmptyState(){
  document.getElementById('v3Empty').classList.toggle('hidden', !!(allData.length || surfaces.length));
}
function setSetsMode(on){
  setsModeOn = !!on;
  if (!setsModeOn){
    setsTool = null; setsDraft = null; setsDrag = null; setsHover = null;
    hideSetsBadge();
    canvas.style.touchAction = '';
  }
  renderSetsPanel();
  invalidate('sets');
  renderAllPanes();
}
function anyOverlayOpen(){
  return Array.from(document.querySelectorAll('.wiz-overlay')).some(o => o.classList.contains('visible')) ||
    document.getElementById('busyOverlay').classList.contains('visible');
}

const MAP_HEADER_RE = /\bdip\b|dip\s*dir|dipdir|азимут|паден|простир|strike/i;
async function routeFiles(files){
  const relief = [], mapping = [], projects = [];
  for (const f of files){
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (ext === 'dxf') relief.push(f);
    else if (['html', 'htm', 'json'].includes(ext) || /^dips\d*$/.test(ext)) projects.push(f);
    else if (['xlsx', 'xlsm', 'xls'].includes(ext)) mapping.push(f);
    else if (['csv', 'txt', 'xyz', 'tsv', 'pts', 'asc'].includes(ext)){
      let head = '';
      try { head = decodeCsvBuffer(await f.slice(0, 8192).arrayBuffer()).split(/\r?\n/).slice(0, 6).join('\n'); } catch (e) {}
      (MAP_HEADER_RE.test(head) ? mapping : relief).push(f);
    } else if (ext === 'dwg'){
      showToast('DWG не читается без программ Autodesk — сохраните чертёж как DXF (в Deswik CAD: Файл → Экспорт → DXF)', 'warn', 8000);
    } else showToast('Формат «' + f.name + '» не поддерживается', 'warn');
  }
  if (relief.length) await openReliefFiles(relief);
  if (projects.length) await openHoleProjectFiles(projects);
  if (mapping.length) await openMappingImport(mapping);
  updateEmptyState();
}

async function importDipsMappingFiles(files){
  let added = 0;
  for (const file of files){
    try {
      const D = parseDipsDataFile(await readDipsDataText(file));
      const norm = D.columns.map(c => String(c).toLowerCase().replace(/[\s_()\-]+/g, ' ').trim());
      const find = names => norm.findIndex(c => names.includes(c));
      const ix = find(['x easting','easting','east','x']);
      const iy = find(['y northing','northing','north','y']);
      const iz = find(['z elevation','elevation','elev','rl','level','z']);
      const idip = find(['dip','dip angle']);
      const idir = find(['dip direction','dipdirection','dip dir','dip azimuth']);
      if ([ix, iy, iz, idip, idir].some(i => i < 0)){
        throw new Error('для точек картирования нужны столбцы X/Easting, Y/Northing, Z/Elevation, Dip и Dip Direction');
      }
      const rows = D.rows.map(r => ({
        x: dipsNumber(r[ix]), y: dipsNumber(r[iy]), z: dipsNumber(r[iz]),
        dip: dipsNumber(r[idip]), dipDir: dipsNumber(r[idir]), attrs: {}
      })).filter(r => [r.x, r.y, r.z, r.dip, r.dipDir].every(Number.isFinite) && r.dip >= 0 && r.dip <= 90);
      if (!rows.length) throw new Error('не найдено строк с корректными координатами и ориентацией');
      const ds = addDataset(file.name.replace(/\.[^.]+$/, ''), 'map', rows, { manual: false });
      added += rows.length;
      showToast('Добавлен набор «' + ds.name + '» из .dips8 — ' + measLabel(rows.length));
    } catch (e){
      showToast('«' + file.name + '» не импортирован как точки картирования: ' + e.message, 'warn', 8000);
    }
  }
  updateEmptyState();
  return added;
}

function importMenuItems(){
  return [
    { label: 'Каркас…', hint: 'DXF, TXT, CSV', action: async () => {
      const files = await pickFiles('.dxf,.txt,.csv,.xyz,.pts,.asc', true);
      if (files.length) await routeFilesAs(files, 'relief');
    } },
    { head: 'Точки картирования' },
    { label: 'Из файла…', hint: 'CSV, XLSX, XLS', action: async () => {
      const files = await pickFiles('.csv,.txt,.xlsx,.xls,.xlsm', true);
      if (files.length) await openMappingImport(files);
    } },
    { label: 'Из .dips8…', hint: 'с координатами X/Y/Z и ориентацией', action: async () => {
      const files = await pickFiles('.dips8', true);
      if (files.length) await importDipsMappingFiles(files);
    } },
    { label: 'Ввести вручную…', action: () => openPointWizard() },
    { head: 'Скважины' },
    { label: 'Из проектов…', hint: 'Dynamic Stereonet, .dips8', action: async () => {
      const files = await pickFiles('.html,.htm,.json,.dips8,.dips9,.dips', true);
      if (files.length) await openHoleProjectFiles(files);
    } },
    { label: 'Мастер ввода…', action: () => openHoleWizard() }
  ];
}
function bindToolbar(){
  const imp = document.getElementById('btnImport');
  imp.addEventListener('click', e => {
    e.stopPropagation();
    if (ctxMenuEl && imp.getAttribute('aria-expanded') === 'true'){ hideCtxMenu(); return; }
    const r = imp.getBoundingClientRect();
    showCtxMenu(r.left, r.bottom + 4, importMenuItems());
    imp.setAttribute('aria-expanded', 'true');
    const m = ctxMenuEl;
    const off = () => { if (ctxMenuEl !== m){ imp.setAttribute('aria-expanded', 'false'); return; } requestAnimationFrame(off); };
    requestAnimationFrame(off);
  });
  bindPointWizard();
  document.getElementById('saveProjectBtn').addEventListener('click', () => saveProject());
  document.getElementById('openProjectBtn').addEventListener('click', async () => {
    const files = await pickFiles('.html,.htm,.json', true);
    if (files.length) await openProjectFiles(files);
  });
  document.getElementById('helpBtn').addEventListener('click', openHelp);
  initFeedback();
  initLangAndFullscreen();
  document.getElementById('setsEnabled').addEventListener('change', e => { if (!isExporting) setSetsMode(e.target.checked); });
  bindWindowCol();
  bindAutoContour();
  const cmpOv = document.getElementById('cmpOverlay');
  const closeCompare = () => cmpOv.classList.remove('visible');
  document.getElementById('cmpDone').addEventListener('click', closeCompare);
  document.getElementById('cmpClose').addEventListener('click', closeCompare);
  cmpOv.addEventListener('click', e => { if (e.target === cmpOv) closeCompare(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !cmpOv.classList.contains('visible')) return;
    if (isEditableTarget(document.activeElement) && cmpOv.contains(document.activeElement)){ document.activeElement.blur(); return; }
    closeCompare();
  });
  document.getElementById('cmpPng').addEventListener('click', () => saveComparePng());
  document.getElementById('cmpCopy').addEventListener('click', () => copyCompareTables());
  const closeHelp = () => document.getElementById('helpOverlay').classList.remove('visible');
  document.getElementById('helpDone').addEventListener('click', closeHelp);
  document.getElementById('helpClose').addEventListener('click', closeHelp);
  document.getElementById('helpOverlay').addEventListener('click', e => { if (e.target.id === 'helpOverlay') closeHelp(); });
  const escClose = [['helpOverlay', 'helpDone'], ['feedbackOverlay', 'fbCancel'], ['mapImportOverlay', 'mapImpCancel'], ['tinOverlay', 'tinCancel'], ['dsBatchOverlay', 'dsBatchCancel']];
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (document.getElementById('noticeOverlay').classList.contains('visible')) return;
    const hit = escClose.find(([ov]) => document.getElementById(ov).classList.contains('visible'));
    if (!hit) return;
    const ov = document.getElementById(hit[0]);
    e.preventDefault();
    if (isEditableTarget(document.activeElement) && ov.contains(document.activeElement)){ document.activeElement.blur(); return; }
    document.getElementById(hit[1]).click();
  });
  bindWizBoxes();
  bindTheme();
}
const WZ_MIN_W = 420, WZ_MIN_H = 280;
const wzState = (() => { try { return JSON.parse(localStorage.getItem('s3d.wizBoxes') || '{}') || {}; } catch (e) { return {}; } })();
function wzSave(){ try { localStorage.setItem('s3d.wizBoxes', JSON.stringify(wzState)); } catch (e) {} }
let wzSwallowClick = false;
function wzClamp(g){
  const vw = (g.win || window).innerWidth, vh = (g.win || window).innerHeight;
  const w = Math.round(clamp(g.w, WZ_MIN_W, Math.max(WZ_MIN_W, vw - 8)));
  const h = Math.round(clamp(g.h, WZ_MIN_H, Math.max(WZ_MIN_H, vh - 8)));
  const l = Math.round(clamp(g.l, Math.min(0, 120 - w), vw - 120));
  const t = Math.round(clamp(g.t, 0, vh - 48));
  return { l, t, w, h };
}
function wzApply(box, g){
  box.classList.add('wz-free');
  box.style.left = g.l + 'px'; box.style.top = g.t + 'px';
  box.style.width = g.w + 'px'; box.style.height = g.h + 'px';
}
function wzReset(box){
  box.classList.remove('wz-free');
  ['left', 'top', 'width', 'height'].forEach(k => { box.style[k] = ''; });
}
function bindWizBoxes(){
  document.addEventListener('click', e => { if (wzSwallowClick){ wzSwallowClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
  document.querySelectorAll('.wiz-overlay > .wiz-box').forEach(box => {
    if (box.classList.contains('dips-notice')) return;
    const ov = box.parentElement, key = ov.id;
    const head = box.querySelector('.wiz-head');
    if (!head || !key) return;
    head.classList.add('wz-drag');
    head.title = head.title || 'Перетащите, чтобы сдвинуть окно. Двойной щелчок — на место';
    [['b', 'Потяните, чтобы изменить высоту'], ['r', 'Потяните, чтобы изменить ширину'], ['br', 'Потяните, чтобы изменить размер']].forEach(([k, tip]) => {
      const gr = makeEl('div', 'wz-grip wz-grip-' + k);
      gr.dataset.k = k; gr.title = tip;
      box.appendChild(gr);
    });
    const restore = () => {
      if (!ov.classList.contains('visible')) return;
      const g = wzState[key];
      if (g) wzApply(box, wzClamp({ ...g, win: winOf(box) })); else wzReset(box);
    };
    new MutationObserver(restore).observe(ov, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', () => { if (wzState[key] && ov.classList.contains('visible')) wzApply(box, wzClamp({ ...wzState[key], win: winOf(box) })); });
    const start = (e, mode) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const g0 = { l: r.left, t: r.top, w: r.width, h: r.height };
      const x0 = e.clientX, y0 = e.clientY;
      let moved = false;
      const el = e.currentTarget;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      document.body.classList.add(mode === 'move' ? 'wz-moving' : 'wz-sizing-' + mode);
      const mv = ev => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        moved = true;
        const g = { ...g0 };
        if (mode === 'move'){ g.l += dx; g.t += dy; }
        if (mode === 'b' || mode === 'br') g.h += dy;
        if (mode === 'r' || mode === 'br') g.w += dx;
        const c = wzClamp({ ...g, win: winOf(box) });
        if (mode !== 'move'){
          c.l = Math.round(g0.l); c.t = Math.round(g0.t);
          c.w = Math.round(clamp(g.w, WZ_MIN_W, Math.max(WZ_MIN_W, winOf(box).innerWidth - c.l - 4)));
          c.h = Math.round(clamp(g.h, WZ_MIN_H, Math.max(WZ_MIN_H, winOf(box).innerHeight - c.t - 4)));
        }
        wzApply(box, c);
      };
      const up = () => {
        el.removeEventListener('pointermove', mv);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        document.body.classList.remove('wz-moving', 'wz-sizing-b', 'wz-sizing-r', 'wz-sizing-br');
        if (!moved) return;
        wzSwallowClick = true;
        setTimeout(() => { wzSwallowClick = false; }, 0);
        const r2 = box.getBoundingClientRect();
        wzState[key] = { l: r2.left, t: r2.top, w: r2.width, h: r2.height };
        wzSave();
      };
      el.addEventListener('pointermove', mv);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button, input, select, textarea, label, a, .wiz-step')) return;
      start(e, 'move');
    });
    head.addEventListener('dblclick', e => {
      if (e.target.closest('button, input, select, textarea, label, a, .wiz-step')) return;
      delete wzState[key]; wzSave(); wzReset(box);
    });
    box.querySelectorAll(':scope > .wz-grip').forEach(gr => gr.addEventListener('pointerdown', e => start(e, gr.dataset.k)));
  });
}
async function routeFilesAs(files, kind){
  if (kind === 'relief'){
    await openReliefFiles(files);
    updateEmptyState();
  }
}

function toggleMainTab(){
  if (!panes.length) return;
  const p = focusedPane();
  if (p.tabId !== MAIN_TAB){ openItem(MAIN_TAB, p); return; }
  const back = p.backItem;
  if (back != null && back !== MAIN_TAB && itemExists(back)){ openItem(back, p); return; }
  showToast('Открыта «Выборка» — вернуться пока некуда', null, 1600);
}
const THEMES = ['light', 'mid', 'dark'];
const THEME_TITLE = { light: 'светлая', mid: 'промежуточная (тёмная, диаграммы светлые)', dark: 'тёмная' };
let themeMode = 'light';
function themeDark(){ return themeMode !== 'light'; }
function diagDark(){ return themeMode === 'dark'; }
function tcol(light, dark){ return diagDark() ? dark : light; }
function tcolUi(light, dark){ return themeDark() ? dark : light; }
function snapBg(){ return themeMode === 'dark' ? '#15171a' : themeMode === 'mid' ? '#85888d' : '#ececeb'; }
function setTheme(mode, save = true){
  if (mode === true) mode = 'dark';
  if (mode === false || !THEMES.includes(mode)) mode = 'light';
  themeMode = mode;
  document.body.classList.toggle('theme-dark', mode !== 'light');
  document.body.classList.toggle('theme-mid', mode === 'mid');
  const b = document.getElementById('themeBtn');
  if (b){
    const next = THEMES[(THEMES.indexOf(mode) + 1) % THEMES.length];
    b.setAttribute('aria-label', 'Тема: ' + THEME_TITLE[mode]);
    b.title = 'Тема: ' + THEME_TITLE[mode] + '. Щёлкните — ' + THEME_TITLE[next].replace(/ \(.*\)/, '');
  }
  if (save){ try { localStorage.setItem('s3d.theme', mode); } catch (e) {} }
  if (typeof updateContourIcon === 'function') updateContourIcon();
  if (typeof syncContourPop === 'function') try { syncContourPop(); } catch (e) {}
  if (typeof renderAllPanes === 'function' && panes.length) renderAllPanes();
  if (typeof v3Render === 'function' && v3.ok){ v3SceneVersion++; v3Render(); }
}
function bindTheme(){
  let mode = 'light';
  try { mode = localStorage.getItem('s3d.theme') || 'light'; } catch (e) {}
  setTheme(mode, false);
  document.getElementById('themeBtn').addEventListener('click', () => setTheme(THEMES[(THEMES.indexOf(themeMode) + 1) % THEMES.length]));
}
function bindKeys(){
  document.addEventListener('contextmenu', e => {
    const t = e.target;
    if (isEditableTarget(t) || (t && t.closest && t.closest('textarea, [contenteditable="true"]'))) return;
    e.preventDefault();
  });
  document.addEventListener('keydown', e => {
    if (anyOverlayOpen() || isExporting || e.defaultPrevented) return;
    if (isEditableTarget(document.activeElement)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.code === 'Space' && !ctrl && !e.altKey && !e.shiftKey){
      e.preventDefault();
      if (!e.repeat){ toggleMainTab(); lastFocusArea = '3d'; }
      return;
    }
    if (ctrl && e.code === 'KeyA' && !e.shiftKey && !e.altKey){
      e.preventDefault();
      selectAllVisible();
      lastFocusArea = '3d';
      return;
    }
    if (ctrl){
      const isZ = e.code === 'KeyZ', isY = e.code === 'KeyY';
      if (!isZ && !isY) return;
      e.preventDefault();
      const redo = isY || (isZ && e.shiftKey);
      if (lastFocusArea === 'stereo' && setsModeOn && (redo ? setsRedo.length : setsUndo.length)){
        if (redo) setsRedoStep(); else setsUndoStep();
      } else if (redo) redoSelection(); else undoSelection();
      return;
    }
    if (e.altKey) return;
    if (e.key === 'Escape'){
      if (v3Tool === 'ruler' && (v3Ruler.a || v3Ruler.b)){
        v3Ruler.a = null; v3Ruler.b = null; v3Ruler.aSnap = null; v3Ruler.bSnap = null; setV3Tool('rotate'); v3DrawOverlay(); e.preventDefault(); return;
      }
      if (closeHeaderPops()) return;
      if (typeof closeTzPop === 'function' && closeTzPop()) return;
      if (itemSwitcher){ closeItemSwitcher(); return; }
      if (zPanelOpen){ zPanelOpen = false; renderZChip(); return; }
      if (navMulti.ids.size){ navMulti.ids = new Set(); syncNav(); return; }
      if (setsModeOn && (setsTool || setsDraft)){
        setsTool = null; setsDraft = null; setsDrag = null; setsHover = null;
        hideSetsBadge(); canvas.style.touchAction = ''; renderSetsPanel(); render();
        return;
      }
      if (setsModeOn && selectedSetSel){ selectedSetSel = null; renderSetsPanel(); render(); return; }
      if (v3Drag){ return; }
      const openPanes = panes.filter(p => p.pop && p.pop.classList.contains('visible'));
      if (openPanes.length || v3PopVisible()){
        openPanes.forEach(p => withPane(p, () => hidePointPopover()));
        if (v3PopVisible()) hideV3Pop();
        return;
      }
      if (highlightKeys().size){ setHighlightKeys(new Set()); clearLinkedArea(); return; }
      if (mainSelCount()){ clearSelection(); clearLinkedArea(); return; }
      if (liveTabId() !== MAIN_TAB){ closeItemInPane(focusedPane()); return; }
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && setsModeOn && selectedSetSel){
      e.preventDefault();
      deleteSelectedWindow();
      return;
    }
    if (e.key === 'Delete' && groupsToDelete(null).length >= 2){
      e.preventDefault();
      confirmDeleteGroups(groupsToDelete(null));
      return;
    }
    const onSlider = document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'range';
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.defaultPrevented && !onSlider && typeof windowRange === 'function' && windowRange()){
      e.preventDefault();
      stopWindowPlay();
      stepWindow(e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (e.shiftKey) return;
    switch (e.code){
      case 'Digit1': case 'Numpad1': case 'KeyR': setV3Tool('rotate'); break;
      case 'Digit2': case 'Numpad2': case 'KeyL': setV3Tool('lasso'); break;
      case 'Digit3': case 'Numpad3': case 'KeyB': setV3Tool('box'); break;
      case 'Digit4': case 'Numpad4': setV3Tool('ruler'); break;
      case 'KeyF': v3FitSubset(); break;
      case 'KeyA': selectAllVisible(); lastFocusArea = '3d'; break;
      case 'KeyI': invertSelection(); lastFocusArea = '3d'; break;
      case 'KeyD': v3SetView('plan'); break;
      case 'KeyN': v3SetView('N'); break;
      case 'KeyS': v3SetView('S'); break;
      case 'KeyE': v3SetView('E'); break;
      case 'KeyW': v3SetView('W'); break;
      default: return;
    }
    e.preventDefault();
  });
}

function bindDrop(){
  let depth = 0;
  const show = on => document.body.classList.toggle('drop-active', on);
  window.addEventListener('dragenter', e => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault(); depth++; show(true);
  });
  window.addEventListener('dragover', e => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) show(false); });
  window.addEventListener('drop', async e => {
    if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    e.preventDefault();
    depth = 0; show(false);
    if (anyOverlayOpen()){ showToast('Сначала закройте открытое окно', 'warn'); return; }
    await routeFiles(Array.from(e.dataTransfer.files));
  });
}

function openHelp(){
  document.getElementById('helpBody').innerHTML = LANG === 'en' ? HELP_HTML_EN : HELP_HTML;
  document.getElementById('helpOverlay').classList.add('visible');
}

function headerBlockWidth(el){
  if (!el) return 0;
  const cs = getComputedStyle(el);
  const kids = Array.from(el.children).filter(c => c.offsetParent !== null || getComputedStyle(c).display !== 'none');
  let w = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  kids.forEach(c => { w += c.getBoundingClientRect().width; });
  return Math.ceil(w + Math.max(0, kids.length - 1) * (parseFloat(cs.columnGap) || 0));
}
function headerOverflows(tb){
  const tr = tb.getBoundingClientRect();
  const ts = getComputedStyle(tb);
  const limit = tr.right - (parseFloat(ts.paddingRight) || 0) + 0.5;
  const contentRight = el => {
    let r = -Infinity;
    const walk = node => Array.from(node.children).forEach(c => {
      if (c.classList.contains('hpop') || c.classList.contains('pop-anchor') && !c.offsetWidth) return;
      const b = c.getBoundingClientRect();
      if (!b.width) return;
      if (c.classList.contains('pop-anchor') || c.classList.contains('tb-right')) walk(c); else r = Math.max(r, b.right);
    });
    walk(el);
    return r;
  };
  const imp = document.getElementById('tbImport'), t3 = document.getElementById('tb3d'), right = tb.querySelector('.tb-right');
  const left = el => el ? el.getBoundingClientRect().left : Infinity;
  if (imp && contentRight(imp) > left(t3) + 0.5) return true;
  if (t3 && contentRight(t3) > left(right) + 0.5) return true;
  if (right && contentRight(right) > limit) return true;
  const ct = document.getElementById('chartTools'), brand = tb.querySelector('.tb-brand');
  if (ct && brand && ct.ownerDocument === document && contentRight(ct) > brand.getBoundingClientRect().left + 0.5) return true;
  return false;
}
function syncHeaderColumns(){
  const tb = document.getElementById('toolbar');
  if (!tb || !tb.clientWidth) return;
  const set = z => { for (let k = 1; k <= TB_Z_MAX; k++) tb.classList.toggle('tb-z' + k, k <= z); tb.dataset.z = String(z); };
  for (let z = 0; z <= TB_Z_MAX; z++){
    set(z);
    layoutHeaderColumns();
    if (!headerOverflows(tb)) break;
  }
}
function layoutHeaderColumns(){
  const tb = document.getElementById('toolbar'), grid = document.getElementById('mainGrid');
  if (!tb || !grid) return;
  const cols = getComputedStyle(grid).gridTemplateColumns.split(/\s+/).map(parseFloat);
  if (cols.length < 4 || cols.some(v => !Number.isFinite(v))) return;
  const ts = getComputedStyle(tb);
  const gap = parseFloat(ts.columnGap) || 0;
  const inner = tb.clientWidth - (parseFloat(ts.paddingLeft) || 0) - (parseFloat(ts.paddingRight) || 0);
  const right = tb.querySelector('.tb-right');
  const brand = tb.querySelector('.tb-brand');
  const imp = document.getElementById('tbImport');
  const loose = !tb.dataset.z || tb.dataset.z === '0';
  if (loose) imp.classList.remove('compact');
  let n1 = headerBlockWidth(imp);
  if (cols[0] < n1){ imp.classList.add('compact'); n1 = headerBlockWidth(imp); }
  const t3 = document.getElementById('tb3d'), ct = document.getElementById('chartTools');
  if (loose){ t3.classList.remove('compact'); ct.classList.remove('compact'); }
  let n2 = headerBlockWidth(t3);
  if (n2 > cols[1]){ t3.classList.add('compact'); n2 = headerBlockWidth(t3); }
  const ctHere = ct.ownerDocument === document;
  const nDof = () => (ctHere ? headerBlockWidth(ct) : 0) + (brand ? Math.ceil(brand.getBoundingClientRect().width) : 0)
    + (right ? (parseFloat(getComputedStyle(right).columnGap) || 0) + (parseFloat(getComputedStyle(right).paddingLeft) || 0) : 0);
  let nD = nDof();
  if (ctHere && nD > cols[3]){ ct.classList.add('compact'); nD = nDof(); }
  const c1 = Math.max(cols[0], n1);
  let c4 = Math.max(cols[3], nD);
  const free2 = inner - c1 - cols[2] - c4 - 3 * gap;
  if (free2 < n2) c4 = Math.max(nD, c4 - (n2 - free2));
  let tpl = c1.toFixed(3) + 'px minmax(0,1fr) ' + cols[2].toFixed(3) + 'px ' + c4.toFixed(3) + 'px';
  if (n1 + n2 + nD + cols[2] + 3 * gap > inner || free2 < n2 && c4 <= nD){
    tpl = n1 + 'px ' + n2 + 'px 0px minmax(' + nD + 'px,1fr)';
  }
  if (tb.style.gridTemplateColumns !== tpl) tb.style.gridTemplateColumns = tpl;
}
const TB_Z_MAX = 5;
function bindHeaderColumns(){
  let raf = 0;
  const kick = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; syncHeaderColumns(); }); };
  if (window.ResizeObserver){
    const ro = new ResizeObserver(() => syncHeaderColumns());
    ['side', 'v3Card', 'chartCard', 'toolbar'].forEach(id => { const el = document.getElementById(id); if (el) ro.observe(el); });
  }
  window.addEventListener('resize', kick);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(kick);
  syncHeaderColumns();
}
function initApp(){
  const glOk = v3Init();
  if (glOk){
    v3BuildToolbar();
    v3BindEvents();
  }
  bindV3Info();
  initTabs();
  bindStereoShared();
  bindPointsPop();
  bindReliefPop();
  bindDiagPop();
  bindContourPop();
  bindTerzaghiUI();
  bindMapImport();
  bindTinDialog();
  bindDsBatch();
  bindLayoutUI();
  bindToolbar();
  bindHeaderColumns();
  bindKeys();
  bindDrop();
  { const m = document.querySelector('meta[name="stereonet3d-build"]'); const v = document.getElementById('appVersion'); if (m && v) v.textContent = 'v' + m.content; }
  renderDataList();
  renderFiltersUI();
  renderLegendUI();
  renderViewUI();
  renderSetsPanel();
  renderGroupsPanel();
  setAnalysisTab('flt');
  fitCanvasToContainer();
  renderAllPanes();
  updateEmptyState();
  syncProjectButtons();
  if (glOk) v3Render();
  window.addEventListener('resize', () => { visiblePanes().forEach(p => withPane(p, () => fitCanvasToContainer())); v3Render(); });
  if (document.fonts && document.fonts.load){
    Promise.all(['400 12px "S3D Comic"', '700 12px "S3D Comic"'].map(f => document.fonts.load(f))).then(() => {
      i18nStableRefresh();
      syncHeaderColumns();
      visiblePanes().forEach(p => withPane(p, () => fitCanvasToContainer()));
      renderAllPanes();
      if (glOk) v3Render();
    }).catch(() => {});
  }
}
initApp();

(() => {
  const load = async () => {
    const node = document.getElementById('embeddedProject');
    if (!node){ projLoadHide(); return; }
    try {
      const jsonText = node.textContent;
      if (!projLoad.el){
        let mb = jsonText.length;
        document.querySelectorAll('script[data-s3d-bin]').forEach(n => n.childNodes.forEach(t => { mb += t.length || 0; }));
        mb = Math.round(mb / 1e6);
        if (mb >= PROJ_LOAD_MIN_MB) projLoadShow(projFileTitle(), mb);
      }
      projLoadSet('read', 1, 'Чтение замеров');
      await projYield(true);
      const p = JSON.parse(jsonText);
      let prep;
      projLoadSet('unpack', 0, 'Распаковка каркасов');
      await projYield(true);
      projBinReader = await predecodeProjectBins(p, domBinDecodeAsync, f => projLoadSet('unpack', f, 'Распаковка каркасов'));
      projLoadSet('check', 0.5, 'Проверка данных');
      await projYield(true);
      try { prep = prepareProject(p); } finally { projBinReader = null; }
      if (prep.error){ projLoadHide(); showAppNotice({ title: 'Проект не открыт', lines: [prep.error], okLabel: 'Понятно', cancelLabel: null }); return; }
      projLoadSet('build', 0.1, 'Построение сцены');
      await projYield(true);
      try { applyProject(prep.p); markProjectSaved(); }
      catch (e) { try { resetAll(); } catch (e2) { console.error(e2); } throw e; }
      projLoadSet('build', 0.8, 'Построение сцены');
      await projYield(true);
      projLoadSet('build', 1, 'Готово');
      await projYield(true);
      projLoadHide();
      if (prep.issues.length) setTimeout(() => showAppNotice({ title: 'Проект открыт не полностью', lines: ['Часть проекта не прочитана и пропущена:'],
        nodes: [projectIssuesList(prep.issues)], okLabel: 'Понятно', cancelLabel: null }), 300);
      const path = decodeURIComponent((location.pathname || '').split('/').pop() || '');
      projectName = path.replace(/\.[^.]+$/, '');
      if (projectName) document.title = projectName;
    } catch (e) {
      projLoadHide();
      console.error('Не удалось прочитать вшитый проект:', e);
      showToast('Не удалось открыть данные проекта: ' + e.message, 'warn', 8000);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();
