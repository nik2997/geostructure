let wizardEditHoleId = null;

function wizardInputSnapshot(){
  return JSON.parse(JSON.stringify({
    wellName: wizardState.wellName,
    orientMode: wizardState.orientMode,
    surveyAngleFormat: wizardState.surveyAngleFormat,
    surveyDipSign: wizardState.surveyDipSign,
    orientManual: wizardState.orientManual,
    collar: wizardState.collar,
    survey: wizardState.survey,
    dataFormat: wizardState.dataFormat,
    dataMode: wizardState.dataMode,
    convention: wizardState.convention
  }));
}
function resetWizardForNextHole(){
  Object.assign(wizardState, {
    stepIndex: 0, maxStepVisited: 0, wellName: '',
    orientManual: { dip: '', dipDir: '' }, collar: { x: '', y: '', z: '' }, survey: [],
    surveyGrid: null, surveyCsv: null, dataGrid: null, dataGridFormat: null, dataCsv: null,
    pendingSurveyRows: null, pendingDataRows: null, pendingDataColumns: null
  });
  wizardEditHoleId = null;
}
function fillWizardFromInput(input, source, rowsFallback, wellName, collar){
  input = input || {};
  Object.assign(wizardState, {
    wellName: wellName || input.wellName || '',
    orientMode: input.orientMode || wizardState.orientMode,
    surveyAngleFormat: input.surveyAngleFormat || wizardState.surveyAngleFormat,
    surveyDipSign: input.surveyDipSign === 'minusDown' ? 'minusDown' : 'plusDown',
    orientManual: input.orientManual || { dip: '', dipDir: '' },
    collar: collar ? { x: String(collar.x), y: String(collar.y), z: String(collar.z) } : (input.collar || { x: '', y: '', z: '' }),
    survey: input.survey || [],
    dataFormat: input.dataFormat || wizardState.dataFormat,
    dataMode: 'table',
    convention: input.convention || wizardState.convention
  });
  wizardState.surveyGrid = null;
  wizardState.dataGrid = null;
  wizardState.dataGridFormat = null;
  wizardState.surveyCsv = null;
  wizardState.dataCsv = null;
  const num = (v) => String(Math.round(Number(v) * 1e6) / 1e6);
  if (source && Array.isArray(source.rows) && source.rows.length){
    wizardState.dataFormat = source.format || wizardState.dataFormat;
    const attrNames = source.attrNames || [];
    const cols = wizDataColumns();
    wizardState.pendingDataColumns = cols.concat(
      [{ key: 'Rock', label: 'Rock', kind: 'text', required: false }],
      attrNames.map(name => ({ key: name, label: name, kind: 'text', renameable: true })));
    const angKey = cols[1].key, dirKey = cols[2].key;
    wizardState.pendingDataRows = source.rows.map(r => {
      const row = { depth: num(r.depth), Rock: r.rock || '' };
      row[angKey] = num(r.a);
      row[dirKey] = num(r.b);
      attrNames.forEach(name => { row[name] = (r.attrs && r.attrs[name]) || ''; });
      return row;
    });
  } else if (rowsFallback && rowsFallback.length){
    const attrNames = Array.from(new Set(rowsFallback.flatMap(r => Object.keys(r.attrs || {})))).filter(n => n !== 'Rock');
    if (wizardState.dataFormat === 'alphabeta') wizardState.dataFormat = 'dipdir';
    wizardState.pendingDataColumns = wizDataColumns().concat(
      [{ key: 'Rock', label: 'Rock', kind: 'text', required: false }],
      attrNames.map(name => ({ key: name, label: name, kind: 'text', renameable: true })));
    wizardState.pendingDataRows = rowsFallback.map(r => {
      const row = { depth: num(r.depth), dip: num(r.dip), dipDir: num(r.dipDir), Rock: r.rock || (r.attrs && r.attrs.Rock) || '' };
      attrNames.forEach(name => { row[name] = (r.attrs && r.attrs[name]) || ''; });
      return row;
    });
  }
  wizardState.stepIndex = 0;
  wizardState.maxStepVisited = Math.max(0, getWizardSteps().length - 1);
  if (Array.isArray(wizardState.survey) && wizardState.survey.length){
    if (wizardState.orientMode === 'csv') wizardState.orientMode = 'table';
    wizardState.pendingSurveyRows = wizardState.survey.map(st => ({
      depth: num(st.depth), ang: num(wizAxisAnglesToInput(st.dip)), dir: num(st.dipDir)
    }));
  }
}
function wizardOrientFromWell(p){
  const hasSurvey = (wizardState.orientMode === 'table' || wizardState.orientMode === 'csv') &&
    ((wizardState.pendingSurveyRows && wizardState.pendingSurveyRows.length) || (wizardState.survey && wizardState.survey.length));
  const hasManual = wizardState.orientMode === 'manual' && String(wizardState.orientManual.dip ?? '').trim() !== '';
  if (hasSurvey || hasManual) return;
  const o = dsProjectOrientation(p);
  if (o.kind === 'none') return;
  wizardState.surveyAngleFormat = 'dipdir';
  wizardState.surveyDipSign = 'plusDown';
  const ang = v => { const tp = vecToTrendPlunge(v); return { dip: Math.round(tp.plunge * 100) / 100, dipDir: Math.round(tp.trend * 100) / 100 }; };
  if (o.path){
    wizardState.orientMode = 'table';
    wizardState.surveyGrid = null;
    wizardState.pendingSurveyRows = o.path.map(st => { const a = ang(st.axis); return { depth: String(st.depth), ang: String(a.dip), dir: String(a.dipDir) }; });
    wizardState.survey = o.path.map(st => { const a = ang(st.axis); return { depth: st.depth, dip: a.dip, dipDir: a.dipDir }; });
  } else {
    const a = ang(o.axis);
    wizardState.orientMode = 'manual';
    wizardState.orientManual = { dip: String(a.dip), dipDir: String(a.dipDir) };
  }
}
function openHoleWizard(holeId){
  if (holeId != null){
    const h = holes.find(x => x.id === holeId);
    if (!h) return;
    const rows = allData.filter(r => r.hole === h.id).map(r => ({ depth: r.depth, dip: r.dip, dipDir: r.dipDir, attrs: r.attrs, rock: r.attrs && r.attrs.Rock }));
    fillWizardFromInput(h.input, h.source, rows, h.name, h.collar);
    wizardEditHoleId = holeId;
    document.getElementById('wizTitle').textContent = 'Скважина «' + h.name + '» — правка';
  } else {
    if (wizardEditHoleId != null) resetWizardForNextHole();
    document.getElementById('wizTitle').textContent = 'Новая скважина';
  }
  openWizard();
}
async function wizardFillFromDsProject(){
  const files = await pickFiles('.html,.htm,.json', false);
  if (!files.length) return;
  const p = await readDsProjectFile(files[0]);
  if (!p) return;
  const collar = validCollar(p.well && p.well.collar);
  fillWizardFromInput(p.input, p.input && p.input.source, p.data.rows, p.well && p.well.name, collar);
  wizardOrientFromWell(p);
  renderWizard();
  showToast('Мастер заполнен из проекта «' + files[0].name + '»' + (collar ? '' : ' — укажите координаты устья'));
}

