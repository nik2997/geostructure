const wizardOverlay = document.getElementById('wizardOverlay');
const wizStepsEl = document.getElementById('wizSteps');
const wizBody = document.getElementById('wizBody');
const wizError = document.getElementById('wizError');
const wizBackBtn = document.getElementById('wizBack');
const wizNextBtn = document.getElementById('wizNext');
const wizCancelBtn = document.getElementById('wizCancel');

const WIZ_ORIENT_MODES = {
  none:   { title: 'Без ориентации' },
  manual: { title: 'Среднее значение' },
  table:  { title: 'Ввести таблицей' },
  csv:    { title: 'Импорт данных' }
};

const wizardState = {
  stepIndex: 0,
  maxStepVisited: 0,
  wellName: '',
  orientMode: 'table',
  surveyAngleFormat: 'dipdir',
  surveyDipSign: 'plusDown',
  orientManual: { dip: '', dipDir: '' },
  collar: { x: '', y: '', z: '' },
  survey: [],
  surveyGrid: null,
  surveyCsv: null,
  dataFormat: 'dipdir',
  dataMode: 'table',
  convention: { refLine: '0', refCustom: '', betaDir: 'cw', apex: 'far' }
};

function getWizardSteps(){
  const steps = [
    { key: 'orient', label: 'Скважина' },
    { key: 'format', label: 'Формат данных' }
  ];
  if (wizardState.dataFormat === 'alphabeta') steps.push({ key: 'convention', label: 'Правила α / β' });
  steps.push({ key: 'data', label: 'Данные' });
  return steps;
}

function wizCurrentStep(){
  const steps = getWizardSteps();
  return steps[Math.min(wizardState.stepIndex, steps.length - 1)];
}

let wizardSnapshot = null;

function takeWizardSnapshot(){
  wizardSnapshot = {
    state: JSON.parse(JSON.stringify({
      wellName: wizardState.wellName,
      orientMode: wizardState.orientMode,
      surveyAngleFormat: wizardState.surveyAngleFormat,
      surveyDipSign: wizardState.surveyDipSign,
      orientManual: wizardState.orientManual,
      collar: wizardState.collar,
      survey: wizardState.survey,
      dataFormat: wizardState.dataFormat,
      dataMode: wizardState.dataMode,
      convention: wizardState.convention,
      maxStepVisited: wizardState.maxStepVisited
    })),
    surveyRows: wizardState.surveyGrid ? wizardState.surveyGrid.getRows()
      : (wizardState.pendingSurveyRows ? JSON.parse(JSON.stringify(wizardState.pendingSurveyRows)) : null),
    dataRows: wizardState.dataGrid ? wizardState.dataGrid.getRows()
      : (wizardState.pendingDataRows ? JSON.parse(JSON.stringify(wizardState.pendingDataRows)) : null),
    dataColumns: wizardState.dataGrid ? wizardState.dataGrid.columns
      : (wizardState.pendingDataColumns ? JSON.parse(JSON.stringify(wizardState.pendingDataColumns)) : null),
    dataCsv: wizardState.dataCsv,
    surveyCsv: wizardState.surveyCsv
  };
}

function restoreWizardSnapshot(){
  if (!wizardSnapshot) return;
  Object.assign(wizardState, JSON.parse(JSON.stringify(wizardSnapshot.state)));
  wizardState.dataCsv = wizardSnapshot.dataCsv;
  wizardState.surveyCsv = wizardSnapshot.surveyCsv;
  wizardState.surveyGrid = null;
  wizardState.dataGrid = null;
  wizardState.dataGridFormat = null;
  wizardState.pendingSurveyRows = wizardSnapshot.surveyRows;
  wizardState.pendingDataRows = wizardSnapshot.dataRows;
  wizardState.pendingDataColumns = wizardSnapshot.dataColumns;
}

function openWizard(){
  wizardState.stepIndex = 0;
  wizardState.maxStepVisited = Math.max(wizardState.maxStepVisited, 0);
  takeWizardSnapshot();
  wizardOverlay.classList.add('visible');
  renderWizard();
}

function cancelWizard(){
  restoreWizardSnapshot();
  closeWizard();
}

function closeWizard(){
  wizardOverlay.classList.remove('visible');
  setWizError('');
}

function setWizError(msg){
  wizError.textContent = msg || '';
}

function buildOrientStep(body){
  const nameRow = document.createElement('div');
  nameRow.className = 'wiz-inline-row';
  const nameTitle = document.createElement('div');
  nameTitle.className = 'wiz-panel-title';
  nameTitle.textContent = 'НАЗВАНИЕ СКВАЖИНЫ:';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.id = 'wizWellName';
  nameInput.value = wizardState.wellName;
  nameInput.addEventListener('input', () => { wizardState.wellName = nameInput.value; });
  nameRow.appendChild(nameTitle);
  nameRow.appendChild(nameInput);
  const dsLink = document.createElement('button');
  dsLink.type = 'button';
  dsLink.className = 'sp-link';
  dsLink.style.marginLeft = 'auto';
  dsLink.style.whiteSpace = 'nowrap';
  dsLink.textContent = 'Заполнить из проекта Dynamic Stereonet…';
  dsLink.title = 'Взять скважину из сохранённого проекта Dynamic Stereonet (HTML): инклинометрию, замеры и параметры ввода';
  dsLink.addEventListener('click', () => wizardFillFromDsProject());
  nameRow.appendChild(dsLink);
  body.appendChild(nameRow);
  body.appendChild(buildCollarRow());

  const orientTitle = document.createElement('div');
  orientTitle.className = 'wiz-panel-title';
  orientTitle.textContent = 'ИНКЛИНОМЕТРИЯ';
  body.appendChild(orientTitle);

  const cards = document.createElement('div');
  cards.className = 'wiz-cards wiz-cards-compact';
  Object.entries(WIZ_ORIENT_MODES).forEach(([key, info]) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'wiz-card' + (wizardState.orientMode === key ? ' selected' : '');
    card.dataset.mode = key;
    const titleEl = document.createElement('span'); titleEl.className = 't'; titleEl.textContent = info.title;
    card.appendChild(titleEl);
    card.addEventListener('click', () => {
      wizardState.orientMode = key;
      setWizError('');
      renderWizard();
    });
    cards.appendChild(card);
  });
  body.appendChild(cards);

  if (wizardState.orientMode && wizardState.orientMode !== 'none'){
    const zenith = wizardState.surveyAngleFormat === 'zenith';
    body.appendChild(wizRadioGroup('В КАКОМ ВИДЕ ЗАДАНЫ УГЛЫ СТВОЛА:', [
      { value: 'dipdir', label: 'Dip / Dip Direction' },
      { value: 'zenith', label: 'Зенитный угол / азимут' }
    ], wizardState.surveyAngleFormat, v => {
      wizardState.surveyAngleFormat = v;
      if (wizardState.surveyGrid) wizardState.surveyGrid.setColumnLabels(wizSurveyColumnLabels());
    }, zenith ? null : wizDipSignRow(), zenith
      ? 'Зенитный угол отсчитывается от вертикали: 0° — вертикально вниз, 90° — горизонтально.'
      : (wizardState.surveyDipSign === 'minusDown'
        ? 'Dip скважины отсчитывается от горизонта: −90° — вертикально вниз, 0° — горизонтально.'
        : 'Dip скважины отсчитывается от горизонта: 90° — вертикально вниз, 0° — горизонтально.')));
  }

  if (wizardState.orientMode === 'manual'){
    const panel = document.createElement('div');
    panel.className = 'wiz-panel';
    const title = document.createElement('div');
    title.className = 'wiz-panel-title';
    title.textContent = 'СРЕДНЕЕ НАПРАВЛЕНИЕ СТВОЛА';
    const grid = document.createElement('div');
    grid.className = 'wiz-grid2';
    const labels = wizSurveyColumnLabels();
    const zenith = wizardState.surveyAngleFormat === 'zenith';
    grid.appendChild(wizField(labels.ang, 'wizOrientDip',
      wizardState.orientManual.dip, v => { wizardState.orientManual.dip = v; }, zenith ? '-180…180' : '-90…90'));
    grid.appendChild(wizField(labels.dir, 'wizOrientDipDir',
      wizardState.orientManual.dipDir, v => { wizardState.orientManual.dipDir = v; }, '0…360'));
    const note = document.createElement('div');
    note.className = 'wiz-note';
    note.textContent = zenith
      ? 'Вертикальная скважина — зенитный угол 0°, азимут в этом случае не нужен.'
      : (wizardState.surveyDipSign === 'minusDown'
        ? 'Вертикальная скважина — Dip = −90°, азимут в этом случае не нужен.'
        : 'Вертикальная скважина — Dip = 90°, азимут в этом случае не нужен.');
    panel.appendChild(title); panel.appendChild(grid); panel.appendChild(note);
    body.appendChild(panel);
  }

  if (wizardState.orientMode === 'table'){
    const panel = document.createElement('div');
    panel.className = 'wiz-panel wiz-panel-grow';
    const title = document.createElement('div');
    title.className = 'wiz-panel-title';
    title.textContent = 'ЗАМЕРЫ ИНКЛИНОМЕТРИИ';
    panel.appendChild(title);
    if (!wizardState.surveyGrid){
      wizardState.surveyGrid = createDataGrid({
        columns: wizSurveyColumns(),
        fixedLayout: true,
        minRows: 6,
        rows: wizardState.pendingSurveyRows || undefined,
        onChange: () => setWizError('')
      });
      wizardState.pendingSurveyRows = null;
    }
    panel.appendChild(wizardState.surveyGrid.element);
    body.appendChild(panel);
  }

  if (wizardState.orientMode === 'csv'){
    body.appendChild(buildSurveyCsvPanel());
  }

}

