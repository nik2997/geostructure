const EYE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const EYE_OFF_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 3l18 18M10.6 6c.5-.1.9-.1 1.4-.1C18.4 5.9 22 12 22 12a17 17 0 0 1-3.3 3.9M6.6 7.3A16.6 16.6 0 0 0 2 12s3.6 6.5 10 6.5c1.6 0 3-.4 4.2-1"/></svg>';
const TYPE_LABEL = { mesh: 'каркас', lines: 'линии', points: 'точки' };

function eyeBtn(on, title, onClick){
  const b = makeEl('button', 'dl-eye' + (on ? ' on' : ''));
  b.type = 'button';
  b.innerHTML = on ? EYE_SVG : EYE_OFF_SVG;
  b.title = title;
  b.addEventListener('click', onClick);
  return b;
}
function xBtn(title, onClick){
  const b = makeEl('button', 'dl-x', '×');
  b.type = 'button'; b.title = title;
  b.addEventListener('click', onClick);
  return b;
}
function layerRow(L, single){
  const it = makeEl('div', 'dl-item' + (single ? '' : ' sub') + (L.visible ? '' : ' off'));
  dlSelectable(it, 'L:' + L.id, 'relief');
  it.appendChild(eyeBtn(L.visible, 'Показать / скрыть слой', () => dlToggle('L:' + L.id, !L.visible, () => { L.visible = !L.visible; v3SceneVersion++; renderDataList(); v3Render(); })));
  const sw = document.createElement('input');
  sw.type = 'color'; sw.className = 'dl-swatch'; sw.value = L.color;
  sw.title = 'Цвет слоя' + (dlLayersFor('L:' + L.id).length > 1 ? ' — для всех выбранных строк' : '');
  sw.addEventListener('input', () => { dlLayersFor('L:' + L.id).forEach(x => { x.color = sw.value; }); v3Render(); });
  sw.addEventListener('change', () => { if (dlLayersFor('L:' + L.id).length > 1) renderDataList(); });
  it.appendChild(sw);
  const name = makeEl('span', 'dl-name', single ? single.name : L.name);
  name.title = (single ? single.file + (L.name && L.name !== single.name ? ' · слой ' + L.name : '') : L.name) + ' — ' + TYPE_LABEL[L.type] + ', ' + Math.round(L.count).toLocaleString(numLoc());
  it.appendChild(name);
  if (L.type !== 'mesh') it.appendChild(makeEl('span', 'dl-count', TYPE_LABEL[L.type]));
  if (L.type === 'mesh'){
    const tr = 100 - (L.opacity != null ? L.opacity : v3.settings.meshOpacity);
    const ob = makeEl('button', 'dl-op' + (tr > 0 ? ' on' : ''));
    ob.type = 'button';
    ob.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor"/></svg>' + (tr > 0 ? '<span>' + Math.round(tr) + '%</span>' : '');
    ob.title = 'Прозрачность каркаса: ' + Math.round(tr) + '%' + (dlLayersFor('L:' + L.id).length > 1 ? ' — для всех выбранных каркасов' : '');
    ob.addEventListener('click', e => { e.stopPropagation(); openLayerOpacity(ob, L); });
    it.appendChild(ob);
    const rel = analysisLayerId === L.id;
    const a = makeEl('button', 'dl-relief' + (rel ? ' on' : ''), 'рельеф');
    a.type = 'button';
    a.setAttribute('aria-pressed', rel ? 'true' : 'false');
    a.title = rel ? 'Рельеф: по нему анализ (откос у точек — кинематика, Терцаги), раскраска по отметке и ортофото. Щелчок — снять'
      : 'Сделать рельефом (вместо текущего). Остальные каркасы — только для вида';
    a.addEventListener('click', e => { e.stopPropagation(); setAnalysisLayer(L.id); });
    it.appendChild(a);
  }
  return it;
}
function tinButton(s){
  const hasTin = s.layers.some(L => L.tin);
  const b = makeEl('button', 'dl-action', hasTin ? '↻ Перестроить поверхность…' : '△ Построить поверхность по точкам и линиям…');
  b.type = 'button';
  b.addEventListener('click', () => openTinDialog(s.id));
  return b;
}
function renderDataList(){
  const host = document.getElementById('dataList');
  keepNavFocus(host, () => renderDataListInner(host));
  syncNav();
  syncProjectButtons();
}
function renderDataListInner(host){
  host.innerHTML = '';
  const subHint = 'Ctrl+щелчок, Shift+щелчок — выбрать несколько строк; глаз у выбранной строки — показать или скрыть все выбранные';
  const sub = makeEl('div', 'side-sub' + (surfaces.length ? ' with-eye' : ''));
  sub.title = subHint;
  if (surfaces.length){
    const allL = surfaces.flatMap(s => s.layers);
    const anyOn = allL.some(L => L.visible);
    sub.appendChild(eyeBtn(anyOn, anyOn ? 'Скрыть все каркасы' : 'Показать все каркасы', () => {
      allL.forEach(L => { L.visible = !anyOn; });
      v3SceneVersion++; renderDataList(); v3Render();
    }));
  }
  sub.appendChild(makeEl('span', '', 'Каркасы'));
  host.appendChild(sub);
  if (!surfaces.length){
    host.appendChild(makeEl('div', 'dl-empty', 'Нет'));
  }
  surfaces.forEach(s => {
    const g = makeEl('div', 'dl-group');
    if (s.layers.length === 1){
      const it = layerRow(s.layers[0], s);
      it.appendChild(xBtn('Убрать файл', () => removeSurface(s.id)));
      g.appendChild(it);
      if (s.layers[0].src) g.appendChild(tinButton(s));
      host.appendChild(g);
      return;
    }
    const anyOn = s.layers.some(L => L.visible);
    const head = makeEl('div', 'dl-item' + (anyOn ? '' : ' off'));
    dlSelectable(head, 'S:' + s.id, 'relief');
    head.appendChild(eyeBtn(anyOn, 'Показать / скрыть все слои', () => dlToggle('S:' + s.id, !anyOn, () => {
      s.layers.forEach(L => { L.visible = !anyOn; });
      v3SceneVersion++; renderDataList(); v3Render();
    })));
    const nm = makeEl('span', 'dl-name', s.name);
    nm.title = s.file;
    nm.style.fontWeight = '700';
    head.appendChild(nm);
    const collapsed = s.layers.length > 1 && (s.collapsed != null ? s.collapsed : s.layers.length > 6);
    if (s.layers.length > 1){
      const relHere = collapsed && s.layers.some(L => L.id === analysisLayerId);
      if (relHere){ const rt = makeEl('span', 'dl-relief on dl-relief-tag', 'рельеф'); rt.title = 'Рельеф — один из слоёв этого файла'; head.appendChild(rt); }
      const cnt = makeEl('span', 'dl-count', s.layers.length + ' ' + plural(s.layers.length, 'слой', 'слоя', 'слоёв'));
      head.appendChild(cnt);
      const arrow = makeEl('button', 'dl-arrow' + (collapsed ? ' closed' : ''), '▾');
      arrow.type = 'button';
      arrow.title = collapsed ? 'Показать слои' : 'Свернуть слои';
      arrow.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      arrow.addEventListener('click', e => { e.stopPropagation(); s.collapsed = !collapsed; renderDataList(); });
      head.appendChild(arrow);
      nm.addEventListener('dblclick', e => { e.preventDefault(); s.collapsed = !collapsed; renderDataList(); });
    }
    head.appendChild(xBtn('Убрать файл', () => removeSurface(s.id)));
    g.appendChild(head);
    if (!collapsed) s.layers.forEach(L => g.appendChild(layerRow(L, null)));
    if (s.layers.some(L => L.src)) g.appendChild(tinButton(s));
    host.appendChild(g);
  });
  host.appendChild(makeEl('div', 'side-sub', 'Замеры')).title = 'Щелчок по строке — открыть на диаграмме; ↑ ↓ — соседняя; Ctrl+щелчок, Shift+щелчок — несколько вместе в «Выборке»';
  if (!datasets.length) host.appendChild(makeEl('div', 'dl-empty', 'Нет'));
  [['map', 'Картирование', 'всё картирование'], ['hole', 'Скважины', 'все скважины']].forEach(([kind, title, what]) => {
    const list = datasets.filter(d => d.kind === kind);
    if (!list.length) return;
    const g2 = makeEl('div', 'dl-group');
    const anyOn = list.some(d => d.visible), allOn = list.every(d => d.visible);
    const collapsed = !!dataListCollapsed[kind];
    const head = makeEl('div', 'dl-item dl-kind' + (anyOn ? '' : ' off') + (anyOn && !allOn ? ' mixed' : ''));
    head.appendChild(eyeBtn(anyOn, anyOn ? 'Скрыть ' + what : 'Показать ' + what, () => setDatasetsKindVisible(kind, !anyOn)));
    const arrow = makeEl('button', 'dl-arrow' + (collapsed ? ' closed' : ''), '▾');
    arrow.type = 'button';
    arrow.title = collapsed ? 'Развернуть список' : 'Свернуть список';
    arrow.addEventListener('click', () => { dataListCollapsed[kind] = !collapsed; renderDataList(); });
    const nm = makeEl('span', 'dl-name dl-kind-name', title);
    nm.title = collapsed ? 'Развернуть список' : 'Свернуть список';
    nm.addEventListener('click', () => { dataListCollapsed[kind] = !collapsed; renderDataList(); });
    head.appendChild(nm);
    const n = list.reduce((a, d) => a + (d.count || 0), 0);
    head.appendChild(makeEl('span', 'dl-count', (kind === 'hole' ? list.length + ' · ' : '') + n));
    head.appendChild(arrow);
    g2.appendChild(head);
    if (!collapsed) list.forEach(ds => g2.appendChild(datasetItem(ds)));
    host.appendChild(g2);
  });
}
const dataListCollapsed = {};
const dlSel = { keys: new Set(), anchor: null };
function dlSelectable(row, key, section){
  row.dataset.sel = key;
  row.dataset.selSec = section;
  if (dlSel.keys.has(key)) row.classList.add('picked');
  row.addEventListener('mousedown', e => { if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault(); });
  row.addEventListener('click', e => {
    if (e.target.closest('button, input, label, select')) return;
    dlRowClick(e, key, section);
  });
}
function dlRowClick(e, key, section){
  const rows = Array.from(document.querySelectorAll('#dataList [data-sel]')).filter(r => r.dataset.selSec === section).map(r => r.dataset.sel);
  const ctrl = e.ctrlKey || e.metaKey;
  if (e.shiftKey && dlSel.anchor && rows.includes(dlSel.anchor)){
    const a = rows.indexOf(dlSel.anchor), b = rows.indexOf(key);
    if (!ctrl) dlSel.keys = new Set();
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) dlSel.keys.add(rows[i]);
  } else if (ctrl){
    if (dlSel.keys.has(key)) dlSel.keys.delete(key); else dlSel.keys.add(key);
    dlSel.anchor = key;
  } else {
    dlSel.keys = dlSel.keys.size === 1 && dlSel.keys.has(key) ? new Set() : new Set([key]);
    dlSel.anchor = key;
  }
  renderDataList();
}
function dlToggle(key, on, single){
  if (!(dlSel.keys.has(key) && dlSel.keys.size > 1)){ single(); return; }
  let scene = false;
  dlSel.keys.forEach(k => {
    const id = Number(k.slice(2));
    if (k[0] === 'S'){ const s = surfaces.find(x => x.id === id); if (s){ s.layers.forEach(L => { L.visible = on; }); scene = true; } }
    else if (k[0] === 'L'){ surfaces.forEach(s => s.layers.forEach(L => { if (L.id === id){ L.visible = on; scene = true; } })); }
  });
  if (scene){ v3SceneVersion++; v3Render(); }
  renderDataList();
}
function dlLayersFor(key){
  const own = () => {
    const id = Number(key.slice(2));
    for (const s of surfaces) for (const L of s.layers) if (L.id === id) return [L];
    return [];
  };
  if (!(dlSel.keys.has(key) && dlSel.keys.size > 1)) return own();
  const out = [];
  dlSel.keys.forEach(k => {
    const id = Number(k.slice(2));
    if (k[0] === 'S'){ const s = surfaces.find(x => x.id === id); if (s) s.layers.forEach(L => { if (!out.includes(L)) out.push(L); }); }
    else if (k[0] === 'L') surfaces.forEach(s => s.layers.forEach(L => { if (L.id === id && !out.includes(L)) out.push(L); }));
  });
  return out.length ? out : own();
}
function openLayerOpacity(btn, L){
  let pop = document.getElementById('layerOpPop');
  if (pop && pop._layer === L.id){ pop.remove(); return; }
  if (pop) pop.remove();
  const targets = dlLayersFor('L:' + L.id).filter(x => x.type === 'mesh');
  pop = makeEl('div', 'dl-op-pop');
  pop.id = 'layerOpPop';
  pop._layer = L.id;
  const head = makeEl('div', 'dl-op-head');
  head.appendChild(makeEl('span', '', 'Прозрачность' + (targets.length > 1 ? ' · ' + targets.length + ' ' + plural(targets.length, 'каркас', 'каркаса', 'каркасов') : '')));
  const val = makeEl('b', '', '');
  head.appendChild(val);
  pop.appendChild(head);
  const cur = 100 - (L.opacity != null ? L.opacity : v3.settings.meshOpacity);
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = '0'; inp.max = '90'; inp.step = '1'; inp.value = String(Math.round(cur));
  const show = () => { val.textContent = inp.value + '%'; };
  show();
  inp.addEventListener('input', () => {
    const op = 100 - Number(inp.value);
    targets.forEach(x => { x.opacity = op; });
    show();
    v3SceneVersion++;
    v3Render();
  });
  inp.addEventListener('change', () => { renderDataList(); const b = document.querySelector('#dataList [data-sel="L:' + L.id + '"] .dl-op'); if (b) positionOpPop(pop, b); });
  pop.appendChild(inp);
  document.body.appendChild(pop);
  positionOpPop(pop, btn);
  inp.focus();
  const close = ev => {
    if (ev.type === 'keydown' && ev.key !== 'Escape') return;
    if (ev.type === 'pointerdown' && (pop.contains(ev.target) || (ev.target.closest && ev.target.closest('.dl-op')))) return;
    pop.remove();
    document.removeEventListener('pointerdown', close, true);
    document.removeEventListener('keydown', close, true);
  };
  document.addEventListener('pointerdown', close, true);
  document.addEventListener('keydown', close, true);
}
function positionOpPop(pop, btn){
  const r = btn.getBoundingClientRect();
  pop.style.left = Math.round(Math.min(window.innerWidth - pop.offsetWidth - 8, r.left)) + 'px';
  pop.style.top = Math.round(r.bottom + 4) + 'px';
}
function setDatasetsKindVisible(kind, on){
  datasets.forEach(d => { if (d.kind === kind) d.visible = !!on; });
  filterVersion++;
  invalidate('filter');
  if (kind === 'hole') v3UploadHoles();
  renderDataList();
  renderZChip();
}
let v3Solo = null;
function soloTargets(id){
  const marked = navMultiIds();
  const ids = marked.has(id) && marked.size > 1 ? Array.from(marked) : [id];
  const isG = !!groupById(id);
  return ids.filter(x => isG ? !!groupById(x) : !!dsOfItem(x));
}
function soloActive(){
  if (!v3Solo) return null;
  if (v3Solo.kind === 'group'){
    v3Solo.ids = v3Solo.ids.filter(id => groupById(id));
  } else {
    const keep = new Set(v3Solo.ids.map(dsOfItem).filter(Boolean).map(d => d.id));
    if (!keep.size || datasets.some(d => keep.has(d.id) ? !d.visible : d.visible)) v3Solo.ids = [];
  }
  if (!v3Solo.ids.length) v3Solo = null;
  return v3Solo;
}
function soloIsOn(id){
  const s = soloActive();
  return !!(s && s.ids.includes(id));
}
function soloApply(id){
  const ids = soloTargets(id);
  if (!ids.length) return;
  const s = soloActive();
  if (s && s.ids.length === ids.length && ids.every(x => s.ids.includes(x))){ soloOff(false); return; }
  soloOff(false, true);
  if (groupById(id)){
    v3Solo = { kind: 'group', ids };
  } else {
    const keep = new Set(ids.map(dsOfItem).map(d => d.id));
    const hid = datasets.filter(d => !keep.has(d.id) && d.visible).map(d => d.id);
    datasets.forEach(d => { d.visible = keep.has(d.id); });
    v3Solo = { kind: 'ds', ids, hid };
  }
  soloChanged();
}
function soloOff(all, quiet){
  const s = soloActive();
  if (all) datasets.forEach(d => { d.visible = true; });
  else if (s && s.kind === 'ds') datasets.forEach(d => { if (s.hid.includes(d.id)) d.visible = true; });
  v3Solo = null;
  if (!quiet) soloChanged();
}
function soloChanged(){
  filterVersion++;
  invalidate('filter');
  v3UploadHoles();
  renderDataList();
  if (typeof renderGroupsPanel === 'function') renderGroupsPanel();
  renderZChip();
}
function anythingHidden(){ return !!soloActive() || datasets.some(d => !d.visible); }
function soloLabel(){
  const s = soloActive();
  if (!s) return '';
  return s.ids.length === 1 ? 'Только «' + tabName(s.ids[0]) + '»' : 'Только ' + s.ids.length + ' ' + (s.kind === 'group' ? plural(s.ids.length, 'группа', 'группы', 'групп') : plural(s.ids.length, 'набор', 'набора', 'наборов'));
}
function soloMenuItems(id){
  const items = [];
  const on = soloIsOn(id);
  const isG = !!groupById(id);
  const n = soloTargets(id).length;
  items.push({ label: on ? 'Вернуть остальные' : (n > 1 ? 'Скрыть все, кроме отмеченных' : 'Скрыть все остальные'),
    hint: isG ? 'в 3D' : 'Alt+глаз', action: () => soloApply(id) });
  if (anythingHidden()) items.push({ label: 'Показать все', action: () => soloOff(true) });
  return items;
}
let soloMaskCache = { key: '', mask: null };
function soloGroupMask(){
  const s = soloActive();
  if (!s || s.kind !== 'group') return null;
  const n = allData.length;
  const key = s.ids.map(id => id + ':' + ctxMemKey(id)).join(',') + '|' + dataVersion + '|' + filterVersion + '|' + rowsVersion + '|' + n;
  if (soloMaskCache.key === key && soloMaskCache.mask) return soloMaskCache.mask;
  const m = new Uint8Array(n);
  s.ids.forEach(id => withCtx(tabCtx(id), () => {
    ensureVisibility();
    const mem = liveMemberMask();
    if (mem) for (let i = 0; i < n; i++) if (mem[i] && visMask[i]) m[i] = 1;
  }));
  soloMaskCache = { key, mask: m };
  return m;
}
function toggleDsVisible(ds){
  const on = !ds.visible;
  const marked = navMultiIds();
  const list = marked.has(dsItemId(ds)) && marked.size > 1 ? Array.from(marked).map(dsOfItem).filter(Boolean) : [ds];
  list.forEach(d => { d.visible = on; });
  filterVersion++;
  invalidate('filter');
  if (list.some(d => d.holeId != null)) v3UploadHoles();
  renderDataList();
  renderZChip();
}
function datasetItem(ds){
  const id = dsItemId(ds);
  const it = makeEl('div', 'dl-item sub' + (ds.visible ? '' : ' off'));
  it.appendChild(eyeBtn(ds.visible, (ds.visible ? 'Скрыть набор (в 3D и на всех диаграммах)' : 'Показать набор') + '. Alt+щелчок — скрыть все остальные', e => { if (e.altKey){ e.preventDefault(); soloApply(id); } else toggleDsVisible(ds); }));
  it.appendChild(itemIcon(id)).title = ds.kind === 'hole' ? 'Скважина' : 'Картирование';
  const name = makeEl('span', 'dl-name nav-name', ds.name);
  name.title = ds.name + ' — открыть на диаграмме. Двойной щелчок или F2 — переименовать';
  name.addEventListener('dblclick', e => { e.stopPropagation(); startItemRename(id); });
  it.appendChild(name);
  it.appendChild(makeEl('span', 'nav-flt'));
  it.appendChild(makeEl('span', 'dl-count', String(ds.count)));
  if (ds.holeId != null){
    const ed = makeEl('button', 'dl-btn', '✎');
    ed.type = 'button'; ed.title = 'Открыть скважину в мастере ввода';
    ed.addEventListener('click', () => openHoleWizard(ds.holeId));
    it.appendChild(ed);
  } else if (ds.manual){
    const ed = makeEl('button', 'dl-btn', '✎');
    ed.type = 'button'; ed.title = 'Открыть точки в мастере ввода';
    ed.addEventListener('click', () => openPointWizard(ds.id));
    it.appendChild(ed);
  } else it.appendChild(makeEl('span', 'dl-btn-ph'));
  it.appendChild(xBtn(ds.kind === 'hole' ? 'Убрать скважину' : 'Убрать набор', () => { removeDataset(ds.id); }));
  bindItemRow(it, id);
  return it;
}

