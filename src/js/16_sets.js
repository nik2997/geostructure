let setsModeOn = true;
let fractureSets = [];
let userPlanes = [];
let setSuggestions = [];
let highlightedSuggestion = null;
const SUGGESTION_HL_COLOR = '#0f6b70';
let suggestionFillCache = { key: null, sg: null, canvas: null };
let setsAutoEmpty = false;
let setsTool = null;
let selectedSetSel = null;
let setsDraft = null;
let setsDrag = null;
let setsSuppressClick = false;
let setsVersion = 0;
let setsNextId = 1;
let setsStatCells = null;
let lastSetsStats = null;
let setsHandleHits = [];
let setsFillCache = { key: '', canvas: null };
let setMembership = { data: null, version: -1, map: null };
let setsHover = null;
let setsDraftStart = null;
let setsPlaneLineHits = [];
let setsAutoRadius = 10;
let setsMeanLineHits = [];
let setsUndo = [];
let setsRedo = [];
const SET_FILL_GRID = 420;
const setWindowGeomCache = new WeakMap();
const SETS_TOOL_ICONS = {
  cone: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  trap: '<path d="M5 9 Q12 4 19 9 L16.5 18 Q12 15.5 7.5 18 Z"/>',
  poly: '<path d="M5 13c1-5 5-8 9-6s6 2 5 6-5 6-8 5-7-1-6-5z" stroke-dasharray="2.2 1.8"/>',
  plane: '<path d="M4 15 Q12 4 20 15"/><rect x="10.5" y="17" width="3" height="3" fill="currentColor"/>'
};
const setsToggleBox = document.getElementById('setsToggleBox');
const setsEnabledEl = document.getElementById('setsEnabled');
const setsPanelEl = document.getElementById('setsPanel');
let setsBadgeEl = document.getElementById('setsBadge');
function roundRectPath(x, y, w, h, r, targetCtx = ctx){
  targetCtx.beginPath();
  targetCtx.moveTo(x + r, y);
  targetCtx.arcTo(x + w, y, x + w, y + h, r);
  targetCtx.arcTo(x + w, y + h, x, y + h, r);
  targetCtx.arcTo(x, y + h, x, y, r);
  targetCtx.arcTo(x, y, x + w, y, r);
  targetCtx.closePath();
}

function trapFromCorners(a, b){
  const diff = wrap180(b.dipDir - a.dipDir);
  return {
    type: 'trap',
    dipMin: clamp(Math.min(a.dip, b.dip), 0, 180),
    dipMax: clamp(Math.max(a.dip, b.dip), 0, 180),
    ddStart: wrap360(diff >= 0 ? a.dipDir : b.dipDir),
    ddSpan: Math.abs(diff)
  };
}
function normalizeTrap(w){
  if (w.a && w.b) return trapFromCorners(w.a, w.b);
  return { type: 'trap', dipMin: Number(w.dipMin), dipMax: Number(w.dipMax),
    ddStart: wrap360(Number(w.ddStart)), ddSpan: clamp(Number(w.ddSpan), 0, 359.9) };
}
function trapCorner(win, kind){
  return { dip: kind[1] === '0' ? win.dipMin : win.dipMax,
           dipDir: wrap360(kind[2] === '0' ? win.ddStart : win.ddStart + win.ddSpan) };
}

function localProj(q, g){
  const z = dot3(q, g.c);
  const f = 1 / (1 + Math.max(z, -0.999));
  return { x: dot3(q, g.u) * f, y: dot3(q, g.w) * f };
}

function windowGeom(win){
  let g = setWindowGeomCache.get(win);
  if (g) return g;
  if (win.type === 'cone') g = { c: planeVec(win.center), cosR: Math.cos(deg2rad(win.radius)) };
  else if (win.type === 'trap') g = win;
  else {
    const vs = win.pts.map(extPlaneVec);
    let s = { n: 0, e: 0, d: 0 };
    vs.forEach(v => { s.n += v.n; s.e += v.e; s.d += v.d; });
    const len = Math.hypot(s.n, s.e, s.d);
    const c = len > 1e-6 ? { n: s.n / len, e: s.e / len, d: s.d / len } : vs[0];
    const { u, w } = perpBasis(c);
    g = { c, u, w };
    g.pts = vs.map(v => localProj(v, g));
  }
  setWindowGeomCache.set(win, g);
  return g;
}

function trapHas(win, dip, dd){
  if (dip < win.dipMin - 1e-9 || dip > win.dipMax + 1e-9) return false;
  return wrap360(dd - win.ddStart) <= win.ddSpan + 1e-9;
}

function windowContains(win, v, pl){
  const g = windowGeom(win);
  if (win.type === 'cone') return Math.abs(dot3(v, g.c)) >= g.cosR;
  if (win.type === 'trap') return trapHas(win, pl.dip, pl.dipDir) || trapHas(win, 180 - pl.dip, pl.dipDir + 180);
  const q = dot3(v, g.c) >= 0 ? v : negVec(v);
  const p = localProj(q, g);
  return pointInPoly(p.x, p.y, g.pts);
}

function setContains(set, v, pl){
  return set.windows.some(w => windowContains(w, v, pl));
}

function bumpSets(){
  setsVersion = nextVer();
  setsFillCache.key = '';
  invalidate('sets');
}
function setIndexOfRow(row){
  if (setMembership.data !== allData || setMembership.version !== setsVersion){
    const map = new Map();
    allData.forEach(r => {
      const v = r.pole;
      const pl = { dip: r.dip, dipDir: r.dipDir };
      for (let i = 0; i < fractureSets.length; i++){
        if (setContains(fractureSets[i], v, pl)){ map.set(r, i); break; }
      }
    });
    setMembership = { data: allData, version: setsVersion, map };
  }
  const i = setMembership.map.get(row);
  return i === undefined ? -1 : i;
}

function computeSetStats(subset){
  const groups = fractureSets.map(() => []);
  let outside = 0;
  subset.forEach(r => {
    const i = setIndexOfRow(r);
    if (i >= 0) groups[i].push(r.pole);
    else outside++;
  });
  return {
    total: subset.length,
    outside,
    sets: groups.map(vecs => ({ n: vecs.length, mean: fisherMean(vecs) }))
  };
}

function fibonacciLowerHemisphere(count){
  const out = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++){
    const d = (i + 0.5) / count;
    const r = Math.sqrt(1 - d * d);
    const phi = i * golden;
    out.push({ n: r * Math.cos(phi), e: r * Math.sin(phi), d });
  }
  return out;
}