function wizSurveyColumnLabels(){
  const zenith = wizardState.surveyAngleFormat === 'zenith';
  return {
    depth: 'Глубина, м',
    ang: zenith ? 'Зенитный угол, °' : 'Dip скважины (от горизонта), °',
    dir: zenith ? 'Азимут, °' : 'Dip Direction скважины, °'
  };
}

function wizSurveyColumns(){
  const labels = wizSurveyColumnLabels();
  return [
    { key: 'depth', label: labels.depth, kind: 'number', min: 0, fixed: true, width: 150 },
    { key: 'ang',   label: labels.ang,   kind: 'number', min: -180, max: 180, fixed: true, width: 250 },
    { key: 'dir',   label: labels.dir,   kind: 'number', min: -360, max: 360, wrap: true, fixed: true, width: 250 }
  ];
}

function wizSurveyRowToAxisAngles(row){
  const a = wizInputToAxisAngles(row.ang, row.dir);
  return { depth: row.depth, dip: a.dip, dipDir: a.dipDir };
}

function wizInputToAxisAngles(ang, dir){
  let dipDir = Number(dir) || 0;
  let dip;
  if (wizardState.surveyAngleFormat === 'zenith'){
    let z = Number(ang);
    if (z < 0){ z = -z; dipDir += 180; }
    dip = 90 - z;
  } else {
    dip = wizardState.surveyDipSign === 'minusDown' ? -Number(ang) : Number(ang);
  }
  return { dip: clamp(dip, -90, 90), dipDir: ((dipDir % 360) + 360) % 360 };
}

function wizAxisAnglesToInput(dip){
  if (wizardState.surveyAngleFormat === 'zenith') return 90 - dip;
  return wizardState.surveyDipSign === 'minusDown' ? -dip : dip;
}

function wizDipSignRow(){
  const row = document.createElement('div');
  row.className = 'wiz-inline-row wiz-sign-row';
  const title = document.createElement('div');
  title.className = 'wiz-panel-title';
  title.textContent = 'ЗНАК УГЛА:';
  requestAnimationFrame(() => {
    const panel = row.parentElement;
    const head = panel && panel.querySelector('.wiz-inline-row:not(.wiz-sign-row) .wiz-panel-title');
    if (head) title.style.minWidth = head.getBoundingClientRect().width + 'px';
  });
  row.appendChild(title);
  const choices = document.createElement('div');
  choices.className = 'wiz-choice-row';
  [['plusDown', '+ вниз, − вверх'], ['minusDown', '− вниз, + вверх']].forEach(([value, label]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wiz-choice' + (wizardState.surveyDipSign === value ? ' selected' : '');
    btn.textContent = label;
    btn.addEventListener('click', () => { wizardState.surveyDipSign = value; setWizError(''); renderWizard(); });
    choices.appendChild(btn);
  });
  row.appendChild(choices);
  return row;
}

function wizCollarValue(){
  const c = wizardState.collar || {};
  const raw = ['x', 'y', 'z'].map(k => String(c[k] ?? '').trim());
  if (raw.every(v => v === '')) return null;
  const nums = raw.map(v => Number(v.replace(/\s/g, '').replace(',', '.')));
  if (raw.some(v => v === '') || nums.some(v => !Number.isFinite(v))) return undefined;
  return { x: nums[0], y: nums[1], z: nums[2] };
}
function parseNumberList(text){
  const src = String(text || '').trim();
  if (!src) return [];
  let parts = src.split(/[\t;\r\n]+/).map(x => x.trim()).filter(Boolean);
  if (parts.length < 2) parts = src.split(/\s+/).filter(Boolean);
  if (parts.length < 2 && /,\s/.test(src)) parts = src.split(/,\s+/);
  const nums = parts.map(x => Number(x.replace(/\s/g, '').replace(',', '.')));
  return nums.length && nums.every(Number.isFinite) ? nums : [];
}
function validCollar(c){
  return c && ['x', 'y', 'z'].every(k => Number.isFinite(Number(c[k]))) ? { x: Number(c.x), y: Number(c.y), z: Number(c.z) } : null;
}
function buildCollarRow(){
  if (!wizardState.collar) wizardState.collar = { x: '', y: '', z: '' };
  const row = document.createElement('div');
  row.className = 'wiz-inline-row wiz-collar-row';
  const title = document.createElement('div');
  title.className = 'wiz-panel-title';
  title.textContent = 'КООРДИНАТЫ УСТЬЯ:';
  row.appendChild(title);
  const fields = document.createElement('div');
  fields.className = 'wiz-collar-fields';
  const keys = ['x', 'y', 'z'];
  [['x', 'X (Easting)'], ['y', 'Y (Northing)'], ['z', 'Z (Elevation)']].forEach(([k, ph]) => {
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.id = 'wizCollar' + k.toUpperCase();
    input.placeholder = ph;
    input.title = ph + ' — можно вставить сразу X, Y, Z, скопированные из Excel';
    input.value = wizardState.collar[k] ?? '';
    input.addEventListener('input', () => { wizardState.collar[k] = input.value; setWizError(''); });
    input.addEventListener('paste', e => {
      const nums = parseNumberList((e.clipboardData || window.clipboardData).getData('text'));
      if (nums.length < 2) return;
      e.preventDefault();
      const start = keys.indexOf(k);
      nums.slice(0, 3 - start).forEach((v, i) => { wizardState.collar[keys[start + i]] = String(v); });
      keys.forEach(kk => { const el = document.getElementById('wizCollar' + kk.toUpperCase()); if (el) el.value = wizardState.collar[kk] ?? ''; });
      setWizError('');
    });
    fields.appendChild(input);
  });
  row.appendChild(fields);
  const note = document.createElement('div');
  note.className = 'wiz-note';
  note.textContent = 'обязательно';
  row.appendChild(note);
  return row;
}

