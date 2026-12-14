const DYNAMIC_FIELD_KEYS = ['set', 'group', 'kin'];
const MAIN_TAB = 'main';
const GROUP_PALETTE = ['#0f6b70', '#c2185b', '#e07a00', '#3a86ff', '#6a994e', '#7b2cbf', '#bc6c25', '#d62828', '#2a9d8f', '#8d5a2b'];
let mainCtx = null;
let groups = [];
let nextGroupId = 1;
let groupsVersion = 0;
let liveCtx = null;
let panes = [];
let livePane = null;
let focusIdx = 0;
let splitMode = 'none';
let paneTemplate = null;
let splitPrevChartW = null;

function ctxCapture(c){
  if (!c) return;
  Object.assign(c, {
    keys: selectedKeySet, selMask, selCount, selMaskStamp, selHistory, selFuture, selVersion, pickedKeys, filters,
    lassoPreviewMask, lassoPreviewVersion, subsetCache, subsetVersion, visMask, visCount, visVersion, visToken,
    zoomLevel, panX, panY, isPanning, panStartX, panStartY, panOriginX, panOriginY, lastRenderedPoles, lasso,
    popoverPin, popoverExpanded, popoverMaxH, popoverRows, lastDensity, densityCache,
    densityRasterCanvas, densityRasterSource, densityRasterKey,
    fractureSets, userPlanes, setSuggestions, highlightedSuggestion, suggestionFillCache, setsAutoEmpty, setsTool,
    selectedSetSel, setsDraft, setsDrag, setsSuppressClick, setsVersion, lastSetsStats, setsHandleHits, setsFillCache,
    setMembership, setsHover, setsDraftStart, setsPlaneLineHits, setsAutoRadius, setsMeanLineHits, setsUndo, setsRedo,
    kin, kinVersion, kinCache, slopeOpts, wedgeCache, terzaghiOn
  });
}
function ctxRestore(c){
  selectedKeySet = c.keys; selMask = c.selMask; selCount = c.selCount; selMaskStamp = c.selMaskStamp;
  selHistory = c.selHistory; selFuture = c.selFuture; selVersion = c.selVersion; pickedKeys = c.pickedKeys;
  filters = c.filters || (c.filters = []);
  lassoPreviewMask = c.lassoPreviewMask; lassoPreviewVersion = c.lassoPreviewVersion;
  subsetCache = c.subsetCache; subsetVersion = c.subsetVersion;
  visMask = c.visMask; visCount = c.visCount; visVersion = c.visVersion; visToken = c.visToken;
  zoomLevel = c.zoomLevel; panX = c.panX; panY = c.panY; isPanning = c.isPanning;
  panStartX = c.panStartX; panStartY = c.panStartY; panOriginX = c.panOriginX; panOriginY = c.panOriginY;
  lastRenderedPoles = c.lastRenderedPoles; lasso = c.lasso;
  popoverPin = c.popoverPin; popoverExpanded = c.popoverExpanded; popoverMaxH = c.popoverMaxH; popoverRows = c.popoverRows;
  lastDensity = c.lastDensity; densityCache = c.densityCache;
  densityRasterCanvas = c.densityRasterCanvas; densityRasterSource = c.densityRasterSource; densityRasterKey = c.densityRasterKey;
  fractureSets = c.fractureSets; userPlanes = c.userPlanes; setSuggestions = c.setSuggestions;
  highlightedSuggestion = c.highlightedSuggestion; suggestionFillCache = c.suggestionFillCache; setsAutoEmpty = c.setsAutoEmpty;
  setsTool = c.setsTool; selectedSetSel = c.selectedSetSel; setsDraft = c.setsDraft; setsDrag = c.setsDrag;
  setsSuppressClick = c.setsSuppressClick; setsVersion = c.setsVersion; lastSetsStats = c.lastSetsStats;
  setsHandleHits = c.setsHandleHits; setsFillCache = c.setsFillCache; setMembership = c.setMembership;
  setsHover = c.setsHover; setsDraftStart = c.setsDraftStart; setsPlaneLineHits = c.setsPlaneLineHits;
  setsAutoRadius = c.setsAutoRadius; setsMeanLineHits = c.setsMeanLineHits; setsUndo = c.setsUndo; setsRedo = c.setsRedo;
  kin = c.kin; kinVersion = c.kinVersion; kinCache = c.kinCache; slopeOpts = c.slopeOpts; wedgeCache = c.wedgeCache;
  terzaghiOn = !!c.terzaghiOn;
  if (selMaskStamp !== rowsVersion || !selMask || selMask.length !== allData.length) rebuildSelMask();
}
function makeTabCtx(id, src, keys){
  if (src && src === liveCtx) ctxCapture(src);
  const cloneSets = list => (list || []).map(x => ({ ...JSON.parse(JSON.stringify(x)), id: setsNextId++ }));
  return {
    id,
    keys: new Set(keys || []), selMask: new Uint8Array(0), selCount: 0, selMaskStamp: -1, selHistory: [], selFuture: [],
    selVersion: nextVer(), pickedKeys: new Set(), filters: [], lassoPreviewMask: null, lassoPreviewVersion: 0,
    subsetCache: { key: '', rows: [] }, subsetVersion: 0, visMask: new Uint8Array(0), visCount: 0, visVersion: -1, visToken: 0,
    zoomLevel: 1, panX: 0, panY: 0, isPanning: false, panStartX: 0, panStartY: 0, panOriginX: 0, panOriginY: 0,
    lastRenderedPoles: [], lasso: null, popoverPin: null, popoverExpanded: false, popoverMaxH: null, popoverRows: [],
    lastDensity: null, densityCache: null, densityRasterCanvas: null, densityRasterSource: null, densityRasterKey: '',
    fractureSets: src ? cloneSets(src.fractureSets) : [], userPlanes: src ? cloneSets(src.userPlanes) : [],
    setSuggestions: [], highlightedSuggestion: null, suggestionFillCache: { key: null, sg: null, canvas: null },
    setsAutoEmpty: false, setsTool: null, selectedSetSel: null, setsDraft: null, setsDrag: null, setsSuppressClick: false,
    setsVersion: nextVer(), lastSetsStats: null, setsHandleHits: [], setsFillCache: { key: '', canvas: null },
    setMembership: { data: null, version: -1, map: null }, setsHover: null, setsDraftStart: null, setsPlaneLineHits: [],
    setsAutoRadius: src ? src.setsAutoRadius : 10, setsMeanLineHits: [], setsUndo: [], setsRedo: [],
    kin: { ...(src ? src.kin : KIN_DEFAULTS) }, kinVersion: nextVer(), kinCache: { key: '', res: null },
    slopeOpts: { ...(src ? src.slopeOpts : SLOPE_DEFAULTS) }, wedgeCache: { key: '', res: null },
    terzaghiOn: false
  };
}