function addHole(h){
  let reuseKeys = null;
  if (h.replaceHoleId != null){
    const old = allData.filter(r => r.src === 'hole' && r.hole === h.replaceHoleId);
    reuseKeys = new Map();
    old.forEach(r => {
      const k = holeRowSig(r.depth, r.dip, r.dipDir);
      if (!reuseKeys.has(k)) reuseKeys.set(k, []);
      reuseKeys.get(k).push(r.key);
    });
    const ds = datasets.find(d => d.holeId === h.replaceHoleId);
    if (ds) removeDatasetKeepKeys(ds.id);
  }
  const hole = {
    id: nextHoleId++, name: h.name, collar: { x: Number(h.collar.x), y: Number(h.collar.y), z: Number(h.collar.z) },
    path: h.path && h.path.length ? h.path : null,
    axis: h.axis || null, input: h.input || null, source: h.source || null
  };
  if (!hole.path && !hole.axis){ hole.axis = { n: 0, e: 0, d: 1 }; hole.assumedVertical = true; }
  const depths = h.rows.map(r => r.depth).filter(Number.isFinite);
  const lastSurvey = hole.path ? hole.path[hole.path.length - 1].depth : 0;
  hole.maxDepth = Math.max(1, lastSurvey, ...(depths.length ? [Math.max(...depths)] : [0]));
  hole.trace = holeTracePoints(hole, hole.maxDepth, 5);
  holes.push(hole);
  if (!worldOrigin) ensureOrigin({ minX: hole.collar.x, maxX: hole.collar.x, minY: hole.collar.y, maxY: hole.collar.y, minZ: hole.collar.z - hole.maxDepth, maxZ: hole.collar.z });
  const rows = h.rows.map(r => {
    const p = holePositionAt(hole, r.depth);
    const attrs = {};
    if (r.attrs) for (const k in r.attrs) attrs[k] = cleanCell(r.attrs[k]);
    if (r.rock) attrs.Rock = cleanCell(r.rock);
    const out = { x: p.x, y: p.y, z: p.z, dip: r.dip, dipDir: r.dipDir, depth: r.depth, hole: hole.id, attrs };
    if (reuseKeys){
      const list = reuseKeys.get(holeRowSig(r.depth, r.dip, r.dipDir));
      if (list && list.length) out.key = list.shift();
    }
    return out;
  });
  if (reuseKeys){
    const gone = new Set();
    reuseKeys.forEach(list => list.forEach(k => gone.add(k)));
    if (gone.size) forgetKeysInTabs(gone);
  }
  addDataset(hole.name, 'hole', rows, { holeId: hole.id });
  if (!h.quiet) showToast('Скважина «' + hole.name + '»: ' + measLabel(rows.length) + (hole.assumedVertical ? ' (ориентация ствола не задана — принят вертикальным)' : ''));
  return hole;
}
function holeRowSig(depth, dip, dipDir){
  return [Math.round(Number(depth) * 1000), Math.round(Number(dip) * 100), Math.round(Number(dipDir) * 100)].join('|');
}

function extractProjectJson(text){
  if (!/<html[\s>]/i.test(text)) return text;
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const node = doc.getElementById('embeddedProject');
  return node ? node.textContent : text;
}
async function readDsProjectFile(file){
  let p = null;
  try { p = JSON.parse(extractProjectJson(await file.text())); }
  catch (e) { showToast('Не удалось прочитать «' + file.name + '»: это не проект Dynamic Stereonet', 'warn'); return null; }
  if (!p || p.format !== 'dynamic-stereonet-project' || !p.data || !Array.isArray(p.data.rows)){
    showToast('«' + file.name + '» — не проект Dynamic Stereonet', 'warn');
    return null;
  }
  return p;
}
async function importDsProject(file, p){
  if (p){
    const e = dsBatchEntry(file, p);
    if (dsCollarOf(e) && !document.getElementById('dsBatchOverlay').classList.contains('visible')){ importDsEntries([e]); return true; }
    if (dsBatch.length) dsbPush();
    dsBatch.push(e);
    document.getElementById('dsBatchOverlay').classList.add('visible');
    renderDsBatch();
    return false;
  }
  await openDsBatch([file]);
  return true;
}