function detectSetSuggestions(radius){
  const rows = getSubset();
  if (rows.length < 5) return [];
  const poles = rows.map(r => r.pole);
  const grid = fibonacciLowerHemisphere(2500);
  const sig = deg2rad(Math.max(4, radius * 0.6));
  const kappa = 1 / (sig * sig);
  const cutoff = Math.cos(Math.min(Math.PI / 2, sig * 3.5));
  const dens = grid.map(g => {
    let s = 0;
    for (const p of poles){
      const c = Math.abs(dot3(g, p));
      if (c >= cutoff) s += Math.exp(kappa * (c - 1));
    }
    return s;
  });
  const maxD = Math.max(...dens);
  if (maxD <= 0) return [];
  const cosNb = Math.cos(deg2rad(Math.max(6, radius)));
  const peaks = [];
  grid.forEach((g, i) => {
    if (dens[i] < 0.25 * maxD) return;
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
    if (kept.length >= 8) break;
  }
  const fresh = kept.filter(p => !fractureSets.some(s => setContains(s, p.v, vecToPlane(p.v))));
  return fresh.map(p => {
    const near = poles.filter(q => axialAngleDeg(q, p.v) <= radius);
    const m = fisherMean(near.length ? near : [p.v]);
    return { center: m.plane, radius };
  });
}

function windowOutline(win){
  const vecs = [];
  if (win.type === 'cone'){
    const c = planeVec(win.center);
    const { u, w } = perpBasis(c);
    const r = deg2rad(win.radius);
    const steps = 120;
    for (let i = 0; i <= steps; i++){
      const phi = (i / steps) * Math.PI * 2;
      const cp = Math.cos(phi), sp = Math.sin(phi);
      vecs.push({
        n: c.n * Math.cos(r) + (u.n * cp + w.n * sp) * Math.sin(r),
        e: c.e * Math.cos(r) + (u.e * cp + w.e * sp) * Math.sin(r),
        d: c.d * Math.cos(r) + (u.d * cp + w.d * sp) * Math.sin(r)
      });
    }
  } else if (win.type === 'trap'){
    const N = 30;
    const at = (dip, dd) => vecs.push(extPlaneVec({ dip, dipDir: dd }));
    const { dipMin, dipMax, ddStart, ddSpan } = win;
    for (let i = 0; i <= N; i++) at(dipMin, ddStart + ddSpan * i / N);
    for (let i = 0; i <= N; i++) at(dipMin + (dipMax - dipMin) * i / N, ddStart + ddSpan);
    for (let i = N; i >= 0; i--) at(dipMax, ddStart + ddSpan * i / N);
    for (let i = N; i >= 0; i--) at(dipMin + (dipMax - dipMin) * i / N, ddStart);
  } else {
    win.pts.forEach(p => vecs.push(extPlaneVec(p)));
    if (win.pts.length) vecs.push(extPlaneVec(win.pts[0]));
  }
  const { lines, flips } = sphereToLines(vecs);
  return { lines, closed: false, flips };
}

function windowLabelPoint(win){
  const { lines } = windowOutline(win);
  let top = null, bottom = null;
  lines.forEach(l => l.forEach(p => {
    if (!top || p.y < top.y) top = p;
    if (!bottom || p.y > bottom.y) bottom = p;
  }));
  const gap = 0.045;
  if (Math.hypot(top.x, top.y - gap) < 0.95) return { x: top.x, y: top.y - gap };
  if (Math.hypot(bottom.x, bottom.y + gap) < 0.95) return { x: bottom.x, y: bottom.y + gap };
  let inner = null;
  lines.forEach(l => l.forEach(p => { const r = Math.hypot(p.x, p.y); if (!inner || r < inner.r) inner = { x: p.x, y: p.y, r }; }));
  const k = inner.r > 1e-6 ? Math.max(0, inner.r - gap) / inner.r : 0;
  return { x: inner.x * k, y: inner.y * k };
}

function getSetsFillCanvas(){
  const G = setsDrag ? 200 : SET_FILL_GRID;
  const key = setsVersion + '|' + hemiTag() + '|' + G;
  if (setsFillCache.key === key && setsFillCache.canvas) return setsFillCache.canvas;
  const cv = document.createElement('canvas');
  cv.width = G; cv.height = G;
  const c2 = cv.getContext('2d');
  const img = c2.createImageData(G, G);
  const rgb = fractureSets.map(s => {
    const h = s.color.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  });
  if (fractureSets.length){
    for (let j = 0; j < G; j++){
      const y = (j + 0.5) / G * 2 - 1;
      for (let i = 0; i < G; i++){
        const x = (i + 0.5) / G * 2 - 1;
        if (x * x + y * y > 1) continue;
        const v = unitToVec(x, y);
        const pl = vecToPlane(v);
        for (let k = 0; k < fractureSets.length; k++){
          if (setContains(fractureSets[k], v, pl)){
            if (fractureSets[k].showArea === false) break;
            const o = (j * G + i) * 4;
            img.data[o] = rgb[k][0]; img.data[o + 1] = rgb[k][1]; img.data[o + 2] = rgb[k][2];
            img.data[o + 3] = 46;
            break;
          }
        }
      }
    }
  }
  c2.putImageData(img, 0, 0);
  setsFillCache = { key, canvas: cv };
  return cv;
}

function getSuggestionFillCanvas(sg){
  const G = 260;
  const key = hemiTag() + '|' + G;
  if (suggestionFillCache.sg === sg && suggestionFillCache.key === key && suggestionFillCache.canvas) return suggestionFillCache.canvas;
  const cv = document.createElement('canvas');
  cv.width = G; cv.height = G;
  const c2 = cv.getContext('2d');
  const img = c2.createImageData(G, G);
  const win = { type: 'cone', center: sg.center, radius: sg.radius };
  for (let j = 0; j < G; j++){
    const y = (j + 0.5) / G * 2 - 1;
    for (let i = 0; i < G; i++){
      const x = (i + 0.5) / G * 2 - 1;
      if (x * x + y * y > 1) continue;
      const v = unitToVec(x, y);
      if (!windowContains(win, v, vecToPlane(v))) continue;
      const o = (j * G + i) * 4;
      img.data[o] = 15; img.data[o + 1] = 107; img.data[o + 2] = 112; img.data[o + 3] = 64;
    }
  }
  c2.putImageData(img, 0, 0);
  suggestionFillCache = { key, sg, canvas: cv };
  return cv;
}

function strokeUnitLines(lines, cx, cy, R, closed){
  lines.forEach(pts => {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = cx + p.x * R, y = cy + p.y * R;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    if (closed) ctx.closePath();
    ctx.stroke();
  });
}

function drawTextHalo(text, x, y, color, font){
  ctx.font = font;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = tcol('rgba(255,255,255,0.9)', 'rgba(24,26,30,0.9)');
  ctx.strokeText(text, x, y);
  ctx.fillStyle = diagDark() ? inkForDark(color) : color;
  ctx.fillText(text, x, y);
}
function inkForDark(color){
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color).trim());
  if (!m) return color;
  let h = m[1]; if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.45) return color;
  const k = 0.62, mix = v => Math.round(v + (255 - v) * k);
  return 'rgb(' + mix(r) + ',' + mix(g) + ',' + mix(b) + ')';
}

function projVecPoint(v){
  const q = v.d < 0 ? negVec(v) : v;
  return projectDownDir(q.n, q.e, q.d);
}

function windowHandles(win){
  if (win.type === 'cone'){
    const c = planeVec(win.center);
    const { u, w } = perpBasis(c);
    const r = deg2rad(win.radius);
    let best = null;
    for (let i = 0; i < 36; i++){
      const phi = i / 36 * Math.PI * 2;
      const v = {
        n: c.n * Math.cos(r) + (u.n * Math.cos(phi) + w.n * Math.sin(phi)) * Math.sin(r),
        e: c.e * Math.cos(r) + (u.e * Math.cos(phi) + w.e * Math.sin(phi)) * Math.sin(r),
        d: c.d * Math.cos(r) + (u.d * Math.cos(phi) + w.d * Math.sin(phi)) * Math.sin(r)
      };
      if (!best || v.d > best.d) best = v;
    }
    return [
      { kind: 'center', p: projectDownDir(c.n, c.e, c.d) },
      { kind: 'rim', p: projectDownDir(best.n, best.e, best.d) }
    ];
  }
  if (win.type === 'trap'){
    return ['c00', 'c01', 'c10', 'c11'].map(kind => ({ kind, p: projVecPoint(extPlaneVec(trapCorner(win, kind))) }));
  }
  return [];
}