function isDsItem(id){ return typeof id === 'string' && id !== MAIN_TAB && id.charAt(0) === 'd'; }
function dsItemId(ds){ return 'd' + ds.id; }
function dsOfItem(id){
  if (!isDsItem(id)) return null;
  const n = Number(id.slice(1));
  return datasets.find(d => d.id === n) || null;
}
function dsCtx(ds){
  if (!ds.ctx) ds.ctx = makeTabCtx(dsItemId(ds), null, []);
  return ds.ctx;
}
function groupById(id){ return groups.find(g => g.id === id) || null; }
function itemExists(id){ return id === MAIN_TAB || !!groupById(id) || !!dsOfItem(id); }
function tabCtx(id){
  if (id === MAIN_TAB) return mainCtx;
  const g = groupById(id);
  if (g) return g.ctx;
  const ds = dsOfItem(id);
  return ds ? dsCtx(ds) : mainCtx;
}
function itemCtxIfAny(id){
  if (id === MAIN_TAB) return mainCtx;
  const g = groupById(id);
  if (g) return g.ctx;
  const ds = dsOfItem(id);
  return ds ? ds.ctx || null : null;
}
function itemKind(id){
  if (id === MAIN_TAB) return 'main';
  if (groupById(id)) return 'group';
  const ds = dsOfItem(id);
  return ds ? (ds.kind === 'hole' ? 'hole' : 'map') : null;
}
function tabName(id){
  if (id === MAIN_TAB) return 'Выборка';
  const g = groupById(id);
  if (g) return g.name;
  const ds = dsOfItem(id);
  return ds ? ds.name : '?';
}
const ITEM_KIND_WORD = { main: 'Выборка', group: 'Группа', hole: 'Скважина', map: 'Картирование' };
function itemTitle(id){
  const k = itemKind(id);
  return !k || k === 'main' ? 'Выборка' : ITEM_KIND_WORD[k] + ' «' + tabName(id) + '»';
}
const MAIN_ICON_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-dasharray="3 2.6"><path d="M5 12c0-4 3.5-7 8-7s7 2.5 7 5.5-3 6-7.5 6c-2 0-3.5-.5-4.5-1.2"/></svg>';
function setItemIcon(el, id){
  const k = itemKind(id) || 'main';
  el.className = 'it-ic ' + k;
  el.innerHTML = k === 'main' ? MAIN_ICON_SVG : '';
  if (k === 'group') el.style.setProperty('--c', groupById(id).color); else el.style.removeProperty('--c');
  return el;
}
function itemIcon(id){ return setItemIcon(document.createElement('span'), id); }
function itemMemberMask(id){
  const g = groupById(id);
  if (g) return groupMemberMask(g);
  const ds = dsOfItem(id);
  return ds ? dsMemberMask(ds) : null;
}
function dsMemberMask(ds){
  if (!ds.memMask || ds.memStamp !== rowsVersion || ds.memMask.length !== allData.length){
    const m = new Uint8Array(allData.length);
    let n = 0;
    for (let i = 0; i < allData.length; i++) if (allData[i].ds === ds.id){ m[i] = 1; n++; }
    ds.memMask = m; ds.memCount = n; ds.memStamp = rowsVersion;
  }
  return ds.memMask;
}
function itemCount(id){
  if (id === MAIN_TAB) return mainSelCount();
  const g = groupById(id);
  if (g){ groupMemberMask(g); return g.memCount; }
  const ds = dsOfItem(id);
  return ds ? ds.count || 0 : 0;
}
function allTabCtxs(){
  if (!mainCtx) return [];
  return [mainCtx].concat(groups.map(g => g.ctx), datasets.filter(d => d.ctx).map(d => d.ctx));
}
function kinShownAnywhere(){
  return allTabCtxs().some(c => { const k = c === liveCtx ? kin : c.kin; return !!(k && k.show); });
}
function focusedPane(){ return panes[focusIdx] || null; }
function liveTabId(){ return liveCtx ? liveCtx.id : MAIN_TAB; }
function liveGroup(){ return liveCtx && liveCtx.id !== MAIN_TAB ? groupById(liveCtx.id) : null; }
function liveMemberMask(){ return liveCtx ? itemMemberMask(liveCtx.id) : null; }
function ctxMemKey(id){
  if (id === MAIN_TAB) return 's' + (!mainCtx || liveCtx === mainCtx ? selVersion : mainCtx.selVersion);
  const g = groupById(id);
  if (g) return 'm' + g.memVersion;
  return 'r' + rowsVersion;
}
function liveMemKey(){ return ctxMemKey(liveTabId()); }
function isPassive(){
  const fp = focusedPane();
  if (!fp || !liveCtx) return false;
  return livePane !== fp || liveCtx !== tabCtx(fp.tabId);
}
function loadCtx(c){
  if (!c || c === liveCtx) return;
  ctxCapture(liveCtx);
  ctxRestore(c);
  liveCtx = c;
}
function withCtx(c, fn){
  const prev = liveCtx;
  loadCtx(c);
  try { return fn(); } finally { loadCtx(prev); }
}
function forEachTabCtx(fn){ allTabCtxs().forEach(c => withCtx(c, () => fn(c))); }
function paneUse(p){
  if (!p || p === livePane) return;
  livePane = p;
  canvas = p.plot; ctx = p.ctx2d; chartCanvasWrap = p.wrap;
  densityScale = p.dscale; densityScaleBar = p.dbar; densityScaleTicks = p.dticks;
  cursorReadout = p.readout; cursorDipEl = p.rdip; cursorDipDirEl = p.rdd;
  zoomInBtn = p.zin; zoomOutBtn = p.zout; zoomBadge = p.zbadge;
  pointPopover = p.pop; pointPopoverBody = p.popBody; pointPopoverCount = p.popCount; pointPopoverClose = p.popClose;
  pointPopoverExpand = p.popExpand; pointPopoverGrip = p.popGrip; pointPopoverActions = p.popActions;
  lassoLayer = p.lassoLayer; lassoPath = p.lassoPath; setsBadgeEl = p.badge;
}
function withPane(p, fn){
  if (!p || (p === livePane && liveCtx === tabCtx(p.tabId))) return fn();
  const prevPane = livePane, prevCtx = liveCtx;
  paneUse(p);
  loadCtx(tabCtx(p.tabId));
  try { return fn(); } finally { loadCtx(prevCtx); paneUse(prevPane); }
}
function livePaneRoot(){ return livePane ? livePane.root : null; }
function visiblePanes(){ return splitMode === 'none' ? panes.slice(0, 1) : panes.slice(0, 2); }
function renderAllPanes(){
  if (!panes.length){ render(); if (typeof updateSubsetMeta === 'function') updateSubsetMeta(); return; }
  visiblePanes().forEach(p => withPane(p, () => {
    render(); updateSubsetMeta();
    if (typeof renderPaneLegend === 'function') renderPaneLegend(p);
    if (typeof renderPaneBadges === 'function') renderPaneBadges(p);
    if (typeof renderPaneTools === 'function') renderPaneTools(p);
    if (typeof renderSelBar === 'function') renderSelBar(p);
    if (typeof renderCondCaption === 'function') renderCondCaption(p);
  }));
  if (typeof syncLinkPickBtn === 'function') syncLinkPickBtn();
}
function forgetKeysInTabs(keys){
  allTabCtxs().forEach(c => {
    const set = c === liveCtx ? selectedKeySet : c.keys;
    keys.forEach(k => set.delete(k));
    if (c !== liveCtx) c.pickedKeys.forEach(k => { if (keys.has(k)) c.pickedKeys.delete(k); });
  });
  groups.forEach(g => {
    if (![...keys].some(k => g.members.has(k))) return;
    setGroupMembers(g, [...g.members].filter(k => !keys.has(k)));
  });
}
function forEachItemFilters(fn){
  allTabCtxs().forEach(c => {
    const cur = c === liveCtx ? filters : (c.filters || []);
    const next = fn(cur, c);
    if (Array.isArray(next)){ if (c === liveCtx) filters = next; else c.filters = next; }
  });
}
function anyItemFilter(pred){
  return allTabCtxs().some(c => (c === liveCtx ? filters : (c.filters || [])).some(pred));
}
function syncCatFiltersAll(keys){
  allTabCtxs().forEach(c => {
    if ((c === liveCtx ? filters : (c.filters || [])).some(f => f.type === 'cat' && (!keys || keys.includes(f.key)))) withCtx(c, () => syncCatFilters());
  });
}
const itemFltCountCache = new Map();
function itemFilterCount(id){
  const c = itemCtxIfAny(id);
  if (!c || !allData.length) return 0;
  const live = c === liveCtx;
  const list = live ? filters : (c.filters || []);
  if (!list.length) return 0;
  const key = [ctxMemKey(id), dataVersion, filterVersion, rowsVersion, groupsVersion,
    live ? setsVersion : c.setsVersion, live ? kinVersion : c.kinVersion].join('|');
  const hit = itemFltCountCache.get(id);
  if (hit && hit.key === key && hit.c === c) return hit.n;
  const n = withCtx(c, () => activeItemFilters().length);
  itemFltCountCache.set(id, { key, c, n });
  return n;
}
function navOrder(){
  return datasets.filter(d => d.kind !== 'hole').map(dsItemId)
    .concat(datasets.filter(d => d.kind === 'hole').map(dsItemId), [MAIN_TAB], groups.map(g => g.id));
}