function wizField(labelText, id, value, onInput, placeholder){
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const label = document.createElement('label');
  label.setAttribute('for', id);
  label.textContent = labelText;
  const input = document.createElement('input');
  input.type = 'number';
  input.id = id;
  input.value = value ?? '';
  if (placeholder) input.placeholder = placeholder;
  input.addEventListener('input', () => { onInput(input.value); setWizError(''); });
  wrap.appendChild(label);
  wrap.appendChild(input);
  return wrap;
}

function wizSelect(labelText, id, options, selectedIdx, onChange){
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const label = document.createElement('label');
  label.setAttribute('for', id);
  label.textContent = labelText;
  const sel = document.createElement('select');
  sel.id = id;
  options.forEach((name, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = name;
    if (i === selectedIdx) o.selected = true;
    sel.appendChild(o);
  });
  sel.addEventListener('change', () => { onChange(Number(sel.value)); setWizError(''); });
  wrap.appendChild(label);
  wrap.appendChild(sel);
  return wrap;
}

function wizFileField(labelText, currentName, onFile){
  const field = document.createElement('div');
  field.className = 'field';

  const label = document.createElement('label');
  label.textContent = labelText;
  field.appendChild(label);

  const row = document.createElement('div');
  row.className = 'file-row';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.csv,.xlsx,.xlsm,.xls,text/csv,text/plain';
  input.className = 'file-input-hidden';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'file-btn';
  button.textContent = 'Выбрать файл';
  const name = document.createElement('span');
  name.className = 'file-name';
  name.textContent = currentName || 'Файл не выбран';

  button.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    name.textContent = file.name;
    onFile(file);
  });

  row.appendChild(input);
  row.appendChild(button);
  row.appendChild(name);
  field.appendChild(row);
  return field;
}

function buildSurveyCsvPanel(){
  const panel = document.createElement('div');
  panel.className = 'wiz-panel';
  const title = document.createElement('div');
  title.className = 'wiz-panel-title';
  title.textContent = 'ФАЙЛ ИНКЛИНОМЕТРИИ';
  panel.appendChild(title);

  panel.appendChild(wizFileField('Файл с замерами (XLSX, XLS, CSV)',
    wizardState.surveyCsv && wizardState.surveyCsv.fileName, async (file) => {
    try {
      const src = await readTableFile(file);
      const startSheet = firstSheetWithData(src.sheets);
      wizardState.surveyCsv = Object.assign(src, {
        fileName: file.name,
        sheetIndex: startSheet,
        headerRow: guessHeaderRow(src.sheets[startSheet].rows),
        idx: null,
        attrs: new Set()
      });
      autoDetectSurveyColumns();
      setWizError('');
      renderWizard();
    } catch (e) {
      wizardState.surveyCsv = null;
      setWizError(e.message || 'Не удалось прочитать файл.');
      renderWizard();
    }
  }));

  const src = wizardState.surveyCsv;
  if (src){
    const headers = tableHeaders(src);
    const rows = tableMatrix(src);
    const pick = document.createElement('div');
    pick.className = 'wiz-grid2';
    if (src.sheets.length > 1){
      pick.appendChild(wizSelect('Лист книги', 'wizSurvSheet', src.sheets.map(s => s.name), src.sheetIndex, v => {
        src.sheetIndex = v;
        src.headerRow = guessHeaderRow(tableMatrix(src));
        autoDetectSurveyColumns();
        renderWizard();
      }));
    }
    const preview = rows.slice(0, 12).map((r, i) =>
      (i + 1) + ':  ' + r.slice(0, 6).map(v => String(v).slice(0, 14)).join(' | '));
    pick.appendChild(wizSelect('Строка с названиями столбцов', 'wizSurvHeaderRow', preview,
      Math.min(src.headerRow, preview.length - 1), v => {
        src.headerRow = v;
        autoDetectSurveyColumns();
        renderWizard();
      }));
    panel.appendChild(pick);

    const zen = wizardState.surveyAngleFormat === 'zenith';
    const grid = document.createElement('div');
    grid.className = 'wiz-grid2';
    const pickSurvey = (key, v) => {
      src.idx[key] = v;
      const scroll = wizBody.scrollTop;
      renderWizard();
      wizBody.scrollTop = scroll;
    };
    grid.appendChild(wizSelect('Столбец «Глубина»', 'wizSurvDepth', headers, src.idx.depth,
      v => pickSurvey('depth', v)));
    grid.appendChild(wizSelect(zen ? 'Столбец «Зенитный угол»' : 'Столбец «Dip скважины»',
      'wizSurvDip', headers, src.idx.dip, v => pickSurvey('dip', v)));
    grid.appendChild(wizSelect(zen ? 'Столбец «Азимут»' : 'Столбец «Dip Direction скважины»',
      'wizSurvDir', headers, src.idx.dipDir, v => pickSurvey('dipDir', v)));
    panel.appendChild(grid);

    const note = document.createElement('div');
    note.className = 'wiz-note';
    fillRowCountNote(note, tableDataRows(src).length, countUnreadableRows(src, ['depth', 'dip', 'dipDir'], false),
      ' (нет глубины или углов)');
    panel.appendChild(note);
  }
  return panel;
}

function countUnreadableRows(src, keys, checkAngle){
  const cell = (row, i) => String(row[i] == null ? '' : row[i]).trim();
  let bad = 0;
  tableDataRows(src).forEach(row => {
    const v = keys.map(k => parseFloat(toNumericString(cell(row, src.idx[k]))));
    if (!v.every(Number.isFinite)) bad++;
    else if (checkAngle && (v[0] < 0 || v[1] < 0 || v[1] > 90)) bad++;
  });
  return bad;
}
function fillRowCountNote(note, total, bad, reason){
  note.textContent = 'Строк с данными: ' + total;
  if (!bad) return;
  const warn = document.createElement('span');
  warn.className = 'wiz-warn';
  warn.textContent = ' · не будут загружены: ' + bad + reason;
  note.appendChild(warn);
}

function autoDetectSurveyColumns(){
  const src = wizardState.surveyCsv;
  const headers = tableHeaders(src).map(h => h.toLowerCase());
  const n = headers.length;
  let depth = findHeader(headers, HDR_DEPTH, []);
  if (depth < 0) depth = freeColumn(n, 0, []);
  let dipDir = findHeader(headers, new RegExp(HDR_DIPDIR.source + '|trend'), [depth]);
  let dip = headers.findIndex((h, i) => i !== depth && i !== dipDir
    && /zenith|зенит|incl|инклин|наклон|plunge|dip|угол/.test(h) && !HDR_DIPDIR.test(h));
  if (dip < 0) dip = freeColumn(n, 1, [depth, dipDir]);
  if (dipDir < 0) dipDir = freeColumn(n, 2, [depth, dip]);
  src.idx = { depth, dip, dipDir };
}

