let canvas = document.getElementById('plot');
let ctx = canvas.getContext('2d');
const chartCard = document.getElementById('chartCard');
let chartCanvasWrap = document.getElementById('chartCanvasWrap');
const pointSizeEl = document.getElementById('pointSize');
const pointValue = document.getElementById('pointValue');
const contourStrengthEl = document.getElementById('contourStrength');
const contourValue = document.getElementById('contourValue');
function syncContourStrengthSlider(){
  const el = contourStrengthEl;
  if (!el) return;
  const lo = Number(el.min), hi = Number(el.max), v = Number(el.value);
  const pct = hi > lo ? clamp((v - lo) / (hi - lo), 0, 1) * 100 : 0;
  el.style.setProperty('--fill', pct.toFixed(1) + '%');
}
let densityScale = document.getElementById('densityScale');
let densityScaleBar = document.getElementById('densityScaleBar');
let densityScaleTicks = document.getElementById('densityScaleTicks');
const densityScaleEnabledEl = document.getElementById('densityScaleEnabled');
let cursorReadout = document.getElementById('cursorReadout');
let cursorDipEl = document.getElementById('cursorDip');
let cursorDipDirEl = document.getElementById('cursorDipDir');
let zoomInBtn = document.getElementById('zoomInBtn');
let zoomOutBtn = document.getElementById('zoomOutBtn');
let zoomBadge = document.getElementById('zoomBadge');
let pointPopover = document.getElementById('pointPopover');
let pointPopoverBody = document.getElementById('pointPopoverBody');
let pointPopoverCount = document.getElementById('pointPopoverCount');
let pointPopoverClose = document.getElementById('pointPopoverClose');
let pointPopoverExpand = document.getElementById('pointPopoverExpand');
let pointPopoverGrip = document.getElementById('pointPopoverGrip');
let pointPopoverActions = document.getElementById('pointPopoverActions');

let isExporting = false;
let plotExportRender = false;
let zoomLevel = 1, panX = 0, panY = 0;
let isPanning = false, panStartX = 0, panStartY = 0, panOriginX = 0, panOriginY = 0;
let lastRenderedPoles = [];
let lasso = null;
let dragSuppressClick = false;
let popoverPin = null, popoverDrag = null, popoverExpanded = false, popoverMaxH = null, popoverRows = [];
let lastDensity = null;

const MIN_ZOOM = 1, MAX_ZOOM = 4;
const HIT_RADIUS_PX_BASE = 16;
const DENSITY_GRID_N = 110;
const PLOT_RADIUS_RATIO = 0.43;
const PLOT_LOGICAL = 1100;
const PLOT_MAX_PIXELS = 3400;

function desiredPlotPixels(){
  const css = canvas.offsetWidth || 0;
  if (!css) return PLOT_LOGICAL;
  const dpr = winOf(canvas).devicePixelRatio || 1;
  const dev = canvas._devPx || css * dpr;
  return Math.round(clamp(dev * zoomLevel, 140, PLOT_MAX_PIXELS));
}
function applyPlotResolution(force){
  if (isExporting) return;
  const px = desiredPlotPixels();
  if (!force && px === canvas.width) return;
  canvas.width = px;
  canvas.height = px;
  render();
}
let plotResolutionTimer = null;
function schedulePlotResolution(){
  const p = livePane;
  if (!p){ clearTimeout(plotResolutionTimer); plotResolutionTimer = setTimeout(() => applyPlotResolution(false), 120); return; }
  clearTimeout(p.resTimer);
  p.resTimer = setTimeout(() => withPane(p, () => applyPlotResolution(false)), 120);
}
function getPlotGeometry(size){
  return { cx: size / 2, cy: size / 2, R: size * PLOT_RADIUS_RATIO };
}
const PLOT_LABEL_MARGIN = 16;
function paneObstacles(p){
  const out = { l: 0, r: 0 };
  const col = document.getElementById('zwin');
  if (!p || !col || col.classList.contains('off') || !windowState.on) return out;
  const zr = col.getBoundingClientRect(), wr = p.wrap.getBoundingClientRect();
  const ov = Math.min(zr.right, wr.right) - Math.max(zr.left, wr.left);
  if (ov <= 0) return out;
  if (zr.left + zr.width / 2 > wr.left + wr.width / 2) out.r = ov + 6; else out.l = ov + 6;
  return out;
}
function paneScaleSpace(p){
  const dsc = p && p.dscale;
  return dsc && dsc.classList.contains('visible') ? dsc.offsetWidth + 16 : 0;
}
const MIN_CIRCLE = 110;
const COMPACT_AT = 200;
function syncScaleCompact(dsc, w, ob, force){
  if (!dsc || !dsc.classList.contains('visible')) return;
  const k = 1 - 2 * PLOT_LABEL_MARGIN / PLOT_LOGICAL;
  const fullFree = (w - ob.l - ob.r - (86 + 16)) / k;
  const base = dsc._baseCompact = dsc._baseCompact ? fullFree < COMPACT_AT + 30 : fullFree < COMPACT_AT;
  const on = dsc.classList.contains('compact');
  const want = !!force || base;
  if (want !== on){
    dsc.classList.toggle('compact', want);
    const units = dsc.querySelector('.ds-units');
    dsc.title = want ? ('Плотность' + (units ? ', ' + units.dataset.txt.replace(/\n/g, ' ') : '')) : '';
  }
}
const CIRC_DISK = 0.447;
const CIRC_EDGE = { t: 0.487, b: 0.498, s: 0.487 };
const PANE_LEVELS = 4;
function paneOverlayRects(p){
  const wrap = p.wrap, wr = wrap.getBoundingClientRect();
  const ox = wr.left + wrap.clientLeft, oy = wr.top + wrap.clientTop;
  const w = wrap.clientWidth, h = wrap.clientHeight;
  const rects = [], fixed = [];
  const add = (el, arr, pad = 3) => {
    if (!el || el.hidden || !el.offsetWidth || !el.offsetHeight) return;
    const r = el.getBoundingClientRect();
    const q = { x0: r.left - ox - pad, y0: r.top - oy - pad, x1: r.right - ox + pad, y1: r.bottom - oy + pad };
    if (q.x1 <= 0 || q.y1 <= 0 || q.x0 >= w || q.y0 >= h) return;
    arr.push(q);
  };
  const root = p.root;
  ['.zoom-controls', '.zoom-badge.visible', '.overlay-controls'].forEach(sel => add(root.querySelector(sel), fixed));
  root.querySelectorAll('.pane-over > *').forEach(e => add(e, rects));
  add(root.querySelector('.pane-legend.visible'), rects);
  if (p.cond && !p.cond.classList.contains('cond-off')) add(p.cond, rects);
  const ob = paneObstacles(p);
  if (ob.l) fixed.push({ x0: -20, y0: -20, x1: ob.l, y1: h + 20 });
  if (ob.r) fixed.push({ x0: w - ob.r, y0: -20, x1: w + 20, y1: h + 20 });
  const d = p.dscale;
  let strip = null;
  if (d && d.classList.contains('visible') && d.offsetWidth){
    const r = d.getBoundingClientRect();
    const x0 = r.left - ox - 4, x1 = r.right - ox + 8;
    let t = 0, b = h;
    rects.concat(fixed).forEach(q => {
      if (q.x1 <= x0 || q.x0 >= x1) return;
      if ((q.y0 + q.y1) / 2 < h / 2) t = Math.max(t, q.y1); else b = Math.min(b, q.y0);
    });
    if (b - t < 100) b = Math.min(h, t + 100);
    strip = { x0, y0: t, x1, y1: b };
    rects.push(strip);
  }
  return { w, h, ox, oy, ob, rects: rects.concat(fixed), fixed, base: strip ? fixed.concat([{ x0: strip.x0, y0: -20, x1: strip.x1, y1: h + 20 }]) : fixed };
}
function circleSizeAt(cx, cy, w, h, rects){
  let s = Math.min((cx - 1) / CIRC_EDGE.s, (w - cx - 1) / CIRC_EDGE.s, (cy - 1) / CIRC_EDGE.t, (h - cy - 1) / CIRC_EDGE.b);
  for (let i = 0; i < rects.length && s > 0; i++){
    const r = rects[i];
    const dx = Math.max(r.x0 - cx, 0, cx - r.x1), dy = Math.max(r.y0 - cy, 0, cy - r.y1);
    s = Math.min(s, (Math.hypot(dx, dy) - 2) / CIRC_DISK);
    if (r.x0 - 7 < cx && r.x1 + 7 > cx){
      if (r.y1 <= cy) s = Math.min(s, (cy - r.y1) / CIRC_EDGE.t);
      else if (r.y0 >= cy) s = Math.min(s, (r.y0 - cy) / CIRC_EDGE.b);
    }
    if (r.y0 - 7 < cy && r.y1 + 7 > cy){
      if (r.x1 <= cx) s = Math.min(s, (cx - r.x1) / CIRC_EDGE.s);
      else if (r.x0 >= cx) s = Math.min(s, (r.x0 - cx) / CIRC_EDGE.s);
    }
  }
  return Math.max(0, s);
}
function solveCircles(items, axis){
  const minWH = Math.min(...items.map(it => Math.min(it.w, it.h)));
  const g = Math.max(3, Math.round(minWH / 90));
  const TOL = 2;
  const grid = (a, b, pref) => { const out = []; let v = pref - Math.floor((pref - a) / g) * g; if (v <= a) v += g; for (; v < b; v += g) out.push(v); return out; };
  const bestAlong = (it, fixedV, isX) => {
    const n = isX ? it.h : it.w, out = [];
    let best = 0;
    for (const v of grid(0, n, isX ? it.pref.y : it.pref.x)){
      const sz = isX ? circleSizeAt(fixedV, v, it.w, it.h, it.rects) : circleSizeAt(v, fixedV, it.w, it.h, it.rects);
      out.push([v, sz]);
      if (sz > best) best = sz;
    }
    return { s: best, list: out };
  };
  const pickNear = (list, need, pref) => {
    let bv = null, bd = Infinity;
    list.forEach(([v, sz]) => { if (sz >= need - 0.01 && Math.abs(v - pref) < bd){ bd = Math.abs(v - pref); bv = v; } });
    return bv;
  };
  if (!axis){
    const it = items[0];
    const xs = [];
    let S = 0;
    for (const x of grid(0, it.w, it.pref.x)){ const r = bestAlong(it, x, true); xs.push([x, r]); if (r.s > S) S = r.s; }
    const need = Math.max(0, S - TOL);
    let best = null, bd = Infinity;
    xs.forEach(([x, r]) => r.list.forEach(([y, sz]) => {
      if (sz < need) return;
      const d = Math.hypot(x - it.pref.x, y - it.pref.y);
      if (d < bd){ bd = d; best = { x, y, s: sz }; }
    }));
    if (!best) return { S: 0, c: [{ x: it.w / 2, y: it.h / 2 }] };
    return { S: best.s, c: [{ x: best.x, y: best.y }] };
  }
  const isX = axis === 'x';
  const lo = isX ? 0 : Math.max(...items.map(it => it.top));
  const hi = isX ? Math.min(...items.map(it => it.w)) : Math.min(...items.map(it => it.top + it.h));
  const rows = [];
  let S = 0;
  const prefV = items.reduce((a, it) => a + (isX ? it.pref.x : it.top + it.pref.y), 0) / items.length;
  for (const V of grid(lo, hi, prefV)){
    const per = items.map(it => bestAlong(it, isX ? V : V - it.top, !isX ? false : true));
    const sj = Math.min(...per.map(r => r.s));
    rows.push([V, sj, per]);
    if (sj > S) S = sj;
  }
  const need = Math.max(0, S - TOL);
  let row = null, bd = Infinity;
  rows.forEach(r => { if (r[1] >= need && Math.abs(r[0] - prefV) < bd){ bd = Math.abs(r[0] - prefV); row = r; } });
  if (!row) return { S: 0, c: items.map(it => ({ x: it.w / 2, y: it.h / 2 })) };
  const Sj = row[1];
  const c = items.map((it, k) => {
    const v = isX ? row[0] : row[0] - it.top;
    const u = pickNear(row[2][k].list, Sj, isX ? it.pref.y : it.pref.x);
    return isX ? { x: v, y: u != null ? u : it.h / 2 } : { x: u != null ? u : it.w / 2, y: v };
  });
  return { S: Sj, c };
}
function setPaneLevel(p, L){
  const root = p.root;
  for (let i = 1; i < PANE_LEVELS; i++) root.classList.toggle('pc' + i, L >= i);
  root.dataset.pc = L;
  const d = p.dscale;
  if (d && d.classList.contains('visible')){
    const w = p.wrap.clientWidth, ob = paneObstacles(p);
    syncScaleCompact(d, w, ob, L >= 3);
  }
  placeCondCaption(p, L);
  layoutPaneOverlays(p, true);
}
function placeCondCaption(p, L){
  const el = p.cond;
  if (!el || el.hidden) return;
  el.classList.toggle('cond-off', L >= 3);
  const txt = L >= 2 && el.dataset.short ? el.dataset.short : (el.dataset.full || el.textContent);
  if (el.textContent !== txt) el.textContent = txt;
  el.classList.remove('cond-row');
  el.style.left = el.style.right = '';
  if (L < 1 || L >= 3) return;
  const rr = p.root.getBoundingClientRect();
  const z = p.root.querySelector('.zoom-controls'), zb = p.root.querySelector('.zoom-badge.visible'), oc = p.root.querySelector('.overlay-controls');
  const vis = e => e && e.offsetWidth && e.offsetHeight;
  let left = 10, right = 10;
  [z, zb].forEach(e => { if (vis(e)) left = Math.max(left, e.getBoundingClientRect().right - rr.left + 8); });
  if (vis(oc)) right = Math.max(right, rr.right - oc.getBoundingClientRect().left + 8);
  if (rr.width - left - right < 110) return;
  el.classList.add('cond-row');
  el.style.left = left + 'px'; el.style.right = right + 'px';
  if (el.scrollHeight > el.clientHeight + 1 || el.offsetHeight > 34){
    el.classList.remove('cond-row');
    el.style.left = el.style.right = '';
  }
}
function layoutPaneCircles(p){
  const ps = p && panes.length && splitTwoPanes() ? visiblePanes() : [p];
  const axis = ps.length > 1 ? (splitMode === 'h' ? 'x' : 'y') : null;
  const prefOf = (q, w, h, ob) => {
    let scaleW = paneScaleSpace(q);
    if (axis === 'x') scaleW = Math.max(...ps.map(paneScaleSpace));
    const l = ob.l + scaleW, r = ob.r;
    return { x: clamp((l + w - r) / 2, w * 0.3, w * 0.7), y: h / 2 };
  };
  const measure = () => ps.map(q => {
    const m = paneOverlayRects(q);
    const wr = q.wrap.getBoundingClientRect();
    return { q, w: m.w, h: m.h, rects: m.rects, fixed: m.fixed, base: m.base, ob: m.ob, top: wr.top + q.wrap.clientTop, pref: prefOf(q, m.w, m.h, m.ob) };
  });
  const solve = (items, key) => solveCircles(items.map(it => ({ w: it.w, h: it.h, top: it.top, pref: it.pref, rects: it[key] })), axis);
  const res = [];
  let free = null;
  for (let L = 0; L < PANE_LEVELS; L++){
    ps.forEach(q => setPaneLevel(q, L));
    const items = measure();
    if (!free) free = solve(items, 'base').S;
    const r = solve(items, 'rects');
    res.push({ L, r, items });
    if (r.S >= free * 0.92 || r.S >= free - 10) break;
  }
  let pick = res[0];
  const GAIN = [0, 0.04, 0.05, 0.1];
  res.forEach(x => { if (x.r.S > pick.r.S * (1 + GAIN[x.L])) pick = x; });
  if (pick !== res[res.length - 1]) ps.forEach(q => setPaneLevel(q, pick.L));
  const out = new Map();
  ps.forEach((q, k) => {
    const it = pick.items[k];
    let size = Math.floor(pick.r.S);
    let cx = pick.r.c[k].x, cy = pick.r.c[k].y;
    if (size < MIN_CIRCLE){ size = Math.min(MIN_CIRCLE, Math.floor(Math.min(it.w, it.h))); cx = it.pref.x; cy = it.h / 2; }
    out.set(q, { w: it.w, h: it.h, ob: it.ob, size, left: cx - size / 2, top: cy - size / 2, level: pick.L });
  });
  return out;
}
let fitBusy = false, circleRefitRaf = 0;
function scheduleCircleRefit(){
  if (circleRefitRaf || fitBusy) return;
  circleRefitRaf = requestAnimationFrame(() => {
    circleRefitRaf = 0;
    if (isExporting || !panes.length) return;
    const p0 = visiblePanes()[0];
    if (p0 && p0.wrap.clientWidth) withPane(p0, () => fitCanvasToContainer());
  });
}
function fitCanvasToContainer(){
  if (fitBusy) return;
  fitBusy = true;
  try {
    const p = livePane;
    if (!p){ placeCanvasIn(chartCanvasWrap, canvas, singleCircleFit()); return; }
    const m = layoutPaneCircles(p);
    syncTwinScaleSpace();
    m.forEach((f, q) => withPane(q, () => {
      q.root.style.setProperty('--ob-l', f.ob.l + 'px');
      q.root.style.setProperty('--ob-r', f.ob.r + 'px');
      placeCanvasIn(q.wrap, q.plot, f);
      applyPlotResolution(false);
      layoutPaneOverlays(q);
    }));
  } finally { fitBusy = false; }
}
function singleCircleFit(){
  const w = chartCanvasWrap.clientWidth, h = chartCanvasWrap.clientHeight;
  const size = Math.max(MIN_CIRCLE, Math.floor(Math.min(w, h) - 6));
  return { w, h, size, left: (w - size) / 2, top: (h - size) / 2 };
}
function placeCanvasIn(wrap, cv, f){
  const dpr = winOf(cv).devicePixelRatio || 1;
  const N = Math.max(1, Math.round(f.size * dpr));
  const cssSize = N / dpr;
  const wr = wrap.getBoundingClientRect();
  const ox = wr.left + wrap.clientLeft, oy = wr.top + wrap.clientTop;
  const snap = (base, v) => Math.round((base + v) * dpr) / dpr - base;
  cv._devPx = N;
  cv.style.marginLeft = '';
  cv.style.left = snap(ox, Math.round(f.left)).toFixed(6) + 'px';
  cv.style.top = snap(oy, Math.round(f.top + (f.size - cssSize) / 2)).toFixed(6) + 'px';
  cv.style.width = cssSize.toFixed(6) + 'px';
  cv.style.height = cssSize.toFixed(6) + 'px';
}

const COLOR_RAMP_STOPS = [
  [0.00,[228,232,237]],
  [0.12,[206,232,238]],
  [0.30,[168,231,200]],
  [0.47,[136,226,158]],
  [0.60,[168,229,112]],
  [0.77,[246,224,60]],
  [0.89,[252,140,28]],
  [1.00,[227,28,26]]
];
function stopsRGB(stops, tt){
  const x = clamp(tt, 0, 1);
  for (let i = 0; i < stops.length - 1; i++){
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (x >= t0 && x <= t1){
      const k = (x - t0) / (t1 - t0 || 1);
      return [Math.round(c0[0] + (c1[0] - c0[0]) * k), Math.round(c0[1] + (c1[1] - c0[1]) * k), Math.round(c0[2] + (c1[2] - c0[2]) * k)];
    }
  }
  return stops[stops.length - 1][1].slice();
}
function hslToRgb(h, s, l){
  const a = s * Math.min(l, 1 - l);
  const f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
}
const CONTOUR_PALETTES = {
  std: { name: 'Обычная', stops: COLOR_RAMP_STOPS },
  whiteRed: { name: 'Белый — красный', hsl: true },
  spectral: { name: 'Синий — красный', stops: RAMPS.spectral },
  viridis: { name: 'Виридис', stops: RAMPS.viridis },
  heat: { name: 'Тёплая', stops: RAMPS.heat },
  gray: { name: 'Серая', stops: [[0, [247, 247, 245]], [1, [46, 46, 44]]] }
};
function paletteRGB(name, tt){
  const p = CONTOUR_PALETTES[name] || CONTOUR_PALETTES.std;
  const x = clamp(tt, 0, 1);
  const dark = typeof diagDark === 'function' && diagDark();
  if (dark && name === 'gray') return stopsRGB([[0, [44, 47, 52]], [1, [236, 237, 233]]], x);
  const c = p.hsl ? hslToRgb(240 * (1 - x), 1 - Math.pow(1 - x, 3), 1 - x / 2) : stopsRGB(p.stops, x);
  return dark ? paletteOnDark(c) : c;
}
const DARK_CIRCLE_RGB = [32, 35, 40];
function paletteOnDark(c){
  const w = Math.min(c[0], c[1], c[2]) / 255;
  const k = Math.pow(clamp((w - 0.68) / 0.22, 0, 1), 0.85);
  if (!k) return c;
  return c.map((v, i) => Math.round(v * (1 - k) + DARK_CIRCLE_RGB[i] * k));
}
function colorRampRGB(tt){ return paletteRGB(contourOpt.palette, tt); }
function paletteCss(name, dir){
  const parts = [];
  for (let i = 0; i <= 12; i++){ const c = paletteRGB(name, i / 12); parts.push(`rgb(${c.join(',')}) ${(i / 12 * 100).toFixed(1)}%`); }
  return `linear-gradient(${dir || '90deg'}, ${parts.join(', ')})`;
}

const CONTOUR_DEFAULTS = { on: true, style: 'smooth', calc: 'auto', circle: 1, intervals: 10, rangeAuto: true, min: 0, max: 6,
  smoothRange: null, palette: 'std', fade: 0, units: 'count' };