function drawSetsZones(cx, cy, R){
  setsHandleHits = [];
  setsPlaneLineHits = [];
  if (!setsModeOn) return;
  const forExport = isExporting || plotExportRender;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  if (fractureSets.length){
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(getSetsFillCanvas(), cx - R, cy - R, 2 * R, 2 * R);
  }
  fractureSets.forEach(set => {
    if (set.showArea === false) return;
    set.windows.forEach((win, wi) => {
      const selected = !forExport && selectedSetSel && selectedSetSel.setId === set.id && selectedSetSel.winIdx === wi;
      const o = windowOutline(win);
      ctx.setLineDash([]);
      ctx.strokeStyle = tcol('rgba(255,255,255,0.85)', 'rgba(24,26,30,0.85)');
      ctx.lineWidth = selected ? 6 : 4.4;
      strokeUnitLines(o.lines, cx, cy, R, false);
      ctx.strokeStyle = set.color;
      ctx.lineWidth = selected ? 3 : 2.2;
      strokeUnitLines(o.lines, cx, cy, R, false);
    });
  });
  if (!forExport){
    const hl = setSuggestions.includes(highlightedSuggestion) ? highlightedSuggestion : null;
    if (hl){
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(getSuggestionFillCanvas(hl), cx - R, cy - R, 2 * R, 2 * R);
    }
    setSuggestions.forEach((sg, i) => {
      const o = windowOutline({ type: 'cone', center: sg.center, radius: sg.radius });
      const v = planeVec(sg.center);
      const p = projectDownDir(v.n, v.e, v.d);
      const px = cx + p.x * R, py = cy + p.y * R;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (sg === hl){
        ctx.setLineDash([]);
        ctx.strokeStyle = tcol('rgba(255,255,255,0.9)', 'rgba(24,26,30,0.9)');
        ctx.lineWidth = 6;
        strokeUnitLines(o.lines, cx, cy, R, false);
        ctx.strokeStyle = SUGGESTION_HL_COLOR;
        ctx.lineWidth = 3;
        strokeUnitLines(o.lines, cx, cy, R, false);
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, Math.PI * 2);
        ctx.fillStyle = SUGGESTION_HL_COLOR;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = '700 19px ' + canvasFontFamily();
        ctx.fillText(String(i + 1), px, py + 1);
        return;
      }
      ctx.strokeStyle = tcol('rgba(40,40,40,0.75)', 'rgba(220,223,218,0.75)');
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      strokeUnitLines(o.lines, cx, cy, R, false);
      ctx.setLineDash([]);
      drawTextHalo(String(i + 1), px, py, '#333', '600 20px ' + canvasFontFamily());
    });
    if (setsDraft && setsDraft.type !== 'plane'){
      const color = SET_PALETTE[fractureSets.length % SET_PALETTE.length];
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      if (setsDraft.type === 'poly'){
        strokeUnitLines(sphereToLines(setsDraft.pts.map(extPlaneVec)).lines, cx, cy, R, false);
      } else {
        strokeUnitLines(windowOutline(setsDraft).lines, cx, cy, R, false);
      }
    }
  }
  ctx.restore();
}

function drawPlaneGlyph(pl, color, cx, cy, R, opts){
  const v = planeVec(pl);
  const lines = blindZoneCenterPolylines(v, 180);
  ctx.strokeStyle = color;
  ctx.lineWidth = opts.width;
  ctx.setLineDash(opts.dash || []);
  strokeUnitLines(lines, cx, cy, R, false);
  ctx.setLineDash([]);
  const p = projectDownDir(v.n, v.e, v.d);
  const px = cx + p.x * R, py = cy + p.y * R;
  const hs = 5.5;
  ctx.fillStyle = opts.hollow ? tcol('#fff', '#202328') : color;
  ctx.fillRect(px - hs, py - hs, hs * 2, hs * 2);
  ctx.strokeStyle = opts.hollow ? color : '#fff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px - hs, py - hs, hs * 2, hs * 2);
  return { lines, px, py };
}

function drawSetsOverlay(cx, cy, R, subset){
  if (!setsModeOn) return;
  const forExport = isExporting || plotExportRender;
  const stats = computeSetStats(subset);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  setsMeanLineHits = [];
  const setsPlaneLabels = [];
  fractureSets.forEach((set, i) => {
    const m = stats.sets[i].mean;
    const showArea = set.showArea !== false, showPlane = set.showPlane !== false;
    if (!m || (!showArea && !showPlane)) return;
    if (showPlane){
      const lines = blindZoneCenterPolylines(m.vec, 180);
      ctx.strokeStyle = set.color;
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 5]);
      strokeUnitLines(lines, cx, cy, R, false);
      ctx.setLineDash([]);
      if (!forExport) setsMeanLineHits.push({ setId: set.id, lines: lines.map(l => l.map(q => ({ x: cx + q.x * R, y: cy + q.y * R }))) });
      if (!showArea){
        let mid = null;
        lines.forEach(l => l.forEach(q => { const rr = Math.hypot(q.x, q.y); if (!mid || rr < mid.rr) mid = { x: q.x, y: q.y, rr }; }));
        if (mid) setsPlaneLabels.push({ text: set.name, color: set.color, x: cx + mid.x * R, y: cy + mid.y * R - 16 });
      }
    }
    const p = projectDownDir(m.vec.n, m.vec.e, m.vec.d);
    const x = cx + p.x * R, y = cy + p.y * R;
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = set.color;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.arc(x, y, 8.8, 0, Math.PI * 2);
    ctx.stroke();
  });

  fractureSets.forEach(set => {
    if (!set.windows.length || set.showArea === false) return;
    const lp = windowLabelPoint(set.windows[0]);
    drawTextHalo(set.name, cx + lp.x * R, cy + lp.y * R, set.color, '700 22px ' + canvasFontFamily());
  });
  setsPlaneLabels.forEach(l => drawTextHalo(l.text, l.x, l.y, l.color, '700 21px ' + canvasFontFamily()));

  userPlanes.forEach(pl => {
    const g = drawPlaneGlyph(pl, pl.color, cx, cy, R, { width: 2.6 });
    let mid = null;
    g.lines.forEach(l => l.forEach(q => { const rr = Math.hypot(q.x, q.y); if (!mid || rr < mid.rr) mid = { x: q.x, y: q.y, rr }; }));
    if (mid && pl.name){
      drawTextHalo(pl.name, cx + mid.x * R, cy + mid.y * R - 16, pl.color, '600 19px ' + canvasFontFamily());
    }
    if (!forExport){
      setsHandleHits.push({ kind: 'plane', planeId: pl.id, x: g.px, y: g.py });
      setsPlaneLineHits.push({ planeId: pl.id, lines: g.lines.map(l => l.map(q => ({ x: cx + q.x * R, y: cy + q.y * R }))) });
    }
  });

  if (!forExport && setsTool === 'plane' && setsHover){
    drawPlaneGlyph(setsHover, '#333', cx, cy, R, { width: 1.8, dash: [7, 5], hollow: true });
  }

  if (!forExport && selectedSetSel){
    const set = fractureSets.find(x => x.id === selectedSetSel.setId);
    const win = set && set.showArea !== false && set.windows[selectedSetSel.winIdx];
    if (win){
      windowHandles(win).forEach(h => {
        const x = cx + h.p.x * R, y = cy + h.p.y * R;
        ctx.beginPath();
        ctx.arc(x, y, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = set.color;
        ctx.stroke();
        setsHandleHits.push({ kind: h.kind, setId: set.id, winIdx: selectedSetSel.winIdx, x, y });
      });
    }
  }
  ctx.restore();
  if (!forExport) updateSetsStats(stats);
}

function setsHistorySnapshot(){
  return JSON.stringify({ sets: fractureSets, planes: userPlanes });
}
function recordSetsHistory(snap){
  setsUndo.push(snap || setsHistorySnapshot());
  if (setsUndo.length > 100) setsUndo.shift();
  setsRedo = [];
}
function applySetsHistory(json){
  const st = JSON.parse(json);
  fractureSets = st.sets;
  userPlanes = st.planes;
  fractureSets.concat(userPlanes).forEach(x => { if (x.id >= setsNextId) setsNextId = x.id + 1; });
  if (selectedSetSel){
    const set = fractureSets.find(x => x.id === selectedSetSel.setId);
    if (!set || selectedSetSel.winIdx >= set.windows.length) selectedSetSel = null;
  }
  setsTool = null; setsDraft = null; setsDrag = null;
  bumpSets();
  setsChanged();
}
function setsUndoStep(){
  if (!setsUndo.length) return;
  setsRedo.push(setsHistorySnapshot());
  applySetsHistory(setsUndo.pop());
}
function setsRedoStep(){
  if (!setsRedo.length) return;
  setsUndo.push(setsHistorySnapshot());
  applySetsHistory(setsRedo.pop());
}
function trackFieldHistory(el){
  let snap = null;
  el.addEventListener('focus', () => { snap = setsHistorySnapshot(); });
  el.addEventListener('change', () => { if (snap && snap !== setsHistorySnapshot()) recordSetsHistory(snap); snap = setsHistorySnapshot(); });
}

