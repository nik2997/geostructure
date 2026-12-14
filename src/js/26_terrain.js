const TIN_EXCLUDE_RE = /горизонтал|contour|изолин|пикет|текст|text|надпис|подпис|рамк|штамп/i;

async function openReliefFiles(files){
  for (const f of files) await loadReliefFile(f);
}
async function loadReliefFile(file){
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'dwg'){
    showToast('DWG не читается без программ Autodesk — сохраните чертёж как DXF (в Deswik CAD: экспорт в DXF)', 'warn', 8000);
    return;
  }
  try {
    if (ext === 'dxf'){
      showBusy('Чтение «' + file.name + '»…');
      await nextTick();
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await parseDxf(buf, frac => {
        const el = document.querySelector('#busyOverlay .busy-text');
        if (el) el.textContent = 'Чтение «' + file.name + '»… ' + Math.round(frac * 100) + '%';
      });
      hideBusy();
      addSurfaceFromDxf(file.name, res);
    } else {
      const text = await withBusy('Чтение «' + file.name + '»…', async () => decodeCsvBuffer(await file.arrayBuffer()));
      const res = parseXyzText(text);
      if (!res.points.length) throw new Error('в файле не найдено строк с тремя числами X Y Z');
      const layers = new Map([['Точки', { name: 'Точки', color: '#3a3a37', tris: new GrowF64(0), lines: new GrowF64(0), points: res.points, polylines: [] }]]);
      addSurfaceFromDxf(file.name, { layers, counts: { faces: 0, segments: 0, points: res.points.length / 3 }, skipped: {}, bbox: res.bbox });
    }
  } catch (e) {
    hideBusy();
    console.error(e);
    showToast('Не удалось прочитать «' + file.name + '»: ' + (e.message || e), 'warn', 7000);
  }
}
function addSurfaceFromDxf(fileName, res){
  ensureOrigin(res.bbox);
  if (!worldOrigin) throw new Error('в файле нет геометрии');
  const surf = { id: nextSurfId++, name: fileName.replace(/\.[^.]+$/, ''), file: fileName, layers: [], visible: true };
  let meshCount = 0;
  for (const [name, L] of res.layers){
    if (L.tris.length){
      const pos = toLocalF32(L.tris.view());
      surf.layers.push(makeLayer(name, 'mesh', meshColorFor(L.color), pos, null, null));
      meshCount++;
    }
    if (L.lines.length){
      const lay = makeLayer(name, 'lines', L.color, toLocalF32(L.lines.view()), null, { polylines: L.polylines });
      lay.visible = !L.off;
      surf.layers.push(lay);
    }
    if (L.points.length){
      const lay = makeLayer(name, 'points', L.color, toLocalF32(L.points.view()), null, { points: L.points.view().slice() });
      lay.visible = !L.off;
      surf.layers.push(lay);
    }
  }
  if (!surf.layers.length) throw new Error('в файле нет поддерживаемой геометрии (каркасы, линии, точки)');
  surfaces.push(surf);
  surf.layers.forEach(v3UploadLayer);
  if (meshCount) autoAssignRelief(surf, fileName);
  surfacesChanged(true);
  const skipped = Object.entries(res.skipped || {}).filter(([k]) => !['TEXT', 'MTEXT', 'DIMENSION', 'HATCH', 'VIEWPORT', 'ATTDEF', 'ATTRIB'].includes(k));
  showToast('«' + fileName + '»: ' + [
    res.counts.faces ? res.counts.faces.toLocaleString(numLoc()) + ' треуг.' : '',
    res.counts.segments ? res.counts.polylines.toLocaleString(numLoc()) + ' линий' : '',
    res.counts.points ? Math.round(res.counts.points).toLocaleString(numLoc()) + ' точек' : ''
  ].filter(Boolean).join(', ') + (skipped.length ? ' · пропущено: ' + skipped.map(([k, v]) => k + ' ' + v).join(', ') : ''), null, 6000);
  if (!meshCount && surf.layers.some(l => l.src)) openTinDialog(surf.id);
}
function meshColorFor(hex){
  const [r, g, b] = hexToRgb(hex);
  const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  return (l > 0.8 || l < 0.2 || sat > 160) ? '#c9c1b2' : hex;
}
function makeLayer(name, type, color, pos, idx, src){
  return { id: nextLayerId++, name, type, color, visible: true, opacity: 100, pos, idx, bbox: layerBBox(pos),
    src, gpu: null, count: type === 'mesh' ? (idx ? idx.length / 3 : pos.length / 9) : (type === 'lines' ? pos.length / 6 : pos.length / 3) };
}
function surfacesChanged(fit){
  v3SceneVersion++;
  v3RecomputeScene();
  slopeCacheReset();
  if (typeof renderViewUI === 'function' && document.getElementById('viewBody')) renderViewUI();
  if (fit && !v3.fittedOnce){ v3.fittedOnce = true; v3FitTo(v3.ptsBox || v3.sceneBox); }
  invalidate('surfaces');
  v3Render();
}
function removeSurface(id){
  const s = surfaces.find(x => x.id === id);
  if (!s) return;
  s.layers.forEach(L => { v3FreeGpu(L.gpu); if (L.hazGpu) v3FreeGpu(L.hazGpu); if (L.id === analysisLayerId) analysisLayerId = null; });
  surfaces = surfaces.filter(x => x !== s);
  surfacesChanged(false);
}
function setAnalysisLayer(id){
  analysisLayerId = analysisLayerId === id ? null : id;
  slopeCacheReset();
  kinChanged();
  terzaghiInvalidate();
  hazardKey = '';
  hazardInvalidate();
  v3SceneVersion++;
  renderDataList();
  renderViewUI();
  v3Render();
}
function surfaceLayerTitle(L){
  const s = surfaces.find(x => x.layers.includes(L));
  return (s ? s.name + ' · ' : '') + L.name;
}

