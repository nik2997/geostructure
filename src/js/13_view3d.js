let v3Tool = 'rotate';
const v3Ruler = { a: null, b: null, aSnap: null, bSnap: null };
let v3Drag = null;

let lastFocusArea = '3d';

const V3_ICONS = {
  rotate: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/></svg>',
  lasso: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 2.4"><path d="M5 12c0-4 3.5-7 8-7s7 2.5 7 5.5-3 6-7.5 6c-2 0-3.5-.5-4.5-1.2"/><path d="M8.5 15.3 6 19" stroke-dasharray="none"/></svg>',
  box: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2.4"><rect x="4.5" y="5.5" width="15" height="13" rx="1"/></svg>',
  ruler: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18 18 4l3 3L7 21z"/><path d="m13 9 2 2m-5 1 2 2m-5 1 2 2"/></svg>',
  all: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="10" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="12" cy="15" r="1.3" fill="currentColor"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-2"/></svg>',
  redo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 7l4.5 4.5L15 16"/><path d="M19 11.5h-9a5 5 0 0 0 0 10h2"/></svg>',
  fitSel: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  fitAll: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'
};

function v3BuildToolbar(){
  const bar = document.getElementById('v3Tools');
  bar.innerHTML = '';
  const btn = (key, label, title, onClick, cls) => {
    const b = makeEl('button', 'v3-btn' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.innerHTML = (V3_ICONS[key] || '') + (label ? '<span>' + label + '</span>' : '');
    b.title = title || label || '';
    b.addEventListener('click', onClick);
    bar.appendChild(b);
    return b;
  };
  const tools = {};
  tools.rotate = btn('rotate', 'Вращать', 'Вращение и осмотр (клавиша 1)', () => setV3Tool('rotate'));
  tools.lasso = btn('lasso', 'Лассо', 'Выбор обводкой (клавиша 2)', () => setV3Tool('lasso'));
  tools.box = btn('box', 'Рамка', 'Выбор рамкой (клавиша 3)', () => setV3Tool('box'));
  tools.ruler = btn('ruler', 'Линейка', 'Измерить расстояние на 3D-модели: два щелчка; Esc — очистить (клавиша 4)', () => setV3Tool('ruler'));
  v3.toolBtns = tools;
  bar.appendChild(makeEl('span', 'v3-sep'));
  v3.allBtn = btn('all', 'Все', 'Выбрать все видимые замеры (Ctrl+A)', () => { selectAllVisible(); lastFocusArea = '3d'; }, 'small');
  v3.clearBtn = btn('', 'Снять', 'Снять выделение (Esc)', () => { clearSelection(); lastFocusArea = '3d'; }, 'small');
  v3.invBtn = btn('', 'Инверт.', 'Обратить выделение среди видимых (I)', () => { invertSelection(); lastFocusArea = '3d'; }, 'small');
  bar.appendChild(makeEl('span', 'v3-sep'));
  v3.undoBtn = btn('undo', '', 'Отменить изменение выделения (Ctrl+Z)', () => undoSelection(), 'icon v3-hist');
  v3.redoBtn = btn('redo', '', 'Вернуть (Ctrl+Y)', () => redoSelection(), 'icon v3-hist');
  v3.invBtn.classList.add('v3-inv');
  v3.allBtn.classList.add('v3-all');
  [...bar.querySelectorAll('.v3-sep')].pop().classList.add('v3-sep-hist');
  v3.tabChip = makeEl('span', 'v3-tabchip');
  bar.appendChild(v3.tabChip);
  setV3Tool(v3Tool);

  const views = document.getElementById('v3Views');
  views.innerHTML = '';
  const vb = (label, title, fn, icon) => {
    const b = makeEl('button', 'v3-btn small' + (icon ? ' icon' : ''));
    b.type = 'button';
    b.innerHTML = icon ? V3_ICONS[icon] : label;
    b.title = title;
    b.addEventListener('click', fn);
    views.appendChild(b);
  };
  vb('План', 'Вид сверху (D)', () => v3SetView('plan'));
  vb('С', 'Взгляд на север (N)', () => v3SetView('N'));
  vb('Ю', 'Взгляд на юг (S)', () => v3SetView('S'));
  vb('З', 'Взгляд на запад (W)', () => v3SetView('W'));
  vb('В', 'Взгляд на восток (E)', () => v3SetView('E'));
  [...views.children].slice(1, 5).forEach(b => b.classList.add('v3-dir'));
  vb('3D', 'Наклонный вид', () => v3SetView('iso'));
  views.appendChild(makeEl('span', 'v3-sep'));
  vb('', 'Показать точки диаграммы целиком (F)', () => v3FitSubset(), 'fitSel');
  vb('', 'Показать всё', () => v3FitTo(null, true), 'fitAll');
}
function syncV3ToolbarForTab(){
  const id = typeof liveTabId === 'function' ? liveTabId() : MAIN_TAB;
  const main = id === MAIN_TAB, nm = '«' + tabName(id) + '»';
  if (v3.allBtn) v3.allBtn.title = main ? 'Выделить все видимые замеры (Ctrl+A)' : 'Выделить все точки ' + nm + ' (Ctrl+A)';
  if (v3.invBtn) v3.invBtn.title = main ? 'Обратить выделение среди видимых (I)' : 'Обратить выделение среди точек ' + nm + ' (I)';
  if (v3.clearBtn) v3.clearBtn.title = main ? 'Снять выделение (Esc)' : 'Снять выделение';
  if (v3.tabChip){
    v3.tabChip.innerHTML = '';
    v3.tabChip.appendChild(itemIcon(id));
    v3.tabChip.appendChild(makeEl('span', '', tabName(id)));
    v3.tabChip.title = main ? 'На диаграмме «Выборка» — выделенные точки. Обводка выделяет (Ctrl — добавить, Shift — убрать)'
      : 'На диаграмме ' + itemTitle(id) + '. Обводка выделяет точки (Ctrl — добавить, Shift — убрать): свои — синим контуром, чужие — тонкими синими кружками; элемент остаётся открытым';
  }
  if (typeof layoutV3Top === 'function') layoutV3Top();
}
function setV3Tool(tool){
  v3Tool = tool;
  if (v3.toolBtns) Object.entries(v3.toolBtns).forEach(([k, b]) => b.classList.toggle('active', k === tool));
  if (!v3.canvas) return;
  v3.canvas.classList.toggle('tool-lasso', tool === 'lasso');
  v3.canvas.classList.toggle('tool-box', tool === 'box');
  v3.canvas.classList.toggle('tool-ruler', tool === 'ruler');
}
function v3SyncUndoButtons(){
  if (v3.undoBtn) v3.undoBtn.disabled = !histSource('h');
  if (v3.redoBtn) v3.redoBtn.disabled = !histSource('f');
}
function v3FitSubset(){
  const rows = getSubset();
  if (!rows.length || !worldOrigin) return v3FitTo(null, true);
  const o = worldOrigin;
  const b = bboxOfRows(rows);
  v3FitTo({ min: [b.minX - o.x, b.minY - o.y, b.minZ - o.z], max: [b.maxX - o.x, b.maxY - o.y, b.maxZ - o.z] }, true);
}

function v3Projected(){
  if (!v3.pts) return null;
  const vis3 = v3VisibleMask();
  const key = v3.camVersion + '|' + v3VisCache.token + '|' + v3.pts.n + '|' + v3.settings.zExag;
  if (v3.projCache && v3.projCache.key === key) return v3.projCache;
  const n = v3.pts.n;
  const sx = new Float32Array(n), sy = new Float32Array(n), dp = new Float32Array(n);
  const ok = new Uint8Array(n);
  const pos = v3.pts.pos;
  for (let i = 0; i < n; i++){
    if (!vis3[i]) continue;
    const p = v3Project(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    if (!p) continue;
    sx[i] = p.x; sy[i] = p.y; dp[i] = p.depth; ok[i] = 1;
  }
  v3.projCache = { key, sx, sy, dp, ok };
  return v3.projCache;
}
function v3NearestPoint(x, y, radius){
  const pc = v3Projected();
  if (!pc) return null;
  let best = -1, bestD = radius * radius, bestDepth = Infinity;
  for (let i = 0; i < pc.ok.length; i++){
    if (!pc.ok[i]) continue;
    const dx = pc.sx[i] - x, dy = pc.sy[i] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD + 4 && (d2 < bestD - 4 || pc.dp[i] < bestDepth)){ best = i; bestD = Math.min(bestD, d2); bestDepth = pc.dp[i]; }
  }
  return best >= 0 ? allData[best] : null;
}
function v3PointsInPoly(poly){
  const pc = v3Projected();
  const out = new Uint8Array(allData.length);
  if (!pc) return out;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  poly.forEach(p => { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; });
  for (let i = 0; i < pc.ok.length; i++){
    if (!pc.ok[i]) continue;
    const x = pc.sx[i], y = pc.sy[i];
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    if (!pointInPoly(x, y, poly)) continue;
    out[i] = 1;
  }
  return out;
}
function v3ModeOf(e){
  if (e.ctrlKey || e.metaKey) return 'add';
  if (e.shiftKey) return 'remove';
  return 'replace';
}
function v3CombineMask(inside, mode){
  if (mode === 'replace') return inside;
  const n = allData.length;
  const out = new Uint8Array(n);
  const sel = mainSel().mask;
  for (let i = 0; i < n; i++){
    const b = sel[i];
    out[i] = mode === 'add' ? (b || inside[i] ? 1 : 0) : (b && !inside[i] ? 1 : 0);
  }
  return out;
}

function v3Local(e){
  const r = v3.canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function v3MetersPerPixel(){
  return 2 * v3.cam.dist * Math.tan(deg2rad(v3.cam.fov) / 2) / v3.h;
}
function v3BindEvents(){
  const cv = v3.canvas;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  cv.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
  cv.addEventListener('pointerdown', e => {
    lastFocusArea = '3d';
    hideV3Tip();
    hideCtxMenu();
    const p = v3Local(e);
    if (e.button === 0 && v3CompassHit(p)){ e.preventDefault(); v3TurnNorth(); return; }
    if (e.button === 0 && v3Tool === 'ruler'){
      e.preventDefault();
      const snap = v3RulerSnapAt(p);
      const P = snap ? snap.P : v3PointUnder(p);
      if (!P){ showToast('Не удалось определить точку на поверхности или рядом с замером', 'warn', 2600); return; }
      if (!v3Ruler.a || v3Ruler.b){
        v3Ruler.a = P; v3Ruler.b = null;
        v3Ruler.aSnap = snap ? snap.label : null; v3Ruler.bSnap = null;
      } else {
        v3Ruler.b = P; v3Ruler.bSnap = snap ? snap.label : null;
      }
      v3DrawOverlay();
      return;
    }
    let kind = null;
    if (e.button === 1 || (e.button === 0 && v3Tool === 'rotate' && e.shiftKey) || (e.button === 2 && e.shiftKey)) kind = 'pan';
    else if (e.button === 2) kind = 'rotate';
    else if (e.button === 0) kind = v3Tool === 'rotate' ? 'rotate' : v3Tool;
    if (!kind) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    v3Drag = { kind, x0: p.x, y0: p.y, x: p.x, y: p.y, moved: false, mode: v3ModeOf(e), pts: [p], button: e.button,
      lastPreview: 0, mods: { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey } };
    cv.classList.toggle('mode-add', (kind === 'lasso' || kind === 'box') && v3Drag.mode === 'add');
    cv.classList.toggle('mode-remove', (kind === 'lasso' || kind === 'box') && v3Drag.mode === 'remove');
  });
  function cancelDrag(){
    if (!v3Drag) return;
    if (v3Drag.kind === 'lasso' || v3Drag.kind === 'box'){ lassoPreviewMask = null; lassoPreviewVersion++; invalidate('selection'); }
    v3Drag = null;
    cv.classList.remove('grabbing', 'mode-add', 'mode-remove', 'zooming');
    v3DrawOverlay();
  }
  cv.addEventListener('pointermove', e => {
    const p = v3Local(e);
    if (!v3Drag){ v3Hover(p); return; }
    if (!e.buttons){ cancelDrag(); v3Hover(p); return; }
    const d = v3Drag;
    if (d.kind !== 'zoom' && (e.buttons & 3) === 3){
      if (d.kind === 'lasso' || d.kind === 'box'){ lassoPreviewMask = null; lassoPreviewVersion++; invalidate('selection'); }
      d.kind = 'zoom'; d.moved = true; d.x = p.x; d.y = p.y;
      cv.classList.remove('mode-add', 'mode-remove', 'grabbing');
      cv.classList.add('zooming');
      v3DrawOverlay();
      return;
    }
    const dx = p.x - d.x, dy = p.y - d.y;
    if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) > 3) d.moved = true;
    d.x = p.x; d.y = p.y;
    if (d.kind === 'zoom'){
      if (!dy) return;
      v3.cam.dist = clamp(v3.cam.dist * Math.pow(1.005, dy), 2, 200000);
      v3Render();
    } else if (d.kind === 'rotate'){
      if (!d.moved) return;
      cv.classList.add('grabbing');
      v3.cam.yaw = wrap360(v3.cam.yaw + dx * 0.18);
      v3.cam.pitch = clamp(v3.cam.pitch + dy * 0.15, -15, 90);
      v3Render();
    } else if (d.kind === 'pan'){
      cv.classList.add('grabbing');
      const { r, u } = camBasis(v3.cam);
      const k = v3MetersPerPixel();
      v3.cam.tx -= (r[0] * dx - u[0] * dy) * k;
      v3.cam.ty -= (r[1] * dx - u[1] * dy) * k;
      v3.cam.tz -= (r[2] * dx - u[2] * dy) * k / Math.max(0.2, v3.settings.zExag);
      v3Render();
    } else if (d.kind === 'lasso' || d.kind === 'box'){
      if (d.kind === 'lasso'){
        const last = d.pts[d.pts.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) >= 2) d.pts.push(p);
      }
      v3DrawOverlay();
      const now = performance.now();
      const poly = v3DragPoly(d);
      if (poly.length >= 3 && now - d.lastPreview > (allData.length > 30000 ? 220 : 90)){
        d.lastPreview = now;
        setLassoPreview(v3CombineMask(v3PointsInPoly(poly), d.mode));
      }
    }
  });
  const finish = (e) => {
    const d = v3Drag;
    if (!d) return;
    v3Drag = null;
    try { cv.releasePointerCapture(e.pointerId); } catch (err) {}
    cv.classList.remove('grabbing', 'mode-add', 'mode-remove', 'zooming');
    const p = v3Local(e);
    if (d.kind === 'zoom') return;
    if (d.kind === 'lasso' || d.kind === 'box'){
      lassoPreviewMask = null;
      lassoPreviewVersion++;
      if (d.moved){
        const poly = v3DragPoly(d);
        if (poly.length >= 3){
          const inside = v3PointsInPoly(poly);
          const rows = allData.filter((r, i) => inside[i]);
          v3ApplySelection(rows, d.mode);
          armV3Info();
        }
        invalidate('selection');
      } else { invalidate('selection'); v3Click(p, d.mods); }
      v3DrawOverlay();
      return;
    }
    if (!d.moved && d.button === 0) v3Click(p, d.mods);
    else if (!d.moved && d.button === 1) v3SetPivotAt(p);
    else if (!d.moved && d.button === 2) showV3ContextMenu(e, p);
  };
  cv.addEventListener('pointerup', finish);
  cv.addEventListener('pointercancel', cancelDrag);
  cv.addEventListener('pointerleave', () => {
    if (!v3Drag){ setHoverRow(null); hideV3Tip(); v3SetReadout(null); }
    if (v3.hoverCompass){ v3.hoverCompass = false; v3DrawOverlay(); }
    cv.classList.remove('over-ui');
  });
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const p = v3Local(e);
    const k = Math.pow(1.0015, e.deltaY);
    const c = v3.cam;
    const ray = v3Ray(p.x, p.y);
    const { f } = camBasis(c);
    const denom = ray.d[0] * f[0] + ray.d[1] * f[1] + ray.d[2] * f[2];
    if (Math.abs(denom) > 1e-6){
      const tParam = ((c.tx - ray.o[0]) * f[0] + (c.ty - ray.o[1]) * f[1] + (c.tz - ray.o[2]) * f[2]) / denom;
      const P = [ray.o[0] + ray.d[0] * tParam, ray.o[1] + ray.d[1] * tParam, ray.o[2] + ray.d[2] * tParam];
      const nd = clamp(c.dist * k, 2, 200000);
      const kk = nd / c.dist;
      c.tx = P[0] + (c.tx - P[0]) * kk;
      c.ty = P[1] + (c.ty - P[1]) * kk;
      c.tz = P[2] + (c.tz - P[2]) * kk;
      c.dist = nd;
    } else c.dist = clamp(c.dist * k, 2, 200000);
    v3Render();
  }, { passive: false });
  cv.addEventListener('dblclick', e => {
    const p = v3Local(e);
    if (v3CompassHit(p) || v3CollarAt(p)) return;
    const u = v3ClickUndo;
    v3ClickUndo = null;
    if (u && performance.now() - u.at < 900 && mainSel().version === u.ver) undoSelection();
    if (!v3OpenItemAt(p)) v3SetPivotAt(p);
  });
}
function v3DragPoly(d){
  if (d.kind === 'box'){
    const x0 = Math.min(d.x0, d.x), x1 = Math.max(d.x0, d.x), y0 = Math.min(d.y0, d.y), y1 = Math.max(d.y0, d.y);
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  }
  return d.pts;
}
function v3PointUnder(p){
  const depth = v3DepthBuffer();
  const dd = depth ? v3DepthAt(depth, p.x, p.y) : null;
  if (dd != null){
    const ray = v3Ray(p.x, p.y);
    const { f } = camBasis(v3.cam);
    const cosA = ray.d[0] * f[0] + ray.d[1] * f[1] + ray.d[2] * f[2];
    const tt = v3.cam.persp ? dd / Math.max(1e-6, cosA) : dd;
    const P = [ray.o[0] + ray.d[0] * tt, ray.o[1] + ray.d[1] * tt, ray.o[2] + ray.d[2] * tt];
    P[2] = v3.zRef + (P[2] - v3.zRef) / v3.settings.zExag;
    return P;
  }
  const r = v3NearestPoint(p.x, p.y, 20);
  if (r && worldOrigin) return [r.x - worldOrigin.x, r.y - worldOrigin.y, r.z - worldOrigin.z];
  return null;
}
function v3RulerSnapAt(p){
  const o = worldOrigin;
  if (!o) return null;
  const hole = v3CollarAt(p);
  if (hole && hole.collar){
    return { P: [hole.collar.x - o.x, hole.collar.y - o.y, hole.collar.z - o.z], label: 'Устье ' + hole.name };
  }
  const radius = Math.max(12, v3HitRadius() + 6);
  const r = v3NearestPoint(p.x, p.y, radius);
  if (r){
    const depth = v3DepthBuffer();
    const dd = depth ? v3DepthAt(depth, p.x, p.y) : null;
    const pc = v3Projected();
    const tol = Math.max(0.5, v3MetersPerPixel() * 6);
    const occluded = dd != null && !v3.settings.pointsOnTop && pc && r.idx != null && pc.dp[r.idx] > dd + tol;
    if (!occluded){
      return { P: [r.x - o.x, r.y - o.y, r.z - o.z], label: 'Замер: ' + rowTitle(r) };
    }
  }
  return null;
}
let v3CamAnim = null;
function v3AnimateCam(to, ms){
  const c = v3.cam;
  const from = { tx: c.tx, ty: c.ty, tz: c.tz, dist: c.dist, yaw: c.yaw, pitch: c.pitch };
  if (to.yaw != null){ const dy = wrap180(to.yaw - from.yaw); to = { ...to, yaw: from.yaw + dy }; }
  const t0 = performance.now();
  const anim = {};
  v3CamAnim = anim;
  const step = () => {
    if (v3CamAnim !== anim) return;
    const k = Math.min(1, (performance.now() - t0) / ms);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    for (const key in to) c[key] = from[key] + (to[key] - from[key]) * e;
    c.yaw = wrap360(c.yaw);
    v3Render();
    if (k < 1) requestAnimationFrame(step); else v3CamAnim = null;
  };
  requestAnimationFrame(step);
}
function v3PivotPoint(p){
  const depth = v3DepthBuffer();
  const dd = depth ? v3DepthAt(depth, p.x, p.y) : null;
  const tol = Math.max(0.5, v3MetersPerPixel() * 6);
  const o = worldOrigin;
  if (o){
    const r = v3NearestPoint(p.x, p.y, v3PickRadius(8));
    if (r){
      const P = [r.x - o.x, r.y - o.y, r.z - o.z];
      const pr = v3Project(P[0], P[1], P[2]);
      if (dd == null || v3.settings.pointsOnTop || (pr && pr.depth <= dd + tol)) return P;
    }
    const h = v3TraceAt(p, 7);
    if (h && (dd == null || h.depth <= dd + tol)) return h.P;
  }
  return v3PointUnder(p);
}
function v3TraceAt(p, lim){
  const o = worldOrigin;
  if (!o) return null;
  let best = null, bestD = lim;
  holes.forEach(h => {
    const ds = datasets.find(d => d.holeId === h.id);
    if (ds && !ds.visible) return;
    const tr = h.trace || [];
    let prev = null, prevL = null;
    for (let i = 0; i < tr.length; i++){
      const L = [tr[i].x - o.x, tr[i].y - o.y, tr[i].z - o.z];
      const s1 = v3Project(L[0], L[1], L[2]);
      if (prev && s1){
        const dx = s1.x - prev.x, dy = s1.y - prev.y;
        const len2 = dx * dx + dy * dy;
        const t = len2 > 1e-9 ? clamp(((p.x - prev.x) * dx + (p.y - prev.y) * dy) / len2, 0, 1) : 0;
        const d = Math.hypot(prev.x + dx * t - p.x, prev.y + dy * t - p.y);
        if (d <= bestD){
          bestD = d;
          best = { P: [prevL[0] + (L[0] - prevL[0]) * t, prevL[1] + (L[1] - prevL[1]) * t, prevL[2] + (L[2] - prevL[2]) * t],
            depth: prev.depth + (s1.depth - prev.depth) * t, hole: h };
        }
      }
      prev = s1; prevL = L;
    }
  });
  return best;
}
function v3OpenItemAt(p){
  const r = v3NearestPoint(p.x, p.y, v3PickRadius(10));
  if (!r) return false;
  const gs = groups.filter(g => g.members.has(r.key));
  let id = null;
  if (gs.length){
    const i = gs.findIndex(g => g.id === liveTabId());
    id = gs[(i + 1) % gs.length].id;
  } else {
    const ds = datasets.find(d => d.id === r.ds);
    id = ds ? dsItemId(ds) : null;
  }
  if (id == null || !itemExists(id)) return false;
  dismissV3Info();
  hidePointPopover();
  openItem(id);
  lastFocusArea = '3d';
  return true;
}
function v3SetPivotAt(p){
  const P = v3PivotPoint(p);
  if (!P){ showToast('Под курсором нет ни каркаса, ни точек', null, 1600); return; }
  const { f } = camBasis(v3.cam);
  const eye = v3.eye;
  const along = (P[0] - eye[0]) * f[0] + (P[1] - eye[1]) * f[1] + (P[2] - eye[2]) * f[2];
  const dist = v3.cam.persp ? clamp(along, 2, 200000) : v3.cam.dist;
  v3AnimateCam({ tx: P[0], ty: P[1], tz: P[2], dist }, 220);
}
function v3CompassCenter(){ return { x: v3.w - 34, y: v3.h - 86 }; }
function v3CompassHit(p){
  if (!v3.sceneBox) return false;
  const c = v3CompassCenter();
  return Math.hypot(p.x - c.x, p.y - c.y) <= 22;
}
function v3TurnNorth(){
  v3AnimateCam({ yaw: 0 }, 320);
}
function v3CollarAt(p){
  for (const h of v3.collarHits || []){
    if (Math.hypot(p.x - h.cx, p.y - h.cy) <= 8) return h.hole;
    if (h.lw && p.x >= h.lx && p.x <= h.lx + h.lw && p.y >= h.ly && p.y <= h.ly + h.lh) return h.hole;
  }
  return null;
}
function rowSourceKey(r){ return r.src === 'hole' ? 'hole:' + String(r.hole) : 'dataset:' + String(r.ds); }
function sourceKeysOfRows(rows){ return new Set(rows.map(rowSourceKey)); }
function rowSourceItem(r){
  const ds = datasets.find(d => d.id === r.ds);
  return ds && itemExists(dsItemId(ds)) ? dsItemId(ds) : null;
}
function rowInLiveItem(r){
  const m = liveMemberMask();
  return !m || !!m[r.idx];
}
function sameKeys(a, b){
  if (a.size !== b.size) return false;
  for (const k of a) if (!b.has(k)) return false;
  return true;
}
function toggleSourceInSelection(id, mode, opts = {}){
  if (id === MAIN_TAB || !itemExists(id)) return;
  lastFocusArea = '3d';
  const inMain = liveTabId() === MAIN_TAB;
  if (!inMain && id === liveTabId() && mode === 'toggle'){ mode = 'add'; opts = { ...opts, stay: true }; }
  const base = new Set(inMain ? mainSel().keys : contentRows().map(r => r.key));
  const marks = inMain ? new Set(navMultiIds()) : new Set([liveTabId()]);
  const target = itemShownRows(id);
  const name = tabName(id);
  if (!target.length){ showToast('У «' + name + '» нет видимых замеров (фильтры, срез по Z или набор скрыт)', 'warn', 2600); return; }
  const contained = target.every(r => base.has(r.key));
  const remove = mode === 'remove' || (mode === 'toggle' && contained);
  if (remove && !target.some(r => base.has(r.key))){ showToast('Точек «' + name + '» нет в «Выборке»', 'warn', 1800); return; }
  const keys = new Set(base);
  if (remove){ target.forEach(r => keys.delete(r.key)); marks.delete(id); }
  else { target.forEach(r => keys.add(r.key)); marks.add(id); }
  dismissV3Info();
  if (!keys.size){
    setMainSelection(new Set());
    navMulti.ids = new Set();
    openItem(MAIN_TAB);
    syncNav();
    showToast('«Выборка» пуста', null, 1600);
    return;
  }
  if (!opts.stay){
    const cand = new Set(Array.from(marks).filter(x => itemExists(x)));
    const srcs = sourceKeysOfRows(allData.filter(r => keys.has(r.key)));
    if (srcs.size === 1){ const any = allData.find(r => keys.has(r.key)); const si = any && rowSourceItem(any); if (si != null) cand.add(si); }
    for (const c of cand){
      if (sameKeys(new Set(itemShownRows(c).map(r => r.key)), keys)){
        setMainSelection(new Set());
        navMulti.ids = new Set();
        navMulti.anchor = c;
        openItem(c);
        syncNav();
        showToast(remove ? 'Остались только точки «' + tabName(c) + '» — открыта его диаграмма' : 'Открыта диаграмма «' + tabName(c) + '»', null, 2000);
        return;
      }
    }
  }
  setMainSelection(keys);
  navMulti.ids = marks;
  navMulti.anchor = id;
  navMulti.selVer = -1;
  openItem(MAIN_TAB);
  syncNav();
  armV3Info();
  showToast((remove ? 'Из «Выборки» убраны точки «' + name + '»' : 'В «Выборку» добавлены точки «' + name + '»') + ' · в ней ' + measLabel(keys.size), null, 2000);
}
function selectHoleRows(hole, mods = {}){
  lastFocusArea = '3d';
  const ds = datasets.find(d => d.holeId === hole.id);
  if (!ds){ showToast('Не найден набор данных скважины «' + hole.name + '»', 'warn'); return; }
  const id = dsItemId(ds);
  if (mods.forceSelection){ toggleSourceInSelection(id, 'add', { stay: true }); return; }
  if (mods.shift){ toggleSourceInSelection(id, 'remove'); return; }
  if (mods.ctrl){ toggleSourceInSelection(id, 'toggle'); return; }
  dismissV3Info();
  const had = navMulti.ids.size > 0;
  navMulti.ids = new Set();
  navMulti.anchor = id;
  openItem(id);
  if (had) syncNav();
}
function v3PointAt(p){ return v3NearestPoint(p.x, p.y, v3HitRadius()); }
function v3Click(p, mods){
  const hole = v3CollarAt(p);
  if (hole){ selectHoleRows(hole, mods); return; }
  const r = v3PointAt(p);
  if (!r){
    const t = v3TraceAt(p, 6);
    if (t){ selectHoleRows(t.hole, mods); return; }
    if (!mods.ctrl && !mods.shift) dismissV3Info();
    if (!mods.shift){ const m = v3MeshAt(p); if (m) v3SelectMeshRow(m, mods); }
    return;
  }
  hideV3Tip();
  if (mods.ctrl || mods.shift){ v3ApplySelection([r], mods.ctrl ? 'add' : 'remove'); armV3Info(); return; }
  if (liveTabId() !== MAIN_TAB && !rowInLiveItem(r)){
    const id = rowSourceItem(r);
    if (id != null){ navMulti.ids = new Set(); openItem(id); }
  }
  const cur = mainSel();
  if (!(cur.count === 1 && cur.keys.has(r.key))){
    applySelection([r], 'replace');
    v3ClickUndo = { at: performance.now(), ver: mainSel().version };
  }
  armV3Info();
}
let v3ClickUndo = null;

