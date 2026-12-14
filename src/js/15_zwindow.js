const windowState = { on: false, size: 15, step: 5, top: null, speed: 1, zMin: null, zMax: null, lithoKey: undefined, axis: 'z', extAxis: null };
const WINDOW_MIN_SIZE = 0.5;
let windowPlayTimer = 0;
let zwDom = null;

function windowDepthAllowed(){
  const vis = panes.length ? visiblePanes() : [];
  return vis.length > 0 && vis.every(p => itemKind(p.tabId) === 'hole' && p.tabId === vis[0].tabId);
}
function windowAxis(){ return windowState.axis === 'depth' && windowDepthAllowed() ? 'depth' : 'z'; }
function winVal(r, axis){ return axis === 'depth' ? (r.src === 'hole' && Number.isFinite(r.depth) ? -r.depth : NaN) : r.z; }
function windowRange(){
  const w = windowState;
  if (!w.on) return null;
  const axis = windowAxis();
  if (w.extAxis !== axis && !w._extBusy) updateWindowExtent();
  if (w.zMin == null || w.zMax == null) return null;
  const span = w.zMax - w.zMin;
  const size = Math.max(0.1, w.size);
  if (size >= span) return { lo: w.zMin, hi: w.zMax, whole: true, axis };
  const top = clamp(w.top == null ? w.zMax : w.top, w.zMin + size, w.zMax);
  return { lo: top - size, hi: top, axis };
}
function rowInWindow(r, w){ const v = w.axis === 'depth' ? (r.src === 'hole' ? -r.depth : NaN) : r.z; return v >= w.lo - 1e-9 && v <= w.hi + 1e-9; }
function windowKey(){
  const w = windowRange();
  return w ? 'w' + w.axis + w.lo.toFixed(3) + '_' + w.hi.toFixed(3) : '';
}
function fmtZ(v){ return fmtNum(v, Math.abs(v) >= 100 ? 0 : 1); }
function fmtZEdge(v){ return fmtNum(v, 1); }
function winShow(v, axis){ return (axis || windowAxis()) === 'depth' ? -v + 0 : v; }
function windowLabelText(w){
  if (w.axis === 'depth') return 'From–To ' + fmtZEdge(-w.hi) + '–' + fmtZEdge(-w.lo) + ' м';
  return 'Z ' + fmtZ(w.hi) + '…' + fmtZ(w.lo) + ' м';
}
function windowExtentRows(){
  const out = [];
  const seen = new Set();
  const panesNow = panes.length ? visiblePanes() : [];
  panesNow.forEach(p => withPane(p, () => contentRows().forEach(r => { if (!seen.has(r.key)){ seen.add(r.key); out.push(r); } })));
  if (out.length) return out;
  ensureVisibility();
  return allData.filter((r, i) => visMask[i]);
}
function updateWindowExtent(){
  const st = windowState;
  const axis = windowAxis();
  const before = st.extAxis === axis ? windowKey() : '';
  st._extBusy = true;
  try {
    if (st.extAxis !== axis){ st.extAxis = axis; st.top = null; }
    const rows = windowExtentRows();
    let lo = Infinity, hi = -Infinity;
    rows.forEach(r => { const v = winVal(r, axis); if (Number.isFinite(v)){ if (v < lo) lo = v; if (v > hi) hi = v; } });
    if (Number.isFinite(lo)){ st.zMin = lo; st.zMax = hi; }
    else { st.zMin = st.zMax = null; }
    if (st.pendingTop && st.pendingTop.axis === axis && st.zMax != null){ st.top = st.pendingTop.top; st.pendingTop = null; }
    if (st.top == null && st.zMax != null) st.top = st.zMax;
    st._rows = rows;
  } finally { st._extBusy = false; }
  return before !== windowKey();
}
function setWindowAxis(axis){
  axis = axis === 'depth' ? 'depth' : 'z';
  if (windowState.axis === axis) return;
  stopWindowPlay();
  windowState.axis = axis;
  updateWindowExtent();
  invalidate('window', 'selection');
  updateWindowColState();
}
function setWindowOn(on){
  windowState.on = !!on;
  if (!windowState.on){ stopWindowPlay(); hideWindowPop(); }
  if (windowState.on){
    updateWindowExtent();
    if (windowState.top == null && windowState.zMax != null) windowState.top = windowState.zMax;
  }
  const col = document.getElementById('zwin');
  if (col) col.classList.toggle('off', !windowState.on);
  syncAutoContourUI();
  updateWindowNav();
  requestAnimationFrame(() => visiblePanes().forEach(p => withPane(p, () => fitCanvasToContainer())));
  invalidate('window', 'selection');
}
function moveWindowTo(top){
  const w = windowState;
  w.pendingTop = null;
  if (w.zMax == null) return;
  const before = windowKey();
  w.top = clamp(top, w.zMin + Math.min(w.size, w.zMax - w.zMin), w.zMax);
  if (windowKey() !== before) invalidate('window', 'selection');
  updateWindowColState();
}
function setWindowEdge(which, v){
  const w = windowRange();
  const st = windowState;
  if (!w || !Number.isFinite(v)) return;
  v = clamp(Math.round(v * 10) / 10, st.zMin, st.zMax);
  if (which === 'top'){
    if (v <= w.lo + WINDOW_MIN_SIZE){ st.size = WINDOW_MIN_SIZE; st.top = v; }
    else { st.size = v - w.lo; st.top = v; }
  } else {
    if (v >= w.hi - WINDOW_MIN_SIZE){ st.size = WINDOW_MIN_SIZE; st.top = v + WINDOW_MIN_SIZE; }
    else { st.size = w.hi - v; st.top = w.hi; }
  }
  moveWindowTo(st.top);
  invalidate('window', 'selection');
}
function stepWindow(dir){
  const w = windowRange();
  if (!w) return false;
  if (dir > 0 && w.lo <= windowState.zMin + 1e-9) return false;
  if (dir < 0 && w.hi >= windowState.zMax - 1e-9) return false;
  moveWindowTo(w.hi - dir * Math.max(0.1, windowState.step));
  return true;
}
function startWindowPlay(){
  stopWindowPlay();
  const w = windowRange();
  if (!w) return;
  if (w.lo <= windowState.zMin + 1e-9) moveWindowTo(windowState.zMax);
  const tick = () => {
    if (!stepWindow(1)){ stopWindowPlay(); return; }
    windowPlayTimer = setTimeout(tick, windowStepDelay());
  };
  windowPlayTimer = setTimeout(tick, windowStepDelay());
  updateWindowColState();
}
function stopWindowPlay(){
  if (windowPlayTimer){ clearTimeout(windowPlayTimer); windowPlayTimer = 0; }
  updateWindowColState();
}
function windowStateForProject(){
  return { on: windowState.on, size: windowState.size, step: windowState.step, top: windowState.top, speed: windowState.speed,
    litho: windowState.lithoKey === undefined ? null : (windowState.lithoKey || ''), axis: windowState.axis };
}
function restoreWindowState(st){
  resetWindowState();
  if (!st) return;
  if (Number.isFinite(Number(st.size)) && Number(st.size) > 0) windowState.size = Number(st.size);
  if (Number.isFinite(Number(st.step)) && Number(st.step) > 0) windowState.step = Number(st.step);
  if (Number.isFinite(Number(st.speed)) && Number(st.speed) > 0) windowState.speed = clamp(Math.round(Number(st.speed)), 1, WINDOW_SPEED_MAX);
  windowState.top = Number.isFinite(Number(st.top)) && st.top !== null ? Number(st.top) : null;
  if (typeof st.litho === 'string') windowState.lithoKey = st.litho;
  if (st.axis === 'depth') windowState.axis = 'depth';
  const top = windowState.top;
  windowState.pendingTop = st.on && top != null ? { axis: windowState.axis, top } : null;
  if (st.on){
    setWindowOn(true);
    if (windowState.pendingTop && windowAxis() === windowState.pendingTop.axis){ windowState.pendingTop = null; windowState.top = top; moveWindowTo(top); }
  }
}
function resetWindowState(){
  stopWindowPlay();
  Object.assign(windowState, { on: false, size: 15, step: 5, top: null, speed: 1, zMin: null, zMax: null, lithoKey: undefined, axis: 'z', extAxis: null, pendingTop: null });
  const col = document.getElementById('zwin');
  if (col) col.classList.add('off');
  syncAutoContourUI();
}

