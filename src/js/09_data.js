let allData = [];
let datasets = [];
let holes = [];
let worldOrigin = null;
let nextRowKey = 1, nextDsId = 1, nextHoleId = 1;
let attrFields = [];
let pickedKeys = new Set();
let hlVersion = 0;
let hoverRow = null;

const MISSING_RE = /^(-|—|–|н\/д|нд|na|n\/a|nan|null|none|#н\/д)$/i;
function cleanCell(v){
  const s = String(v == null ? '' : v).trim();
  return MISSING_RE.test(s) ? '' : s;
}

const DATE_RE_DMY = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;
const DATE_RE_YMD = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/;
function parseDateDays(s){
  let m = DATE_RE_DMY.exec(s);
  if (m){
    let y = Number(m[3]); if (y < 100) y += 2000;
    const d = Number(m[1]), mo = Number(m[2]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return Date.UTC(y, mo - 1, d) / 86400000;
  }
  m = DATE_RE_YMD.exec(s);
  if (m){
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return Date.UTC(y, mo - 1, d) / 86400000;
  }
  return null;
}
function formatDays(days){
  if (days == null || !Number.isFinite(days)) return '';
  const dt = new Date(Math.round(days) * 86400000);
  if (LANG === 'en') return dt.toISOString().slice(0, 10);
  return String(dt.getUTCDate()).padStart(2, '0') + '.' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '.' + dt.getUTCFullYear();
}
function parseNumberCell(s){
  if (s === '') return null;
  const v = Number(toNumericString(s).replace(/\s+/g, ''));
  return Number.isFinite(v) ? v : null;
}

const BUILTIN_FIELDS = [
  { key: 'src', name: 'Источник', kind: 'cat', get: r => r.src === 'hole' ? 'Скважина' : 'Картирование' },
  { key: 'ds', name: 'Файл / скважина', kind: 'cat', get: r => dsName(r.ds) },
  { key: 'z', name: 'Отметка Z', kind: 'num', get: r => r.z },
  { key: 'dip', name: 'Dip', kind: 'num', get: r => r.dip },
  { key: 'dipDir', name: 'Dip Direction', kind: 'num', get: r => r.dipDir },
  { key: 'depth', name: 'Глубина по стволу', kind: 'num', get: r => r.depth, when: () => holes.length > 0 },
  { key: 'set', name: 'Система трещин', kind: 'cat', dynamic: true, get: r => setNameOfRowSafe(r) },
  { key: 'group', name: 'Группа', kind: 'cat', dynamic: true, get: r => groupNameOfRow(r) },
  { key: 'kin', name: 'Кинематика', kind: 'cat', dynamic: true, get: r => kinStatusOfRow(r) }
];
function setNameOfRowSafe(r){
  if (typeof setIndexOfRow !== 'function' || !fractureSets.length) return 'Вне систем';
  const i = setIndexOfRow(r);
  return i >= 0 ? fractureSets[i].name : 'Вне систем';
}
function dsName(id){ const d = datasets.find(x => x.id === id); return d ? d.name : '—'; }
function allFields(){
  return BUILTIN_FIELDS.filter(f => !f.when || f.when()).concat(attrFields);
}
function getField(key){ return BUILTIN_FIELDS.find(f => f.key === key) || attrFields.find(f => f.key === key) || null; }
function fieldNumber(r, f){
  if (f.get) return f.get(r);
  const v = r.nums ? r.nums[f.name] : null;
  return v == null ? null : v;
}
function fieldText(r, f){
  if (f.get){
    const v = f.get(r);
    if (f.kind === 'num') return v == null || !Number.isFinite(v) ? '' : String(Math.round(v * 100) / 100);
    return v == null ? '' : String(v);
  }
  if (f.kind === 'date') return formatDays(fieldNumber(r, f));
  return r.attrs ? (r.attrs[f.name] || '') : '';
}
function fieldIsCategorical(f){ return f.kind === 'cat' || !!f.asCat; }

function retypeAttrFields(){
  const names = [];
  const seen = new Set();
  allData.forEach(r => { if (r.attrs) for (const k in r.attrs) if (!seen.has(k)){ seen.add(k); names.push(k); } });
  const old = new Map(attrFields.map(f => [f.name, f]));
  attrFields = names.map(name => {
    let n = 0, num = 0, date = 0;
    const uniq = new Set();
    for (const r of allData){
      const s = r.attrs ? r.attrs[name] : '';
      if (!s) continue;
      n++;
      uniq.add(s);
      if (parseDateDays(s) != null) date++;
      else if (parseNumberCell(s) != null) num++;
    }
    let kind = 'cat';
    const isDateHeader = /дат|date|data/i.test(name);
    if (n && date >= 0.9 * n) kind = 'date';
    else if (n && num >= 0.9 * n){
      kind = 'num';
      if (isDateHeader){
        let inRange = 0;
        for (const r of allData){ const v = parseNumberCell(r.attrs ? r.attrs[name] || '' : ''); if (v != null && v > 20000 && v < 80000) inRange++; }
        if (inRange >= 0.9 * n) kind = 'excelDate';
      }
    }
    const prev = old.get(name);
    const f = { key: 'a:' + name, name, kind: kind === 'excelDate' ? 'date' : kind, excelDate: kind === 'excelDate',
      nUniq: uniq.size, filled: n };
    f.asCat = prev && prev.kind === f.kind ? !!prev.asCat : (f.kind === 'num' && uniq.size <= 12);
    return f;
  });
  for (const r of allData){
    if (!r.nums) r.nums = {};
    for (const f of attrFields){
      const s = r.attrs ? r.attrs[f.name] || '' : '';
      if (f.kind === 'date') r.nums[f.name] = f.excelDate ? excelSerialToDays(parseNumberCell(s)) : parseDateDays(s);
      else if (f.kind === 'num') r.nums[f.name] = parseNumberCell(s);
      else delete r.nums[f.name];
    }
  }
}
function excelSerialToDays(v){ return v == null ? null : Math.round(v) - 25569; }

function ensureOrigin(bbox){
  if (worldOrigin || !bbox || !Number.isFinite(bbox.minX)) return;
  worldOrigin = {
    x: Math.round((bbox.minX + bbox.maxX) / 2 / 10) * 10,
    y: Math.round((bbox.minY + bbox.maxY) / 2 / 10) * 10,
    z: Math.round((bbox.minZ + bbox.maxZ) / 2)
  };
}
function bboxOfRows(rows){
  const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  rows.forEach(r => {
    if (!Number.isFinite(r.x)) return;
    if (r.x < b.minX) b.minX = r.x; if (r.x > b.maxX) b.maxX = r.x;
    if (r.y < b.minY) b.minY = r.y; if (r.y > b.maxY) b.maxY = r.y;
    if (r.z < b.minZ) b.minZ = r.z; if (r.z > b.maxZ) b.maxZ = r.z;
  });
  return b;
}
function makeRow(src, dsId, p){
  return {
    key: p.key != null ? p.key : nextRowKey++, idx: -1, src, ds: dsId, hole: p.hole ?? null, depth: p.depth ?? null,
    x: p.x, y: p.y, z: p.z, dip: p.dip, dipDir: wrap360(p.dipDir),
    pole: poleVector3D(wrap360(p.dipDir), p.dip), attrs: p.attrs || {}, nums: {},
    w: 1, face: null
  };
}
let rowsVersion = 0;
function reindexRows(){
  allData.forEach((r, i) => { r.idx = i; });
  rowsVersion++;
  rebuildSelMask();
}
function rebuildSelMask(){
  selMask = new Uint8Array(allData.length);
  selCount = 0;
  allData.forEach((r, i) => { if (selectedKeySet.has(r.key)){ selMask[i] = 1; selCount++; } });
  selMaskStamp = rowsVersion;
}
let dsCarry = null;
function addDataset(name, kind, rowsIn, extra){
  const ds = { id: nextDsId++, name, kind, visible: true, ...(extra || {}) };
  if (dsCarry){
    const c = dsCarry;
    dsCarry = null;
    ds.visible = c.visible;
    if (c.ctx){ ds.ctx = c.ctx; ds.ctx.id = dsItemId(ds); }
    panes.forEach(p => { if (p.tabId === c.item) p.tabId = dsItemId(ds); });
    datasets.splice(Math.min(c.index, datasets.length), 0, ds);
  } else datasets.push(ds);
  const rows = rowsIn.map(p => makeRow(kind === 'hole' ? 'hole' : (p.src || kind), ds.id, p));
  ensureOrigin(bboxOfRows(rows));
  allData = allData.concat(rows);
  ds.count = rows.length;
  retypeAttrFields();
  reindexRows();
  dataChanged();
  return ds;
}
function removeDataset(id){
  const ds = datasets.find(d => d.id === id);
  if (!ds) return;
  forgetItem(dsItemId(ds));
  datasets = datasets.filter(d => d.id !== id);
  const removed = new Set(allData.filter(r => r.ds === id).map(r => r.key));
  allData = allData.filter(r => r.ds !== id);
  removed.forEach(k => { selectedKeySet.delete(k); pickedKeys.delete(k); });
  if (ds.holeId != null) holes = holes.filter(h => h.id !== ds.holeId);
  forgetKeysInTabs(removed);
  retypeAttrFields();
  reindexRows();
  dataChanged();
}
function removeDatasetKeepKeys(id){
  const ds = datasets.find(d => d.id === id);
  if (!ds) return;
  dsCarry = { ctx: ds.ctx || null, item: dsItemId(ds), visible: ds.visible, index: datasets.indexOf(ds) };
  datasets = datasets.filter(d => d.id !== id);
  allData = allData.filter(r => r.ds !== id);
  if (ds.holeId != null) holes = holes.filter(h => h.id !== ds.holeId);
}
let projectUnsaved = false;
function markProjectUnsaved(){ if (allData.length || surfaces.length) projectUnsaved = true; }
function markProjectSaved(){ projectUnsaved = false; }
window.addEventListener('beforeunload', e => {
  if (!projectUnsaved || !(allData.length || surfaces.length)) return;
  e.preventDefault(); e.returnValue = '';
});
document.addEventListener('change', e => {
  if (!e.isTrusted || !e.target || !e.target.matches('input,select,textarea')) return;
  if (e.target.id === 'projectFileInput' || e.target.type === 'file') return;
  markProjectUnsaved();
}, true);
document.addEventListener('input', e => {
  if (!e.isTrusted || !e.target || !e.target.matches('input,select,textarea') || e.target.type === 'file') return;
  markProjectUnsaved();
}, true);

function dataChanged(){
  markProjectUnsaved();
  dataVersion++;
  filterVersion++;
  selVersion = nextVer();
  if (typeof forEachItemFilters === 'function'){
    forEachItemFilters(list => list.filter(f => getField(f.key)));
    syncCatFiltersAll();
  }
  invalidate('data');
}

let filters = [];
let nextFilterId = 1;
const SRC_SCOPE_FREE = ['src', 'ds'];
let fieldSrcCache = { ver: -1, map: new Map() };
function fieldSources(f){
  if (fieldSrcCache.ver !== dataVersion) fieldSrcCache = { ver: dataVersion, map: new Map() };
  let r = fieldSrcCache.map.get(f.key);
  if (r) return r;
  if (f.dynamic || SRC_SCOPE_FREE.includes(f.key)) r = { hole: true, map: true };
  else {
    r = { hole: false, map: false };
    for (const row of allData){
      const k = row.src === 'hole' ? 'hole' : 'map';
      if (r[k]) continue;
      if (f.kind === 'cat' ? fieldText(row, f) !== '' : Number.isFinite(fieldNumber(row, f))){
        r[k] = true;
        if (r.hole && r.map) break;
      }
    }
    if (!r.hole && !r.map) r = { hole: true, map: true };
  }
  fieldSrcCache.map.set(f.key, r);
  return r;
}
function dataSourcesShown(){
  let hole = false, map = false;
  for (const r of itemRowsBase()){
    if (r.src === 'hole') hole = true; else map = true;
    if (hole && map) break;
  }
  return { hole, map };
}
function filterScope(flt){ return flt.scope || { hole: true, map: true }; }
function filterEffScope(flt, f){
  const sc = filterScope(flt);
  const key = dataVersion * 4 + (sc.hole ? 2 : 0) + (sc.map ? 1 : 0);
  if (flt._effKey === key && flt._eff) return flt._eff;
  const pres = fieldSources(f);
  flt._eff = { hole: pres.hole && sc.hole, map: pres.map && sc.map };
  flt._effKey = key;
  return flt._eff;
}
function filterScopeChoosable(f){
  if (SRC_SCOPE_FREE.includes(f.key)) return false;
  const shown = dataSourcesShown(), pres = fieldSources(f);
  return shown.hole && shown.map && pres.hole && pres.map;
}
function fieldSrcTag(f){
  const shown = dataSourcesShown();
  if (!(shown.hole && shown.map)) return null;
  const flt = filters.find(x => x.key === f.key);
  const sc = flt ? filterEffScope(flt, f) : fieldSources(f);
  if (sc.hole && !sc.map) return 'hole';
  if (sc.map && !sc.hole) return 'map';
  return null;
}
const SRC_TAG = { hole: { mark: '◯', title: 'Действует только на скважины', short: 'скв.' }, map: { mark: '●', title: 'Действует только на картирование', short: 'карт.' } };
function filterScopeRows(f){
  const flt = filters.find(x => x.key === f.key);
  const sc = flt ? filterEffScope(flt, f) : fieldSources(f);
  return itemRowsBase().filter(r => r.src === 'hole' ? sc.hole : sc.map);
}
let itemFieldsCache = { key: '', list: [] };
function itemRowsAll(){
  const mem = liveMemberMask() || selMask;
  const out = [];
  for (let i = 0; i < allData.length; i++) if (mem[i]) out.push(allData[i]);
  return out;
}
function itemFields(all){
  const rows = all ? itemRowsAll() : itemRowsBase();
  const key = [all ? 'all' : 'base', liveTabId(), liveMemKey(), dataVersion, filterVersion, setsVersion, groupsVersion, kinVersion, kin.show ? 1 : 0, fractureSets.length, groups.length,
    attrFields.map(f => f.key + (f.asCat ? '*' : '')).join(',')].join('|');
  if (itemFieldsCache.key === key) return itemFieldsCache.list;
  let list = [];
  if (rows.length){
    let hole = false, map = false;
    const dsSeen = new Set();
    for (const r of rows){ if (r.src === 'hole') hole = true; else map = true; dsSeen.add(r.ds); }
    list = allFields().filter(f => {
      switch (f.key){
        case 'z': return false;
        case 'src': return hole && map;
        case 'ds': return dsSeen.size > 1;
        case 'depth': return hole;
        case 'dip': case 'dipDir': return true;
        case 'set': return fractureSets.length > 0;
        case 'group': return groups.length > 0 && rows.some(r => groupOfRow(r));
        case 'kin': return !!kin.show;
      }
      for (const r of rows){
        if (f.kind === 'cat' ? fieldText(r, f) !== '' : Number.isFinite(fieldNumber(r, f))) return true;
      }
      return false;
    });
  }
  itemFieldsCache = { key, list };
  return list;
}
function filterLooksActive(flt){
  if (flt.type === 'cat') return !!flt.sel && !!flt.total && flt.sel.size < flt.total;
  return flt.min != null || flt.max != null;
}
function cloneFilter(flt){
  return { id: nextFilterId++, key: flt.key, type: flt.type, sel: flt.sel ? new Set(flt.sel) : null, total: flt.total,
    known: flt.known ? new Set(flt.known) : null, min: flt.min ?? null, max: flt.max ?? null, keepEmpty: !!flt.keepEmpty,
    scope: flt.scope ? { hole: !!flt.scope.hole, map: !!flt.scope.map } : null };
}
function passesFilters(r){
  for (let i = 0; i < filters.length; i++){
    const flt = filters[i];
    const f = flt.field || (flt.field = getField(flt.key));
    if (!f) continue;
    const sc = filterEffScope(flt, f);
    if (!(r.src === 'hole' ? sc.hole : sc.map)) continue;
    if (flt.type === 'cat'){
      if (!flt.sel) continue;
      const v = fieldText(r, f);
      if (!flt.sel.has(v)) return false;
    } else {
      if (flt.min == null && flt.max == null) continue;
      const v = fieldNumber(r, f);
      if (v == null || !Number.isFinite(v)){ if (!flt.keepEmpty) return false; continue; }
      if (flt.min != null && v < flt.min) return false;
      if (flt.max != null && v > flt.max) return false;
    }
  }
  return true;
}
function filterIsActive(flt){
  if (flt.type === 'cat'){
    if (!flt.sel) return false;
    const f = getField(flt.key);
    return !!f && filterValuesWithCounts(f).some(x => !flt.sel.has(x.value));
  }
  return flt.min != null || flt.max != null;
}
function getFilterSummary(){
  const zPart = zRangeActive() ? ['Отметка Z: ' + (zRange.min != null ? fmtNum(zRange.min, 1) : '…') + ' – ' + (zRange.max != null ? fmtNum(zRange.max, 1) : '…')] : [];
  return zPart.concat(activeItemFilters().map(flt => {
    const f = getField(flt.key);
    if (!f) return '';
    const tag = fieldSrcTag(f);
    const sfx = tag ? ' (' + SRC_TAG[tag].short + ')' : '';
    if (flt.type === 'cat'){
      const listed = filterValuesWithCounts(f).map(x => x.value);
      const on = listed.filter(v => flt.sel.has(v));
      return f.name + sfx + ': ' + (!on.length ? '(нет)' : on.length <= 4 ? on.map(v => v || '(пусто)').join('/') : on.length + ' из ' + listed.length);
    }
    const fmt = v => f.kind === 'date' ? formatDays(v) : fmtNum(v);
    return f.name + sfx + ': ' + (flt.min != null ? fmt(flt.min) : '…') + ' – ' + (flt.max != null ? fmt(flt.max) : '…');
  })).filter(Boolean).join(', ');
}

let verCounter = 1;
function nextVer(){ return ++verCounter; }
let dataVersion = 0, filterVersion = 0, selVersion = 0;
let visMask = new Uint8Array(0), visCount = 0, visVersion = -1, visToken = 0;
let selMask = new Uint8Array(0), selCount = 0, selMaskStamp = 0;
let selectedKeySet = new Set();
let lassoPreviewMask = null;

let zRange = { min: null, max: null };
let baseMask = new Uint8Array(0), baseKey = '', baseCount = 0;
function zRangeActive(){ return zRange.min != null || zRange.max != null; }
function ensureBase(){
  const key = dataVersion + '|' + filterVersion;
  if (baseKey === key && baseMask.length === allData.length) return baseMask;
  baseKey = key;
  baseMask = new Uint8Array(allData.length);
  baseCount = 0;
  const dsVis = new Map(datasets.map(d => [d.id, d.visible]));
  const lo = zRange.min, hi = zRange.max, zOn = zRangeActive();
  for (let i = 0; i < allData.length; i++){
    const r = allData[i];
    if (dsVis.get(r.ds) === false) continue;
    if (zOn && Number.isFinite(r.z) && ((lo != null && r.z < lo) || (hi != null && r.z > hi))) continue;
    baseMask[i] = 1;
    baseCount++;
  }
  return baseMask;
}
function setZRange(min, max){
  if (min != null && max != null && min > max){ const t = min; min = max; max = t; }
  zRange = { min: min ?? null, max: max ?? null };
  filterVersion++;
  if (typeof v3SceneVersion !== 'undefined' && v3.settings && v3.settings.clipToZFilter){ v3SceneVersion++; }
  invalidate('filter');
}
let dsPassCache = { key: '', mask: null, busy: false };
function dsPassMask(){
  const n = allData.length;
  const key = dataVersion + '|' + filterVersion + '|' + rowsVersion + '|' + n;
  if (dsPassCache.key === key && dsPassCache.mask && dsPassCache.mask.length === n) return dsPassCache.mask;
  if (dsPassCache.busy) return null;
  const m = new Uint8Array(n).fill(1);
  const ctxs = new Map();
  datasets.forEach(d => {
    const c = itemCtxIfAny(dsItemId(d));
    if (c && (c === liveCtx ? filters : (c.filters || [])).length) ctxs.set(d.id, c);
  });
  if (ctxs.size){
    const rowsOf = new Map();
    for (let i = 0; i < n; i++){ const id = allData[i].ds; if (ctxs.has(id)){ let a = rowsOf.get(id); if (!a) rowsOf.set(id, a = []); a.push(i); } }
    dsPassCache.busy = true;
    try {
      ctxs.forEach((c, id) => {
        const idx = rowsOf.get(id);
        if (!idx) return;
        withCtx(c, () => {
          filters.forEach(flt => { flt.field = getField(flt.key); });
          for (const i of idx) if (!passesFilters(allData[i])) m[i] = 0;
        });
      });
    } finally { dsPassCache.busy = false; }
  }
  dsPassCache = { key, mask: m, busy: false };
  return m;
}
function dsPassForLive(){ return isDsItem(liveTabId()) ? null : dsPassMask(); }
function ensureVisibility(){
  const base = ensureBase();
  const ver = dataVersion * 1e6 + filterVersion;
  if (visVersion === ver && visMask.length === allData.length) return;
  const dsp = dsPassForLive();
  visVersion = ver;
  visToken = nextVer();
  visMask = new Uint8Array(allData.length);
  visCount = 0;
  filters.forEach(flt => { flt.field = getField(flt.key); });
  for (let i = 0; i < allData.length; i++){
    if (!base[i] || (dsp && !dsp[i]) || !passesFilters(allData[i])) continue;
    visMask[i] = 1;
    visCount++;
  }
}
function isVisible(r){ ensureVisibility(); return visMask[r.idx] === 1; }
let itemBaseCache = { key: '', rows: [] };
function itemRowsBase(){
  const base = ensureBase();
  const key = liveTabId() + '|' + liveMemKey() + '|' + dataVersion + '|' + filterVersion + '|' + rowsVersion;
  if (itemBaseCache.key === key) return itemBaseCache.rows;
  const mem = liveMemberMask() || selMask;
  const dsp = dsPassForLive();
  const out = [];
  for (let i = 0; i < allData.length; i++) if (base[i] && mem[i] && (!dsp || dsp[i])) out.push(allData[i]);
  itemBaseCache = { key, rows: out };
  return out;
}

function setSelectionKeys(keys, record = true){
  if (record) pushSelHistory();
  if (pickedKeys.size && (!mainCtx || liveCtx === mainCtx)){ pickedKeys = new Set(); hlVersion++; }
  selectedKeySet.clear();
  keys.forEach(k => selectedKeySet.add(k));
  selMask = new Uint8Array(allData.length);
  selCount = 0;
  allData.forEach((r, i) => { if (selectedKeySet.has(r.key)){ selMask[i] = 1; selCount++; } });
  selMaskStamp = rowsVersion;
  selVersion = nextVer();
  invalidate('selection');
}
function mainSelCount(){ return !mainCtx || liveCtx === mainCtx ? selectedKeySet.size : mainCtx.keys.size; }
function mainSel(){
  if (!mainCtx || liveCtx === mainCtx) return { keys: selectedKeySet, mask: selMask, count: selCount, version: selVersion };
  if (mainCtx.selMaskStamp !== rowsVersion || !mainCtx.selMask || mainCtx.selMask.length !== allData.length) withCtx(mainCtx, () => {});
  return { keys: mainCtx.keys, mask: mainCtx.selMask, count: mainCtx.selCount, version: mainCtx.selVersion };
}
function setMainSelection(keys, record = true){
  if (!mainCtx || liveCtx === mainCtx) setSelectionKeys(keys, record);
  else withCtx(mainCtx, () => setSelectionKeys(keys, record));
}
function selectionResultKeys(rows, mode){
  if (mode === 'replace') return new Set(rows.map(r => r.key));
  const keys = new Set(mainSel().keys);
  if (mode === 'add') rows.forEach(r => keys.add(r.key)); else rows.forEach(r => keys.delete(r.key));
  return keys;
}
function applySelection(rows, mode){
  setMainSelection(selectionResultKeys(rows, mode));
  return true;
}
function v3ApplySelection(rows, mode){
  const id = liveTabId();
  if (mode === 'add' && id !== MAIN_TAB && rows.length){
    const mem = liveMemberMask();
    const foreign = mem ? rows.filter(r => !mem[r.idx]) : [];
    if (foreign.length){
      const keys = new Set(contentRows().map(r => r.key));
      rows.forEach(r => keys.add(r.key));
      setMainSelection(keys);
      navMulti.ids = new Set([id]);
      navMulti.anchor = id;
      navMulti.selVer = -1;
      openItem(MAIN_TAB);
      syncNav();
      showToast('Открыта «Выборка»: «' + tabName(id) + '» + ' + measLabel(foreign.length) + ' · Пробел — назад', null, 2600);
      return true;
    }
  }
  return applySelection(rows, mode);
}
function clearSelection(record = true){ if (mainSelCount()) setMainSelection([], record); }
function selectAllVisible(){
  if (liveTabId() !== MAIN_TAB){ setMainSelection(contentRows().map(r => r.key)); return; }
  const vis = v3VisibleMask();
  setSelectionKeys(allData.filter((r, i) => vis[i]).map(r => r.key));
}
function invertSelection(){
  const cur = mainSel().keys;
  if (liveTabId() !== MAIN_TAB){
    setMainSelection(contentRows().filter(r => !cur.has(r.key)).map(r => r.key));
    return;
  }
  const vis = v3VisibleMask();
  setSelectionKeys(allData.filter((r, i) => vis[i] && !selectedKeySet.has(r.key)).map(r => r.key));
}
let selHistory = [], selFuture = [];
let histSeq = 0;
function selSnapshot(withMembers, seq){
  const g = withMembers ? liveGroup() : null;
  return { seq: seq != null ? seq : ++histSeq, sel: Array.from(selectedKeySet), mem: g ? Array.from(g.members) : null };
}
function pushSelHistory(withMembers){
  selHistory.push(selSnapshot(withMembers));
  if (selHistory.length > 60) selHistory.shift();
  selFuture.length = 0;
}
function restoreSelSnapshot(e){
  const g = e.mem ? liveGroup() : null;
  if (g){ setGroupMembers(g, e.mem); groupsChanged(); return; }
  setSelectionKeys(e.sel, false);
}
function histSource(stack){
  const ownTop = liveCtx !== mainCtx && liveGroup() ? (stack === 'h' ? selHistory : selFuture).filter(e => e.mem).slice(-1)[0] : null;
  const mc = !mainCtx || liveCtx === mainCtx ? null : mainCtx;
  const mainList = mc ? (stack === 'h' ? mc.selHistory : mc.selFuture) : (liveCtx === mainCtx ? (stack === 'h' ? selHistory : selFuture) : []);
  const mainTop = mainList.length ? mainList[mainList.length - 1] : null;
  if (ownTop && (!mainTop || (stack === 'h' ? ownTop.seq > mainTop.seq : ownTop.seq < mainTop.seq))) return 'own';
  return mainTop ? 'main' : null;
}
function undoSelection(){
  const src = histSource('h');
  if (!src) return;
  const run = () => {
    const e = selHistory.pop();
    selFuture.push(selSnapshot(!!e.mem, e.seq));
    restoreSelSnapshot(e);
  };
  if (src === 'own' || liveCtx === mainCtx || !mainCtx){
    if (src === 'own'){ const i = selHistory.map(e => !!e.mem).lastIndexOf(true); const e = selHistory.splice(i, 1)[0]; selFuture.push(selSnapshot(true, e.seq)); restoreSelSnapshot(e); return; }
    run();
  } else withCtx(mainCtx, run);
}
function redoSelection(){
  const src = histSource('f');
  if (!src) return;
  const run = () => {
    const e = selFuture.pop();
    selHistory.push(selSnapshot(!!e.mem, e.seq));
    restoreSelSnapshot(e);
  };
  if (src === 'own' || liveCtx === mainCtx || !mainCtx){
    if (src === 'own'){ const i = selFuture.map(e => !!e.mem).lastIndexOf(true); const e = selFuture.splice(i, 1)[0]; selHistory.push(selSnapshot(true, e.seq)); restoreSelSnapshot(e); return; }
    run();
  } else withCtx(mainCtx, run);
}

let subsetCache = { key: '', rows: [] };
let subsetVersion = 0;
function getSubset(){
  ensureVisibility();
  const mem = liveMemberMask();
  const key = dataVersion + '|' + filterVersion + '|' + liveTabId() + ':' + liveMemKey() + '|' + rowsVersion + '|' + (lassoPreviewMask && !mem ? 'p' + lassoPreviewVersion : '') + '|' + windowKey();
  if (subsetCache.key === key) return subsetCache.rows;
  const out = [];
  const mask = mem || lassoPreviewMask || selMask;
  const win = windowRange();
  for (let i = 0; i < allData.length; i++){
    if (!visMask[i] || !mask[i]) continue;
    if (win && !rowInWindow(allData[i], win)) continue;
    out.push(allData[i]);
  }
  subsetCache = { key, rows: out };
  subsetVersion++;
  return out;
}
function contentRows(){
  ensureVisibility();
  const mask = liveMemberMask() || selMask;
  const out = [];
  for (let i = 0; i < allData.length; i++) if (visMask[i] && mask[i]) out.push(allData[i]);
  return out;
}
function selectedVisibleRows(){
  if (mainCtx && liveCtx !== mainCtx) return withCtx(mainCtx, () => selectedVisibleRows());
  ensureVisibility();
  const out = [];
  for (let i = 0; i < allData.length; i++) if (visMask[i] && selMask[i]) out.push(allData[i]);
  return out;
}
let lassoPreviewVersion = 0;
function setLassoPreview(mask){
  lassoPreviewMask = mask;
  lassoPreviewVersion++;
  invalidate('preview');
}

const dirty = new Set();
let flushPending = false;
function invalidate(...what){
  what.forEach(w => dirty.add(w));
  if (!flushPending){ flushPending = true; requestAnimationFrame(flushChanges); }
}
function flushChanges(){
  flushPending = false;
  const d = new Set(dirty);
  dirty.clear();
  try {
    if (d.size === 1 && d.has('hover')){ updateHoverMarkers(); return; }
    if (d.has('data')){
      if (typeof renderDataList === 'function') renderDataList();
      if (typeof renderFiltersUI === 'function') renderFiltersUI();
      if (typeof renderLegendUI === 'function') renderLegendUI();
      if (typeof v3UploadPoints === 'function') v3UploadPoints();
      if (typeof v3UploadHoles === 'function') v3UploadHoles();
      if (typeof kinInvalidate === 'function') kinInvalidate();
      if (typeof terzaghiInvalidate === 'function') terzaghiInvalidate();
    }
    if ((d.has('data') || d.has('surfaces')) && typeof updateEmptyState === 'function') updateEmptyState();
    if (d.has('surfaces')){
      if (typeof renderDataList === 'function') renderDataList();
      if (typeof kinInvalidate === 'function') kinInvalidate();
      if (typeof terzaghiInvalidate === 'function') terzaghiInvalidate();
    }
    if (d.has('filter') && !d.has('data')){
      if (typeof renderFiltersUI === 'function') renderFiltersUI(true);
      if (typeof renderLegendUI === 'function') renderLegendUI(true);
    } else if (d.has('selection') && !d.has('data') && liveTabId() === MAIN_TAB && typeof renderFiltersUI === 'function'){
      renderFiltersUI(true);
    }
    if (d.has('sets') || d.has('kin') || d.has('groups')){
      if (anyItemFilter(f => DYNAMIC_FIELD_KEYS.includes(f.key))){ syncCatFiltersAll(DYNAMIC_FIELD_KEYS); filterVersion++; }
      if (typeof renderLegendUI === 'function' && !d.has('data')) renderLegendUI(true);
      if (typeof renderFiltersUI === 'function' && !d.has('data')) renderFiltersUI(true);
    } else if ((d.has('tab') || d.has('colors')) && !d.has('data') && typeof renderLegendUI === 'function'){
      renderLegendUI(true);
    }
    if (typeof v3UpdatePointAttributes === 'function') v3UpdatePointAttributes(d);
    renderAllPanes();
    if (typeof renderKinPanel === 'function' && !d.has('preview') && !d.has('hover')) renderKinPanel();
    if (d.has('selection') || d.has('groups') || d.has('data') || d.has('filter') || d.has('window') || d.has('tab')){
      if (typeof renderGroupsPanel === 'function') renderGroupsPanel();
      if (typeof syncNav === 'function') syncNav();
    }
    if (d.has('window') || d.has('data') || d.has('filter') || d.has('selection') || d.has('groups') || d.has('tab') || d.has('colors')){
      if (typeof renderWindowCol === 'function') renderWindowCol();
    }
    if (d.has('data') || d.has('filter') || d.has('kin') || d.has('selection') || d.has('surfaces') || d.has('tab') || d.has('window')){
      if (typeof hazardInvalidate === 'function') hazardInvalidate();
    }
    if (typeof v3Render === 'function') v3Render();
    if (typeof syncProjectButtons === 'function') syncProjectButtons();
    if (typeof checkAutoContourFresh === 'function' && !d.has('preview') && !d.has('hover')) checkAutoContourFresh();
  } catch (e) {
    console.error(e);
  }
}