let v3HoverTimer = 0;
function v3Hover(p){
  const now = performance.now();
  if (now - v3HoverTimer < 30) return;
  v3HoverTimer = now;
  const onCompass = v3CompassHit(p);
  const collar = onCompass ? null : v3CollarAt(p);
  v3.canvas.classList.toggle('over-ui', onCompass || !!collar);
  if (v3.hoverCompass !== onCompass){ v3.hoverCompass = onCompass; v3DrawOverlay(); }
  if (onCompass || collar){
    setHoverRow(null);
    hideV3Tip();
    return;
  }
  const r = v3NearestPoint(p.x, p.y, v3PickRadius(9));
  setHoverRow(r);
  if (v3.depth && v3.depth.cam === v3.camVersion && v3.depth.scene === v3SceneVersion){
    const P = v3PointUnder(p);
    v3SetReadout(P);
  }
}
function setHoverRow(r){
  if (hoverRow === r) return;
  hoverRow = r;
  invalidate('hover');
}
function v3SetReadout(P){
  const el = document.getElementById('v3Readout');
  if (!P || !worldOrigin){ el.textContent = ''; return; }
  el.textContent = 'X ' + fmtNum(P[0] + worldOrigin.x, 1) + '  Y ' + fmtNum(P[1] + worldOrigin.y, 1) + '  Z ' + fmtNum(P[2] + worldOrigin.z, 1);
}
function rowTitle(r){
  if (r.src === 'hole'){
    const h = holes.find(x => x.id === r.hole);
    return (h ? h.name : 'Скважина') + ', ' + fmtNum(r.depth, 2) + ' м';
  }
  return dsName(r.ds);
}
function hideV3Tip(){ document.getElementById('v3Tip').classList.remove('visible'); }