const LITHO_NAME_RES = [/^rock$/i, /литолог/i, /^порода/i, /порода/i, /lith/i, /rock/i, /^ege$|^игэ$/i];
function lithoCandidates(){
  return attrFields.filter(f => fieldIsCategorical(f) && f.nUniq > 0 && f.nUniq <= 40);
}
function lithoFieldBase(){
  const k = windowState.lithoKey;
  if (k){ const f = getField(k); if (f && fieldIsCategorical(f)) return f; }
  const cands = lithoCandidates();
  for (const re of LITHO_NAME_RES){ const f = cands.find(x => re.test(x.name)); if (f) return f; }
  return null;
}
const LITHO_DEFAULT_RE = /^rock(\s*type|_type|code|_code)?$/i;
function fieldPresentIn(f, rows){
  for (let i = 0; i < rows.length; i++) if (fieldText(rows[i], f) !== '') return true;
  return false;
}
function lithoCandidatesIn(rows){ return lithoCandidates().filter(f => fieldPresentIn(f, rows)); }
function lithoFieldFor(rows){
  const k = windowState.lithoKey;
  if (k === '' || !rows || !rows.length) return null;
  if (k){ const f = getField(k); if (f && fieldIsCategorical(f) && fieldPresentIn(f, rows)) return f; }
  const f = lithoCandidates().find(x => LITHO_DEFAULT_RE.test(String(x.name).trim()));
  return f && fieldPresentIn(f, rows) ? f : null;
}
function windowContentRows(){
  const vis = panes.length ? visiblePanes() : [];
  const seen = new Set(), out = [];
  vis.forEach(p => withPane(p, () => contentRows().forEach(r => { if (!seen.has(r.key)){ seen.add(r.key); out.push(r); } })));
  return out;
}
function lithoField(){ return lithoFieldFor(windowContentRows()); }
function windowBins(B, rows, field){
  const { zMin, zMax } = windowState;
  const axis = windowAxis();
  const span = zMax - zMin;
  const counts = new Array(B).fill(0);
  const f = field === undefined ? lithoField() : field;
  const cats = f ? Array.from({ length: B }, () => new Map()) : null;
  rows.forEach(r => {
    const v = winVal(r, axis);
    if (!Number.isFinite(v)) return;
    const k = span > 0 ? Math.min(B - 1, Math.max(0, Math.floor((zMax - v) / span * B))) : 0;
    counts[k]++;
    if (cats){ const v = fieldText(r, f); if (v !== '') cats[k].set(v, (cats[k].get(v) || 0) + 1); }
  });
  const rock = cats ? cats.map(m => { let best = null, bn = 0; m.forEach((n, v) => { if (n > bn){ bn = n; best = v; } }); return best; }) : null;
  return { counts, rock, field: f };
}
function lithoColorMap(f){
  const vals = categoryValues(f);
  const m = new Map();
  vals.forEach((v, i) => m.set(v, categoryColor(f, v, i)));
  return m;
}