let v3VisCache = { key: '', mask: new Uint8Array(0), count: 0, token: 0 };
function v3VisibleMask(){
  const base = ensureBase();
  const ids = panes.length ? visiblePanes().map(p => p.tabId) : [MAIN_TAB];
  const solo = soloGroupMask();
  const key = dataVersion + '|' + filterVersion + '|' + rowsVersion + '|' + ids.map(id => id + ':' + ctxMemKey(id)).join(',') + '|' + (solo ? soloMaskCache.key : '');
  if (v3VisCache.key === key && v3VisCache.mask.length === allData.length) return v3VisCache.mask;
  const n = allData.length;
  const inItem = new Uint8Array(n), shown = new Uint8Array(n);
  ids.forEach(id => withCtx(tabCtx(id), () => {
    ensureVisibility();
    const mem = liveMemberMask() || selMask;
    for (let i = 0; i < n; i++) if (mem[i]){ inItem[i] = 1; if (visMask[i]) shown[i] = 1; }
  }));
  const dsp = dsPassMask();
  const out = new Uint8Array(n);
  let cnt = 0;
  for (let i = 0; i < n; i++) if (base[i] && (!dsp || dsp[i]) && (!inItem[i] || shown[i]) && (!solo || solo[i])){ out[i] = 1; cnt++; }
  v3VisCache = { key, mask: out, count: cnt, token: nextVer() };
  return out;
}

