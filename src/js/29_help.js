const HELP_HTML = `
<h3>О программе</h3>
<p><b>Stereonet 3D</b> — анализ трещиноватости массива в 3D и на стереограмме одновременно. Замеры картирования и скважин стоят на своих местах на модели карьера; что выделено на диаграмме — видно в 3D, и наоборот: можно найти, где в массиве проходит система, и собрать замеры одного участка борта.</p>
<ol>
<li><b>Импорт</b> — каркасы (DXF), картирование (Excel / CSV), скважины (.dips8), ортофото.</li>
<li>Откройте скважину, набор или группу — замеры появятся на диаграмме с контуром плотности.</li>
<li>Выделяйте обводкой на диаграмме или в 3D, фильтруйте по полям, собирайте группы, сравнивайте на двух диаграммах.</li>
<li>Оценивайте кинематику: плоское скольжение, клин, опрокидывание — по заданному откосу или по рельефу у каждой точки.</li>
<li>Сохраните проект — один HTML-файл со всеми данными, открывается в браузере без интернета.</li>
</ol>
<p>Нашли ошибку или есть идея — кнопка с конвертом справа вверху: текст и скриншоты уйдут автору. Язык интерфейса (RU / EN) — рядом с названием программы, полный экран — справа вверху.</p>
<h3>Загрузка</h3>
<ul>
<li><b>Каркасы</b> — DXF (DWG сохраните как DXF): готовые поверхности или точки и линии съёмки — поверхность построится сама. Первый каркас — рельеф: по нему откосы для кинематики и ортофото; другой — кнопкой «рельеф» в его строке.</li>
<li><b>Картирование</b> — X, Y, Z, Dip, Dip Direction (или простирание). Остальные столбцы — поля для фильтров и окраски.</li>
<li><b>Скважины</b> — .dips8: каждая траверса — скважина с устьем и инклинометрией. Недостающие устья — из Excel «Скважина, X, Y, Z».</li>
<li><b>Ортофото</b> — GeoTIFF или TIFF + .tfw (Рельеф ▾).</li>
</ul>
<h3>Выделение и группы</h3>
<ul>
<li><b>«Выборка»</b> — текущее выделение, одно на всю программу (синим в 3D и на диаграммах).</li>
<li>Обводка на диаграмме: <b>Ctrl</b> — добавить, <b>Shift</b> — убрать. <b>Ctrl+щелчок</b> по строке списка или устью — элемент целиком в «Выборку»; отмечено два и больше — «Сравнить».</li>
<li><b>Группа</b> — постоянный набор точек: «+ В группу» / «− Из группы».</li>
<li><b>Фильтры</b> скважины или набора действуют везде: отсечённые замеры не видны в 3D и не попадают в группы.</li>
<li>Легенда: щелчок — выделить точки значения, двойной — скрыть / показать, двойной по заголовку — все сразу.</li>
<li><b>Alt+щелчок</b> по глазу — скрыть все остальные.</li>
</ul>
<h3>3D</h3>
<ul>
<li>Масштаб — колесо или обе кнопки мыши вместе; двойной щелчок мимо точек — центр вращения.</li>
<li>Щелчок по скважине — открыть её; двойной щелчок по точке — открыть её группу.</li>
<li><b>Отметка Z</b> — срез по высоте для 3D и всех диаграмм.</li>
</ul>
<h3>Диаграмма</h3>
<ul>
<li><b>Контур плотности</b>: «Сглаженный», «Фишер» или «Шмидт». «Авто» делает максимум красным — удобно для картинки; для сравнения выборок задайте диапазон «от — до».</li>
<li><b>Две диаграммы</b>: щёлкните по диаграмме, затем по элементу в списке. <b>Цепочка</b> — обводка выделяет ту же область на обеих; <b>●</b> / <b>Σ</b> — показать / учесть в контуре выделенное на соседней. Контур общий: один цвет — одна плотность.</li>
<li><b>Окно по Z / по глубине</b> — на диаграмме только замеры в окне; ▶ — проход сверху вниз, красный кружок — записать его в GIF или видео.</li>
<li><b>Терцаги</b> — поправка за ориентацию скважины или откоса; меняет только контур.</li>
</ul>
<h3>Сохранение и экспорт</h3>
<ul>
<li><b>Проект</b> — один HTML: приложение и данные. Открывается в любом браузере, без интернета.</li>
<li>PNG, копия картинкой, Excel, <b>.dips8</b> — замеры элемента с фильтром, оставляющим ровно точки диаграммы.</li>
<li>Диаграммы можно вынести <b>в отдельное окно</b> (на второй монитор) — кнопка вверху разделителя 3D / диаграмма.</li>
</ul>
<h3>Клавиши</h3>
<ul>
<li><b>Пробел</b> — «Выборка» / назад к элементу. <b>Esc</b> — по очереди: окно настроек, подсветка, выделение, закрыть элемент.</li>
<li><b>1–4</b> — Вращать / Лассо / Рамка / Линейка; <b>F</b> — показать элемент; <b>D N S E W</b> — виды сверху и по сторонам света.</li>
<li><b>Ctrl+A</b> — все точки элемента, <b>I</b> — обратить, <b>Ctrl+Z / Ctrl+Y</b> — отмена / возврат выделения; <b>↑ ↓</b> в списке — соседний элемент, <b>F2</b> — переименовать.</li>
</ul>
<details class="help-more"><summary>Подробности</summary>
<h3>Построение поверхности</h3>
<ul>
<li>3DFACE, POLYFACE, MESH берутся как есть. По точкам и линиям съёмки строится поверхность: бровки и подошвы — обязательные рёбра, поперёк уступа треугольники не идут.</li>
<li>Если линии нельзя согласовать одной поверхностью (пересечения с разными отметками), выводится отчёт со списком мест; поверхность там идёт по средней отметке.</li>
</ul>
<h3>Скважины .dips8</h3>
<ul>
<li>Замеры по керну (α/β) или телевьюеру; .dips9 пересохраните как .dips8.</li>
<li>Экспорт: скважина — своя траверса с устьем и инклинометрией; картирование — с X/Y/Z; системы — столбец Set. Если условие диаграммы фильтром не записать — столбец «Диаграмма» и фильтр «Диаграмма == 1».</li>
</ul>
<h3>Контур плотности</h3>
<ul>
<li>«Сглаженный» — ядро Фишера, ширина сглаживания — ползунком насыщенности; шкала «% замеров» — во сколько раз плотнее равномерного распределения.</li>
<li>«Фишер» — то же ядро с явным окном подсчёта (по умолчанию 1 %), шкала — % замеров в окне. «Шмидт» — доля замеров в круге той же площади.</li>
<li>С окном по Z цвет считается от самого плотного положения окна — сравним по всей глубине. Окно по глубине (From–To) — только для одной скважины.</li>
</ul>
<h3>Кинематика</h3>
<ul>
<li>Зоны на диаграмме — по среднему откосу, если 80 % откосов в пределах 20° от среднего; точки на разных бортах — зон нет (выделите один борт).</li>
<li>Откос с рельефа берётся, только если крутые грани занимают заданную долю рельефа рядом; у точек без откоса в панели — причина.</li>
<li>Клин — пары замеров ближе заданного радиуса в 3D, угол между плоскостями не меньше 20°. Главный показатель — доля критичных пар.</li>
<li>Терцаги: у скважин — по оси ствола на глубине замера, у картирования — по откосу.</li>
</ul>
</details>`;
const DROP_MSG = 'Отпустите файлы: DXF — каркас, CSV/XLSX — точки, проекты DS и .dips8 — скважины, HTML — проект';
function setAttrRaw(el, name, v){ el.__i18nSetAttr = true; el.setAttribute(name, v); el.__i18nSetAttr = false; }
function syncLangUI(){
  document.documentElement.lang = LANG;
  const b = document.getElementById('langBtn');
  if (b){
    b.textContent = LANG === 'en' ? 'EN' : 'RU';
    setAttrRaw(b, 'title', LANG === 'en' ? 'Interface language: English. Click — Русский' : 'Язык интерфейса: русский. Щелчок — English');
    setAttrRaw(b, 'aria-label', LANG === 'en' ? 'Language' : 'Язык');
  }
  document.body.style.setProperty('--drop-msg', JSON.stringify(tr(DROP_MSG)));
}
function refreshAfterLang(){
  const run = fn => { try { fn(); } catch (e) {} };
  run(() => setTheme(themeMode, false));
  ['renderDataList', 'renderGroupsPanel', 'renderFiltersUI', 'renderLegendUI', 'renderAnalysisForFocus', 'renderViewUI', 'renderZChip',
   'renderWindowCol', 'renderV3Legend', 'updateEmptyState', 'renderSplitBtns', 'updateContourIcon', 'syncContourPop', 'syncFsBtn'].forEach(n => { if (typeof window[n] === 'function') run(window[n]); });
  run(() => { if (panes.length) visiblePanes().forEach(p => { p.badges._sig = null; }); });
  run(() => { if (panes.length) renderAllPanes(); });
  run(() => { if (v3.ok){ v3SceneVersion++; v3Render(); } });
  run(() => { if (document.getElementById('helpOverlay').classList.contains('visible')) openHelp(); });
  run(() => syncHeaderColumns());
  run(() => scheduleCircleRefit());
}
function setLang(l){
  if (l !== 'ru' && l !== 'en') return;
  if (l === LANG) { syncLangUI(); return; }
  LANG = l;
  try { localStorage.setItem('s3d.lang', l); } catch (e) {}
  const docs = [document];
  try { const d = diagDoc(); if (d) docs.push(d); } catch (e) {}
  if (l === 'en') docs.forEach(d => i18nTree(d.documentElement));
  else docs.forEach(d => i18nRestore(d.documentElement));
  syncLangUI();
  refreshAfterLang();
}
function syncFsBtn(){
  const b = document.getElementById('fsBtn');
  if (!b) return;
  const on = !!document.fullscreenElement;
  b.classList.toggle('on', on);
  b.title = on ? 'Выйти из полноэкранного режима (Esc)' : 'На весь экран';
  b.hidden = !document.fullscreenEnabled;
}
function toggleFullscreen(){
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => showToast('Браузер не разрешил полноэкранный режим', 'warn'));
  } catch (e) {}
}
function initLangAndFullscreen(){
  document.getElementById('langBtn').addEventListener('click', () => setLang(LANG === 'en' ? 'ru' : 'en'));
  document.getElementById('fsBtn').addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => { syncFsBtn(); setTimeout(() => { try { syncHeaderColumns(); } catch (e) {} }, 60); });
  syncFsBtn();
  syncLangUI();
}

