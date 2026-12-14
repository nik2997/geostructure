const mapImp = { queue: [], src: null, file: null, opts: null };
const HDR_X = /^[xх]($|[\s,_(.\-])|east|восток|^e$/;
const HDR_Y = /^[yу]($|[\s,_(.\-])|north|север|^n$/;
const HDR_Z = /^z($|[\s,_(.\-])|elev|отм|абс|высот|^rl$|^h$/;

function autoDetectMapColumns(headers){
  const h = headers.map(x => String(x).toLowerCase().trim());
  const used = [];
  const pick = (re, extraTest) => {
    const i = h.findIndex((v, k) => !used.includes(k) && re.test(v) && (!extraTest || extraTest(v)));
    if (i >= 0) used.push(i);
    return i;
  };
  const dd = pick(new RegExp(HDR_DIPDIR.source + '|direction|азимут'));
  const dip = pick(/dip|паден|угол/, v => !HDR_DIPDIR.test(v) && !/direction/.test(v));
  const x = pick(HDR_X), y = pick(HDR_Y), z = pick(HDR_Z);
  return { x, y, z, dip, dd };
}
async function openMappingImport(files){
  mapImp.queue = Array.from(files);
  await nextMappingFile();
}
async function nextMappingFile(){
  const file = mapImp.queue.shift();
  if (!file){ closeMapImport(); return; }
  try {
    const src = await withBusy('Чтение «' + file.name + '»…', () => readTableFile(file));
    const sheet = firstSheetWithData(src.sheets);
    src.sheetIndex = sheet;
    src.headerRow = guessHeaderRow(src.sheets[sheet].rows);
    mapImp.src = src;
    mapImp.file = file;
    mapImp.opts = { kind: 'map', name: file.name.replace(/\.[^.]+$/, ''), attrs: null, idx: null, xyTouched: false, autoSwapped: false };
    mapImpDetect();
    mapImpAutoSwap();
    document.getElementById('mapImportOverlay').classList.add('visible');
    renderMapImport();
  } catch (e) {
    showToast('Не удалось прочитать «' + file.name + '»: ' + (e.message || e), 'warn', 6000);
    await nextMappingFile();
  }
}
function mapImpDetect(){
  const src = mapImp.src;
  const headers = tableHeaders(src);
  mapImp.opts.idx = autoDetectMapColumns(headers);
  mapImp.opts.autoSwapped = false;
  mapImp.opts.xyTouched = false;
  const used = new Set(Object.values(mapImp.opts.idx));
  const rows = tableDataRows(src);
  mapImp.opts.attrs = new Set(headers.map((_, i) => i).filter(i => !used.has(i) &&
    rows.some(r => cleanCell(r[i]) !== '')));
}
function closeMapImport(){
  document.getElementById('mapImportOverlay').classList.remove('visible');
  document.getElementById('mapImpError').textContent = '';
}
function mapImpRows(){
  const src = mapImp.src, o = mapImp.opts, idx = o.idx;
  const headers = tableHeaders(src);
  const out = [];
  let bad = 0;
  const attrIdx = Array.from(o.attrs).sort((a, b) => a - b);
  const strike = mapImpDdIsStrike();
  tableDataRows(src).forEach(row => {
    const cell = i => i >= 0 ? cleanCell(row[i]) : '';
    let x = parseNumberCell(cell(idx.x)), y = parseNumberCell(cell(idx.y));
    const z = parseNumberCell(cell(idx.z));
    const dip = parseNumberCell(cell(idx.dip));
    let dd = parseNumberCell(cell(idx.dd));
    if ([x, y, z, dip, dd].some(v => v == null) || dip < 0 || dip > 90){ bad++; return; }
    if (strike) dd = dd + 90;
    const attrs = {};
    attrIdx.forEach(i => { attrs[headers[i]] = cell(i); });
    out.push({ x, y, z, dip, dipDir: wrap360(dd), attrs });
  });
  return { rows: out, bad };
}
function mapImpDdIsStrike(){
  const o = mapImp.opts;
  const h = o.idx && o.idx.dd >= 0 ? tableHeaders(mapImp.src)[o.idx.dd] : '';
  return /простир|strike/i.test(String(h || ''));
}
function renderMapImport(){
  const body = document.getElementById('mapImpBody');
  const scroll = body.scrollTop;
  body.innerHTML = '';
  const src = mapImp.src, o = mapImp.opts;
  const headers = tableHeaders(src);
  const rows = tableMatrix(src);

  const head = makeEl('div', 'wiz-inline-row');
  head.appendChild(makeEl('div', 'wiz-panel-title', 'ФАЙЛ:'));
  head.appendChild(makeEl('span', '', mapImp.file.name));
  if (mapImp.queue.length) head.appendChild(makeEl('span', 'wiz-note', '(далее ещё ' + mapImp.queue.length + ')'));
  body.appendChild(head);

  const pick = makeEl('div', 'wiz-grid2');
  if (src.sheets.length > 1){
    pick.appendChild(wizSelect('Лист книги', 'mapSheet', src.sheets.map(s => s.name), src.sheetIndex, v => {
      src.sheetIndex = v; src.headerRow = guessHeaderRow(tableMatrix(src)); mapImpDetect(); mapImpAutoSwap(); renderMapImport();
    }));
  }
  const preview = rows.slice(0, 12).map((r, i) => (i + 1) + ':  ' + r.slice(0, 6).map(v => String(v).slice(0, 14)).join(' | '));
  pick.appendChild(wizSelect('Строка с названиями столбцов', 'mapHeaderRow', preview, Math.min(src.headerRow, preview.length - 1), v => {
    src.headerRow = v; mapImpDetect(); mapImpAutoSwap(); renderMapImport();
  }));
  body.appendChild(pick);

  const panel = makeEl('div', 'wiz-panel');
  panel.appendChild(makeEl('div', 'wiz-panel-title', 'СТОЛБЦЫ'));
  const grid = makeEl('div', 'wiz-grid2');
  const opt = ['— нет —'].concat(headers);
  const colSel = (label, key) => grid.appendChild(wizSelect(label, 'map_' + key, opt, o.idx[key] + 1, v => {
    o.idx[key] = v - 1;
    if (v - 1 >= 0) o.attrs.delete(v - 1);
    if (key === 'x' || key === 'y'){ o.xyTouched = true; o.autoSwapped = false; }
    renderMapImport();
  }));
  colSel('X (восток)', 'x');
  colSel('Y (север)', 'y');
  colSel('Z (отметка)', 'z');
  colSel('Dip (угол падения)', 'dip');
  colSel(mapImpDdIsStrike() ? 'Простирание (будет +90° → Dip Direction)' : 'Dip Direction (азимут падения)', 'dd');
  panel.appendChild(grid);
  body.appendChild(panel);

  const p2 = makeEl('div', 'wiz-panel');
  const r2 = makeEl('div', 'wiz-inline-row');
  r2.appendChild(makeEl('div', 'wiz-panel-title', 'НАЗВАНИЕ НАБОРА:'));
  const nm = document.createElement('input');
  nm.type = 'text'; nm.value = o.name;
  nm.addEventListener('input', () => { o.name = nm.value; });
  r2.appendChild(nm);
  p2.appendChild(r2);
  body.appendChild(p2);

  const p3 = makeEl('div', 'wiz-panel');
  const t3 = makeEl('div', 'wiz-inline-row');
  t3.appendChild(makeEl('div', 'wiz-panel-title', 'АТРИБУТЫ (ФИЛЬТРЫ И ОКРАСКА)'));
  const all = makeEl('button', 'wiz-link', 'все'); all.type = 'button';
  const none = makeEl('button', 'wiz-link', 'ни одного'); none.type = 'button';
  const usedIdx = new Set(Object.values(o.idx));
  all.addEventListener('click', () => { headers.forEach((_, i) => { if (!usedIdx.has(i)) o.attrs.add(i); }); renderMapImport(); });
  none.addEventListener('click', () => { o.attrs.clear(); renderMapImport(); });
  t3.appendChild(all); t3.appendChild(none);
  p3.appendChild(t3);
  const box = makeEl('div', 'wiz-attr-box');
  headers.forEach((h, i) => {
    if (usedIdx.has(i)) return;
    const l = makeEl('label', 'wiz-attr');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = o.attrs.has(i);
    cb.addEventListener('change', () => { if (cb.checked) o.attrs.add(i); else o.attrs.delete(i); });
    l.appendChild(cb); l.appendChild(makeEl('span', '', h));
    box.appendChild(l);
  });
  p3.appendChild(box);
  body.appendChild(p3);

  const { rows: parsed, bad } = mapImpRows();
  const note = makeEl('div', 'wiz-note');
  note.textContent = 'Строк с данными: ' + tableDataRows(src).length + ' · будут загружены: ' + parsed.length;
  if (bad){
    const w = makeEl('span', 'wiz-warn', ' · пропущено: ' + bad + ' (нет координат или углов, либо Dip вне 0…90°)');
    note.appendChild(w);
  }
  body.appendChild(note);
  const warn = mapImpCoordWarning(parsed);
  if (warn){ const wn = makeEl('div', 'wiz-note wiz-warn', warn); body.appendChild(wn); }
  const pv = makeEl('div', 'imp-preview');
  const tb = document.createElement('table');
  const used = [o.idx.x, o.idx.y, o.idx.z, o.idx.dip, o.idx.dd];
  const shownCols = headers.map((h, i) => i).slice(0, 14);
  tb.innerHTML = '<thead><tr>' + shownCols.map(i => `<th class="${used.includes(i) ? 'used' : ''}">${escapeHtml(headers[i])}</th>`).join('') + '</tr></thead>';
  const tbody = document.createElement('tbody');
  tableDataRows(src).slice(0, 8).forEach(r => {
    tbody.insertAdjacentHTML('beforeend', '<tr>' + shownCols.map(i => `<td class="${used.includes(i) ? 'used' : ''}">${escapeHtml(String(r[i] ?? ''))}</td>`).join('') + '</tr>');
  });
  tb.appendChild(tbody);
  pv.appendChild(tb);
  body.appendChild(pv);
  body.scrollTop = scroll;
}
function mapImpSwapHint(parsed){
  if (!parsed.length || !(surfaces.length || allData.length) || !worldOrigin || !v3.sceneBox) return null;
  const sb = v3.sceneBox, o = worldOrigin;
  const inBox = (x, y) => x >= sb.min[0] + o.x - 500 && x <= sb.max[0] + o.x + 500 && y >= sb.min[1] + o.y - 500 && y <= sb.max[1] + o.y + 500;
  const sample = parsed.slice(0, 200);
  return { now: sample.filter(r => inBox(r.x, r.y)).length / sample.length, swap: sample.filter(r => inBox(r.y, r.x)).length / sample.length };
}
function mapImpAutoSwap(){
  const o = mapImp.opts;
  if (o.xyTouched || o.autoSwapped) return;
  const h = mapImpSwapHint(mapImpRows().rows);
  if (h && h.now < 0.3 && h.swap > 0.6){
    const t = o.idx.x; o.idx.x = o.idx.y; o.idx.y = t;
    o.autoSwapped = true;
  }
}
function mapImpCoordWarning(parsed){
  if (mapImp.opts.autoSwapped) return 'Столбцы X и Y переставлены: так точки попадают на рельеф (геодезическая запись — X север, Y восток).';
  if (!parsed.length || !(surfaces.length || allData.length) || !worldOrigin) return '';
  const sb = v3.sceneBox;
  if (!sb) return '';
  const o = worldOrigin;
  const inBox = (x, y) => x >= sb.min[0] + o.x - 500 && x <= sb.max[0] + o.x + 500 && y >= sb.min[1] + o.y - 500 && y <= sb.max[1] + o.y + 500;
  const sample = parsed.slice(0, 200);
  const okNow = sample.filter(r => inBox(r.x, r.y)).length;
  const okSwap = sample.filter(r => inBox(r.y, r.x)).length;
  if (okNow < sample.length * 0.3 && okSwap > sample.length * 0.6) return 'Точки не попадают на рельеф, а с переставленными X и Y — попадают. Похоже, X и Y перепутаны: выберите столбцы наоборот.';
  if (okNow < sample.length * 0.3) return 'Большая часть точек лежит далеко от загруженного рельефа — проверьте столбцы координат.';
  return '';
}
function bindMapImport(){
  document.getElementById('mapImpOk').addEventListener('click', async () => {
    const { rows, bad } = mapImpRows();
    if (!rows.length){ document.getElementById('mapImpError').textContent = 'Ни одной строки с координатами и углами — проверьте выбор столбцов.'; return; }
    const o = mapImp.opts;
    addDataset(o.name.trim() || mapImp.file.name, 'map', rows.map(r => ({ ...r, src: 'map' })));
    showToast('«' + (o.name || mapImp.file.name) + '»: ' + measLabel(rows.length) + (bad ? ', пропущено ' + bad : ''));
    closeMapImport();
    await nextMappingFile();
  });
  const cancel = async () => { closeMapImport(); mapImp.queue = []; };
  document.getElementById('mapImpCancel').addEventListener('click', cancel);
  document.getElementById('mapImpClose').addEventListener('click', cancel);
}

const ptWiz = { grid: null, dsId: null };
const PT_BASE_COLS = ['x', 'y', 'z', 'dip', 'dipDir'];
function ptWizColumns(attrNames){
  const cols = [
    { key: 'x', label: 'X', kind: 'number', fixed: true },
    { key: 'y', label: 'Y', kind: 'number', fixed: true },
    { key: 'z', label: 'Z', kind: 'number', fixed: true },
    { key: 'dip', label: 'Dip', kind: 'number', min: 0, max: 90, fixed: true },
    { key: 'dipDir', label: 'Dip Direction', kind: 'number', wrap: true, fixed: true }
  ];
  (attrNames && attrNames.length ? attrNames : ['Rock']).forEach(n => cols.push({ key: n, label: n, kind: 'text', required: false, renameable: true }));
  return cols;
}
function pointRowSig(x, y, z, dip, dd){ return [x, y, z, dip, dd].map(v => Math.round(Number(v) * 1000)).join('|'); }
function nextManualName(){
  const base = 'Картирование';
  const names = new Set(datasets.map(d => d.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(base + ' ' + i)) return base + ' ' + i;
}
function setPtWizError(msg){ document.getElementById('ptWizError').textContent = msg || ''; }
function openPointWizard(dsId){
  const ds = dsId != null ? datasets.find(d => d.id === dsId) : null;
  ptWiz.dsId = ds ? ds.id : null;
  let attrNames = null, rows;
  if (ds){
    const own = allData.filter(r => r.ds === ds.id);
    const names = [];
    own.forEach(r => Object.keys(r.attrs || {}).forEach(k => { if (!names.includes(k)) names.push(k); }));
    attrNames = names;
    rows = own.map(r => {
      const o = { x: fmtGridNum(r.x), y: fmtGridNum(r.y), z: fmtGridNum(r.z), dip: fmtGridNum(r.dip), dipDir: fmtGridNum(r.dipDir) };
      names.forEach(k => { o[k] = r.attrs && r.attrs[k] != null ? String(r.attrs[k]) : ''; });
      return o;
    });
  }
  ptWiz.grid = createDataGrid({ columns: ptWizColumns(attrNames), allowCustomColumns: true, minRows: 14, rows, onChange: () => setPtWizError('') });
  const body = document.getElementById('ptWizBody');
  body.innerHTML = '';
  const p1 = makeEl('div', 'wiz-panel');
  const r1 = makeEl('div', 'wiz-inline-row');
  r1.appendChild(makeEl('div', 'wiz-panel-title', 'НАЗВАНИЕ НАБОРА:'));
  const nm = document.createElement('input');
  nm.type = 'text'; nm.id = 'ptWizName'; nm.value = ds ? ds.name : nextManualName();
  r1.appendChild(nm);
  p1.appendChild(r1);
  body.appendChild(p1);
  const p2 = makeEl('div', 'wiz-panel');
  p2.appendChild(makeEl('div', 'wiz-panel-title', 'ТОЧКИ'));
  p2.appendChild(ptWiz.grid.element);
  p2.appendChild(makeEl('div', 'wiz-note', 'Координаты — в той же системе, что рельеф. Строки можно вставить из Excel (Ctrl+V), отменить — Ctrl+Z. Rock и свои столбцы («+ столбец») станут атрибутами: по ним фильтруют и красят точки. На 3D и на диаграмме точки картирования — кружки.'));
  body.appendChild(p2);
  document.getElementById('ptWizTitle').textContent = ds ? 'Точки картирования — правка «' + ds.name + '»' : 'Точки картирования — ввод';
  document.getElementById('ptWizOk').textContent = ds ? 'Сохранить' : 'Добавить';
  setPtWizError('');
  document.getElementById('ptWizOverlay').classList.add('visible');
  setTimeout(() => { const first = body.querySelector('.dgrid td input, .dgrid td'); if (first && first.focus) first.focus(); }, 60);
}
function fmtGridNum(v){ return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : ''; }
function closePointWizard(){
  document.getElementById('ptWizOverlay').classList.remove('visible');
  ptWiz.grid = null;
  ptWiz.dsId = null;
}
function commitPointWizard(){
  if (!ptWiz.grid) return;
  const { rows, rejected } = ptWiz.grid.getValidRows();
  if (!rows.length){
    setPtWizError(rejected.length ? 'Строка ' + rejected[0].line + ': ' + rejected[0].reason : 'Введите хотя бы одну точку: X, Y, Z, Dip и Dip Direction');
    return;
  }
  if (rejected.length){
    setPtWizError('Не заполнены или неверны строки: ' + rejected.slice(0, 4).map(r => r.line).join(', ') + (rejected.length > 4 ? '…' : '') + ' — ' + rejected[0].reason);
    return;
  }
  const cols = ptWiz.grid.columns.filter(c => !PT_BASE_COLS.includes(c.key));
  const name = (document.getElementById('ptWizName').value || '').trim() || nextManualName();
  let reuse = null;
  const old = ptWiz.dsId != null ? datasets.find(d => d.id === ptWiz.dsId) : null;
  if (old){
    reuse = new Map();
    allData.filter(r => r.ds === old.id).forEach(r => {
      const k = pointRowSig(r.x, r.y, r.z, r.dip, r.dipDir);
      if (!reuse.has(k)) reuse.set(k, []);
      reuse.get(k).push(r.key);
    });
    removeDatasetKeepKeys(old.id);
  }
  const out = rows.map(r => {
    const attrs = {};
    cols.forEach(c => { const v = cleanCell(r[c.key]); if (v !== '') attrs[c.label] = v; });
    const o = { x: r.x, y: r.y, z: r.z, dip: r.dip, dipDir: wrap360(r.dipDir), attrs, src: 'map' };
    if (reuse){
      const list = reuse.get(pointRowSig(o.x, o.y, o.z, o.dip, o.dipDir));
      if (list && list.length) o.key = list.shift();
    }
    return o;
  });
  if (reuse){
    const gone = new Set();
    reuse.forEach(list => list.forEach(k => gone.add(k)));
    if (gone.size) forgetKeysInTabs(gone);
  }
  addDataset(name, 'map', out, { manual: true });
  showToast('«' + name + '»: ' + measLabel(out.length) + (old ? ' — набор обновлён' : ''));
  closePointWizard();
  updateEmptyState();
}
function bindPointWizard(){
  document.getElementById('ptWizOk').addEventListener('click', commitPointWizard);
  document.getElementById('ptWizCancel').addEventListener('click', closePointWizard);
  document.getElementById('ptWizClose').addEventListener('click', closePointWizard);
  document.addEventListener('keydown', e => {
    const ov = document.getElementById('ptWizOverlay');
    if (e.key !== 'Escape' || !ov || !ov.classList.contains('visible')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    closePointWizard();
  }, true);
}
