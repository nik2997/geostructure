function groupMemberMask(g){
  if (!g.memMask || g.memStamp !== rowsVersion || g.memMask.length !== allData.length){
    const m = new Uint8Array(allData.length);
    let n = 0;
    for (let i = 0; i < allData.length; i++) if (g.members.has(allData[i].key)){ m[i] = 1; n++; }
    g.memMask = m; g.memCount = n; g.memStamp = rowsVersion;
  }
  return g.memMask;
}
function setGroupMembers(g, keys){
  g.members = new Set(keys);
  g.memMask = null;
  g.memVersion = nextVer();
}
function groupOfRow(r){
  for (let i = groups.length - 1; i >= 0; i--) if (groups[i].members.has(r.key)) return groups[i];
  return null;
}
function groupNameOfRow(r){
  const g = groupOfRow(r);
  return g ? g.name : 'Вне групп';
}
function groupsChanged(){
  groupsVersion++;
  invalidate('groups');
  if (legend.key === 'group') invalidate('colors');
  renderGroupsPanel();
  syncV3ToolbarForTab();
}
function nextGroupColor(){
  const used = new Set(groups.map(g => g.color));
  return GROUP_PALETTE.find(c => !used.has(c)) || GROUP_PALETTE[groups.length % GROUP_PALETTE.length];
}
function nextGroupName(){
  const used = new Set(groups.map(g => g.name));
  for (let i = 1; ; i++) if (!used.has('Группа ' + i)) return 'Группа ' + i;
}
function uniqueGroupName(name, except){
  const used = new Set(groups.filter(g => g !== except).map(g => g.name));
  if (!used.has(name)) return name;
  for (let i = 2; ; i++){ const v = name + ' (' + i + ')'; if (!used.has(v)) return v; }
}
function suggestGroupName(rows){
  if (!rows.length) return '';
  const byHole = new Map();
  for (const r of rows){
    if (r.src !== 'hole' || r.hole == null) return '';
    byHole.set(r.hole, (byHole.get(r.hole) || 0) + 1);
  }
  ensureVisibility();
  const names = [];
  for (const [id, n] of byHole){
    const h = holes.find(x => x.id === id);
    if (!h) return '';
    let total = 0;
    for (let i = 0; i < allData.length; i++) if (visMask[i] && allData[i].hole === id && allData[i].src === 'hole') total++;
    if (n !== total) return '';
    names.push(h.name);
  }
  return names.length > 3 ? names.slice(0, 3).join(', ') + ' и ещё ' + (names.length - 3) : names.join(', ');
}
function promptNewGroup(rows, opts){
  if (!rows || !rows.length){ showToast('Нет выделенных точек', 'warn'); return; }
  const parent = opts && opts.parent;
  const fallback = nextGroupName();
  const inp = document.createElement('input');
  inp.type = 'text'; inp.className = 'notice-input'; inp.maxLength = 40;
  inp.value = suggestGroupName(rows);
  inp.placeholder = fallback;
  const info = makeEl('p', 'notice-sub', measLabel(rows.length) + (parent ? ' из группы «' + parent.name + '»' : ''));
  const lab = makeEl('label', 'notice-label', 'Название');
  lab.appendChild(inp);
  const srcCtx = liveCtx;
  showAppNotice({
    title: parent ? 'Новая подгруппа' : 'Новая группа',
    lines: [], nodes: [info, lab], okLabel: 'Создать',
    onOk: () => { withCtx(srcCtx, () => createGroupFromRows(rows, { name: inp.value.trim() || fallback })); }
  });
  setTimeout(() => { inp.focus(); inp.select(); }, 30);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); document.getElementById('noticeOk').click(); } });
}
function groupFromSelection(){ promptNewGroup(selectedVisibleRows()); }
function createGroupFromRows(rows, opts){
  if (!rows.length) return null;
  const id = nextGroupId++;
  const g = { id, name: uniqueGroupName(String((opts && opts.name) || nextGroupName()).slice(0, 40)), color: (opts && opts.color) || nextGroupColor(),
    ctx: null, members: null, memMask: null, memCount: 0, memStamp: -1, memVersion: 0 };
  setGroupMembers(g, rows.map(r => r.key));
  g.ctx = makeTabCtx(id, liveCtx, []);
  groups.push(g);
  if (opts && opts.batch) return g;
  groupsChanged();
  renderAllPanes();
  if (!opts || !opts.quiet){
    showToast('Группа «' + g.name + '»: ' + measLabel(g.members.size), null, 2600);
    flashNavRow(g.id);
  }
  return g;
}
function addRowsToGroup(g, rows){
  const add = rows.filter(r => !g.members.has(r.key));
  if (!add.length){ showToast('Эти точки уже в группе «' + g.name + '»', null, 2200); return; }
  withCtx(g.ctx, () => pushSelHistory(true));
  setGroupMembers(g, [...g.members, ...add.map(r => r.key)]);
  groupsChanged();
  renderAllPanes();
  showToast('В группу «' + g.name + '» добавлено ' + measLabel(add.length), null, 2600);
}
function removeRowsFromGroup(g, rows){
  const ks = new Set(rows.filter(r => g.members.has(r.key)).map(r => r.key));
  if (!ks.size) return;
  withCtx(g.ctx, () => {
    pushSelHistory(true);
    setGroupMembers(g, [...g.members].filter(k => !ks.has(k)));
    if ([...ks].some(k => selectedKeySet.has(k))) setSelectionKeys([...selectedKeySet].filter(k => !ks.has(k)), false);
  });
  groupsChanged();
  renderAllPanes();
  showToast('Из группы «' + g.name + '» убрано ' + measLabel(ks.size), null, 2600);
}
function setGroupColor(g, color){
  if (g.color === color) return;
  g.color = color;
  groupsVersion++;
  invalidate('colors');
  syncNav();
  syncV3ToolbarForTab();
  renderGroupsPanel();
  renderLegendUI(true);
}
function deleteGroup(g){ deleteGroups([g]); }
function groupsToDelete(g){
  const multi = navMultiIds();
  const marked = groups.filter(x => multi.has(x.id));
  if (marked.length >= 2 && (!g || multi.has(g.id))) return marked;
  return g ? [g] : [];
}
function deleteGroups(list){
  if (!list.length) return;
  const ids = new Set(list.map(g => g.id));
  const unionSel = navMulti.ids.size > 0 && navMulti.selVer === mainSelVersion() && list.some(g => navMulti.ids.has(g.id));
  list.forEach(g => forgetItem(g.id));
  if (liveCtx && ids.has(liveCtx.id)) loadCtx(tabCtx(focusedPane().tabId));
  groups = groups.filter(x => !ids.has(x.id));
  navMulti.ids = new Set();
  if (unionSel) setMainSelection([]);
  if (v3Solo && v3Solo.kind === 'group' && v3Solo.ids.some(id => ids.has(id))){ soloOff(false, true); filterVersion++; invalidate('filter'); renderZChip(); }
  groupsChanged();
  renderAllPanes();
  if (list.length > 1) showToast('Удалено групп: ' + list.length, null, 2500);
}
function confirmDeleteGroups(list){
  if (!list.length) return;
  if (list.length === 1){ confirmDeleteGroup(list[0]); return; }
  const names = list.slice(0, 6).map(g => '«' + g.name + '»').join(', ') + (list.length > 6 ? ' и ещё ' + (list.length - 6) : '');
  showAppNotice({
    title: 'Удалить группы',
    lines: [list.length + ' ' + plural(list.length, 'группа', 'группы', 'групп') + ' (' + names + ') будут удалены вместе с их системами трещин и настройками кинематики. Сами замеры останутся.'],
    okLabel: 'Удалить ' + list.length,
    onOk: () => { deleteGroups(list); }
  });
}
function confirmDeleteGroup(g){
  showAppNotice({
    title: 'Удалить группу',
    lines: ['Группа «' + g.name + '» (' + measLabel(g.members.size) + ') будет удалена вместе с её системами трещин и настройками кинематики. Сами замеры останутся.'],
    okLabel: 'Удалить',
    onOk: () => { deleteGroup(g); }
  });
}
function renameGroup(g, name){
  name = String(name || '').trim().slice(0, 40);
  if (!name || name === g.name) return;
  name = uniqueGroupName(name, g);
  const old = g.name;
  g.name = name;
  forEachItemFilters(list => {
    list.forEach(f => {
      if (f.key !== 'group') return;
      [f.sel, f.known].forEach(st => { if (st && st.has(old)){ st.delete(old); st.add(name); } });
    });
  });
  groupsChanged();
  renderAllPanes();
}
function groupRows(g){
  const m = groupMemberMask(g);
  return allData.filter((r, i) => m[i]);
}
function duplicateGroup(g){
  const src = g.ctx === liveCtx ? filters : (g.ctx.filters || []);
  const copy = withCtx(g.ctx, () => createGroupFromRows(groupRows(g), { name: g.name + ' (копия)' }));
  if (copy) copy.ctx.filters = src.map(cloneFilter);
}
function showGroupMenu(e, g){
  const mainSel = selectedVisibleRows();
  const nAdd = mainSel.filter(r => !g.members.has(r.key)).length;
  const nDel = mainSel.filter(r => g.members.has(r.key)).length;
  const del = groupsToDelete(g);
  showCtxMenu(e.clientX, e.clientY, [
    { label: 'Открыть', hint: 'щелчок', action: () => openItem(g.id) },
    { label: splitMode === 'none' ? 'Открыть на второй диаграмме' : 'Открыть на другой диаграмме', action: () => openItemInOtherPane(g.id) },
    'sep',
    { label: 'Добавить выделенные', hint: nAdd ? '+' + nAdd : '', disabled: !nAdd, action: () => addRowsToGroup(g, mainSel) },
    { label: 'Убрать выделенные', hint: nDel ? '−' + nDel : '', disabled: !nDel, danger: true, action: () => removeRowsFromGroup(g, mainSel) },
    { label: 'Выделить точки группы', hint: 'с фильтрами', action: () => setMainSelection(itemShownRows(g.id).map(r => r.key)) },
    ...soloMenuItems(g.id),
    'sep',
    { label: 'Переименовать…', hint: 'F2', action: () => startItemRename(g.id) },
    { label: 'Копия группы', action: () => duplicateGroup(g) },
    ...exportMenuItems(g.id),
    'sep',
    del.length > 1
      ? { label: 'Удалить отмеченные группы…', hint: String(del.length), danger: true, action: () => confirmDeleteGroups(del) }
      : { label: 'Удалить группу…', hint: 'Delete', danger: true, action: () => confirmDeleteGroup(g) }
  ], 'Группа «' + g.name + '»');
}
function panelBusy(host){
  const a = document.activeElement;
  return !!(a && host && host.contains(a) && a.tagName === 'INPUT' && (a.type === 'text' || a.type === 'color' || a.type === 'number'));
}
function keepNavFocus(host, fn){
  const a = document.activeElement;
  const id = a && host.contains(a) && a.dataset ? a.dataset.item : null;
  fn();
  alignNavCounts(host);
  if (id != null){ const r = host.querySelector('[data-item="' + id + '"]'); if (r) r.focus({ preventScroll: true }); }
}
function alignNavCounts(host){
  let n = 0;
  host.querySelectorAll('.dl-item.sub .dl-count, .grp-row .cnt').forEach(el => { const t = el.textContent; if (/^[\d\s]+$/.test(t)) n = Math.max(n, t.length); });
  host.style.setProperty('--cnt-w', (n ? n + 0.6 : 3) + 'ch');
}