const fltOpenKeys = new Set();
const fltPanelStates = new Map();
function fltPanelState(key){
  let st = fltPanelStates.get(key);
  if (!st){ st = { scroll: 0, q: '' }; fltPanelStates.set(key, st); }
  return st;
}
const fvcCache = new Map();
function filterValuesWithCounts(f){
  const ck = [liveMemKey(), dataVersion, filterVersion, rowsVersion, f.dynamic ? setsVersion + ':' + groupsVersion + ':' + kinVersion : ''].join('|');
  const slot = liveTabId() + '\u0001' + f.key;
  const hit = fvcCache.get(slot);
  if (hit && hit.ck === ck) return hit.val;
  const val = filterValuesWithCountsRaw(f);
  if (fvcCache.size > 600) fvcCache.clear();
  fvcCache.set(slot, { ck, val });
  return val;
}
function filterValuesWithCountsRaw(f){
  const vals = categoryValues(f);
  const cnt = new Map(vals.map(v => [v, 0]));
  filterScopeRows(f).forEach(r => { const v = fieldText(r, f); cnt.set(v, (cnt.get(v) || 0) + 1); });
  return vals.filter(v => cnt.get(v) > 0).map(v => ({ value: v, count: cnt.get(v) }));
}
function filterAllValuesOn(f){
  const flt = filters.find(x => x.key === f.key && x.type === 'cat');
  if (!flt || !flt.sel) return true;
  return filterValuesWithCounts(f).every(x => flt.sel.has(x.value));
}
function activateAllFilterValues(key){
  const f = getField(key);
  if (!f) return;
  if (fieldIsCategorical(f)){
    const allOn = filterAllValuesOn(f);
    const flt = ensureCatFilter(f);
    flt.sel = allOn ? new Set() : new Set(categoryValues(f));
  } else {
    const flt = ensureRangeFilter(f);
    flt.min = null; flt.max = null;
  }
  filtersChanged();
  renderFiltersUI();
  renderLegendUI();
}
function filtersChanged(){
  filterVersion++;
  invalidate('filter');
}
function ensureCatFilter(f){
  let flt = filters.find(x => x.key === f.key && x.type === 'cat');
  if (!flt){
    filters = filters.filter(x => x.key !== f.key);
    const vals = categoryValues(f);
    flt = { id: nextFilterId++, key: f.key, type: 'cat', sel: new Set(vals), total: vals.length, known: new Set(vals), min: null, max: null, keepEmpty: false };
    filters.push(flt);
  }
  if (!flt.sel) flt.sel = new Set(categoryValues(f));
  return flt;
}
function ensureRangeFilter(f){
  let flt = filters.find(x => x.key === f.key && x.type === 'range');
  if (!flt){
    filters = filters.filter(x => x.key !== f.key);
    flt = { id: nextFilterId++, key: f.key, type: 'range', sel: null, min: null, max: null, keepEmpty: false };
    filters.push(flt);
  }
  return flt;
}
function syncCatFilters(){
  filters.forEach(flt => {
    if (flt.type !== 'cat') return;
    const f = getField(flt.key);
    if (!f) return;
    const vals = categoryValues(f);
    if (!flt.sel) flt.sel = new Set(vals);
    else {
      const cur = new Set(vals);
      Array.from(flt.sel).forEach(v => { if (!cur.has(v)) flt.sel.delete(v); });
      if (flt.known) vals.forEach(v => { if (!flt.known.has(v)) flt.sel.add(v); });
    }
    flt.known = new Set(vals);
    flt.total = vals.length;
  });
}
function fieldRange(f, rows){
  let lo = Infinity, hi = -Infinity, n = 0;
  (rows || allData).forEach(r => { const v = fieldNumber(r, f); if (v != null && Number.isFinite(v)){ n++; if (v < lo) lo = v; if (v > hi) hi = v; } });
  return { lo, hi, n };
}
function fmtFieldValue(f, v){
  if (v == null || !Number.isFinite(v)) return '';
  return f.kind === 'date' ? formatDays(v) : String(Math.round(v * 100) / 100).replace('.', decSep());
}
function filterChipValue(f){
  const flt = filters.find(x => x.key === f.key);
  if (fieldIsCategorical(f)){
    if (!flt || flt.type !== 'cat' || !flt.sel) return { text: 'Все', on: false };
    const listed = filterValuesWithCounts(f).map(x => x.value);
    const sel = listed.filter(v => flt.sel.has(v));
    if (sel.length >= listed.length) return { text: 'Все', on: false };
    if (!sel.length) return { text: '(нет)', on: true };
    if (sel.length <= 2) return { text: sel.map(v => v === '' ? '(пусто)' : v).join(', '), on: true };
    return { text: sel.length + ' из ' + listed.length, on: true };
  }
  if (!flt || flt.type !== 'range' || (flt.min == null && flt.max == null)) return { text: 'Все', on: false };
  const r = fieldRange(f, filterScopeRows(f));
  return { text: fmtFieldValue(f, flt.min != null ? flt.min : r.lo) + ' … ' + fmtFieldValue(f, flt.max != null ? flt.max : r.hi), on: true };
}
function activeItemFilters(){
  const keys = new Set(itemFields().map(f => f.key));
  return filters.filter(flt => keys.has(flt.key) && filterIsActive(flt));
}
function renderFiltersUI(soft){
  renderZChip();
  const host = document.getElementById('anFlt');
  if (!host || isPassive()) return;
  syncCatFilters();
  const fields = allData.length ? itemFields() : [];
  const sig = liveTabId() + '|' + fields.map(f => f.key + (fieldIsCategorical(f) ? 'c' : 'n')).join(',');
  if (soft && host._sig === sig){ updateFilterRows(); return; }
  if (soft && host.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox'){ updateFilterRows(); return; }
  if (host._item === liveTabId()){
    host.querySelectorAll('.af-row.open').forEach(row => {
      const q = row.querySelector('.fp-search');
      const list = row.querySelector('.fp-vals');
      fltPanelStates.set(row.dataset.key, { scroll: list ? list.scrollTop : 0, q: q ? q.value : '' });
    });
  } else fltPanelStates.clear();
  host._sig = sig;
  host._item = liveTabId();
  host.innerHTML = '';
  const id = liveTabId();
  const head = makeEl('div', 'af-head');
  const ttl = makeEl('div', 'af-title');
  ttl.appendChild(itemIcon(id));
  ttl.appendChild(makeEl('span', 'af-name-item', tabName(id)));
  head.appendChild(ttl);
  const reset = makeEl('button', 'sp-link af-reset', 'Сбросить');
  reset.type = 'button';
  reset.id = 'fltReset';
  reset.title = 'Снять все фильтры «' + tabName(id) + '»';
  reset.addEventListener('click', () => { filters = []; filtersChanged(); renderFiltersUI(); renderLegendUI(); });
  head.appendChild(reset);
  const fold = makeEl('button', 'sp-link af-fold', 'Свернуть все');
  fold.type = 'button';
  fold.id = 'fltFold';
  fold.title = 'Свернуть все раскрытые фильтры';
  fold.hidden = true;
  fold.addEventListener('click', () => closeFilterPanel());
  head.appendChild(fold);
  host.appendChild(head);
  const info = makeEl('div', 'af-info');
  info.id = 'fltInfo';
  host.appendChild(info);
  if (!fields.length){
    reset.hidden = true;
    const ds = dsOfItem(id);
    let msg = 'Загрузите замеры — кнопками «Импорт» в шапке.';
    if (allData.length){
      if (id === MAIN_TAB) msg = 'В «Выборке» пока нет точек. Обведите их в 3D (Лассо, Рамка) или отметьте скважины и группы в списке слева Ctrl+щелчком — тогда здесь появятся фильтры.';
      else if (ds && !ds.visible) msg = 'Набор скрыт — включите его глаз в «Данных».';
      else if (itemCount(id) && !itemRowsBase().length) msg = 'Все замеры вне среза по отметке Z (кнопка «Отметка Z» в 3D).';
      else msg = 'Нет замеров.';
    }
    host.appendChild(makeEl('div', 'af-empty', msg));
    updateFltTabBadge(0);
    return;
  }
  const list = makeEl('div', 'af-list');
  fields.forEach(f => list.appendChild(buildFilterRow(f)));
  host.appendChild(list);
  const foot = makeEl('div', 'af-foot');
  const apply = makeEl('button', 'an-btn af-apply', 'Применить к… ▾');
  apply.type = 'button';
  apply.id = 'fltApply';
  apply.addEventListener('click', () => showApplyFiltersMenu(apply));
  foot.appendChild(apply);
  host.appendChild(foot);
  updateFilterRows();
}
function updateFilterRows(){
  const host = document.getElementById('anFlt');
  if (!host || isPassive()) return;
  ensureVisibility();
  let nActive = 0;
  host.querySelectorAll('.af-row').forEach(row => {
    const f = getField(row.dataset.key);
    if (!f) return;
    const v = filterChipValue(f);
    if (v.on) nActive++;
    row.classList.toggle('on', v.on);
    const val = row.querySelector('.af-val');
    val.textContent = v.text;
    val.title = v.text;
    const src = row.querySelector('.fchip-src');
    if (src){
      const tag = fieldSrcTag(f);
      src.textContent = tag ? SRC_TAG[tag].mark : '';
      src.className = 'fchip-src' + (tag ? ' ' + tag : '');
      src.title = tag ? SRC_TAG[tag].title : '';
    }
    const cb = row.querySelector('.colorby-toggle');
    if (cb){
      const act = effLegendKey() === f.key;
      cb.classList.toggle('active', act);
      cb.title = act ? 'Выключить окраску' : 'Окраска точек по полю «' + f.name + '»';
    }
  });
  host.querySelectorAll('.af-row.open').forEach(open => {
    const of = getField(open.dataset.key);
    if (!of) return;
    const cur = filters.find(x => x.key === of.key && x.type === 'cat');
    const boxes = open.querySelectorAll('.fp-vals input[type=checkbox]');
    if (boxes.length){
      let allOn = true;
      boxes.forEach(c => { const on = !cur || !cur.sel || cur.sel.has(c.dataset.val); if (c.checked !== on) c.checked = on; if (!on) allOn = false; });
      const all = open.querySelector('.fp-all input');
      if (all) all.checked = allOn;
    }
  });
  syncFilterFold(host);
  const info = host.querySelector('#fltInfo');
  if (info){
    const all = itemRowsBase().length, shown = contentRows().length;
    info.textContent = !all ? '' : shown < all ? 'На диаграмме ' + shown + ' из ' + all : 'На диаграмме все ' + all;
    info.title = shown < all ? 'Остальные ' + (all - shown) + ' отсекают фильтры' : '';
    info.classList.toggle('cut', shown < all);
  }
  const reset = host.querySelector('#fltReset');
  if (reset) reset.hidden = !nActive;
  const apply = host.querySelector('#fltApply');
  if (apply){
    apply.disabled = !nActive;
    apply.title = nActive ? 'Те же фильтры — другим скважинам, наборам, группам' : 'Нет активных фильтров';
  }
  updateFltTabBadge(nActive);
}
function updateFltTabBadge(n){
  const b = document.getElementById('anFltBadge');
  if (b) b.textContent = n ? String(n) : '';
}
function buildFilterRow(f){
  const row = makeEl('div', 'af-row');
  row.dataset.key = f.key;
  const btn = makeEl('div', 'af-btn');
  btn.setAttribute('role', 'button');
  btn.tabIndex = 0;
  btn.appendChild(makeEl('span', 'af-caret', '▸'));
  btn.appendChild(makeEl('span', 'af-name', f.name));
  btn.appendChild(makeEl('span', 'fchip-src'));
  btn.appendChild(makeEl('span', 'af-val', ''));
  const cb = makeEl('button', 'colorby-toggle', '●');
  cb.type = 'button';
  cb.addEventListener('click', e => { e.stopPropagation(); setLegendField(effLegendKey() === f.key ? null : f.key); });
  btn.appendChild(cb);
  const panel = makeEl('div', 'af-panel');
  panel.addEventListener('keydown', e => { if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeFilterRow(row); btn.focus(); } });
  let clickT = 0, toggledAt = 0;
  btn.addEventListener('click', e => {
    if (e.detail > 1) return;
    clearTimeout(clickT);
    const toggle = () => { toggledAt = performance.now(); if (row.classList.contains('open')) closeFilterRow(row); else openFilterPanel(row, f); };
    if (e.detail === 0) toggle(); else clickT = setTimeout(toggle, 220);
  });
  btn.addEventListener('dblclick', e => {
    e.preventDefault();
    clearTimeout(clickT);
    if (performance.now() - toggledAt < 700){
      if (fltOpenKeys.has(f.key)) fltOpenKeys.delete(f.key); else fltOpenKeys.add(f.key);
    }
    activateAllFilterValues(f.key);
  });
  btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); btn.click(); } });
  row.appendChild(btn);
  row.appendChild(panel);
  if (fltOpenKeys.has(f.key)) openFilterPanel(row, f, true);
  return row;
}
function openFilterPanel(row, f, restore){
  const panel = row.querySelector('.af-panel');
  panel.innerHTML = '';
  if (fieldIsCategorical(f)) buildCatPanel(f, panel); else buildRangePanel(f, panel);
  row.classList.add('open');
  fltOpenKeys.add(f.key);
  const st = fltPanelStates.get(f.key);
  if (restore && st){
    const q = panel.querySelector('.fp-search');
    if (q && st.q){ q.value = st.q; q.dispatchEvent(new Event('input')); }
    const list = panel.querySelector('.fp-vals');
    if (list) list.scrollTop = st.scroll;
  } else {
    fltPanelStates.set(f.key, { scroll: 0, q: '' });
    if (!restore) requestAnimationFrame(() => { if (row.isConnected) row.scrollIntoView({ block: 'nearest' }); });
  }
  syncFilterFold();
}
function closeFilterRow(row){
  fltOpenKeys.delete(row.dataset.key);
  fltPanelStates.delete(row.dataset.key);
  row.classList.remove('open');
  row.querySelector('.af-panel').innerHTML = '';
  syncFilterFold();
}
function closeFilterPanel(){
  fltOpenKeys.clear();
  fltPanelStates.clear();
  document.querySelectorAll('#anFlt .af-row.open').forEach(r => { r.classList.remove('open'); r.querySelector('.af-panel').innerHTML = ''; });
  syncFilterFold();
}
function syncFilterFold(host){
  host = host || document.getElementById('anFlt');
  const fold = host && host.querySelector('#fltFold');
  const n = host ? host.querySelectorAll('.af-row.open').length : 0;
  if (fold) fold.hidden = n < 2;
  const list = host && host.querySelector('.af-list');
  if (list) list.classList.toggle('multi', n > 1);
}
function openFilterInPanel(key){
  setAnalysisCollapsed(false);
  setAnalysisTab('flt');
  fltOpenKeys.add(key);
  renderFiltersUI();
  const host = document.getElementById('anFlt');
  const row = host && Array.from(host.querySelectorAll('.af-row')).find(r => r.dataset.key === key);
  if (row) requestAnimationFrame(() => { if (row.isConnected) row.scrollIntoView({ block: 'nearest' }); });
}
function refreshFilterPanel(panel, f){
  const row = panel.closest('.af-row');
  if (row) openFilterPanel(row, f, true);
  updateFilterRows();
}
function buildScopeBlock(f, panel, type){
  if (!filterScopeChoosable(f)) return;
  const wrap = makeEl('div', 'fp-scope');
  wrap.appendChild(makeEl('div', 'fp-scope-cap', 'Фильтр действует на:'));
  const row = makeEl('div', 'fp-scope-row');
  wrap.appendChild(row);
  const flt0 = filters.find(x => x.key === f.key);
  const sc = flt0 ? filterScope(flt0) : { hole: true, map: true };
  const boxes = {};
  [['hole', 'Скважины'], ['map', 'Картирование']].forEach(([k, label]) => {
    const l = makeEl('label', 'fp-scope-opt');
    const c = document.createElement('input');
    c.type = 'checkbox'; c.checked = !!sc[k];
    boxes[k] = c;
    c.addEventListener('change', () => {
      const flt = type === 'cat' ? ensureCatFilter(f) : ensureRangeFilter(f);
      const next = { ...filterScope(flt), [k]: c.checked };
      if (!next.hole && !next.map){ c.checked = true; return; }
      flt.scope = next;
      filtersChanged();
      refreshFilterPanel(panel, f);
    });
    l.appendChild(c);
    l.appendChild(makeEl('span', '', label));
    row.appendChild(l);
  });
  if (sc.hole !== sc.map) (sc.hole ? boxes.hole : boxes.map).disabled = true;
  panel.appendChild(wrap);
}
function buildCatPanel(f, panel){
  buildScopeBlock(f, panel, 'cat');
  const vals = filterValuesWithCounts(f);
  const cur = filters.find(x => x.key === f.key && x.type === 'cat');
  const isOn = v => !cur || !cur.sel || cur.sel.has(v);
  const allL = makeEl('label', 'fp-opt fp-all');
  const all = document.createElement('input');
  all.type = 'checkbox';
  all.checked = vals.every(v => isOn(v.value));
  allL.appendChild(all);
  allL.appendChild(makeEl('span', 'fp-text', 'Выбрать все'));
  panel.appendChild(allL);
  let search = null;
  if (vals.length > 12){
    search = document.createElement('input');
    search.type = 'text'; search.placeholder = 'Поиск значения…'; search.className = 'fp-search';
    panel.appendChild(search);
  }
  const list = makeEl('div', 'fp-vals');
  const cbs = [];
  vals.forEach(v => {
    const l = makeEl('label', 'fp-opt');
    l.dataset.v = v.value.toLowerCase();
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = isOn(v.value);
    c.dataset.val = v.value;
    c.addEventListener('change', () => {
      const flt = ensureCatFilter(f);
      if (c.checked) flt.sel.add(v.value); else flt.sel.delete(v.value);
      all.checked = vals.every(x => flt.sel.has(x.value));
      filtersChanged();
    });
    l.appendChild(c);
    l.appendChild(makeEl('span', 'fp-text', v.value === '' ? '(пусто)' : v.value));
    l.appendChild(makeEl('span', 'cnt', String(v.count)));
    list.appendChild(l);
    cbs.push(c);
  });
  all.addEventListener('change', () => {
    const flt = ensureCatFilter(f);
    const listed = new Set(vals.map(v => v.value));
    flt.sel = new Set(all.checked ? categoryValues(f) : categoryValues(f).filter(v => !listed.has(v)));
    cbs.forEach(c => { c.checked = all.checked; });
    filtersChanged();
  });
  if (search) search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    fltPanelState(f.key).q = search.value;
    list.querySelectorAll('label').forEach(l => { l.style.display = !q || l.dataset.v.includes(q) ? '' : 'none'; });
  });
  list.addEventListener('scroll', () => { fltPanelState(f.key).scroll = list.scrollTop; });
  panel.appendChild(list);
  if (f.kind === 'num'){
    const l = makeEl('label', 'fp-opt fp-foot');
    const c = document.createElement('input'); c.type = 'checkbox'; c.checked = true;
    c.addEventListener('change', () => setFieldAsCat(f, false));
    l.appendChild(c); l.appendChild(makeEl('span', 'fp-text', 'числа как категории'));
    panel.appendChild(l);
  }
}
function setFieldAsCat(f, on){
  f.asCat = !!on;
  forEachItemFilters(list => list.filter(x => x.key !== f.key));
  legendCache.key = '';
  filtersChanged();
  invalidate('colors');
  renderFiltersUI();
  renderLegendUI();
}
function buildRangePanel(f, panel){
  buildScopeBlock(f, panel, 'range');
  const flt = filters.find(x => x.key === f.key && x.type === 'range') || null;
  const isDate = f.kind === 'date';
  const rowsIn = filterScopeRows(f);
  const { lo, hi, n } = fieldRange(f, rowsIn);
  const fmin = flt ? flt.min : null, fmax = flt ? flt.max : null;
  if (n && hi > lo) panel.appendChild(rangeHistogram(rowsIn.map(r => fieldNumber(r, f)), lo, hi, fmin, fmax));
  const rr = makeEl('div', 'flt-range');
  const parse = s => { s = String(s).trim(); if (!s) return null; return isDate ? parseDateDays(s) : parseNumberCell(s); };
  const refresh = () => refreshFilterPanel(panel, f);
  const mk = (val, ph, onSet) => {
    const inp = document.createElement('input');
    inp.type = 'text'; inp.value = fmtFieldValue(f, val); inp.placeholder = ph;
    inp.addEventListener('change', () => { onSet(parse(inp.value)); filtersChanged(); refresh(); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
    return inp;
  };
  rr.appendChild(mk(fmin, Number.isFinite(lo) ? fmtFieldValue(f, lo) : 'от', v => { ensureRangeFilter(f).min = v; }));
  rr.appendChild(makeEl('span', '', '—'));
  rr.appendChild(mk(fmax, Number.isFinite(hi) ? fmtFieldValue(f, hi) : 'до', v => { ensureRangeFilter(f).max = v; }));
  panel.appendChild(rr);
  if (fmin != null || fmax != null){
    const all = makeEl('button', 'sp-link', 'весь диапазон');
    all.type = 'button';
    all.addEventListener('click', () => { const x = ensureRangeFilter(f); x.min = null; x.max = null; filtersChanged(); refresh(); });
    panel.appendChild(all);
  }
  const empties = rowsIn.length - n;
  if (empties && (fmin != null || fmax != null)){
    const l = makeEl('label', 'flt-opt');
    const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!(flt && flt.keepEmpty);
    c.addEventListener('change', () => { ensureRangeFilter(f).keepEmpty = c.checked; filtersChanged(); });
    l.appendChild(c); l.appendChild(makeEl('span', '', 'показывать без значения (' + empties + ')'));
    panel.appendChild(l);
  }
  if (legend.key === f.key){
    panel.appendChild(makeEl('div', 'fp-sec', 'Окраска'));
    const rs = document.createElement('select');
    rs.className = 'fp-select';
    Object.entries(RAMP_NAMES).forEach(([k, label]) => { const o = document.createElement('option'); o.value = k; o.textContent = label; if (legend.ramp === k) o.selected = true; rs.appendChild(o); });
    rs.addEventListener('change', () => { legend.ramp = rs.value; invalidate('colors'); renderLegendUI(); refresh(); });
    panel.appendChild(rs);
    const bar = makeEl('div', 'lg-ramp');
    bar.style.background = rampCss(legend.ramp);
    panel.appendChild(bar);
    const info = legendInfo();
    const cr = makeEl('div', 'flt-range');
    const mkc = (val, onSet) => {
      const inp = document.createElement('input'); inp.type = 'text'; inp.value = fmtFieldValue(f, val);
      inp.addEventListener('change', () => { onSet(parse(inp.value)); invalidate('colors'); renderLegendUI(); refresh(); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
      return inp;
    };
    cr.appendChild(mkc(info ? info.min : null, v => { legend.min = v; }));
    cr.appendChild(makeEl('span', '', '—'));
    cr.appendChild(mkc(info ? info.max : null, v => { legend.max = v; }));
    panel.appendChild(cr);
    const rst = makeEl('button', 'sp-link', 'цвета по данным');
    rst.type = 'button';
    rst.addEventListener('click', () => { legend.min = null; legend.max = null; invalidate('colors'); renderLegendUI(); refresh(); });
    panel.appendChild(rst);
  }
  if (f.kind === 'num' && f.nUniq != null && f.nUniq <= 60 && !f.get){
    const l = makeEl('label', 'flt-opt');
    const c = document.createElement('input'); c.type = 'checkbox'; c.checked = false;
    c.addEventListener('change', () => setFieldAsCat(f, true));
    l.appendChild(c); l.appendChild(makeEl('span', '', 'как категории'));
    panel.appendChild(l);
  }
}
function rangeHistogram(values, lo, hi, fmin, fmax){
  const B = 24, bins = new Array(B).fill(0);
  values.forEach(v => { if (v != null && Number.isFinite(v)) bins[Math.min(B - 1, Math.max(0, Math.floor((v - lo) / (hi - lo) * B)))]++; });
  const mx = Math.max(1, ...bins);
  const hist = makeEl('div', 'flt-hist');
  bins.forEach((c, i) => {
    const b0 = lo + (hi - lo) * i / B, b1 = lo + (hi - lo) * (i + 1) / B;
    const inR = (fmin == null || b1 >= fmin) && (fmax == null || b0 <= fmax);
    const bar = makeEl('i', inR ? 'in' : '');
    bar.style.height = (c / mx * 100) + '%';
    hist.appendChild(bar);
  });
  return hist;
}

const FLT_NO_COPY = ['ds', 'set', 'kin'];
function showApplyFiltersMenu(btn){
  const src = liveTabId();
  const marked = Array.from(navMultiIds()).filter(id => id !== src);
  const holeIds = datasets.filter(d => d.kind === 'hole').map(dsItemId).filter(id => id !== src);
  const everything = navOrder().filter(id => id !== src);
  const r = btn.getBoundingClientRect();
  showCtxMenu(r.left, r.bottom + 4, [
    { label: 'Отмеченным в списке', hint: marked.length ? String(marked.length) : 'Ctrl+щелчок по строкам', disabled: !marked.length, action: () => applyFiltersTo(marked, 'отмеченным') },
    { label: 'Всем скважинам', hint: String(holeIds.length), disabled: !holeIds.length, action: () => applyFiltersTo(holeIds, 'всем скважинам') },
    { label: 'Всему', hint: 'скважины, картирование, группы, «Выборка»', disabled: !everything.length, action: () => applyFiltersTo(everything, 'всему') }
  ], 'Фильтры «' + tabName(src) + '» —');
}
function applyFiltersTo(targets, what){
  const src = liveTabId();
  const srcFields = itemFields().filter(f => !FLT_NO_COPY.includes(f.key));
  const snap = new Map();
  srcFields.forEach(f => {
    const flt = filters.find(x => x.key === f.key);
    if (flt && filterIsActive(flt)) snap.set(f.key, flt);
  });
  let changed = 0, skipped = 0;
  targets.forEach(id => {
    if (id === src || !itemExists(id)) return;
    withCtx(tabCtx(id), () => {
      const own = new Set(itemFields(true).map(f => f.key));
      const common = srcFields.filter(f => own.has(f.key));
      if (!common.some(f => snap.has(f.key))){ skipped++; return; }
      const keys = new Set(common.map(f => f.key));
      filters = filters.filter(x => !keys.has(x.key));
      common.forEach(f => { const s = snap.get(f.key); if (s) filters.push(cloneFilter(s)); });
      syncCatFilters();
      changed++;
    });
  });
  filterVersion++;
  invalidate('filter');
  syncNav();
  if (changed) showToast('Фильтры «' + tabName(src) + '» применены ' + what + ': ' + changed + (skipped ? ' (у ' + skipped + ' нет таких полей)' : ''), null, 3200);
  else showToast('Ни у кого из них нет полей с этими фильтрами', 'warn', 3200);
}

let zPanelOpen = false;
const Z_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M4 17h16"/><path d="M12 9.5v5M9.8 12.2 12 14.5l2.2-2.3"/></svg>';
function zDataRange(){
  const dsVis = new Map(datasets.map(d => [d.id, d.visible]));
  let lo = Infinity, hi = -Infinity;
  const zs = [];
  allData.forEach(r => { if (dsVis.get(r.ds) === false || !Number.isFinite(r.z)) return; zs.push(r.z); if (r.z < lo) lo = r.z; if (r.z > hi) hi = r.z; });
  return { lo, hi, zs };
}
function renderZChip(){
  renderZChipInner();
  layoutV3Top();
}
function layoutV3Top(){
  const top = document.querySelector('#v3Card .v3-top');
  const z = document.getElementById('v3Z');
  if (!top || !z) return;
  const wasInline = top.classList.contains('z-inline');
  top.classList.remove('z-inline', 'z-compact');
  z.style.top = '';
  if (z.hidden) return;
  const tools = document.getElementById('v3Tools'), views = document.getElementById('v3Views');
  if (!tools || !views) return;
  const tr = tools.getBoundingClientRect(), vr = views.getBoundingClientRect(), pr = top.getBoundingClientRect();
  if (!vr.width || vr.top < tr.bottom - 2) return;
  const zWidth = () => { let w = 0; [...z.children].forEach(c => { if (!c.classList.contains('zc-panel')) w += c.offsetWidth + 4; }); return w; };
  const room = vr.left - pr.left - 8;
  if (zWidth() > room){
    top.classList.add('z-compact');
    if (zWidth() > room){ top.classList.remove('z-compact'); return; }
  }
  top.classList.add('z-inline');
  z.style.top = Math.round(vr.top - pr.top + (vr.height - 30) / 2) + 'px';
  if (!wasInline && typeof v3PlaceInfo === 'function') v3PlaceInfo();
}
function renderZChipInner(){
  const host = document.getElementById('v3Z');
  if (!host) return;
  host.hidden = !allData.length;
  if (!allData.length){ host.innerHTML = ''; zPanelOpen = false; return; }
  if (host.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'text') return;
  host.innerHTML = '';
  const on = zRangeActive();
  const { lo, hi, zs } = zDataRange();
  const fmt = v => fmtNum(v, Math.abs(hi - lo) < 20 ? 1 : 0);
  const btn = makeEl('button', 'zc-btn' + (on ? ' on' : '') + (zPanelOpen ? ' open' : ''));
  btn.type = 'button';
  btn.id = 'v3ZBtn';
  btn.innerHTML = Z_ICON;
  btn.appendChild(makeEl('span', 'zc-label', 'Отметка Z'));
  btn.appendChild(makeEl('span', 'zc-val', on ? (zRange.min != null ? fmt(zRange.min) : '…') + ' – ' + (zRange.max != null ? fmt(zRange.max) : '…') : 'все'));
  btn.appendChild(makeEl('span', 'zc-arr', zPanelOpen ? '▴' : '▾'));
  btn.title = 'Срез по отметке: точки вне диапазона скрыты везде — в 3D и на всех диаграммах';
  btn.setAttribute('aria-expanded', zPanelOpen ? 'true' : 'false');
  btn.addEventListener('click', () => { zPanelOpen = !zPanelOpen; renderZChip(); });
  host.appendChild(btn);
  if (on){
    const x = makeEl('button', 'zc-x', '×');
    x.type = 'button'; x.title = 'Снять срез';
    x.addEventListener('click', () => { setZRange(null, null); renderZChip(); });
    host.appendChild(x);
  }
  const solo = soloActive();
  if (solo){
    const sb = makeEl('button', 'zc-btn on solo-chip');
    sb.type = 'button'; sb.id = 'v3SoloBtn';
    sb.appendChild(makeEl('span', 'zc-val', soloLabel()));
    sb.title = (solo.kind === 'group' ? 'В 3D показаны только точки группы' : 'Остальные наборы скрыты') + '. Щелчок — показать все';
    sb.addEventListener('click', () => soloOff(true));
    const sx = makeEl('span', 'solo-x', '×');
    sb.appendChild(sx);
    host.appendChild(sb);
  }
  if (!zPanelOpen) return;
  const panel = makeEl('div', 'zc-panel');
  panel.appendChild(makeEl('div', 'zc-cap', 'Показывать замеры с отметкой'));
  if (zs.length && hi > lo) panel.appendChild(rangeHistogram(zs, lo, hi, zRange.min, zRange.max));
  const rr = makeEl('div', 'flt-range');
  const mk = (val, ph, which) => {
    const inp = document.createElement('input');
    inp.type = 'text'; inp.inputMode = 'decimal'; inp.value = val != null ? fmtNum(val, 1) : ''; inp.placeholder = ph;
    inp.addEventListener('change', () => {
      const v = parseNumberCell(String(inp.value).trim());
      if (which === 'min') setZRange(v, zRange.max); else setZRange(zRange.min, v);
      renderZChip();
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); inp.blur(); } else if (e.key === 'Escape'){ e.preventDefault(); zPanelOpen = false; renderZChip(); } });
    return inp;
  };
  rr.appendChild(mk(zRange.min, Number.isFinite(lo) ? 'от ' + fmt(lo) : 'от', 'min'));
  rr.appendChild(makeEl('span', '', '—'));
  rr.appendChild(mk(zRange.max, Number.isFinite(hi) ? 'до ' + fmt(hi) : 'до', 'max'));
  panel.appendChild(rr);
  const l = makeEl('label', 'flt-opt');
  const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!v3.settings.clipToZFilter;
  c.addEventListener('change', () => { v3.settings.clipToZFilter = c.checked; v3SceneVersion++; v3Render(); });
  l.appendChild(c); l.appendChild(makeEl('span', '', 'обрезать по этим отметкам и каркасы'));
  panel.appendChild(l);
  if (on){
    ensureBase();
    const n = baseCount;
    panel.appendChild(makeEl('div', 'zc-note', 'В срезе ' + n + ' из ' + zs.length + ' замеров'));
  }
  host.appendChild(panel);
}
document.addEventListener('pointerdown', e => {
  if (zPanelOpen && !(e.target.closest && e.target.closest('#v3Z'))){ zPanelOpen = false; renderZChip(); }
}, true);

function tabRowsUnfiltered(){ return itemRowsBase(); }
function legendHiddenSet(f){
  const flt = filters.find(x => x.key === f.key && x.type === 'cat');
  return flt && flt.sel ? flt.sel : null;
}
function paneLegendSig(){
  const lf = lithoFieldBase();
  return [liveTabId(), liveMemKey(), dataVersion, filterVersion, effLegendKey(), legend.ramp, legend.min, legend.max,
    lf ? lf.key : '', windowState.lithoKey, setsVersion, groupsVersion, kinVersion, rowsVersion, JSON.stringify(legendColors)].join('|');
}
function renderPaneLegend(p, force){
  const host = p && p.legend;
  if (!host || isExporting) return;
  if (panelBusy(host)) return;
  const sig = paneLegendSig();
  if (!force && host._sig === sig) return;
  host._sig = sig;
  host.innerHTML = '';
  const rows = allData.length ? tabRowsUnfiltered() : [];
  let any = false;
  const lf = rows.length ? lithoFieldBase() : null;
  if (lf){
    const present = new Set(rows.map(r => fieldText(r, lf)));
    const vals = categoryValues(lf).filter(v => v !== '' && present.has(v));
    if (vals.length){
      any = true;
      const shown = legendHiddenSet(lf);
      const cmap = lithoColorMap(lf);
      const grp = legendGroupHead(lf, lf.name);
      const items = makeEl('div', 'pl-items');
      vals.forEach(v => {
        const on = !shown || shown.has(v);
        const it = makeEl('span', 'pl-item' + (on ? '' : ' off'));
        it.title = 'Щелчок — выделить точки «' + v + '» (Ctrl — добавить, Shift — убрать). Двойной щелчок — ' + (on ? 'скрыть' : 'показать') + ' значение';
        const sw = makeEl('span', 'pl-sw');
        sw.style.background = on ? (cmap.get(v) || '#c9ccc6') : '#ffffff';
        it.appendChild(sw);
        it.appendChild(makeEl('span', '', v));
        bindLegendValue(it, p, lf, v);
        items.appendChild(it);
      });
      grp.appendChild(items);
      host.appendChild(grp);
    }
  }
  const info = rows.length ? legendInfo() : null;
  if (info && (!lf || info.field.key !== lf.key) && !(info.field.key === 'group' && !groups.length)){
    const f = info.field;
    const grp = legendGroupHead(f, f.name);
    if (info.categorical){
      const present = new Set(rows.map(r => fieldText(r, f)));
      const vals = info.values.filter(v => present.has(v));
      const shown = legendHiddenSet(f);
      const items = makeEl('div', 'pl-items');
      vals.forEach(v => {
        const on = !shown || shown.has(v);
        const it = makeEl('span', 'pl-item' + (on ? '' : ' off'));
        const sw = document.createElement('input');
        sw.type = 'color'; sw.className = 'pl-sw';
        sw.value = info.colorMap.get(v) || '#c9ccc6';
        sw.title = 'Цвет «' + (v === '' ? '(пусто)' : v) + '»';
        sw.addEventListener('click', e => e.stopPropagation());
        sw.addEventListener('input', () => setCategoryColor(f, v, sw.value));
        sw.addEventListener('change', () => { sw.blur(); renderLegendUI(true); });
        it.appendChild(sw);
        const lab = makeEl('span', '', v === '' ? '(пусто)' : v);
        it.appendChild(lab);
        it.title = 'Щелчок — выделить точки «' + (v === '' ? '(пусто)' : v) + '» (Ctrl — добавить, Shift — убрать). Двойной щелчок — ' + (on ? 'скрыть' : 'показать') + ' значение';
        bindLegendValue(it, p, f, v);
        items.appendChild(it);
      });
      if (vals.length){ any = true; grp.appendChild(items); host.appendChild(grp); }
    } else {
      any = true;
      const bar = makeEl('div', 'pl-ramp');
      bar.style.background = rampCss(legend.ramp);
      grp.appendChild(bar);
      const labs = makeEl('div', 'pl-ramp-labels');
      labs.appendChild(makeEl('span', '', fmtFieldValue(f, info.min)));
      labs.appendChild(makeEl('span', '', fmtFieldValue(f, info.max)));
      grp.appendChild(labs);
      host.appendChild(grp);
    }
  }
  host.classList.toggle('visible', any);
  layoutPaneOverlays(p);
}
const PANE_TOOLS_MIN_W = 160;
function layoutPaneOverlays(p, noScale){
  const L = p && p.legend;
  if (!L) return;
  const vis = L.classList.contains('visible');
  L.classList.remove('low', 'low-left');
  L.style.top = ''; L.style.bottom = ''; L.style.left = '';
  p.root.classList.remove('lg-bl');
  const lw = vis ? Math.ceil(L.offsetWidth) : 0;
  const obR = parseFloat(p.root.style.getPropertyValue('--ob-r')) || 0;
  const obL = parseFloat(p.root.style.getPropertyValue('--ob-l')) || 0;
  const low = vis && p.root.clientWidth - obR - obL - lw - 34 < PANE_TOOLS_MIN_W;
  if (low) placeLowLegend(p, L, obL, obR);
  const v = (low ? 0 : lw) + 'px';
  if (p.root.style.getPropertyValue('--lg-w') !== v) p.root.style.setProperty('--lg-w', v);
  fitHeadInfo(p);
  const sb = p.root.querySelector('.sel-bar');
  if (sb && !sb.hidden) fitSelBar(sb);
  if (!noScale && p.dscale && p.dscale.classList.contains('visible')) withPane(p, placeDensityScale);
}
function placeLowLegend(p, L, obL, obR){
  const wr = p.wrap.getBoundingClientRect();
  const lw = L.offsetWidth, lh = L.offsetHeight;
  const rectOf = el => { if (!el || !el.offsetParent) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? r : null; };
  const oc = rectOf(p.wrap.querySelector('.overlay-controls'));
  const zc = rectOf(p.wrap.querySelector('.zoom-controls'));
  const obst = [rectOf(p.dscale), oc, zc].filter(Boolean);
  const cr = p.plot.getBoundingClientRect();
  const circ = cr.width ? { x: cr.left + cr.width / 2, y: cr.top + cr.height / 2, r: cr.width * 0.49 } : null;
  const cap = p.cond && !p.cond.hidden ? rectOf(p.cond) : null;
  const lift = (x, b) => cap && x < cap.right + 6 && x + lw > cap.left - 6 ? Math.max(b, wr.bottom - cap.top + 6) : b;
  const xr = wr.right - 12 - obR - lw, xl = wr.left + 14 + obL;
  const spots = [
    { side: 'r', x: xr, bottom: lift(xr, oc ? wr.bottom - oc.top + 8 : 60) },
    { side: 'l', x: xl, bottom: lift(xl, zc ? wr.bottom - zc.top + 8 : 56) }
  ];
  let best = null;
  spots.forEach(sp => {
    const top = wr.bottom - sp.bottom - lh;
    let bad = 0;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++){
      const x = sp.x + (i + 0.5) / 8 * lw, y = top + (j + 0.5) / 6 * lh;
      if (y < wr.top + 40) { bad++; continue; }
      if (circ && Math.hypot(x - circ.x, y - circ.y) < circ.r){ bad++; continue; }
      if (obst.some(o => x >= o.left && x <= o.right && y >= o.top && y <= o.bottom)) bad++;
    }
    if (!best || bad < best.bad) best = { ...sp, bad };
  });
  L.classList.add('low');
  L.style.bottom = Math.round(best.bottom) + 'px';
  if (best.side === 'l'){
    L.classList.add('low-left');
    L.style.left = Math.round(best.x - wr.left) + 'px';
    p.root.classList.add('lg-bl');
    p.root.style.setProperty('--lg-bl-top', Math.round(best.bottom + lh + 6) + 'px');
  }
}
function legendGroupHead(f, title){
  const pane = livePane;
  const grp = makeEl('div', 'pl-group');
  const row = makeEl('div', 'pl-title-row');
  row.appendChild(makeEl('span', 'pl-title', title));
  const act = effLegendKey() === f.key;
  const cb = makeEl('button', 'colorby-toggle' + (act ? ' active' : ''), '●');
  cb.type = 'button';
  cb.title = act ? 'Выключить окраску' : 'Окраска точек по полю «' + f.name + '»';
  cb.addEventListener('click', e => { e.stopPropagation(); setLegendField(act ? null : f.key); });
  row.appendChild(cb);
  grp.appendChild(row);
  if (fieldIsCategorical(f)){
    row.title = 'Двойной щелчок — включить все значения (если включены все — выключить)';
    grp.addEventListener('dblclick', e => {
      if (e.target.closest('.pl-item, button, input')) return;
      e.preventDefault(); e.stopPropagation();
      const p = pane && panes.includes(pane) ? pane : focusedPane();
      withPane(p, () => activateAllFilterValues(f.key));
    });
  }
  return grp;
}
function bindLegendValue(it, pane, f, v){
  let t = 0;
  const isSw = e => e.target && e.target.tagName === 'INPUT';
  it.addEventListener('click', e => {
    if (isSw(e)) return;
    e.stopPropagation();
    if (e.detail > 1) return;
    clearTimeout(t);
    const mode = selectionModeOf(e);
    t = setTimeout(() => legendSelectValue(pane, f, v, mode), 230);
  });
  it.addEventListener('dblclick', e => {
    if (isSw(e)) return;
    e.preventDefault(); e.stopPropagation();
    clearTimeout(t);
    const p = pane && panes.includes(pane) ? pane : focusedPane();
    withPane(p, () => toggleCategoryVisibility(f, v));
  });
}
function legendSelectValue(pane, f, v, mode){
  const p = pane && panes.includes(pane) && visiblePanes().includes(pane) ? pane : focusedPane();
  withPane(p, () => {
    const rows = contentRows().filter(r => fieldText(r, f) === v);
    const name = v === '' ? '(пусто)' : v;
    if (!rows.length){
      const flt = filters.find(x => x.key === f.key && x.type === 'cat');
      showToast(flt && flt.sel && !flt.sel.has(v) ? '«' + name + '» выключено — двойной щелчок включит' : 'У точек «' + tabName(liveTabId()) + '» нет видимых «' + name + '»', null, 2800);
      return;
    }
    diagramMark(rows, mode);
    linkedArea = null;
    render();
    armPaneInfo(p);
  });
}
function setCategoryColor(f, value, color){
  if (f.key === 'set'){ const s = fractureSets.find(x => x.name === value); if (s){ s.color = color; bumpSets(); renderSetsPanel(); } }
  else if (f.key === 'group'){ const g = groups.find(x => x.name === value); if (g) setGroupColor(g, color); }
  else { (legendColors[f.key] || (legendColors[f.key] = {}))[value] = color; legendCache.key = ''; }
  invalidate('colors');
}
function renderLegendUI(soft){
  updateFilterRows();
  renderV3Legend();
  if (typeof syncPointsPop === 'function') syncPointsPop();
  if (!panes.length) return;
  visiblePanes().forEach(p => withPane(p, () => renderPaneLegend(p, !soft)));
}
let v3LegendCollapsed = false;
function renderV3Legend(){
  const host = document.getElementById('v3Legend');
  if (!host || isExporting || panelBusy(host)) return;
  const info = allData.length ? legendInfo() : null;
  const f = info ? info.field : null;
  if (!f || (f.key === 'group' && !groups.length)){
    host.hidden = true; host.innerHTML = ''; host._sig = '';
    return;
  }
  const sig = [f.key, dataVersion, filterVersion, legend.ramp, legend.min, legend.max, groupsVersion, setsVersion, kinVersion,
    datasets.map(d => d.visible ? 1 : 0).join(''), JSON.stringify(legendColors[f.key] || {}), v3LegendCollapsed].join('|');
  if (host._sig === sig && !host.hidden) return;
  host._sig = sig;
  host.hidden = false;
  host.innerHTML = '';
  const head = makeEl('div', 'v3l-head');
  const tg = makeEl('button', 'v3l-title');
  tg.type = 'button';
  tg.innerHTML = '<span class="v3l-arr">' + (v3LegendCollapsed ? '▸' : '▾') + '</span>';
  tg.appendChild(makeEl('span', 'v3l-name', f.name));
  tg.title = (v3LegendCollapsed ? 'Развернуть' : 'Свернуть') + ' легенду. Точки окрашены по полю «' + f.name + '»';
  tg.addEventListener('click', () => { v3LegendCollapsed = !v3LegendCollapsed; renderV3Legend(); });
  head.appendChild(tg);
  const off = makeEl('button', 'v3l-off', '×');
  off.type = 'button';
  off.title = 'Выключить окраску';
  off.addEventListener('click', () => setLegendField(null));
  head.appendChild(off);
  host.appendChild(head);
  if (v3LegendCollapsed) return;
  if (info.categorical){
    const dsVis = new Map(datasets.map(d => [d.id, d.visible]));
    const cnt = new Map();
    allData.forEach(r => { if (dsVis.get(r.ds) === false) return; const v = fieldText(r, f); cnt.set(v, (cnt.get(v) || 0) + 1); });
    const vals = info.values.filter(v => cnt.get(v));
    const shown = legendHiddenSet(f);
    const list = makeEl('div', 'v3l-items');
    vals.forEach(v => {
      const on = !shown || shown.has(v);
      const it = makeEl('div', 'v3l-item' + (on ? '' : ' off'));
      const sw = document.createElement('input');
      sw.type = 'color'; sw.className = 'pl-sw';
      sw.value = info.colorMap.get(v) || '#c9ccc6';
      sw.title = 'Цвет «' + (v === '' ? '(пусто)' : v) + '»';
      sw.addEventListener('click', e => e.stopPropagation());
      sw.addEventListener('input', () => setCategoryColor(f, v, sw.value));
      sw.addEventListener('change', () => { sw.blur(); renderLegendUI(true); });
      it.appendChild(sw);
      it.appendChild(makeEl('span', 'v3l-label', v === '' ? '(пусто)' : v));
      it.appendChild(makeEl('span', 'v3l-n', String(cnt.get(v))));
      it.title = 'Щелчок — выделить точки «' + (v === '' ? '(пусто)' : v) + '» открытого элемента (Ctrl — добавить, Shift — убрать). Двойной щелчок — ' + (on ? 'скрыть' : 'показать') + ' значение';
      bindLegendValue(it, null, f, v);
      list.appendChild(it);
    });
    if (fieldIsCategorical(f)) list.addEventListener('dblclick', e => {
      if (e.target.closest('.v3l-item')) return;
      e.preventDefault();
      withPane(focusedPane(), () => activateAllFilterValues(f.key));
    });
    host.appendChild(list);
  } else {
    const bar = makeEl('div', 'v3l-ramp');
    bar.style.background = rampCss(legend.ramp);
    host.appendChild(bar);
    const labs = makeEl('div', 'v3l-ramp-labels');
    labs.appendChild(makeEl('span', '', fmtFieldValue(f, info.min)));
    labs.appendChild(makeEl('span', '', fmtFieldValue(f, info.max)));
    host.appendChild(labs);
  }
}
function toggleCategoryVisibility(f, value){
  if (!filterValuesWithCounts(f).some(x => x.value === value)){
    showToast(liveTabId() === MAIN_TAB && !mainSelCount() ? '«Выборка» пуста — фильтр некуда ставить: откройте скважину или выберите точки'
      : 'У точек «' + tabName(liveTabId()) + '» нет значения «' + (value || '(пусто)') + '»', null, 3200);
    return;
  }
  const flt = ensureCatFilter(f);
  if (flt.sel.has(value)) flt.sel.delete(value); else flt.sel.add(value);
  filtersChanged();
  renderFiltersUI(true);
  renderLegendUI();
}

let analysisAutoCollapsed = false;
function setAnalysisCollapsed(c, auto){
  const a = document.getElementById('analysis');
  a.classList.toggle('collapsed', !!c);
  analysisAutoCollapsed = !!(c && auto);
  const b = document.getElementById('anCollapse');
  b.textContent = c ? '‹' : '›';
  b.title = c ? 'Развернуть панель' : 'Свернуть панель';
}
function setAnalysisTab(tab){
  document.querySelectorAll('#anTabs button[data-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
    b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false');
  });
  document.getElementById('anFlt').hidden = tab !== 'flt';
  document.getElementById('analysis').classList.toggle('tab-flt', tab === 'flt');
  document.getElementById('anSets').hidden = tab !== 'sets';
  document.getElementById('anKin').hidden = tab !== 'kin';
  if (tab === 'flt') renderFiltersUI();
  if (tab === 'sets') renderSetsPanel();
  if (tab === 'kin') renderKinPanel();
}
function bindLayoutUI(){
  document.querySelectorAll('.side-sec .side-head').forEach(h => h.addEventListener('click', () => h.parentElement.classList.toggle('closed')));
  const grid = document.getElementById('mainGrid');
  document.getElementById('sideCollapse').addEventListener('click', () => {
    const c = grid.classList.toggle('side-collapsed');
    document.getElementById('sideCollapse').textContent = c ? '›' : '‹';
    document.getElementById('sideCollapse').title = c ? 'Развернуть панель' : 'Свернуть панель';
  });
  document.querySelectorAll('#anTabs button[data-tab]').forEach(b => b.addEventListener('click', () => {
    setAnalysisCollapsed(false);
    setAnalysisTab(b.dataset.tab);
  }));
  document.getElementById('anCollapse').addEventListener('click', () => {
    setAnalysisCollapsed(!document.getElementById('analysis').classList.contains('collapsed'));
  });
  const sr = document.getElementById('sideResizer');
  try { const w = localStorage.getItem('s3d-side-w'); if (w) grid.style.setProperty('--side-open-w', w); } catch (e) {}
  sr.addEventListener('pointerdown', e => {
    if (grid.classList.contains('side-collapsed') || e.button !== 0) return;
    e.preventDefault();
    sr.classList.add('dragging');
    document.body.classList.add('col-resizing');
    sr.setPointerCapture(e.pointerId);
    const left = document.getElementById('side').getBoundingClientRect().left;
    let want = null, raf = 0;
    const apply = () => { raf = 0; if (want != null) grid.style.setProperty('--side-open-w', want); };
    const move = ev => { want = Math.round(clamp(ev.clientX - left, 200, 480)) + 'px'; if (!raf) raf = requestAnimationFrame(apply); };
    const up = () => {
      if (raf){ cancelAnimationFrame(raf); apply(); }
      sr.classList.remove('dragging');
      document.body.classList.remove('col-resizing');
      sr.removeEventListener('pointermove', move);
      sr.removeEventListener('pointerup', up);
      sr.removeEventListener('pointercancel', up);
      try { localStorage.setItem('s3d-side-w', grid.style.getPropertyValue('--side-open-w')); } catch (err) {}
    };
    sr.addEventListener('pointermove', move);
    sr.addEventListener('pointerup', up);
    sr.addEventListener('pointercancel', up);
  });
  sr.addEventListener('dblclick', () => {
    grid.style.removeProperty('--side-open-w');
    try { localStorage.removeItem('s3d-side-w'); } catch (err) {}
  });
  const sp = document.getElementById('splitter');
  try { const w = localStorage.getItem('s3d-chart-w'); if (w) grid.style.setProperty('--chart-w', w); } catch (e) {}
  sp.addEventListener('pointerdown', e => {
    if (e.target.closest('.split-detach') || diagDoc()) return;
    e.preventDefault();
    sp.classList.add('dragging');
    sp.setPointerCapture(e.pointerId);
    const rect = grid.getBoundingClientRect();
    let want = null, raf = 0;
    const apply = () => { raf = 0; if (want != null) grid.style.setProperty('--chart-w', want); };
    const move = ev => {
      const right = rect.right - ev.clientX - 6;
      const pct = clamp(right / rect.width * 100, 30, 75);
      want = pct.toFixed(2) + '%';
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const up = () => {
      if (raf){ cancelAnimationFrame(raf); apply(); }
      sp.classList.remove('dragging');
      sp.removeEventListener('pointermove', move);
      sp.removeEventListener('pointerup', up);
      try { localStorage.setItem('s3d-chart-w', grid.style.getPropertyValue('--chart-w')); } catch (err) {}
    };
    sp.addEventListener('pointermove', move);
    sp.addEventListener('pointerup', up);
  });
  document.getElementById('detachBtn').addEventListener('click', e => { e.stopPropagation(); if (diagDoc()) attachDiagrams(); else detachDiagrams(); });
}

const DIAG_MOVE_IDS = ['chartTools', 'chartCard', 'tzPop', 'cmpOverlay', 'zwTipTop', 'zwTipBot'];
let diagHome = null;
let diagWatch = 0;
function diagWinGeom(){
  let g = null;
  try { g = JSON.parse(localStorage.getItem('s3d.diagWin') || 'null'); } catch (e) {}
  if (g && g.w > 300 && g.h > 300) return g;
  const card = document.getElementById('chartCard').getBoundingClientRect();
  return { w: Math.round(Math.max(640, card.width + 20)), h: Math.round(Math.max(560, window.outerHeight || 800)),
    x: Math.round((window.screenX || 0) + (window.outerWidth || 1200)), y: Math.round(window.screenY || 0) };
}
function saveDiagWinGeom(){
  const w = diagWin;
  if (!w || w.closed) return;
  try { localStorage.setItem('s3d.diagWin', JSON.stringify({ w: w.outerWidth, h: w.outerHeight, x: w.screenX, y: w.screenY })); } catch (e) {}
}
function syncDiagBodyClass(){
  const d = diagDoc();
  if (!d) return;
  const cls = Array.from(document.body.classList).filter(c => c !== 'diag-detached');
  d.body.className = cls.concat(['diag-win']).join(' ');
  d.documentElement.lang = document.documentElement.lang || 'ru';
}
function detachDiagrams(){
  if (diagDoc()) { diagWin.focus(); return; }
  const g = diagWinGeom();
  let w = null;
  try { w = window.open('', 's3dDiagrams', `popup=yes,width=${g.w},height=${g.h},left=${g.x},top=${g.y}`); } catch (e) { w = null; }
  if (!w){ showToast('Браузер не открыл окно — разрешите всплывающие окна для этого файла', 'warn', 5000); return; }
  let d;
  try {
    d = w.document;
    d.open();
    d.write('<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Stereonet 3D — диаграммы</title></head><body></body></html>');
    d.close();
  } catch (e) {
    try { w.close(); } catch (e2) {}
    showToast('Этот браузер не даёт вынести диаграммы в отдельное окно для файла с диска', 'warn', 6000);
    return;
  }
  installI18n(w);
  d.documentElement.lang = LANG;
  document.querySelectorAll('style').forEach(st => { if (st.ownerDocument === document){ const c = d.createElement('style'); c.textContent = st.textContent; d.head.appendChild(c); } });
  const bar = d.createElement('div'); bar.className = 'dw-bar';
  const main = d.createElement('div'); main.className = 'dw-main';
  const back = d.createElement('button'); back.type = 'button'; back.className = 'dw-back'; back.id = 'dwBack';
  back.title = 'Вернуть диаграммы в главное окно (или просто закройте это окно)';
  back.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14l-6 6M4 14v6h6M14 4h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4"/></svg><span>Вернуть в главное окно</span>';
  d.body.appendChild(bar); d.body.appendChild(main);
  diagWin = w;
  diagHome = DIAG_MOVE_IDS.map(id => { const el = document.getElementById(id); return el ? { el, parent: el.parentNode, next: el.nextSibling } : null; }).filter(Boolean);
  diagHome.forEach(h => {
    if (h.el.id === 'chartTools') bar.appendChild(h.el);
    else if (h.el.id === 'chartCard') main.appendChild(h.el);
    else d.body.appendChild(h.el);
  });
  bar.appendChild(back);
  back.addEventListener('click', () => attachDiagrams());
  document.body.classList.add('diag-detached');
  syncDiagBodyClass();
  window.__s3dAttachShared(w);
  lastUiDoc = d;
  w.addEventListener('pagehide', () => { if (diagWin === w) attachDiagrams(true); });
  w.addEventListener('resize', saveDiagWinGeom);
  clearInterval(diagWatch);
  diagWatch = setInterval(() => {
    if (!diagWin) { clearInterval(diagWatch); return; }
    if (diagWin.closed) attachDiagrams(true); else saveDiagWinGeom();
  }, 700);
  document.getElementById('detachBtn').title = 'Вернуть диаграммы в главное окно';
  diagRelayout();
  try { w.focus(); } catch (e) {}
}
function attachDiagrams(closing){
  const w = diagWin;
  if (!w || !diagHome) { diagWin = null; return; }
  saveDiagWinGeom();
  hideCtxMenu();
  diagHome.forEach(h => {
    if (h.parent && h.parent.isConnected !== false) h.parent.insertBefore(h.el, h.next && h.next.parentNode === h.parent ? h.next : null);
    else document.body.appendChild(h.el);
  });
  ['noticeOverlay', 'busyOverlay'].forEach(id => { const el = document.getElementById(id); if (el && el.ownerDocument !== document) document.body.appendChild(el); });
  if (setsTipEl.ownerDocument !== document) document.body.appendChild(setsTipEl);
  diagHome = null;
  diagWin = null;
  lastUiDoc = document;
  clearInterval(diagWatch);
  document.body.classList.remove('diag-detached');
  document.getElementById('detachBtn').title = 'Вынести диаграммы в отдельное окно (например, на второй монитор)';
  if (!closing){ try { w.close(); } catch (e) {} }
  if (splitMode === 'v'){
    const grid = document.getElementById('mainGrid');
    if (splitPrevChartW == null) splitPrevChartW = grid.style.getPropertyValue('--chart-w');
    widenChartForTwin();
  }
  diagRelayout();
}
function diagRelayout(){
  requestAnimationFrame(() => {
    try { syncHeaderColumns(); } catch (e) {}
    window.dispatchEvent(new Event('resize'));
    if (diagWin) diagWin.dispatchEvent(new Event('resize'));
    try { visiblePanes().forEach(q => withPane(q, () => fitCanvasToContainer())); } catch (e) {}
    renderAllPanes();
    if (v3.ok) v3Render();
  });
}
window.addEventListener('pagehide', () => { if (diagWin && !diagWin.closed){ saveDiagWinGeom(); try { diagWin.close(); } catch (e) {} } });
new MutationObserver(syncDiagBodyClass).observe(document.body, { attributes: true, attributeFilter: ['class'] });