function readWizardSurvey(){
  if (wizardState.orientMode === 'table'){
    if (!wizardState.surveyGrid) return { ok: false, message: 'Введите замеры инклинометрии.' };
    const { rows, rejected } = wizardState.surveyGrid.getValidRows();
    if (rejected.length){
      return { ok: false, message: 'Ошибка в строке ' + rejected[0].line + ' — ' + rejected[0].reason };
    }
    if (rows.length < 1) return { ok: false, message: 'Нужен хотя бы один замер.' };
    return { ok: true, survey: rows.map(wizSurveyRowToAxisAngles) };
  }
  const src = wizardState.surveyCsv;
  if (!src) return { ok: false, message: 'Выберите файл инклинометрии.' };
  const survey = [];
  const cell = (row, i) => String(row[i] == null ? '' : row[i]).trim();
  tableDataRows(src).forEach(row => {
    const depth = parseFloat(toNumericString(cell(row, src.idx.depth)));
    const ang = parseFloat(toNumericString(cell(row, src.idx.dip)));
    const dir = parseFloat(toNumericString(cell(row, src.idx.dipDir)));
    if (!Number.isFinite(depth) || !Number.isFinite(ang) || !Number.isFinite(dir)) return;
    const conv = wizSurveyRowToAxisAngles({ depth, ang, dir });
    survey.push({ depth: conv.depth, dip: conv.dip, dipDir: ((conv.dipDir % 360) + 360) % 360 });
  });
  if (!survey.length) return { ok: false, message: 'Не удалось прочитать ни одного замера — проверьте выбор столбцов.' };
  return { ok: true, survey };
}

function buildFormatStep(body){
  const cards = document.createElement('div');
  cards.className = 'wiz-cards';
  const modes = [
    { key: 'dipdir', title: 'Dip / Dip Direction',
      desc: 'Истинные значения (телевьюер или обработанные данные)' },
    { key: 'alphabeta', title: 'α / β',
      desc: 'Замеры по ориентированному керну' }
  ];
  modes.forEach(m => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'wiz-card' + (wizardState.dataFormat === m.key ? ' selected' : '');
    const t = document.createElement('span'); t.className = 't'; t.textContent = m.title;
    const d = document.createElement('span'); d.className = 'd'; d.textContent = m.desc;
    card.appendChild(t); card.appendChild(d);
    card.addEventListener('click', () => {
      switchDataFormat(m.key);
      setWizError('');
      renderWizard();
    });
    cards.appendChild(card);
  });
  body.appendChild(cards);

  if (wizardState.dataFormat === 'alphabeta' && wizardState.orientMode === 'none'){
    const warn = document.createElement('div');
    warn.className = 'wiz-panel';
    warn.style.borderColor = '#d9534f';
    const txt = document.createElement('div');
    txt.className = 'wiz-note';
    txt.style.color = '#b3261e';
    txt.textContent = 'Для пересчёта α/β нужна ориентация ствола. Вернитесь на шаг «Скважина» и задайте её.';
    warn.appendChild(txt);
    body.appendChild(warn);
  }
}

function renderWizardSteps(){
  const steps = getWizardSteps();
  wizStepsEl.innerHTML = '';
  steps.forEach((step, i) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'wiz-step' + (i === wizardState.stepIndex ? ' current' : '');
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(i + 1);
    const label = document.createElement('span');
    label.textContent = step.label;
    el.appendChild(num);
    el.appendChild(label);
    if (i === wizBrokenStepIndex) el.classList.add('broken');
    if (i <= wizardState.maxStepVisited && i !== wizardState.stepIndex){
      el.classList.add('done');
      el.addEventListener('click', () => { goToWizardStep(i); });
    }
    wizStepsEl.appendChild(el);
  });
}

function renderWizard(){
  const steps = getWizardSteps();
  if (wizardState.stepIndex >= steps.length) wizardState.stepIndex = steps.length - 1;
  renderWizardSteps();
  wizBody.innerHTML = '';
  wizBody.classList.remove('centered');
  const step = wizCurrentStep();
  if (step.key === 'orient') buildOrientStep(wizBody);
  else if (step.key === 'format'){ wizBody.classList.add('centered'); buildFormatStep(wizBody); }
  else if (step.key === 'convention') buildConventionStep(wizBody);
  else if (step.key === 'data') buildDataStep(wizBody);
  else {
    const stub = document.createElement('div');
    stub.className = 'wiz-panel';
    const note = document.createElement('div');
    note.className = 'wiz-note';
    note.textContent = 'Шаг «' + step.label + '» — в разработке.';
    stub.appendChild(note);
    wizBody.appendChild(stub);
  }
  wizBackBtn.disabled = wizardState.stepIndex === 0;
  wizNextBtn.textContent = (wizardState.stepIndex === steps.length - 1) ? (wizardEditHoleId != null ? 'Сохранить скважину' : 'Добавить скважину') : 'Далее';
}

function validateWizardStepByKey(key){
  const step = { key };
  if (step.key === 'orient'){
    if (!wizardState.orientMode) return 'Выберите, как задать ориентацию скважины.';
    if (wizardState.orientMode === 'manual'){
      const zenith = wizardState.surveyAngleFormat === 'zenith';
      const labels = wizSurveyColumnLabels();
      const angName = zenith ? 'зенитный угол скважины' : 'Dip скважины';
      const dirName = zenith ? 'азимут скважины' : 'Dip Direction скважины';
      const angMin = zenith ? -180 : -90;
      const angMax = zenith ? 180 : 90;
      const raw = Number(String(wizardState.orientManual.dip).replace(',', '.'));
      const dirRaw = String(wizardState.orientManual.dipDir).trim();
      if (!Number.isFinite(raw) || String(wizardState.orientManual.dip).trim() === '')
        return 'Укажите ' + angName + '.';
      if (raw < angMin || raw > angMax)
        return 'Значение «' + labels.ang + '» должно быть в диапазоне ' + angMin + '…' + angMax + '°.';
      const isVertical = zenith ? (raw === 0 || Math.abs(raw) === 180) : Math.abs(raw) === 90;
      if (!isVertical){
        const dir = Number(dirRaw.replace(',', '.'));
        if (dirRaw === '' || !Number.isFinite(dir)) return 'Укажите ' + dirName + '.';
      }
    }
    if (wizardState.orientMode === 'table' || wizardState.orientMode === 'csv'){
      const res = readWizardSurvey();
      if (!res.ok) return res.message;
      wizardState.survey = res.survey;
    }
    if (!wizCollarValue())
      return 'Укажите координаты устья X, Y, Z — без них скважину не поставить в 3D.';
    return null;
  }
  if (step.key === 'convention'){
    if (wizardState.convention.refLine === 'custom'){
      const raw = String(wizardState.convention.refCustom).trim();
      const v = Number(raw.replace(',', '.'));
      if (raw === '' || !Number.isFinite(v)) return 'Укажите угол опорной линии.';
      if (v < 0 || v > 360) return 'Угол опорной линии должен быть в диапазоне 0…360°.';
    }
    return null;
  }
  if (step.key === 'format'){
    if (!wizardState.dataFormat) return 'Выберите формат данных.';
    if (wizardState.dataFormat === 'alphabeta' && wizardState.orientMode === 'none')
      return 'Для α/β нужна ориентация ствола — задайте её на шаге «Скважина».';
    return null;
  }
  if (step.key === 'data'){
    const res = readWizardData();
    return res.ok ? null : res.message;
  }
  return null;
}