function drawHazardLegend(c){
  const w = 150, h = 10;
  const x = Math.max(12, v3.w - w - 18), y = Math.max(86, v3.h - 112);
  c.save();
  c.fillStyle = tcolUi('rgba(255,255,255,0.86)', 'rgba(30,33,38,0.86)');
  c.fillRect(x - 6, y - 30, w + 12, 56);
  c.font = '600 11px ' + canvasFontFamily();
  c.fillStyle = tcolUi('#3a3a37', '#d7dad4'); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillText('Опасные участки: ' + KIN_MODES[hazardStats.mode].toLowerCase(), x, y - 14);
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, 'rgba(219,23,18,0)');
  g.addColorStop(1, 'rgba(219,23,18,0.95)');
  c.fillStyle = g; c.fillRect(x, y - 6, w, h);
  c.strokeStyle = tcolUi('#b9bdb5', '#4a4e54'); c.lineWidth = 1; c.strokeRect(x + 0.5, y - 5.5, w - 1, h - 1);
  c.font = '10.5px ' + canvasFontFamily(); c.fillStyle = tcolUi('#5d605b', '#a3a7a1');
  c.fillText('≤ ' + fmtNum(hazard.minPct, 0) + ' %', x, y + 17);
  c.textAlign = 'right';
  c.fillText('≥ ' + fmtNum(hazard.redPct, 0) + ' % критичных', x + w, y + 17);
  c.restore();
}
function v3DrawOverlay(){
  const c = v3.octx;
  if (!c) return;
  const dpr = v3.dpr;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, v3.w, v3.h);
  v3.collarHits = [];
  if (worldOrigin){
    c.font = '600 12px ' + canvasFontFamily();
    c.textAlign = 'left';
    c.textBaseline = 'bottom';
    holes.forEach(h => {
      const ds = datasets.find(d => d.holeId === h.id);
      if (ds && !ds.visible) return;
      const p = v3Project(h.collar.x - worldOrigin.x, h.collar.y - worldOrigin.y, h.collar.z - worldOrigin.z);
      if (!p) return;
      const hit = { hole: h, cx: p.x, cy: p.y, lx: 0, ly: 0, lw: 0, lh: 0 };
      if (v3.settings.labels){
        c.lineWidth = 3; c.strokeStyle = tcolUi('rgba(255,255,255,0.9)', 'rgba(20,22,26,0.9)'); c.strokeText(h.name, p.x + 5, p.y - 3);
        c.fillStyle = tcolUi('#1f3f8c', '#9fb7ff'); c.fillText(h.name, p.x + 5, p.y - 3);
        const w = c.measureText(h.name).width;
        Object.assign(hit, { lx: p.x + 3, ly: p.y - 17, lw: w + 4, lh: 15 });
      }
      c.beginPath(); c.arc(p.x, p.y, 3.5, 0, Math.PI * 2); c.fillStyle = tcolUi('#1f3f8c', '#9fb7ff'); c.fill();
      c.lineWidth = 1.2; c.strokeStyle = '#fff'; c.stroke();
      v3.collarHits.push(hit);
    });
  }
  const d = v3Drag;
  if (d && (d.kind === 'lasso' || d.kind === 'box') && d.moved){
    const poly = v3DragPoly(d);
    c.beginPath();
    poly.forEach((p, i) => { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); });
    c.closePath();
    const remove = d.mode === 'remove';
    c.fillStyle = remove ? 'rgba(163,58,47,0.10)' : 'rgba(15,107,112,0.10)';
    c.fill();
    c.setLineDash([5, 4]);
    c.lineWidth = 1.6;
    c.strokeStyle = remove ? '#a33a2f' : '#0f6b70';
    c.stroke();
    c.setLineDash([]);
  }
  if (!v3.sceneBox){ v3SyncUndoButtons(); return; }
  if (typeof hazard !== 'undefined' && hazard.on && hazardStats && !hazardStats.none) drawHazardLegend(c);
  if (v3Ruler.a){
    const a = v3Project(v3Ruler.a[0], v3Ruler.a[1], v3Ruler.a[2]);
    const b = v3Ruler.b ? v3Project(v3Ruler.b[0], v3Ruler.b[1], v3Ruler.b[2]) : null;
    if (a){
      c.save();
      c.beginPath(); c.arc(a.x, a.y, 4.5, 0, Math.PI * 2); c.fillStyle = '#1766fa'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
      if (v3Ruler.aSnap){ c.font='600 10.5px '+canvasFontFamily(); c.textAlign='left'; c.textBaseline='bottom'; c.lineWidth=3; c.strokeStyle='rgba(255,255,255,0.95)'; c.strokeText('A · '+v3Ruler.aSnap,a.x+7,a.y-6); c.fillStyle='#173b86'; c.fillText('A · '+v3Ruler.aSnap,a.x+7,a.y-6); }
      if (b){
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.strokeStyle = '#1766fa'; c.lineWidth = 2.2; c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
        c.beginPath(); c.arc(b.x, b.y, 4.5, 0, Math.PI * 2); c.fillStyle = '#1766fa'; c.fill(); c.strokeStyle = '#fff'; c.stroke();
        if (v3Ruler.bSnap){ c.font='600 10.5px '+canvasFontFamily(); c.textAlign='left'; c.textBaseline='bottom'; c.lineWidth=3; c.strokeStyle='rgba(255,255,255,0.95)'; c.strokeText('B · '+v3Ruler.bSnap,b.x+7,b.y-6); c.fillStyle='#173b86'; c.fillText('B · '+v3Ruler.bSnap,b.x+7,b.y-6); }
        const dx=v3Ruler.b[0]-v3Ruler.a[0], dy=v3Ruler.b[1]-v3Ruler.a[1], dz=v3Ruler.b[2]-v3Ruler.a[2], dist=Math.hypot(dx,dy,dz);
        const label = 'L = ' + fmtNum(dist, dist >= 100 ? 1 : 2) + ' м  |  ΔX ' + fmtNum(dx,1) + '  ΔY ' + fmtNum(dy,1) + '  ΔZ ' + fmtNum(dz,1) + ' м';
        const mx=(a.x+b.x)/2, my=(a.y+b.y)/2-12;
        c.font='600 12px '+canvasFontFamily(); c.textAlign='center'; c.textBaseline='middle';
        const tw=c.measureText(label).width;
        c.fillStyle=tcolUi('rgba(255,255,255,0.94)','rgba(30,33,38,0.94)'); c.fillRect(mx-tw/2-7,my-10,tw+14,20);
        c.strokeStyle='#1766fa'; c.lineWidth=1; c.strokeRect(mx-tw/2-7,my-10,tw+14,20);
        c.fillStyle=tcolUi('#173b86','#a9c1ff'); c.fillText(label,mx,my);
      } else {
        c.font='600 11px '+canvasFontFamily(); c.textAlign='left'; c.textBaseline='bottom'; c.fillStyle='#173b86'; c.fillText(v3Ruler.aSnap ? 'Выбрано: '+v3Ruler.aSnap+' — выбери вторую точку' : 'Точка 1 — выбери вторую точку',a.x+7,a.y-6);
      }
      c.restore();
    }
  }
  const y = deg2rad(v3.cam.yaw), pch = deg2rad(v3.cam.pitch);
  let ax = -Math.sin(y), ay = Math.cos(y) * Math.sin(pch);
  const len = Math.hypot(ax, ay);
  const { x: cx, y: cy } = v3CompassCenter();
  c.beginPath(); c.arc(cx, cy, 20, 0, Math.PI * 2);
  c.fillStyle = tcolUi('rgba(255,255,255,0.92)', 'rgba(30,33,38,0.92)'); c.fill();
  c.strokeStyle = v3.hoverCompass ? '#0f6b70' : tcolUi('#c9ccc6', '#4a4e54'); c.lineWidth = v3.hoverCompass ? 2 : 1.2; c.stroke();
  if (len > 0.05){
    ax /= len; ay /= len;
    const k = 15 * Math.min(1, len * 1.6);
    const tx = cx + ax * k, ty = cy - ay * k;
    const bx = cx - ax * k * 0.6, by = cy + ay * k * 0.6;
    const px = -ay, py = -ax;
    c.beginPath(); c.moveTo(tx, ty); c.lineTo(cx + px * 5, cy + py * 5); c.lineTo(bx, by); c.lineTo(cx - px * 5, cy - py * 5); c.closePath();
    c.fillStyle = '#b3261e'; c.fill();
    c.font = '700 11px ' + canvasFontFamily();
    c.fillStyle = tcolUi('#1f1f1b', '#e3e5e0'); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('С', cx + ax * 27 > v3.w - 6 ? cx : cx + ax * 27, cy - ay * 27);
  } else {
    c.font = '700 11px ' + canvasFontFamily(); c.fillStyle = tcolUi('#1f1f1b', '#e3e5e0'); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(v3.cam.yaw > 90 && v3.cam.yaw < 270 ? '⊗' : '⊙', cx, cy);
  }
  const mpp = v3MetersPerPixel();
  const target = 110 * mpp;
  const pow = Math.pow(10, Math.floor(Math.log10(target)));
  const nice = [1, 2, 5, 10].map(m => m * pow).reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  const px = nice / mpp;
  const sx = v3.w - 22 - px, sy = v3.h - 36;
  c.strokeStyle = tcolUi('#3a3a37', '#d7dad4'); c.lineWidth = 2;
  c.beginPath(); c.moveTo(sx, sy - 5); c.lineTo(sx, sy); c.lineTo(sx + px, sy); c.lineTo(sx + px, sy - 5); c.stroke();
  c.font = '11px ' + canvasFontFamily(); c.fillStyle = tcolUi('#3a3a37', '#d7dad4'); c.textAlign = 'center'; c.textBaseline = 'bottom';
  c.fillText((nice >= 1000 ? nice / 1000 + ' км' : nice + ' м') + (v3.cam.persp ? ' (у центра)' : ''), sx + px / 2, sy - 6);
  v3SyncUndoButtons();
}