let tinState = null;
function openTinDialog(surfId){
  const s = surfaces.find(x => x.id === surfId);
  if (!s) return;
  const srcLayers = s.layers.filter(L => L.src && (L.type === 'points' || L.type === 'lines'));
  if (!srcLayers.length){ showToast('В этом файле нет точек и линий для построения поверхности', 'warn'); return; }
  const allPts = srcLayers.filter(L => L.type === 'points').map(L => L.src.points);
  const sample = allPts.length ? allPts.reduce((a, b) => a.length > b.length ? a : b) : (srcLayers[0].src.polylines[0] || new Float64Array(0));
  const spacing = typicalSpacing(sample);
  const use = new Set(srcLayers.filter(L => !TIN_EXCLUDE_RE.test(L.name)).map(L => L.id));
  const lines = [];
  let nPts = 0;
  srcLayers.forEach(L => {
    if (!use.has(L.id)) return;
    if (L.type === 'lines') lines.push(...L.src.polylines);
    else nPts += L.src.points.length / 3;
  });
  const dd = tinDefaultDensify(lines, nPts, spacing);
  tinState = {
    surfId,
    use,
    densify: dd.densify,
    maxEdge: Math.round(clamp(spacing * 12, 20, 150)),
    name: 'Поверхность',
    analysis: analysisLayerId == null || s.layers.some(x => x.tin && x.id === analysisLayerId),
    spacing,
    lineGap: dd.gap,
    recDensify: dd.densify
  };
  renderTinDialog();
  document.getElementById('tinOverlay').classList.add('visible');
}
function renderTinDialog(){
  const st = tinState;
  const s = surfaces.find(x => x.id === st.surfId);
  const body = document.getElementById('tinBody');
  body.innerHTML = '';
  const intro = makeEl('div', 'wiz-note');
  intro.textContent = 'Поверхность строится триангуляцией точек и вершин линий в плане; отрезки линий — обязательные рёбра, треугольники их не пересекают. Бровки и подошвы лучше включить: по ним треугольники идут вдоль уступов. Горизонтали по умолчанию не берутся — они получены из той же съёмки.';
  body.appendChild(intro);
  const p1 = makeEl('div', 'wiz-panel');
  p1.appendChild(makeEl('div', 'wiz-panel-title', 'СЛОИ «' + s.file + '»'));
  const list = makeEl('div', 'tin-layers');
  s.layers.filter(L => L.src && (L.type === 'points' || L.type === 'lines')).forEach(L => {
    const l = makeEl('label');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = st.use.has(L.id);
    cb.addEventListener('change', () => { if (cb.checked) st.use.add(L.id); else st.use.delete(L.id); updateTinCount(); });
    l.appendChild(cb);
    l.appendChild(makeEl('span', '', L.name + (L.type === 'lines' ? ' — линии' : ' — точки')));
    const n = L.type === 'lines' ? L.src.polylines.reduce((a, p) => a + p.length / 3, 0) : L.src.points.length / 3;
    l.appendChild(makeEl('span', 'cnt', Math.round(n).toLocaleString(numLoc()) + ' верш.'));
    list.appendChild(l);
  });
  p1.appendChild(list);
  const cnt = makeEl('div', 'wiz-note'); cnt.id = 'tinCount';
  p1.appendChild(cnt);
  body.appendChild(p1);
  const p2 = makeEl('div', 'wiz-panel');
  p2.appendChild(makeEl('div', 'wiz-panel-title', 'ПАРАМЕТРЫ'));
  const g = makeEl('div', 'wiz-grid2');
  const field = (label, val, onSet, hint) => {
    const w = makeEl('div', 'field');
    w.appendChild(makeEl('label', '', label));
    const inp = document.createElement('input'); inp.type = 'number'; inp.value = val; inp.min = 0;
    inp.addEventListener('input', () => { const v = Number(inp.value); if (Number.isFinite(v)) onSet(v); updateTinCount(); });
    w.appendChild(inp);
    if (hint) w.appendChild(makeEl('div', 'wiz-note', hint));
    g.appendChild(w);
  };
  field('Шаг уплотнения линий, м', st.densify, v => { st.densify = v; },
    st.lineGap
      ? 'Бровки и подошвы становятся рёбрами треугольников; шаг ставит на них промежуточные вершины. Соседние линии почти везде не ближе ' + fmtNum(st.lineGap.p10, 1) + ' м — шаг не крупнее половины этого, иначе треугольники грани уступа вытянутые и откос у точек грубее.'
      : '0 — только вершины линий. Крупный шаг даёт треугольники поперёк бровок. Шаг точек съёмки ≈ ' + fmtNum(st.spacing, 1) + ' м.');
  field('Наибольшее ребро треугольника, м', st.maxEdge, v => { st.maxEdge = v; }, 'Более длинные треугольники (края, пустоты) отбрасываются; 0 — без обрезки.');
  p2.appendChild(g);
  const r = makeEl('div', 'wiz-inline-row');
  r.appendChild(makeEl('div', 'wiz-panel-title', 'НАЗВАНИЕ:'));
  const nm = document.createElement('input'); nm.type = 'text'; nm.value = st.name;
  nm.addEventListener('input', () => { st.name = nm.value; });
  r.appendChild(nm);
  p2.appendChild(r);
  const an = makeEl('label', 'imp-check');
  const acb = document.createElement('input'); acb.type = 'checkbox'; acb.checked = st.analysis;
  acb.addEventListener('change', () => { st.analysis = acb.checked; });
  an.appendChild(acb);
  an.appendChild(makeEl('span', '', 'Рельеф — по нему анализ (откос у точек: кинематика, Терцаги), раскраска по отметке и ортофото'));
  p2.appendChild(an);
  body.appendChild(p2);
  updateTinCount();
}
function updateTinCount(){
  const el = document.getElementById('tinCount');
  if (!el || !tinState) return;
  const s = surfaces.find(x => x.id === tinState.surfId);
  let n = 0;
  s.layers.forEach(L => {
    if (!tinState.use.has(L.id) || !L.src) return;
    if (L.type === 'points') n += L.src.points.length / 3;
    else L.src.polylines.forEach(p => {
      const m = p.length / 3;
      n += m;
      if (tinState.densify > 0) for (let i = 1; i < m; i++) n += Math.max(0, Math.floor(Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]) / tinState.densify) - 1);
    });
  });
  el.textContent = 'В триангуляцию пойдёт ≈ ' + Math.round(n).toLocaleString(numLoc()) + ' точек.';
}
async function buildTinFromDialog(){
  const st = tinState;
  const s = surfaces.find(x => x.id === st.surfId);
  const points = [], polylines = [], names = [];
  s.layers.forEach(L => {
    if (!st.use.has(L.id) || !L.src) return;
    if (L.type === 'points') points.push(L.src.points);
    else L.src.polylines.forEach(pl => { polylines.push(pl); names.push(L.name); });
  });
  if (!points.length && !polylines.length){ document.getElementById('tinError').textContent = 'Отметьте хотя бы один слой.'; return; }
  document.getElementById('tinOverlay').classList.remove('visible');
  try {
    const t0 = performance.now();
    const tin = await withBusy('Построение поверхности…', () => buildTin({ points, polylines, names }, { densify: st.densify, maxEdge: st.maxEdge }));
    const buildMs = performance.now() - t0;
    const chk = polylines.length ? await withBusy('Проверка по бровкам…', () => tinBreaklineCheck(tin, polylines)) : null;
    const pos = toLocalF32(tin.positions);
    const L = makeLayer(st.name || 'Поверхность', 'mesh', '#c9c1b2', pos, tin.indices, null);
    L.tin = { densify: st.densify, maxEdge: st.maxEdge, use: Array.from(st.use) };
    if (chk) L.tin.check = { crossEdges: chk.crossEdges, crossTri: chk.crossTri, pct: +chk.pct.toFixed(2) };
    const crossBig = tin.crossings.filter(c => c.dz > TIN_CROSS_DZ_WARN);
    L.tin.report = { crossings: tin.crossings.length, crossBig: crossBig.length, crossMaxDz: tin.crossings.length ? +tin.crossings[0].dz.toFixed(2) : 0,
      mergeBig: tin.merge.bigDz, mergeMaxDz: +tin.merge.maxDz.toFixed(2), segs: tin.cdt ? tin.cdt.segs : 0, segsFailed: tin.cdt ? tin.cdt.failed : 0 };
    s.layers.filter(x => x.tin).forEach(x => { v3FreeGpu(x.gpu); if (x.hazGpu) v3FreeGpu(x.hazGpu); if (x.id === analysisLayerId) st.analysis = true; });
    s.layers = s.layers.filter(x => !x.tin);
    s.layers.unshift(L);
    v3UploadLayer(L);
    if (st.analysis) analysisLayerId = L.id;
    const hidden = [];
    s.layers.forEach(x => {
      if (x === L || !x.visible) return;
      if ((x.type === 'points' && st.use.has(x.id)) || (x.type === 'lines' && TIN_EXCLUDE_RE.test(x.name))){ x.visible = false; hidden.push(x.name); }
    });
    if (hidden.length) setTimeout(() => showToast('Скрыты слои: ' + Array.from(new Set(hidden)).join(', '), null, 5000), 400);
    surfacesChanged(true);
    kinChanged();
    const msg = 'Поверхность: ' + tin.stats.triangles.toLocaleString(numLoc()) + ' треугольников за ' + Math.round(buildMs) + ' мс' +
      (tin.stats.dropped ? ' · отброшено длинных: ' + tin.stats.dropped.toLocaleString(numLoc()) : '');
    if (chk && chk.pct > TIN_CROSS_WARN_PCT){
      const half = st.densify > 0 ? Math.max(0.5, Math.floor(st.densify / 2 * 2) / 2) : 1;
      const next = st.recDensify > 0 && st.recDensify < st.densify ? Math.min(st.recDensify, half) : half;
      const again = { use: new Set(st.use), maxEdge: st.maxEdge, name: st.name };
      setTimeout(() => showAppNotice({
        title: 'Поверхность срезает уступы',
        lines: [
          msg + '.',
          fmtTrim(chk.pct, 1) + ' % треугольников (' + chk.crossTri.toLocaleString(numLoc()) + ') пересекают бровки или подошвы в плане. Там откос у точек выходит положе настоящего, и плоское скольжение, клин и опрокидывание могут не найтись.',
          'Постройте поверхность заново с шагом уплотнения ' + fmtTrim(next, 1) + ' м.'
        ],
        okLabel: 'Перестроить…',
        cancelLabel: 'Оставить как есть',
        onOk: () => {
          openTinDialog(s.id);
          if (!tinState) return;
          Object.assign(tinState, again, { densify: next, analysis: analysisLayerId === L.id });
          renderTinDialog();
        }
      }), 300);
    } else if (crossBig.length || tin.merge.bigDz || (tin.cdt && tin.cdt.failed > tin.cdt.segs * 1e-3)){
      setTimeout(() => showTinReport(msg, tin, chk), 300);
    } else {
      showToast(msg + (chk ? ' · поперёк бровок: ' + (chk.crossTri ? fmtTrim(chk.pct, chk.pct < 0.1 ? 2 : 1) + ' % треугольников' : 'нет') : ''), null, 6000);
    }
  } catch (e) {
    console.error(e);
    showToast('Не удалось построить поверхность: ' + (e.message || e), 'warn', 7000);
  }
}
const TIN_CROSS_DZ_WARN = 1;
function showTinReport(msg, tin, chk){
  const nf = v => v.toLocaleString(numLoc());
  const nodes = [];
  const para = t => { const el = document.createElement('p'); el.textContent = t; nodes.push(el); };
  para(msg + '.' + (tin.cdt ? ' Бровки и подошвы — рёбрами треугольников (' + nf(tin.cdt.segs) + ' отрезков)' + (chk ? ', поперёк бровок: ' + (chk.crossTri ? fmtTrim(chk.pct, chk.pct < 0.1 ? 2 : 1) + ' % треугольников' : 'нет') : '') + '.' : ''));
  const cl = tin.crossings, big = cl.filter(c => c.dz > TIN_CROSS_DZ_WARN);
  if (big.length){
    para('Линии пересекаются друг с другом в ' + nf(cl.length) + ' ' + plural(cl.length, 'месте', 'местах', 'местах') + ', в ' + nf(big.length) + ' из них отметки линий расходятся больше чем на ' + fmtTrim(TIN_CROSS_DZ_WARN, 1) + ' м (до ' + fmtNum(big[0].dz, 1) +
      ' м). Поверхность проходит через среднюю отметку — уступ там искажён. Проверьте эти места в съёмке:');
    const tb = makeEl('table', 'notice-table');
    tb.innerHTML = '<thead><tr><th>X</th><th>Y</th><th>ΔZ, м</th><th>Линии</th></tr></thead>';
    const body = document.createElement('tbody');
    big.slice(0, 8).forEach(c => {
      const tr = document.createElement('tr');
      [fmtNum(c.x, 1), fmtNum(c.y, 1), fmtNum(c.dz, 1), c.a === c.b ? '«' + c.a + '»' : '«' + c.a + '» × «' + c.b + '»'].forEach(t => tr.appendChild(makeEl('td', '', t)));
      body.appendChild(tr);
    });
    tb.appendChild(body);
    nodes.push(tb);
    if (big.length > 8) para('…и ещё ' + nf(big.length - 8) + ' — весь список копируется кнопкой слева внизу.');
  }
  const m = tin.merge;
  if (m.bigDz) para('Точки, совпадающие в плане (ближе ' + fmtTrim(TIN_MERGE_TOL * 100, 1) + ' см), но с разными отметками: ' + nf(m.bigDz) + ' ' + plural(m.bigDz, 'место', 'места', 'мест') + ' с разницей больше ' + fmtTrim(TIN_MERGE_DZ, 1) +
    ' м, наибольшая — ' + fmtNum(m.maxDz, 1) + ' м (X ' + fmtNum(m.maxAt.x, 1) + ', Y ' + fmtNum(m.maxAt.y, 1) + '). Например, точка съёмки на линии с другой отметкой или бровка точно над подошвой. Взята средняя отметка.');
  if (tin.cdt && tin.cdt.failed) para('Отрезков линий, не ставших рёбрами: ' + nf(tin.cdt.failed) + ' из ' + nf(tin.cdt.segs) + ' — линии там почти касаются друг друга.');
  showAppNotice({
    title: 'Поверхность построена — проверьте линии',
    nodes,
    okLabel: 'Понятно',
    cancelLabel: null,
    extraLabel: cl.length ? 'Копировать пересечения' : null,
    onExtra: () => {
      const rows = [['X', 'Y', 'Z линии 1', 'Z линии 2', 'ΔZ', 'Линия 1', 'Линия 2'].join('\t')].concat(cl.map(c =>
        [c.x.toFixed(2), c.y.toFixed(2), c.za.toFixed(2), c.zb.toFixed(2), c.dz.toFixed(2), c.a, c.b].map(v => String(v).replace('.', decSep())).join('\t')));
      copyTextToClipboard(rows.join('\n')).then(ok => showToast(ok ? 'Пересечения линий скопированы: ' + nf(cl.length) + ' — вставьте в Excel' : 'Не удалось скопировать', ok ? null : 'warn', 3000));
    }
  });
}
function bindTinDialog(){
  document.getElementById('tinOk').addEventListener('click', buildTinFromDialog);
  const close = () => { document.getElementById('tinOverlay').classList.remove('visible'); document.getElementById('tinError').textContent = ''; };
  document.getElementById('tinCancel').addEventListener('click', close);
  document.getElementById('tinClose').addEventListener('click', close);
}