function findBrokenWizardStep(targetIndex){
  const steps = getWizardSteps();
  for (let i = 0; i < Math.min(targetIndex, steps.length); i++){
    const err = validateWizardStepByKey(steps[i].key);
    if (err) return { index: i, message: err, label: steps[i].label };
  }
  return null;
}

let wizBrokenStepIndex = -1;

function goToWizardStep(target){
  if (target <= wizardState.stepIndex){
    wizBrokenStepIndex = -1;
    wizardState.stepIndex = target;
    setWizError('');
    renderWizard();
    return true;
  }
  const broken = findBrokenWizardStep(target);
  if (broken){
    wizBrokenStepIndex = broken.index;
    setWizError('Шаг «' + broken.label + '»: ' + broken.message);
    renderWizard();
    return false;
  }
  wizBrokenStepIndex = -1;
  wizardState.stepIndex = target;
  wizardState.maxStepVisited = Math.max(wizardState.maxStepVisited, target);
  setWizError('');
  renderWizard();
  return true;
}

function wizGoNext(){
  const steps = getWizardSteps();
  const last = steps.length - 1;
  if (wizardState.stepIndex < last){
    goToWizardStep(wizardState.stepIndex + 1);
    return;
  }
  const broken = findBrokenWizardStep(steps.length);
  if (broken){
    wizBrokenStepIndex = broken.index;
    setWizError('Шаг «' + broken.label + '»: ' + broken.message);
    renderWizard();
    return;
  }
  wizBrokenStepIndex = -1;
  setWizError('');
  finishWizard();
}