function makePane(root, index){
  const q = r => root.querySelector('[data-r="' + r + '"]');
  const p = { index, root, tabId: MAIN_TAB, resTimer: 0,
    head: q('head'), title: q('title'), sub: q('sub'), clear: q('clear'), wrap: q('wrap'), plot: q('plot'),
    nav: q('nav'), prev: q('prev'), next: q('next'), item: q('item'), ic: q('ic'), n: q('n'),
    dscale: q('dscale'), dbar: q('dbar'), dticks: q('dticks'), snap: q('snap'), xlsx: q('xlsx'), badge: q('badge'),
    readout: q('readout'), rdip: q('rdip'), rdd: q('rdd'), zbadge: q('zbadge'), zout: q('zout'), zin: q('zin'),
    pop: q('pop'), popCount: q('popCount'), popExpand: q('popExpand'), popClose: q('popClose'),
    popBody: q('popBody'), popActions: q('popActions'), popGrip: q('popGrip'),
    wup: q('wup'), wplay: q('wplay'), wdown: q('wdown'), rec: q('rec'), legend: q('legend'), badges: q('badges'), link: q('link'),
    picked: q('picked'), pickedDensity: q('pickedDensity'),
    close: q('close'), pgrip: q('pgrip'), tools: q('tools'), over: q('over'), selbar: q('selbar'), cond: q('cond'),
    info: q('info'), infoOn: false, infoTok: null, selBox: null, popKind: 'sel', popTok: null, pickedOn: false, pickedSum: false };
  p.ctx2d = p.plot.getContext('2d');
  try {
    const RO = (root.ownerDocument.defaultView || window).ResizeObserver || ResizeObserver;
    p.ro = new RO(() => scheduleCircleRefit());
    [p.tools, p.badges, p.selbar, p.legend, p.cond].forEach(e => { if (e) p.ro.observe(e); });
  } catch (e) {}
  const ll = makeLassoLayer(p.wrap);
  p.lassoLayer = ll.layer; p.lassoPath = ll.path;
  return p;
}
function bindPane(p){
  p.root.addEventListener('pointerdown', () => focusPane(p), true);
  if (p.link) p.link.addEventListener('click', e => { e.stopPropagation(); toggleLinkPick(); });
  if (p.picked) p.picked.addEventListener('click', e => { e.stopPropagation(); p.pickedOn = !p.pickedOn; if (!p.pickedOn) p.pickedSum = false; syncLinkPickBtn(); renderAllPanes(); });
  if (p.pickedDensity) p.pickedDensity.addEventListener('click', e => { e.stopPropagation(); p.pickedSum = !p.pickedSum; if (p.pickedSum) p.pickedOn = true; syncLinkPickBtn(); renderAllPanes(); });
  bindItemDropTarget(p.root, () => p);
  p.root.addEventListener('contextmenu', e => {
    e.preventDefault();
    focusPane(p);
    if (e.target.closest && e.target.closest('.pane-head')) return;
    showChartContextMenu(e);
  });
  p.prev.addEventListener('click', e => { e.stopPropagation(); stepPaneItem(p, -1); });
  p.next.addEventListener('click', e => { e.stopPropagation(); stepPaneItem(p, 1); });
  p.item.addEventListener('click', e => { e.stopPropagation(); toggleItemSwitcher(p); });
  p.close.addEventListener('click', e => { e.stopPropagation(); closeItemInPane(p); });
  bindPillGrip(p);
  bindPaneSets(p);
  bindPaneStereo(p);
  p.snap.addEventListener('click', () => withPane(p, () => saveSnapshot()));
  p.wup.addEventListener('click', () => { stopWindowPlay(); stepWindow(-1); });
  p.wdown.addEventListener('click', () => { stopWindowPlay(); stepWindow(1); });
  p.wplay.addEventListener('click', () => { if (windowPlayTimer) stopWindowPlay(); else startWindowPlay(); });
  p.xlsx.addEventListener('click', () => withPane(p, () => exportXlsx()));
  if (p.rec) p.rec.addEventListener('click', e => { e.stopPropagation(); showRecMenu(p, p.rec); });
  const copyBtn = p.root.querySelector('[data-r="copyimg"]'), dipsBtn = p.root.querySelector('[data-r="dips"]');
  if (copyBtn) copyBtn.addEventListener('click', () => withPane(p, () => copySnapshot()));
  if (dipsBtn) dipsBtn.addEventListener('click', () => withPane(p, () => exportDips8()));
  p.clear.addEventListener('click', () => withPane(p, () => { clearSelection(); lastFocusArea = '3d'; }));
}
function ensurePane1(){
  if (panes[1]) return panes[1];
  const root = paneTemplate.cloneNode(true);
  root.id = 'pane1';
  document.getElementById('panes').appendChild(root);
  const p = makePane(root, 1);
  panes[1] = p;
  bindPane(p);
  return p;
}
function initTabs(){
  mainCtx = { id: MAIN_TAB };
  liveCtx = mainCtx;
  ctxCapture(mainCtx);
  const root0 = document.getElementById('pane0');
  const tpl = root0.cloneNode(true);
  tpl.removeAttribute('id');
  tpl.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
  tpl.classList.remove('focused');
  paneTemplate = tpl;
  panes = [makePane(root0, 0)];
  livePane = null;
  paneUse(panes[0]);
  bindPane(panes[0]);
  document.querySelectorAll('#splitBtns button').forEach(b => b.addEventListener('click', () => setSplit(b.dataset.split)));
  bindItemDropTarget(document.getElementById('v3Card'), () => focusedPane());
  syncNav();
  syncV3ToolbarForTab();
}
function closeItemInPane(p){
  p = p || focusedPane();
  if (!p) return;
  withPane(p, () => hidePointPopover());
  const other = visiblePanes().find(x => x !== p && x.tabId === MAIN_TAB);
  if (other){ focusPane(other); setSplit('none'); return; }
  if (focusedPane() !== p) focusPane(p);
  openItem(MAIN_TAB, p);
}
function focusPane(p){
  if (!p || focusedPane() === p) return;
  if (lasso) endLasso(null, false);
  closeItemSwitcher();
  focusIdx = p.index;
  paneUse(p);
  loadCtx(tabCtx(p.tabId));
  afterFocusChange();
}
function afterFocusChange(){
  panes.forEach(x => x.root.classList.toggle('focused', x === focusedPane()));
  hideCtxMenu();
  syncNav();
  renderAnalysisForFocus();
  syncV3ToolbarForTab();
  invalidate('selection', 'colors', 'filter', 'tab');
}
function openItem(id, target){
  if (!itemExists(id) || !panes.length) return;
  const vis = visiblePanes();
  const p = target && vis.includes(target) ? target : focusedPane();
  const other = vis.find(x => x !== p && x.tabId === id);
  if (other){
    if (!target){ focusPane(other); return; }
    setPaneItem(other, p.tabId);
  }
  if (p.tabId !== id) setPaneItem(p, id);
  if (focusedPane() !== p) focusPane(p);
  else afterFocusChange();
}
function setPaneItem(p, id){
  if (p.tabId === id) return;
  if (id === MAIN_TAB && p.tabId !== MAIN_TAB) p.backItem = p.tabId;
  if (lasso && p === livePane) endLasso(null, false);
  withPane(p, () => hidePointPopover());
  if (p === focusedPane() && p === livePane){
    ctxCapture(liveCtx);
    p.tabId = id;
    const c = tabCtx(id);
    ctxRestore(c);
    liveCtx = c;
    applyViewTransform();
  } else {
    p.tabId = id;
    withPane(p, () => applyViewTransform());
  }
  invalidate('tab');
}
function stepPaneItem(p, dir){
  const order = navOrder();
  if (order.length < 2) return;
  const taken = new Set(visiblePanes().filter(x => x !== p).map(x => x.tabId));
  let i = order.indexOf(p.tabId);
  for (let k = 0; k < order.length; k++){
    i = (i + dir + order.length) % order.length;
    if (!taken.has(order[i])){ openItem(order[i], p); return; }
  }
}
function forgetItem(id){
  visiblePanes().filter(p => p.tabId === id).forEach(p => {
    const used = new Set(visiblePanes().map(x => x.tabId));
    const repl = [MAIN_TAB].concat(navOrder()).find(x => x !== id && !used.has(x));
    if (repl == null){
      if (p === focusedPane()) focusPane(visiblePanes().find(x => x !== p));
      setSplit('none');
      return;
    }
    setPaneItem(p, repl);
    if (p === focusedPane()) afterFocusChange();
  });
  panes.forEach(p => { if (p.tabId === id && !visiblePanes().includes(p)) p.tabId = MAIN_TAB; });
}
function openItemInOtherPane(id){
  if (splitMode === 'none') setSplit('v');
  if (splitMode === 'none') return;
  const other = visiblePanes().find(p => p !== focusedPane());
  if (other) openItem(id, other);
}
function splitTarget(cur){ return cur !== MAIN_TAB ? MAIN_TAB : splitCandidate(cur); }
function splitCandidate(cur){
  const order = navOrder();
  const i = Math.max(0, order.indexOf(cur));
  for (let k = 1; k < order.length; k++){ const id = order[(i + k) % order.length]; if (id !== cur) return id; }
  return null;
}
function widenChartForTwin(){
  const grid = document.getElementById('mainGrid');
  const v3w = document.getElementById('v3Card').clientWidth;
  const want = Math.min(1150, chartCard.clientWidth + Math.max(0, v3w - 400));
  if (want > chartCard.clientWidth + 40){
    const gw = grid.getBoundingClientRect().width;
    grid.style.setProperty('--chart-w', clamp(want / gw * 100, 30, 75).toFixed(1) + '%');
  }
}
function setSplit(mode){
  if (mode === splitMode){ renderSplitBtns(); return; }
  let focusNew = false;
  if (mode !== 'none'){
    const p1 = ensurePane1();
    if (splitMode === 'none'){
      const cand = splitTarget(panes[0].tabId);
      if (cand == null){
        showToast('Второй диаграмме пока нечего показать — загрузите замеры', 'warn', 3500);
        renderSplitBtns();
        return;
      }
      p1.tabId = cand;
      focusNew = true;
    }
  } else if (focusIdx === 1){
    ctxCapture(liveCtx);
    panes[0].tabId = panes[1].tabId;
    focusIdx = 0;
    paneUse(panes[0]);
    withPane(panes[0], () => applyViewTransform());
  }
  if (mode === 'none' && panes[1]) withPane(panes[1], () => hidePointPopover());
  closeItemSwitcher();
  const grid = document.getElementById('mainGrid');
  if (diagDoc()){
  } else if (mode === 'none'){
    if (splitPrevChartW != null){
      if (splitPrevChartW) grid.style.setProperty('--chart-w', splitPrevChartW); else grid.style.removeProperty('--chart-w');
      splitPrevChartW = null;
    }
  } else {
    if (splitPrevChartW == null) splitPrevChartW = grid.style.getPropertyValue('--chart-w');
    if (mode === 'v') widenChartForTwin();
  }
  splitMode = mode;

  const host = document.getElementById('panes');
  document.getElementById('panesArea').classList.toggle('twin', mode === 'v');
  chartCard.classList.toggle('split', mode !== 'none');
  host.classList.toggle('split-v', mode === 'v');
  host.classList.toggle('split-h', mode === 'h');
  if (panes[1]) panes[1].root.hidden = mode === 'none';
  if (focusNew && panes[1]) focusPane(panes[1]);
  panes.forEach(x => x.root.classList.toggle('focused', x === focusedPane()));
  renderSplitBtns();
  syncNav();
  renderAnalysisForFocus();
  requestAnimationFrame(() => {
    if (mode === 'v' && host.clientWidth / 2 < 300 && !document.getElementById('analysis').classList.contains('collapsed')) setAnalysisCollapsed(true, true);
    else if (mode === 'none' && analysisAutoCollapsed) setAnalysisCollapsed(false);
    requestAnimationFrame(() => {
      visiblePanes().forEach(p => withPane(p, () => { fitCanvasToContainer(); applyViewTransform(); }));
      renderAllPanes();
      if (typeof renderWindowCol === 'function') renderWindowCol();
      if (typeof updateWindowNav === 'function') updateWindowNav();
      invalidate('tab');
    });
  });
}
function renderSplitBtns(){
  syncLinkPickBtn();
  document.querySelectorAll('#splitBtns button').forEach(b => b.classList.toggle('active', b.dataset.split === splitMode));
}