const FEEDBACK_URL = 'https://feedback.geostructure.app/';
const FB_MAX_BYTES = 3.6 * 1024 * 1024;
let fbFiles = [];
function fbBytes(){ return fbFiles.reduce((a, f) => a + f.size, 0); }
function fbStatus(txt, kind){
  const el = document.getElementById('fbStatus');
  el.textContent = txt || '';
  el.className = 'fb-status' + (kind ? ' ' + kind : '');
}
function fbDataUrlSize(d){ return Math.round((d.length - d.indexOf(',') - 1) * 3 / 4); }
function fbReadFile(file){
  return new Promise(res => {
    const rd = new FileReader();
    rd.onerror = () => res(null);
    rd.onload = () => {
      const url = rd.result;
      if (!/^image\//.test(file.type) || /svg/.test(file.type)){ res({ name: file.name || 'file', type: file.type || 'application/octet-stream', data: url, size: fbDataUrlSize(url) }); return; }
      const img = new Image();
      img.onerror = () => res({ name: file.name, type: file.type, data: url, size: fbDataUrlSize(url) });
      img.onload = () => {
        const k = Math.min(1, 1920 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        const d = c.toDataURL('image/jpeg', 0.86);
        const base = (file.name || 'screenshot').replace(/\.[^.]+$/, '');
        res({ name: base + '.jpg', type: 'image/jpeg', data: d, size: fbDataUrlSize(d), thumb: d });
      };
      img.src = url;
    };
    rd.readAsDataURL(file);
  });
}
async function fbAddFiles(list){
  for (const f of list){
    if (fbFiles.length >= 6){ fbStatus('Не больше 6 вложений.', 'err'); break; }
    const r = await fbReadFile(f);
    if (!r) continue;
    if (fbBytes() + r.size > FB_MAX_BYTES){ fbStatus('Вложения слишком большие (до ~3,5 МБ вместе).', 'err'); continue; }
    fbFiles.push(r);
  }
  fbRenderFiles();
}
function fbRenderFiles(){
  const host = document.getElementById('fbFiles');
  host.innerHTML = '';
  fbFiles.forEach((f, i) => {
    const box = makeEl('div', 'fb-file');
    if (f.thumb){ const im = document.createElement('img'); im.src = f.thumb; box.appendChild(im); }
    else box.appendChild(makeEl('div', 'fb-ico', (f.name.split('.').pop() || 'файл').toUpperCase().slice(0, 5)));
    const nm = makeEl('div', 'fb-name', f.name); nm.title = f.name; box.appendChild(nm);
    const x = makeEl('button', 'fb-x', '\u00D7'); x.type = 'button'; x.title = 'Убрать';
    x.addEventListener('click', () => { fbFiles.splice(i, 1); fbRenderFiles(); });
    box.appendChild(x);
    host.appendChild(box);
  });
}
function fbMeta(){
  const v = (document.getElementById('appVersion') || {}).textContent || '';
  const lines = [
    'Версия: ' + v,
    'Адрес: ' + (location.protocol === 'file:' ? 'локальный файл' : location.host + location.pathname),
    'Браузер: ' + navigator.userAgent,
    'Экран: ' + screen.width + '×' + screen.height + ', окно ' + innerWidth + '×' + innerHeight + ', масштаб ' + (devicePixelRatio || 1),
    'Замеров: ' + (typeof allData !== 'undefined' ? allData.length : 0) + ', наборов и скважин: ' + (typeof datasets !== 'undefined' ? datasets.length : 0),
    'Тема: ' + (document.body.className.match(/theme-\w+/) || ['светлая'])[0]
  ];
  return lines.join('\n');
}
function fbDiagramSnapshot(){
  try {
    if (!allData.length || !panes.length) return null;
    const c = buildSnapshotCanvas();
    if (!c || !c.width) return null;
    const k = Math.min(1, 1600 / Math.max(c.width, c.height));
    let out = c;
    if (k < 1){ out = document.createElement('canvas'); out.width = Math.round(c.width * k); out.height = Math.round(c.height * k); out.getContext('2d').drawImage(c, 0, 0, out.width, out.height); }
    const d = out.toDataURL('image/jpeg', 0.85);
    return { name: 'diagram.jpg', type: 'image/jpeg', data: d, size: fbDataUrlSize(d) };
  } catch (e) { return null; }
}
function openFeedback(){
  fbStatus('');
  document.getElementById('fbSend').disabled = false;
  document.getElementById('fbSnap').checked = !!allData.length;
  document.getElementById('fbSnap').parentElement.hidden = !allData.length;
  document.getElementById('feedbackOverlay').classList.add('visible');
  setTimeout(() => document.getElementById('fbText').focus(), 30);
}
function closeFeedback(){ document.getElementById('feedbackOverlay').classList.remove('visible'); }
async function sendFeedback(){
  const text = document.getElementById('fbText').value.trim();
  const contact = document.getElementById('fbContact').value.trim();
  if (text.length < 3){ fbStatus('Напишите хотя бы пару слов.', 'err'); document.getElementById('fbText').focus(); return; }
  if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)){ fbStatus('Похоже, в почте ошибка.', 'err'); return; }
  const btn = document.getElementById('fbSend');
  btn.disabled = true;
  fbStatus('Отправляю…');
  const files = fbFiles.slice();
  if (document.getElementById('fbSnap').checked){
    const snap = fbDiagramSnapshot();
    if (snap && fbBytes() + snap.size <= FB_MAX_BYTES) files.push(snap);
  }
  const body = { text, contact, hp: document.getElementById('fbHp').value, meta: fbMeta(),
    files: files.map(f => ({ name: f.name, type: f.type, data: f.data.slice(f.data.indexOf(',') + 1) })) };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 30000);
    const r = await fetch(FEEDBACK_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body), signal: ctl.signal });
    clearTimeout(t);
    let ok = r.ok;
    try { const j = await r.json(); ok = ok && j.ok; } catch (e) {}
    if (!ok) throw new Error('HTTP ' + r.status);
    fbStatus('Спасибо! Сообщение отправлено.', 'ok');
    document.getElementById('fbText').value = '';
    fbFiles = []; fbRenderFiles();
    setTimeout(() => { if (document.getElementById('fbStatus').classList.contains('ok')) closeFeedback(); }, 1600);
  } catch (e) {
    fbStatus('Не удалось отправить — нет связи с сервером. Текст сохранён, попробуйте ещё раз позже.', 'err');
  } finally { btn.disabled = false; }
}
function initFeedback(){
  const ov = document.getElementById('feedbackOverlay');
  document.getElementById('feedbackBtn').addEventListener('click', openFeedback);
  document.getElementById('fbClose').addEventListener('click', closeFeedback);
  document.getElementById('fbCancel').addEventListener('click', closeFeedback);
  document.getElementById('fbSend').addEventListener('click', sendFeedback);
  ov.addEventListener('click', e => { if (e.target === ov) closeFeedback(); });
  const inp = document.getElementById('fbFile');
  document.getElementById('fbAdd').addEventListener('click', () => inp.click());
  inp.addEventListener('change', () => { fbAddFiles([...inp.files]); inp.value = ''; });
  ov.addEventListener('paste', e => {
    const items = [...(e.clipboardData ? e.clipboardData.items : [])].filter(it => it.kind === 'file');
    if (!items.length) return;
    e.preventDefault();
    fbAddFiles(items.map(it => it.getAsFile()).filter(Boolean));
  });
  const body = document.getElementById('fbBody');
  body.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); body.classList.add('drag'); });
  body.addEventListener('dragleave', () => body.classList.remove('drag'));
  body.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); body.classList.remove('drag'); fbAddFiles([...e.dataTransfer.files]); });
  document.getElementById('fbText').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendFeedback(); });
}
const HELP_HTML_EN = `
<h3>About</h3>
<p><b>Stereonet 3D</b> analyses rock mass fracturing in 3D and on a stereonet at the same time. Mapping and borehole measurements sit in their true positions on the pit model; whatever is selected on the diagram is visible in 3D and vice versa — so you can find where a joint set runs through the rock mass and gather the measurements of one part of a wall.</p>
<ol>
<li><b>Import</b> — surfaces (DXF), mapping (Excel / CSV), boreholes (.dips8), orthophoto.</li>
<li>Open a borehole, set or group — its measurements appear on the diagram with a density contour.</li>
<li>Select with a lasso on the diagram or in 3D, filter by fields, build groups, compare on two diagrams.</li>
<li>Check kinematics: planar sliding, wedge, toppling — for a given slope or for the terrain at each point.</li>
<li>Save the project — a single HTML file with all the data that opens in a browser without internet.</li>
</ol>
<p>Found a bug or have an idea? Use the envelope button at the top right: your text and screenshots go straight to the author. The interface language (RU / EN) is next to the app name, full screen — top right.</p>
<h3>Loading</h3>
<ul>
<li><b>Surfaces</b> — DXF (save DWG as DXF): ready-made surfaces, or survey points and lines — the surface is built automatically. The first surface is the terrain: slopes for kinematics and the orthophoto use it; pick another with the “terrain” button in its row.</li>
<li><b>Mapping</b> — X, Y, Z, Dip, Dip Direction (or strike). Other columns become fields for filtering and colouring.</li>
<li><b>Boreholes</b> — .dips8: each traverse becomes a borehole with collar and survey. Missing collars can be pasted from Excel: “Borehole, X, Y, Z”.</li>
<li><b>Orthophoto</b> — GeoTIFF or TIFF + .tfw (Terrain ▾).</li>
</ul>
<h3>Selection and groups</h3>
<ul>
<li><b>“Selection”</b> — the current selection, one for the whole app (blue in 3D and on the diagrams).</li>
<li>Lasso on the diagram: <b>Ctrl</b> — add, <b>Shift</b> — remove. <b>Ctrl+click</b> on a list row or a collar puts the whole item into “Selection”; with two or more checked — “Compare”.</li>
<li><b>Group</b> — a permanent set of points: “+ To group” / “− From group”.</li>
<li><b>Filters</b> of a borehole or set apply everywhere: filtered-out measurements are hidden in 3D and do not enter groups.</li>
<li>Legend: click — select the points of a value, double-click — hide / show it, double-click the title — all at once.</li>
<li><b>Alt+click</b> on an eye — hide all the others.</li>
</ul>
<h3>3D</h3>
<ul>
<li>Zoom — mouse wheel or both mouse buttons together; double-click off the points — rotation centre.</li>
<li>Click a borehole — open it; double-click a point — open its group.</li>
<li><b>Elevation Z</b> — an elevation cut for 3D and all diagrams.</li>
</ul>
<h3>Diagram</h3>
<ul>
<li><b>Density contour</b>: “Smoothed”, “Fisher” or “Schmidt”. “Auto” makes the maximum red — good for a picture; to compare samples, set a “from — to” range.</li>
<li><b>Two diagrams</b>: click a diagram, then an item in the list. <b>Chain</b> — a lasso selects the same area on both; <b>●</b> / <b>Σ</b> — show / include in the contour what is selected on the other one. The contour is shared: one colour — one density.</li>
<li><b>Z / depth window</b> — the diagram shows only measurements in the window; ▶ — pass from top to bottom, the red circle records it as a GIF or video.</li>
<li><b>Terzaghi</b> — correction for the borehole or slope orientation; changes only the contour.</li>
</ul>
<h3>Saving and export</h3>
<ul>
<li><b>Project</b> — one HTML file: the app and the data. Opens in any browser, without internet.</li>
<li>PNG, copy as image, Excel, <b>.dips8</b> — the item's measurements with a filter that keeps exactly the diagram's points.</li>
<li>Diagrams can be moved <b>to a separate window</b> (a second monitor) — the button at the top of the 3D / diagram divider.</li>
</ul>
<h3>Keys</h3>
<ul>
<li><b>Space</b> — “Selection” / back to the item. <b>Esc</b> — in turn: settings window, highlight, selection, close the item.</li>
<li><b>1–4</b> — Rotate / Lasso / Box / Ruler; <b>F</b> — fit the item; <b>D N S E W</b> — top view and views from the cardinal directions.</li>
<li><b>Ctrl+A</b> — all points of the item, <b>I</b> — invert, <b>Ctrl+Z / Ctrl+Y</b> — undo / redo selection; <b>↑ ↓</b> in the list — next item, <b>F2</b> — rename.</li>
</ul>
<details class="help-more"><summary>Details</summary>
<h3>Building a surface</h3>
<ul>
<li>3DFACE, POLYFACE and MESH are taken as they are. From survey points and lines a surface is built: crests and toes are mandatory edges, triangles never run across a bench.</li>
<li>If the lines cannot be fitted by one surface (crossings at different elevations), a report lists the places; the surface there follows the mean elevation.</li>
</ul>
<h3>.dips8 boreholes</h3>
<ul>
<li>Core (α/β) or televiewer measurements; re-save .dips9 as .dips8.</li>
<li>Export: each borehole is its own traverse with collar and survey; mapping — with X/Y/Z; joint sets — the Set column. If the diagram condition cannot be written as a filter — a “Diagram” column and the filter “Diagram == 1”.</li>
</ul>
<h3>Density contour</h3>
<ul>
<li>“Smoothed” — Fisher kernel, the smoothing width is set by the intensity slider; the “% of measurements” scale shows how many times denser than a uniform distribution.</li>
<li>“Fisher” — the same kernel with an explicit counting window (1 % by default), the scale is % of measurements in the window. “Schmidt” — the share of measurements in a circle of the same area.</li>
<li>With a Z window the colour is computed from the densest window position — comparable along the whole depth. The depth window (From–To) is for a single borehole only.</li>
</ul>
<h3>Kinematics</h3>
<ul>
<li>Zones on the diagram use the mean slope if 80 % of slopes are within 20° of the mean; for points on different walls no zones are shown (select one wall).</li>
<li>The slope is taken from the terrain only if steep faces cover the given share of the terrain nearby; for points without a slope the panel shows the reason.</li>
<li>Wedge — pairs of measurements closer than the given radius in 3D, with an angle between the planes of at least 20°. The main indicator is the share of critical pairs.</li>
<li>Terzaghi: for boreholes — along the hole axis at the measurement depth, for mapping — by the slope.</li>
</ul>
</details>`;