wizNextBtn.addEventListener('click', wizGoNext);
wizBackBtn.addEventListener('click', () => {
  if (wizardState.stepIndex === 0) return;
  wizardState.stepIndex--;
  setWizError('');
  renderWizard();
});
wizCancelBtn.addEventListener('click', cancelWizard);
document.getElementById('wizClose').addEventListener('click', cancelWizard);
document.addEventListener('keydown', (e) => {
  if (!wizardOverlay.classList.contains('visible')) return;
  if (e.key === 'Escape'){
    const el = document.activeElement;
    if (isEditableTarget(el) && wizardOverlay.contains(el)){ el.blur(); return; }
    cancelWizard();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY' || ['z','Z','y','Y'].includes(e.key))) e.preventDefault();
});

const WIZ_BETA_DEMO = 60;

function wizRefLineDegrees(){
  const c = wizardState.convention;
  if (c.refLine === 'custom'){
    const v = Number(String(c.refCustom).replace(',', '.'));
    return Number.isFinite(v) ? ((v % 360) + 360) % 360 : 0;
  }
  return Number(c.refLine);
}

function conventionForMath(c){
  let ref = 0;
  if (c.refLine === 'custom'){
    const v = Number(String(c.refCustom).replace(',', '.'));
    ref = Number.isFinite(v) ? ((v % 360) + 360) % 360 : 0;
  } else ref = Number(c.refLine) || 0;
  return { refLineDeg: ref, betaClockwise: c.betaDir !== 'ccw', apexFar: c.apex !== 'near' };
}
function wizConventionForMath(){
  return conventionForMath(wizardState.convention);
}

function buildAlphaSvg(){
  const apexFar = wizardState.convention.apex !== 'near';
  const farColor = apexFar ? '#b3261e' : '#8b908a';
  const nearColor = apexFar ? '#8b908a' : '#b3261e';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 260 150');
  svg.setAttribute('class', 'wiz-svg');
  svg.innerHTML = `
    <defs>
      <marker id="wizAxisArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
        <path d="M0,0 L8,4 L0,8 z" fill="#0f6b70"/>
      </marker>
    </defs>

    <rect x="78" y="44" width="104" height="68" rx="3" fill="#ececeb" stroke="#9aa096"/>
    <line x1="70" y1="78" x2="206" y2="78" stroke="#8b908a" stroke-dasharray="5 4"/>
    <line x1="198" y1="24" x2="226" y2="24" stroke="#0f6b70" stroke-width="1.4" marker-end="url(#wizAxisArrow)"/>
    <text x="58" y="27" font-size="8.5" fill="#6f726d">${'ось керна (вниз по стволу)'}</text>

    <line x1="89.5" y1="112" x2="170.5" y2="44" stroke="#1d1d1b" stroke-width="2"/>

    <path d="M 158 78 A 28 28 0 0 0 151.6 60.5" fill="none" stroke="#0f6b70" stroke-width="1.5"/>
    <text x="159" y="70" font-size="12" font-weight="700" fill="#0f6b70">α</text>

    <circle cx="170.5" cy="44" r="4.5" fill="${farColor}"/>
    <text x="184" y="47" font-size="8.5" fill="${farColor}">${'дальний апекс'}</text>
    <circle cx="89.5" cy="112" r="4.5" fill="${nearColor}"/>
    <text x="6" y="115" font-size="8.5" fill="${nearColor}">${'ближний апекс'}</text>

    <text x="92" y="136" font-size="8.5" fill="#6f726d">${'след трещины на керне'}</text>
  `;
  return svg;
}

function buildBetaSvg(){
  const refDeg = wizRefLineDegrees();
  const cw = wizardState.convention.betaDir !== 'ccw';
  const apexFar = wizardState.convention.apex !== 'near';
  const cx = 72, cy = 66, R = 46;
  const pt = (deg, r) => {
    const a = deg2rad(deg - 90);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const betaDeg = refDeg + (cw ? WIZ_BETA_DEMO : -WIZ_BETA_DEMO);
  const [rx, ry] = pt(refDeg, R);
  const [ax, ay] = pt(betaDeg, R);
  const [tx, ty] = pt(0, R);
  const arcR = 30;
  const [a1x, a1y] = pt(refDeg, arcR);
  const [a2x, a2y] = pt(betaDeg, arcR);
  const sweep = cw ? 1 : 0;
  const [lx, ly] = pt(refDeg + (cw ? WIZ_BETA_DEMO / 2 : -WIZ_BETA_DEMO / 2), arcR + 13);
  const apexLabel = apexFar ? 'апекс (дальний)' : 'апекс (ближний)';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 260 152');
  svg.setAttribute('class', 'wiz-svg');
  svg.innerHTML = `
    <defs>
      <marker id="wizArrow2" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
        <path d="M0,0 L7,3.5 L0,7 z" fill="#0f6b70"/>
      </marker>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="#f2f2ef" stroke="#b9beb6"/>
    <line x1="${cx}" y1="${cy}" x2="${tx}" y2="${ty}" stroke="#8b908a" stroke-dasharray="4 3"/>
    <text x="${cx - 26}" y="${cy - R - 8}" font-size="9" fill="#6f726d">${'верх керна'}</text>
    <line x1="${cx}" y1="${cy}" x2="${rx}" y2="${ry}" stroke="#1d1d1b" stroke-width="2"/>
    <path d="M ${a1x} ${a1y} A ${arcR} ${arcR} 0 0 ${sweep} ${a2x} ${a2y}"
          fill="none" stroke="#0f6b70" stroke-width="1.6" marker-end="url(#wizArrow2)"/>
    <text x="${lx - 6}" y="${ly + 4}" font-size="12" font-weight="700" fill="#0f6b70">β</text>
    <circle cx="${ax}" cy="${ay}" r="4.5" fill="#b3261e"/>
    <line x1="136" y1="52" x2="150" y2="52" stroke="#1d1d1b" stroke-width="2"/>
    <text x="155" y="55" font-size="8" fill="#1d1d1b">${'линия ориентирования'}</text>
    <circle cx="143" cy="72" r="4" fill="#b3261e"/>
    <text x="155" y="75" font-size="8" fill="#b3261e">${apexLabel}</text>
    <text x="${cx - 44}" y="134" font-size="8.5" fill="#6f726d">${'взгляд вниз по стволу'}</text>
  `;
  return svg;
}

function wizRadioGroup(title, options, current, onPick, extra, hint){
  const panel = document.createElement('div');
  panel.className = 'wiz-panel';
  const inline = title.endsWith(':');
  const head = document.createElement('div');
  head.className = inline ? 'wiz-inline-row' : '';
  const t = document.createElement('div');
  t.className = 'wiz-panel-title';
  t.textContent = title;
  if (inline) head.appendChild(t); else panel.appendChild(t);
  const row = document.createElement('div');
  row.className = 'wiz-choice-row';
  options.forEach(opt => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wiz-choice' + (current === opt.value ? ' selected' : '');
    btn.textContent = opt.label;
    btn.addEventListener('click', () => { onPick(opt.value); setWizError(''); renderWizard(); });
    row.appendChild(btn);
  });
  if (inline){ head.appendChild(row); panel.appendChild(head); }
  else panel.appendChild(row);
  if (extra) panel.appendChild(extra);
  if (hint){
    const h = document.createElement('div');
    h.className = 'wiz-note';
    h.textContent = hint;
    panel.appendChild(h);
  }
  return panel;
}

function buildConventionStep(body){
  const c = wizardState.convention;

  const intro = document.createElement('div');
  intro.className = 'wiz-panel-title';
  intro.textContent = 'СВЕРЬТЕСЬ С ПОРЯДКОМ ОПРЕДЕЛЕНИЯ УГЛОВ И ПАСПОРТОМ КЕРНООРИЕНТАТОРА';
  body.appendChild(intro);

  const makeBox = (svg, caption) => {
    const box = document.createElement('div');
    box.className = 'wiz-svg-box';
    box.appendChild(svg);
    const cap = document.createElement('div');
    cap.className = 'wiz-svg-cap';
    cap.textContent = caption;
    box.appendChild(cap);
    return box;
  };
  const schemes = document.createElement('div');
  schemes.className = 'wiz-svg-row';
  schemes.appendChild(makeBox(buildAlphaSvg(),
    'α — острый угол между осью керна и следом трещины'));
  schemes.appendChild(makeBox(buildBetaSvg(),
    'β — угол от линии ориентирования до апекса, взгляд по ходу бурения'));
  body.appendChild(schemes);

  const refPanel = wizRadioGroup('ГДЕ ПРОЧЕРЧЕНА ЛИНИЯ ОРИЕНТИРОВАНИЯ', [
    { value: '0', label: 'По верху керна (0°)' },
    { value: '180', label: 'По низу керна (180°)' },
    { value: 'custom', label: 'Другой угол' }
  ], c.refLine, v => { c.refLine = v; });
  if (c.refLine === 'custom'){
    const row = refPanel.querySelector('.wiz-choice-row');
    const inline = document.createElement('input');
    inline.type = 'number';
    inline.id = 'wizRefCustom';
    inline.className = 'wiz-inline-input';
    inline.value = c.refCustom;
    inline.placeholder = '0…360';
    inline.addEventListener('input', () => { c.refCustom = inline.value; setWizError(''); renderBetaSvgOnly(); });
    row.appendChild(inline);
    const hint = document.createElement('div');
    hint.className = 'wiz-note';
    hint.textContent = 'Угол от верха керна, ° (по часовой, глядя вниз по стволу).';
    refPanel.appendChild(hint);
  }
  body.appendChild(refPanel);

  const pairRow = document.createElement('div');
  pairRow.className = 'wiz-pair-row';
  pairRow.appendChild(wizRadioGroup('В КАКУЮ СТОРОНУ ОТСЧИТЫВАЕТСЯ β', [
    { value: 'cw', label: 'По часовой стрелке' },
    { value: 'ccw', label: 'Против часовой' }
  ], c.betaDir, v => { c.betaDir = v; }, null, 'Как правило — по часовой стрелке.'));

  pairRow.appendChild(wizRadioGroup('ДО КАКОГО АПЕКСА ЭЛЛИПСА', [
    { value: 'far', label: 'До дальнего от устья' },
    { value: 'near', label: 'До ближнего к устью' }
  ], c.apex, v => { c.apex = v; }, null, 'Как правило — до дальнего от устья.'));
  body.appendChild(pairRow);
}

function renderBetaSvgOnly(){
  const box = wizBody.querySelectorAll('.wiz-svg-box')[1];
  if (!box) return;
  const old = box.querySelector('svg');
  if (old) box.replaceChild(buildBetaSvg(), old);
}

function wizDataColumns(){
  if (wizardState.dataFormat === 'alphabeta'){
    return [
      { key: 'depth', label: 'Глубина, м',  kind: 'number', min: 0, fixed: true },
      { key: 'alpha', label: 'Alpha (α), °', kind: 'number', min: 0, max: 90, fixed: true },
      { key: 'beta',  label: 'Beta (β), °',  kind: 'number', min: 0, max: 360, wrap: true, fixed: true }
    ];
  }
  return [
    { key: 'depth',  label: 'Глубина, м',   kind: 'number', min: 0, fixed: true },
    { key: 'dip',    label: 'Dip, °',       kind: 'number', min: 0, max: 90, fixed: true },
    { key: 'dipDir', label: 'Dip Dir, °',   kind: 'number', min: 0, max: 360, wrap: true, fixed: true }
  ];
}

function convertDataTableToCurrentFormat(oldColumns, oldRows){
  const fixedNow = wizDataColumns();
  const keep = (oldColumns || []).filter(c => !c.fixed);
  const columns = fixedNow.concat(keep.map(c => ({ ...c })));
  const keys = ['depth'].concat(keep.map(c => c.key));
  const rows = (oldRows || []).map(r => {
    const out = {};
    keys.forEach(k => { out[k] = r[k] == null ? '' : r[k]; });
    return out;
  });
  return { columns, rows };
}

function dataColumnsMatchFormat(columns){
  if (!columns || !columns.length) return false;
  const need = wizDataColumns().map(c => c.key);
  return need.every(k => columns.some(c => c.key === k));
}

function switchDataFormat(newFormat){
  if (wizardState.dataFormat === newFormat) return;
  let cols = null, rows = null;
  if (wizardState.dataGrid){
    cols = wizardState.dataGrid.columns;
    rows = wizardState.dataGrid.getRows();
  } else if (wizardState.pendingDataColumns && wizardState.pendingDataColumns.length){
    cols = wizardState.pendingDataColumns;
    rows = wizardState.pendingDataRows || [];
  }
  wizardState.dataFormat = newFormat;
  if (cols){
    const conv = convertDataTableToCurrentFormat(cols, rows);
    wizardState.pendingDataColumns = conv.columns;
    wizardState.pendingDataRows = conv.rows;
    wizardState.dataGrid = null;
    wizardState.dataGridFormat = null;
  }
  if (wizardState.dataCsv) autoDetectDataColumns(newFormat === 'alphabeta');
}

function buildDataStep(body){
  const cards = document.createElement('div');
  cards.className = 'wiz-cards';
  const modes = [
    { key: 'table', title: 'Ввести таблицей',
      desc: 'Вручную или вставкой из Excel' },
    { key: 'csv', title: 'Импорт данных', desc: 'Файл XLSX, XLS или CSV с замерами' }
  ];
  modes.forEach(m => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'wiz-card' + (wizardState.dataMode === m.key ? ' selected' : '');
    const t = document.createElement('span'); t.className = 't'; t.textContent = m.title;
    const d = document.createElement('span'); d.className = 'd'; d.textContent = m.desc;
    card.appendChild(t); card.appendChild(d);
    card.addEventListener('click', () => { wizardState.dataMode = m.key; setWizError(''); renderWizard(); });
    cards.appendChild(card);
  });
  body.appendChild(cards);

  if (wizardState.dataMode === 'table') body.appendChild(buildDataTablePanel());
  else if (wizardState.dataMode === 'csv') body.appendChild(buildDataCsvPanel());
}