let dragItemId = null;
function makeItemDraggable(el, id){
  el.draggable = true;
  el.addEventListener('dragstart', e => {
    if (e.target.closest && e.target.closest('input')){ e.preventDefault(); return; }
    dragItemId = id;
    try { e.dataTransfer.setData('text/plain', 's3d-item:' + id); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
    document.body.classList.add('item-dragging');
  });
  el.addEventListener('dragend', () => { dragItemId = null; endItemDrag(); });
}
function endItemDrag(){
  document.body.classList.remove('item-dragging');
  document.querySelectorAll('.drop-target').forEach(x => x.classList.remove('drop-target'));
}
function bindItemDropTarget(el, paneOf){
  el.addEventListener('dragover', e => {
    if (dragItemId == null) return;
    const p = paneOf(e);
    if (!p) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch (err) {}
    panes.forEach(x => x.root.classList.toggle('drop-target', x === p));
  });
  el.addEventListener('drop', e => {
    if (dragItemId == null) return;
    const p = paneOf(e);
    if (!p) return;
    e.preventDefault();
    e.stopPropagation();
    const id = dragItemId;
    dragItemId = null;
    endItemDrag();
    openItem(id, p);
  });
}

let itemSwitcher = null;
function closeItemSwitcher(){ if (itemSwitcher) itemSwitcher.close(); }
function toggleItemSwitcher(p){
  if (itemSwitcher && itemSwitcher.pane === p){ closeItemSwitcher(); return; }
  closeItemSwitcher();
  hideCtxMenu();
  const pop = makeEl('div', 'isw');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Что показать на диаграмме');
  const q = document.createElement('input');
  q.type = 'text'; q.className = 'isw-q'; q.placeholder = 'Найти скважину, группу, набор…';
  q.setAttribute('aria-label', 'Поиск');
  pop.appendChild(q);
  const list = makeEl('div', 'isw-list');
  pop.appendChild(list);
  const other = visiblePanes().find(x => x !== p);
  const otherWord = !other ? '' : splitMode === 'v' ? (p.index === 0 ? 'справа' : 'слева') : (p.index === 0 ? 'снизу' : 'сверху');
  const sections = [
    ['', [MAIN_TAB]],
    ['Группы', groups.map(g => g.id)],
    ['Картирование', datasets.filter(d => d.kind !== 'hole').map(dsItemId)],
    ['Скважины', datasets.filter(d => d.kind === 'hole').map(dsItemId)]
  ];
  const rows = [];
  sections.forEach(([title, ids]) => {
    if (!ids.length) return;
    const sec = makeEl('div', 'isw-sec');
    if (title) sec.appendChild(makeEl('div', 'isw-cap', title));
    ids.forEach(id => {
      const b = makeEl('button', 'isw-row' + (id === p.tabId ? ' cur' : ''));
      b.type = 'button';
      b.appendChild(itemIcon(id));
      b.appendChild(makeEl('span', 'isw-name', tabName(id)));
      if (other && other.tabId === id) b.appendChild(makeEl('span', 'isw-tag', otherWord));
      if (itemFilterCount(id)) b.appendChild(makeEl('span', 'nav-flt on', '')).title = 'Есть фильтры';
      b.appendChild(makeEl('span', 'isw-n', String(itemCount(id))));
      b.addEventListener('click', () => { closeItemSwitcher(); openItem(id, p); });
      b._name = tabName(id).toLowerCase();
      sec.appendChild(b);
      rows.push(b);
    });
    list.appendChild(sec);
  });
  let hl = null;
  const setHl = b => {
    if (hl) hl.classList.remove('hl');
    hl = b;
    if (b){ b.classList.add('hl'); b.scrollIntoView({ block: 'nearest' }); }
  };
  const visibleRows = () => rows.filter(b => b.style.display !== 'none');
  const filterRows = () => {
    const s = q.value.trim().toLowerCase();
    rows.forEach(b => { b.style.display = !s || b._name.includes(s) ? '' : 'none'; });
    list.querySelectorAll('.isw-sec').forEach(sec => { sec.hidden = !Array.from(sec.querySelectorAll('.isw-row')).some(b => b.style.display !== 'none'); });
    const vr = visibleRows();
    setHl(s ? vr[0] || null : vr.find(b => b.classList.contains('cur')) || vr[0] || null);
  };
  q.addEventListener('input', filterRows);
  q.addEventListener('keydown', e => {
    const vr = visibleRows();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      e.preventDefault();
      if (!vr.length) return;
      const i = vr.indexOf(hl);
      setHl(vr[(i + (e.key === 'ArrowDown' ? 1 : -1) + vr.length) % vr.length]);
    } else if (e.key === 'Enter'){
      e.preventDefault();
      if (hl) hl.click();
    } else if (e.key === 'Escape'){
      e.preventDefault();
      e.stopPropagation();
      closeItemSwitcher();
    }
  });
  p.item.ownerDocument.body.appendChild(pop);
  const r = p.item.getBoundingClientRect();
  const w = pop.offsetWidth;
  pop.style.left = Math.round(clamp(r.left + r.width / 2 - w / 2, 8, winOf(pop).innerWidth - w - 8)) + 'px';
  pop.style.top = Math.round(r.bottom + 6) + 'px';
  pop.style.maxHeight = Math.max(200, winOf(pop).innerHeight - r.bottom - 20) + 'px';
  filterRows();
  q.focus();
  const onDown = ev => { if (!pop.contains(ev.target) && !p.item.contains(ev.target)) closeItemSwitcher(); };
  document.addEventListener('pointerdown', onDown, true);
  p.item.setAttribute('aria-expanded', 'true');
  itemSwitcher = { pane: p, el: pop, close(){
    pop.remove();
    document.removeEventListener('pointerdown', onDown, true);
    p.item.setAttribute('aria-expanded', 'false');
    itemSwitcher = null;
  } };
}