function nextSetName(){
  const used = new Set(fractureSets.map(s => s.name));
  for (let i = 1; ; i++) if (!used.has('J' + i)) return 'J' + i;
}
function nextSetColor(){
  const used = new Set(fractureSets.map(s => s.color));
  return SET_PALETTE.find(c => !used.has(c)) || SET_PALETTE[fractureSets.length % SET_PALETTE.length];
}
function addWindowToSets(win){
  const set = { id: setsNextId++, name: nextSetName(), color: nextSetColor(), showPlane: true, showArea: true, windows: [win] };
  fractureSets.push(set);
  selectedSetSel = { setId: set.id, winIdx: 0 };
  bumpSets();
}
function deleteSet(id){
  recordSetsHistory();
  fractureSets = fractureSets.filter(s => s.id !== id);
  if (selectedSetSel && selectedSetSel.setId === id) selectedSetSel = null;
  bumpSets();
  setsChanged();
}
function deleteSelectedWindow(){
  if (!selectedSetSel) return;
  const set = fractureSets.find(s => s.id === selectedSetSel.setId);
  if (!set) return;
  recordSetsHistory();
  set.windows.splice(selectedSetSel.winIdx, 1);
  selectedSetSel = null;
  if (!set.windows.length) fractureSets = fractureSets.filter(s => s !== set);
  bumpSets();
  setsChanged();
}
function addUserPlane(plane){
  const used = new Set(userPlanes.map(p => p.color));
  userPlanes.push({
    id: setsNextId++,
    name: 'Плоскость' + ' ' + (userPlanes.length + 1),
    color: PLANE_PALETTE.find(c => !used.has(c)) || PLANE_PALETTE[0],
    dip: Math.round(plane.dip), dipDir: Math.round(plane.dipDir)
  });
}
function setsChanged(){
  renderSetsPanel();
  invalidate('sets');
  render();
}
function setsCanEditCurrentContext(){ return liveTabId() !== MAIN_TAB; }
function setSetsTool(tool){
  if (!setsCanEditCurrentContext()){ showToast('Системы трещин можно назначать в группах и скважинах, но не в «Выборке».', 'warn', 2600); return; }
  setsTool = setsTool === tool ? null : tool;
  setsDraft = null;
  setsHover = null;
  hideSetsBadge();
  canvas.style.touchAction = setsTool ? 'none' : '';
  hidePointPopover();
  renderSetsPanel();
  render();
}

function showSetsBadge(clientX, clientY, pl){
  if (!setsBadgeEl) return;
  setsBadgeEl.innerHTML = '';
  const a = document.createElement('b'); a.textContent = 'Dip ' + fmtAngle(pl.dip) + '°';
  const b = document.createElement('b'); b.textContent = 'DipDir ' + fmtAngle(pl.dipDir) + '°';
  setsBadgeEl.appendChild(a);
  setsBadgeEl.appendChild(document.createTextNode('  '));
  setsBadgeEl.appendChild(b);
  setsBadgeEl.classList.add('visible');
  const wr = chartCanvasWrap.getBoundingClientRect();
  let left = clientX - wr.left + 16, top = clientY - wr.top + 16;
  const bw = setsBadgeEl.offsetWidth, bh = setsBadgeEl.offsetHeight;
  if (left + bw > wr.width - 4) left = clientX - wr.left - bw - 12;
  if (top + bh > wr.height - 4) top = clientY - wr.top - bh - 12;
  setsBadgeEl.style.left = Math.max(4, left) + 'px';
  setsBadgeEl.style.top = Math.max(4, top) + 'px';
}
function hideSetsBadge(){ if (setsBadgeEl) setsBadgeEl.classList.remove('visible'); }

function canvasPointFromClient(clientX, clientY){
  const rect = canvas.getBoundingClientRect();
  const k = PLOT_LOGICAL / rect.width;
  return { x: (clientX - rect.left) * k, y: (clientY - rect.top) * k, k };
}
function pointerVecFromClient(clientX, clientY, clampToCircle = true){
  const { x, y } = canvasPointFromClient(clientX, clientY);
  const { cx, cy, R } = getPlotGeometry(PLOT_LOGICAL);
  return unitToVec((x - cx) / R, (y - cy) / R, clampToCircle);
}
function findSetsHandle(clientX, clientY){
  const { x, y, k } = canvasPointFromClient(clientX, clientY);
  const r = 13 * k;
  let best = null;
  setsHandleHits.forEach(h => {
    const d = Math.hypot(h.x - x, h.y - y);
    if (d <= r && (!best || d < best.d)) best = { h, d };
  });
  return best ? best.h : null;
}
function findPlaneLine(clientX, clientY){
  const hit = findLineHit(setsPlaneLineHits, clientX, clientY);
  return hit ? { planeId: hit.id } : null;
}
function findLineHit(hits, clientX, clientY){
  const { x, y, k } = canvasPointFromClient(clientX, clientY);
  const tol = 7 * k;
  let best = null;
  hits.forEach(h => h.lines.forEach(l => {
    for (let i = 1; i < l.length; i++){
      const a = l[i - 1], b = l[i];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      const tt = clamp(((x - a.x) * dx + (y - a.y) * dy) / len2, 0, 1);
      const d = Math.hypot(a.x + dx * tt - x, a.y + dy * tt - y);
      if (d <= tol && (!best || d < best.d)) best = { id: h.planeId != null ? h.planeId : h.setId, d };
    }
  }));
  return best;
}
function findWindowAt(v){
  const pl = vecToPlane(v);
  if (selectedSetSel){
    const set = fractureSets.find(s => s.id === selectedSetSel.setId);
    const win = set && set.showArea !== false && set.windows[selectedSetSel.winIdx];
    if (win && windowContains(win, v, pl)) return { set, winIdx: selectedSetSel.winIdx };
  }
  for (const set of fractureSets){
    if (set.showArea === false) continue;
    for (let i = 0; i < set.windows.length; i++){
      if (windowContains(set.windows[i], v, pl)) return { set, winIdx: i };
    }
  }
  return null;
}
function replaceWindow(setId, winIdx, win){
  const set = fractureSets.find(s => s.id === setId);
  if (!set) return;
  set.windows[winIdx] = win;
  bumpSets();
}
function movedWindow(orig, from, to){
  if (orig.type === 'trap'){
    const pf = vecToExtPlane(from), pt = vecToExtPlane(to);
    let dp = pt.dip - pf.dip;
    dp = clamp(dp, -orig.dipMin, 180 - orig.dipMax);
    return { type: 'trap', dipMin: orig.dipMin + dp, dipMax: orig.dipMax + dp,
      ddStart: wrap360(orig.ddStart + wrap180(pt.dipDir - pf.dipDir)), ddSpan: orig.ddSpan };
  }
  const rot = rotationBetween(from, to);
  if (orig.type === 'cone') return { type: 'cone', center: vecToPlane(rot(planeVec(orig.center))), radius: orig.radius };
  return { type: 'poly', pts: orig.pts.map(p => vecToExtPlane(rot(extPlaneVec(p)))) };
}
function trapWithCorner(win, kind, v){
  const corner = trapCorner(win, kind);
  const p = nearerExt(v, corner);
  const w = { type: 'trap', dipMin: win.dipMin, dipMax: win.dipMax, ddStart: win.ddStart, ddSpan: win.ddSpan };
  if (kind[1] === '0') w.dipMin = clamp(p.dip, 0, w.dipMax - 0.5);
  else w.dipMax = clamp(p.dip, w.dipMin + 0.5, 180);
  if (kind[2] === '0'){
    const end = win.ddStart + win.ddSpan;
    w.ddStart = p.dipDir;
    w.ddSpan = wrap360(end - p.dipDir);
  } else {
    w.ddSpan = wrap360(p.dipDir - win.ddStart);
  }
  w.ddSpan = clamp(w.ddSpan, 0.5, 359.5);
  return w;
}