let orthoMaxTex = 6144;
let v3Ortho = null;
const TIFF_TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8 };
async function fileBytes(file, off, len){ return new Uint8Array(await file.slice(off, off + len).arrayBuffer()); }
function tiffValues(u8, type, count, le){
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (type === 2){ let s = ''; for (let i = 0; i < count && i < u8.length; i++){ if (!u8[i]) break; s += String.fromCharCode(u8[i]); } return s; }
  if (type === 1 || type === 7) return u8.slice(0, count);
  const out = new Array(count);
  for (let i = 0; i < count; i++){
    switch (type){
      case 3: out[i] = dv.getUint16(i * 2, le); break;
      case 4: out[i] = dv.getUint32(i * 4, le); break;
      case 5: out[i] = dv.getUint32(i * 8, le) / (dv.getUint32(i * 8 + 4, le) || 1); break;
      case 6: out[i] = dv.getInt8(i); break;
      case 8: out[i] = dv.getInt16(i * 2, le); break;
      case 9: out[i] = dv.getInt32(i * 4, le); break;
      case 10: out[i] = dv.getInt32(i * 8, le) / (dv.getInt32(i * 8 + 4, le) || 1); break;
      case 11: out[i] = dv.getFloat32(i * 4, le); break;
      case 12: out[i] = dv.getFloat64(i * 8, le); break;
      case 16: case 18: out[i] = Number(dv.getBigUint64(i * 8, le)); break;
      case 17: out[i] = Number(dv.getBigInt64(i * 8, le)); break;
      default: out[i] = 0;
    }
  }
  return out;
}
async function tiffReadIfd(file, off, le, big){
  const cntLen = big ? 8 : 2, entLen = big ? 20 : 12, inl = big ? 8 : 4;
  const c = await fileBytes(file, off, cntLen);
  const cdv = new DataView(c.buffer);
  const n = big ? Number(cdv.getBigUint64(0, le)) : cdv.getUint16(0, le);
  if (!(n > 0 && n < 4096)) throw new Error('повреждён каталог TIFF');
  const buf = await fileBytes(file, off + cntLen, n * entLen + inl);
  const dv = new DataView(buf.buffer);
  const tags = new Map();
  for (let i = 0; i < n; i++){
    const p = i * entLen;
    const tag = dv.getUint16(p, le), type = dv.getUint16(p + 2, le);
    const count = big ? Number(dv.getBigUint64(p + 4, le)) : dv.getUint32(p + 4, le);
    const size = (TIFF_TYPE_SIZE[type] || 1) * count;
    const vo = p + (big ? 12 : 8);
    let raw;
    if (size <= inl) raw = buf.subarray(vo, vo + size);
    else {
      const o = big ? Number(dv.getBigUint64(vo, le)) : dv.getUint32(vo, le);
      if (size > 256e6) throw new Error('слишком большой тег TIFF');
      raw = await fileBytes(file, o, size);
    }
    tags.set(tag, tiffValues(raw, type, count, le));
  }
  const next = big ? Number(dv.getBigUint64(n * entLen, le)) : dv.getUint32(n * entLen, le);
  return { tags, next };
}
async function tiffOpen(file){
  const head = await fileBytes(file, 0, 16);
  const le = head[0] === 0x49 && head[1] === 0x49;
  if (!le && !(head[0] === 0x4D && head[1] === 0x4D)) throw new Error('это не TIFF');
  const dv = new DataView(head.buffer);
  const magic = dv.getUint16(2, le);
  const big = magic === 43;
  if (magic !== 42 && !big) throw new Error('это не TIFF');
  let off = big ? Number(dv.getBigUint64(8, le)) : dv.getUint32(4, le);
  const ifds = [], seen = new Set();
  while (off && !seen.has(off) && ifds.length < 64){
    seen.add(off);
    const ifd = await tiffReadIfd(file, off, le, big);
    ifds.push(tiffInfo(ifd.tags));
    off = ifd.next;
  }
  if (!ifds.length) throw new Error('в TIFF нет изображения');
  return { file, le, big, ifds };
}
function tiffInfo(tags){
  const g = (t, d) => tags.has(t) ? tags.get(t) : d;
  const one = (t, d) => { const v = g(t, null); if (v == null) return d; return (Array.isArray(v) || ArrayBuffer.isView(v)) ? v[0] : v; };
  return {
    w: one(256, 0), h: one(257, 0), bps: g(258, [1]), comp: one(259, 1), photo: one(262, 1), spp: one(277, 1),
    rps: one(278, 0), planar: one(284, 1), pred: one(317, 1), stripOff: g(273, null), stripCnt: g(279, null),
    tw: one(322, 0), th: one(323, 0), tileOff: g(324, null), tileCnt: g(325, null), extra: g(338, []), fmt: one(339, 1),
    jpegTables: g(347, null), cmap: g(320, null), sub: one(254, 0), maxVal: one(281, 0),
    scale: g(33550, null), tie: g(33922, null), trans: g(34264, null), geokeys: g(34735, null), nodata: g(42113, null)
  };
}
function tiffGeoAffine(info){
  let pointRaster = false, geographic = false;
  if (info.geokeys && info.geokeys.length >= 4){
    const k = info.geokeys;
    for (let i = 4; i + 3 < k.length && i < 4 + 4 * k[3]; i += 4){
      if (k[i] === 1025 && k[i + 1] === 0) pointRaster = k[i + 3] === 2;
      if (k[i] === 1024 && k[i + 1] === 0) geographic = k[i + 3] === 2;
    }
  }
  const half = pointRaster ? 0 : 0.5;
  if (info.trans && info.trans.length >= 16){
    const m = info.trans;
    return { A: m[0], B: m[1], C: m[3] + (m[0] + m[1]) * half, D: m[4], E: m[5], F: m[7] + (m[4] + m[5]) * half, geographic };
  }
  if (info.scale && info.tie && info.tie.length >= 6){
    const sx = info.scale[0], sy = info.scale[1];
    const [I, J, , X, Y] = info.tie;
    return { A: sx, B: 0, C: X + (half - I) * sx, D: 0, E: -sy, F: Y - (half - J) * sy, geographic };
  }
  return null;
}
function parseWorldFile(text){
  const v = String(text).split(/[\r\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 6).map(s => Number(s.replace(',', '.')));
  if (v.length < 6 || v.some(x => !Number.isFinite(x))) return null;
  return { A: v[0], D: v[1], B: v[2], E: v[3], C: v[4], F: v[5], geographic: false };
}
function tiffLzw(src, expected){
  const out = new Uint8Array(expected > 0 ? expected : src.length * 4);
  let op = 0;
  const prefix = new Int32Array(4096), suffix = new Uint8Array(4096), first = new Uint8Array(4096), len = new Uint16Array(4096);
  for (let i = 0; i < 256; i++){ prefix[i] = -1; suffix[i] = i; first[i] = i; len[i] = 1; }
  let next = 258, width = 9, old = -1, bitPos = 0;
  const total = src.length * 8;
  const stack = new Uint8Array(4096);
  while (bitPos + width <= total){
    const byte = bitPos >> 3, sh = bitPos & 7;
    const v = ((src[byte] << 16) | ((src[byte + 1] || 0) << 8) | (src[byte + 2] || 0)) >>> 0;
    const code = (v >>> (24 - sh - width)) & ((1 << width) - 1);
    bitPos += width;
    if (code === 257) break;
    if (code === 256){ next = 258; width = 9; old = -1; continue; }
    let c = code, sp = 0, f;
    if (code < next){
      while (c >= 0 && sp < 4096){ stack[sp++] = suffix[c]; c = prefix[c]; }
      f = stack[sp - 1];
      if (old >= 0 && next < 4096){ prefix[next] = old; suffix[next] = f; first[next] = first[old]; len[next] = len[old] + 1; next++; }
    } else if (old >= 0){
      f = first[old];
      if (next < 4096){ prefix[next] = old; suffix[next] = f; first[next] = first[old]; len[next] = len[old] + 1; next++; }
      c = next - 1;
      while (c >= 0 && sp < 4096){ stack[sp++] = suffix[c]; c = prefix[c]; }
    } else break;
    if (op + sp > out.length) break;
    while (sp > 0) out[op++] = stack[--sp];
    old = code;
    if (next + 1 >= (1 << width) && width < 12) width++;
  }
  return op === out.length ? out : out.subarray(0, op);
}
function tiffPackBits(src, expected){
  const out = new Uint8Array(expected);
  let i = 0, o = 0;
  while (i < src.length && o < expected){
    const n = (src[i++] << 24) >> 24;
    if (n >= 0){ for (let k = 0; k <= n && o < expected; k++) out[o++] = src[i++]; }
    else if (n !== -128){ const b = src[i++]; for (let k = 0; k < 1 - n && o < expected; k++) out[o++] = b; }
  }
  return out;
}
async function tiffInflate(src){
  if (typeof DecompressionStream === 'undefined') throw new Error('браузер не умеет распаковывать Deflate');
  const ds = new DecompressionStream('deflate');
  const stream = new Blob([src]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function tiffImageBlock(info, data){
  let bytes = data, type = 'image/jpeg';
  if (info.comp === 50001) type = 'image/webp';
  else {
    if (info.jpegTables && info.jpegTables.length > 4){
      const t = info.jpegTables;
      const merged = new Uint8Array(2 + (t.length - 4) + (data.length - 2));
      merged.set([0xFF, 0xD8], 0);
      merged.set(t.subarray(2, t.length - 2), 2);
      merged.set(data.subarray(2), 2 + t.length - 4);
      bytes = merged;
    }
    if (info.photo === 2){
      const adobe = new Uint8Array([0xFF, 0xEE, 0x00, 0x0E, 0x41, 0x64, 0x6F, 0x62, 0x65, 0x00, 0x64, 0x00, 0x00, 0x00, 0x00, 0x00]);
      const m = new Uint8Array(bytes.length + adobe.length);
      m.set(bytes.subarray(0, 2), 0); m.set(adobe, 2); m.set(bytes.subarray(2), 2 + adobe.length);
      bytes = m;
    }
  }
  return createImageBitmap(new Blob([bytes], { type }));
}
async function tiffRawBlock(tf, info, off, cnt, expected){
  const src = await fileBytes(tf.file, off, cnt);
  switch (info.comp){
    case 1: return src;
    case 5: return tiffLzw(src, expected);
    case 8: case 32946: return tiffInflate(src);
    case 32773: return tiffPackBits(src, expected);
    default: throw new Error('сжатие TIFF ' + info.comp + ' не поддерживается');
  }
}
function tiffUnpredict(buf, info, w, h, samples, bytesPer, le){
  if (info.pred !== 2) return;
  if (bytesPer === 1){
    for (let y = 0; y < h; y++){
      const row = y * w * samples;
      for (let i = samples; i < w * samples; i++) buf[row + i] = (buf[row + i] + buf[row + i - samples]) & 255;
    }
  } else if (bytesPer === 2){
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    for (let y = 0; y < h; y++){
      const row = y * w * samples;
      for (let i = samples; i < w * samples; i++){
        const p = (row + i) * 2;
        dv.setUint16(p, (dv.getUint16(p, le) + dv.getUint16(p - samples * 2, le)) & 65535, le);
      }
    }
  }
}
function tiffToRgba(tf, info, planes, w, h, st){
  const out = new Uint8ClampedArray(w * h * 4);
  const spp = info.spp, bits = info.bps[0] || 8, bytesPer = bits > 8 ? 2 : 1;
  const sep = planes.length > 1;
  const dvs = bytesPer === 2 ? planes.map(b => new DataView(b.buffer, b.byteOffset, b.byteLength)) : null;
  const get = (pix, s) => {
    const buf = sep ? planes[s] : planes[0];
    const idx = sep ? pix : pix * spp + s;
    if (bytesPer === 1) return idx < buf.length ? buf[idx] : 0;
    const dv = dvs[sep ? s : 0];
    if (idx * 2 + 1 >= dv.byteLength) return 0;
    const v = dv.getUint16(idx * 2, tf.le);
    if (!st.k16){
      let mx = info.maxVal > 255 ? info.maxVal : 0;
      if (!mx){ for (let q = 0; q < Math.min(dv.byteLength >> 1, 400000); q++) mx = Math.max(mx, dv.getUint16(q * 2, tf.le)); }
      st.k16 = 255 / Math.max(255, mx);
    }
    return Math.round(v * st.k16);
  };
  const alphaSample = (info.photo === 2 && spp >= 4) ? 3 : ((info.photo <= 1 && spp >= 2) ? 1 : -1);
  const nd = st.nodata;
  const n = w * h;
  if (bytesPer === 1 && !sep && info.photo === 2 && spp >= 3){
    const b0 = planes[0], lim = Math.min(n, Math.floor(b0.length / spp));
    for (let i = 0, q = 0; i < lim; i++, q += spp){
      const o = i * 4, r = b0[q], g = b0[q + 1], b = b0[q + 2];
      out[o] = r; out[o + 1] = g; out[o + 2] = b;
      out[o + 3] = (alphaSample >= 0 ? b0[q + 3] : 255);
      if (nd != null && r === nd && g === nd && b === nd) out[o + 3] = 0;
    }
    return out;
  }
  for (let i = 0; i < n; i++){
    let r, g, b, a = 255;
    if (info.photo === 2){ r = get(i, 0); g = get(i, 1); b = get(i, 2); }
    else if (info.photo === 3 && info.cmap){
      const idx = get(i, 0), m = info.cmap, N = m.length / 3;
      r = m[idx] >> 8; g = m[N + idx] >> 8; b = m[2 * N + idx] >> 8;
    } else {
      let v = get(i, 0);
      if (bits === 1) v = v ? 255 : 0;
      if (info.photo === 0) v = 255 - v;
      r = g = b = v;
    }
    if (alphaSample >= 0) a = get(i, alphaSample);
    if (nd != null && r === nd && g === nd && b === nd) a = 0;
    const o = i * 4;
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
  }
  return out;
}
async function tiffDecodeBlock(tf, info, bi, bw, bh, st){
  const offs = info.tileOff || info.stripOff, cnts = info.tileCnt || info.stripCnt;
  const blocks = info.tileOff ? Math.ceil(info.w / info.tw) * Math.ceil(info.h / info.th) : offs.length / (info.planar === 2 ? info.spp : 1);
  if (info.comp === 7 || info.comp === 50001){
    if (!cnts[bi]) return null;
    return { bitmap: await tiffImageBlock(info, await fileBytes(tf.file, offs[bi], cnts[bi])) };
  }
  const bits = info.bps[0] || 8;
  if (![1, 8, 16].includes(bits) || (bits === 1 && info.photo > 1)) throw new Error(bits + ' бит на канал не поддерживается');
  if (info.fmt === 3) throw new Error('TIFF с дробными значениями (float) — не снимок');
  if (info.photo === 6) throw new Error('несжатый YCbCr не поддерживается — сохраните TIFF в RGB');
  if (info.photo === 5) throw new Error('CMYK не поддерживается — сохраните TIFF в RGB');
  const bytesPer = bits > 8 ? 2 : 1;
  const sep = info.planar === 2 && info.spp > 1;
  const planes = [];
  for (let s = 0; s < (sep ? info.spp : 1); s++){
    const k = sep ? s * blocks + bi : bi;
    const samples = sep ? 1 : info.spp;
    const rowBytes = bits === 1 ? Math.ceil(bw * samples / 8) : bw * samples * bytesPer;
    let buf = cnts[k] ? await tiffRawBlock(tf, info, offs[k], cnts[k], rowBytes * bh) : new Uint8Array(rowBytes * bh);
    if (bits === 1){
      const u = new Uint8Array(bw * bh);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) u[y * bw + x] = (buf[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
      buf = u;
    } else tiffUnpredict(buf, info, bw, bh, samples, bytesPer, tf.le);
    planes.push(buf);
  }
  return { rgba: tiffToRgba(tf, info, planes, bw, bh, st) };
}
function makeCanvas2d(w, h){
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
async function orthoDecode(tf, info, W, H, onProgress){
  const cv = makeCanvas2d(W, H);
  const g = cv.getContext('2d');
  const sx = W / info.w, sy = H / info.h;
  const colMap = new Int32Array(info.w);
  for (let x = 0; x < info.w; x++) colMap[x] = Math.min(W - 1, Math.floor(x * sx));
  const acc = new Float64Array(W * 4), cnt = new Uint32Array(W);
  const BAND = Math.max(1, Math.min(H, Math.floor(16e6 / (W * 4))));
  let band = new Uint8ClampedArray(W * Math.min(BAND, H) * 4), bandY0 = 0, bandRows = Math.min(BAND, H);
  let cur = 0;
  const st = { k16: 0, nodata: null };
  const main = tf.ifds[0];
  if (main.nodata != null){ const v = Number(String(main.nodata).trim()); if (Number.isFinite(v)) st.nodata = Math.round(v); }
  const flushBand = () => {
    g.putImageData(new ImageData(band, W, bandRows), 0, bandY0);
    bandY0 += bandRows;
    bandRows = Math.min(BAND, H - bandY0);
    if (bandRows > 0) band = new Uint8ClampedArray(W * bandRows * 4);
  };
  const flushRow = () => {
    const o = (cur - bandY0) * W * 4;
    for (let x = 0; x < W; x++){
      const n = cnt[x], q = x * 4, sa = acc[q + 3];
      if (n && sa > 0){
        band[o + q] = acc[q] / sa; band[o + q + 1] = acc[q + 1] / sa; band[o + q + 2] = acc[q + 2] / sa; band[o + q + 3] = sa / n;
      }
    }
    acc.fill(0); cnt.fill(0);
    if (cur - bandY0 + 1 >= bandRows) flushBand();
  };
  const pushRow = (y, rgba, off) => {
    const ty = Math.min(H - 1, Math.floor(y * sy));
    while (cur < ty){ flushRow(); cur++; }
    for (let x = 0, p = off; x < info.w; x++, p += 4){
      const a = rgba[p + 3];
      const q = colMap[x] * 4;
      cnt[colMap[x]]++;
      if (!a) continue;
      acc[q] += rgba[p] * a; acc[q + 1] += rgba[p + 1] * a; acc[q + 2] += rgba[p + 2] * a; acc[q + 3] += a;
    }
  };
  let tileCv = null, tileG = null;
  const bitmapPixels = (bmp, w, h) => {
    if (!tileCv || tileCv.width !== w || tileCv.height !== h){ tileCv = makeCanvas2d(w, h); tileG = tileCv.getContext('2d', { willReadFrequently: true }); }
    tileG.clearRect(0, 0, w, h);
    tileG.drawImage(bmp, 0, 0);
    if (bmp.close) bmp.close();
    return tileG.getImageData(0, 0, w, h).data;
  };
  if (info.tileOff){
    const tw = info.tw, th = info.th;
    const nx = Math.ceil(info.w / tw), ny = Math.ceil(info.h / th);
    const rowBuf = new Uint8ClampedArray(info.w * th * 4);
    for (let j = 0; j < ny; j++){
      rowBuf.fill(0);
      for (let i = 0; i < nx; i++){
        const blk = await tiffDecodeBlock(tf, info, j * nx + i, tw, th, st);
        if (!blk) continue;
        const px = blk.bitmap ? bitmapPixels(blk.bitmap, tw, th) : blk.rgba;
        const x0 = i * tw, cw = Math.min(tw, info.w - x0);
        for (let r = 0; r < th; r++) rowBuf.set(px.subarray(r * tw * 4, (r * tw + cw) * 4), (r * info.w + x0) * 4);
      }
      const rows = Math.min(th, info.h - j * th);
      for (let r = 0; r < rows; r++) pushRow(j * th + r, rowBuf, r * info.w * 4);
      onProgress((j + 1) / ny);
      await new Promise(res => setTimeout(res, 0));
    }
  } else if (info.stripOff){
    const rps = info.rps > 0 ? Math.min(info.rps, info.h) : info.h;
    const n = Math.ceil(info.h / rps);
    for (let k = 0; k < n; k++){
      const bh = Math.min(rps, info.h - k * rps);
      const blk = await tiffDecodeBlock(tf, info, k, info.w, bh, st);
      if (blk){
        const px = blk.bitmap ? bitmapPixels(blk.bitmap, info.w, bh) : blk.rgba;
        for (let r = 0; r < bh; r++) pushRow(k * rps + r, px, r * info.w * 4);
      }
      if (k % 16 === 0){ onProgress(k / n); await new Promise(res => setTimeout(res, 0)); }
    }
  } else throw new Error('в TIFF нет данных изображения');
  while (cur < H){ flushRow(); cur++; }
  return cv;
}
function orthoUvTransform(o){
  const { A, B, C, D, E, F } = o.aff;
  const det = A * E - B * D;
  if (!det) return null;
  const ia = E / det, ib = -B / det, id = -D / det, ie = A / det;
  const og = worldOrigin || { x: 0, y: 0 };
  const dx = og.x - C, dy = og.y - F;
  const m00 = ia / o.cols, m01 = ib / o.cols, m10 = id / o.rows, m11 = ie / o.rows;
  return {
    m: new Float32Array([m00, m10, m01, m11]),
    off: new Float32Array([m00 * dx + m01 * dy + 0.5 / o.cols, m10 * dx + m11 * dy + 0.5 / o.rows])
  };
}
function orthoExtent(o){
  const { A, B, C, D, E, F } = o.aff;
  const pts = [[-0.5, -0.5], [o.cols - 0.5, -0.5], [-0.5, o.rows - 0.5], [o.cols - 0.5, o.rows - 0.5]].map(([c, r]) => [A * c + B * r + C, D * c + E * r + F]);
  return { minX: Math.min(...pts.map(p => p[0])), maxX: Math.max(...pts.map(p => p[0])), minY: Math.min(...pts.map(p => p[1])), maxY: Math.max(...pts.map(p => p[1])) };
}
function reliefExtentWorld(){
  const og = worldOrigin || { x: 0, y: 0, z: 0 };
  let box = null;
  surfaces.forEach(s => s.layers.forEach(L => {
    if (!isReliefLayer(L) || !L.bbox) return;
    const b = { minX: L.bbox.min[0] + og.x, maxX: L.bbox.max[0] + og.x, minY: L.bbox.min[1] + og.y, maxY: L.bbox.max[1] + og.y };
    if (!box) box = b; else { box.minX = Math.min(box.minX, b.minX); box.maxX = Math.max(box.maxX, b.maxX); box.minY = Math.min(box.minY, b.minY); box.maxY = Math.max(box.maxY, b.maxY); }
  }));
  return box;
}
const boxesOverlap = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
function v3UploadOrthoTexture(img){
  if (!v3.ok || !v3Ortho) return;
  const gl = v3.gl;
  if (v3Ortho.tex) gl.deleteTexture(v3Ortho.tex);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const an = gl.getExtension('EXT_texture_filter_anisotropic');
  if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  gl.bindTexture(gl.TEXTURE_2D, null);
  v3Ortho.tex = tex;
}
async function encodeOrthoImage(cv, hasAlpha){
  const toBlob = (type, q) => cv.convertToBlob ? cv.convertToBlob({ type, quality: q }) : new Promise(res => cv.toBlob(res, type, q));
  let b = await toBlob('image/webp', 0.86);
  if (!b || b.type !== 'image/webp') b = await toBlob(hasAlpha ? 'image/png' : 'image/jpeg', 0.88);
  return { bytes: new Uint8Array(await b.arrayBuffer()), mime: b.type };
}
async function importOrtho(files){
  const tif = files.find(f => /\.tiff?$/i.test(f.name));
  const wld = files.find(f => /\.(tfw|tifw|tiffw|wld)$/i.test(f.name));
  if (!tif){ showToast('Выберите файл ортофотоплана .tif / .tiff', 'warn', 4000); return false; }
  if (!analysisLayer()){
    showToast(surfaces.some(s => s.layers.some(L => L.type === 'mesh')) ? 'Назначьте рельеф в «Данных» — снимок натягивается на него' : 'Сначала загрузите каркас рельефа — снимок натягивается на него', 'warn', 4500);
    return false;
  }
  if (!v3.ok){ showToast('3D-вид недоступен — снимок не на что натянуть', 'warn', 4000); return false; }
  try {
    const res = await withBusy('Ортофотоплан «' + tif.name + '»…', async () => {
      const tf = await tiffOpen(tif);
      const main = tf.ifds[0];
      if (!(main.w > 0 && main.h > 0)) throw new Error('не удалось прочитать размер снимка');
      let aff = wld ? parseWorldFile(await wld.text()) : null;
      if (!aff) aff = tiffGeoAffine(main);
      if (!aff) throw new Error('в TIFF нет привязки — выберите вместе с ним файл привязки .tfw');
      if (aff.geographic || (Math.abs(aff.C) <= 180 && Math.abs(aff.F) <= 90 && Math.abs(aff.A) < 0.01)) throw new Error('снимок в градусах (широта/долгота) — нужен в той же проекции, что и рельеф');
      const o = { name: tif.name, cols: main.w, rows: main.h, aff: { A: aff.A, B: aff.B, C: aff.C, D: aff.D, E: aff.E, F: aff.F } };
      let note = '';
      const rel = reliefExtentWorld();
      if (rel && !boxesOverlap(orthoExtent(o), rel)){
        let fixed = false;
        for (let k = -99; k <= 99 && !fixed; k++){
          if (!k) continue;
          const t = { ...o, aff: { ...o.aff, C: o.aff.C + k * 1e6 } };
          if (boxesOverlap(orthoExtent(t), rel)){ o.aff = t.aff; fixed = true; note = 'X снимка сдвинут на ' + (k > 0 ? '+' : '') + k + ' 000 000 м (номер зоны)'; }
        }
        if (!fixed) throw new Error('снимок не попадает на рельеф — проверьте систему координат');
      }
      const gl = v3.gl;
      const maxTex = Math.min(orthoMaxTex, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096);
      const levels = tf.ifds.filter((x, i) => i === 0 || ((x.sub & 1) && !(x.sub & 4) && x.spp === main.spp && x.w > 0 && x.w < main.w));
      levels.sort((a, b) => b.w - a.w);
      let lvl = levels[0];
      levels.forEach(x => { if (Math.max(x.w, x.h) >= maxTex) lvl = x; });
      const k = Math.min(1, maxTex / Math.max(lvl.w, lvl.h));
      const W = Math.max(1, Math.round(lvl.w * k)), H = Math.max(1, Math.round(lvl.h * k));
      const cv = await orthoDecode(tf, lvl, W, H, f => setBusyText('Ортофотоплан «' + tif.name + '»… ' + Math.round(f * 100) + ' %'));
      setBusyText('Ортофотоплан: подготовка к сохранению…');
      const hasAlpha = (main.photo === 2 && main.spp >= 4) || (main.photo <= 1 && main.spp >= 2) || main.nodata != null;
      const enc = await encodeOrthoImage(cv, hasAlpha);
      o.tw = W; o.th = H; o.bytes = enc.bytes; o.mime = enc.mime;
      const px = Math.hypot(o.aff.A, o.aff.D) * o.cols / W;
      o.info = W + '×' + H + ' пикс., ' + fmtNum(px, px < 1 ? 2 : 1) + ' м/пикс.';
      return { o, cv, note };
    });
    if (!res) return false;
    if (v3Ortho && v3Ortho.tex && v3.ok) v3.gl.deleteTexture(v3Ortho.tex);
    v3Ortho = res.o;
    v3UploadOrthoTexture(res.cv);
    v3.settings.meshColorMode = 'ortho';
    renderViewUI();
    v3SceneVersion++;
    v3Render();
    syncProjectButtons();
    showToast('Ортофотоплан «' + tif.name + '»: ' + v3Ortho.info + (res.note ? ' — ' + res.note : ''), null, 6000);
    return true;
  } catch (e) {
    console.warn(e);
    showToast('Ортофотоплан не загружен: ' + (e && e.message ? e.message : e), 'warn', 8000);
    return false;
  }
}
function removeOrtho(){
  if (v3Ortho && v3Ortho.tex && v3.ok) v3.gl.deleteTexture(v3Ortho.tex);
  v3Ortho = null;
  if (v3.settings.meshColorMode === 'ortho') v3.settings.meshColorMode = 'flat';
  renderViewUI();
  v3SceneVersion++;
  v3Render();
}
async function pickOrtho(){
  const files = await pickFiles('.tif,.tiff,.tfw,.tifw,.tiffw,.wld', true);
  if (!files.length) return false;
  return importOrtho(files);
}
function orthoForProject(bins){
  if (!v3Ortho || !v3Ortho.bytes) return null;
  return { name: v3Ortho.name, cols: v3Ortho.cols, rows: v3Ortho.rows, aff: v3Ortho.aff, tw: v3Ortho.tw, th: v3Ortho.th, mime: v3Ortho.mime, info: v3Ortho.info, data: encBin(v3Ortho.bytes, bins) };
}
function orthoFromProject(p){
  if (v3Ortho && v3Ortho.tex && v3.ok) v3.gl.deleteTexture(v3Ortho.tex);
  v3Ortho = null;
  if (!p || !p.data || !v3.ok) return;
  let copy;
  try { copy = new Uint8Array(decTyped(p.data, Uint8Array)); }
  catch (e) { console.error(e); showToast('Ортофотоплан из проекта не прочитан', 'warn', 5000); return; }
  orthoRestore(p, copy);
}
async function orthoRestore(p, copy){
  try {
    const bmp = await createImageBitmap(new Blob([copy], { type: p.mime || 'image/jpeg' }));
    v3Ortho = { name: p.name, cols: p.cols, rows: p.rows, aff: p.aff, tw: p.tw, th: p.th, mime: p.mime, info: p.info, bytes: copy };
    v3UploadOrthoTexture(bmp);
    if (bmp.close) bmp.close();
    renderViewUI();
    v3SceneVersion++;
    v3Render();
  } catch (e) {
    console.error(e);
    showToast('Ортофотоплан из проекта не прочитан', 'warn', 5000);
  }
}