function bindItemRow(row, id){
  row.dataset.item = String(id);
  row.tabIndex = -1;
  row.classList.add('nav-row');
  row.addEventListener('mousedown', e => { if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault(); });
  row.addEventListener('click', e => {
    if (e.target.closest('button, input, select, label')) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey){ navMultiClick(id, e); focusNavRow(id); return; }
    const had = navMulti.ids.size > 0;
    navMulti.ids = new Set();
    navMulti.anchor = id;
    openItem(id);
    if (had) syncNav();
    focusNavRow(id);
  });
  row.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); showItemMenu(e, id); });
  row.addEventListener('keydown', e => navRowKey(e, id));
  makeItemDraggable(row, id);
}
function navRowEl(id){ return document.querySelector('#side [data-item="' + String(id) + '"]'); }
function flashNavRow(id){
  requestAnimationFrame(() => {
    const r = navRowEl(id);
    if (!r) return;
    const sec = r.closest('.side-sec.closed');
    if (sec) sec.classList.remove('closed');
    r.scrollIntoView({ block: 'nearest' });
    r.classList.remove('flash');
    void r.offsetWidth;
    r.classList.add('flash');
    setTimeout(() => r.classList.remove('flash'), 1400);
  });
}
function focusNavRow(id){
  let r = navRowEl(id);
  const ds = dsOfItem(id);
  if (!r && ds && dataListCollapsed[ds.kind === 'hole' ? 'hole' : 'map']){
    dataListCollapsed[ds.kind === 'hole' ? 'hole' : 'map'] = false;
    renderDataList();
    r = navRowEl(id);
  }
  if (!r) return;
  const sec = r.closest('.side-sec.closed');
  if (sec) sec.classList.remove('closed');
  if (document.activeElement !== r) r.focus({ preventScroll: true });
  r.scrollIntoView({ block: 'nearest' });
}
function navRowKey(e, id){
  if (e.altKey || e.target !== e.currentTarget) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
    e.preventDefault();
    const order = navOrder();
    const j = order.indexOf(id) + (e.key === 'ArrowDown' ? 1 : -1);
    if (j < 0 || j >= order.length) return;
    navMulti.ids = new Set();
    navMulti.anchor = order[j];
    openItem(order[j]);
    focusNavRow(order[j]);
  } else if (e.key === 'Enter'){
    e.preventDefault();
    openItem(id);
  } else if (e.key === 'F2'){
    e.preventDefault();
    startItemRename(id);
  } else if (e.key === 'Delete' && groupById(id)){
    e.preventDefault();
    confirmDeleteGroups(groupsToDelete(groupById(id)));
  } else if (e.key === 'Escape' && navMulti.ids.size){
    e.preventDefault();
    e.stopPropagation();
    navMulti.ids = new Set();
    syncNav();
  }
}
function syncNav(){
  const fp = focusedPane();
  const cur = fp ? String(fp.tabId) : null;
  const shown = new Set(visiblePanes().filter(p => p !== fp).map(p => String(p.tabId)));
  const multi = new Set(Array.from(navMultiIds()).map(String));
  document.querySelectorAll('#side [data-item]').forEach(r => {
    const id = r.dataset.item;
    r.classList.toggle('cur', id === cur);
    r.classList.toggle('shown', shown.has(id));
    r.classList.toggle('multi', multi.has(id));
    if (id === cur) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current');
    const fl = r.querySelector('.nav-flt');
    if (fl){
      const n = itemFilterCount(id === MAIN_TAB ? MAIN_TAB : (isDsItem(id) ? id : Number(id)));
      fl.classList.toggle('on', n > 0);
      fl.title = n ? 'Фильтры: ' + n : '';
    }
  });
  renderNavMulti();
}
function startItemRename(id){
  if (id === MAIN_TAB || !itemExists(id)) return;
  const row = navRowEl(id);
  const span = row && row.querySelector('.nav-name');
  if (!span){ renameItemPrompt(id); return; }
  row.draggable = false;
  const inp = document.createElement('input');
  inp.type = 'text'; inp.className = 'grp-name-input'; inp.value = tabName(id); inp.maxLength = groupById(id) ? 40 : 60;
  span.replaceWith(inp);
  inp.focus(); inp.select();
  let done = false;
  const finish = ok => {
    if (done) return;
    done = true;
    const v = inp.value;
    if (ok) renameItem(id, v);
    if (groupById(id)) renderGroupsPanel(true); else renderDataList();
    focusNavRow(id);
  };
  inp.addEventListener('click', e => e.stopPropagation());
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter'){ e.preventDefault(); finish(true); }
    else if (e.key === 'Escape'){ e.preventDefault(); finish(false); }
  });
  inp.addEventListener('blur', () => finish(true));
}
function renameItem(id, name){
  const g = groupById(id);
  if (g){ renameGroup(g, name); return; }
  const ds = dsOfItem(id);
  if (ds) renameDataset(ds, name);
}
function renameItemPrompt(id){
  if (id === MAIN_TAB || !itemExists(id)) return;
  const inp = document.createElement('input');
  inp.type = 'text'; inp.value = tabName(id); inp.maxLength = groupById(id) ? 40 : 60; inp.className = 'notice-input';
  showAppNotice({ title: 'Переименовать', lines: [], nodes: [inp], okLabel: 'Сохранить', onOk: () => renameItem(id, inp.value) });
  setTimeout(() => { inp.focus(); inp.select(); }, 30);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); document.getElementById('noticeOk').click(); } });
}
function renameDataset(ds, name){
  name = String(name || '').trim().slice(0, 60);
  if (!name || name === ds.name) return;
  const old = ds.name;
  ds.name = name;
  if (ds.holeId != null){ const h = holes.find(x => x.id === ds.holeId); if (h) h.name = name; }
  forEachItemFilters(list => {
    list.forEach(f => {
      if (f.key !== 'ds') return;
      [f.sel, f.known].forEach(s => { if (s && s.has(old)){ s.delete(old); s.add(name); } });
    });
  });
  if (legendColors.ds && legendColors.ds[old]){ legendColors.ds[name] = legendColors.ds[old]; delete legendColors.ds[old]; }
  dataVersion++;
  filterVersion++;
  invalidate('data');
  if (typeof v3Render === 'function') v3Render();
}