function buildDataTablePanel(){
  const panel = document.createElement('div');
  panel.className = 'wiz-panel wiz-panel-grow';
  const title = document.createElement('div');
  title.className = 'wiz-panel-title';
  title.textContent = wizardState.dataFormat === 'alphabeta' ? 'ЗАМЕРЫ ПО КЕРНУ (α / β)' : 'ТРЕЩИНЫ';
  panel.appendChild(title);

  if (!wizardState.dataGrid || wizardState.dataGridFormat !== wizardState.dataFormat){
    let restoredCols = wizardState.pendingDataColumns;
    let restoredRows = wizardState.pendingDataRows;
    if (restoredCols && restoredCols.length && !dataColumnsMatchFormat(restoredCols)){
      const conv = convertDataTableToCurrentFormat(restoredCols, restoredRows);
      restoredCols = conv.columns;
      restoredRows = conv.rows;
    }
    wizardState.dataGrid = createDataGrid({
      columns: restoredCols && restoredCols.length ? restoredCols : wizDataColumns().concat([
        { key: 'Rock', label: 'Rock', kind: 'text', required: false }
      ]),
      allowCustomColumns: true,
      minRows: 8,
      rows: restoredRows || undefined,
      onChange: () => setWizError('')
    });
    wizardState.pendingDataRows = null;
    wizardState.pendingDataColumns = null;
    wizardState.dataGridFormat = wizardState.dataFormat;
  }
  panel.appendChild(wizardState.dataGrid.element);
  const note = document.createElement('div');
  note.className = 'wiz-note';
  note.textContent = 'Rock и свои столбцы (кнопка «+ столбец»: CONF, TYPE и т.п.) станут атрибутами замеров — по ним можно фильтровать и красить точки.';
  panel.appendChild(note);
  return panel;
}

function buildDataCsvPanel(){
  const panel = document.createElement('div');
  panel.className = 'wiz-panel';
  const title = document.createElement('div');
  title.className = 'wiz-panel-title';
  title.textContent = 'ФАЙЛ С ДАННЫМИ';
  panel.appendChild(title);

  panel.appendChild(wizFileField('Файл с замерами (XLSX, XLS, CSV)',
    wizardState.dataCsv && wizardState.dataCsv.fileName, async (file) => {
    try {
      const src = await readTableFile(file);
      const isAB = wizardState.dataFormat === 'alphabeta';
      const startSheet = firstSheetWithData(src.sheets);
      wizardState.dataCsv = Object.assign(src, {
        fileName: file.name,
        sheetIndex: startSheet,
        headerRow: guessHeaderRow(src.sheets[startSheet].rows),
        idx: null,
        attrs: new Set()
      });
      autoDetectDataColumns(isAB);
      setWizError('');
      renderWizard();
    } catch (e) {
      wizardState.dataCsv = null;
      setWizError(e.message || 'Не удалось прочитать файл.');
      renderWizard();
    }
  }));

  const src = wizardState.dataCsv;
  if (!src) return panel;

  const isAB = wizardState.dataFormat === 'alphabeta';
  const headers = tableHeaders(src);
  const rows = tableMatrix(src);

  const pick = document.createElement('div');
  pick.className = 'wiz-grid2';
  if (src.sheets.length > 1){
    pick.appendChild(wizSelect('Лист книги', 'wizDataSheet', src.sheets.map(s => s.name), src.sheetIndex, v => {
      src.sheetIndex = v;
      src.headerRow = guessHeaderRow(tableMatrix(src));
      autoDetectDataColumns(isAB);
      renderWizard();
    }));
  }
  const preview = rows.slice(0, 12).map((r, i) =>
    (i + 1) + ':  ' + r.slice(0, 6).map(v => String(v).slice(0, 14)).join(' | '));
  pick.appendChild(wizSelect('Строка с названиями столбцов', 'wizHeaderRow', preview, Math.min(src.headerRow, preview.length - 1), v => {
    src.headerRow = v;
    autoDetectDataColumns(isAB);
    renderWizard();
  }));
  panel.appendChild(pick);

  const grid = document.createElement('div');
  grid.className = 'wiz-grid2';
  const pickColumn = (key, v) => {
    src.idx[key] = v;
    if (v >= 0) src.attrs.delete(v);
    const scroll = wizBody.scrollTop;
    renderWizard();
    wizBody.scrollTop = scroll;
  };
  grid.appendChild(wizSelect('Столбец «Глубина»', 'wizDataDepth', headers, src.idx.depth,
    v => pickColumn('depth', v)));
  grid.appendChild(wizSelect(isAB ? 'Столбец «Alpha (α)»' : 'Столбец «Dip»', 'wizDataA', headers, src.idx.a,
    v => pickColumn('a', v)));
  grid.appendChild(wizSelect(isAB ? 'Столбец «Beta (β)»' : 'Столбец «Dip Direction»', 'wizDataB', headers, src.idx.b,
    v => pickColumn('b', v)));
  grid.appendChild(wizSelect('Столбец «Rock» (необязательно)', 'wizDataRock',
    ['— нет —'].concat(headers), src.idx.rock + 1, v => pickColumn('rock', v - 1)));
  panel.appendChild(grid);

  const attrTitle = document.createElement('div');
  attrTitle.className = 'wiz-panel-title';
  attrTitle.textContent = 'ДОПОЛНИТЕЛЬНЫЕ АТРИБУТЫ (ФИЛЬТРЫ И ОКРАСКА)';
  panel.appendChild(attrTitle);
  const attrBox = document.createElement('div');
  attrBox.className = 'wiz-attr-box';
  const used = new Set([src.idx.depth, src.idx.a, src.idx.b, src.idx.rock]);
  let shown = 0;
  headers.forEach((h, i) => {
    if (used.has(i)) return;
    shown++;
    const label = document.createElement('label');
    label.className = 'wiz-attr';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = src.attrs.has(i);
    cb.addEventListener('change', () => {
      if (cb.checked) src.attrs.add(i); else src.attrs.delete(i);
    });
    const span = document.createElement('span');
    span.textContent = h;
    label.appendChild(cb);
    label.appendChild(span);
    attrBox.appendChild(label);
  });
  if (!shown){
    const none = document.createElement('div');
    none.className = 'wiz-note';
    none.textContent = 'Других столбцов в файле нет.';
    attrBox.appendChild(none);
  }
  panel.appendChild(attrBox);

  const note = document.createElement('div');
  note.className = 'wiz-note';
  fillRowCountNote(note, tableDataRows(src).length, countUnreadableRows(src, ['depth', 'a', 'b'], true),
    ' (нет глубины или углов, либо угол вне 0…90°)');
  panel.appendChild(note);
  return panel;
}