let contourOpt = { ...CONTOUR_DEFAULTS };
let contourUnitsOverride = null;
const CONTOUR_STYLES = { smooth: 'Плавный', filled: 'Ступени', lines: 'Линии', filledLines: 'Ступени и линии' };
let smoothContourStrength = 30;
function isContourOff(){ return !contourOpt.on; }
function smoothRangeManual(){
  const r = contourOpt.smoothRange;
  return !contourStepped() && !!r && Number.isFinite(r.min) && Number.isFinite(r.max) && r.max > r.min;
}
function contourStepped(){ return contourOpt.style !== 'smooth'; }
function contourFilled(){ return contourOpt.style === 'smooth' || contourOpt.style === 'filled' || contourOpt.style === 'filledLines'; }
function contourIntervals(){ return clamp(Math.round(Number(contourOpt.intervals) || 10), 2, 30); }
function contourParamsFor(value){
  const s = clamp(Number(value), 1, 100) / 100;
  return {
    sigma: 0.10 - 0.05 * s,
    threshold: 0.10 - 0.06 * s,
    gain: 0.75 + 3.05 * s,
    alpha: 0.55 + 0.95 * s,
    power: 0.95 - 0.38 * s
  };
}
function getContourParams(){ return contourParamsFor(contourStrengthEl.value); }
function densitySpecFor(value){
  const o = contourOpt;
  if (o.calc === 'fisher' || o.calc === 'schmidt'){
    const c = clamp(Number(o.circle) || 1, 0.25, 10);
    return { kind: o.calc, c, key: o.calc + ':' + c };
  }
  const sigma = contourParamsFor(value).sigma;
  return { kind: 'auto', sigma, key: 'a:' + sigma.toFixed(4) };
}
function densitySpec(){ return densitySpecFor(contourStepped() || smoothRangeManual() ? smoothContourStrength : contourStrengthEl.value); }
function smoothKernelWindowPct(spec){
  if (!spec || spec.kind !== 'auto') return null;
  const s = Math.max(1e-4, 2 * Math.atan(spec.sigma));
  return 100 * s * s;
}
function densityUnitsText(spec){
  if (!spec) spec = densitySpec();
  if (contourOpt.units === 'count' && !contourUnitsOverride) return 'эффективное число замеров';
  return spec.kind === 'auto' ? '% замеров на 1 % площади' : '% замеров в окне ' + fmtTrim(spec.c, 2) + ' %';
}
function isDensityScaleOn(){ return !!(densityScaleEnabledEl && densityScaleEnabledEl.checked); }
function niceStepUp(x){
  if (!(x > 0)) return 0.1;
  const dec = x >= 0.1 ? 1 : x >= 0.01 ? 2 : 3;
  const f = Math.pow(10, dec);
  return Math.ceil(x * f - 1e-9) / f;
}
function contourAutoBands(topAbs){
  const N = contourIntervals();
  const rel = (contourUnitsOverride || contourOpt.units) === 'rel';
  if (rel) return { N, min: 0, max: 100, step: 100 / N, rel };
  const step = niceStepUp((topAbs > 0 ? topAbs : 1) / N);
  return { N, min: 0, max: step * N, step, rel };
}
function contourBands(topAbs){
  if (contourOpt.rangeAuto) return contourAutoBands(topAbs);
  const N = contourIntervals();
  const hi = Number(contourOpt.max);
  const max = Number.isFinite(hi) && hi > 0 ? hi : 1;
  const lo = clamp(Number(contourOpt.min) || 0, 0, max * 0.999);
  return { N, min: lo, max, step: (max - lo) / N, rel: (contourUnitsOverride || contourOpt.units) === 'rel' };
}
function bandColor(k, N){ return paletteRGB(contourOpt.palette, N > 1 ? k / (N - 1) : 1); }