const navMulti = { ids: new Set(), anchor: null, selVer: -1 };
function mainSelVersion(){ return liveCtx === mainCtx ? selVersion : (mainCtx ? mainCtx.selVersion : -1); }
function navMultiIds(){
  navMulti.ids.forEach(id => { if (id === MAIN_TAB || !itemExists(id)) navMulti.ids.delete(id); });
  if (navMulti.ids.size && navMulti.selVer !== mainSelVersion()){
    const keys = mainSel().keys;
    navMulti.ids.forEach(id => {
      const rows = itemShownRows(id);
      if (!rows.length || !rows.every(r => keys.has(r.key))) navMulti.ids.delete(id);
    });
    navMulti.selVer = mainSelVersion();
  }
  return navMulti.ids;
}
function navMultiClick(id, e){
  if (id === MAIN_TAB){ openItem(MAIN_TAB); return; }
  const ids = new Set(navMultiIds());
  if (!ids.size){
    const fp = focusedPane();
    if (fp && fp.tabId !== MAIN_TAB && fp.tabId !== id && itemExists(fp.tabId)) ids.add(fp.tabId);
  }
  const order = navOrder().filter(x => x !== MAIN_TAB);
  const a = order.indexOf(navMulti.anchor), b = order.indexOf(id);
  if (e.shiftKey && a >= 0 && b >= 0){
    if (!(e.ctrlKey || e.metaKey)) ids.clear();
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) ids.add(order[i]);
    applyNavUnion(ids);
    return;
  }
  toggleSourceInSelection(id, 'toggle');
}
function itemShownRows(id){ return withCtx(tabCtx(id), () => contentRows()); }
function applyNavUnion(ids){
  const keys = new Set();
  ids.forEach(id => itemShownRows(id).forEach(r => keys.add(r.key)));
  setMainSelection(keys);
  navMulti.ids = ids;
  navMulti.selVer = mainSelVersion();
  openItem(MAIN_TAB);
  navMulti.selVer = mainSelVersion();
  lastFocusArea = '3d';
  syncNav();
  if (ids.size > 1) showToast('В «Выборке» ' + ids.size + ' ' + plural(ids.size, 'элемент', 'элемента', 'элементов') + ': ' + measLabel(keys.size), null, 2200);
}
function renderNavMulti(){
  const bar = document.getElementById('navMulti');
  if (!bar) return;
  const ids = Array.from(navMultiIds());
  if (ids.length < 2){ bar.hidden = true; bar.innerHTML = ''; bar._sig = ''; return; }
  const gs = ids.map(groupById).filter(Boolean);
  const sig = ids.join(',');
  bar.hidden = false;
  if (bar._sig === sig) return;
  bar._sig = sig;
  bar.innerHTML = '';
  const head = makeEl('div', 'nm-head');
  head.appendChild(makeEl('span', 'nm-cap', 'Отмечено: ' + ids.length));
  head.appendChild(makeEl('span', 'nm-sub', 'вместе — в «Выборке»'));
  const x = makeEl('button', 'nm-x', '×');
  x.type = 'button'; x.title = 'Снять отметки (Esc)';
  x.addEventListener('click', () => { navMulti.ids = new Set(); syncNav(); });
  head.appendChild(x);
  bar.appendChild(head);
  const acts = makeEl('div', 'nm-acts');
  const btn = (label, title, fn, cls) => {
    const b = makeEl('button', 'nm-btn' + (cls ? ' ' + cls : ''), label);
    b.type = 'button'; b.title = title;
    b.addEventListener('click', fn);
    acts.appendChild(b);
    return b;
  };
  btn('Сравнить', 'Диаграммы отмеченных рядом: общая шкала плотности, основные концентрации и сводная таблица', openCompare, 'primary').id = 'navCompare';
  btn('Группа из них…', 'Новая группа из точек всех отмеченных', () => promptNewGroup(selectedVisibleRows()));
  if (gs.length) btn(gs.length === 1 ? 'Удалить группу' : 'Удалить группы (' + gs.length + ')', 'Удалить отмеченные группы (Delete). Скважины и наборы не удаляются', () => confirmDeleteGroups(gs), 'danger');
  bar.appendChild(acts);
}
function showItemMenu(e, id){
  const k = itemKind(id);
  if (k === 'group'){ showGroupMenu(e, groupById(id)); return; }
  const items = [{ label: 'Открыть', hint: 'щелчок', action: () => openItem(id) }];
  items.push({ label: splitMode === 'none' ? 'Открыть на второй диаграмме' : 'Открыть на другой диаграмме', action: () => openItemInOtherPane(id) });
  items.push('sep');
  if (k === 'main'){
    const n = mainSelCount();
    items.push({ label: 'Создать группу из выделенных…', hint: n ? measLabel(n) : 'ничего не выделено', disabled: !n, action: () => promptNewGroup(selectedVisibleRows()) });
    items.push({ label: 'Снять выделение', disabled: !n, action: () => clearSelection() });
    items.push(...exportMenuItems(id));
  } else {
    const ds = dsOfItem(id);
    items.push({ label: 'Выделить его точки', hint: 'с фильтрами', action: () => setMainSelection(itemShownRows(id).map(r => r.key)) });
    items.push(...soloMenuItems(id));
    items.push('sep');
    items.push({ label: 'Переименовать…', hint: 'F2', action: () => startItemRename(id) });
    if (ds.holeId != null) items.push({ label: 'Изменить в мастере ввода…', action: () => openHoleWizard(ds.holeId) });
    else if (ds.manual) items.push({ label: 'Изменить в мастере ввода…', action: () => openPointWizard(ds.id) });
    items.push(...exportMenuItems(id));
    items.push('sep');
    items.push({ label: k === 'hole' ? 'Убрать скважину' : 'Убрать набор', danger: true, action: () => removeDataset(ds.id) });
  }
  showCtxMenu(e.clientX, e.clientY, items, itemTitle(id));
}
function exportMenuItems(id){
  const pane = panes.length ? visiblePanes().find(p => p.tabId === id) : null;
  const run = fn => () => withCtx(tabCtx(id), fn);
  const items = ['sep', { head: 'Экспорт' },
    { label: 'Excel', hint: '.xlsx', action: run(() => exportXlsx()) },
    { label: '.dips8', hint: 'все замеры + фильтр диаграммы', action: run(() => exportDips8()) }];
  if (pane){
    items.push({ label: 'Снимок PNG', action: () => withPane(pane, () => { focusPane(pane); saveSnapshot(); }) });
    items.push({ label: 'Копировать картинкой', action: () => withPane(pane, () => { focusPane(pane); copySnapshot(); }) });
  }
  return items;
}
function renderAnalysisForFocus(){
  if (isPassive()) return;
  const lab = document.getElementById('anCtx');
  if (lab){
    lab.innerHTML = '';
    lab.hidden = splitMode === 'none';
    if (splitMode !== 'none'){
      lab.appendChild(itemIcon(liveTabId()));
      lab.appendChild(makeEl('span', '', 'Для диаграммы:'));
      lab.appendChild(makeEl('b', '', tabName(liveTabId())));
    }
  }
  if (typeof renderFiltersUI === 'function') renderFiltersUI();
  if (typeof renderSetsPanel === 'function') renderSetsPanel();
  if (typeof renderKinPanel === 'function') renderKinPanel();
  if (typeof renderGroupsPanel === 'function') renderGroupsPanel();
  const setsCb = document.getElementById('setsEnabled');
  if (setsCb) setsCb.checked = setsModeOn;
}