function renderGroupsPanel(force){
  const host = document.getElementById('groupsBody');
  if (!host || isPassive() || panelBusy(host)) return;
  const nMain = mainSelCount();
  const nSel = allData.length && nMain ? selectedVisibleRows().length : 0;
  const sig = [groupsVersion, rowsVersion, nMain, nSel, groups.map(g => { groupMemberMask(g); return g.id + ':' + g.name + ':' + g.color + ':' + g.memCount; }).join(',')].join('|');
  if (!force && host._sig === sig){ syncNav(); return; }
  host._sig = sig;
  const badge = document.getElementById('groupsBadge');
  if (badge) badge.textContent = groups.length ? String(groups.length) : '';
  keepNavFocus(host, () => {
    host.innerHTML = '';
    const mrow = makeEl('div', 'grp-row main-row');
    mrow.appendChild(itemIcon(MAIN_TAB));
    const mn = makeEl('span', 'grp-name nav-name', 'Выборка');
    mrow.title = 'Выделенные точки — в 3D (лассо, рамка, щелчки) и на диаграммах. Щелчок — открыть на диаграмме';
    mrow.appendChild(mn);
    mrow.appendChild(makeEl('span', 'nav-flt'));
    const mc = makeEl('span', 'cnt', nMain ? String(nMain) : 'пусто');
    mc.title = nMain ? measLabel(nMain) : 'Ничего не выделено';
    mrow.appendChild(mc);
    {
      mrow.appendChild(makeEl('span', 'grp-icon ph'));
      const x = makeEl('button', 'grp-icon', '×');
      x.type = 'button'; x.title = 'Снять выделение';
      if (!nMain){ x.style.visibility = 'hidden'; x.tabIndex = -1; }
      x.addEventListener('click', e => { e.stopPropagation(); clearSelection(); });
      mrow.appendChild(x);
    }
    bindItemRow(mrow, MAIN_TAB);
    host.appendChild(mrow);
    const add = makeEl('button', 'grp-add', '+ Группа из выборки');
    add.type = 'button';
    add.disabled = !nSel;
    add.title = nSel ? 'Новая группа из выделенных точек: ' + measLabel(nSel) : 'Сначала выделите точки в 3D (Лассо, Рамка) или отметьте элементы Ctrl+щелчком';
    add.addEventListener('click', groupFromSelection);
    host.appendChild(add);
    if (!groups.length) return;
    const list = makeEl('div', 'grp-list');
    list.title = 'Ctrl+щелчок (Shift+щелчок — подряд) — несколько групп и скважин вместе в «Выборке»';
    groups.forEach(g => {
      const it = makeEl('div', 'grp-row');
      const sw = document.createElement('input');
      sw.type = 'color'; sw.className = 'grp-swatch'; sw.value = g.color; sw.title = 'Цвет группы';
      sw.addEventListener('click', e => e.stopPropagation());
      sw.addEventListener('input', () => setGroupColor(g, sw.value));
      sw.addEventListener('change', () => { setGroupColor(g, sw.value); sw.blur(); renderGroupsPanel(true); renderLegendUI(); });
      it.appendChild(sw);
      const nm = makeEl('span', 'grp-name nav-name', g.name);
      nm.title = g.name + ' — открыть на диаграмме. Двойной щелчок или F2 — переименовать';
      nm.addEventListener('dblclick', e => { e.stopPropagation(); startItemRename(g.id); });
      it.appendChild(nm);
      it.appendChild(makeEl('span', 'nav-flt'));
      const cnt = makeEl('span', 'cnt', String(g.memCount));
      cnt.title = measLabel(g.memCount);
      it.appendChild(cnt);
      const more = makeEl('button', 'grp-icon', '⋯');
      more.type = 'button'; more.title = 'Действия с группой';
      more.addEventListener('click', e => { e.stopPropagation(); const r = more.getBoundingClientRect(); showGroupMenu({ clientX: r.left, clientY: r.bottom + 2 }, g); });
      it.appendChild(more);
      const del = makeEl('button', 'grp-icon danger', '×');
      del.type = 'button';
      del.title = 'Удалить группу (Delete)';
      del.addEventListener('click', e => { e.stopPropagation(); confirmDeleteGroups(groupsToDelete(g)); });
      it.appendChild(del);
      bindItemRow(it, g.id);
      list.appendChild(it);
    });
    host.appendChild(list);
  });
  syncNav();
}