function bindWindowCol(){
  const $ = id => document.getElementById(id);
  const d = { col: $('zwin'), cluster: $('zwCluster'), track: $('zwTrack'), win: $('zwWin'), hTop: $('zwHTop'), hBot: $('zwHBot'),
    hist: $('zwHist'), litho: $('zwLitho'), litho2: $('zwLitho2'), max: $('zwMax'), min: $('zwMin'), top: $('zwTop'), bot: $('zwBot'), step: $('zwStep'),
    size: $('zwSize'), axis: $('zwAxis'), info: $('zwInfo'), tipTop: $('zwTipTop'), tipBot: $('zwTipBot') };
  zwDom = d;
  $('zwOpen').addEventListener('click', () => setWindowOn(true));
  $('zwClose').addEventListener('click', () => setWindowOn(false));
  $('zwMore').addEventListener('click', e => { e.stopPropagation(); toggleWindowPop(e.currentTarget); });
  const edgeInput = (inp, which) => {
    let cancel = false;
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter'){ e.preventDefault(); inp.blur(); }
      else if (e.key === 'Escape'){ e.preventDefault(); cancel = true; inp.blur(); }
    });
    inp.addEventListener('blur', () => {
      const w = windowRange();
      if (cancel || !w){ cancel = false; updateWindowColState(); return; }
      const text = String(inp.value).replace(',', '.').trim();
      const cur = which === 'top' ? w.hi : w.lo;
      if (text === '' || text === fmtZEdge(winShow(cur, w.axis)).replace(',', '.')){ updateWindowColState(); return; }
      const v = Number(text);
      if (Number.isFinite(v)){ stopWindowPlay(); setWindowEdge(which, w.axis === 'depth' ? -v : v); }
      updateWindowColState();
    });
  };
  edgeInput(d.top, 'top');
  edgeInput(d.bot, 'bottom');
  d.step.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); d.step.blur(); } });
  let sizeTimer = 0;
  const applySize = final => {
    clearTimeout(sizeTimer);
    const v = Number(String(d.size.value).replace(',', '.').trim());
    if (Number.isFinite(v) && v >= WINDOW_MIN_SIZE){
      const w = windowRange();
      stopWindowPlay();
      windowState.size = clamp(v, WINDOW_MIN_SIZE, 100000);
      if (w) moveWindowTo(w.hi);
      invalidate('window', 'selection');
    }
    if (final) d.size.value = fmtNum(windowState.size, 1);
  };
  d.size.addEventListener('input', () => { clearTimeout(sizeTimer); sizeTimer = setTimeout(() => applySize(false), 250); });
  d.size.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); d.size.blur(); } });
  d.size.addEventListener('change', () => applySize(true));
  d.size.addEventListener('blur', () => applySize(true));
  d.axis.querySelectorAll('button').forEach(b => b.addEventListener('click', () => setWindowAxis(b.dataset.v)));
  d.step.addEventListener('change', () => {
    const v = Number(String(d.step.value).replace(',', '.'));
    if (Number.isFinite(v) && v > 0) windowState.step = clamp(v, 0.1, 5000);
    d.step.value = fmtNum(windowState.step, 1);
  });
  const zAt = clientY => {
    const r = d.track.getBoundingClientRect();
    const f = clamp((clientY - r.top) / Math.max(1, r.height), 0, 1);
    return windowState.zMax - f * (windowState.zMax - windowState.zMin);
  };
  let drag = null;
  const down = e => {
    if (e.button !== 0 || windowState.zMax == null || !windowRange()) return;
    e.preventDefault();
    stopWindowPlay();
    const w = windowRange();
    const z = zAt(e.clientY);
    if (e.target === d.hTop || e.target === d.hBot){
      drag = { id: e.pointerId, mode: e.target === d.hTop ? 'top' : 'bottom' };
      showWindowTips(true);
    } else if (e.target === d.win){
      drag = { id: e.pointerId, mode: 'move', offset: w.hi - z };
      d.win.classList.add('active');
    } else {
      drag = { id: e.pointerId, mode: 'move', offset: Math.min(windowState.size, windowState.zMax - windowState.zMin) / 2 };
      moveWindowTo(z + drag.offset);
      d.win.classList.add('active');
    }
    try { d.cluster.setPointerCapture(e.pointerId); } catch (err) {}
    d.track.focus({ preventScroll: true });
  };
  d.cluster.addEventListener('pointerdown', down);
  d.cluster.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!e.buttons){ end(e); return; }
    const z = zAt(e.clientY);
    if (drag.mode === 'move') moveWindowTo(z + drag.offset);
    else { setWindowEdge(drag.mode, z); showWindowTips(true); }
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    d.win.classList.remove('active');
    showWindowTips(false);
  };
  d.cluster.addEventListener('pointerup', end);
  d.cluster.addEventListener('pointercancel', end);
  d.hTop.addEventListener('dblclick', e => { e.stopPropagation(); d.top.focus(); d.top.select(); });
  d.hBot.addEventListener('dblclick', e => { e.stopPropagation(); d.bot.focus(); d.bot.select(); });
  d.col.addEventListener('wheel', e => {
    if (d.col.classList.contains('off') || e.target.tagName === 'INPUT') return;
    e.preventDefault(); stopWindowPlay(); stepWindow(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  d.track.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'PageDown'){ e.preventDefault(); stopWindowPlay(); stepWindow(1); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'PageUp'){ e.preventDefault(); stopWindowPlay(); stepWindow(-1); }
    else if (e.key === 'Home'){ e.preventDefault(); moveWindowTo(windowState.zMax); }
    else if (e.key === 'End'){ e.preventDefault(); moveWindowTo(windowState.zMin + windowState.size); }
  });
  [d.litho, d.litho2].forEach(cv => cv.addEventListener('pointermove', e => {
    const info = cv._bins;
    if (!info || !info.rock) return;
    const r = cv.getBoundingClientRect();
    const k = clamp(Math.floor((e.clientY - r.top) / Math.max(1, r.height) * info.rock.length), 0, info.rock.length - 1);
    cv.title = info.field.name + ': ' + (info.rock[k] || 'нет данных');
  }));
  new ResizeObserver(() => drawWindowCol()).observe(d.cluster);
}
const WINDOW_SPEED_MAX = 10;
function windowStepDelay(){ return 700 / clamp(Math.round(windowState.speed) || 1, 1, WINDOW_SPEED_MAX); }
let zwPopEl = null, zwPopOff = null;
function hideWindowPop(){
  if (zwPopOff){ zwPopOff(); zwPopOff = null; }
  if (zwPopEl){ zwPopEl.remove(); zwPopEl = null; }
}
function toggleWindowPop(btn){
  if (zwPopEl){ hideWindowPop(); return; }
  const doc = btn.ownerDocument, W = doc.defaultView;
  const el = doc.createElement('div');
  el.className = 'zw-pop';
  el.appendChild(makeEl('div', 'zw-pop-title', 'Окно по Z'));
  const rows = windowContentRows();
  const cur = lithoFieldFor(rows);
  const cands = lithoCandidatesIn(rows).slice(0, 30);
  const r1 = makeEl('label', 'zw-pop-row');
  r1.appendChild(makeEl('span', '', 'Колонка'));
  const sel = doc.createElement('select');
  sel.id = 'zwColSel';
  cands.forEach(f => { const o = doc.createElement('option'); o.value = f.key; o.textContent = f.name; sel.appendChild(o); });
  const none = doc.createElement('option'); none.value = ''; none.textContent = cands.length ? 'Без колонки' : 'Нет подходящих полей';
  sel.appendChild(none);
  sel.value = cur ? cur.key : '';
  sel.disabled = !cands.length;
  sel.addEventListener('change', () => { windowState.lithoKey = sel.value; drawWindowCol(); invalidate('colors'); });
  r1.appendChild(sel);
  el.appendChild(r1);
  const r2 = makeEl('label', 'zw-pop-row');
  const cap = makeEl('span', '', 'Скорость');
  const val = makeEl('b', '');
  cap.appendChild(val);
  r2.appendChild(cap);
  const rng = doc.createElement('input');
  rng.type = 'range'; rng.id = 'zwSpeed'; rng.min = '1'; rng.max = String(WINDOW_SPEED_MAX); rng.step = '1';
  rng.value = String(clamp(Math.round(windowState.speed) || 1, 1, WINDOW_SPEED_MAX));
  const show = () => { val.textContent = rng.value + '×'; };
  show();
  rng.addEventListener('input', () => {
    windowState.speed = Number(rng.value);
    show();
    if (windowPlayTimer) startWindowPlay();
  });
  r2.appendChild(rng);
  const ticks = makeEl('div', 'zw-pop-ticks');
  ticks.appendChild(makeEl('span', '', '1'));
  ticks.appendChild(makeEl('span', '', String(WINDOW_SPEED_MAX)));
  r2.appendChild(ticks);
  el.appendChild(r2);
  el.appendChild(makeEl('div', 'zw-pop-hint', 'Скорость — и для «▶», и для записи GIF / видео.'));
  doc.body.appendChild(el);
  const r = btn.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = clamp(r.right - w, 4, W.innerWidth - w - 4) + 'px';
  el.style.top = clamp(r.bottom + 4, 4, W.innerHeight - h - 4) + 'px';
  zwPopEl = el;
  const down = e => { if (!el.contains(e.target) && e.target !== btn) hideWindowPop(); };
  const key = e => { if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); hideWindowPop(); } };
  doc.addEventListener('pointerdown', down, true);
  doc.addEventListener('keydown', key, true);
  zwPopOff = () => { doc.removeEventListener('pointerdown', down, true); doc.removeEventListener('keydown', key, true); };
}
function showWindowTips(on){
  const d = zwDom;
  if (!d) return;
  const w = windowRange();
  [[d.tipTop, d.hTop, w && w.hi], [d.tipBot, d.hBot, w && w.lo]].forEach(([tip, h, z]) => {
    tip.classList.toggle('visible', !!(on && w));
    if (!on || !w) return;
    tip.textContent = w.axis === 'depth' ? (z === w.hi ? 'From ' : 'To ') + fmtZEdge(-z) : 'Z ' + fmtZEdge(z);
    const hr = h.getBoundingClientRect(), tr = tip.getBoundingClientRect();
    tip.style.left = Math.max(4, hr.left - tr.width - 12) + 'px';
    tip.style.top = clamp(hr.top + hr.height / 2 - tr.height / 2, 4, winOf(tip).innerHeight - tr.height - 4) + 'px';
  });
}
function windowTwin(){ return splitMode === 'v' && panes.length > 1 && !panes[1].root.hidden; }
function drawWindowCol(){
  const d = zwDom;
  if (!d || !windowState.on) return;
  const twin = windowTwin();
  const H = d.track.clientHeight;
  const { zMin, zMax } = windowState;
  const dpr = Math.min(2, winOf(d.track).devicePixelRatio || 1);
  const prep = cv => {
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    return { c, w, h };
  };
  const hasRange = zMax != null && zMax > zMin;
  const B = Math.max(12, Math.min(220, Math.floor(H / 3)));
  const vis = panes.length ? visiblePanes() : [];
  const content = vis.map(p => withPane(p, () => contentRows()));
  let histSides, lithoSides;
  if (twin){
    histSides = [content[0] || [], content[1] || []];
    lithoSides = histSides;
  } else {
    const seen = new Set(), union = [];
    content.forEach(rows => rows.forEach(r => { if (!seen.has(r.key)){ seen.add(r.key); union.push(r); } }));
    histSides = [windowState._rows || []];
    lithoSides = [union];
  }
  const w = windowRange();
  {
    const { c, w: cw, h } = prep(d.hist);
    if (hasRange){
      const bh = h / B;
      c.fillStyle = 'rgba(15,107,112,0.28)';
      const bars = (counts, x0, dir, room) => {
        const mx = Math.max(1, ...counts);
        counts.forEach((v, i) => {
          if (!v) return;
          const len = Math.max(1.5, room * v / mx);
          c.fillRect(dir > 0 ? x0 : x0 - len, i * bh + 0.25, len, Math.max(0.8, bh - 0.5));
        });
      };
      if (twin){
        const mid = cw / 2;
        bars(windowBins(B, histSides[0], null).counts, mid - 1, -1, mid - 4);
        bars(windowBins(B, histSides[1], null).counts, mid + 1, 1, mid - 4);
        c.fillStyle = 'rgba(110,116,110,0.45)';
        c.fillRect(mid - 0.5, 0, 1, h);
      } else bars(windowBins(B, histSides[0], null).counts, cw - 2, -1, cw - 5);
    }
  }
  const lithoCanvases = twin ? [d.litho2, d.litho] : [d.litho];
  d.litho2.classList.toggle('off', !twin);
  if (!twin){ d.litho2.classList.add('none'); d.litho2._bins = null; }
  lithoCanvases.forEach((cv, k) => {
    const rows = lithoSides[k] || [];
    const lf = hasRange && rows.length ? lithoFieldFor(rows) : null;
    const info = lf ? windowBins(B, rows, lf) : null;
    cv._bins = info;
    cv.classList.toggle('none', !info);
    if (!info) return;
    const { c, w: cw, h } = prep(cv);
    const colors = lithoColorMap(info.field);
    const hidden = lithoHiddenValues(info.field);
    const bh = h / B;
    for (let i = 0; i < B; i++){
      const v = info.rock[i];
      if (v == null) continue;
      let j = i;
      while (j + 1 < B && info.rock[j + 1] === v) j++;
      c.fillStyle = hidden.has(v) ? '#ffffff' : (colors.get(v) || '#c9ccc6');
      c.fillRect(0, i * bh, cw, (j - i + 1) * bh + 0.5);
      i = j;
    }
    if (w){
      const y0 = (zMax - w.hi) / (zMax - zMin) * h, y1 = (zMax - w.lo) / (zMax - zMin) * h;
      c.strokeStyle = 'rgba(15,107,112,0.85)'; c.lineWidth = 1.5;
      c.strokeRect(0.75, y0 + 0.75, cw - 1.5, Math.max(2, y1 - y0 - 1.5));
    }
    c.strokeStyle = '#bcc2bc'; c.lineWidth = 1;
    c.strokeRect(0.5, 0.5, cw - 1, h - 1);
  });
}
function lithoHiddenValues(f){
  const flt = filters.find(x => x.key === f.key && x.type === 'cat' && x.sel);
  if (!flt) return new Set();
  const out = new Set();
  categoryValues(f).forEach(v => { if (!flt.sel.has(v)) out.add(v); });
  return out;
}
function updateWindowColState(){
  updateWindowNav();
  const d = zwDom;
  if (!d || !windowState.on) return;
  const w = windowRange();
  const { zMin, zMax } = windowState;
  const allowDepth = windowDepthAllowed();
  const axis = windowAxis();
  d.axis.querySelectorAll('button').forEach(b => {
    const on = b.dataset.v === axis;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (b.dataset.v === 'depth'){
      b.disabled = !allowDepth;
      const two = (panes.length ? visiblePanes() : []).length > 1;
      b.title = allowDepth ? 'Окно по глубине по стволу: From — верх окна, To — низ'
        : two ? 'При двух диаграммах окно — только по Z: у разных скважин одна глубина — разные отметки. From–To — при одной диаграмме со скважиной'
        : 'From–To — когда открыта скважина (у групп и картирования — только Z)';
    }
  });
  const dep = axis === 'depth';
  d.top.title = dep ? 'From — верх окна, м по стволу' : 'Верх окна, Z';
  d.bot.title = dep ? 'To — низ окна, м по стволу' : 'Низ окна, Z';
  if (document.activeElement !== d.size) d.size.value = fmtNum(windowState.size, 1);
  if (document.activeElement !== d.step) d.step.value = fmtNum(windowState.step, 1);
  if (!w || zMax == null){
    d.win.style.display = 'none';
    d.max.textContent = d.min.textContent = '—';
    d.info.textContent = 'нет точек';
    if (document.activeElement !== d.top) d.top.value = '';
    if (document.activeElement !== d.bot) d.bot.value = '';
    return;
  }
  const span = Math.max(1e-6, zMax - zMin);
  d.win.style.display = '';
  d.win.style.top = ((zMax - w.hi) / span * 100) + '%';
  d.win.style.height = Math.max(0.5, (w.hi - w.lo) / span * 100) + '%';
  d.max.textContent = dep ? fmtZ(-zMax) + ' м' : fmtZ(zMax);
  d.min.textContent = dep ? fmtZ(-zMin) + ' м' : fmtZ(zMin);
  if (document.activeElement !== d.top) d.top.value = fmtZEdge(winShow(w.hi, axis));
  if (document.activeElement !== d.bot) d.bot.value = fmtZEdge(winShow(w.lo, axis));
  const n = panes.length ? withPane(focusedPane(), () => getSubset().length) : getSubset().length;
  d.info.textContent = 'в окне ' + n;
  drawWindowCol();
}
function updateWindowNav(){
  if (!panes.length) return;
  const vis = visiblePanes();
  const last = vis[vis.length - 1];
  const w = windowRange();
  panes.forEach(p => {
    const on = windowState.on && p === last;
    if (p.rec) p.rec.hidden = !windowState.on;
    p.root.classList.toggle('wnav-on', on);
    if (!on) return;
    p.wplay.innerHTML = windowPlayTimer ? '&#10074;&#10074;' : '&#9654;';
    p.wplay.classList.toggle('active', !!windowPlayTimer);
    p.wplay.title = windowPlayTimer ? 'Остановить' : 'Проиграть окно сверху вниз';
    p.wup.disabled = !w || w.hi >= windowState.zMax - 1e-9;
    p.wdown.disabled = !w || w.lo <= windowState.zMin + 1e-9;
    p.wplay.disabled = !w;
  });
}
function renderWindowCol(){
  if (!zwDom) return;
  zwDom.col.classList.toggle('off', !windowState.on);
  if (!windowState.on) return;
  if (updateWindowExtent()) invalidate('window', 'selection');
  if (windowState.top == null && windowState.zMax != null) windowState.top = windowState.zMax;
  updateWindowColState();
}

