let dsBatch = [];

function dsProjectOrientation(p){
  const well = p.well || {};
  const okVec = v => v && ['n', 'e', 'd'].every(k => Number.isFinite(Number(v[k]))) && Math.hypot(v.n, v.e, v.d) > 1e-9;
  if (Array.isArray(well.surveyPath) && well.surveyPath.length && well.surveyPath.every(st => st && Number.isFinite(Number(st.depth)) && okVec(st.axis))){
    const path = well.surveyPath.map(st => ({ depth: Number(st.depth), axis: normalizeVec(st.axis) })).sort((a, b) => a.depth - b.depth);
    return path.length > 1 ? { path, axis: null, kind: 'survey' } : { path: null, axis: path[0].axis, kind: 'axis' };
  }
  if (okVec(well.axis)) return { path: null, axis: normalizeVec(well.axis), kind: 'axis' };
  const inp = p.input || {};
  if (Array.isArray(inp.survey) && inp.survey.length){
    const path = buildSurveyPath(inp.survey.map(st => ({ depth: Number(st.depth), dip: Number(st.dip), dipDir: Number(st.dipDir) })));
    if (path.length > 1) return { path, axis: null, kind: 'survey' };
    if (path.length === 1) return { path: null, axis: path[0].axis, kind: 'axis' };
  }
  if (inp.orientMode === 'manual' && inp.orientManual && String(inp.orientManual.dip).trim() !== ''){
    const raw = Number(String(inp.orientManual.dip).replace(',', '.'));
    let dipDir = Number(String(inp.orientManual.dipDir || 0).replace(',', '.')) || 0;
    if (Number.isFinite(raw)){
      let dip;
      if (inp.surveyAngleFormat === 'zenith'){ let z = raw; if (z < 0){ z = -z; dipDir += 180; } dip = 90 - z; }
      else dip = inp.surveyDipSign === 'minusDown' ? -raw : raw;
      return { path: null, axis: wellAxisVector(clamp(dip, -90, 90), wrap360(dipDir)), kind: 'axis' };
    }
  }
  return { path: null, axis: null, kind: 'none' };
}
function dsProjectRows(p){
  return p.data.rows.filter(r => Number.isFinite(r.depth) && Number.isFinite(r.dip) && Number.isFinite(r.dipDir))
    .map(r => ({ depth: r.depth, dip: r.dip, dipDir: r.dipDir, rock: r.rock || '', attrs: r.attrs || {} }));
}
function dsBatchEntry(file, p){
  const well = p.well || {};
  const c = validCollar(well.collar);
  return {
    file, p,
    name: String(well.name || file.name.replace(/\.[^.]+$/, '')).trim() || file.name,
    collar: c ? { x: String(c.x), y: String(c.y), z: String(c.z) } : { x: '', y: '', z: '' },
    use: true,
    rows: dsProjectRows(p),
    orient: dsProjectOrientation(p)
  };
}
async function readDsBatchFiles(files){
  const out = [];
  for (const f of files){
    let p = null;
    try { p = JSON.parse(extractProjectJson(await f.text())); } catch (e) { p = null; }
    if (!p || p.format !== 'dynamic-stereonet-project' || !p.data || !Array.isArray(p.data.rows)){
      showToast('«' + f.name + '» — не проект Dynamic Stereonet, пропущен', 'warn', 5000);
      continue;
    }
    out.push(dsBatchEntry(f, p));
  }
  return out;
}
async function openDsBatch(files){
  const dips = files.filter(f => /\.dips\d*$/i.test(f.name));
  const ds = files.filter(f => !dips.includes(f));
  const entries = ds.length ? await withBusy('Чтение проектов Dynamic Stereonet…', () => readDsBatchFiles(ds)) : [];
  if (dips.length) entries.push(...await withBusy('Чтение файлов .dips8…', () => readDipsEntries(dips)));
  addDsBatchEntries(entries);
}
function dsEntryKey(e){ return e.file.name + '|' + e.file.size + '|' + (e.srcName || ''); }
function addDsBatchEntries(entries){
  if (!entries.length) return;
  const ov = document.getElementById('dsBatchOverlay');
  if (entries.length === 1 && dsCollarOf(entries[0]) && !ov.classList.contains('visible')){
    importDsEntries(entries);
    return;
  }
  const known = new Set(dsBatch.map(dsEntryKey));
  if (dsBatch.length) dsbPush();
  entries.forEach(e => { if (!known.has(dsEntryKey(e))){ known.add(dsEntryKey(e)); dsBatch.push(e); } });
  ov.classList.add('visible');
  renderDsBatch();
}
function dsCollarOf(e){
  const nums = ['x', 'y', 'z'].map(k => Number(String(e.collar[k] ?? '').replace(/\s/g, '').replace(',', '.')));
  return ['x', 'y', 'z'].every(k => String(e.collar[k] ?? '').trim() !== '') && nums.every(Number.isFinite) ? { x: nums[0], y: nums[1], z: nums[2] } : null;
}
let dsbHist = [], dsbFuture = [], dsbEditSnap = null;
function dsbSnapshot(){ return { list: dsBatch.slice(), vals: dsBatch.map(e => ({ name: e.name, use: e.use, collar: { ...e.collar } })) }; }
function dsbPush(snap){
  dsbHist.push(snap || dsbSnapshot());
  if (dsbHist.length > 200) dsbHist.shift();
  dsbFuture.length = 0;
}
function dsbRestore(st){
  dsBatch = st.list.slice();
  st.list.forEach((e, i) => { const v = st.vals[i]; e.name = v.name; e.use = v.use; e.collar = { ...v.collar }; });
  dsbEditSnap = null;
  renderDsBatch();
}
function dsbUndo(){
  if (!dsbHist.length) return false;
  dsbFuture.push(dsbSnapshot());
  dsbRestore(dsbHist.pop());
  return true;
}
function dsbRedo(){
  if (!dsbFuture.length) return false;
  dsbHist.push(dsbSnapshot());
  dsbRestore(dsbFuture.pop());
  return true;
}
function dsbBeginEdit(){ dsbEditSnap = dsbSnapshot(); }
function dsbNoteEdit(){ if (dsbEditSnap){ dsbPush(dsbEditSnap); dsbEditSnap = null; } }
document.addEventListener('keydown', e => {
  const ov = document.getElementById('dsBatchOverlay');
  if (!ov || !ov.classList.contains('visible')) return;
  const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
  if (!ctrl || (e.code !== 'KeyZ' && e.code !== 'KeyY')) return;
  e.preventDefault();
  if (e.code === 'KeyY' || e.shiftKey) dsbRedo(); else dsbUndo();
}, true);
function closeDsBatch(){
  dsbHist = []; dsbFuture = []; dsbEditSnap = null;
  dsBatch = [];
  document.getElementById('dsBatchOverlay').classList.remove('visible');
  document.getElementById('dsBatchError').textContent = '';
}
const DS_ORIENT_TEXT = { survey: 'инклинометрия', axis: 'средняя ось', none: 'не задана — вертикально' };
function renderDsBatch(){
  const body = document.getElementById('dsBatchBody');
  const oldWrap = body.querySelector('.dsb-wrap');
  const keep = { body: body.scrollTop, wrap: oldWrap ? oldWrap.scrollTop : 0, wrapX: oldWrap ? oldWrap.scrollLeft : 0, focus: null };
  const fa = document.activeElement;
  if (fa && body.contains(fa) && fa.dataset && fa.dataset.cell) keep.focus = { cell: fa.dataset.cell, s0: fa.selectionStart, s1: fa.selectionEnd };
  body.innerHTML = '';
  body.appendChild(makeEl('div', 'wiz-note', 'Проверьте координаты устьев: без них скважину не поставить в 3D. Можно вставить из Excel: в поле X — строку X Y Z, или целую таблицу (столбцы X, Y, Z по строкам вниз). Если в первом столбце таблицы — названия скважин, координаты встанут по названиям.'));
  const wrap = makeEl('div', 'dsb-wrap');
  const tb = makeEl('table', 'dsb-table');
  tb.innerHTML = '<thead><tr><th></th><th>Скважина</th><th>Файл</th><th>Замеров</th><th>Ствол</th><th>X (восток)</th><th>Y (север)</th><th>Z</th><th></th></tr></thead>';
  const tbody = document.createElement('tbody');
  const existing = new Set(holes.map(h => h.name));
  dsBatch.forEach((e, i) => {
    const tr = document.createElement('tr');
    tr.dataset.i = i;
    const c0 = document.createElement('td');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = e.use;
    cb.dataset.cell = i + ':use';
    cb.addEventListener('click', () => { dsbPush(); });
    cb.addEventListener('change', () => { e.use = cb.checked; updateDsBatchState(); });
    c0.appendChild(cb); tr.appendChild(c0);
    const c1 = document.createElement('td');
    const nm = document.createElement('input'); nm.type = 'text'; nm.value = e.name; nm.className = 'dsb-name';
    nm.dataset.cell = i + ':name';
    nm.addEventListener('focus', dsbBeginEdit);
    nm.addEventListener('input', () => { dsbNoteEdit(); e.name = nm.value; updateDsBatchState(); });
    c1.appendChild(nm); tr.appendChild(c1);
    const cf = makeEl('td', 'dsb-file', e.file.name); cf.title = e.file.name; tr.appendChild(cf);
    tr.appendChild(makeEl('td', 'dsb-num', String(e.rows.length)));
    const co = makeEl('td', 'dsb-orient' + (e.orient.kind === 'none' ? ' warn' : ''), DS_ORIENT_TEXT[e.orient.kind]);
    tr.appendChild(co);
    ['x', 'y', 'z'].forEach((k, ki) => {
      const td = document.createElement('td');
      const inp = document.createElement('input');
      inp.type = 'text'; inp.inputMode = 'decimal'; inp.className = 'dsb-coord'; inp.value = e.collar[k];
      inp.dataset.row = i; inp.dataset.col = ki;
      inp.dataset.cell = i + ':' + k;
      inp.addEventListener('focus', dsbBeginEdit);
      inp.addEventListener('input', () => { dsbNoteEdit(); e.collar[k] = inp.value; updateDsBatchState(); });
      inp.addEventListener('paste', ev => {
        const text = (ev.clipboardData || window.clipboardData).getData('text');
        const before = dsbSnapshot();
        if (dsBatchPaste(text, i, ki)){ ev.preventDefault(); dsbPush(before); dsbEditSnap = null; renderDsBatch(); }
      });
      td.appendChild(inp); tr.appendChild(td);
    });
    const st = makeEl('td', 'dsb-status');
    st.dataset.status = i;
    tr.appendChild(st);
    tbody.appendChild(tr);
    void existing;
  });
  tb.appendChild(tbody);
  wrap.appendChild(tb);
  body.appendChild(wrap);
  updateDsBatchState();
  body.scrollTop = keep.body;
  wrap.scrollTop = keep.wrap;
  wrap.scrollLeft = keep.wrapX;
  if (keep.focus){
    const el = body.querySelector('[data-cell="' + keep.focus.cell + '"]');
    if (el){
      el.focus({ preventScroll: true });
      if (el.type === 'text' && keep.focus.s0 != null){ try { el.setSelectionRange(keep.focus.s0, keep.focus.s1); } catch (err) {} }
    }
  }
}
function dsBatchPaste(text, row, col){
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter(l => l.trim() !== '');
  if (!lines.length) return false;
  const cells = lines.map(l => l.split('\t').map(x => x.trim()));
  const num = x => { const v = Number(String(x).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) && String(x).trim() !== '' ? v : null; };
  const keys = ['x', 'y', 'z'];
  const named = cells.filter(c => c.length >= 4 && num(c[0]) === null && c.slice(1, 4).every(v => num(v) !== null));
  if (named.length && named.length >= cells.length - 1){
    let hit = 0;
    const norm = s2 => String(s2).trim().toLowerCase().replace(/\s+/g, '');
    named.forEach(c => {
      const e = dsBatch.find(x => norm(x.name) === norm(c[0]) || norm(x.file.name.replace(/\.[^.]+$/, '')) === norm(c[0]));
      if (!e) return;
      keys.forEach((k, i) => { e.collar[k] = String(num(c[i + 1])); });
      hit++;
    });
    showToast(hit ? 'Координаты устьев вставлены по названиям: ' + hit + ' из ' + named.length : 'Названия в таблице не совпали со скважинами', hit ? null : 'warn', 4000);
    return true;
  }
  const numeric = cells.map(c => c.map(num));
  if (numeric.length === 1 && numeric[0].length < 2) return false;
  if (numeric.some(r => r.some(v => v === null))) return false;
  numeric.forEach((vals, dr) => {
    const e = dsBatch[row + dr];
    if (!e) return;
    vals.slice(0, 3 - col).forEach((v, dc) => { e.collar[keys[col + dc]] = String(v); });
  });
  return true;
}
function updateDsBatchState(){
  const names = new Set(holes.map(h => h.name));
  let ready = 0, missing = 0;
  dsBatch.forEach((e, i) => {
    const el = document.querySelector('#dsBatchBody [data-status="' + i + '"]');
    const ok = !!dsCollarOf(e);
    const dup = names.has(String(e.name).trim());
    if (e.use){ if (ok) ready++; else missing++; }
    if (!el) return;
    el.className = 'dsb-status ' + (ok ? (dup ? 'dup' : 'ok') : 'bad');
    el.textContent = !ok ? 'нет устья' : (dup ? 'уже есть — добавится ещё одна' : 'готово');
  });
  const btn = document.getElementById('dsBatchOk');
  btn.disabled = !ready;
  btn.textContent = ready ? 'Загрузить ' + ready + ' ' + plural(ready, 'скважину', 'скважины', 'скважин') : 'Загрузить';
  document.getElementById('dsBatchError').textContent = missing ? 'Без устья: ' + missing + ' — будут пропущены' : '';
}
function importDsEntries(entries){
  let n = 0, rowsN = 0;
  const done = [];
  entries.forEach(e => {
    const collar = dsCollarOf(e);
    if (!e.use || !collar) return;
    const p = e.p;
    addHole({
      name: String(e.name).trim() || e.file.name, collar,
      path: e.orient.path, axis: e.orient.axis, rows: e.rows,
      input: p.input || null, source: p.input && p.input.source || null, quiet: entries.length > 1
    });
    n++; rowsN += e.rows.length;
    done.push(e);
  });
  if (entries.length > 1 && n) showToast('Загружено ' + n + ' ' + plural(n, 'скважина', 'скважины', 'скважин') + ', ' + measLabel(rowsN), null, 4200);
  const vertical = done.filter(e => e.orient.kind === 'none').length;
  if (vertical) showToast('У ' + vertical + ' ' + plural(vertical, 'скважины', 'скважин', 'скважин') + ' в проекте нет ориентации ствола — приняты вертикальными', 'warn', 6000);
  updateEmptyState();
  return n;
}
function bindDsBatch(){
  document.getElementById('dsBatchClose').addEventListener('click', closeDsBatch);
  document.getElementById('dsBatchCancel').addEventListener('click', closeDsBatch);
  document.getElementById('dsBatchAdd').addEventListener('click', async () => {
    const files = await pickFiles('.html,.htm,.json,.dips8,.dips9,.dips', true);
    if (files.length) await openDsBatch(files);
  });
  document.getElementById('dsBatchOk').addEventListener('click', async () => {
    const list = dsBatch.slice();
    await withBusy('Загрузка скважин…', async () => { importDsEntries(list); });
    closeDsBatch();
  });
}