function drawBase(cx, cy, R){
  ctx.clearRect(0, 0, PLOT_LOGICAL, PLOT_LOGICAL);
  if (plotExportRender){
    ctx.fillStyle = snapBg();
    ctx.fillRect(0, 0, PLOT_LOGICAL, PLOT_LOGICAL);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = tcol('#ffffff', '#202328');
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = tcol('#111', '#c9ccc6');
  ctx.stroke();
}
function drawGridOverlay(cx, cy, R){
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = tcol('rgba(120,120,120,0.22)', 'rgba(200,204,198,0.16)');
  ctx.lineWidth = 1;
  if (gridKind === 'equatorial') drawEquatorialNet(cx, cy, R);
  else {
    for (let a = 0; a < 360; a += 10){
      const tt = deg2rad(a);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + R * Math.sin(tt), cy - R * Math.cos(tt));
      ctx.stroke();
    }
    for (let i = 1; i <= 9; i++){
      const rr = projR(deg2rad(i * 10)) * R;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
  const labels = [['N', cx, cy - R - 42], ['E', cx + R + 44, cy + 6], ['S', cx, cy + R + 54], ['W', cx - R - 44, cy + 6]];
  ctx.fillStyle = tcol('#1d1d1b', '#e3e5e0');
  ctx.font = '36px ' + canvasFontFamily();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  labels.forEach(([txt, x, y]) => ctx.fillText(txt, x, y));
  for (let a = 0; a < 360; a += 10){
    const tt = deg2rad(a);
    const r1 = R + (a % 90 === 0 ? 3 : 0);
    const r2 = R + (a % 30 === 0 ? 16 : 10);
    ctx.beginPath();
    ctx.moveTo(cx + r1 * Math.sin(tt), cy - r1 * Math.cos(tt));
    ctx.lineTo(cx + r2 * Math.sin(tt), cy - r2 * Math.cos(tt));
    ctx.lineWidth = 3;
    ctx.strokeStyle = tcol('#111', '#c9ccc6');
    ctx.stroke();
  }
  if (showAzLabels){
    const scale = !plotExportRender && canvas.offsetWidth ? canvas.offsetWidth / PLOT_LOGICAL : 1;
    const f = clamp(Math.round(9.5 / scale), 19, 36);
    ctx.fillStyle = tcol('#5f625d', '#9a9e98');
    ctx.font = f + 'px ' + canvasFontFamily();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rr = R + 18 + f * 0.62;
    for (let a = 10; a < 360; a += 10){
      if (a % 90 === 0) continue;
      const tt = deg2rad(a);
      ctx.fillText(String(a), cx + rr * Math.sin(tt), cy - rr * Math.cos(tt));
    }
  }
}
function drawEquatorialNet(cx, cy, R){
  const pathOf = vecs => {
    ctx.beginPath();
    vecs.forEach((v, i) => {
      const q = projectDownDir(v.n, v.e, v.d);
      const x = cx + q.x * R, y = cy + q.y * R;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.stroke();
  };
  const N = 72;
  for (let dip = 10; dip <= 90; dip += 10){
    const d = deg2rad(dip);
    [1, -1].forEach(side => {
      if (dip === 90 && side < 0) return;
      const vecs = [];
      for (let i = 0; i <= N; i++){
        const t = Math.PI * i / N;
        vecs.push({ n: Math.cos(t), e: side * Math.sin(t) * Math.cos(d), d: Math.sin(t) * Math.sin(d) });
      }
      pathOf(vecs);
    });
  }
  for (let b = 10; b <= 80; b += 10){
    const bb = deg2rad(b);
    [1, -1].forEach(ax => {
      const vecs = [];
      for (let i = 0; i <= N; i++){
        const ph = Math.PI * i / N;
        vecs.push({ n: ax * Math.cos(bb), e: Math.sin(bb) * Math.cos(ph), d: Math.sin(bb) * Math.sin(ph) });
      }
      pathOf(vecs);
    });
  }
}

let densityGridGeom = null;
function getDensityGridGeometry(){
  const n = DENSITY_GRID_N;
  if (densityGridGeom && densityGridGeom.n === n && densityGridGeom.tag === hemiTag()) return densityGridGeom;
  const inside = new Uint8Array(n * n);
  const vn = new Float64Array(n * n), ve = new Float64Array(n * n), vd = new Float64Array(n * n);
  for (let iy = 0; iy < n; iy++){
    const y = -1 + 2 * iy / (n - 1);
    for (let ix = 0; ix < n; ix++){
      const x = -1 + 2 * ix / (n - 1);
      const r = Math.hypot(x, y);
      if (r > 1) continue;
      const plunge = Math.PI / 2 - projTheta(r);
      const trend = Math.atan2(x, -y);
      const cosP = Math.cos(plunge);
      const i = iy * n + ix;
      inside[i] = 1;
      const sgn = upperHemisphere ? -1 : 1;
      vn[i] = sgn * cosP * Math.cos(trend);
      ve[i] = sgn * cosP * Math.sin(trend);
      vd[i] = Math.sin(plunge);
    }
  }
  densityGridGeom = { n, upper: upperHemisphere, tag: hemiTag(), inside, vn, ve, vd };
  return densityGridGeom;
}
const CONE_RIM_SAMPLES = 24;
const CONE_ARC_SAMPLES = 9;
function coneCellBoxes(p, psiMax, n){
  const u = anyPerpendicular(p);
  const w = { n: p.e * u.d - p.d * u.e, e: p.d * u.n - p.n * u.d, d: p.n * u.e - p.e * u.n };
  const cosPsi = Math.cos(psiMax), sinPsi = Math.sin(psiMax);
  const boxes = [null, null];
  const expand = (side, dn, de, dd) => {
    const q = projectDownDir(dn, de, dd);
    const ix = (q.x + 1) / 2 * (n - 1);
    const iy = (q.y + 1) / 2 * (n - 1);
    const b = boxes[side];
    if (!b) boxes[side] = { x0: ix, x1: ix, y0: iy, y1: iy };
    else {
      if (ix < b.x0) b.x0 = ix; else if (ix > b.x1) b.x1 = ix;
      if (iy < b.y0) b.y0 = iy; else if (iy > b.y1) b.y1 = iy;
    }
  };
  const addDir = (dn, de, dd) => { if (dd >= 0) expand(0, dn, de, dd); else expand(1, -dn, -de, -dd); };
  addDir(p.n, p.e, p.d);
  for (let i = 0; i < CONE_RIM_SAMPLES; i++){
    const a = 2 * Math.PI * i / CONE_RIM_SAMPLES;
    const ca = Math.cos(a), sa = Math.sin(a);
    addDir(p.n * cosPsi + (u.n * ca + w.n * sa) * sinPsi, p.e * cosPsi + (u.e * ca + w.e * sa) * sinPsi, p.d * cosPsi + (u.d * ca + w.d * sa) * sinPsi);
  }
  const hlen = Math.hypot(p.n, p.e);
  if (hlen > 1e-9 && cosPsi < hlen){
    const phiMax = Math.acos(clamp(cosPsi / hlen, -1, 1));
    const tBase = Math.atan2(p.e, p.n);
    for (let i = 0; i < CONE_ARC_SAMPLES; i++){
      const phi = -phiMax + 2 * phiMax * i / (CONE_ARC_SAMPLES - 1);
      const tt = tBase + phi;
      const hn = Math.cos(tt), he = Math.sin(tt);
      expand(0, hn, he, 0);
      expand(1, -hn, -he, 0);
    }
  }
  return boxes;
}
function extendDensityPastRim(values, inside, n){
  const step = 2 / (n - 1);
  const rMax = 1 + 2.5 * step;
  const sample = (x, y) => {
    const fx = (x + 1) / step, fy = (y + 1) / step;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    let sum = 0, wsum = 0;
    for (let dy = 0; dy <= 1; dy++){
      for (let dx = 0; dx <= 1; dx++){
        const ix = x0 + dx, iy = y0 + dy;
        if (ix < 0 || iy < 0 || ix >= n || iy >= n) continue;
        const i = iy * n + ix;
        if (!inside[i]) continue;
        const w = (dx ? fx - x0 : 1 - (fx - x0)) * (dy ? fy - y0 : 1 - (fy - y0)) + 1e-9;
        sum += values[i] * w; wsum += w;
      }
    }
    return wsum > 0 ? sum / wsum : 0;
  };
  for (let iy = 0; iy < n; iy++){
    const y = -1 + iy * step;
    for (let ix = 0; ix < n; ix++){
      const i = iy * n + ix;
      if (inside[i]) continue;
      const x = -1 + ix * step;
      const r2 = x * x + y * y;
      if (r2 <= 1 || r2 > rMax * rMax) continue;
      values[i] = sample(-x / r2, -y / r2);
    }
  }
}
function densityKernel(spec){
  const geom = getDensityGridGeometry();
  let K = 0, psiMax, flat = false;
  if (spec.kind === 'fisher'){
    K = 100 / spec.c;
    psiMax = Math.min(Math.PI / 2, 2 * Math.acos(1 - spec.c / 100));
  } else if (spec.kind === 'schmidt'){
    psiMax = Math.acos(1 - spec.c / 100);
    flat = true;
  } else {
    const sigmaAng = Math.max(1e-4, 2 * Math.atan(spec.sigma));
    K = 1 / (sigmaAng * sigmaAng);
    psiMax = Math.min(Math.PI / 2, 3 * sigmaAng);
  }
  const minCos = Math.cos(psiMax);
  const LUT_N = 2048;
  const lut = new Float64Array(LUT_N + 1);
  const cosSpan = 1 - minCos;
  for (let i = 0; i <= LUT_N; i++) lut[i] = flat ? 1 : Math.exp(K * (minCos + cosSpan * (i + 0.5) / LUT_N - 1));
  const unit = spec.kind === 'auto' ? K / (1 - Math.exp(-K)) : 100;
  return { geom, psiMax, minCos, lut, lutScale: LUT_N / (cosSpan || 1), K, unit };
}
function rowConeBoxes(row, kern){
  const key = kern.psiMax + '|' + kern.geom.n + '|' + kern.geom.tag;
  if (row._cbKey !== key){ row._cb = coneCellBoxes(row.pole, kern.psiMax, kern.geom.n); row._cbKey = key; }
  return row._cb;
}
function addPoleDensity(values, kern, p, weight, boxesIn){
  const { geom, psiMax, minCos, lut, lutScale } = kern;
  const n = geom.n;
  const { inside, vn, ve, vd } = geom;
  const pad = 2;
  const pn = p.n, pe = p.e, pd = p.d;
  const boxes = boxesIn || coneCellBoxes(p, psiMax, n);
  for (let b = 0; b < 2; b++){
    const box = boxes[b];
    if (!box) continue;
    const ixMin = Math.max(0, Math.floor(box.x0 - pad)), ixMax = Math.min(n - 1, Math.ceil(box.x1 + pad));
    const iyMin = Math.max(0, Math.floor(box.y0 - pad)), iyMax = Math.min(n - 1, Math.ceil(box.y1 + pad));
    for (let iy = iyMin; iy <= iyMax; iy++){
      const rowOffset = iy * n;
      for (let ix = ixMin; ix <= ixMax; ix++){
        const i = rowOffset + ix;
        if (!inside[i]) continue;
        let c = vn[i] * pn + ve[i] * pe + vd[i] * pd;
        if (c < 0) c = -c;
        if (c < minCos) continue;
        values[i] += weight * lut[((c - minCos) * lutScale) | 0];
      }
    }
  }
}
function densityGridMax(values, inside){
  let maxVal = 0;
  for (let i = 0; i < values.length; i++) if (inside[i] && values[i] > maxVal) maxVal = values[i];
  return maxVal;
}
function computeDensityGrid(rows, spec, useWeights, base){
  const kern = densityKernel(spec);
  const { n, inside } = kern.geom;
  let raw, W = 0;
  const wOf = row => useWeights ? (row.w || 1) : 1;
  if (base){
    raw = base.raw.slice();
    W = base.W;
    base.removed.forEach(row => { const w = wOf(row); W -= w; addPoleDensity(raw, kern, row.pole, -w, rowConeBoxes(row, kern)); });
    base.added.forEach(row => { const w = wOf(row); W += w; addPoleDensity(raw, kern, row.pole, w, rowConeBoxes(row, kern)); });
    for (let i = 0; i < raw.length; i++) if (raw[i] < 1e-12) raw[i] = 0;
  } else {
    raw = new Float64Array(n * n);
    for (let k = 0; k < rows.length; k++){
      const row = rows[k];
      const w = wOf(row);
      W += w;
      addPoleDensity(raw, kern, row.pole, w, rowConeBoxes(row, kern));
    }
  }
  const values = raw.slice();
  const maxVal = densityGridMax(values, inside);
  extendDensityPastRim(values, inside, n);
  const units = contourUnitsOverride || contourOpt.units;
  const scale = units === 'count' ? 1 : (W > 0 ? kern.unit / W : 0);
  return { values, raw, maxVal, n, scale, maxDensity: maxVal * scale, W, spec };
}
let densityCache = null;
function getCachedDensityGrid(rows, spec){
  const baseKey = spec.key + '|' + (contourUnitsOverride || contourOpt.units) + '|' + terzaghiCacheTag() + '|' + hemiTag() + '|' + rowsVersion;
  const key = subsetCacheKeyForDensity() + '|' + baseKey;
  if (densityCache && densityCache.key === key && densityCache.rows === rows) return densityCache.result;
  let base = null;
  if (densityCache && densityCache.baseKey === baseKey && densityCache.result && densityCache.result.raw){
    const prev = densityCache.rows;
    const now = new Set(rows), was = new Set(prev);
    const added = rows.filter(r => !was.has(r));
    if (added.length < rows.length){
      const removed = prev.filter(r => !now.has(r));
      if (added.length + removed.length < rows.length) base = { raw: densityCache.result.raw, W: densityCache.result.W, added, removed };
    }
  }
  const result = computeDensityGrid(rows, spec, terzaghiActive(), base);
  densityCache = { key, baseKey, rows, result };
  return result;
}
function subsetCacheKeyForDensity(){ return subsetCache.key; }

let densityRasterCanvas = null, densityRasterSource = null, densityRasterKey = '';
function drawDensity(rows, cx, cy, R, normMax, rawRef, topAbs){
  if (isContourOff() || !rows.length) return null;
  const result = getCachedDensityGrid(rows, densitySpec());
  drawDensityResult(result, cx, cy, R, normMax, rawRef, topAbs);
  return result;
}
function densityAt(values, n, gx, gy){
  const x0 = Math.min(n - 2, Math.max(0, Math.floor(gx))), y0 = Math.min(n - 2, Math.max(0, Math.floor(gy)));
  const fx = gx - x0, fy = gy - y0;
  const o = y0 * n + x0;
  return (values[o] * (1 - fx) + values[o + 1] * fx) * (1 - fy) + (values[o + n] * (1 - fx) + values[o + n + 1] * fx) * fy;
}
function drawDensityResult(result, cx, cy, R, normMax, rawRef, topAbs){
  if (!result || !(result.maxVal > 0)) return;
  const refMax = rawRef > 0 ? rawRef : (normMax ? normMax / result.scale : result.maxVal);
  result.shownMax = refMax * result.scale;
  if (contourStepped()){ drawSteppedDensity(result, cx, cy, R, topAbs > 0 ? topAbs : refMax * result.scale); return; }
  if (smoothRangeManual()){ drawSmoothRangeDensity(result, cx, cy, R, topAbs > 0 ? topAbs : refMax * result.scale); return; }
  const params = getContourParams();
  const fade = 1 - clamp(Number(contourOpt.fade) || 0, 0, 0.9);
  const n = result.n;
  const UP = 3;
  const m = (n - 1) * UP + 1;
  const rasterKey = ['s', params.power, params.threshold, params.gain, params.alpha, refMax, contourOpt.palette, fade, diagDark()].join('|');
  if (!(densityRasterCanvas && densityRasterSource === result && densityRasterKey === rasterKey)){
    densityRasterSource = result;
    densityRasterKey = rasterKey;
    if (!densityRasterCanvas || densityRasterCanvas.width !== m){
      densityRasterCanvas = document.createElement('canvas');
      densityRasterCanvas.width = m;
      densityRasterCanvas.height = m;
    }
    const dctx = densityRasterCanvas.getContext('2d');
    const img = dctx.createImageData(m, m);
    const data = img.data;
    const values = result.values;
    for (let iy = 0; iy < m; iy++){
      const y = -1 + 2 * iy / (m - 1);
      const gy = iy / UP;
      const y0 = Math.min(n - 2, Math.floor(gy)), fy = gy - y0;
      const rowOffset = iy * m;
      for (let ix = 0; ix < m; ix++){
        const idx = (rowOffset + ix) * 4;
        const x = -1 + 2 * ix / (m - 1);
        if (x * x + y * y > 1) continue;
        const gx = ix / UP;
        const x0 = Math.min(n - 2, Math.floor(gx)), fx = gx - x0;
        const o = y0 * n + x0;
        const val = (values[o] * (1 - fx) + values[o + 1] * fx) * (1 - fy) + (values[o + n] * (1 - fx) + values[o + n + 1] * fx) * fy;
        let tt = val / refMax;
        tt = Math.pow(Math.max(0, tt), params.power);
        const t2 = (tt - params.threshold) * params.gain;
        if (t2 <= 0) continue;
        const c = Math.min(1, t2);
        const [r, g, b] = colorRampRGB(c);
        data[idx] = r; data[idx + 1] = g; data[idx + 2] = b;
        data[idx + 3] = Math.round(Math.min(0.96, (0.22 + c * 0.70) * Math.min(1, c / 0.05) * params.alpha) * fade * 255);
      }
    }
    dctx.putImageData(img, 0, 0);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(densityRasterCanvas, cx - R, cy - R, 2 * R, 2 * R);
  ctx.restore();
}
function smoothRangeColor(c, A, fade){
  const [r, g, b] = colorRampRGB(c);
  return [r, g, b, Math.min(0.96, (0.22 + c * 0.70) * Math.min(1, c / 0.05) * A) * fade];
}
function drawSmoothRangeDensity(result, cx, cy, R, topAbs){
  const { min, max } = contourOpt.smoothRange;
  const rel = (contourUnitsOverride || contourOpt.units) === 'rel';
  const toU = rel ? 100 * result.scale / (topAbs || 1) : result.scale;
  const A = contourParamsFor(smoothContourStrength).alpha;
  const fade = 1 - clamp(Number(contourOpt.fade) || 0, 0, 0.9);
  const n = result.n;
  const UP = 3;
  const m = (n - 1) * UP + 1;
  const rasterKey = ['r', min, max, toU, A, contourOpt.palette, fade, diagDark()].join('|');
  if (!(densityRasterCanvas && densityRasterSource === result && densityRasterKey === rasterKey)){
    densityRasterSource = result;
    densityRasterKey = rasterKey;
    if (!densityRasterCanvas || densityRasterCanvas.width !== m){
      densityRasterCanvas = document.createElement('canvas');
      densityRasterCanvas.width = m;
      densityRasterCanvas.height = m;
    }
    const dctx = densityRasterCanvas.getContext('2d');
    const img = dctx.createImageData(m, m);
    const data = img.data;
    const values = result.values;
    const span = max - min;
    for (let iy = 0; iy < m; iy++){
      const y = -1 + 2 * iy / (m - 1);
      for (let ix = 0; ix < m; ix++){
        const x = -1 + 2 * ix / (m - 1);
        if (x * x + y * y > 1) continue;
        const u = densityAt(values, n, ix / UP, iy / UP) * toU;
        const c = (u - min) / span;
        if (c <= 0) continue;
        const q = smoothRangeColor(Math.min(1, c), A, fade);
        const idx = (iy * m + ix) * 4;
        data[idx] = q[0]; data[idx + 1] = q[1]; data[idx + 2] = q[2]; data[idx + 3] = Math.round(q[3] * 255);
      }
    }
    dctx.putImageData(img, 0, 0);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(densityRasterCanvas, cx - R, cy - R, 2 * R, 2 * R);
  ctx.restore();
}
function drawSteppedDensity(result, cx, cy, R, topAbs){
  const bands = contourBands(topAbs);
  const { N, min, step } = bands;
  const toU = bands.rel ? 100 * result.scale / (topAbs || 1) : result.scale;
  const fade = 1 - clamp(Number(contourOpt.fade) || 0, 0, 0.9);
  const n = result.n;
  if (contourFilled()){
    const pk = ctx.getTransform().a || 1;
    const m = clamp(Math.round(2 * R * pk), 160, 1400);
    const below = false, above = true;
    const rasterKey = ['b', m, N, min, step, toU, contourOpt.palette, fade, diagDark()].join('|');
    if (!(densityRasterCanvas && densityRasterSource === result && densityRasterKey === rasterKey)){
      densityRasterSource = result;
      densityRasterKey = rasterKey;
      if (!densityRasterCanvas || densityRasterCanvas.width !== m){
        densityRasterCanvas = document.createElement('canvas');
        densityRasterCanvas.width = m;
        densityRasterCanvas.height = m;
      }
      const cols = [];
      for (let k = 0; k < N; k++) cols.push(bandColor(k, N));
      const a8 = Math.round(255 * fade);
      const dctx = densityRasterCanvas.getContext('2d');
      const img = dctx.createImageData(m, m);
      const data = img.data;
      const values = result.values;
      const gk = (n - 1) / 2;
      for (let iy = 0; iy < m; iy++){
        const y = -1 + 2 * (iy + 0.5) / m;
        const gy = (y + 1) * gk;
        for (let ix = 0; ix < m; ix++){
          const x = -1 + 2 * (ix + 0.5) / m;
          if (x * x + y * y > 1) continue;
          const u = densityAt(values, n, (x + 1) * gk, gy) * toU;
          let k = Math.floor((u - min) / step + 1e-9);
          if (k < 0){ if (!below) continue; k = 0; }
          else if (k >= N){ if (!above) continue; k = N - 1; }
          const c = cols[k];
          const idx = (iy * m + ix) * 4;
          data[idx] = c[0]; data[idx + 1] = c[1]; data[idx + 2] = c[2]; data[idx + 3] = a8;
        }
      }
      dctx.putImageData(img, 0, 0);
    }
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(densityRasterCanvas, cx - R, cy - R, 2 * R, 2 * R);
    ctx.restore();
  }
  if (contourOpt.style === 'lines' || contourOpt.style === 'filledLines') drawContourLines(result, cx, cy, R, bands, toU, fade);
}
function drawContourLines(result, cx, cy, R, bands, toU, fade){
  const { N, min, step } = bands;
  const levels = [];
  for (let k = min > 0 ? 0 : 1; k <= N; k++) levels.push({ k, u: min + k * step });
  const key = [N, min, step, toU].join('|');
  if (!result.isoCache || result.isoCache.key !== key){
    const grid = isoGrid(result.values, result.n);
    result.isoCache = { key, lines: levels.map(L => isoSegments(grid, L.u / toU)) };
  }
  const lines = result.isoCache.lines;
  const colored = contourOpt.style === 'lines';
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  levels.forEach((L, i) => {
    const seg = lines[i];
    if (!seg.length) return;
    ctx.beginPath();
    for (let j = 0; j < seg.length; j += 4){
      ctx.moveTo(cx + seg[j] * R, cy + seg[j + 1] * R);
      ctx.lineTo(cx + seg[j + 2] * R, cy + seg[j + 3] * R);
    }
    if (colored){
      const c0 = paletteRGB(contourOpt.palette, N > 1 ? Math.min(1, L.k / N) : 1);
      const c = diagDark() ? c0.map(v => Math.round(v + (228 - v) * 0.35)) : c0.map(v => Math.round(v * 0.8));
      ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${fade})`;
      ctx.lineWidth = 2.2;
    } else {
      ctx.strokeStyle = diagDark() ? `rgba(215,218,212,${0.45 * fade})` : `rgba(30,30,28,${0.5 * fade})`;
      ctx.lineWidth = 1.1;
    }
    ctx.stroke();
  });
  ctx.restore();
}
function isoGrid(values, n){
  const UP = 2, m = (n - 1) * UP + 1;
  const g = new Float32Array(m * m);
  for (let iy = 0; iy < m; iy++) for (let ix = 0; ix < m; ix++) g[iy * m + ix] = densityAt(values, n, ix / UP, iy / UP);
  return { g, m };
}
function isoSegments(grid, level){
  const { g, m } = grid;
  const out = [];
  const k = 2 / (m - 1);
  const rLim = 1 + 2 * k;
  for (let iy = 0; iy < m - 1; iy++){
    const y = -1 + iy * k;
    for (let ix = 0; ix < m - 1; ix++){
      const x = -1 + ix * k;
      const xc = x + k / 2, yc = y + k / 2;
      if (xc * xc + yc * yc > rLim * rLim) continue;
      const o = iy * m + ix;
      const v0 = g[o], v1 = g[o + 1], v2 = g[o + m + 1], v3 = g[o + m];
      const c = (v0 > level ? 1 : 0) | (v1 > level ? 2 : 0) | (v2 > level ? 4 : 0) | (v3 > level ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const t = (a, b) => (level - a) / (b - a);
      const e0 = () => [x + t(v0, v1) * k, y];
      const e1 = () => [x + k, y + t(v1, v2) * k];
      const e2 = () => [x + t(v3, v2) * k, y + k];
      const e3 = () => [x, y + t(v0, v3) * k];
      const add = (p, q) => out.push(p[0], p[1], q[0], q[1]);
      switch (c){
        case 1: case 14: add(e3(), e0()); break;
        case 2: case 13: add(e0(), e1()); break;
        case 3: case 12: add(e3(), e1()); break;
        case 4: case 11: add(e1(), e2()); break;
        case 6: case 9: add(e0(), e2()); break;
        case 7: case 8: add(e3(), e2()); break;
        case 5: case 10: {
          const mid = (v0 + v1 + v2 + v3) / 4 > level;
          if ((c === 5) === mid){ add(e3(), e2()); add(e0(), e1()); } else { add(e3(), e0()); add(e1(), e2()); }
          break;
        }
      }
    }
  }
  return out;
}

const POINT_CHUNK = 128;
function drawPoints(points, cx, cy, R){
  const size = Number(pointSizeEl.value);
  if (size <= 0) return;
  const alpha = clamp(diagPointAlpha, 0.05, 1);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  const dimSet = typeof kinDimRows === 'function' ? kinDimRows() : null;
  const rr = size * 0.8;
  ctx.lineWidth = 1.15;
  ctx.strokeStyle = tcol('rgba(100,100,100,0.9)', 'rgba(20,22,25,0.9)');
  const groups = new Map();
  for (let s0 = 0; s0 < points.length; s0 += POINT_CHUNK){
    const e = Math.min(points.length, s0 + POINT_CHUNK);
    groups.clear();
    for (let i = s0; i < e; i++){
      const p = points[i];
      const a = (dimSet && dimSet.has(p.row) ? 0.3 : 1) * alpha;
      const k = p.color + '|' + a;
      let g = groups.get(k);
      if (!g){ g = { color: p.color, a, idx: [] }; groups.set(k, g); }
      g.idx.push(i);
    }
    for (const g of groups.values()){
      ctx.globalAlpha = g.a;
      ctx.beginPath();
      for (const i of g.idx){
        const p = points[i], px = cx + p.x * R, py = cy + p.y * R;
        ctx.moveTo(px + rr, py);
        ctx.arc(px, py, rr, 0, Math.PI * 2);
      }
      ctx.fillStyle = g.color;
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
const SEL_BLUE = '#1766fa';
const HL_PINK = '#ff168c';
function plotUnitsPerPx(){ return PLOT_LOGICAL / Math.max(60, canvas.offsetWidth || PLOT_LOGICAL); }
function paneShowsSelection(){
  if (!panes.length || !livePane) return true;
  return livePane === focusedPane() || linkActive();
}
function drawSelectionOverlay(cx, cy, R, poles){
  if (plotExportRender) return;
  const pane = livePane;
  let box = null;
  if (panePickedShown(pane)){
    const rows = neighborPickedRows(false);
    if (rows.length){
      const u = plotUnitsPerPx();
      const tag = hemiTag();
      const rr = Math.max(2.6 * u, Number(pointSizeEl.value) * 0.78);
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = SEL_BLUE; ctx.lineWidth = 1.1 * u; ctx.strokeStyle = tcol('#fff', '#16181b');
      for (const r of rows){
        let x, y;
        if (r._pjTag === tag){ x = r._pjX; y = r._pjY; } else { const q = projectDownDir(r.pole.n, r.pole.e, r.pole.d); x = q.x; y = q.y; }
        ctx.beginPath(); ctx.arc(cx + x * R, cy + y * R, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
  }
  if (paneShowsSelection()){
    const main = liveTabId() === MAIN_TAB;
    const info = main ? null : selOverlayInfo();
    const hl = highlightKeysShown();
    if ((info && info.own.length + info.guests.length) || (hl && hl.size)){
      const u = plotUnitsPerPx();
      const rDot = Number(pointSizeEl.value) * 0.8;
      const rPt = Math.max(rDot, 1.5 * u);
      const rGuest = Math.max(rDot, 2.2 * u);
      let n = 0;
      const grow = (x, y) => {
        if (!box) box = { x0: x, y0: y, x1: x, y1: y };
        else { if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x; if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y; }
        n++;
      };
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      const ring = (px, py, color, w, rr, glow = 0) => {
        ctx.save();
        if (glow > 0){ ctx.shadowColor = color; ctx.shadowBlur = glow; }
        ctx.beginPath(); ctx.arc(px, py, rr, 0, Math.PI * 2);
        ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
        ctx.restore();
      };
      if (info){
        const wg = 0.7 * u;
        for (const r of info.guests){
          const q = projectDownDir(r.pole.n, r.pole.e, r.pole.d);
          const px = cx + q.x * R, py = cy + q.y * R;
          ring(px, py, SEL_BLUE, wg, rGuest);
          grow(px, py);
        }
        const ownSet = new Set(info.own);
        const wo = 1.2 * u;
        for (const p of poles) if (ownSet.has(p.row)){
          const px = cx + p.x * R, py = cy + p.y * R;
          ring(px, py, SEL_BLUE, wo, rPt);
          grow(px, py);
        }
      }
      if (hl){
        const wh = 1.2 * u;
        for (const p of poles) if (hl.has(p.row.key)){
          const px = cx + p.x * R, py = cy + p.y * R;
          ring(px, py, HL_PINK, wh, rPt, Math.max(2.0 * u, rPt * 0.9));
          if (main) grow(px, py);
        }
      }
      ctx.restore();
      if (box){ box.r = Math.max(rPt, info && info.guests.length ? rGuest : 0); box.n = n; }
    }
  }
  if (pane && !isExporting){ pane.selBox = lassoPreviewMask ? null : box; placePaneInfo(pane); }
}
function updateHoverMarker(){
  if (plotExportRender || isExporting) return;
  const wrap = chartCanvasWrap;
  if (!wrap || !canvas) return;
  let el = wrap._hoverMark;
  if (!el){ el = wrap._hoverMark = makeEl('div', 'hover-mark'); el.hidden = true; wrap.appendChild(el); }
  if (!hoverRow || !canvas.offsetWidth || !isVisible(hoverRow)){ el.hidden = true; return; }
  const q = projectDownDir(hoverRow.pole.n, hoverRow.pole.e, hoverRow.pole.d);
  const { cx, cy, R } = getPlotGeometry(PLOT_LOGICAL);
  const cr = canvas.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
  const kx = cr.width / PLOT_LOGICAL, ky = cr.height / PLOT_LOGICAL;
  const u = plotUnitsPerPx();
  const r = (Math.max(Number(pointSizeEl.value) * 0.8, 2.4 * u) + 2.2 * u) * kx + 0.65;
  const x = cr.left - wr.left + (cx + q.x * R) * kx, y = cr.top - wr.top + (cy + q.y * R) * ky;
  el.style.left = (x - r).toFixed(1) + 'px'; el.style.top = (y - r).toFixed(1) + 'px';
  el.style.width = el.style.height = (2 * r).toFixed(1) + 'px';
  el.hidden = false;
}
function updateHoverMarkers(){
  if (!panes.length){ updateHoverMarker(); return; }
  visiblePanes().forEach(p => withPane(p, updateHoverMarker));
}

function densityScaleInfo(forExport){
  if ((!forExport && !isDensityScaleOn()) || isContourOff() || !allData.length) return null;
  const ghost = forExport ? null : { ghost: true };
  if (!forExport && panes.length && splitTwoPanes()){ if (livePane !== visiblePanes()[0]) return null; }
  else if (!contentRows().length) return ghost;
  const spec = densitySpec();
  const ref = contourRefs(spec);
  if (!(ref.R > 0 && ref.T > 0)) return ghost;
  return { R: ref.R, T: ref.T, spec, topFrac: Math.min(4, ref.T / ref.R), unit: splitTwoPanes() ? 'обеих диаграмм' : (windowRange() ? 'по всем окнам' : '') };
}
function densityScaleStops(info, params, samples){
  const out = [];
  const fade = 1 - clamp(Number(contourOpt.fade) || 0, 0, 0.9);
  for (let i = 0; i <= samples; i++){
    const frac = i / samples;
    const tt = Math.pow(frac * info.topFrac, params.power);
    const c = clamp((tt - params.threshold) * params.gain, 0, 1);
    const [r, g, b] = colorRampRGB(c);
    const a = c <= 0 ? 0 : Math.min(0.96, (0.22 + c * 0.70) * Math.min(1, c / 0.05) * params.alpha) * fade;
    out.push({ frac, c, r, g, b, a });
  }
  return out;
}
function niceTicks(top, max){
  if (!(top > 0)) return [0];
  const raw = top / Math.max(1, (max || 6) - 1);
  const p10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(k => k * p10).find(v => v >= raw - 1e-12) || 10 * p10;
  const out = [];
  for (let v = 0; v <= top + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
function fmtScaleNum(v, step){
  const d = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  return Math.abs(step * Math.pow(10, d) - Math.round(step * Math.pow(10, d))) > 1e-6 ? fmtNum(v, d + 1) : fmtNum(v, d);
}
function densityScaleModel(T, R, spec, extra, unitsOverride){
  const units = unitsOverride || contourOpt.units;
  const fade = 1 - clamp(Number(contourOpt.fade) || 0, 0, 0.9);
  const unitLines = units === 'count' ? ['эффективное число', 'замеров'] : units === 'abs' ? densityUnitsText(spec).replace(/^(% замеров) /, '$1\n').split('\n') : ['% от макс.'];
  if (extra) unitLines.push(extra);
  if (smoothRangeManual()){
    const { min, max } = contourOpt.smoothRange;
    const rel = units === 'rel';
    const top = Math.max(rel ? 100 : T, max);
    const A = contourParamsFor(smoothContourStrength).alpha;
    const bar = [];
    for (let i = 0; i <= 40; i++){
      const frac = i / 40, c = clamp((frac * top - min) / (max - min), 0, 1);
      const q = c > 0 ? smoothRangeColor(c, A, fade) : [255, 255, 255, 0];
      bar.push({ frac, rgba: q });
    }
    const vals = niceTicks(top, 6);
    const st = vals.length > 1 ? vals[1] - vals[0] : top;
    const ticks = vals.map(v => ({ frac: v / top, text: rel ? fmtTrim(v, 1) + '%' : fmtScaleNum(v, st) }));
    if (!rel && T > 0) unitLines.push('макс. ' + fmtNum(T, T >= 10 ? 1 : 2));
    return { steps: false, bar, ticks, units: unitLines };
  }
  if (!contourStepped()){
    const params = getContourParams();
    const bar = densityScaleStops({ topFrac: Math.min(4, T / (R || T)) }, params, 40).map(s => ({ frac: s.frac, rgba: [s.r, s.g, s.b, s.a] }));
    let ticks;
    if (units === 'abs' || units === 'count'){
      const vals = niceTicks(T, 6);
      const st = vals.length > 1 ? vals[1] - vals[0] : T;
      ticks = vals.map(v => ({ frac: v / T, text: fmtScaleNum(v, st) }));
    } else ticks = [100, 75, 50, 25, 0].map(v => ({ frac: v / 100, text: v + '%' }));
    return { steps: false, bar, ticks, units: unitLines };
  }
  const prev = contourUnitsOverride;
  contourUnitsOverride = unitsOverride || null;
  let b;
  try { b = contourBands(T); } finally { contourUnitsOverride = prev; }
  const bar = [];
  for (let k = 0; k < b.N; k++){
    const c = bandColor(k, b.N);
    const filled = contourFilled();
    bar.push({ frac: k / b.N, frac2: (k + 1) / b.N, rgba: [c[0], c[1], c[2], filled ? fade : 0.85 * fade] });
  }
  const every = b.N > 20 ? 4 : b.N > 12 ? 2 : 1;
  const ticks = [];
  for (let k = 0; k <= b.N; k++){
    if (k % every && k !== b.N) continue;
    const v = b.min + k * b.step;
    ticks.push({ frac: k / b.N, text: b.rel ? fmtTrim(v, 1) + '%' : fmtScaleNum(v, b.step) });
  }
  if ((units === 'abs' || units === 'count') && T > 0) unitLines.push('макс. ' + fmtNum(T, T >= 10 ? 1 : 2));
  return { steps: true, bar, ticks, units: unitLines, lines: contourOpt.style === 'lines' };
}
function scaleBarCss(model, dir){
  const rgba = c => `rgba(${c[0]},${c[1]},${c[2]},${(+c[3]).toFixed(3)})`;
  const parts = model.steps
    ? model.bar.flatMap(s => [`${rgba(s.rgba)} ${(s.frac * 100).toFixed(2)}%`, `${rgba(s.rgba)} ${(s.frac2 * 100).toFixed(2)}%`])
    : model.bar.map(s => `${rgba(s.rgba)} ${(s.frac * 100).toFixed(1)}%`);
  return `linear-gradient(${dir}, ${parts.join(', ')})`;
}
function paintScaleBar(c, x, y, w, h, model, vertical){
  const rgba = q => `rgba(${q[0]},${q[1]},${q[2]},${(+q[3]).toFixed(3)})`;
  const len = vertical ? h : w;
  if (model.steps){
    model.bar.forEach(sg => {
      const a = Math.round(sg.frac * len), b = Math.round(sg.frac2 * len);
      c.fillStyle = rgba(sg.rgba);
      if (vertical) c.fillRect(x, y + h - b, w, b - a); else c.fillRect(x + a, y, b - a, h);
    });
  } else {
    const g = vertical ? c.createLinearGradient(0, y + h, 0, y) : c.createLinearGradient(x, 0, x + w, 0);
    model.bar.forEach(sg => g.addColorStop(clamp(sg.frac, 0, 1), rgba(sg.rgba)));
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
  }
}
function updateDensityScale(){
  const info = densityScaleInfo();
  const show = !!info;
  const changed = densityScale.classList.contains('visible') !== show;
  densityScale.classList.toggle('visible', show);
  densityScale.classList.toggle('ghost', !!(info && info.ghost));
  if (changed) syncTwinScaleSpace();
  if (changed && !isExporting && !plotExportRender) requestAnimationFrame(() => visiblePanes().forEach(q => withPane(q, () => fitCanvasToContainer())));
  if (!show || info.ghost) return;
  const model = densityScaleModel(info.T, info.R, info.spec, info.unit);
  const bg = scaleBarCss(model, 'to top');
  if (densityScaleBar.style.backgroundImage !== bg) densityScaleBar.style.backgroundImage = bg;
  const sig = model.ticks.map(t => t.frac.toFixed(4) + ':' + t.text).join('|');
  if (densityScaleTicks.dataset.sig !== sig){
    densityScaleTicks.dataset.sig = sig;
    densityScaleTicks.innerHTML = '';
    model.ticks.forEach(t => {
      const el = document.createElement('div');
      el.textContent = t.text;
      el.style.top = ((1 - t.frac) * 100).toFixed(2) + '%';
      densityScaleTicks.appendChild(el);
    });
  }
  const units = densityScale.querySelector('.ds-units');
  if (units){
    const txt = model.units.join('\n');
    if (units.dataset.txt !== txt){
      units.dataset.txt = txt; units.textContent = '';
      model.units.forEach(l => units.appendChild(makeEl('div', /^макс\./.test(l) ? 'ds-u-max' : 'ds-u-desc', l)));
      densityScale.title = 'Плотность: ' + model.units.join(' ');
    }
  }
  placeDensityScale();
}
function placeDensityScale(){
  const el = densityScale;
  if (!el) return;
  el.style.top = el.style.transform = el.style.height = '';
  el.classList.remove('ds-tight', 'ds-min');
  if (!el.classList.contains('visible') || !canvas.offsetHeight) return;
  const host = el.offsetParent;
  if (!host) return;
  const hr = host.getBoundingClientRect(), cr = canvas.getBoundingClientRect(), sr = el.getBoundingClientRect();
  const diam = cr.height * PLOT_RADIUS_RATIO * 2;
  const cy = cr.top + cr.height / 2 - hr.top;
  const hOverlap = r => r.width && r.height && r.right > sr.left - 4 && r.left < sr.right + 4;
  let topLim = 6, botLim = hr.height - 6;
  const root = livePane ? livePane.root : document;
  root.querySelectorAll('.pane-over > *, .pane-head').forEach(e => {
    if (e.hidden || !e.offsetWidth) return;
    const r = e.getBoundingClientRect();
    if (hOverlap(r)) topLim = Math.max(topLim, r.bottom - hr.top + 8);
  });
  root.querySelectorAll('.zoom-controls, .pane-cond, .overlay-controls, .pane-legend.visible').forEach(e => {
    if (e.hidden || !e.offsetWidth || !e.offsetHeight) return;
    const r = e.getBoundingClientRect();
    if (!hOverlap(r)) return;
    if (r.top - hr.top > topLim) botLim = Math.min(botLim, r.top - hr.top - 8);
  });
  const want = clamp(diam + 46, 150, 430);
  const H = Math.max(80, Math.min(want, botLim - topLim));
  const top = clamp(cy - H / 2, topLim, Math.max(topLim, botLim - H));
  el.style.transform = 'none';
  el.style.top = Math.round(top) + 'px';
  el.style.height = Math.round(H) + 'px';
  if (H < 190) el.classList.add('ds-tight');
  if (H < 120) el.classList.add('ds-min');
  thinScaleTicks();
}
function thinScaleTicks(){
  const t = densityScaleTicks;
  if (!t) return;
  const kids = [...t.children];
  kids.forEach(k => { k.style.display = ''; });
  const n = kids.length, bh = t.getBoundingClientRect().height;
  if (n < 3 || !bh) return;
  const gap = bh / (n - 1), minGap = 14;
  const k = Math.max(1, Math.ceil(minGap / gap));
  if (k === 1) return;
  let last = 0;
  kids.forEach((el, i) => {
    const on = i % k === 0;
    el.style.display = on ? '' : 'none';
    if (on) last = i;
  });
  if (last !== n - 1 && (n - 1 - last) * gap >= minGap){ kids[n - 1].style.display = ''; }
}
const TWIN_MIN_W = 300;
function syncTwinScaleSpace(){
  const area = document.getElementById('panesArea');
  if (!area || !panes.length) return;
  const p0 = visiblePanes()[0];
  let sp = splitMode === 'v' && splitTwoPanes() ? paneScaleSpace(p0) : 0;
  if (sp){
    const host = document.getElementById('panes');
    const gap = parseFloat(getComputedStyle(host).columnGap) || 0;
    sp = Math.max(0, Math.min(sp, Math.floor(host.clientWidth - gap - 2 * TWIN_MIN_W)));
  }
  const hh = p0 && splitMode === 'v' ? Math.max(0, Math.round(p0.wrap.getBoundingClientRect().top - area.getBoundingClientRect().top)) : 0;
  if (area._twh !== hh){ area._twh = hh; area.style.setProperty('--twin-head', hh + 'px'); }
  if (area._dsw === sp) return;
  area._dsw = sp;
  area.style.setProperty('--dsw', sp + 'px');
}

function drawInfoLabel(titleText, pointCount, targetCtx = ctx){
  const lines = [];
  if (titleText) lines.push(titleText);
  lines.push('n = ' + pointCount);
  const filterSummary = getFilterSummary();
  if (filterSummary) lines.push(filterSummary);
  targetCtx.save();
  const fontSize = 16;
  targetCtx.font = fontSize + 'px ' + canvasFontFamily();
  targetCtx.textAlign = 'left';
  targetCtx.textBaseline = 'top';
  const lineHeight = fontSize + 6;
  const boxWidth = Math.max(...lines.map(l => targetCtx.measureText(l).width)) + 20;
  targetCtx.fillStyle = tcol('rgba(255,255,255,0.82)', 'rgba(32,35,40,0.85)');
  targetCtx.fillRect(10, 10, boxWidth, lines.length * lineHeight + 12);
  targetCtx.fillStyle = tcol('#1d1d1b', '#e3e5e0');
  lines.forEach((line, i) => targetCtx.fillText(line, 20, 18 + i * lineHeight));
  targetCtx.restore();
}

function render(withLabel = false, titleText = ''){
  const pk = canvas.width / PLOT_LOGICAL;
  ctx.setTransform(pk, 0, 0, pk, 0, 0);
  const { cx, cy, R } = getPlotGeometry(PLOT_LOGICAL);
  drawBase(cx, cy, R);
  const subset = getSubset();
  contourValue.textContent = contourStrengthEl.value;
  syncContourStrengthSlider();
  pointValue.textContent = pointSizeEl.value;
  if (!subset.length){
    lastRenderedPoles = [];
    lastDensity = null;
    if (!isContourOff() && panePickedInContour(livePane)){
      const guests = neighborPickedRows(false);
      if (guests.length){
        const spec = densitySpec();
        const rawRef = densityRefRaw(spec);
        const topAbs = contourStepped() || smoothRangeManual() ? contourRefs(spec).T : 0;
        lastDensity = drawDensity(guests, cx, cy, R, null, rawRef, topAbs);
      }
    }
    drawGridOverlay(cx, cy, R);
    drawBlindZone(cx, cy, R);
    if (typeof drawKinZones === 'function') drawKinZones(cx, cy, R);
    if (typeof drawSetsZones === 'function') drawSetsZones(cx, cy, R);
    if (typeof drawSetsOverlay === 'function') drawSetsOverlay(cx, cy, R, subset);
    if (typeof drawKinOverlay === 'function') drawKinOverlay(cx, cy, R, subset);
    drawSelectionOverlay(cx, cy, R, []);
    drawLinkedArea(cx, cy, R);
    updateHoverMarker();
    updateDensityScale();
    return;
  }
  const tag = hemiTag();
  const poles = subset.map(d => {
    if (d._pjTag !== tag){ const q = projectDownDir(d.pole.n, d.pole.e, d.pole.d); d._pjX = q.x; d._pjY = q.y; d._pjTag = tag; }
    return { x: d._pjX, y: d._pjY, color: resolvePointColor(d), row: d };
  });
  lastRenderedPoles = poles;
  let rawRef = 0, topAbs = 0;
  if (!isContourOff()){
    const spec = densitySpec();
    rawRef = densityRefRaw(spec);
    if (contourStepped() || smoothRangeManual()) topAbs = contourRefs(spec).T;
  }
  let densityRows = subset;
  if (panePickedInContour(livePane)){
    const guests = neighborPickedRows(false);
    if (guests.length){
      const seen = new Set(subset.map(r => r.key));
      densityRows = subset.concat(guests.filter(r => !seen.has(r.key)));
    }
  }
  lastDensity = drawDensity(densityRows, cx, cy, R, null, rawRef, topAbs);
  drawGridOverlay(cx, cy, R);
  drawBlindZone(cx, cy, R);
  if (typeof drawKinZones === 'function') drawKinZones(cx, cy, R);
  drawPoints(poles, cx, cy, R);
  drawSetsZones(cx, cy, R);
  drawSetsOverlay(cx, cy, R, subset);
  if (typeof drawKinOverlay === 'function') drawKinOverlay(cx, cy, R, subset);
  drawSelectionOverlay(cx, cy, R, poles);
  drawLinkedArea(cx, cy, R);
  updateHoverMarker();
  if (withLabel) drawInfoLabel(titleText, subset.length);
  updateDensityScale();
}

function updateSubsetMeta(){
  const p = livePane;
  if (!p) return;
  const id = liveTabId();
  const main = id === MAIN_TAB;
  if (p.ic) setItemIcon(p.ic, id);
  p.title.textContent = tabName(id);
  p.root.classList.toggle('is-main', main);
  if (p.close) p.close.hidden = main;
  if (p.item) p.item.title = itemTitle(id) + '. Щелчок — показать другую скважину, набор или группу';
  const many = navOrder().length > 1;
  if (p.prev){ p.prev.disabled = !many; p.next.disabled = !many; }
  const nEl = p.n, sub = p.sub, clr = p.clear;
  if (!allData.length){ nEl.textContent = ''; sub.textContent = 'нет данных'; clr.hidden = true; return; }
  const subset = getSubset();
  const nMap = subset.filter(r => r.src !== 'hole').length;
  const nHole = subset.length - nMap;
  const parts = [];
  nEl.classList.toggle('muted', !subset.length);
  if (lassoPreviewMask) nEl.textContent = 'обводка: ' + measLabel(subset.length);
  else if (main && !selCount) nEl.textContent = 'ничего не выбрано';
  else nEl.textContent = subset.length ? measLabel(subset.length) : 'нет точек';
  nEl.dataset.full = nEl.textContent;
  nEl.dataset.short = subset.length ? String(subset.length) : 'пусто';
  if (nMap && nHole) parts.push('картирование ' + nMap + ' · скважины ' + nHole);
  if (terzaghiOn && subset.length) parts.push('контур с поправкой Терцаги');
  if (!lassoPreviewMask){
    const raw = itemCount(id);
    const base = raw ? itemRowsBase().length : 0;
    const vis = base ? contentRows().length : 0;
    const ds = dsOfItem(id);
    if (ds && !ds.visible) parts.push('набор скрыт (глаз в «Данных»)');
    else if (raw > base) parts.push((raw - base) + ' вне среза Z');
    if (base > vis) parts.push('ещё ' + (base - vis) + ' скрыто фильтрами');
    if (windowRange() && vis > subset.length) parts.push('в окне ' + subset.length + ' из ' + vis);
  }
  sub.textContent = parts.join(' · ');
  clr.hidden = true;
  fitHeadInfo(p);
}
function fitHeadInfo(p){
  const sub = p && p.sub;
  if (!sub) return;
  const nav = p.root.querySelector('.ph-nav');
  if (nav){
    nav.classList.remove('tight');
    if (nav.getBoundingClientRect().width < 176) nav.classList.add('tight');
  }
  const n = p.n, box = n.parentElement;
  const txt = sub.textContent;
  sub.style.display = '';
  const hide = !!txt && sub.clientWidth < Math.min(sub.scrollWidth, 90);
  if (hide) sub.style.display = 'none';
  let tip = '';
  if (n.dataset.full){
    if (n.textContent !== n.dataset.full) n.textContent = n.dataset.full;
    if (n.offsetWidth > box.clientWidth + 0.5 && n.dataset.short){ n.textContent = n.dataset.short; tip = n.dataset.full; }
  }
  if (hide) tip = (tip || n.textContent) + ' · ' + txt;
  n.title = tip;
}

const ZOOM_BUTTON_STEP = 1.25;
function applyZoom(factor){
  if (isExporting) return;
  hidePointPopover();
  zoomLevel = clamp(zoomLevel * factor, MIN_ZOOM, MAX_ZOOM);
  if (zoomLevel <= 1.001){ zoomLevel = 1; panX = 0; panY = 0; }
  applyViewTransform();
}
function getMaxPan(){
  const baseWidth = canvas.offsetWidth;
  return Math.max(0, baseWidth * (zoomLevel - 1)) / 2;
}
function applyViewTransform(){
  if (zoomOutBtn) zoomOutBtn.disabled = zoomLevel <= 1.001;
  if (zoomInBtn) zoomInBtn.disabled = zoomLevel >= MAX_ZOOM - 0.001;
  const maxPan = getMaxPan();
  panX = clamp(panX, -maxPan, maxPan);
  panY = clamp(panY, -maxPan, maxPan);
  canvas.style.transform = `translate(${panX}px, ${panY}px) scale(${zoomLevel})`;
  schedulePlotResolution();
  zoomBadge.textContent = zoomLevel.toFixed(1) + '×';
  zoomBadge.classList.toggle('visible', zoomLevel > 1.001);
  if (livePane) placePaneInfo(livePane);
}
function isPointerInsideCircle(clientX, clientY){
  const rect = canvas.getBoundingClientRect();
  const geom = getPlotGeometry(PLOT_LOGICAL);
  const scale = rect.width / PLOT_LOGICAL;
  const dx = clientX - (rect.left + geom.cx * scale);
  const dy = clientY - (rect.top + geom.cy * scale);
  const r = geom.R * scale;
  return dx * dx + dy * dy <= r * r;
}
function planeAtScreenPoint(clientX, clientY){
  const rect = canvas.getBoundingClientRect();
  const geom = getPlotGeometry(PLOT_LOGICAL);
  const scale = rect.width / PLOT_LOGICAL;
  const dx = (clientX - (rect.left + geom.cx * scale)) / (geom.R * scale);
  const dy = (clientY - (rect.top + geom.cy * scale)) / (geom.R * scale);
  const rr = Math.hypot(dx, dy);
  if (rr > 1) return null;
  const plunge = Math.PI / 2 - projTheta(rr);
  let trend = Math.atan2(dx, -dy);
  if (upperHemisphere) trend += Math.PI;
  return { dip: 90 - rad2deg(plunge), dipDir: (((rad2deg(trend) + 180) % 360) + 360) % 360 };
}
function updateCursorReadout(e){
  const plane = e && isPointerInsideCircle(e.clientX, e.clientY) ? planeAtScreenPoint(e.clientX, e.clientY) : null;
  cursorReadout.classList.toggle('visible', !!plane);
  if (!plane) return;
  const digits = zoomLevel > 1.01 ? 1 : 0;
  cursorDipEl.textContent = plane.dip.toFixed(digits) + '°';
  cursorDipDirEl.textContent = plane.dipDir.toFixed(digits) + '°';
}
const CANVAS_CURSORS = ['cursor-point', 'cursor-grab', 'cursor-grabbing', 'cursor-cross', 'cursor-add', 'cursor-remove'];
function selectionModeOf(e){
  if (e.ctrlKey || e.metaKey) return 'add';
  if (e.shiftKey) return 'remove';
  return 'replace';
}
const SELECTION_CURSOR = { add: 'cursor-add', remove: 'cursor-remove', replace: 'cursor-cross' };
function updateCursorForPointer(e){
  canvas.classList.remove(...CANVAS_CURSORS);
  if (isPanning){ canvas.classList.add('cursor-grabbing'); return; }
  if (lasso && lasso.active){ canvas.classList.add(SELECTION_CURSOR[lasso.mode]); return; }
  if (isExporting) return;
  if (setsModeOn && setsDrag && setsDrag.mode !== 'draw' && setsDrag.mode !== 'maybeMove'){ canvas.classList.add('cursor-grabbing'); return; }
  const mode = selectionModeOf(e);
  if (setsModeOn && !setsTool && mode === 'replace' && !e.altKey && findSetsHandle(e.clientX, e.clientY)){ canvas.classList.add('cursor-grab'); return; }
  if (!isPointerInsideCircle(e.clientX, e.clientY)) return;
  if (e.altKey && zoomLevel > 1.001) canvas.classList.add('cursor-grab');
  else if (setsModeOn && setsTool) canvas.classList.add('cursor-cross');
  else if (mode !== 'replace') canvas.classList.add(SELECTION_CURSOR[mode]);
  else canvas.classList.add('cursor-point');
}
function startPanning(e){
  if (zoomLevel <= 1.001) return;
  isPanning = true;
  panStartX = e.clientX; panStartY = e.clientY;
  panOriginX = panX; panOriginY = panY;
  updateCursorForPointer(e);
  canvas.setPointerCapture(e.pointerId);
}
function endPanning(e){
  if (!isPanning) return;
  isPanning = false;
  if (Math.hypot(e.clientX - panStartX, e.clientY - panStartY) > 3) dragSuppressClick = true;
  try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
  updateCursorForPointer(e);
}

function hidePointPopover(){
  if (!pointPopover.classList.contains('visible')) return;
  pointPopover.classList.remove('visible');
  if (!v3PopOn && livePane) placePaneInfo(livePane);
}
function findPointsNearClick(clientX, clientY, radius){
  const rect = canvas.getBoundingClientRect();
  const px = (clientX - rect.left) * PLOT_LOGICAL / rect.width;
  const py = (clientY - rect.top) * PLOT_LOGICAL / rect.height;
  const hit = (radius || HIT_RADIUS_PX_BASE) / zoomLevel;
  const radiusSq = hit * hit;
  const matches = [];
  const { cx, cy, R } = getPlotGeometry(PLOT_LOGICAL);
  for (const p of lastRenderedPoles){
    const dx = cx + p.x * R - px, dy = cy + p.y * R - py;
    const d2 = dx * dx + dy * dy;
    if (d2 <= radiusSq) matches.push({ row: p.row, d2 });
  }
  matches.sort((a, b) => a.d2 - b.d2);
  return matches.map(m => m.row);
}
function popoverExtraColumns(){
  const cols = [];
  if (v3PopOn) cols.push({ label: 'X', get: r => fmtNum(r.x, 2) }, { label: 'Y', get: r => fmtNum(r.y, 2) });
  cols.push({ label: 'Z', get: r => fmtNum(r.z, v3PopOn ? 2 : 1) });
  if (fractureSets.length) cols.push({ label: 'Система', get: r => setNameOfRowSafe(r) });
  if (kin.show) cols.push({ label: 'Кинематика', get: r => kinStatusOfRow(r) });
  if (kin.show && kin.mode === 'wedge'){
    cols.push({ label: 'Пары клина', get: r => { const res = kinCompute(); const c = res && res.wedgeCounts && res.wedgeCounts.get(r); return c && c[1] ? 'крит. ' + c[0] + ' из ' + c[1] : ''; } });
  }
  if (kin.show && kin.slopeSrc === 'local' && typeof analysisLayer === 'function' && analysisLayer()){
    ensureRowFaces();
    cols.push({ label: 'Откос у точки', get: r => r.face ? fmtAngle(r.face.dip) + '° / ' + fmtAngle(r.face.dipDir) + '°' : (SLOPE_WHY_TEXT[r.faceWhy] ? 'нет: ' + SLOPE_WHY_TEXT[r.faceWhy] : '') });
  }
  if (terzaghiActive()){ ensureWeights(); cols.push({ label: 'Вес Терцаги', get: r => r.w && r.w !== 1 ? fmtNum(r.w, 2) : '' }); }
  attrFields.forEach(d => cols.push({ label: d.name, get: r => fieldText(r, d) }));
  return cols;
}
function popoverCell(v){
  const sv = String(v ?? '').trim();
  return sv ? escapeHtml(sv) : '<span class="pp-empty">—</span>';
}
function srcCell(r){
  if (r.src === 'hole'){ const h = holes.find(x => x.id === r.hole); return (h ? h.name : 'Скв.') + ' ' + fmtNum(r.depth, 1) + ' м'; }
  return dsName(r.ds);
}
function renderPopoverContent(){
  const rows = popoverRows;
  const multi = rows.length > 1;
  const extra = popoverExtraColumns();
  const always = v3PopOn && !multi;
  const expanded = (always || popoverExpanded) && extra.length > 0;
  pointPopoverCount.textContent = multi ? pointCountLabel(rows.length) : '';
  pointPopoverExpand.hidden = always || !extra.length;
  pointPopoverExpand.classList.toggle('active', expanded);
  pointPopoverExpand.title = expanded ? 'Скрыть параметры' : 'Показать все параметры';
  pointPopoverBody.classList.toggle('pp-table-mode', multi);
  const deg = v => fmtNum(v, 1) + '&deg;';
  if (multi){
    const extraTh = expanded ? extra.map(c => `<th class="pp-attr">${escapeHtml(c.label)}</th>`).join('') : '';
    const extraMean = expanded ? extra.map(() => '<td class="pp-attr"></td>').join('') : '';
    const SHOW_MAX = 2000;
    const shown = rows.length > SHOW_MAX ? rows.slice(0, SHOW_MAX) : rows;
    const body = shown.map(r =>
      `<tr><td class="pp-attr">${escapeHtml(srcCell(r))}</td><td>${deg(r.dip)}</td><td>${deg(r.dipDir)}</td>` +
      (expanded ? extra.map(c => `<td class="pp-attr">${popoverCell(c.get(r))}</td>`).join('') : '') + '</tr>').join('');
    const mean = fisherMean(rows.map(r => r.pole)).plane;
    const more = shown.length < rows.length ? `<div class="pp-more">Показаны первые ${SHOW_MAX.toLocaleString(numLoc())} из ${rows.length.toLocaleString(numLoc())} — «Копировать» берёт все</div>` : '';
    pointPopoverBody.innerHTML = `<div class="pp-scroll"><table class="pp-table">
      <thead><tr><th class="pp-attr">Источник</th><th>Dip</th><th>Dip Direction</th>${extraTh}</tr>
      <tr class="pp-mean" title="Средняя ориентация (по всем ${rows.length})"><td></td><td>${deg(mean.dip)}</td><td>${deg(mean.dipDir)}</td>${extraMean}</tr></thead>
      <tbody>${body}</tbody></table>${more}</div>`;
  } else {
    const r = rows[0];
    pointPopoverBody.innerHTML = `<div class="pp-scroll"><div class="pp-entry">
      <div class="pp-row"><span>Источник</span><b>${escapeHtml(srcCell(r))}</b></div>
      <div class="pp-row"><span>Dip</span><b>${deg(r.dip)}</b></div>
      <div class="pp-row"><span>Dip Direction</span><b>${deg(r.dipDir)}</b></div>
      ${expanded ? extra.map(c => `<div class="pp-row pp-attr"><span>${escapeHtml(c.label)}</span><b>${popoverCell(c.get(r))}</b></div>`).join('') : ''}
    </div></div>`;
  }
  pointPopoverActions.innerHTML = '';
  const act = (label, title, fn, cls) => {
    const b = makeEl('button', 'pp-act' + (cls ? ' ' + cls : ''), label);
    b.type = 'button'; b.title = title;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
    pointPopoverActions.appendChild(b);
    return b;
  };
  const onV3 = v3PopOn;
  if (!onV3 && livePane && livePane.popKind === 'hl'){
    act('Только они', 'Оставить выделенными только эти точки', () => { applySelection(rows, 'replace'); hidePointPopover(); });
    act('Убрать из выборки', 'Снять выделение с этих точек', () => { applySelection(rows, 'remove'); hidePointPopover(); });
  }
  if (worldOrigin) act(onV3 ? 'Приблизить' : 'Показать в 3D', 'Приблизить 3D-вид к ' + (multi ? 'этим точкам' : 'этой точке'), () => {
    const b = bboxOfRows(rows); const o = worldOrigin;
    const pad = 15;
    v3FitTo({ min: [b.minX - o.x - pad, b.minY - o.y - pad, b.minZ - o.z - pad], max: [b.maxX - o.x + pad, b.maxY - o.y + pad, b.maxZ - o.z + pad] }, true);
  });
  let cp = pointPopover.querySelector('.pp-head .pp-copy');
  if (!cp){
    cp = makeEl('button', 'pp-btn pp-copy');
    cp.type = 'button';
    cp.innerHTML = '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><rect x="5.2" y="5.2" width="8.3" height="8.3" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.6 3.2V3a1.6 1.6 0 0 0-1.6-1.6H4A1.6 1.6 0 0 0 2.4 3v5a1.6 1.6 0 0 0 1.6 1.6h.2" fill="none" stroke="currentColor" stroke-width="1.5"/></svg><span>Копировать</span>';
    cp.addEventListener('click', e => { e.stopPropagation(); copyRowsTable(cp._rows); });
    pointPopoverExpand.parentNode.insertBefore(cp, pointPopoverExpand);
  }
  cp._rows = rows;
  cp.title = 'Скопировать ' + (multi ? 'таблицу этих точек' : 'параметры точки') + ' со всеми столбцами — вставляется в Excel';
  pointPopoverActions.hidden = !pointPopoverActions.children.length;
  pointPopover.classList.toggle('has-grip', multi || expanded);
  applyPopoverHeight();
}
async function copyRowsTable(rows){
  if (!rows || !rows.length) return false;
  const t = buildMeasTable(rows);
  const cell = v => typeof v === 'number' ? (Number.isFinite(v) ? String(v).replace('.', decSep()) : '') : String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  const tsv = [t.headers.map(cell).join('\t')].concat(t.rows.map(r => r.map(cell).join('\t'))).join('\n');
  const ok = await copyTextToClipboard(tsv);
  if (ok) showToast((rows.length === 1 ? 'Параметры точки скопированы' : 'Скопировано: ' + measLabel(rows.length)) + ' — вставьте в Excel', null, 2600);
  else showToast('Не удалось скопировать в буфер обмена', 'warn', 3500);
  return ok;
}
function applyPopoverHeight(){
  const sc = pointPopoverBody.querySelector('.pp-scroll');
  if (!sc) return;
  const chrome = pointPopover.classList.contains('visible') ? pointPopover.offsetHeight - sc.offsetHeight : 70;
  const cap = chartCanvasWrap.clientHeight - 8 - chrome;
  sc.style.maxHeight = Math.max(60, Math.min(popoverMaxH ?? 260, cap)) + 'px';
}
function clampPopoverIntoWrap(){
  const wrapRect = chartCanvasWrap.getBoundingClientRect();
  pointPopover.style.maxWidth = (wrapRect.width - 8) + 'px';
  let left = pointPopover.offsetLeft, top = pointPopover.offsetTop;
  left = Math.max(4, Math.min(left, wrapRect.width - pointPopover.offsetWidth - 4));
  top = Math.max(4, Math.min(top, wrapRect.height - pointPopover.offsetHeight - 4));
  pointPopover.style.left = left + 'px';
  pointPopover.style.top = top + 'px';
}
function showPointPopover(clientX, clientY, rows){
  if (!rows.length){ hidePointPopover(); return; }
  popoverRows = rows;
  const wrapRect = chartCanvasWrap.getBoundingClientRect();
  pointPopover.style.maxWidth = (wrapRect.width - 8) + 'px';
  renderPopoverContent();
  let left = popoverPin ? popoverPin.left : clientX - wrapRect.left + 12;
  let top = popoverPin ? popoverPin.top : clientY - wrapRect.top + 12;
  pointPopover.style.left = left + 'px';
  pointPopover.style.top = top + 'px';
  pointPopover.classList.add('visible');
  clampPopoverIntoWrap();
}
function pickedVisibleRows(){
  const out = [];
  const seen = new Set();
  for (const p of lastRenderedPoles){
    const k = p.row.key;
    if (pickedKeys.has(k) && !seen.has(k)){ seen.add(k); out.push(p.row); }
  }
  return out;
}

const INFO_ICON_SVG = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="3.6" r="1.45" fill="currentColor"/><path d="M8 7v5.6" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/></svg>';
function markTok(kind){ return kind === 'hl' ? 'h' + hlVersion : 's' + mainSel().version; }
function paneMarkKind(p){ return p && p.tabId === MAIN_TAB ? 'hl' : 'sel'; }
function paneInfoRows(kind){
  if ((kind || paneMarkKind(livePane)) === 'hl') return pickedVisibleRows();
  if (liveTabId() === MAIN_TAB) return getSubset().slice();
  const info = selOverlayInfo();
  if (!info) return [];
  const own = new Set(info.own);
  const out = [];
  for (const q of lastRenderedPoles) if (own.has(q.row)){ out.push(q.row); own.delete(q.row); }
  return out.concat(info.guests);
}
function closeOtherInfo(view){
  panes.forEach(p => {
    if (p === view) return;
    p.infoOn = false;
    if (p.pop && p.pop.classList.contains('visible')) withPane(p, () => hidePointPopover());
    placePaneInfo(p);
  });
  if (view !== '3d'){ v3Info.on = false; hideV3Pop(); }
}
function armPaneInfo(p){
  if (!p) return;
  closeOtherInfo(p);
  p.infoOn = true;
  p.infoTok = markTok(paneMarkKind(p));
  p.infoTab = p.tabId;
  if (p.pop.classList.contains('visible')) withPane(p, () => hidePointPopover());
  placePaneInfo(p);
}
function dismissPaneInfo(p){
  if (!p) return;
  p.infoOn = false;
  if (p.pop.classList.contains('visible')) withPane(p, () => hidePointPopover());
  placePaneInfo(p);
}
function placePaneInfo(p){
  const b = p && p.info;
  if (!b) return;
  if (p.pop.classList.contains('visible') && p.popTok != null && (p.popTok !== markTok(p.popKind) || p.popTab !== p.tabId)){
    p.pop.classList.remove('visible');
  }
  const box = p.selBox;
  let show = !!(p.infoOn && box && p.infoTab === p.tabId && p.infoTok === markTok(paneMarkKind(p)) && !p.pop.classList.contains('visible') && !isExporting && visiblePanes().includes(p));
  let left = 0, top = 0;
  if (show){
    const cr = p.plot.getBoundingClientRect(), wr = p.wrap.getBoundingClientRect();
    const k = cr.width / PLOT_LOGICAL;
    const W = p.wrap.clientWidth, H = p.wrap.clientHeight;
    const bx0 = cr.left - wr.left + (box.x0 - box.r) * k, bx1 = cr.left - wr.left + (box.x1 + box.r) * k;
    const by0 = cr.top - wr.top + (box.y0 - box.r) * k, by1 = cr.top - wr.top + (box.y1 + box.r) * k;
    if (bx1 < 0 || by1 < 0 || bx0 > W || by0 > H || !(W > 30 && H > 30)) show = false;
    left = clamp(bx1 + 2, 4, W - 24);
    top = clamp(by0 - 22, 4, H - 24);
  }
  if (!show){ if (!b.hidden) b.hidden = true; return; }
  const hl = paneMarkKind(p) === 'hl';
  b.classList.toggle('hl', hl);
  b.style.left = Math.round(left) + 'px';
  b.style.top = Math.round(top) + 'px';
  b.title = (hl ? 'Подсвеченные точки' : 'Выделенные точки') + ': ' + measLabel(box.n) + ' — показать сведения';
  b.hidden = false;
}
function openPaneInfo(anchorEl, kind){
  const p = livePane;
  if (!p) return;
  kind = kind || paneMarkKind(p);
  const rows = paneInfoRows(kind);
  if (!rows.length){ showToast('На диаграмме нет ' + (kind === 'hl' ? 'подсвеченных' : 'выделенных') + ' точек', null, 1800); return; }
  const r = anchorEl.getBoundingClientRect();
  p.popKind = kind;
  p.popTok = markTok(kind);
  p.popTab = p.tabId;
  showPointPopover(r.left - 12, r.top - 12, rows);
  p.info.hidden = true;
}
function diagramMark(rows, mode){
  if (liveTabId() === MAIN_TAB){
    const keys = mode === 'replace' ? new Set() : new Set(highlightKeys());
    if (mode === 'remove') rows.forEach(r => keys.delete(r.key)); else rows.forEach(r => keys.add(r.key));
    setHighlightKeys(keys);
  } else applySelection(rows, mode);
}

const v3Info = { on: false, tok: null };
const v3PopHost = { pop: null, popBody: null, popCount: null, popClose: null, popExpand: null, popGrip: null, popActions: null, wrap: null,
  pin: null, expanded: false, maxH: null, rows: [], tok: null };
let v3PopOn = false;
function withV3Pop(fn){
  if (v3PopOn || !v3PopHost.pop) return fn();
  const h = v3PopHost;
  const save = [pointPopover, pointPopoverBody, pointPopoverCount, pointPopoverClose, pointPopoverExpand, pointPopoverGrip, pointPopoverActions,
    chartCanvasWrap, popoverPin, popoverExpanded, popoverMaxH, popoverRows];
  pointPopover = h.pop; pointPopoverBody = h.popBody; pointPopoverCount = h.popCount; pointPopoverClose = h.popClose;
  pointPopoverExpand = h.popExpand; pointPopoverGrip = h.popGrip; pointPopoverActions = h.popActions; chartCanvasWrap = h.wrap;
  popoverPin = h.pin; popoverExpanded = h.expanded; popoverMaxH = h.maxH; popoverRows = h.rows;
  v3PopOn = true;
  try { return fn(); }
  finally {
    h.pin = popoverPin; h.expanded = popoverExpanded; h.maxH = popoverMaxH; h.rows = popoverRows;
    [pointPopover, pointPopoverBody, pointPopoverCount, pointPopoverClose, pointPopoverExpand, pointPopoverGrip, pointPopoverActions,
      chartCanvasWrap, popoverPin, popoverExpanded, popoverMaxH, popoverRows] = save;
    v3PopOn = false;
  }
}
function v3PopVisible(){ return !!(v3PopHost.pop && v3PopHost.pop.classList.contains('visible')); }
function hideV3Pop(){
  if (v3PopVisible()) v3PopHost.pop.classList.remove('visible');
  v3PlaceInfo();
}
function armV3Info(){
  closeOtherInfo('3d');
  v3Info.on = true;
  v3Info.tok = markTok('sel');
  if (v3PopVisible()) v3PopHost.pop.classList.remove('visible');
  v3Render();
}
function dismissV3Info(){ v3Info.on = false; hideV3Tip(); hideV3Pop(); }
function v3InfoRows(){
  const m = mainSel().mask, vis = v3VisibleMask();
  const out = [];
  for (let i = 0; i < allData.length; i++) if (m[i] && vis[i]) out.push(allData[i]);
  return out;
}
function openV3Info(){
  const rows = v3InfoRows();
  if (!rows.length) return;
  const b = document.getElementById('v3InfoBtn');
  const br = b.getBoundingClientRect();
  v3PopHost.tok = markTok('sel');
  withV3Pop(() => showPointPopover(br.left - 12, br.top - 12, rows));
  b.hidden = true;
}
let v3SelIdxCache = { ver: null, n: -1, idx: [] };
function v3SelBox(){
  if (!v3.pts || !v3.mvp || !allData.length) return null;
  const s = mainSel();
  if (v3SelIdxCache.ver !== s.version || v3SelIdxCache.n !== allData.length){
    const idx = [];
    for (let i = 0; i < s.mask.length; i++) if (s.mask[i]) idx.push(i);
    v3SelIdxCache = { ver: s.version, n: allData.length, idx };
  }
  const idx = v3SelIdxCache.idx;
  if (!idx.length) return null;
  const vis = v3VisibleMask(), pos = v3.pts.pos, n = v3.pts.n;
  const m = v3.mvp, zr = v3.zRef, ze = v3.settings.zExag, W = v3.w, H = v3.h;
  const step = Math.max(1, Math.floor(idx.length / 20000));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, cnt = 0;
  for (let j = 0; j < idx.length; j += step){
    const i = idx[j];
    if (i >= n || !vis[i]) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], zz = zr + (pos[i * 3 + 2] - zr) * ze;
    const cw = m[3] * x + m[7] * y + m[11] * zz + m[15];
    if (cw <= 1e-9) continue;
    const nz = (m[2] * x + m[6] * y + m[10] * zz + m[14]) / cw;
    if (nz < -1 || nz > 1) continue;
    const sx = ((m[0] * x + m[4] * y + m[8] * zz + m[12]) / cw * 0.5 + 0.5) * W;
    const sy = (0.5 - (m[1] * x + m[5] * y + m[9] * zz + m[13]) / cw * 0.5) * H;
    if (sx < 0 || sy < 0 || sx > W || sy > H) continue;
    if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    cnt++;
  }
  return cnt ? { x0, y0, x1, y1, n: s.count } : null;
}
function v3PlaceInfo(){
  const b = document.getElementById('v3InfoBtn');
  if (!b || !v3.canvas) return;
  if (v3PopVisible() && v3PopHost.tok !== markTok('sel')) v3PopHost.pop.classList.remove('visible');
  const box = v3Info.on && v3Info.tok === markTok('sel') && !v3PopVisible() && !isExporting ? v3SelBox() : null;
  if (!box){ if (!b.hidden) b.hidden = true; return; }
  const card = document.getElementById('v3Card');
  const cr = v3.canvas.getBoundingClientRect(), kr = card.getBoundingClientRect();
  const bar = document.querySelector('#v3Card .v3-top');
  const topMin = bar ? bar.getBoundingClientRect().bottom - kr.top + 4 : 6;
  const rad = v3DrawnRadiusPx();
  const left = clamp(cr.left - kr.left + box.x1 + rad + 2, 6, card.clientWidth - 26);
  const top = clamp(cr.top - kr.top + box.y0 - rad - 22, Math.max(6, topMin), card.clientHeight - 26);
  b.style.left = Math.round(left) + 'px';
  b.style.top = Math.round(top) + 'px';
  b.title = 'Выделенные точки: ' + measLabel(box.n) + ' — показать сведения';
  b.hidden = false;
}
function bindV3Info(){
  const $ = id => document.getElementById(id);
  Object.assign(v3PopHost, { pop: $('v3Pop'), popBody: $('v3PopBody'), popCount: $('v3PopCount'), popClose: $('v3PopClose'),
    popExpand: $('v3PopExpand'), popGrip: $('v3PopGrip'), popActions: $('v3PopActions'), wrap: $('v3Card') });
  const btn = $('v3InfoBtn');
  btn.addEventListener('click', e => { e.stopPropagation(); openV3Info(); });
  bindPopoverHost(v3PopHost, withV3Pop, () => hideV3Pop());
  v3PopHost.pop.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  v3PopHost.pop.addEventListener('contextmenu', e => e.stopPropagation());
}

const LASSO_START_PX = 6;
function makeLassoLayer(wrap){
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  layer.setAttribute('class', 'lasso-layer');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  layer.appendChild(path);
  wrap.appendChild(layer);
  return { layer, path };
}
let lassoLayer = null, lassoPath = null;
function drawLasso(){
  if (!lasso || !lasso.active){ lassoLayer.classList.remove('visible'); return; }
  const r = chartCanvasWrap.getBoundingClientRect();
  lassoPath.setAttribute('d', lasso.pts.map((p, i) => (i ? 'L' : 'M') + (p.x - r.left).toFixed(1) + ' ' + (p.y - r.top).toFixed(1)).join(' ') + ' Z');
  lassoLayer.classList.add('visible');
}
function rowsInsideLasso(pts){
  const rect = canvas.getBoundingClientRect();
  const sx = PLOT_LOGICAL / rect.width, sy = PLOT_LOGICAL / rect.height;
  const poly = pts.map(p => ({ x: (p.x - rect.left) * sx, y: (p.y - rect.top) * sy }));
  const { cx, cy, R } = getPlotGeometry(PLOT_LOGICAL);
  const out = [];
  for (const p of lastRenderedPoles) if (pointInPoly(cx + p.x * R, cy + p.y * R, poly)) out.push(p.row);
  return out;
}
let linkPick = false;
let linkedArea = null;
function linkActive(){ return linkPick && splitTwoPanes(); }
function panePickedShown(p){ return !!(p && p.pickedOn && p.tabId !== MAIN_TAB && splitTwoPanes() && visiblePanes().includes(p)); }
function panePickedInContour(p){ return !!(p && p.pickedSum && panePickedShown(p)); }
let nbPickCache = { key: '', rows: [] };
function neighborPickedRows(allWindows){
  const me = livePane;
  if (!me || !splitTwoPanes()) return [];
  const other = visiblePanes().find(q => q !== me);
  if (!other || !allData.length) return [];
  const win = allWindows ? null : windowRange();
  const ms = mainSel();
  const sel = lassoPreviewMask || ms.mask;
  const key = lassoPreviewMask ? '' : [other.tabId, ctxMemKey(other.tabId), ms.version, dataVersion, filterVersion, rowsVersion,
    win ? win.axis + ':' + win.lo + ':' + win.hi : 'all'].join('|');
  if (key && nbPickCache.key === key) return nbPickCache.rows;
  const base = ensureBase();
  const nb = withCtx(tabCtx(other.tabId), () => { ensureVisibility(); return { mem: liveMemberMask(), vis: visMask }; });
  const out = [];
  for (let i = 0; i < allData.length; i++){
    if (!sel[i] || !base[i] || !nb.vis[i] || (nb.mem && !nb.mem[i])) continue;
    if (win && !rowInWindow(allData[i], win)) continue;
    out.push(allData[i]);
  }
  if (key) nbPickCache = { key, rows: out };
  return out;
}
function linkTok(){ return markTok('sel') + '|' + markTok('hl'); }
function linkedAreaValid(){ return !!(linkedArea && linkedArea.tok === linkTok() && linkedArea.areas.length); }
function keepLassoArea(poly, mode, tabId, linked){
  const prev = linkedAreaValid() && mode !== 'replace' ? linkedArea.areas : [];
  linkedArea = { areas: prev.concat([{ poly, mode, tabId, linked }]), tok: linkTok() };
}
function lassoUnitPoly(pts){
  const rect = canvas.getBoundingClientRect();
  const sx = PLOT_LOGICAL / rect.width, sy = PLOT_LOGICAL / rect.height;
  const { cx, cy, R } = getPlotGeometry(PLOT_LOGICAL);
  return pts.map(p => ({ x: ((p.x - rect.left) * sx - cx) / R, y: ((p.y - rect.top) * sy - cy) / R }));
}
function clearLinkedArea(){ if (linkedArea){ linkedArea = null; invalidate('pick'); } }
function drawLinkedArea(cx, cy, R){
  if (plotExportRender || isExporting || !linkedAreaValid()) return;
  const tab = liveTabId();
  linkedArea.areas.forEach(a => {
    if (!(a.linked ? linkActive() : a.tabId === tab)) return;
    const rem = a.mode === 'remove';
    ctx.save();
    ctx.beginPath();
    a.poly.forEach((q, i) => { const x = cx + q.x * R, y = cy + q.y * R; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.closePath();
    ctx.fillStyle = rem ? 'rgba(190,60,45,0.12)' : 'rgba(15,107,112,0.07)';
    ctx.fill();
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = rem ? 'rgba(190,52,38,0.95)' : 'rgba(15,107,112,0.85)';
    ctx.stroke();
    ctx.restore();
  });
}
function toggleLinkPick(){
  linkPick = !linkPick;
  if (!linkPick && linkedArea) linkedArea.areas = linkedArea.areas.filter(a => !a.linked);
  const moved = linkPick && applyLinkToKeptAreas();
  syncLinkPickBtn();
  showToast(moved ? 'Обводка связана: уже обведённая область выделена и на второй диаграмме'
    : linkPick ? 'Обводка связана: область, обведённая на одной диаграмме, выделяется и на другой' : 'Обводка диаграмм не связана', null, 2800);
  renderAllPanes();
}
function applyLinkToKeptAreas(){
  if (!linkActive() || !linkedAreaValid()) return false;
  const vp = visiblePanes();
  let moved = false;
  const out = [];
  linkedArea.areas.forEach(a => {
    const sp = vp.find(p => p.tabId === a.tabId);
    const other = sp && vp.find(x => x !== sp);
    if (a.linked || !sp || !other || !(a.tabId === MAIN_TAB || other.tabId !== MAIN_TAB)){ out.push(a); return; }
    const rows = [], seen = new Set();
    [sp, other].forEach(p => withPane(p, () => lastRenderedPoles.forEach(q => {
      if (!seen.has(q.row.key) && pointInPoly(q.x, q.y, a.poly)){ seen.add(q.row.key); rows.push(q.row); }
    })));
    withPane(sp, () => diagramMark(rows, a.mode));
    out.push(Object.assign({}, a, { linked: true }));
    moved = true;
  });
  linkedArea = { areas: out, tok: linkTok() };
  return moved;
}
function syncLinkPickBtn(){
  panes.forEach(p => {
    if (!p.link) return;
    const show = splitMode !== 'none' && visiblePanes().includes(p);
    const main = p.tabId === MAIN_TAB;
    const on = !main && !!p.pickedOn, sum = !main && !!p.pickedSum;
    const sig = [show, linkPick, main, on, sum].join(',');
    if (p._linkSig === sig) return;
    p._linkSig = sig;
    p.link.hidden = !show;
    p.root.classList.toggle('has-link', show);
    p.link.classList.toggle('active', linkPick);
    p.link.setAttribute('aria-pressed', linkPick ? 'true' : 'false');
    const set = (b, act, tip) => {
      if (!b) return;
      b.hidden = !show;
      b.disabled = main;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
      b.title = main ? 'На «Выборке» выделенные точки — её собственные: показывать с соседней нечего' : tip;
    };
    set(p.picked, on, on ? 'Точки, выделенные на соседней диаграмме, показаны здесь синими. Щелчок — скрыть'
      : 'Показать здесь синими точки, выделенные на соседней диаграмме');
    set(p.pickedDensity, sum, sum ? 'Точки, выделенные на соседней диаграмме, учитываются в контуре плотности этой. Щелчок — не учитывать'
      : 'Учитывать точки, выделенные на соседней диаграмме, в контуре плотности этой (включает и показ ●)');
  });
}
function endLasso(e, apply){
  const l = lasso;
  lasso = null;
  if (!l) return;
  try { l.el.releasePointerCapture(l.pointerId); } catch (err) {}
  lassoLayer.classList.remove('visible', 'lasso-add', 'lasso-remove');
  canvas.classList.remove('cursor-cross', 'cursor-add', 'cursor-remove');
  if (!l.active) return;
  dragSuppressClick = true;
  if (!apply) return;
  const src = livePane;
  const main = liveTabId() === MAIN_TAB;
  const rows = rowsInsideLasso(l.pts);
  const poly = lassoUnitPoly(l.pts);
  const linked = !!(linkActive() && src);
  if (linked){
    const other = visiblePanes().find(x => x !== src);
    if (other && (main || other.tabId !== MAIN_TAB)){
      const seen = new Set(rows.map(r => r.key));
      withPane(other, () => lastRenderedPoles.forEach(q => {
        if (!seen.has(q.row.key) && pointInPoly(q.x, q.y, poly)){ seen.add(q.row.key); rows.push(q.row); }
      }));
    }
  }
  const tok0 = linkTok();
  diagramMark(rows, l.mode);
  if (l.mode === 'replace' && !rows.length) linkedArea = null;
  else if (linkTok() !== tok0 || l.mode === 'replace'){
    if (linkedArea && linkedArea.tok === tok0) linkedArea.tok = linkTok();
    keepLassoArea(poly, l.mode, liveTabId(), linked);
  }
  render();
  if (linked) renderAllPanes();
  armPaneInfo(src);
}

function bindStereoShared(){
  densityScaleEnabledEl.addEventListener('change', () => renderAllPanes());
  pointSizeEl.addEventListener('input', () => renderAllPanes());
  contourStrengthEl.addEventListener('input', onContourHeaderSliderInput);
  document.addEventListener('selectstart', (e) => { if (lasso) e.preventDefault(); });
  window.addEventListener('blur', () => { if (lasso) endLasso(null, false); });
  document.addEventListener('click', (e) => {
    if (dragSuppressClick){ dragSuppressClick = false; return; }
    if (pointPopover.contains(e.target) || e.target === canvas) return;
    if (pointPopover.classList.contains('visible') && (e.target === chartCanvasWrap || e.target === chartCard || e.target === livePaneRoot())) hidePointPopover();
  });
}
function bindPopoverHost(h, run, onClose){
  const on = (el, type, fn, opts) => el.addEventListener(type, e => run(() => fn(e)), opts);
  on(h.popClose, 'click', (e) => { e.stopPropagation(); onClose(); });
  on(h.popExpand, 'click', (e) => {
    e.stopPropagation();
    popoverExpanded = !popoverExpanded;
    renderPopoverContent();
    clampPopoverIntoWrap();
  });
  let popoverResize = null;
  on(h.popGrip, 'pointerdown', (e) => {
    if (e.button !== 0) return;
    const sc = pointPopoverBody.querySelector('.pp-scroll');
    if (!sc) return;
    e.preventDefault(); e.stopPropagation();
    popoverResize = { id: e.pointerId, y: e.clientY, h: sc.getBoundingClientRect().height };
    pointPopover.classList.add('resizing');
    try { pointPopoverGrip.setPointerCapture(e.pointerId); } catch (err) {}
  });
  on(h.popGrip, 'pointermove', (e) => {
    const r = popoverResize;
    if (!r || e.pointerId !== r.id) return;
    const sc = pointPopoverBody.querySelector('.pp-scroll');
    if (!sc) return;
    const room = chartCanvasWrap.clientHeight - 4 - pointPopover.offsetTop - (pointPopover.offsetHeight - sc.offsetHeight);
    const hh = Math.max(60, Math.min(r.h + e.clientY - r.y, room));
    sc.style.maxHeight = hh + 'px';
    popoverMaxH = hh;
  });
  const endResize = (e) => {
    if (!popoverResize || e.pointerId !== popoverResize.id) return;
    popoverResize = null;
    pointPopover.classList.remove('resizing');
  };
  on(h.popGrip, 'pointerup', endResize);
  on(h.popGrip, 'pointercancel', endResize);
  on(h.pop, 'pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.pp-btn, .pp-grip, .pp-act')) return;
    const sc = e.target.closest('.pp-scroll');
    if (sc){
      if (e.pointerType !== 'mouse') return;
      if (e.target === sc && e.offsetX >= sc.clientWidth) return;
    }
    if (e.pointerType === 'mouse') e.preventDefault();
    popoverDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: pointPopover.offsetLeft, top: pointPopover.offsetTop, moved: false };
    try { pointPopover.setPointerCapture(e.pointerId); } catch (err) {}
  });
  on(h.pop, 'pointermove', (e) => {
    const d = popoverDrag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved){ if (Math.hypot(dx, dy) < 3) return; d.moved = true; pointPopover.classList.add('dragging'); }
    const maxL = Math.max(4, chartCanvasWrap.clientWidth - pointPopover.offsetWidth - 4);
    const maxT = Math.max(4, chartCanvasWrap.clientHeight - pointPopover.offsetHeight - 4);
    const left = clamp(d.left + dx, 4, maxL), top = clamp(d.top + dy, 4, maxT);
    pointPopover.style.left = left + 'px';
    pointPopover.style.top = top + 'px';
    popoverPin = { left, top };
  });
  const endDrag = (e) => {
    const d = popoverDrag;
    if (!d || e.pointerId !== d.id) return;
    popoverDrag = null;
    pointPopover.classList.remove('dragging');
  };
  on(h.pop, 'pointerup', endDrag);
  on(h.pop, 'pointercancel', endDrag);
}
function bindPaneStereo(p){
  const on = (el, type, fn, opts) => el.addEventListener(type, e => withPane(p, () => fn(e)), opts);
  on(p.zin, 'click', () => applyZoom(ZOOM_BUTTON_STEP));
  on(p.zout, 'click', () => applyZoom(1 / ZOOM_BUTTON_STEP));

  on(p.wrap, 'pointermove', (e) => {
    updateCursorForPointer(e);
    updateCursorReadout(e);
    if (lasso || isPanning || (typeof setsDrag !== 'undefined' && setsDrag)) return;
    const near = isPointerInsideCircle(e.clientX, e.clientY) ? findPointsNearClick(e.clientX, e.clientY, 10) : [];
    setHoverRow(near[0] || null);
  });
  on(p.wrap, 'pointerleave', () => {
    updateCursorReadout(null);
    if (!isPanning) canvas.classList.remove('cursor-point', 'cursor-grab', 'cursor-grabbing', 'cursor-add', 'cursor-remove');
    setHoverRow(null);
  });
  on(p.root, 'wheel', (e) => {
    if (insideScrollableBox(e.target, p.root)) return;
    e.preventDefault();
    if (windowRange() && !e.ctrlKey){ stopWindowPlay(); stepWindow(e.deltaY > 0 ? 1 : -1); return; }
    hidePointPopover();
    zoomLevel = clamp(zoomLevel * (e.deltaY < 0 ? 1.1 : 0.9), MIN_ZOOM, MAX_ZOOM);
    if (zoomLevel <= 1.001){ panX = 0; panY = 0; }
    applyViewTransform();
  }, { passive: false });
  on(p.plot, 'pointerdown', (e) => {
    lastFocusArea = 'stereo';
    const isMiddle = e.button === 1, isAlt = e.button === 0 && e.altKey;
    if (!isMiddle && !isAlt) return;
    if (zoomLevel <= 1.001) return;
    e.preventDefault();
    startPanning(e);
  });
  on(p.plot, 'pointermove', (e) => {
    if (!isPanning) return;
    panX = panOriginX + (e.clientX - panStartX);
    panY = panOriginY + (e.clientY - panStartY);
    applyViewTransform();
  });
  on(p.plot, 'pointerup', endPanning);
  on(p.plot, 'pointercancel', endPanning);
  on(p.plot, 'auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
  on(p.plot, 'click', (e) => {
    if (isPanning) return;
    if (setsSuppressClick){ setsSuppressClick = false; return; }
    if (dragSuppressClick){ dragSuppressClick = false; return; }
    if (setsModeOn && setsTool) return;
    if (setsModeOn && isPointerInsideCircle(e.clientX, e.clientY) && findWindowAt(pointerVecFromClient(e.clientX, e.clientY))) return;
    const near = findPointsNearClick(e.clientX, e.clientY);
    const mode = selectionModeOf(e);
    if (mode !== 'replace'){
      const marked = liveTabId() === MAIN_TAB ? highlightKeys() : mainSel().keys;
      const remove = mode === 'remove';
      const target = near.find(r => marked.has(r.key) === remove);
      if (!target) return;
      diagramMark([target], mode);
    } else {
      const hit = near[0];
      if (!hit){
        dismissPaneInfo(p);
        if (liveTabId() === MAIN_TAB && highlightKeys().size) setHighlightKeys(new Set());
        return;
      }
      diagramMark([hit], 'replace');
    }
    linkedArea = null;
    render();
    armPaneInfo(p);
  });
  bindPopoverHost(p, fn => withPane(p, fn), () => hidePointPopover());
  p.info.addEventListener('click', e => { e.stopPropagation(); focusPane(p); withPane(p, () => openPaneInfo(p.info)); });

  on(p.wrap, 'pointerdown', (e) => {
    dragSuppressClick = false;
    if (lasso) endLasso(e, false);
    if (e.target !== canvas && e.target !== chartCanvasWrap) return;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (e.altKey || isPanning || e.defaultPrevented) return;
    if (setsModeOn && (setsTool || setsDrag)) return;
    lasso = { pointerId: e.pointerId, el: e.target, pts: [{ x: e.clientX, y: e.clientY }], active: false, mode: selectionModeOf(e) };
  });
  on(p.wrap, 'pointermove', (e) => {
    if (!lasso || e.pointerId !== lasso.pointerId) return;
    if (setsDrag || isPanning || !(e.buttons & 1)){ endLasso(e, false); return; }
    if (!lasso.active){
      const s = lasso.pts[0];
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < LASSO_START_PX) return;
      lasso.active = true;
      try { lasso.el.setPointerCapture(e.pointerId); } catch (err) {}
      hidePointPopover();
      canvas.classList.remove(...CANVAS_CURSORS);
      canvas.classList.add(SELECTION_CURSOR[lasso.mode]);
      lassoLayer.classList.toggle('lasso-add', lasso.mode === 'add');
      lassoLayer.classList.toggle('lasso-remove', lasso.mode === 'remove');
    }
    const last = lasso.pts[lasso.pts.length - 1];
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 2) lasso.pts.push({ x: e.clientX, y: e.clientY });
    drawLasso();
  });
  on(p.wrap, 'pointerup', (e) => { if (lasso && e.pointerId === lasso.pointerId) endLasso(e, true); });
  on(p.wrap, 'pointercancel', () => { if (lasso) endLasso(null, false); });
  new ResizeObserver(() => withPane(p, () => fitCanvasToContainer())).observe(p.wrap);
}
function insideScrollableBox(el, stopAt){
  for (let n = el; n && n !== stopAt; n = n.parentElement){
    if (n.scrollHeight <= n.clientHeight + 1) continue;
    const oy = getComputedStyle(n).overflowY;
    if (oy === 'auto' || oy === 'scroll') return true;
  }
  return false;
}

const BLIND_DEFAULT_WIDTH = 20;
function tabBlind(){
  if (!liveCtx) return { on: false, width: BLIND_DEFAULT_WIDTH };
  if (!liveCtx.blind) liveCtx.blind = { on: false, width: BLIND_DEFAULT_WIDTH };
  return liveCtx.blind;
}
let blindHoleCache = { key: '', hole: null };
function blindHole(){
  if (!holes.length || !allData.length) return null;
  const key = [liveTabId(), liveMemKey(), dataVersion, filterVersion, rowsVersion].join('|');
  if (blindHoleCache.key === key) return blindHoleCache.hole;
  const rows = contentRows();
  let id = null, ok = rows.length > 0;
  for (let i = 0; ok && i < rows.length; i++){
    const r = rows[i];
    if (r.src !== 'hole' || r.hole == null){ ok = false; break; }
    if (id === null) id = r.hole; else if (r.hole !== id) ok = false;
  }
  const hole = ok ? holes.find(h => h.id === id) || null : null;
  blindHoleCache = { key, hole };
  return hole;
}
function blindAxis(hole){
  if (!hole.path || hole.path.length < 2) return hole.axis || { n: 0, e: 0, d: 1 };
  let rows = getSubset();
  if (!rows.length) rows = contentRows();
  let sn = 0, se = 0, sd = 0;
  const step = Math.max(1, Math.floor(rows.length / 400));
  for (let i = 0; i < rows.length; i += step){
    const a = holeAxisAt(hole, rows[i].depth);
    if (a){ sn += a.n; se += a.e; sd += a.d; }
  }
  const len = Math.hypot(sn, se, sd);
  return len > 1e-9 ? { n: sn / len, e: se / len, d: sd / len } : holeAxisAt(hole, 0);
}
const blindMaskCache = new Map();
function getBlindZoneMask(size, R, axis, width){
  const key = [axis.n.toFixed(4), axis.e.toFixed(4), axis.d.toFixed(4), width, size, R.toFixed(2), hemiTag()].join('|');
  if (blindMaskCache.has(key)) return blindMaskCache.get(key);
  const off = document.createElement('canvas');
  off.width = size; off.height = size;
  const octx = off.getContext('2d');
  const sinHalf = Math.sin(deg2rad(width / 2));
  const cx = size / 2, cy = size / 2;
  const img = octx.createImageData(size, size);
  const data = img.data;
  const feather = 2 / R;
  const baseAlpha = 22;
  const x0 = Math.max(0, Math.floor(cx - R - 2)), x1 = Math.min(size - 1, Math.ceil(cx + R + 2));
  const y0 = Math.max(0, Math.floor(cy - R - 2)), y1 = Math.min(size - 1, Math.ceil(cy + R + 2));
  const sgn = upperHemisphere ? -1 : 1;
  for (let py = y0; py <= y1; py++){
    const dy = (py + 0.5 - cy) / R;
    for (let px = x0; px <= x1; px++){
      const dx = (px + 0.5 - cx) / R;
      const rr = Math.hypot(dx, dy);
      if (rr > 1) continue;
      const plunge = Math.PI / 2 - projTheta(rr);
      const trend = Math.atan2(dx, -dy);
      const cosP = Math.cos(plunge);
      const vn = sgn * cosP * Math.cos(trend), ve = sgn * cosP * Math.sin(trend), vd = Math.sin(plunge);
      let a = (sinHalf - Math.abs(vn * axis.n + ve * axis.e + vd * axis.d)) / feather + 0.5;
      if (a <= 0) continue;
      if (a > 1) a = 1;
      const edgeFade = Math.min(1, (1 - rr) * R / 1.5);
      const idx = (py * size + px) * 4;
      data[idx] = 90; data[idx + 1] = 90; data[idx + 2] = 90;
      data[idx + 3] = Math.round(baseAlpha * a * Math.max(0, edgeFade));
    }
  }
  octx.putImageData(img, 0, 0);
  if (blindMaskCache.size > 6) blindMaskCache.clear();
  blindMaskCache.set(key, off);
  return off;
}
function drawBlindZone(cx, cy, R){
  const st = tabBlind();
  if (!st.on) return;
  const hole = blindHole();
  if (!hole) return;
  const axis = blindAxis(hole);
  const width = clamp(Number(st.width) || 0, 0, 90);
  if (width > 0){
    const physical = Math.min(canvas.width, 1600);
    const k = physical / PLOT_LOGICAL;
    const mask = getBlindZoneMask(physical, R * k, axis, width);
    ctx.save();
    ctx.drawImage(mask, cx - PLOT_LOGICAL / 2, cy - PLOT_LOGICAL / 2, PLOT_LOGICAL, PLOT_LOGICAL);
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = width > 0 ? 'rgba(60,60,60,0.30)' : 'rgba(45,45,45,0.50)';
  ctx.lineWidth = width > 0 ? 1.6 : 2.6;
  ctx.lineJoin = 'round';
  blindZoneCenterPolylines(axis, 720).forEach(line => {
    ctx.beginPath();
    line.forEach((p, i) => { const px = cx + p.x * R, py = cy + p.y * R; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
    ctx.stroke();
  });
  const p = projectDownDir(axis.n, axis.e, axis.d);
  const px = cx + p.x * R, py = cy + p.y * R, sz = 9;
  ctx.strokeStyle = tcol('rgba(90,90,90,0.55)', 'rgba(200,204,198,0.55)');
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px - sz, py); ctx.lineTo(px + sz, py);
  ctx.moveTo(px, py - sz); ctx.lineTo(px, py + sz);
  ctx.stroke();
  ctx.restore();
}
function paneBadgesSig(){
  const fl = allData.length ? activeItemFilters().map(f => { const fd = getField(f.key); return f.key + '=' + (fd ? filterChipValue(fd).text : ''); }) : [];
  return [liveTabId(), filterVersion, fl.join('|')].join('|');
}
function renderPaneTools(p){
  const host = p && p.tools;
  if (!host || isExporting) return;
  const hole = blindHole();
  const st = tabBlind();
  const has = allData.length > 0 && contentRows().length > 0;
  const sig = [liveTabId(), has, terzaghiOn, tzMapMode, hole ? hole.id : '-', st.on, st.width].join('|');
  if (host._sig === sig) return;
  if (host.contains(document.activeElement) && document.activeElement.type === 'number') return;
  host._sig = sig;
  host.innerHTML = '';
  if (!has) return;
  const grp = makeEl('span', 'chip-group');
  const lab = makeEl('label', 'chip');
  lab.title = 'Взвешивание Терцаги — только у «' + tabName(liveTabId()) + '»: поправка контура за ориентацию ствола (у картирования — откоса)';
  const cb = document.createElement('input');
  cb.type = 'checkbox'; cb.checked = !!terzaghiOn;
  cb.addEventListener('change', () => { withPane(p, () => { terzaghiOn = cb.checked; weightsKey = ''; }); host._sig = ''; invalidate('filter'); renderAllPanes(); });
  lab.appendChild(cb);
  lab.appendChild(makeEl('span', '', 'Терцаги'));
  grp.appendChild(lab);
  const more = makeEl('button', 'chip-more', '▾');
  more.type = 'button';
  more.title = 'Настройки поправки Терцаги (общие для всех)';
  more.setAttribute('aria-expanded', 'false');
  more.addEventListener('click', e => { e.stopPropagation(); focusPane(p); openTzPop(more); });
  grp.appendChild(more);
  host.appendChild(grp);
  if (hole){
    const bgrp = makeEl('span', 'chip-group blind-grp');
    const bl = makeEl('label', 'chip po-blind');
    bl.title = 'Область ориентаций, которые ствол скважины «' + hole.name + '» почти не пересекает';
    const bcb = document.createElement('input');
    bcb.type = 'checkbox'; bcb.checked = !!st.on;
    bcb.addEventListener('change', () => { withPane(p, () => { tabBlind().on = bcb.checked; }); host._sig = ''; withPane(p, () => { render(); renderPaneTools(p); }); });
    bl.appendChild(bcb);
    bl.appendChild(makeEl('span', '', 'Слепая зона'));
    bgrp.appendChild(bl);
    host.appendChild(bgrp);
    {
      const w = makeEl('label', 'po-width' + (st.on ? '' : ' off'));
      w.title = st.on ? 'Ширина зоны, °' : 'Ширина зоны, ° — включите «Слепую зону»';
      const inp = document.createElement('input');
      inp.type = 'number'; inp.min = '0'; inp.max = '90'; inp.step = '1'; inp.value = String(st.width);
      inp.disabled = !st.on;
      const apply = () => {
        const v = Number(inp.value);
        withPane(p, () => { tabBlind().width = Number.isFinite(v) ? clamp(Math.round(v), 0, 90) : BLIND_DEFAULT_WIDTH; });
        host._sig = '';
        withPane(p, () => { render(); renderPaneTools(p); });
      };
      inp.addEventListener('change', apply);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
      w.appendChild(inp);
      w.appendChild(makeEl('span', '', '°'));
      bgrp.appendChild(w);
    }
  }
}
function selOverlayInfo(){
  if (!allData.length || liveTabId() === MAIN_TAB) return null;
  const mem = liveMemberMask();
  if (!mem) return null;
  const sel = lassoPreviewMask || mainSel().mask;
  const base = ensureBase();
  ensureVisibility();
  const win = windowRange();
  const twin = splitTwoPanes();
  const own = [], guests = [];
  for (let i = 0; i < allData.length; i++){
    if (!sel[i] || !base[i]) continue;
    if (mem[i]){ if (visMask[i]) own.push(allData[i]); }
    else if (!twin && (!win || rowInWindow(allData[i], win))) guests.push(allData[i]);
  }
  return { own, guests };
}
function renderSelBar(p){
  const host = p && p.selbar;
  if (!host || isExporting) return;
  const show = paneShowsSelection();
  const total = allData.length ? mainSel().count : 0;
  const g = liveGroup();
  let nIn = 0, nOut = 0;
  if (g && total){
    const m = mainSel().mask;
    for (let i = 0; i < allData.length; i++) if (m[i]){ if (g.members.has(allData[i].key)) nIn++; else nOut++; }
  }
  const room = (p.root.clientWidth | 0) + ':' + (p.legend ? p.legend.offsetWidth | 0 : 0);
  const sig = [show, liveTabId(), total, nIn, nOut, !!lassoPreviewMask, g ? g.memVersion : '', mainSel().version, room].join('|');
  if (host._sig === sig) return;
  host._sig = sig;
  host.innerHTML = '';
  host.hidden = !show || !total || !!lassoPreviewMask;
  if (host.hidden) return;
  const txt = makeEl('span', 'sb-text');
  txt.appendChild(makeEl('i', 'sb-dot'));
  txt.appendChild(makeEl('span', 'sb-word', 'выделено'));
  txt.appendChild(makeEl('b', '', String(total)));
  txt.title = 'Выделено ' + measLabel(total) + ' — синим и в 3D, и на активной диаграмме';
  host.appendChild(txt);
  const act = (label, title, fn, cls, short, drop) => {
    const b = makeEl('button', 'sb-btn' + (cls ? ' ' + cls : ''), label);
    b.type = 'button'; b.title = title;
    if (short){ b.dataset.full = label; b.dataset.short = short; }
    if (drop) b.dataset.drop = drop;
    b.addEventListener('click', e => { e.stopPropagation(); focusPane(p); fn(b); });
    host.appendChild(b);
    return b;
  };
  const selRows = () => { const m = mainSel().mask; return allData.filter((r, i) => m[i]); };
  if (g && nOut) act('+ В группу ' + nOut, 'Добавить в «' + g.name + '» выделенные точки не из неё: ' + measLabel(nOut), () => addRowsToGroup(g, selRows().filter(r => !g.members.has(r.key))), '', '+' + nOut, '2').dataset.act = 'add';
  if (g && nIn) act('− Из группы ' + nIn, 'Убрать из «' + g.name + '» выделенные точки: ' + measLabel(nIn), () => removeRowsFromGroup(g, selRows().filter(r => g.members.has(r.key))), '', '−' + nIn, '2').dataset.act = 'remove';
  act('Новая группа', 'Новая группа из всех выделенных точек (' + total + ')', () => promptNewGroup(selRows()), '', 'Новая', '1').dataset.act = 'new';
  const ib = act('', 'Сведения о выделенных точках этой диаграммы: таблица, «Копировать»', b => withPane(p, () => openPaneInfo(b, 'sel')), 'sb-x sb-i');
  ib.innerHTML = INFO_ICON_SVG;
  ib.dataset.act = 'info';
  ib.setAttribute('aria-label', 'Сведения о выделенных точках');
  act('×', 'Снять выделение (Esc)', () => clearSelection(), 'sb-x').dataset.act = 'clear';
  fitSelBar(host);
  if (p && p.dscale && p.dscale.classList.contains('visible')) withPane(p, placeDensityScale);
}
function fitSelBar(host){
  host.classList.remove('tight');
  const btns = [...host.querySelectorAll('.sb-btn[data-short]')];
  btns.forEach(b => { b.textContent = b.dataset.full; b.hidden = false; });
  const fits = () => host.scrollWidth <= host.clientWidth + 1;
  if (fits()) return;
  host.classList.add('tight');
  if (fits()) return;
  btns.forEach(b => { b.textContent = b.dataset.short; });
  if (fits()) return;
  const order = btns.filter(b => b.dataset.drop === '1').concat(btns.filter(b => b.dataset.drop === '2'));
  for (const b of order){ b.hidden = true; if (fits()) return; }
}
function renderCondCaption(p){
  const el = p && p.cond;
  if (!el) return;
  const on = showCondCaption && allData.length > 0;
  el.hidden = !on;
  if (!on) return;
  const n = getSubset().length;
  const parts = ['N = ' + n.toLocaleString(numLoc()), projConditionText()];
  if (terzaghiOn) parts.push('поправка Терцаги');
  if (!isContourOff()) parts.push(contourCalcText(true));
  const txt = parts.join(' · ');
  const short = txt.replace(/(Нижняя|Верхняя) полусфера, (равноугольная|равноплощадная) проекция/, (m, a, b) => (a === 'Нижняя' ? 'нижн.' : 'верхн.') + ', ' + (b === 'равноугольная' ? 'равноуг.' : 'равноплощ.'))
    .replace('поправка Терцаги', 'Терцаги').replace(', окно ', ' ');
  el.dataset.full = txt; el.dataset.short = short; el.title = txt;
  const lv = +(p.root.dataset.pc || 0);
  const want = lv >= 2 ? short : txt;
  if (el.textContent !== want) el.textContent = want;
}
function contourCalcText(short){
  const spec = densitySpec();
  let t;
  if (spec.kind === 'auto'){
    const w = smoothKernelWindowPct(spec);
    t = short ? 'сглаженный ≈ ' + fmtTrim(w, 1) + ' %' : 'сглаженный (ядро Фишера, как окно ≈ ' + fmtTrim(w, 1) + ' %)';
  } else t = short ? (spec.kind === 'fisher' ? 'Фишер' : 'Шмидт') + ', окно ' + fmtTrim(spec.c, 2) + ' %'
    : 'распределение ' + (spec.kind === 'fisher' ? 'Фишера' : 'Шмидта') + ', окно подсчёта ' + fmtTrim(spec.c, 2) + ' %';
  const manual = contourStepped() ? !contourOpt.rangeAuto : smoothRangeManual();
  if (manual && !short){
    const r = contourRangeNow();
    t += ', диапазон ' + fmtTrim(r.min, 2) + '–' + fmtTrim(r.max, 2);
  }
  return t;
}
function bindPillGrip(p){
  const grip = p.pgrip;
  if (!grip) return;
  grip.addEventListener('click', e => e.stopPropagation());
  grip.addEventListener('dblclick', e => {
    e.stopPropagation();
    document.documentElement.style.removeProperty('--pill-w');
    try { localStorage.removeItem('s3d-pill-w'); } catch (err) {}
  });
  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = p.nav.getBoundingClientRect().width;
    grip.classList.add('dragging');
    document.body.classList.add('col-resizing');
    grip.setPointerCapture(e.pointerId);
    const move = ev => document.documentElement.style.setProperty('--pill-w', Math.round(clamp(w0 + ev.clientX - x0, 190, 560)) + 'px');
    const up = () => {
      grip.classList.remove('dragging');
      document.body.classList.remove('col-resizing');
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      try { localStorage.setItem('s3d-pill-w', document.documentElement.style.getPropertyValue('--pill-w')); } catch (err) {}
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
}
function renderPaneBadges(p){
  const host = p && p.badges;
  if (!host || isExporting) return;
  const sig = paneBadgesSig();
  if (host._sig === sig) return;
  host._sig = sig;
  host.innerHTML = '';
  const list = allData.length ? activeItemFilters() : [];
  const box = makeEl('div', 'pb-fbox' + (list.length > 1 ? ' multi' : ''));
  const rows = makeEl('div', 'pbf-rows');
  const sum = makeEl('div', 'pbf-sum');
  const tips = [];
  sum.appendChild(makeEl('span', 'pbf-k', 'Фильтры'));
  const sumV = makeEl('span', 'pbf-v', '');
  sum.appendChild(sumV);
  sum.appendChild(makeEl('span', 'pbf-n', String(list.length)));
  sum.appendChild(makeEl('span', 'pbf-caret', '\u25BE'));
  sum.addEventListener('click', e => {
    e.stopPropagation();
    box.classList.toggle('open');
    if (box.classList.contains('open')){
      const off = ev => { if (!box.contains(ev.target)){ box.classList.remove('open'); box.ownerDocument.removeEventListener('pointerdown', off, true); } };
      box.ownerDocument.addEventListener('pointerdown', off, true);
    }
  });
  box.appendChild(sum);
  box.appendChild(rows);
  list.forEach(flt => {
    const f = getField(flt.key);
    if (!f) return;
    const v = filterChipValue(f);
    const chip = makeEl('span', 'pb-flt');
    const tag = fieldSrcTag(f);
    chip.title = 'Фильтр «' + f.name + '»: ' + v.text + (tag ? ' — ' + SRC_TAG[tag].title.toLowerCase() : '') + '. Щелчок — изменить на вкладке «Фильтры», двойной щелчок — включить все значения (если включены все — выключить)';
    if (tag){ const m = makeEl('span', 'fchip-src ' + tag, SRC_TAG[tag].mark); chip.appendChild(m); }
    chip.appendChild(makeEl('span', 'pbf-k', f.name));
    chip.appendChild(makeEl('span', 'pbf-v', v.text));
    const x = makeEl('button', 'pbf-x', '\u00D7');
    x.type = 'button';
    x.title = 'Снять фильтр';
    x.addEventListener('click', e => {
      e.stopPropagation();
      filters = filters.filter(z => z.key !== flt.key);
      filtersChanged();
      renderFiltersUI();
      renderLegendUI();
    });
    chip.appendChild(x);
    let clickT = 0;
    chip.addEventListener('click', e => {
      e.stopPropagation();
      if (e.detail > 1) return;
      clearTimeout(clickT);
      clickT = setTimeout(() => openFilterInPanel(flt.key), 220);
    });
    chip.addEventListener('dblclick', e => {
      e.stopPropagation(); e.preventDefault();
      clearTimeout(clickT);
      activateAllFilterValues(flt.key);
    });
    rows.appendChild(chip);
    tips.push(f.name + ': ' + v.text);
  });
  if (rows.childElementCount){
    sumV.textContent = list.map(flt => { const f = getField(flt.key); return f ? f.name : ''; }).filter(Boolean).join(', ');
    sum.title = tips.join('\n') + '\nЩелчок — показать фильтры';
    host.appendChild(box);
  }
  host.hidden = !host.childElementCount;
}

let diagPointAlpha = 1;
const headerPops = [];
function closeHeaderPops(){
  let any = false;
  headerPops.forEach(h => { if (!h.pop.hidden){ h.close(); any = true; } });
  return any;
}
function makePopFloating(pop, x, y){
  const w = pop.offsetWidth;
  pop.classList.add('floating');
  pop.style.position = 'fixed';
  pop.style.left = Math.round(clamp(x, 4, winOf(pop).innerWidth - Math.min(w, winOf(pop).innerWidth) - 4)) + 'px';
  pop.style.top = Math.round(clamp(y, 4, winOf(pop).innerHeight - 40)) + 'px';
  pop._float = { x: parseFloat(pop.style.left), y: parseFloat(pop.style.top) };
}
function dockPop(pop){
  pop.classList.remove('floating');
  pop.style.position = '';
  pop.style.top = '';
  pop.style.left = '0px';
  pop._float = null;
}
function bindPopDrag(pop){
  const title = pop.querySelector('.hp-title[data-drag]');
  if (!title) return;
  title.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    const r = pop.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    title.setPointerCapture(e.pointerId);
    const move = ev => makePopFloating(pop, ev.clientX - dx, ev.clientY - dy);
    const up = () => { title.removeEventListener('pointermove', move); title.removeEventListener('pointerup', up); title.removeEventListener('pointercancel', up); };
    title.addEventListener('pointermove', move);
    title.addEventListener('pointerup', up);
    title.addEventListener('pointercancel', up);
  });
  title.addEventListener('dblclick', e => { if (!e.target.closest('button') && pop._float){ dockPop(pop); placePopUnderButton(pop); } });
}
function placePopUnderButton(pop){
  pop.style.left = '0px';
  const r = pop.getBoundingClientRect();
  const over = r.right - (winOf(pop).innerWidth - 8);
  if (over > 0) pop.style.left = (-over) + 'px';
}
function bindHeaderPop(btnId, popId, onOpen, zoneId, caretId){
  const btn = document.getElementById(btnId), pop = document.getElementById(popId);
  if (!btn || !pop) return;
  const zone = (zoneId && document.getElementById(zoneId)) || btn;
  const caret = caretId && document.getElementById(caretId);
  if (caret) caret.addEventListener('click', e => { e.stopPropagation(); btn.click(); });
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (!pop.hidden){ close(); return; }
    headerPops.forEach(h => { if (h.pop !== pop && !h.pop.hidden && !h.pop._float) h.close(); });
    closeTzPop();
    if (onOpen) onOpen();
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    if (pop._float) makePopFloating(pop, pop._float.x, pop._float.y);
    else placePopUnderButton(pop);
  });
  pop.querySelectorAll('[data-close]').forEach(x => x.addEventListener('click', e => { e.stopPropagation(); close(); btn.focus(); }));
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop._float && !pop.contains(e.target) && !zone.contains(e.target)) close(); });
  pop.addEventListener('keydown', e => { if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); btn.focus(); } });
  bindPopDrag(pop);
  headerPops.push({ pop, btn, close });
}
const pctOf = v => Math.round(v) + ' %';

const PTS_COLOR_MODES = [
  { v: 'group', label: 'По группам' },
  { v: 'ds', label: 'По скважинам и наборам' },
  { v: 'set', label: 'По системам трещин' },
  { v: 'kin', label: 'Кинематика' },
  { v: 'field', label: 'По полю' },
  { v: 'single', label: 'Один цвет' }
];
const SPECIAL_COLOR_KEYS = ['group', 'ds', 'set', 'kin'];
function ptsColorMode(){
  if (!legend.key) return 'single';
  return SPECIAL_COLOR_KEYS.includes(legend.key) ? legend.key : 'field';
}
function ptsFieldChoices(){ return allFields().filter(f => !SPECIAL_COLOR_KEYS.includes(f.key)); }
function defaultColorField(){
  const lf = typeof lithoFieldBase === 'function' ? lithoFieldBase() : null;
  if (lf) return lf.key;
  const attr = attrFields.find(f => fieldIsCategorical(f));
  return attr ? attr.key : 'z';
}
function sampleFieldColors(f, k){
  if (!f || !allData.length) return [];
  if (!fieldIsCategorical(f)) return [0, 0.5, 1].map(t => rgbToHex(...rampRGB(legend.ramp, t).map(Math.round)));
  const vals = categoryValues(f).filter(v => v !== '' && v !== 'Вне групп' && v !== 'Вне систем' && v !== 'Анализ выключен');
  return vals.slice(0, k || 3).map((v, i) => categoryColor(f, v, i));
}
function updatePtsIcon(){
  const key = effLegendKey();
  let cols;
  if (!key) cols = [singlePointColor];
  else {
    cols = sampleFieldColors(getField(key), 3);
    if (key === 'kin') cols = ['#d62828', '#a9b3b0'];
    if (!cols.length) cols = [DEFAULT_POINT_FILL];
  }
  const sig = cols.join(',');
  document.querySelectorAll('.pts-ico').forEach(ico => {
    if (ico.dataset.sig === sig) return;
    ico.dataset.sig = sig;
    ico.innerHTML = '';
    cols.forEach(c => { const i = document.createElement('i'); i.style.background = c; ico.appendChild(i); });
  });
}
function setPtsColorMode(mode, fieldKey){
  if (mode === 'single') setLegendField(null);
  else if (mode === 'field') setLegendField(fieldKey || (ptsColorMode() === 'field' ? legend.key : defaultColorField()));
  else setLegendField(mode);
  syncPointsPops();
}
function renderPtsColorList(host){
  if (!host) return;
  const sig = [groupsVersion, setsVersion, kin.show ? 1 : 0, dataVersion, attrFields.map(f => f.key + (f.asCat ? 'c' : '')).join(','),
    JSON.stringify(legendColors)].join('|');
  const name = 'ptsColor-' + (host.dataset.colors || 'x');
  if (host.dataset.sig !== sig){
    host.dataset.sig = sig;
    const focusV = document.activeElement && host.contains(document.activeElement) ? (document.activeElement.closest('.hp-radio') || {}).dataset : null;
    host.innerHTML = '';
    PTS_COLOR_MODES.forEach(o => {
      const row = makeEl('label', 'hp-radio');
      row.dataset.v = o.v;
      const rb = document.createElement('input');
      rb.type = 'radio'; rb.name = name; rb.value = o.v;
      rb.addEventListener('change', () => { if (rb.checked) setPtsColorMode(o.v); });
      row.appendChild(rb);
      row.appendChild(makeEl('span', 'rd'));
      row.appendChild(makeEl('span', 'rl', o.label));
      let note = '';
      if (o.v === 'group' && !groups.length) note = 'групп нет';
      if (o.v === 'set' && !fractureSets.length) note = 'систем нет';
      if (o.v === 'kin') note = kin.show ? 'критичные — красным' : 'где анализ включён';
      if (note) row.appendChild(makeEl('span', 'rnote', note));
      if (o.v === 'field'){
        const sel = document.createElement('select');
        sel.title = 'Поле для окраски';
        ptsFieldChoices().forEach(f => {
          const op = document.createElement('option');
          op.value = f.key; op.textContent = f.name;
          sel.appendChild(op);
        });
        sel.addEventListener('click', e => e.stopPropagation());
        sel.addEventListener('change', () => setPtsColorMode('field', sel.value));
        row.appendChild(sel);
      } else if (o.v === 'single'){
        const ci = document.createElement('input');
        ci.type = 'color'; ci.value = singlePointColor; ci.title = 'Цвет всех точек';
        ci.addEventListener('input', () => {
          singlePointColor = ci.value;
          if (legend.key) setLegendField(null); else invalidate('colors');
          updatePtsIcon();
        });
        row.appendChild(ci);
      } else {
        const sw = makeEl('span', 'rs');
        const cols = o.v === 'kin' ? ['#d62828', '#a9b3b0'] : sampleFieldColors(getField(o.v), 3);
        cols.forEach(c => { const i = document.createElement('i'); i.style.background = c; sw.appendChild(i); });
        row.appendChild(sw);
      }
      host.appendChild(row);
    });
    const rr = makeEl('div', 'hp-row hp-row2 pts-ramp');
    rr.appendChild(makeEl('span', 'hp-cap', 'Шкала'));
    const rsel = document.createElement('select');
    rsel.className = 'hp-num';
    Object.entries(RAMP_NAMES).forEach(([k, nm]) => { const op = document.createElement('option'); op.value = k; op.textContent = nm; rsel.appendChild(op); });
    rsel.addEventListener('change', () => { legend.ramp = rsel.value; invalidate('colors'); renderLegendUI(); });
    rr.appendChild(rsel);
    host.appendChild(rr);
    if (focusV && focusV.v){ const el = host.querySelector(`.hp-radio[data-v="${focusV.v}"] input`); if (el) el.focus(); }
  }
  const mode = ptsColorMode();
  host.querySelectorAll('.hp-radio').forEach(r => {
    const on = r.dataset.v === mode;
    r.classList.toggle('on', on);
    const rb = r.querySelector('input[type=radio]');
    if (rb) rb.checked = on;
  });
  const sel = host.querySelector('.hp-radio[data-v="field"] select');
  const fk = mode === 'field' ? legend.key : defaultColorField();
  if (sel && document.activeElement !== sel && sel.value !== fk) sel.value = fk;
  const ci = host.querySelector('input[type=color]');
  if (ci && document.activeElement !== ci && ci.value !== singlePointColor) ci.value = singlePointColor;
  const f = mode === 'field' ? getField(legend.key) : null;
  const rr = host.querySelector('.pts-ramp');
  if (rr){
    rr.hidden = !(f && !fieldIsCategorical(f));
    const rsel = rr.querySelector('select');
    if (rsel.value !== legend.ramp) rsel.value = legend.ramp;
  }
}
const popSet = (id, v) => { const el = document.getElementById(id); if (el && String(el.value) !== String(v)) el.value = v; };
const popTxt = (id, t) => { const el = document.getElementById(id); if (el && el.textContent !== t) el.textContent = t; };
const segSync = (id, v) => document.querySelectorAll('#' + id + ' button').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
function syncSizeMinis(){
  const S = v3.settings;
  const abs = S.sizeMode === 'abs';
  const m3 = document.getElementById('v3PtSizeMini');
  if (m3 && document.activeElement !== m3){
    if (abs){ m3.min = '0.5'; m3.max = '20'; } else { m3.min = '3'; m3.max = '18'; }
    m3.value = String(abs ? S.pointSizeM : S.pointSize);
  }
  if (m3) m3.title = 'Размер точек в 3D: ' + (abs ? fmtTrim(Number(S.pointSizeM), 1) + ' м' : fmtTrim(Number(S.pointSize), 1));
  const md = document.getElementById('pointSizeMini');
  if (md && document.activeElement !== md) md.value = pointSizeEl.value;
  if (md) md.title = 'Размер полюсов на диаграмме: ' + fmtTrim(Number(pointSizeEl.value), 1) + (Number(pointSizeEl.value) ? '' : ' (без полюсов)');
  [m3, md].forEach(el => { if (el){ const lo = Number(el.min), hi = Number(el.max); el.style.setProperty('--fill', (hi > lo ? clamp((Number(el.value) - lo) / (hi - lo), 0, 1) * 100 : 0).toFixed(1) + '%'); } });
}
function syncPointsPops(){
  updatePtsIcon();
  syncSizeMinis();
  const dp = document.getElementById('ptsPop'), vp = document.getElementById('v3PtsPop');
  if (dp && !dp.hidden){
    popTxt('pointValue', fmtTrim(Number(pointSizeEl.value), 1));
    popSet('diagAlpha', Math.round((1 - diagPointAlpha) * 100));
    popTxt('diagAlphaVal', pctOf((1 - diagPointAlpha) * 100));
    renderPtsColorList(document.getElementById('ptsColorList'));
  }
  if (vp && !vp.hidden){
    const S = v3.settings;
    const abs = S.sizeMode === 'abs';
    segSync('v3StyleSeg', S.pointStyle || 'ball');
    segSync('v3SizeModeSeg', abs ? 'abs' : 'rel');
    const sz = document.getElementById('v3PtSize');
    if (abs){ sz.min = '0.5'; sz.max = '20'; sz.step = '0.5'; } else { sz.min = '3'; sz.max = '18'; sz.step = '0.5'; }
    popSet('v3PtSize', abs ? S.pointSizeM : S.pointSize);
    popTxt('v3PtSizeCap', abs ? 'диаметр, м' : 'на экране');
    popTxt('v3PtSizeVal', abs ? fmtTrim(Number(S.pointSizeM), 1) + ' м' : fmtTrim(S.pointSize, 1));
    popSet('v3PtAlpha', Math.round((1 - (S.pointAlpha != null ? S.pointAlpha : 1)) * 100));
    popTxt('v3PtAlphaVal', pctOf((1 - (S.pointAlpha != null ? S.pointAlpha : 1)) * 100));
    const top = document.getElementById('v3OnTop'); if (top) top.checked = !!S.pointsOnTop;
    const dim = document.getElementById('v3Dim'); if (dim) dim.checked = !!S.dimUnselected;
    renderPtsColorList(vp.querySelector('.pts-color-list'));
  }
}
const syncPointsPop = syncPointsPops;
function bindPointsPop(){
  bindHeaderPop('ptsBtn', 'ptsPop', () => setTimeout(syncPointsPops, 0), 'ptsChip', 'ptsCar');
  bindHeaderPop('v3PtsBtn', 'v3PtsPop', () => setTimeout(syncPointsPops, 0), 'v3PtsChip', 'v3PtsCar');
  const S = v3.settings;
  const diagA = document.getElementById('diagAlpha');
  diagA.addEventListener('input', () => { diagPointAlpha = 1 - Number(diagA.value) / 100; popTxt('diagAlphaVal', pctOf(Number(diagA.value))); renderAllPanes(); });
  pointSizeEl.addEventListener('input', () => { pointValue.textContent = fmtTrim(Number(pointSizeEl.value), 1); syncSizeMinis(); });
  const md = document.getElementById('pointSizeMini');
  md.addEventListener('input', () => { pointSizeEl.value = md.value; pointSizeEl.dispatchEvent(new Event('input')); syncSizeMinis(); });
  const m3 = document.getElementById('v3PtSizeMini');
  m3.addEventListener('input', () => {
    if (S.sizeMode === 'abs') S.pointSizeM = Number(m3.value); else S.pointSize = Number(m3.value);
    syncPointsPops();
    v3Render();
  });
  document.querySelectorAll('#v3StyleSeg button').forEach(b => b.addEventListener('click', () => { S.pointStyle = b.dataset.v; syncPointsPops(); v3Render(); }));
  document.querySelectorAll('#v3SizeModeSeg button').forEach(b => b.addEventListener('click', () => { S.sizeMode = b.dataset.v === 'abs' ? 'abs' : 'rel'; syncPointsPops(); v3Render(); }));
  const sz = document.getElementById('v3PtSize');
  sz.addEventListener('input', () => {
    if (S.sizeMode === 'abs'){ S.pointSizeM = Number(sz.value); popTxt('v3PtSizeVal', fmtTrim(S.pointSizeM, 1) + ' м'); }
    else { S.pointSize = Number(sz.value); popTxt('v3PtSizeVal', fmtTrim(S.pointSize, 1)); }
    syncSizeMinis();
    v3Render();
  });
  const al = document.getElementById('v3PtAlpha');
  al.addEventListener('input', () => { S.pointAlpha = 1 - Number(al.value) / 100; popTxt('v3PtAlphaVal', pctOf(Number(al.value))); v3Render(); });
  document.getElementById('v3OnTop').addEventListener('change', e => { S.pointsOnTop = e.target.checked; v3Render(); });
  document.getElementById('v3Dim').addEventListener('change', e => { S.dimUnselected = e.target.checked; invalidate('selection'); });
  updatePtsIcon();
}

function renderViewUI(){
  const S = v3.settings;
  const L = analysisLayer();
  const sel = document.getElementById('reliefSel');
  if (!sel) return;
  const meshes = [];
  surfaces.forEach(s => s.layers.forEach(x => { if (x.type === 'mesh') meshes.push(x); }));
  const sig = meshes.map(x => x.id + ':' + surfaceLayerTitle(x)).join('|') + '#' + (analysisLayerId || '');
  if (sel.dataset.sig !== sig){
    sel.dataset.sig = sig;
    sel.innerHTML = '';
    const none = document.createElement('option'); none.value = ''; none.textContent = meshes.length ? '— не назначен —' : 'нет каркасов';
    sel.appendChild(none);
    meshes.forEach(x => { const o = document.createElement('option'); o.value = String(x.id); o.textContent = surfaceLayerTitle(x); sel.appendChild(o); });
  }
  sel.value = L ? String(L.id) : '';
  sel.disabled = !meshes.length;
  const mode = document.getElementById('meshColorMode');
  mode.value = S.meshColorMode || 'flat';
  mode.disabled = !L;
  const col = document.getElementById('reliefColor');
  col.hidden = !L || mode.value !== 'flat';
  if (L && document.activeElement !== col) col.value = L.color || '#c8c3b6';
  const fade = document.getElementById('reliefFade');
  const tr = L ? 100 - (L.opacity != null ? L.opacity : S.meshOpacity) : 0;
  fade.value = String(Math.round(tr));
  fade.disabled = !L;
  popTxt('reliefFadeVal', pctOf(tr));
  const orow = document.getElementById('orthoRow');
  const osig = v3Ortho ? 'o:' + v3Ortho.name : 'none';
  if (orow.dataset.sig !== osig){
    orow.dataset.sig = osig;
    orow.innerHTML = '';
    if (v3Ortho){
      const nm = makeEl('span', 'vw-ortho-name', v3Ortho.name);
      nm.title = v3Ortho.name + (v3Ortho.info ? ' — ' + v3Ortho.info : '');
      orow.appendChild(nm);
      const rep = makeEl('button', 'hp-link', 'заменить'); rep.type = 'button';
      rep.addEventListener('click', () => pickOrtho());
      const del = makeEl('button', 'hp-link', 'убрать'); del.type = 'button';
      del.addEventListener('click', () => removeOrtho());
      orow.appendChild(rep); orow.appendChild(del);
    } else {
      const add = makeEl('button', 'hp-btn', 'Загрузить TIFF…'); add.type = 'button'; add.id = 'orthoAddBtn';
      add.title = 'Снимок натягивается на рельеф по координатам: GeoTIFF или TIFF вместе с файлом привязки .tfw';
      add.addEventListener('click', () => pickOrtho());
      orow.appendChild(add);
    }
  }
  const lab = document.getElementById('v3Labels'); if (lab) lab.checked = !!S.labels;
  const per = document.getElementById('v3Persp'); if (per) per.checked = !!v3.cam.persp;
  const ico = document.getElementById('reliefIco');
  if (ico) ico.classList.toggle('off', !L);
}
function bindReliefPop(){
  bindHeaderPop('reliefBtn', 'reliefPop', () => setTimeout(renderViewUI, 0));
  const S = v3.settings;
  document.getElementById('reliefSel').addEventListener('change', e => {
    const id = e.target.value ? Number(e.target.value) : null;
    if (id == null){ if (analysisLayerId != null) setAnalysisLayer(analysisLayerId); }
    else if (id !== analysisLayerId) setAnalysisLayer(id);
    renderViewUI();
  });
  document.getElementById('meshColorMode').addEventListener('change', async e => {
    const sel = e.target;
    if (sel.value === 'ortho' && !v3Ortho){
      sel.value = S.meshColorMode;
      await pickOrtho();
      renderViewUI();
      return;
    }
    S.meshColorMode = sel.value;
    renderViewUI();
    v3Render();
  });
  document.getElementById('reliefColor').addEventListener('input', e => {
    const L = analysisLayer();
    if (!L) return;
    L.color = e.target.value;
    v3Render();
  });
  document.getElementById('reliefColor').addEventListener('change', () => renderDataList());
  const fade = document.getElementById('reliefFade');
  fade.addEventListener('input', () => {
    const L = analysisLayer();
    if (!L) return;
    L.opacity = 100 - Number(fade.value);
    popTxt('reliefFadeVal', pctOf(Number(fade.value)));
    v3SceneVersion++;
    v3Render();
  });
  fade.addEventListener('change', () => renderDataList());
  document.getElementById('v3Labels').addEventListener('change', e => { S.labels = e.target.checked; v3Render(); });
  document.getElementById('v3Persp').addEventListener('change', e => { v3.cam.persp = e.target.checked; v3Render(); });
  renderViewUI();
}

function syncDiagPop(){
  segSync('hemiSeg', upperHemisphere ? 'upper' : 'lower');
  segSync('projSeg', projEqualArea ? 'area' : 'angle');
  segSync('gridSeg', gridKind);
  const az = document.getElementById('azLabels'); if (az) az.checked = showAzLabels;
  const cc = document.getElementById('condCaption'); if (cc) cc.checked = showCondCaption;
}
function projectionChanged(){
  densityGridGeom = null;
  forEachTabCtx(() => { if (typeof bumpSets === 'function') bumpSets(); });
  invalidate('filter');
  renderAllPanes();
}
function setHemisphere(upper){
  if (upperHemisphere === !!upper) return;
  upperHemisphere = !!upper;
  syncDiagPop();
  projectionChanged();
}
function bindDiagPop(){
  bindHeaderPop('diagBtn', 'diagPop', () => setTimeout(syncDiagPop, 0));
  document.querySelectorAll('#hemiSeg button').forEach(b => b.addEventListener('click', () => setHemisphere(b.dataset.v === 'upper')));
  document.querySelectorAll('#projSeg button').forEach(b => b.addEventListener('click', () => {
    const ea = b.dataset.v === 'area';
    if (ea === projEqualArea) return;
    projEqualArea = ea;
    syncDiagPop();
    projectionChanged();
  }));
  document.querySelectorAll('#gridSeg button').forEach(b => b.addEventListener('click', () => { gridKind = b.dataset.v === 'equatorial' ? 'equatorial' : 'polar'; syncDiagPop(); renderAllPanes(); }));
  document.getElementById('azLabels').addEventListener('change', e => { showAzLabels = e.target.checked; renderAllPanes(); });
  document.getElementById('condCaption').addEventListener('change', e => { showCondCaption = e.target.checked; renderAllPanes(); });
  syncDiagPop();
}

function autoContourActive(){ return !!smoothAutoEnabled && !contourStepped() && !smoothRangeManual(); }
function currentContourTop(){
  if (!allData.length || !panes.length) return 0;
  const p = focusedPane();
  try { return withPane(p, () => contourRefs(densitySpec()).T); } catch (e) { return 0; }
}
function setSteppedRangeAuto(enabled){
  enabled = !!enabled;
  if (!enabled && contourOpt.rangeAuto){
    const b = contourAutoBands(currentContourTop());
    contourOpt.min = 0;
    contourOpt.max = +b.max.toFixed(6);
  }
  contourOpt.rangeAuto = enabled;
  if (!enabled) contourOpt.min = 0;
}
function updateContourIcon(){
  const ico = document.getElementById('ctIco');
  if (!ico) return;
  const off = isContourOff();
  ico.classList.toggle('off', off);
  const bg = off ? '' : contourStepped() ? paletteStepsCss(contourOpt.palette, Math.min(contourIntervals(), 8), '90deg') : paletteCss(contourOpt.palette, '90deg');
  if (ico.style.backgroundImage !== bg) ico.style.backgroundImage = bg;
  const btn = document.getElementById('ctBtn');
  if (btn) btn.classList.toggle('muted-off', off);
}
function paletteStepsCss(name, N, dir){
  const parts = [];
  for (let k = 0; k < N; k++){
    const c = paletteRGB(name, N > 1 ? k / (N - 1) : 1).join(',');
    parts.push(`rgb(${c}) ${(k / N * 100).toFixed(2)}%`, `rgb(${c}) ${((k + 1) / N * 100).toFixed(2)}%`);
  }
  return `linear-gradient(${dir}, ${parts.join(', ')})`;
}
function steppedHeaderSliderBounds(){
  const auto = contourAutoBands(currentContourTop());
  const base = Math.max(auto.max, 0.0001);
  return { low: Math.max(base * 0.15, 0.00001), high: Math.max(base * 2.5, base * 0.3), autoMax: auto.max };
}
function steppedMaxFromSlider(value, bounds){
  const t = clamp((Number(value) - 1) / 99, 0, 1);
  return bounds.high * Math.pow(bounds.low / bounds.high, t);
}
function steppedSliderFromMax(maxValue, bounds){
  const v = clamp(Number(maxValue) || bounds.autoMax, bounds.low, bounds.high);
  const t = Math.log(bounds.high / v) / Math.log(bounds.high / bounds.low);
  return Math.round(1 + clamp(t, 0, 1) * 99);
}
function steppedHeaderSliderConfig(){
  const bounds = steppedHeaderSliderBounds();
  const current = smoothRangeManual() ? contourOpt.smoothRange.max : contourOpt.rangeAuto ? bounds.autoMax : (Number(contourOpt.max) || bounds.autoMax);
  return { min: 1, max: 100, step: 1, value: steppedSliderFromMax(current, bounds), autoMax: bounds.autoMax,
    rangeMax: current, low: bounds.low, high: bounds.high };
}
function currentContourRefsU(){
  if (!allData.length || !panes.length) return { R: 0, T: 0 };
  try { return withPane(focusedPane(), () => contourRefs(densitySpec())); } catch (e) { return { R: 0, T: 0 }; }
}
function contourRangeNow(){
  const rel = contourOpt.units === 'rel';
  if (contourStepped()){
    const b = contourBands(currentContourTop());
    return { min: b.min, max: b.max, manual: !contourOpt.rangeAuto, digits: b.rel ? 0 : b.step >= 1 ? 1 : 2 };
  }
  if (smoothRangeManual()) return { ...contourOpt.smoothRange, manual: true, digits: 2 };
  const { R: Ru, T } = currentContourRefsU();
  if (!(Ru > 0 && T > 0)) return { min: 0, max: 0, manual: false, digits: 1 };
  const pr = getContourParams();
  const base = rel ? Ru / T * 100 : Ru;
  const lo = base * Math.pow(Math.max(0, pr.threshold), 1 / pr.power);
  const hi = base * Math.pow(pr.threshold + 1 / pr.gain, 1 / pr.power);
  const d = hi >= 20 ? 0 : hi >= 2 ? 1 : 2;
  return { min: lo, max: hi, manual: false, digits: d };
}
function syncRangeInputs(){
  const a = document.getElementById('ctMin'), b = document.getElementById('ctMax');
  if (!a || !b) return;
  const r = contourRangeNow();
  const fmt = v => fmtTrim(v, r.digits);
  [[a, r.min], [b, r.max]].forEach(([el, v]) => {
    if (document.activeElement === el) return;
    el.value = r.max > 0 || r.manual ? fmt(v) : '';
    el.classList.toggle('ct-auto-val', !r.manual);
  });
  const units = document.getElementById('ctRangeUnits');
  if (units) units.textContent = contourOpt.units === 'rel' ? '% от макс.' : contourOpt.units === 'abs' ? (densitySpec().kind === 'auto' ? '× равномерной' : '% в окне') : 'замеров';
  const autoBtn = document.getElementById('ctRangeAuto');
  if (autoBtn) autoBtn.hidden = !r.manual;
  const hint = document.getElementById('ctRangeHint');
  if (hint){
    hint.textContent = r.manual
      ? 'Вручную: реже «от» — без цвета, плотнее «до» — ' + (contourStepped() ? 'верхний цвет' : 'красный') + '. Ползунок в шапке двигает «до».'
      : contourStepped() ? 'По данным: от 0 до «круглого» верха над самым плотным местом. Введите числа — диапазон станет ручным.'
      : smoothAutoEnabled ? 'По данным: самое плотное место — красным (Авто). Введите числа — диапазон станет ручным.'
      : 'По ползунку насыщенности. Введите числа — диапазон станет ручным.';
  }
}
function applyRangeInputs(){
  const a = document.getElementById('ctMin'), b = document.getElementById('ctMax');
  const parse = el => { const v = Number(String(el.value).trim().replace(',', '.')); return String(el.value).trim() !== '' && Number.isFinite(v) ? v : null; };
  const cur = contourRangeNow();
  let lo = parse(a), hi = parse(b);
  if (lo == null) lo = cur.manual ? cur.min : 0;
  if (hi == null) hi = cur.max;
  lo = Math.max(0, lo);
  if (lo > hi){ const t = lo; lo = hi; hi = t; }
  if (!(hi > lo)){ syncRangeInputs(); showToast('«До» должно быть больше «от»', 'warn', 2400); return; }
  if (contourStepped()){
    contourOpt.rangeAuto = false; contourOpt.min = lo; contourOpt.max = hi;
  } else {
    if (!smoothRangeManual()) smoothContourStrength = clamp(Number(contourStrengthEl.value) || smoothContourStrength, 1, 100);
    contourOpt.smoothRange = { min: lo, max: hi };
    smoothAutoEnabled = false;
  }
  contourChanged();
}
function resetRangeAuto(){
  if (contourStepped()) contourOpt.rangeAuto = true;
  else { contourOpt.smoothRange = null; smoothAutoEnabled = true; contourStrengthEl.value = String(smoothContourStrength); }
  contourChanged();
}
function syncHeaderContourSlider(){
  if (!contourStrengthEl) return;
  if (contourStepped() || smoothRangeManual()){
    const cfg = steppedHeaderSliderConfig();
    contourStrengthEl.min = String(cfg.min);
    contourStrengthEl.max = String(cfg.max);
    contourStrengthEl.step = String(cfg.step);
    contourStrengthEl.value = String(cfg.value);
    contourStrengthEl.setAttribute('aria-label', 'Верх диапазона контура');
    contourStrengthEl.title = 'Верх диапазона контура («до»): правее — ниже верх, больше красного';
  } else {
    contourStrengthEl.min = '1';
    contourStrengthEl.max = '100';
    contourStrengthEl.step = '1';
    contourStrengthEl.value = String(smoothContourStrength);
    contourStrengthEl.setAttribute('aria-label', 'Насыщенность контура');
    contourStrengthEl.title = 'Насыщенность контура: правее — ярче и подробнее';
  }
  syncContourStrengthSlider();
  syncRangeInputs();
}
function onContourHeaderSliderInput(){
  if (contourStepped() || smoothRangeManual()){
    if (contourStepped() && contourOpt.rangeAuto) return;
    const bounds = steppedHeaderSliderBounds();
    const v = Math.max(steppedMaxFromSlider(contourStrengthEl.value, bounds), 0.00001);
    if (contourStepped()) contourOpt.max = Math.max(v, (Number(contourOpt.min) || 0) * 1.001 + 1e-6);
    else contourOpt.smoothRange = { min: contourOpt.smoothRange.min, max: Math.max(v, contourOpt.smoothRange.min * 1.001 + 1e-6) };
    syncRangeInputs();
    const chip = autoContourEl && autoContourEl.closest('.ct-auto-part');
    if (chip) chip.classList.toggle('is-on', false);
  } else {
    smoothContourStrength = clamp(Number(contourStrengthEl.value) || 30, 1, 100);
    syncRangeInputs();
  }
  contourValue.textContent = contourStrengthEl.value;
  syncContourStrengthSlider();
  renderAllPanes();
}

function syncContourPop(){
  updateContourIcon();
  const pop = document.getElementById('ctPop');
  const o = contourOpt;
  const stepped = contourStepped();
  const byCircle = o.calc === 'fisher' || o.calc === 'schmidt';
  const strengthQuick = document.getElementById('fieldContour');
  if (strengthQuick){
    strengthQuick.hidden = false;
    strengthQuick.classList.remove('na');
    document.getElementById('ctStrengthCap').textContent = 'Насыщенность';
  }
  if (!pop || pop.hidden){ syncAutoContourUI(); return; }
  document.getElementById('contourOn').checked = o.on;
  pop.classList.toggle('ct-off', !o.on);
  const segSync = (id, v) => document.querySelectorAll('#' + id + ' button').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  segSync('ctStyleSeg', o.style);
  segSync('ctCalcSeg', o.calc);
  segSync('ctUnitsSeg', o.units);
  const strength = document.getElementById('fieldContour');
  strength.hidden = false;
  strength.classList.remove('na');
  document.getElementById('ctStrengthCap').textContent = 'Насыщенность';
  const circRow = document.getElementById('ctCircleRow');
  circRow.hidden = false;
  circRow.classList.toggle('na', !byCircle && o.calc !== 'auto');
  circRow.classList.toggle('smooth-kernel', o.calc === 'auto');
  circRow.title = byCircle ? 'Окно подсчёта — доля площади полусферы' : 'У «Сглаженного» ширина сглаживания задаётся ползунком насыщенности: столько же, сколько у Фишера с таким окном';
  const circ = document.getElementById('ctCircle');
  circ.disabled = !byCircle;
  if (document.activeElement !== circ) circ.value = String(o.circle);
  document.getElementById('ctStepsSec').hidden = !stepped;
  const nInt = document.getElementById('ctIntervals');
  if (document.activeElement !== nInt) nInt.value = String(contourIntervals());
  syncRangeInputs();
  const sn = document.getElementById('ctSmoothNote');
  if (sn){ const w = smoothKernelWindowPct(densitySpec()); sn.textContent = o.calc === 'auto' && w ? '≈ ' + fmtTrim(w, 1) + ' % площади — от ползунка' : ''; }
  const fade = document.getElementById('ctFade');
  fade.value = String(Math.round((o.fade || 0) * 100));
  document.getElementById('ctFadeVal').textContent = pctOf((o.fade || 0) * 100);
  document.getElementById('contourValue').textContent = contourStrengthEl.value;
  syncContourStrengthSlider();
  const pals = document.getElementById('ctPalettes');
  if (!pals.childElementCount){
    Object.entries(CONTOUR_PALETTES).forEach(([k, pl]) => {
      const b = makeEl('button', 'hp-pal');
      b.type = 'button'; b.dataset.v = k;
      b.setAttribute('role', 'radio');
      b.appendChild(makeEl('span', 'pal-name', pl.name));
      b.appendChild(makeEl('span', 'pal-bar'));
      b.addEventListener('click', () => { contourOpt.palette = k; contourChanged(); });
      pals.appendChild(b);
    });
  }
  pals.querySelectorAll('.hp-pal').forEach(b => {
    const on = b.dataset.v === o.palette;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    const bar = b.querySelector('.pal-bar');
    const bg = stepped ? paletteStepsCss(b.dataset.v, Math.min(contourIntervals(), 12), '90deg') : paletteCss(b.dataset.v, '90deg');
    if (bar.style.backgroundImage !== bg) bar.style.backgroundImage = bg;
  });
  syncAutoContourUI();
}
function contourChanged(){
  autoContourApplied = '';
  syncContourPop();
  syncAutoContourUI();
  if (autoContourActive()) applyAutoContour();
  renderAllPanes();
}
function bindContourPop(){
  bindHeaderPop('ctBtn', 'ctPop', () => setTimeout(syncContourPop, 0), 'ctQuickControls');
  const o = () => contourOpt;
  const num = (el, lo, hi, def) => { const v = Number(String(el.value).replace(',', '.')); return Number.isFinite(v) && el.value !== '' ? clamp(v, lo, hi) : def; };
  document.getElementById('contourOn').addEventListener('change', e => { o().on = e.target.checked; contourChanged(); });
  const seg = (id, key) => document.querySelectorAll('#' + id + ' button').forEach(b => b.addEventListener('click', () => { o()[key] = b.dataset.v; contourChanged(); }));
  seg('ctStyleSeg', 'style');
  seg('ctCalcSeg', 'calc');
  document.querySelectorAll('#ctUnitsSeg button').forEach(b => b.addEventListener('click', () => {
    if (contourOpt.units === b.dataset.v) return;
    contourOpt.units = b.dataset.v;
    if (!contourOpt.rangeAuto || contourOpt.smoothRange){ contourOpt.rangeAuto = true; contourOpt.smoothRange = null; smoothAutoEnabled = true; }
    contourChanged();
  }));
  const circ = document.getElementById('ctCircle');
  circ.addEventListener('change', () => { o().circle = num(circ, 0.25, 10, 1); circ.value = String(o().circle); contourChanged(); });
  const nInt = document.getElementById('ctIntervals');
  nInt.addEventListener('change', () => { o().intervals = Math.round(num(nInt, 2, 30, 10)); nInt.value = String(o().intervals); contourChanged(); });
  const fade = document.getElementById('ctFade');
  fade.addEventListener('input', () => { o().fade = Number(fade.value) / 100; document.getElementById('ctFadeVal').textContent = pctOf(Number(fade.value)); renderAllPanes(); updateContourIcon(); });
  document.getElementById('ctReset').addEventListener('click', () => {
    contourOpt = { ...CONTOUR_DEFAULTS };
    smoothAutoEnabled = true;
    smoothContourStrength = 30;
    if (autoContourEl) autoContourEl.checked = true;
    contourStrengthEl.value = '30';
    contourChanged();
  });
  densityScaleEnabledEl.addEventListener('change', () => syncContourPop());
  ['ctMin', 'ctMax'].forEach(id => {
    const el = document.getElementById(id);
    el.addEventListener('change', applyRangeInputs);
    el.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); el.blur(); } });
  });
  document.getElementById('ctRangeAuto').addEventListener('click', resetRangeAuto);
  updateContourIcon();
}