function bindPaneSets(p){
const on = (el, type, fn, opts) => el.addEventListener(type, e => withPane(p, () => fn(e)), opts);
on(p.plot, 'pointerdown', (e) => {
  if (!setsModeOn || !setsCanEditCurrentContext() || !allData.length || isExporting) return;
  if (e.button !== 0 || e.altKey || isPanning) return;
  if (!setsTool && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
  const inside = isPointerInsideCircle(e.clientX, e.clientY);
  const v = pointerVecFromClient(e.clientX, e.clientY);
  if (setsTool){
    if (!inside) return;
    e.preventDefault();
    hidePointPopover();
    const pl = vecToPlane(v);
    if (setsTool === 'cone') setsDraft = { type: 'cone', center: pl, radius: 0.5 };
    else if (setsTool === 'trap'){ setsDraft = trapFromCorners(pl, pl); setsDraftStart = pl; }
    else if (setsTool === 'poly') setsDraft = { type: 'poly', pts: [pl] };
    else setsDraft = { type: 'plane', plane: pl };
    setsDrag = { mode: 'draw', lastX: e.clientX, lastY: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    render();
    return;
  }
  const h = findSetsHandle(e.clientX, e.clientY);
  const line = h ? null : findPlaneLine(e.clientX, e.clientY);
  if (h || line){
    e.preventDefault();
    hidePointPopover();
    const hit = h || { kind: 'planeLine', planeId: line.planeId };
    const pl = hit.planeId != null ? userPlanes.find(p => p.id === hit.planeId) : null;
    setsDrag = { mode: 'handle', hit, moved: false, startVec: pointerVecFromClient(e.clientX, e.clientY, false),
      origPole: pl ? planeVec(pl) : null, snap: setsHistorySnapshot() };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    return;
  }
  if (!inside) return;
  const found = findWindowAt(v);
  if (!found){
    const mean = findLineHit(setsMeanLineHits, e.clientX, e.clientY);
    if (mean){
      const set = fractureSets.find(x => x.id === mean.id);
      if (set){
        selectedSetSel = { setId: set.id, winIdx: 0 };
        setsSuppressClick = true;
        hidePointPopover();
        renderSetsPanel();
        render();
        return;
      }
    }
  }
  if (found){
    const changed = !selectedSetSel || selectedSetSel.setId !== found.set.id || selectedSetSel.winIdx !== found.winIdx;
    selectedSetSel = { setId: found.set.id, winIdx: found.winIdx };
    setsDrag = { mode: 'maybeMove', setId: found.set.id, winIdx: found.winIdx,
      orig: found.set.windows[found.winIdx], startVec: v, startX: e.clientX, startY: e.clientY, snap: setsHistorySnapshot() };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    if (changed){ renderSetsPanel(); render(); }
  } else if (selectedSetSel){
    selectedSetSel = null;
    renderSetsPanel();
    render();
  }
});

on(p.plot, 'pointermove', (e) => {
  if (!setsModeOn) return;
  if (!setsDrag){
    if (setsTool === 'plane'){
      if (isPointerInsideCircle(e.clientX, e.clientY)){
        setsHover = vecToPlane(pointerVecFromClient(e.clientX, e.clientY));
        showSetsBadge(e.clientX, e.clientY, setsHover);
      } else { setsHover = null; hideSetsBadge(); }
      render();
    } else if (!setsTool){
      const overLine = findPlaneLine(e.clientX, e.clientY);
      if (overLine) canvas.classList.add('cursor-grab');
      else if (findLineHit(setsMeanLineHits, e.clientX, e.clientY)) canvas.classList.add('cursor-point');
    }
    return;
  }
  if (!e.buttons){ cancelSetsDrag(e); return; }
  const vRaw = pointerVecFromClient(e.clientX, e.clientY, false);
  const v = pointerVecFromClient(e.clientX, e.clientY);
  if (setsDrag.mode === 'draw'){
    if (setsDraft.type === 'cone'){
      setsDraft = { type: 'cone', center: setsDraft.center, radius: clamp(axialAngleDeg(planeVec(setsDraft.center), vRaw), 0.5, 80) };
    } else if (setsDraft.type === 'trap'){
      setsDraft = trapFromCorners(setsDraftStart, vecToExtPlane(vRaw));
    } else if (setsDraft.type === 'poly'){
      if (Math.hypot(e.clientX - setsDrag.lastX, e.clientY - setsDrag.lastY) >= 3){
        setsDraft.pts.push(vecToExtPlane(vRaw));
        setsDrag.lastX = e.clientX; setsDrag.lastY = e.clientY;
      }
    } else {
      setsDraft = { type: 'plane', plane: vecToPlane(v) };
      showSetsBadge(e.clientX, e.clientY, setsDraft.plane);
    }
    render();
    return;
  }
  if (setsDrag.mode === 'maybeMove'){
    if (Math.hypot(e.clientX - setsDrag.startX, e.clientY - setsDrag.startY) < 4) return;
    setsDrag.mode = 'move';
  }
  if (setsDrag.mode === 'move'){
    replaceWindow(setsDrag.setId, setsDrag.winIdx, movedWindow(setsDrag.orig, setsDrag.startVec, vRaw));
    render();
    return;
  }
  if (setsDrag.mode === 'handle'){
    setsDrag.moved = true;
    const h = setsDrag.hit;
    if (h.kind === 'plane' || h.kind === 'planeLine'){
      const pl = userPlanes.find(p => p.id === h.planeId);
      if (pl){
        const np = h.kind === 'plane' ? vecToPlane(v) : vecToPlane(rotationBetween(setsDrag.startVec, vRaw)(setsDrag.origPole));
        pl.dip = Math.round(np.dip * 10) / 10;
        pl.dipDir = Math.round(np.dipDir * 10) / 10;
        showSetsBadge(e.clientX, e.clientY, pl);
      }
      render();
      return;
    }
    const set = fractureSets.find(s => s.id === h.setId);
    const win = set && set.windows[h.winIdx];
    if (!win) return;
    let nw = win;
    if (h.kind === 'center') nw = { type: 'cone', center: vecToPlane(v), radius: win.radius };
    else if (h.kind === 'rim') nw = { type: 'cone', center: win.center, radius: clamp(axialAngleDeg(planeVec(win.center), vRaw), 1, 80) };
    else if (h.kind[0] === 'c') nw = trapWithCorner(win, h.kind, vRaw);
    replaceWindow(h.setId, h.winIdx, nw);
    render();
  }
});

on(p.plot, 'pointerleave', () => {
  if (setsTool === 'plane' && !setsDrag && setsHover){ setsHover = null; hideSetsBadge(); render(); }
});
on(p.plot, 'pointerup', (e) => finishSetsDrag(e));
on(p.plot, 'pointercancel', cancelSetsDrag);
}

function cancelSetsDrag(e){
  if (setsDrag && setsDrag.mode === 'draw'){ setsDraft = null; setsDrag = null; hideSetsBadge(); render(); return; }
  finishSetsDrag(e);
}

function finishSetsDrag(e){
  if (!setsDrag) return;
  const drag = setsDrag;
  setsDrag = null;
  try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
  hideSetsBadge();
  if (drag.mode === 'draw'){
    const d = setsDraft;
    setsDraft = null;
    setsHover = null;
    recordSetsHistory();
    let win = null;
    if (d.type === 'cone'){
      win = { type: 'cone', center: d.center, radius: Math.round((d.radius < 2 ? 12 : d.radius) * 10) / 10 };
    } else if (d.type === 'trap'){
      if (d.dipMax - d.dipMin < 2 && d.ddSpan < 2){
        const c = setsDraftStart;
        win = { type: 'trap', dipMin: clamp(c.dip - 8, 0, 180), dipMax: clamp(c.dip + 8, 0, 180), ddStart: wrap360(c.dipDir - 8), ddSpan: 16 };
      } else win = d;
    } else if (d.type === 'poly'){
      let pts = d.pts;
      if (pts.length >= 3){
        if (pts.length > 160){ const step = pts.length / 160; pts = Array.from({ length: 160 }, (_, i) => pts[Math.floor(i * step)]); }
        win = { type: 'poly', pts: pts.map(p => ({ dip: Math.round(p.dip * 10) / 10, dipDir: Math.round(p.dipDir * 10) / 10 })) };
      }
    } else {
      addUserPlane(d.plane);
    }
    if (win) addWindowToSets(win);
    else if (d.type !== 'plane') setsUndo.pop();
    setsTool = null;
    canvas.style.touchAction = '';
    setsSuppressClick = true;
    setsChanged();
    return;
  }
  if (drag.mode === 'move' || (drag.mode === 'handle' && drag.moved)){
    if (drag.snap) recordSetsHistory(drag.snap);
    setsSuppressClick = true;
    bumpSets();
    setsChanged();
  }
}

function tipCell(tag, text, tip){
  const c = makeEl(tag, tip ? 'sp-tip' : '', text);
  if (tip) c.setAttribute('data-tip', tip);
  return c;
}
const PLANE_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="3.2 2.4"><path d="M3.5 17 Q12 3 20.5 17"/></svg>';
const AREA_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.18"/></svg>';

function renderSetsPanel(){
  if (typeof isPassive === 'function' && isPassive()) return;
  if (!setsPanelEl) return;
  setsPanelEl.classList.add('visible');
  setsEnabledEl.checked = setsModeOn;
  setsToggleBox.classList.toggle('off', !setsModeOn);
  setsPanelEl.innerHTML = '';
  if (!setsModeOn){
    setsPanelEl.appendChild(makeEl('div', 'sp-muted sp-empty', 'Системы трещин скрыты на диаграмме — включите их галочкой выше.'));
    setsStatCells = null;
    return;
  }
  if (!setsCanEditCurrentContext()){
    setsTool = null; setsDraft = null; setsDrag = null; setsHover = null;
    hideSetsBadge();
    setsPanelEl.appendChild(makeEl('div', 'sp-muted sp-empty', 'Назначение систем трещин недоступно в «Выборке». Откройте группу или скважину, чтобы создавать и редактировать системы.'));
    setsStatCells = null;
    return;
  }

  const tools = makeEl('div', 'sp-tools');
  [['cone', 'Круг'], ['trap', 'Трапеция'], ['poly', 'Контур'], ['plane', 'Плоскость']].forEach(([key, label]) => {
    const b = makeEl('button', 'sp-tool' + (setsTool === key ? ' active' : ''));
    b.type = 'button';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">' + SETS_TOOL_ICONS[key] + '</svg>';
    const text = key === 'poly' ? 'Контур' : label;
    b.appendChild(makeEl('span', '', text));
    b.addEventListener('click', () => setSetsTool(key));
    tools.appendChild(b);
  });
  setsPanelEl.appendChild(tools);

  const actions = makeEl('div', 'sp-actions');
  const auto = makeEl('button', 'sp-btn', 'Найти автоматически');
  auto.type = 'button';
  auto.title = 'Подсказки по пикам плотности текущей выборки — только для ориентира';
  auto.addEventListener('click', () => {
    setSuggestions = detectSetSuggestions(setsAutoRadius);
    setsAutoEmpty = !setSuggestions.length;
    renderSetsPanel();
    render();
  });
  actions.appendChild(auto);
  const rl = makeEl('label', 'sp-radius');
  rl.title = 'Радиус окон-подсказок: меньше — уже окна и больше отдельных скоплений';
  rl.appendChild(makeEl('span', '', 'радиус'));
  const ri = document.createElement('input');
  ri.type = 'text';
  ri.inputMode = 'numeric';
  ri.className = 'sp-angle';
  ri.value = String(setsAutoRadius);
  ri.addEventListener('change', () => {
    const val = Math.round(Number(String(ri.value).replace(',', '.')));
    if (Number.isFinite(val)) setsAutoRadius = clamp(val, 3, 40);
    ri.value = String(setsAutoRadius);
    if (setSuggestions.length){ setSuggestions = detectSetSuggestions(setsAutoRadius); renderSetsPanel(); render(); }
  });
  rl.appendChild(ri);
  rl.appendChild(makeEl('span', '', '°'));
  actions.appendChild(rl);
  setsPanelEl.appendChild(actions);

  const colorLbl = makeEl('label', 'sp-check');
  const colorCb = document.createElement('input');
  colorCb.type = 'checkbox';
  colorCb.checked = legend.key === 'set';
  colorCb.addEventListener('change', () => { setLegendField(colorCb.checked ? 'set' : null); renderSetsPanel(); });
  colorLbl.appendChild(colorCb);
  colorLbl.appendChild(makeEl('span', '', 'Цвет точек по системам (3D и диаграмма)'));
  setsPanelEl.appendChild(colorLbl);

  if (setSuggestions.length || setsAutoEmpty){
    const box = makeEl('div', 'sp-sugg');
    if (!setSuggestions.length){
      box.appendChild(makeEl('div', 'sp-muted', 'Явных скоплений не найдено.'));
    } else {
      const top = makeEl('div', 'sp-sugg-head');
      top.appendChild(makeEl('span', 'sp-muted', 'Подсказки' + ': ' + setSuggestions.length));
      const all = makeEl('button', 'sp-link', 'Принять все');
      all.type = 'button';
      all.addEventListener('click', () => {
        recordSetsHistory();
        setSuggestions.forEach(sg => addWindowToSets({ type: 'cone', center: sg.center, radius: sg.radius }));
        setSuggestions = [];
        selectedSetSel = null;
        setsChanged();
      });
      const hide = makeEl('button', 'sp-link', 'Убрать');
      hide.type = 'button';
      hide.addEventListener('click', () => { setSuggestions = []; setsAutoEmpty = false; renderSetsPanel(); render(); });
      top.appendChild(all);
      top.appendChild(hide);
      box.appendChild(top);
      setSuggestions.forEach((sg, i) => {
        const row = makeEl('div', 'sp-sugg-row');
        const num = makeEl('button', 'sp-num sp-num-btn' + (sg === highlightedSuggestion ? ' active' : ''), String(i + 1));
        num.type = 'button';
        num.title = 'Показать на диаграмме';
        num.setAttribute('aria-pressed', sg === highlightedSuggestion ? 'true' : 'false');
        num.addEventListener('click', () => {
          highlightedSuggestion = highlightedSuggestion === sg ? null : sg;
          renderSetsPanel();
          render();
        });
        row.appendChild(num);
        row.appendChild(makeEl('span', '', fmtAngle(sg.center.dip) + '° / ' + fmtAngle(sg.center.dipDir) + '°'));
        const ok = makeEl('button', 'sp-icon', '+');
        ok.type = 'button';
        ok.title = 'Сделать системой';
        ok.addEventListener('click', () => {
          recordSetsHistory();
          addWindowToSets({ type: 'cone', center: sg.center, radius: sg.radius });
          setSuggestions = setSuggestions.filter(x => x !== sg);
          setsChanged();
        });
        const no = makeEl('button', 'sp-icon', '×');
        no.type = 'button';
        no.title = 'Убрать подсказку';
        no.addEventListener('click', () => { setSuggestions = setSuggestions.filter(x => x !== sg); renderSetsPanel(); render(); });
        row.appendChild(ok);
        row.appendChild(no);
        box.appendChild(row);
      });
    }
    setsPanelEl.appendChild(box);
  }

  setsStatCells = { rows: [], outside: null };
  if (fractureSets.length){
    const table = makeEl('table', 'sp-table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    [
      ['', null],
      ['Система', null],
      ['Dip', null],
      ['DipDir', null],
      ['n', 'Число замеров системы в текущей выборке'],
      ['%', 'Доля системы от всех замеров выборки'],
      ['K', 'Коэффициент концентрации Фишера: чем больше, тем плотнее скопление вокруг среднего полюса'],
      ['', 'Показывать область системы на диаграмме'],
      ['', 'Показывать среднюю плоскость системы'],
      ['', null]
    ].forEach(([txt, tip], i) => {
      const th = tipCell('th', txt, tip);
      if (i === 7){ th.innerHTML = AREA_SVG; th.classList.add('sp-eye-h'); }
      if (i === 8){ th.innerHTML = PLANE_SVG; th.classList.add('sp-eye-h'); }
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    fractureSets.forEach(set => {
      const hidden = set.showArea === false && set.showPlane === false;
      const tr = makeEl('tr', (selectedSetSel && selectedSetSel.setId === set.id ? 'selected' : '') + (hidden ? ' sp-hidden' : ''));
      const tdColor = document.createElement('td');
      const color = document.createElement('input');
      color.type = 'color';
      color.className = 'sp-color';
      color.value = set.color;
      color.title = 'Цвет';
      trackFieldHistory(color);
      color.addEventListener('input', () => { set.color = color.value; bumpSets(); render(); });
      tdColor.appendChild(color);
      tr.appendChild(tdColor);
      const tdName = document.createElement('td');
      const name = document.createElement('input');
      name.type = 'text';
      name.className = 'sp-name';
      name.value = set.name;
      name.maxLength = 24;
      name.addEventListener('input', () => { set.name = name.value; bumpSets(); render(); });
      name.addEventListener('change', () => { if (!set.name.trim()){ set.name = nextSetName(); name.value = set.name; render(); } });
      trackFieldHistory(name);
      tdName.appendChild(name);
      tr.appendChild(tdName);
      const cells = {};
      [['dip', 'sp-strong'], ['dd', 'sp-strong'], ['n', ''], ['pct', ''], ['k', '']].forEach(([k, cls]) => {
        const td = makeEl('td', 'sp-num-cell ' + cls, '—');
        cells[k] = td;
        tr.appendChild(td);
      });
      const tdEye = makeEl('td', 'sp-eye-cell');
      const areaBtn = makeEl('button', 'sp-eye' + (set.showArea !== false ? ' on' : ''));
      areaBtn.type = 'button';
      areaBtn.innerHTML = AREA_SVG;
      areaBtn.title = set.showArea !== false ? 'Скрыть область' : 'Показать область';
      areaBtn.addEventListener('click', () => {
        recordSetsHistory();
        set.showArea = set.showArea === false;
        if (!set.showArea && selectedSetSel && selectedSetSel.setId === set.id) selectedSetSel = null;
        bumpSets();
        setsChanged();
      });
      tdEye.appendChild(areaBtn);
      tr.appendChild(tdEye);
      const tdPl = makeEl('td', 'sp-eye-cell');
      const plBtn = makeEl('button', 'sp-eye' + (set.showPlane !== false ? ' on' : ''));
      plBtn.type = 'button';
      plBtn.innerHTML = PLANE_SVG;
      plBtn.title = set.showPlane !== false ? 'Скрыть среднюю плоскость' : 'Показать среднюю плоскость';
      plBtn.addEventListener('click', () => { recordSetsHistory(); set.showPlane = set.showPlane === false; renderSetsPanel(); render(); });
      tdPl.appendChild(plBtn);
      tr.appendChild(tdPl);
      const tdDel = document.createElement('td');
      const del = makeEl('button', 'sp-icon', '×');
      del.type = 'button';
      del.title = 'Удалить систему';
      del.addEventListener('click', () => deleteSet(set.id));
      tdDel.appendChild(del);
      tr.appendChild(tdDel);
      tr.addEventListener('click', (ev) => {
        if (ev.target.closest('input,button')) return;
        selectedSetSel = { setId: set.id, winIdx: 0 };
        renderSetsPanel();
        render();
      });
      setsStatCells.rows.push(cells);
      tbody.appendChild(tr);
    });
    const out = makeEl('tr', 'sp-out');
    out.appendChild(makeEl('td', ''));
    const lbl = makeEl('td', 'sp-muted', 'Вне систем');
    lbl.colSpan = 3;
    out.appendChild(lbl);
    const on = makeEl('td', 'sp-num-cell', '—');
    const op = makeEl('td', 'sp-num-cell', '—');
    out.appendChild(on); out.appendChild(op);
    for (let i = 0; i < 4; i++) out.appendChild(makeEl('td', ''));
    setsStatCells.outside = { n: on, pct: op };
    tbody.appendChild(out);
    const tot = makeEl('tr', 'sp-out sp-total');
    tot.appendChild(makeEl('td', ''));
    const tl = makeEl('td', '', 'Итого');
    tl.colSpan = 3;
    tot.appendChild(tl);
    const tn = makeEl('td', 'sp-num-cell', '—');
    const tp = makeEl('td', 'sp-num-cell', '—');
    tot.appendChild(tn); tot.appendChild(tp);
    for (let i = 0; i < 4; i++) tot.appendChild(makeEl('td', ''));
    setsStatCells.total = { n: tn, pct: tp };
    tbody.appendChild(tot);
    table.appendChild(tbody);
    setsPanelEl.appendChild(table);
  }

  const planesBox = makeEl('div', 'sp-planes');
  const ph = makeEl('div', 'sp-sub');
  ph.appendChild(makeEl('span', '', 'Плоскости'));
  const addPlane = makeEl('button', 'sp-icon sp-add', '+');
  addPlane.type = 'button';
  addPlane.title = 'Добавить плоскость и ввести Dip / Dip Direction';
  addPlane.addEventListener('click', () => { recordSetsHistory(); addUserPlane({ dip: 60, dipDir: 0 }); setsChanged(); });
  ph.appendChild(addPlane);
  planesBox.appendChild(ph);
  if (userPlanes.length){
    const table = makeEl('table', 'sp-table sp-ptable');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['', 'Название', 'Dip', 'DipDir', ''].forEach(txt => hr.appendChild(makeEl('th', '', txt)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    userPlanes.forEach(pl => {
      const tr = document.createElement('tr');
      const td0 = document.createElement('td');
      const color = document.createElement('input');
      color.type = 'color';
      color.className = 'sp-color';
      color.value = pl.color;
      trackFieldHistory(color);
      color.addEventListener('input', () => { pl.color = color.value; render(); });
      td0.appendChild(color);
      const td1 = document.createElement('td');
      const name = document.createElement('input');
      name.type = 'text';
      name.className = 'sp-name';
      name.value = pl.name;
      name.maxLength = 30;
      name.addEventListener('input', () => { pl.name = name.value; render(); });
      trackFieldHistory(name);
      td1.appendChild(name);
      const mk = (key) => {
        const td = document.createElement('td');
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.inputMode = 'decimal';
        inp.className = 'sp-angle';
        inp.value = fmtAngle(pl[key]);
        inp.title = key === 'dip' ? 'Dip, °' : 'Dip Direction, °';
        let snap = null;
        inp.addEventListener('focus', () => { snap = setsHistorySnapshot(); });
        inp.addEventListener('change', () => {
          if (snap) recordSetsHistory(snap);
          const val = Number(String(inp.value).replace(',', '.'));
          if (Number.isFinite(val)) pl[key] = key === 'dip' ? clamp(val, 0, 90) : wrap360(val);
          inp.value = fmtAngle(pl[key]);
          render();
        });
        td.appendChild(inp);
        return td;
      };
      const td4 = document.createElement('td');
      const del = makeEl('button', 'sp-icon', '×');
      del.type = 'button';
      del.title = 'Удалить плоскость';
      del.addEventListener('click', () => { recordSetsHistory(); userPlanes = userPlanes.filter(p => p !== pl); setsChanged(); });
      td4.appendChild(del);
      tr.appendChild(td0); tr.appendChild(td1); tr.appendChild(mk('dip')); tr.appendChild(mk('dipDir')); tr.appendChild(td4);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    planesBox.appendChild(table);
  }
  setsPanelEl.appendChild(planesBox);

  if (lastSetsStats) updateSetsStats(lastSetsStats);
}

function updateSetsStats(stats){
  lastSetsStats = stats;
  if (!setsStatCells || (typeof isPassive === 'function' && isPassive())) return;
  stats.sets.forEach((st, i) => {
    const c = setsStatCells.rows[i];
    if (!c) return;
    const m = st.mean;
    c.dip.textContent = m ? fmtAngle(m.plane.dip) : '—';
    c.dd.textContent = m ? fmtAngle(m.plane.dipDir) : '—';
    c.n.textContent = String(st.n);
    c.pct.textContent = stats.total ? String(Math.round(st.n / stats.total * 100)) : '—';
    c.k.textContent = m && m.K ? String(Math.round(m.K)) : '—';
  });
  if (setsStatCells.total){
    setsStatCells.total.n.textContent = String(stats.total);
    setsStatCells.total.pct.textContent = stats.total ? '100' : '—';
  }
  if (setsStatCells.outside){
    setsStatCells.outside.n.textContent = String(stats.outside);
    setsStatCells.outside.pct.textContent = stats.total ? String(Math.round(stats.outside / stats.total * 100)) : '—';
  }
}
function setsStateForProject(){
  return {
    on: setsModeOn,
    colorBy: legend.key === 'set',
    autoRadius: setsAutoRadius,
    sets: fractureSets.map(s => ({ name: s.name, color: s.color, showPlane: s.showPlane !== false, showArea: s.showArea !== false, windows: s.windows })),
    planes: userPlanes.map(p => ({ name: p.name, color: p.color, dip: p.dip, dipDir: p.dipDir }))
  };
}
function restoreSetsState(st){
  const okPlane = p => p && Number.isFinite(Number(p.dip)) && Number.isFinite(Number(p.dipDir));
  const fixWin = w => {
    if (!w) return null;
    if (w.type === 'cone' && okPlane(w.center) && Number.isFinite(Number(w.radius)))
      return { type: 'cone', center: { dip: Number(w.center.dip), dipDir: Number(w.center.dipDir) }, radius: clamp(Number(w.radius), 0.5, 80) };
    if (w.type === 'trap'){
      const tr = (w.a && w.b) ? (okPlane(w.a) && okPlane(w.b) ? normalizeTrap(w) : null) : normalizeTrap(w);
      return tr && [tr.dipMin, tr.dipMax, tr.ddStart, tr.ddSpan].every(Number.isFinite) ? tr : null;
    }
    if (w.type === 'poly' && Array.isArray(w.pts) && w.pts.length >= 3 && w.pts.every(okPlane))
      return { type: 'poly', pts: w.pts.map(p => ({ dip: clamp(Number(p.dip), 0, 180), dipDir: wrap360(Number(p.dipDir)) })) };
    return null;
  };
  const color = (c, fb) => /^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : fb;
  fractureSets = [];
  userPlanes = [];
  setSuggestions = [];
  selectedSetSel = null;
  if (st && Array.isArray(st.sets)){
    st.sets.forEach(s => {
      const windows = (s.windows || []).map(fixWin).filter(Boolean);
      if (!windows.length) return;
      fractureSets.push({ id: setsNextId++, name: String(s.name || nextSetName()).slice(0, 24),
        color: color(s.color, nextSetColor()), showPlane: s.showPlane !== false, showArea: s.showArea !== false && s.visible !== false, windows });
    });
  }
  if (st && Array.isArray(st.planes)){
    st.planes.filter(okPlane).forEach(p => userPlanes.push({ id: setsNextId++,
      name: String(p.name || '').slice(0, 30), color: color(p.color, PLANE_PALETTE[0]),
      dip: clamp(Number(p.dip), 0, 90), dipDir: wrap360(Number(p.dipDir)) }));
  }
  if (st && Number.isFinite(Number(st.autoRadius))) setsAutoRadius = clamp(Math.round(Number(st.autoRadius)), 3, 40);
  setsUndo = [];
  setsRedo = [];
  bumpSets();
  setsModeOn = !(st && st.on === false);
  renderSetsPanel();
}

const setsTipEl = document.createElement('div');
setsTipEl.className = 'sets-tip';
document.body.appendChild(setsTipEl);
setsPanelEl.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tip]');
  if (!el){ setsTipEl.classList.remove('visible'); return; }
  setsTipEl.textContent = el.getAttribute('data-tip');
  if (setsTipEl.ownerDocument !== el.ownerDocument) el.ownerDocument.body.appendChild(setsTipEl);
  setsTipEl.classList.add('visible');
  const r = el.getBoundingClientRect();
  const w = setsTipEl.offsetWidth, h = setsTipEl.offsetHeight;
  let left = Math.min(r.right - w, winOf(el).innerWidth - w - 6);
  left = Math.max(6, left);
  let top = r.bottom + 6;
  if (top + h > winOf(el).innerHeight - 6) top = r.top - h - 6;
  setsTipEl.style.left = left + 'px';
  setsTipEl.style.top = top + 'px';
});
setsPanelEl.addEventListener('mouseleave', () => setsTipEl.classList.remove('visible'));

function setsLegendRows(subset){
  if (!setsModeOn) return [];
  const stats = computeSetStats(subset);
  const rows = fractureSets.map((s, i) => ({ s, i })).map(({ s, i }) => {
    const m = stats.sets[i].mean;
    return { color: s.color, kind: 'set', name: s.name,
      dip: m ? fmtAngle(m.plane.dip) + '°' : '—', dd: m ? fmtAngle(m.plane.dipDir) + '°' : '—', n: String(stats.sets[i].n) };
  });
  userPlanes.forEach(p => rows.push({ color: p.color, kind: 'plane', name: p.name,
    dip: fmtAngle(p.dip) + '°', dd: fmtAngle(p.dipDir) + '°', n: '' }));
  return rows;
}

function drawSetsLegendBox(ctx2, anchor, scale, subset){
  const rows = setsLegendRows(subset);
  if (!rows.length) return anchor.top || 0;
  const font = Math.round(16 * scale);
  const rowH = Math.round(25 * scale);
  const sw = Math.round(13 * scale);
  const pad = 12 * scale, gapName = 8 * scale, gapCol = 14 * scale;
  ctx2.save();
  const bold = '600 ' + font + 'px ' + canvasFontFamily(), normal = font + 'px ' + canvasFontFamily();
  const title = 'Системы трещин';
  const heads = ['Dip', 'Dip Dir', 'n'];
  ctx2.font = bold;
  const titleW = ctx2.measureText(title).width;
  const nameW = Math.max(...rows.map(r => ctx2.measureText(r.name).width));
  ctx2.font = normal;
  const colW = [
    Math.max(ctx2.measureText(heads[0]).width, ...rows.map(r => ctx2.measureText(r.dip).width)),
    Math.max(ctx2.measureText(heads[1]).width, ...rows.map(r => ctx2.measureText(r.dd).width)),
    Math.max(ctx2.measureText(heads[2]).width, ...rows.map(r => ctx2.measureText(r.n).width))
  ];
  const firstW = Math.max(titleW, sw + gapName + nameW);
  const boxW = pad + firstW + gapCol + colW[0] + gapCol + colW[1] + gapCol + colW[2] + pad;
  const boxH = rowH * (rows.length + 1) + 12 * scale;
  const x = anchor.right != null ? anchor.right - boxW : anchor.left;
  const y = anchor.top != null ? anchor.top : anchor.bottom - boxH;
  const colRight = [];
  let cx = x + pad + firstW;
  colW.forEach(w => { cx += gapCol + w; colRight.push(cx); });
  ctx2.fillStyle = tcol('rgba(255,255,255,0.92)', 'rgba(30,33,38,0.92)');
  ctx2.strokeStyle = tcol('#d5d8d1', '#3a3e44');
  ctx2.lineWidth = Math.max(1, scale);
  roundRectPath(x, y, boxW, boxH, 8 * scale, ctx2);
  ctx2.fill();
  ctx2.stroke();
  ctx2.textBaseline = 'middle';
  const headY = y + 6 * scale + rowH / 2;
  ctx2.fillStyle = tcol('#6f726d', '#9a9e98');
  ctx2.font = bold;
  ctx2.textAlign = 'left';
  ctx2.fillText(title, x + pad, headY);
  ctx2.font = normal;
  ctx2.textAlign = 'right';
  heads.forEach((h, i) => ctx2.fillText(h, colRight[i], headY));
  rows.forEach((r, i) => {
    const cy = y + 6 * scale + rowH * (i + 1) + rowH / 2;
    const sx = x + pad;
    ctx2.fillStyle = r.color;
    ctx2.strokeStyle = r.color;
    if (r.kind === 'set'){
      ctx2.beginPath();
      ctx2.arc(sx + sw / 2, cy, sw / 2, 0, Math.PI * 2);
      ctx2.fill();
    } else {
      ctx2.lineWidth = 2.5 * scale;
      ctx2.beginPath();
      ctx2.moveTo(sx, cy);
      ctx2.lineTo(sx + sw, cy);
      ctx2.stroke();
    }
    ctx2.textAlign = 'left';
    ctx2.fillStyle = tcol('#1f1f1b', '#e3e5e0');
    ctx2.font = bold;
    ctx2.fillText(r.name, sx + sw + gapName, cy);
    ctx2.font = normal;
    ctx2.fillStyle = tcol('#4a4c48', '#b4b8b2');
    ctx2.textAlign = 'right';
    [r.dip, r.dd, r.n].forEach((v, k) => ctx2.fillText(v, colRight[k], cy));
  });
  ctx2.restore();
  snapshotLegendBoxes.push({ x, y, w: boxW, h: boxH });
  return y + boxH + 12 * scale;
}