let cmpCommonScale = true;
let cmpRadius = 15;
let cmpPick = null;
const CMP_MATCH_DEG = 20;
function cmpContourValue(){ return autoContourActive() ? sliderForRatio(1) : Number(contourStrengthEl.value); }
function withCmpContour(fn){
  const el = contourStrengthEl, prev = el.value, v = String(cmpContourValue());
  const prevU = contourUnitsOverride;
  contourUnitsOverride = cmpCommonScale ? null : 'rel';
  el.value = v;
  try { return fn(); } finally { el.value = prev; contourUnitsOverride = prevU; }
}
function withoutWindow(fn){
  if (!windowState.on) return fn();
  windowState.on = false;
  try { return fn(); } finally { windowState.on = true; }
}
const CMP_PALETTE = ['#1f6feb', '#e07a00', '#6a994e', '#c2185b', '#7b2cbf', '#2a9d8f', '#bc6c25', '#d62828', '#3a86ff', '#8d5a2b'];
function cmpCandidates(){
  const ids = groups.map(g => g.id).concat(datasets.filter(d => d.kind !== 'hole').map(dsItemId), datasets.filter(d => d.kind === 'hole').map(dsItemId));
  let k = 0;
  return ids.map(id => {
    const g = groupById(id);
    return { id, name: tabName(id), kind: itemKind(id), color: g ? g.color : CMP_PALETTE[k++ % CMP_PALETTE.length], get ctx(){ return tabCtx(id); } };
  });
}
const lowerVec = v => v.d < 0 ? { n: -v.n, e: -v.e, d: -v.d } : v;
const fmtPlane = pl => fmtAngle(pl.dip) + '/' + String(Math.round(pl.dipDir) % 360).padStart(3, '0');
const fmtPct = x => fmtNum(x * 100, x * 100 < 10 ? 1 : 0) + '%';
function detectPolePeaks(rows, radius, limit){
  if (rows.length < 5) return [];
  const poles = rows.map(r => r.pole);
  const step = Math.max(1, Math.ceil(poles.length / 6000));
  const sample = step > 1 ? poles.filter((_, i) => i % step === 0) : poles;
  const grid = fibonacciLowerHemisphere(2500);
  const sig = deg2rad(Math.max(4, radius * 0.6));
  const kappa = 1 / (sig * sig);
  const cutoff = Math.cos(Math.min(Math.PI / 2, sig * 3.5));
  const dens = grid.map(g => {
    let s = 0;
    for (const p of sample){
      const c = Math.abs(dot3(g, p));
      if (c >= cutoff) s += Math.exp(kappa * (c - 1));
    }
    return s;
  });
  const maxD = Math.max(...dens);
  if (!(maxD > 0)) return [];
  const cosNb = Math.cos(deg2rad(Math.max(6, radius)));
  const peaks = [];
  grid.forEach((g, i) => {
    if (dens[i] < 0.2 * maxD) return;
    for (let j = 0; j < grid.length; j++){
      if (j !== i && dens[j] > dens[i] && Math.abs(dot3(g, grid[j])) >= cosNb) return;
    }
    peaks.push({ v: g, dens: dens[i] });
  });
  peaks.sort((a, b) => b.dens - a.dens);
  const kept = [];
  const cosSep = Math.cos(deg2rad(Math.max(10, radius * 1.6)));
  for (const p of peaks){
    if (kept.some(k => Math.abs(dot3(k.v, p.v)) >= cosSep)) continue;
    kept.push(p);
    if (kept.length >= (limit || 6)) break;
  }
  return kept.map(p => {
    const near = poles.filter(q => axialAngleDeg(q, p.v) <= radius);
    const m = fisherMean(near.length ? near : [p.v]);
    return { vec: lowerVec(m.vec), plane: m.plane, n: near.length, share: near.length / rows.length };
  });
}
function cmpFamilies(info){
  const all = [];
  info.forEach((it, gi) => it.peaks.forEach(pk => all.push({ gi, pk })));
  all.sort((a, b) => b.pk.share - a.pk.share);
  const fams = [];
  all.forEach(({ gi, pk }) => {
    let best = null, bestAng = Infinity;
    fams.forEach(f => {
      if (f.members.has(gi)) return;
      let worst = 0;
      f.members.forEach(m => { worst = Math.max(worst, axialAngleDeg(m.vec, pk.vec)); });
      if (worst <= CMP_MATCH_DEG && worst < bestAng){ bestAng = worst; best = f; }
    });
    if (best){
      best.members.set(gi, pk);
      best.vec = lowerVec(fisherMean(Array.from(best.members.values()).map(m => m.vec)).vec);
    } else fams.push({ vec: pk.vec, members: new Map([[gi, pk]]) });
  });
  fams.forEach(f => {
    const ms = Array.from(f.members.values());
    f.score = ms.reduce((s, m) => s + m.share, 0);
    f.plane = vecToPlane(f.vec);
    let sp = 0;
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) sp = Math.max(sp, axialAngleDeg(ms[i].vec, ms[j].vec));
    f.spread = ms.length > 1 ? sp : null;
  });
  fams.sort((a, b) => b.score - a.score);
  fams.forEach((f, i) => { f.num = i + 1; f.label = 'К' + (i + 1); });
  return fams;
}
function renderStereoMini(rows, size, normMax, dens, marks){
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const savedCtx = ctx;
  ctx = cv.getContext('2d');
  plotExportRender = true;
  try {
    const pk = size / PLOT_LOGICAL;
    ctx.setTransform(pk, 0, 0, pk, 0, 0);
    const { cx, cy, R } = getPlotGeometry(PLOT_LOGICAL);
    drawBase(cx, cy, R);
    if (dens && dens.maxVal > 0) drawDensityResult(dens, cx, cy, R, normMax);
    drawGridOverlay(cx, cy, R);
    const poles = rows.map(d => { const p = projectDownDir(d.pole.n, d.pole.e, d.pole.d); p.color = resolvePointColor(d); p.row = d; return p; });
    drawPoints(poles, cx, cy, R);
    if (setsModeOn) drawSetsMeansFor(rows, cx, cy, R);
    const font = '800 46px ' + canvasFontFamily();
    (marks || []).forEach(m => {
      const p = projectDownDir(m.vec.n, m.vec.e, m.vec.d);
      const x = cx + p.x * R, y = cy + p.y * R;
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.lineWidth = 9; ctx.strokeStyle = tcol('rgba(255,255,255,0.9)', 'rgba(24,26,30,0.9)'); ctx.stroke();
      ctx.lineWidth = 4; ctx.strokeStyle = tcol('#1d1d1b', '#e3e5e0'); ctx.stroke();
      ctx.restore();
      const right = x < cx + R * 0.55;
      ctx.save();
      ctx.textAlign = right ? 'left' : 'right';
      drawTextHalo(m.label, right ? x + 21 : x - 21, y - 25, tcol('#1d1d1b', '#e3e5e0'), font);
      ctx.restore();
    });
  } finally {
    plotExportRender = false;
    ctx = savedCtx;
  }
  return cv;
}
function drawSetsMeansFor(rows, cx, cy, R){
  const stats = computeSetStats(rows);
  fractureSets.forEach((set, i) => {
    const m = stats.sets[i].mean;
    if (!m) return;
    const lines = greatCirclePolylines(m.vec, 180);
    ctx.strokeStyle = set.color; ctx.lineWidth = 2.4; ctx.setLineDash([9, 5]);
    strokeUnitLines(lines, cx, cy, R, false);
    ctx.setLineDash([]);
    const v = lowerVec(m.vec);
    const p = projectDownDir(v.n, v.e, v.d);
    const x = cx + p.x * R, y = cy + p.y * R;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = set.color; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = tcol('#fff', '#16181b'); ctx.stroke();
    drawTextHalo(set.name, x, y - 24, set.color, '700 24px ' + canvasFontFamily());
  });
}
function cmpScaleModel(normMax){
  return withCmpContour(() => {
    const T = cmpCommonScale && normMax > 0 ? normMax : 1;
    return densityScaleModel(T, T, densitySpec(), null, cmpCommonScale ? null : 'rel');
  });
}
let cmpLast = null;
function cmpCompute(sel){
  const spec = densitySpec();
  const contourOn = !isContourOff();
  const info = sel.map(c => withCtx(c.ctx, () => withoutWindow(() => {
    const rows = contentRows();
    const tz = terzaghiActive();
    if (tz && rows.length) ensureWeights();
    const dens = contourOn && rows.length ? computeDensityGrid(rows, spec, tz) : null;
    const stats = computeSetStats(rows);
    const kres = kin.show ? kinCompute() : null;
    const nHole = rows.filter(r => r.src === 'hole').length;
    const peaks = detectPolePeaks(rows, cmpRadius, 6);
    let inPeaks = null;
    if (rows.length >= 5){
      let k = 0;
      rows.forEach(r => { if (peaks.some(pk => axialAngleDeg(r.pole, pk.vec) <= cmpRadius)) k++; });
      inPeaks = k / rows.length;
    }
    return { c, rows, dens, nMap: rows.length - nHole, nHole, stats, peaks, inPeaks,
      sets: fractureSets.map(s => ({ name: s.name, color: s.color })),
      kinText: kres ? kinResultText(kres) : null, kinCrit: kres ? kres.crit > 0 : false, kinMode: kin.mode, kinShow: kin.show };
  })));
  let normMax = null;
  info.forEach(it => { if (it.dens && it.dens.maxDensity > (normMax || 0)) normMax = it.dens.maxDensity; });
  return { info, fams: cmpFamilies(info), normMax };
}
function openCompare(){
  const multi = Array.from(navMultiIds()).filter(id => id !== MAIN_TAB && itemExists(id));
  if (multi.length < 2){ showToast('Отметьте 2 и более скважин, наборов или групп: Ctrl+щелчок по строкам списка', 'warn', 3500); return; }
  cmpPick = new Set(multi);
  document.getElementById('cmpOverlay').classList.add('visible');
  renderCompare();
}
function cmpNText(it){
  return 'n = ' + it.rows.length + (it.nMap && it.nHole ? ' (картирование ' + it.nMap + ', скважины ' + it.nHole + ')' : '');
}
function cmpScaleCaption(model){
  if (!cmpCommonScale) return 'Плотность, % от максимума своей диаграммы';
  if ((contourOpt.units === 'abs' || contourOpt.units === 'count') && model) return 'Плотность, ' + model.units.filter(u => !/^макс/.test(u)).join(' ') + ' — общая шкала';
  return 'Плотность, % от самого плотного места всех диаграмм';
}
function renderCompare(){
  const body = document.getElementById('cmpBody');
  const scrollTop = body.scrollTop;
  const cands = cmpCandidates();
  const sel = cands.filter(c => cmpPick.has(c.id));
  body.innerHTML = '';
  const bar = makeEl('div', 'cmp-bar');
  const pick = makeEl('div', 'cmp-pick');
  sel.forEach(c => {
    const chip = makeEl('span', 'cmp-chip on');
    const dot = makeEl('span', 'cmp-dot'); dot.style.background = c.color;
    chip.appendChild(dot);
    chip.appendChild(itemIcon(c.id));
    chip.appendChild(makeEl('span', '', c.name));
    const x = makeEl('button', 'cmp-chip-x', '×');
    x.type = 'button'; x.title = 'Убрать из сравнения';
    x.addEventListener('click', () => { cmpPick.delete(c.id); renderCompare(); });
    chip.appendChild(x);
    pick.appendChild(chip);
  });
  const rest = cands.filter(c => !cmpPick.has(c.id));
  if (rest.length){
    const addB = makeEl('button', 'cmp-add', '+ Добавить');
    addB.type = 'button';
    addB.addEventListener('click', () => {
      const r = addB.getBoundingClientRect();
      showCtxMenu(r.left, r.bottom + 4, rest.map(c => ({ label: c.name, hint: ITEM_KIND_WORD[c.kind], action: () => { cmpPick.add(c.id); renderCompare(); } })), 'Добавить к сравнению');
    });
    pick.appendChild(addB);
  }
  bar.appendChild(pick);
  const opts = makeEl('div', 'cmp-opts');
  const sl = makeEl('label', 'cmp-opt');
  const scb = document.createElement('input'); scb.type = 'checkbox'; scb.checked = cmpCommonScale;
  scb.addEventListener('change', () => { cmpCommonScale = scb.checked; renderCompare(); });
  sl.appendChild(scb); sl.appendChild(makeEl('span', '', 'Общая шкала плотности'));
  sl.title = 'Общая шкала: при режиме «Число» — абсолютная сумма локальных вкладов замеров; при «% замеров» — нормированная плотность. Без галочки каждая диаграмма — от своего максимума';
  opts.appendChild(sl);
  const rl = makeEl('label', 'cmp-opt');
  rl.title = 'Конус вокруг пика: по нему считаются средняя ориентация концентрации и доля замеров';
  rl.appendChild(makeEl('span', '', 'Конус'));
  const ri = document.createElement('input'); ri.type = 'number'; ri.min = '5'; ri.max = '30'; ri.step = '1'; ri.value = String(cmpRadius); ri.className = 'cmp-num'; ri.id = 'cmpRadius';
  ri.addEventListener('change', () => { const v = Number(ri.value); if (Number.isFinite(v)){ cmpRadius = clamp(Math.round(v), 5, 30); renderCompare(); } else ri.value = String(cmpRadius); });
  rl.appendChild(ri); rl.appendChild(makeEl('span', '', '°'));
  opts.appendChild(rl);
  bar.appendChild(opts);
  body.appendChild(bar);
  const copyBtn = document.getElementById('cmpCopy'), pngBtn = document.getElementById('cmpPng');
  if (!sel.length){
    body.appendChild(makeEl('div', 'cmp-empty-note', 'Добавьте скважины, наборы или группы, которые нужно сравнить.'));
    cmpLast = null;
    copyBtn.disabled = pngBtn.disabled = true;
    return;
  }
  copyBtn.disabled = pngBtn.disabled = false;
  const res = withCmpContour(() => cmpCompute(sel));
  const { info, fams } = res;
  const normMax = cmpCommonScale ? res.normMax : null;
  const grid = makeEl('div', 'cmp-grid');
  const n = info.length;
  grid.style.setProperty('--cmp-cols', String(n <= 4 ? n : (n <= 6 ? 3 : 4)));
  info.forEach((it, gi) => {
    const cell = makeEl('div', 'cmp-cell');
    const head = makeEl('div', 'cmp-head');
    const dot = makeEl('span', 'cmp-dot'); dot.style.background = it.c.color;
    head.appendChild(dot);
    head.appendChild(makeEl('span', 'cmp-name', it.c.name));
    cell.appendChild(head);
    cell.appendChild(makeEl('div', 'cmp-n', cmpNText(it)));
    const marks = fams.filter(f => f.members.has(gi)).map(f => ({ vec: f.members.get(gi).vec, label: f.label }));
    const cv = withCmpContour(() => withCtx(it.c.ctx, () => renderStereoMini(it.rows, 760, normMax, it.dens, marks)));
    it.canvas = cv;
    cell.appendChild(cv);
    let peakTxt = '';
    if (!it.rows.length) peakTxt = 'нет замеров';
    else if (it.dens && cmpCommonScale && res.normMax) peakTxt = 'самое плотное место — ' + fmtNum(it.dens.maxDensity / res.normMax * 100, 0) + '%';
    it.peakTxt = peakTxt;
    if (peakTxt) cell.appendChild(makeEl('div', 'cmp-n', peakTxt));
    grid.appendChild(cell);
  });
  body.appendChild(grid);
  if (withCmpContour(() => !isContourOff())){
    const model = cmpScaleModel(res.normMax);
    const sc = makeEl('div', 'cmp-scale');
    sc.appendChild(makeEl('div', 'cmp-scale-cap', cmpScaleCaption(model)));
    const barEl = makeEl('div', 'cmp-scale-bar');
    barEl.style.backgroundImage = scaleBarCss(model, 'to right');
    sc.appendChild(barEl);
    const ticks = makeEl('div', 'cmp-scale-ticks');
    const tk = model.ticks.length > 6 ? model.ticks.filter((t, i, arr) => i % 2 === 0 || i === arr.length - 1).filter((t, i, arr) => i === arr.length - 1 || arr[arr.length - 1].frac - t.frac > 0.09) : model.ticks;
    tk.forEach(t => { const sp = makeEl('span', '', t.text); sp.style.left = (t.frac * 100).toFixed(2) + '%'; ticks.appendChild(sp); });
    sc.appendChild(ticks);
    body.appendChild(sc);
  }
  const tables = [];
  if (fams.length){
    const cols = ['Концентрация'].concat(info.map(it => it.c.name), ['Разброс']);
    const rows = fams.map(f => [f.label + ' · ' + fmtPlane(f.plane)].concat(info.map((it, gi) => {
      const pk = f.members.get(gi);
      return pk ? fmtPlane(pk.plane) + ' · ' + fmtPct(pk.share) : '—';
    }), [f.spread == null ? '—' : fmtAngle(f.spread) + '°']));
    rows.push(['В концентрациях'].concat(info.map(it => it.inPeaks == null ? '—' : fmtPct(it.inPeaks)), ['']));
    tables.push({ title: 'Основные концентрации полюсов: Dip/DipDir · доля замеров в конусе ' + cmpRadius + '°', cols, rows,
      note: 'Номера на диаграммах — строки таблицы. Концентрации разных диаграмм ближе ' + CMP_MATCH_DEG + '° считаются одной; «Разброс» — наибольший угол между ними, «—» в ячейке — такой концентрации там нет.' });
  }
  const setNames = [];
  info.forEach(it => it.sets.forEach(s => { if (!setNames.includes(s.name)) setNames.push(s.name); }));
  if (setNames.length){
    const rows = setNames.map(nmS => [nmS].concat(info.map(it => {
      const i = it.sets.findIndex(s => s.name === nmS);
      if (i < 0) return 'нет системы';
      const ss = it.stats.sets[i];
      if (!ss || !ss.n) return '—';
      return fmtPlane(ss.mean.plane) + ' · ' + ss.n + ' (' + fmtPct(ss.n / (it.stats.total || 1)) + ')';
    })));
    rows.push(['Вне систем'].concat(info.map(it => it.stats.outside + (it.stats.total ? ' (' + fmtPct(it.stats.outside / it.stats.total) + ')' : ''))));
    tables.push({ title: 'Системы трещин: средняя Dip/DipDir · замеров (доля)', cols: ['Система'].concat(info.map(it => it.c.name)), rows });
  }
  if (info.some(it => it.kinShow)){
    tables.push({ title: 'Кинематика', cols: [''].concat(info.map(it => it.c.name)),
      rows: [['Критично'].concat(info.map(it => it.kinShow ? KIN_MODES[it.kinMode].toLowerCase() + ': ' + it.kinText : 'выключена'))],
      crit: info.map(it => it.kinShow && it.kinCrit) });
  }
  tables.forEach(tb => {
    const wrap = makeEl('div', 'cmp-section');
    wrap.appendChild(makeEl('div', 'cmp-title', tb.title));
    const tw = makeEl('div', 'cmp-table-wrap');
    const t = makeEl('table', 'cmp-table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    tb.cols.forEach((c, i) => {
      const th = makeEl('th', '', '');
      const g = i > 0 ? info[i - 1] : null;
      if (g && i <= info.length){ const d = makeEl('span', 'cmp-dot'); d.style.background = g.c.color; th.appendChild(d); }
      th.appendChild(document.createTextNode(c));
      hr.appendChild(th);
    });
    thead.appendChild(hr); t.appendChild(thead);
    const tbody = document.createElement('tbody');
    tb.rows.forEach((r, ri) => {
      const tr = document.createElement('tr');
      if (ri === tb.rows.length - 1 && (r[0] === 'В концентрациях' || r[0] === 'Вне систем')) tr.className = 'cmp-total';
      r.forEach((v, i) => {
        const td = makeEl('td', i === 0 ? 'cmp-first' : '', v);
        if (v === '—' || v === 'нет системы') td.classList.add('cmp-miss');
        if (tb.crit && i > 0 && tb.crit[i - 1]) td.classList.add('crit');
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    t.appendChild(tbody);
    tw.appendChild(t);
    wrap.appendChild(tw);
    if (tb.note) wrap.appendChild(makeEl('div', 'an-note', tb.note));
    body.appendChild(wrap);
  });
  if (!fams.length) body.appendChild(makeEl('div', 'an-note', 'Концентраций не найдено: везде меньше 5 замеров.'));
  body.appendChild(makeEl('div', 'an-note', 'Берутся все точки каждого элемента с его фильтрами, без окна по Z.'));
  cmpLast = { info, fams, tables, normMax: res.normMax };
  body.scrollTop = scrollTop;
}
function copyTextToClipboard(text){
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    uiDoc().body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = uiDoc().execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  };
  const W = uiWin();
  if (W.navigator.clipboard && W.isSecureContext) return W.navigator.clipboard.writeText(text).then(() => true, () => fallback());
  return Promise.resolve(fallback());
}
async function copyCompareTables(){
  if (!cmpLast) return;
  const tsv = cmpLast.tables.map(tb => [tb.title, tb.cols.join('\t')].concat(tb.rows.map(r => r.join('\t'))).join('\n')).join('\n\n');
  const ok = await copyTextToClipboard(tsv);
  if (ok) showToast('Таблицы скопированы — вставьте в Excel', null, 3000);
  else showToast('Не удалось скопировать в буфер обмена', 'warn', 3500);
}
async function saveComparePng(){
  if (!cmpLast) return;
  const { info, tables } = cmpLast;
  const n = info.length;
  const cols = n <= 4 ? n : (n <= 6 ? 3 : 4), rowsN = Math.ceil(n / cols);
  const cell = 760, head = 84, pad = 28, font = canvasFontFamily();
  const meas = document.createElement('canvas').getContext('2d');
  const tFont = 22, tLine = 36;
  const blocks = tables.map(tb => {
    const widths = tb.cols.map((c, i) => {
      meas.font = '600 ' + tFont + 'px ' + font;
      let w = meas.measureText(c).width + (i > 0 && i <= n ? 22 : 0);
      tb.rows.forEach(r => { meas.font = (i === 0 ? '700 ' : '') + tFont + 'px ' + font; w = Math.max(w, meas.measureText(r[i] || '').width); });
      return w + 34;
    });
    return { tb, widths, h: tLine * (tb.rows.length + 2) + 12 };
  });
  const W = Math.max(cols * (cell + pad) + pad, ...blocks.map(b => b.widths.reduce((a, x) => a + x, 0) + 2 * pad));
  const scaleH = withCmpContour(() => isContourOff()) ? 0 : 100;
  const H = 84 + rowsN * (cell + head + 40 + pad) + scaleH + blocks.reduce((a, b) => a + b.h + 24, 0) + pad;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const c = out.getContext('2d');
  c.fillStyle = tcol('#ffffff', '#1b1e22'); c.fillRect(0, 0, W, H);
  c.textBaseline = 'top';
  c.fillStyle = tcol('#1d1d1b', '#e3e5e0'); c.font = '700 34px ' + font;
  c.fillText('Сравнение', pad, 26);
  const y0 = 84;
  info.forEach((it, k) => {
    const x = pad + (k % cols) * (cell + pad), y = y0 + Math.floor(k / cols) * (cell + head + 40 + pad);
    c.fillStyle = it.c.color; c.beginPath(); c.arc(x + 12, y + 19, 10, 0, Math.PI * 2); c.fill();
    c.fillStyle = tcol('#1d1d1b', '#e3e5e0'); c.font = '700 30px ' + font; c.fillText(it.c.name, x + 32, y + 2);
    c.fillStyle = tcol('#4a4c48', '#b4b8b2'); c.font = '22px ' + font; c.fillText(cmpNText(it), x + 32, y + 42);
    if (it.canvas) c.drawImage(it.canvas, x, y + head, cell, cell);
    if (it.peakTxt){ c.fillStyle = tcol('#6f726d', '#9a9e98'); c.font = '21px ' + font; c.textAlign = 'center'; c.fillText(it.peakTxt, x + cell / 2, y + head + cell + 6); c.textAlign = 'left'; }
  });
  let y = y0 + rowsN * (cell + head + 40 + pad);
  if (scaleH){
    const bw = Math.min(760, W - 2 * pad), bx = pad;
    c.fillStyle = tcol('#4a4c48', '#b4b8b2'); c.font = '22px ' + font;
    const model = cmpScaleModel(cmpLast && cmpLast.normMax);
    c.fillText(cmpScaleCaption(model), bx, y);
    paintScaleBar(c, bx, y + 32, bw, 24, model, false);
    c.strokeStyle = tcol('rgba(0,0,0,0.25)', 'rgba(255,255,255,0.25)'); c.lineWidth = 1; c.strokeRect(bx + 0.5, y + 32.5, bw, 24);
    c.fillStyle = tcol('#6f726d', '#9a9e98'); c.font = '19px ' + font;
    model.ticks.forEach(t => { c.textAlign = t.frac <= 0.001 ? 'left' : (t.frac >= 0.999 ? 'right' : 'center'); c.fillText(t.text, bx + bw * t.frac, y + 62); });
    c.textAlign = 'left';
    y += scaleH;
  }
  blocks.forEach(({ tb, widths, h }) => {
    const tw = widths.reduce((a, b) => a + b, 0);
    c.fillStyle = tcol('#1d1d1b', '#e3e5e0'); c.font = '700 ' + tFont + 'px ' + font;
    c.fillText(tb.title, pad, y);
    let ty = y + tLine, x = pad;
    c.fillStyle = tcol('#f3f4f1', '#24272c'); c.fillRect(pad, ty - 6, tw, tLine);
    tb.cols.forEach((col, i) => {
      let tx = x + 10;
      if (i > 0 && i <= n){ c.fillStyle = info[i - 1].c.color; c.beginPath(); c.arc(tx + 7, ty + 12, 7, 0, Math.PI * 2); c.fill(); tx += 22; }
      c.font = '600 ' + tFont + 'px ' + font; c.fillStyle = tcol('#4a4c48', '#b4b8b2'); c.fillText(col, tx, ty);
      x += widths[i];
    });
    tb.rows.forEach((r, ri) => {
      ty += tLine; x = pad;
      c.strokeStyle = tcol('#e3e5e0', '#33373d'); c.beginPath(); c.moveTo(pad, ty - 6.5); c.lineTo(pad + tw, ty - 6.5); c.stroke();
      r.forEach((v, i) => {
        c.font = (i === 0 ? '700 ' : '') + tFont + 'px ' + font;
        c.fillStyle = (v === '—' || v === 'нет системы') ? tcol('#a0a39c', '#7d817b') : (tb.crit && i > 0 && tb.crit[i - 1] ? '#b3261e' : tcol('#1d1d1b', '#e3e5e0'));
        c.fillText(v, x + 10, ty);
        x += widths[i];
      });
    });
    y += h + 24;
  });
  const blob = await new Promise(r => out.toBlob(r, 'image/png'));
  if (blob) await saveBlobAs(blob, 'Сравнение.png', 'PNG', 'image/png', '.png');
}