function showV3ContextMenu(e, p){
  const hole = v3CollarAt(p);
  const id = liveTabId(), main = id === MAIN_TAB;
  const items = [];
  if (hole){
    const ds = datasets.find(d => d.holeId === hole.id);
    if (ds) items.push({ label: 'Открыть скважину «' + hole.name + '»', hint: 'отдельно', action: () => openItem(dsItemId(ds)) });
    items.push({ label: 'Добавить её точки в Выборку', action: () => selectHoleRows(hole, { forceSelection: true }) });
    items.push({ label: 'Убрать её точки из Выборки', hint: 'Shift+щелчок', action: () => selectHoleRows(hole, { shift: true }) });
    if (ds){
      const sid = dsItemId(ds);
      items.push({ label: soloIsOn(sid) ? 'Вернуть остальные' : 'Скрыть все остальные', action: () => soloApply(sid) });
    }
    items.push('sep');
  }
  items.push(...groupMenuItemsForSelection(selectedVisibleRows()));
  const selN = mainSelCount();
  items.push({ label: 'Копировать таблицу выделенных', hint: selN ? measLabel(selN) : 'ничего не выделено', disabled: !selN, action: () => copyRowsTable(v3InfoRows()) });
  items.push('sep');
  items.push({ label: main ? 'Выделить все видимые' : 'Выделить все точки «' + tabName(id) + '»', hint: 'Ctrl+A', action: () => selectAllVisible() });
  items.push({ label: 'Снять выделение', hint: main ? 'Esc' : '', disabled: !mainSelCount(), action: () => clearSelection() });
  items.push({ label: main ? 'Обратить выделение' : 'Обратить выделение в «' + tabName(id) + '»', hint: 'I', action: () => invertSelection() });
  items.push('sep');
  if (!hole && groupById(id)) items.push({ label: soloIsOn(id) ? 'Вернуть остальные точки' : 'Скрыть все, кроме группы «' + tabName(id) + '»', action: () => soloApply(id) });
  if (anythingHidden()) items.push({ label: 'Показать все', hint: soloLabel() || 'скрытые наборы', action: () => soloOff(true) });
  if (!hole && groupById(id) || anythingHidden()) items.push('sep');
  items.push({ label: 'Центр вращения сюда', hint: 'колесо', action: () => v3SetPivotAt(p) });
  items.push({ label: 'Показать «' + tabName(id) + '» целиком', hint: 'F', disabled: !getSubset().length, action: () => v3FitSubset() });
  showCtxMenu(e.clientX, e.clientY, items, 'На диаграмме: ' + itemTitle(id));
}
function groupMenuItemsForSelection(rows, what){
  const n = rows.length;
  const items = [];
  const hint = n ? measLabel(n) : 'ничего не выбрано';
  const gen = what ? what.gen : 'выделенных', acc = what ? what.acc : 'выделенные';
  items.push({ label: 'Создать группу из ' + gen + '…', hint, disabled: !n, action: () => promptNewGroup(rows) });
  if (n && groups.length){
    groups.slice(0, 8).forEach(g => {
      const add = rows.filter(r => !g.members.has(r.key)).length;
      if (add) items.push({ label: 'Добавить ' + acc + ' в «' + g.name + '»', hint: '+' + add, action: () => addRowsToGroup(g, rows) });
    });
    groups.slice(0, 8).forEach(g => {
      const del = rows.filter(r => g.members.has(r.key)).length;
      if (del) items.push({ label: 'Убрать ' + acc + ' из «' + g.name + '»', hint: '−' + del, danger: true, action: () => removeRowsFromGroup(g, rows) });
    });
  }
  return items;
}
function showChartContextMenu(e){
  const id = liveTabId(), main = id === MAIN_TAB;
  const picked = main ? pickedVisibleRows() : paneInfoRows('sel');
  const n = getSubset().length;
  const items = [];
  if (picked.length){
    items.push(...groupMenuItemsForSelection(picked, main ? { gen: 'подсвеченных', acc: 'подсвеченные' } : null));
    if (main){
      items.push({ label: 'Оставить в выборке только их', action: () => applySelection(picked, 'replace') });
      items.push({ label: 'Убрать их из выборки', action: () => applySelection(picked, 'remove') });
    }
    items.push({ label: 'Копировать таблицу ' + (main ? 'подсвеченных' : 'выделенных'), hint: measLabel(picked.length), action: () => copyRowsTable(picked) });
    items.push('sep');
  }
  items.push({ label: 'Создать группу из точек диаграммы…', hint: n ? measLabel(n) : 'диаграмма пуста', disabled: !n, action: () => promptNewGroup(getSubset()) });
  if (splitMode === 'none') items.push({ label: 'Две диаграммы рядом', action: () => setSplit('v') });
  items.push('sep');
  const both = splitTwoPanes();
  items.push({ label: 'Копировать картинкой', hint: both ? 'обе диаграммы' : 'Ctrl+V — вставить', action: () => copySnapshot() });
  items.push({ label: 'Снимок диаграммы (PNG)', hint: both ? 'обе диаграммы' : '', action: () => saveSnapshot() });
  items.push({ label: 'Экспорт в Excel', action: () => exportXlsx() });
  items.push({ label: 'Экспорт в .dips8', hint: 'эта диаграмма', disabled: !n, action: () => exportDips8() });
  showCtxMenu(e.clientX, e.clientY, items, itemTitle(id));
}