const autoContourEl = document.getElementById('autoContour');
let smoothAutoEnabled = true;
function syncAutoContourUI(){
  if (!autoContourEl) return;
  const stepped = contourStepped();
  const autoOn = stepped ? !!contourOpt.rangeAuto : !!smoothAutoEnabled && !smoothRangeManual();
  autoContourEl.checked = autoOn;
  const chip = autoContourEl.closest('.ct-auto-part');
  autoContourEl.disabled = false;
  if (chip){
    chip.classList.toggle('is-on', autoOn);
    chip.title = stepped
      ? 'Авто: верхняя граница ступенчатого диапазона рассчитывается по максимуму данных и общей шкале сравнения. Выключите для ручной настройки ползунком'
      : windowState.on
        ? 'Авто: насыщенность подбирается так, чтобы самое плотное положение окна по Z было ровно красным. Выключите для ручной настройки'
        : 'Авто: насыщенность подбирается так, чтобы самое плотное место было ровно красным. Выключите для ручной настройки';
  }
  const note = document.getElementById('ctAutoNote');
  if (note) note.textContent = stepped
    ? (contourOpt.rangeAuto ? 'диапазон по максимуму' : 'ручной диапазон')
    : smoothRangeManual() ? 'ручной диапазон' : (smoothAutoEnabled ? (windowState.on ? 'самое плотное окно — красным' : 'самое плотное — красным') : 'ползунок — вручную');
  if (stepped){
    syncHeaderContourSlider();
    contourStrengthEl.disabled = !!contourOpt.rangeAuto;
    const box = document.getElementById('fieldContour');
    if (box){ box.classList.toggle('auto-locked', !!contourOpt.rangeAuto); box.classList.remove('na'); }
  } else {
    syncHeaderContourSlider();
    contourStrengthEl.disabled = autoOn;
    const box = document.getElementById('fieldContour');
    if (box){ box.classList.toggle('auto-locked', autoOn); box.classList.remove('na'); }
  }
}
function sliderForRatio(ratio){
  if (!(ratio > 0)) return 100;
  for (let v = 1; v <= 100; v++){
    const p = contourParamsFor(v);
    if ((Math.pow(ratio, p.power) - p.threshold) * p.gain >= 1) return v;
  }
  return 100;
}
function scanWindowsMax(rows, spec, useWeights){
  const st = windowState;
  if (!rows.length || st.zMax == null) return 0;
  const size = Math.max(0.1, st.size), step = Math.max(0.1, st.step);
  const axis = windowAxis();
  const sorted = rows.map(r => ({ r, v: winVal(r, axis) })).filter(x => Number.isFinite(x.v)).sort((a, b) => b.v - a.v)
    .map(x => ({ z: x.v, pole: x.r.pole, w: x.r.w, row: x.r }));
  const kern = densityKernel(spec);
  const { n, inside } = kern.geom;
  const values = new Float64Array(n * n);
  const wt = r => useWeights ? (r.w || 1) : 1;
  let lo = 0, hi = 0, best = 0;
  for (let top = st.zMax, guard = 0; guard < 100000; top -= step, guard++){
    const t = Math.max(top, st.zMin + Math.min(size, st.zMax - st.zMin));
    const b = t - size;
    while (lo < hi && sorted[lo].z > t + 1e-9){ addPoleDensity(values, kern, sorted[lo].pole, -wt(sorted[lo]), rowConeBoxes(sorted[lo].row, kern)); lo++; }
    if (lo === hi){
      values.fill(0);
      while (hi < sorted.length && sorted[hi].z > t + 1e-9) hi++;
      lo = hi;
    }
    while (hi < sorted.length && sorted[hi].z >= b - 1e-9){ addPoleDensity(values, kern, sorted[hi].pole, wt(sorted[hi]), rowConeBoxes(sorted[hi].row, kern)); hi++; }
    if (hi > lo){ const m = densityGridMax(values, inside); if (m > best) best = m; }
    if (b <= st.zMin + 1e-9) break;
  }
  return best;
}
const contentDensityCache = new Map();
function contentDensityInfo(spec){
  const tz = terzaghiActive();
  const key = [liveTabId(), liveMemKey(), dataVersion, filterVersion, spec.key, contourUnitsOverride || contourOpt.units, terzaghiCacheTag(), hemiTag()].join('|');
  if (contentDensityCache.has(key)) return contentDensityCache.get(key);
  const rows = contentRows();
  let v = { raw: 0, scale: 0 };
  if (rows.length){ const res = computeDensityGrid(rows, spec, tz); v = { raw: res.maxVal, scale: res.scale }; }
  if (contentDensityCache.size > 24) contentDensityCache.clear();
  contentDensityCache.set(key, v);
  return v;
}
const scanMaxCache = new Map();
function scanWindowsMaxCached(spec){
  const st = windowState;
  const tz = terzaghiActive();
  const key = [liveTabId(), liveMemKey(), dataVersion, filterVersion, spec.key, terzaghiCacheTag(),
    hemiTag(), windowAxis(), st.size, st.step, st.zMin, st.zMax].join('|');
  if (scanMaxCache.has(key)) return scanMaxCache.get(key);
  const rows = contentRows();
  if (tz && rows.length) ensureWeights();
  const v = rows.length ? scanWindowsMax(rows, spec, tz) : 0;
  if (scanMaxCache.size > 24) scanMaxCache.clear();
  scanMaxCache.set(key, v);
  return v;
}
function tabContourPeaks(spec){
  if (windowRange()){
    const c = contentDensityInfo(spec);
    if (!(c.raw > 0)) return { raw: 0, scale: 0, top: 0 };
    return { raw: c.raw, scale: c.scale, top: scanWindowsMaxCached(spec) };
  }
  const rows = getSubset();
  if (!rows.length) return { raw: 0, scale: 0, top: 0 };
  const r = getCachedDensityGrid(rows, spec);
  return { raw: r.maxVal, scale: r.scale, top: r.maxVal };
}
function splitTwoPanes(){ return splitMode !== 'none' && panes.length > 1 && !panes[1].root.hidden; }
function paneContourPeaks(p, spec){
  const get = () => {
    if (!panePickedInContour(livePane)) return tabContourPeaks(spec);
    const guests = neighborPickedRows(true);
    if (!guests.length) return tabContourPeaks(spec);
    const baseRows = windowRange() ? contentRows() : getSubset();
    const seen = new Set(baseRows.map(r => r.key));
    const rows = baseRows.concat(guests.filter(r => !seen.has(r.key)));
    if (!rows.length) return { raw: 0, scale: 0, top: 0 };
    const tz = terzaghiActive();
    if (tz) ensureWeights();
    const grid = computeDensityGrid(rows, spec, tz);
    const top = windowRange() ? scanWindowsMax(rows, spec, tz) : grid.maxVal;
    return { raw: grid.maxVal, scale: grid.scale, top };
  };
  return p ? withPane(p, get) : get();
}
function contourRefs(spec){
  const list = panes.length && splitTwoPanes() ? visiblePanes() : [livePane || null];
  let R = 0, T = 0;
  list.forEach(p => {
    const v = paneContourPeaks(p, spec);
    if (v.raw > 0 && v.scale > 0){ R = Math.max(R, v.raw * v.scale); T = Math.max(T, v.top * v.scale); }
  });
  return { R, T };
}
function densityRefRaw(spec){
  const own = paneContourPeaks(livePane, spec);
  if (!(own.raw > 0)) return 0;
  if (!splitTwoPanes()) return own.raw;
  const { R } = contourRefs(spec);
  return R > 0 ? R / own.scale : own.raw;
}
function computeAutoContourValue(){
  let value = Number(contourStrengthEl.value) || 30;
  for (let iter = 0; iter < 4; iter++){
    const ref = contourRefs(densitySpecFor(value));
    if (!(ref.R > 0 && ref.T > 0)) return value;
    const next = sliderForRatio(Math.min(1, ref.T / ref.R));
    if (next === value) break;
    value = next;
  }
  return value;
}
let autoContourBusy = false, autoContourApplied = '', autoContourTimer = 0;
function autoContourSignature(){
  const tabs = (panes.length ? visiblePanes() : []).map(p => p.tabId + ':' + ctxMemKey(p.tabId));
  return [dataVersion, filterVersion, tabs.join(','), mainSel().version, (panes.length ? visiblePanes() : []).map(p => panePickedInContour(p) ? 'S' : '-').join(''),
    windowState.on ? 'w' + windowAxis() : 'nw', windowState.size, windowState.step, windowState.zMin, windowState.zMax,
    terzaghiOn ? terzaghiCacheTag() : 'off', hemiTag(), splitMode].join(';');
}
function applyAutoContour(){
  if (!autoContourActive() || isContourOff() || !allData.length || isExporting || autoContourBusy) return;
  autoContourBusy = true;
  try {
    const value = computeAutoContourValue();
    autoContourApplied = autoContourSignature();
    if (String(value) !== contourStrengthEl.value){
      contourStrengthEl.value = String(value);
      smoothContourStrength = value;
      syncContourStrengthSlider();
      renderAllPanes();
    } else {
      smoothContourStrength = value;
    }
  } finally {
    autoContourBusy = false;
  }
}
function scheduleAutoContour(){
  if (!autoContourActive() || autoContourBusy) return;
  if (autoContourTimer) clearTimeout(autoContourTimer);
  autoContourTimer = setTimeout(() => { autoContourTimer = 0; applyAutoContour(); }, 220);
}
function checkAutoContourFresh(){
  if (!autoContourActive() || isContourOff() || autoContourBusy || isExporting) return;
  if (autoContourSignature() !== autoContourApplied) scheduleAutoContour();
}
function bindAutoContour(){
  if (!autoContourEl) return;
  autoContourEl.addEventListener('change', () => {
    const enabled = autoContourEl.checked;
    autoContourApplied = '';
    if (contourStepped()) setSteppedRangeAuto(enabled);
    else {
      if (contourOpt.smoothRange){ contourOpt.smoothRange = null; contourStrengthEl.value = String(smoothContourStrength); }
      smoothAutoEnabled = enabled;
    }
    syncAutoContourUI();
    syncContourPop();
    if (autoContourActive()) applyAutoContour();
    else renderAllPanes();
  });
  syncAutoContourUI();
}