function autoDetectDataColumns(isAB){
  const src = wizardState.dataCsv;
  const headers = tableHeaders(src).map(h => h.toLowerCase());
  const n = headers.length;
  let depth = findHeader(headers, HDR_DEPTH, []);
  if (depth < 0) depth = freeColumn(n, 0, []);
  let a, b;
  if (isAB){
    a = findHeader(headers, /alpha|альфа|α/, [depth]);
    b = findHeader(headers, /beta|бета|β/, [depth, a]);
  } else {
    b = findHeader(headers, new RegExp(HDR_DIPDIR.source + '|direction'), [depth]);
    a = headers.findIndex((h, i) => i !== depth && i !== b && /dip|паден|угол/.test(h) && !HDR_DIPDIR.test(h) && !/direction/.test(h));
  }
  if (a < 0) a = freeColumn(n, 1, [depth, b]);
  if (b < 0) b = freeColumn(n, 2, [depth, a]);
  const rock = findHeader(headers, /rock|lith|литол|порода/, [depth, a, b]);
  src.idx = { depth, a, b, rock };
  src.attrs = new Set();
}

function readWizardData(){
  const isAB = wizardState.dataFormat === 'alphabeta';
  const axisAt = makeWizardAxisResolver();
  if (isAB && !axisAt) return { ok: false, message: 'Не задана ориентация ствола — вернитесь на шаг «Скважина».' };
  const conv = wizConventionForMath();

  let raw = [];
  let attrNames = [];
  let hasRock = false;

  if (wizardState.dataMode === 'table'){
    if (!wizardState.dataGrid) return { ok: false, message: 'Введите данные по трещинам.' };
    const { rows, rejected } = wizardState.dataGrid.getValidRows();
    if (rejected.length) return { ok: false, message: 'Строка ' + rejected[0].line + ': ' + rejected[0].reason };
    if (!rows.length) return { ok: false, message: 'Таблица пуста — введите хотя бы одну трещину.' };
    const rockCol = wizardState.dataGrid.columns.find(c => /^(rock|порода|литология)$/i.test(c.key));
    const rockKey = rockCol ? rockCol.key : null;
    const fixed = new Set(wizDataColumns().map(c => c.key));
    if (rockKey) fixed.add(rockKey);
    attrNames = wizardState.dataGrid.columns.map(c => c.key).filter(k => !fixed.has(k));
    hasRock = !!rockKey && rows.some(r => String(r[rockKey] || '').trim() !== '');
    raw = rows.map((r, i) => ({
      depth: r.depth,
      a: isAB ? r.alpha : r.dip,
      b: isAB ? r.beta : r.dipDir,
      rock: rockKey ? String(r[rockKey] || '').trim() : '',
      attrs: Object.fromEntries(attrNames.map(n => [n, String(r[n] ?? '').trim()])),
      key: i + 1
    }));
  } else if (wizardState.dataMode === 'csv'){
    const src = wizardState.dataCsv;
    if (!src) return { ok: false, message: 'Выберите файл с данными.' };
    if (src.idx.depth === src.idx.a || src.idx.depth === src.idx.b || src.idx.a === src.idx.b)
      return { ok: false, message: 'Столбцы глубины и углов должны быть разными.' };
    const headers = tableHeaders(src);
    attrNames = Array.from(src.attrs).map(i => headers[i]);
    hasRock = src.idx.rock >= 0;
    const cell = (row, i) => String(row[i] == null ? '' : row[i]).trim();
    tableDataRows(src).forEach((row, i) => {
      const depth = parseFloat(toNumericString(cell(row, src.idx.depth)));
      const a = parseFloat(toNumericString(cell(row, src.idx.a)));
      const bb = parseFloat(toNumericString(cell(row, src.idx.b)));
      if (!Number.isFinite(depth) || !Number.isFinite(a) || !Number.isFinite(bb)) return;
      if (depth < 0) return;
      const attrs = {};
      Array.from(src.attrs).forEach(idx => { attrs[headers[idx]] = cell(row, idx); });
      raw.push({
        depth, a, b: bb,
        rock: src.idx.rock >= 0 ? cell(row, src.idx.rock) : '',
        attrs, key: i + 1
      });
    });
    if (!raw.length) return { ok: false, message: 'Не удалось прочитать ни одной строки — проверьте выбор столбцов.' };
  } else {
    return { ok: false, message: 'Выберите способ ввода данных.' };
  }

  const rows = [];
  let skipped = 0;
  raw.forEach(r => {
    let dip, dipDir;
    if (isAB){
      if (r.a < 0 || r.a > 90){ skipped++; return; }
      const axis = axisAt(r.depth);
      const res = alphaBetaToPlane(r.a, r.b, axis, conv);
      dip = res.dip; dipDir = res.dipDir;
    } else {
      if (r.a < 0 || r.a > 90){ skipped++; return; }
      dip = r.a;
      dipDir = ((r.b % 360) + 360) % 360;
    }
    rows.push({ dip, dipDir, depth: r.depth, rock: r.rock, attrs: r.attrs, key: r.key });
  });
  if (!rows.length) return { ok: false, message: 'После проверки не осталось ни одной валидной строки.' };
  rows.sort((x, y) => x.depth - y.depth);
  return {
    ok: true, rows, hasRock, skipped,
    attributeDefs: attrNames.map(n => ({ idx: -1, name: n })),
    source: { format: wizardState.dataFormat, attrNames, rows: raw }
  };
}

function wizManualAxisAngles(){
  const raw = Number(String(wizardState.orientManual.dip).replace(',', '.'));
  if (!Number.isFinite(raw)) return null;
  const dipDir = Number(String(wizardState.orientManual.dipDir).replace(',', '.')) || 0;
  return wizInputToAxisAngles(raw, dipDir);
}

function makeWizardAxisResolver(){
  if (wizardState.orientMode === 'manual'){
    const a = wizManualAxisAngles();
    if (!a) return null;
    const axis = wellAxisVector(a.dip, a.dipDir);
    return () => axis;
  }
  if (wizardState.orientMode === 'csv' || wizardState.orientMode === 'table'){
    const path = buildSurveyPath(wizardState.survey || []);
    if (!path.length) return null;
    return (depth) => wellAxisAtDepth(path, depth);
  }
  return null;
}

function finishWizard(){
  const res = readWizardData();
  if (!res.ok){ setWizError(res.message); return; }
  const collar = wizCollarValue();
  if (!collar){ setWizError('Укажите координаты устья.'); return; }
  const path = (wizardState.orientMode === 'csv' || wizardState.orientMode === 'table')
    ? buildSurveyPath(wizardState.survey || []) : null;
  let axis = null;
  if (wizardState.orientMode === 'manual'){
    const a = wizManualAxisAngles();
    if (a) axis = wellAxisVector(a.dip, a.dipDir);
  }
  const input = wizardInputSnapshot();
  const editId = wizardEditHoleId;
  closeWizard();
  addHole({
    name: wizardState.wellName.trim() || ('Скважина ' + (holes.length + 1)),
    collar, path: path && path.length ? path : null, axis,
    rows: res.rows, input, source: res.source, replaceHoleId: editId
  });
  resetWizardForNextHole();
}
