const KIN_DEFAULTS = { show: false, mode: 'planar', slopeSrc: 'manual', slopeDip: 70, slopeDipDir: 180,
  phi: 30, latPlanar: 20, latTopple: 30, wedgeRadius: 20,
  wedgeMinAngle: 20, wedgeMinPairs: 1, wedgeMinShare: 0 };
let kin = { ...KIN_DEFAULTS };
let kinVersion = 0;
let kinCache = { key: '', res: null };
const KIN_MODES = { planar: 'Плоское', wedge: 'Клин', topple: 'Опрокидывание' };

function kinInvalidate(){ kinVersion = nextVer(); kinCache.key = ''; }
function kinSettingsKey(){
  return [kin.show, kin.mode, kin.slopeSrc, kin.slopeDip, kin.slopeDipDir, kin.phi, kin.latPlanar, kin.latTopple, kin.wedgeRadius,
    kin.wedgeMinAngle, kin.wedgeMinPairs, kin.wedgeMinShare,
    slopeOpts.radius, slopeOpts.mode, slopeOpts.minFaceDip, slopeOpts.minFaceShare, slopeOpts.minFaceArea, analysisLayerId].join('|');
}
function kinChanged(){
  kinInvalidate();
  invalidate('kin');
  if (legend.key === 'kin') invalidate('colors');
  render();
  renderKinPanel();
}
function planarCrit(r, s){ return r.dip > kin.phi && r.dip < s.dip && angDiff(r.dipDir, s.dipDir) <= kin.latPlanar; }
function toppleCrit(r, s){ return angDiff(r.dipDir, wrap360(s.dipDir + 180)) <= kin.latTopple && r.dip > 90 - s.dip + kin.phi; }
function wedgeLineCrit(trend, plunge, s){
  if (angDiff(trend, s.dipDir) >= 90) return false;
  if (plunge <= kin.phi) return false;
  const app = rad2deg(Math.atan(Math.tan(deg2rad(s.dip)) * Math.cos(deg2rad(trend - s.dipDir))));
  return plunge < app;
}
function rowSlope(r){
  if (kin.slopeSrc === 'local'){ ensureRowFaces(); return r.face; }
  return { dip: kin.slopeDip, dipDir: kin.slopeDipDir };
}
const KIN_SLOPE_SPREAD_MAX = 20;
function rowsSlopeStats(rows){
  ensureRowFaces();
  let sx = 0, sy = 0, sz = 0, n = 0;
  const vs = [];
  for (const r of rows){
    const f = r.face;
    if (!f) continue;
    const d = deg2rad(f.dip), a = deg2rad(f.dipDir);
    const x = Math.sin(d) * Math.sin(a), y = Math.sin(d) * Math.cos(a), z = Math.cos(d);
    sx += x; sy += y; sz += z; n++;
    vs.push(x, y, z);
  }
  if (!n) return null;
  const len = Math.hypot(sx, sy, sz);
  if (len < 1e-9) return { dip: 0, dipDir: 0, spread: 90, n, coherent: false };
  const mx = sx / len, my = sy / len, mz = sz / len;
  const dev = new Float64Array(n);
  for (let i = 0; i < n; i++) dev[i] = rad2deg(Math.acos(clamp(vs[i * 3] * mx + vs[i * 3 + 1] * my + vs[i * 3 + 2] * mz, -1, 1)));
  dev.sort();
  const spread = dev[Math.min(n - 1, Math.floor(n * 0.8))];
  return { dip: rad2deg(Math.acos(clamp(mz, -1, 1))), dipDir: wrap360(rad2deg(Math.atan2(mx, my))), spread, n, coherent: spread <= KIN_SLOPE_SPREAD_MAX };
}
function subsetSlope(stats){
  if (kin.slopeSrc !== 'local') return { dip: kin.slopeDip, dipDir: kin.slopeDipDir, manual: true };
  const st = stats === undefined ? rowsSlopeStats(getSubset()) : stats;
  return st && st.coherent ? { dip: st.dip, dipDir: st.dipDir, manual: false, spread: st.spread } : null;
}
function pairSlope(si, sj){
  if (!si) return sj;
  if (!sj) return si;
  const a = poleVector3D(si.dipDir, si.dip), b = poleVector3D(sj.dipDir, sj.dip);
  const v = normalizeVec({ n: a.n + b.n, e: a.e + b.e, d: a.d + b.d });
  return vecToPlane(v);
}

let wedgeCache = { key: '', res: null };
const WEDGE_MAX_LINES = 6000;
const WEDGE_PAIR_BUDGET = 3e6;
function pairHash(ka, kb){
  const a = Math.min(ka, kb) >>> 0, b = Math.max(ka, kb) >>> 0;
  let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul((b + 0x632BE5AB) | 0, 0xC2B2AE35);
  h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function forEachWedgePair(rows, R, visit){
  const n = rows.length, R2 = R * R;
  const neighbors = new Uint32Array(n);
  if (n < 2) return { R, neighbors, total: 0, rate: 1, parallel: 0 };
  let x0 = Infinity, y0 = Infinity, z0 = Infinity;
  for (const r of rows){ if (r.x < x0) x0 = r.x; if (r.y < y0) y0 = r.y; if (r.z < z0) z0 = r.z; }
  const cx = new Int32Array(n), cy = new Int32Array(n), cz = new Int32Array(n);
  const grid = new Map();
  const K = (gx, gy, gz) => (gx * 4096 + gy) * 4096 + gz;
  for (let i = 0; i < n; i++){
    const r = rows[i];
    cx[i] = Math.floor((r.x - x0) / R); cy[i] = Math.floor((r.y - y0) / R); cz[i] = Math.floor((r.z - z0) / R);
    const k = K(cx[i], cy[i], cz[i]);
    let a = grid.get(k); if (!a){ a = []; grid.set(k, a); } a.push(i);
  }
  const each = fn => {
    for (let i = 0; i < n; i++){
      const a = rows[i];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++){
        const arr = grid.get(K(cx[i] + dx, cy[i] + dy, cz[i] + dz));
        if (!arr) continue;
        for (const j of arr){
          if (j <= i) continue;
          const b = rows[j];
          const ddx = a.x - b.x, ddy = a.y - b.y, ddz = a.z - b.z;
          if (ddx * ddx + ddy * ddy + ddz * ddz > R2) continue;
          fn(i, j, a, b);
        }
      }
    }
  };
  let total = 0;
  if (n * (n - 1) / 2 > WEDGE_PAIR_BUDGET) each(() => { total++; });
  const rate = total > WEDGE_PAIR_BUDGET ? WEDGE_PAIR_BUDGET / total : 1;
  const maxDot = Math.cos(deg2rad(clamp(Number(kin.wedgeMinAngle) || 0, 0, 89)));
  let parallel = 0, seen = 0;
  each((i, j, a, b) => {
    neighbors[i]++; neighbors[j]++; seen++;
    if (rate < 1 && pairHash(a.key, b.key) >= rate) return;
    const p = a.pole, q = b.pole;
    if (Math.abs(p.n * q.n + p.e * q.e + p.d * q.d) > maxDot){ parallel++; return; }
    const c = cross3(p, q);
    if (Math.hypot(c.n, c.e, c.d) < 1e-6){ parallel++; return; }
    visit(i, j, vecToTrendPlunge(c));
  });
  return { R, neighbors, total: total || seen, rate, parallel };
}
function makeLineSample(max){
  const hs = new Float64Array(max), tr = new Float32Array(max), pl = new Float32Array(max);
  let size = 0;
  const swap = (i, j) => { let t = hs[i]; hs[i] = hs[j]; hs[j] = t; t = tr[i]; tr[i] = tr[j]; tr[j] = t; t = pl[i]; pl[i] = pl[j]; pl[j] = t; };
  const down = i => { for (;;){ const l = 2 * i + 1, r = l + 1; let m = i; if (l < size && hs[l] > hs[m]) m = l; if (r < size && hs[r] > hs[m]) m = r; if (m === i) return; swap(i, m); i = m; } };
  return {
    offer(h, tp){
      if (size < max){
        let i = size++; hs[i] = h; tr[i] = tp.trend; pl[i] = tp.plunge;
        while (i > 0){ const pa = (i - 1) >> 1; if (hs[pa] >= hs[i]) break; swap(i, pa); i = pa; }
      } else if (h < hs[0]){ hs[0] = h; tr[0] = tp.trend; pl[0] = tp.plunge; down(0); }
    },
    lines(){ const ord = Array.from({ length: size }, (_, i) => i).sort((x, y) => hs[x] - hs[y]); return ord.map(i => ({ trend: tr[i], plunge: pl[i] })); }
  };
}
function computeWedgePairs(subset, s0){
  const R = Math.max(0.5, Number(kin.wedgeRadius) || 20);
  const n = subset.length;
  const local = kin.slopeSrc === 'local';
  if (local) ensureRowFaces();
  const critCount = new Uint32Array(n), pairCount = new Uint32Array(n);
  let pairs = 0, critPairs = 0, noSlopePairs = 0;
  const sample = makeLineSample(WEDGE_MAX_LINES);
  const info = forEachWedgePair(subset, R, (i, j, tp) => {
    const a = subset[i], b = subset[j];
    const sl = local ? pairSlope(a.face, b.face) : s0;
    if (!sl){ noSlopePairs++; return; }
    pairs++; pairCount[i]++; pairCount[j]++;
    if (wedgeLineCrit(tp.trend, tp.plunge, sl)){
      critPairs++; critCount[i]++; critCount[j]++;
      sample.offer(pairHash(a.key, b.key), tp);
    }
  });
  return { R, pairs, critPairs, noSlopePairs, critCount, pairCount, partners: info.neighbors, lines: sample.lines(),
    rate: info.rate, totalPairs: info.total, parallel: info.parallel };
}
function wedgePointCrit(crit, pairsN){
  if (!pairsN || crit < Math.max(1, Number(kin.wedgeMinPairs) || 1)) return false;
  return crit / pairsN * 100 >= (Number(kin.wedgeMinShare) || 0);
}

function kinCompute(){
  const subset = getSubset();
  const key = subsetCache.key + '|' + kinSettingsKey() + '|' + setsVersion + '|' + facesVersion;
  if (kinCache.key === key) return kinCache.res;
  const slopeStats = kin.slopeSrc === 'local' ? rowsSlopeStats(subset) : null;
  const s0 = subsetSlope(slopeStats);
  const res = { total: subset.length, crit: 0, noSlope: 0, perSet: fractureSets.map(() => ({ n: 0, crit: 0 })), slope: s0, slopeStats, wedge: null, noSlopeWhy: {} };
  const why = r => { const k = r.faceWhy || 'none'; res.noSlopeWhy[k] = (res.noSlopeWhy[k] || 0) + 1; };
  const critSet = new Set();
  const status = new Map();
  if (kin.mode === 'planar' || kin.mode === 'topple'){
    subset.forEach(r => {
      const s = rowSlope(r);
      const si = fractureSets.length ? setIndexOfRow(r) : -1;
      if (si >= 0) res.perSet[si].n++;
      if (!s){ res.noSlope++; why(r); return; }
      const c = kin.mode === 'planar' ? planarCrit(r, s) : toppleCrit(r, s);
      if (c){ res.crit++; critSet.add(r); if (si >= 0) res.perSet[si].crit++; }
    });
  } else if (s0 || kin.slopeSrc === 'local'){
    const w = computeWedgePairs(subset, s0);
    let noPairs = 0;
    res.wedgeCounts = new Map();
    subset.forEach((r, i) => {
      res.wedgeCounts.set(r, [w.critCount[i], w.pairCount[i], w.partners[i]]);
      const si = fractureSets.length ? setIndexOfRow(r) : -1;
      if (si >= 0) res.perSet[si].n++;
      if (kin.slopeSrc === 'local' && !rowSlope(r)){ res.noSlope++; why(r); status.set(r, 'Нет откоса'); return; }
      if (!w.partners[i]){ noPairs++; status.set(r, 'Нет соседей'); return; }
      if (wedgePointCrit(w.critCount[i], w.pairCount[i])){
        res.crit++; critSet.add(r); status.set(r, 'Критично');
        if (si >= 0) res.perSet[si].crit++;
      } else status.set(r, 'Не критично');
    });
    const stats = computeSetStats(subset);
    const setPairs = [];
    const critSets = new Set();
    if (s0){
      for (let i = 0; i < fractureSets.length; i++) for (let j = i + 1; j < fractureSets.length; j++){
        const mi = stats.sets[i].mean, mj = stats.sets[j].mean;
        if (!mi || !mj) continue;
        const c = cross3(mi.vec, mj.vec);
        if (Math.hypot(c.n, c.e, c.d) < 1e-6) continue;
        const tp = vecToTrendPlunge(c);
        const ang = rad2deg(Math.acos(clamp(Math.abs(dot3(mi.vec, mj.vec)), 0, 1)));
        const parallel = ang < (Number(kin.wedgeMinAngle) || 0);
        const crit = !parallel && wedgeLineCrit(tp.trend, tp.plunge, s0);
        setPairs.push({ i, j, trend: tp.trend, plunge: tp.plunge, crit, parallel, vec: normalizeVec(c) });
        if (crit){ critSets.add(i); critSets.add(j); }
      }
    }
    res.wedge = { pairs: w.pairs, critPairs: w.critPairs, radius: w.R, lines: w.lines, noPairs, setPairs, critSets,
      rate: w.rate, totalPairs: w.totalPairs, parallel: w.parallel };
  } else {
    res.noSlope = subset.length;
  }
  res.critSet = critSet;
  res.status = status;
  kinCache = { key, res };
  return res;
}
function noSlopeText(res){
  if (!res.noSlope) return '';
  const parts = Object.entries(res.noSlopeWhy || {}).filter(([k]) => SLOPE_WHY_TEXT[k]).sort((a, b) => b[1] - a[1]).map(([k, n]) => SLOPE_WHY_TEXT[k] + ' — ' + n);
  return 'без откоса: ' + res.noSlope + (parts.length ? ' (' + parts.join(', ') + ')' : '');
}
function kinResultText(res){
  if (!res) return '';
  if (kin.mode === 'wedge'){
    if (!res.wedge) return 'нет откоса';
    const w = res.wedge;
    const base = res.total - res.noSlope - w.noPairs;
    return 'пар ' + fmtNum(w.pairs ? w.critPairs / w.pairs * 100 : 0, 1) + '% (' + w.critPairs + ' из ' + w.pairs + '), точек ' + res.crit + ' из ' + base + ' (' + fmtNum(base ? res.crit / base * 100 : 0, 1) + '%)';
  }
  const base = res.total - res.noSlope;
  return base ? res.crit + ' из ' + base + ' (' + fmtNum(res.crit / base * 100, 1) + '%)' : 'нет откоса';
}
function kinStatusOfRow(r){
  if (!kin.show) return 'Анализ выключен';
  if (kin.mode === 'wedge'){
    const res = kinCompute();
    if (!res || !res.wedge) return 'Нет откоса';
    return res.status.get(r) || 'Вне выборки';
  }
  const s = rowSlope(r);
  if (!s) return 'Нет откоса';
  return (kin.mode === 'planar' ? planarCrit(r, s) : toppleCrit(r, s)) ? 'Критично' : 'Не критично';
}
FIXED_CAT_COLORS.kin['Нет соседей'] = '#e2e5e0';
FIXED_CAT_COLORS.kin['Вне выборки'] = '#eef0ec';

function kinZonePolys(s){
  const polys = [];
  const arc = (plunge, t1, t2, steps) => {
    const out = [];
    for (let i = 0; i <= steps; i++){ const tt = t1 + (t2 - t1) * i / steps; out.push(lineVector(plunge, tt)); }
    return out;
  };
  if (kin.mode === 'planar'){
    if (s.dip <= kin.phi) return polys;
    const c = s.dipDir + 180;
    const t1 = c - kin.latPlanar, t2 = c + kin.latPlanar;
    polys.push(arc(90 - kin.phi, t1, t2, 40).concat(arc(90 - s.dip, t2, t1, 40)));
  } else if (kin.mode === 'topple'){
    const pl = s.dip - kin.phi;
    if (pl <= 0) return polys;
    const t1 = s.dipDir - kin.latTopple, t2 = s.dipDir + kin.latTopple;
    polys.push(arc(pl, t1, t2, 40).concat(arc(0, t2, t1, 40)));
  } else {
    const r = Math.tan(deg2rad(kin.phi)) / Math.tan(deg2rad(s.dip));
    if (r >= 1) return polys;
    const half = rad2deg(Math.acos(r));
    const t1 = s.dipDir - half, t2 = s.dipDir + half;
    const steps = 60;
    const inner = [];
    for (let i = steps; i >= 0; i--){
      const tt = t1 + (t2 - t1) * i / steps;
      const app = rad2deg(Math.atan(Math.tan(deg2rad(s.dip)) * Math.cos(deg2rad(tt - s.dipDir))));
      inner.push(lineVector(Math.max(kin.phi, app), tt));
    }
    polys.push(arc(kin.phi, t1, t2, steps).concat(inner));
  }
  return polys;
}
function drawKinZones(cx, cy, R){
  if (!kin.show) return;
  const res = kinCompute();
  const s = res && res.slope;
  if (!s) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
  kinZonePolys(s).forEach(vecs => {
    ctx.beginPath();
    vecs.forEach((v, i) => {
      const p = projectDownDir(v.n, v.e, v.d);
      const x = cx + p.x * R, y = cy + p.y * R;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(214,40,40,0.15)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(179,38,30,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  ctx.restore();
}
function drawKinOverlay(cx, cy, R){
  if (!kin.show) return;
  const res = kinCompute();
  if (!res) return;
  const s = res.slope;
  if (!s && !res.slopeStats) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R + 2, 0, Math.PI * 2); ctx.clip();
  const lines = s ? greatCirclePolylines(poleVector3D(s.dipDir, s.dip), 180) : [];
  if (s){
    ctx.strokeStyle = tcol('rgba(255,255,255,0.9)', 'rgba(24,26,30,0.9)'); ctx.lineWidth = 6;
    strokeUnitLines(lines, cx, cy, R, false);
    ctx.strokeStyle = tcol('#7a1f17', '#e0705f'); ctx.lineWidth = 3;
    strokeUnitLines(lines, cx, cy, R, false);
  }
  const fr = kin.mode === 'wedge' ? projRadiusForAngle(90 - kin.phi) : (kin.mode === 'planar' ? projRadiusForAngle(kin.phi) : null);
  if (fr){
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(122,31,23,0.75)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(cx, cy, fr * R, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  let mid = null;
  lines.forEach(l => l.forEach(q => { const rr = Math.hypot(q.x, q.y); if (!mid || rr < mid.rr) mid = { x: q.x, y: q.y, rr }; }));
  if (mid) drawTextHalo('Откос ' + fmtAngle(s.dip) + '/' + fmtAngle(s.dipDir) + (s.manual ? '' : ' (ср. у точек)'), cx + mid.x * R, cy + mid.y * R + 22, '#7a1f17', '700 20px ' + canvasFontFamily());
  if (kin.mode === 'wedge' && res.wedge){
    const L = res.wedge.lines;
    if (L.length){
      const many = L.length > 2000;
      const sz = many ? 3 : 4.5;
      ctx.strokeStyle = 'rgba(179,38,30,0.8)'; ctx.lineWidth = many ? 1.1 : 1.6;
      ctx.beginPath();
      L.forEach(tp => {
        const v = lineVector(tp.plunge, tp.trend);
        const q = projectDownDir(v.n, v.e, v.d);
        const x = cx + q.x * R, y = cy + q.y * R;
        ctx.moveTo(x - sz, y - sz); ctx.lineTo(x + sz, y + sz);
        ctx.moveTo(x - sz, y + sz); ctx.lineTo(x + sz, y - sz);
      });
      ctx.stroke();
    }
    res.wedge.setPairs.forEach(sp => {
      const p = projectDownDir(sp.vec.d >= 0 ? sp.vec.n : -sp.vec.n, sp.vec.d >= 0 ? sp.vec.e : -sp.vec.e, Math.abs(sp.vec.d));
      const x = cx + p.x * R, y = cy + p.y * R;
      ctx.beginPath();
      ctx.moveTo(x, y - 10); ctx.lineTo(x + 9, y + 7); ctx.lineTo(x - 9, y + 7); ctx.closePath();
      ctx.fillStyle = sp.crit ? '#d62828' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = sp.crit ? '#7a1f17' : '#333'; ctx.stroke();
      drawTextHalo(fractureSets[sp.i].name + '×' + fractureSets[sp.j].name, x, y - 22, sp.crit ? '#b3261e' : '#333', '600 17px ' + canvasFontFamily());
    });
  }
  ctx.restore();
  const w = kin.mode === 'wedge' && res.wedge;
  if (w && w.lines.length < w.critPairs){
    ctx.save();
    ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    drawTextHalo('× — ' + w.lines.length.toLocaleString(numLoc()) + ' из ' + w.critPairs.toLocaleString(numLoc()) + ' крит. пересечений', cx + R, cy + R + 8, '#7a1f17', '600 17px ' + canvasFontFamily());
    ctx.restore();
  }
}
function kinDimRows(){ return null; }

function renderKinPanel(){
  const host = document.getElementById('anKin');
  if (!host || host.hidden || (typeof isPassive === 'function' && isPassive())) return;
  const focus = document.activeElement && host.contains(document.activeElement) ? document.activeElement.id : null;
  host.innerHTML = '';
  const sec1 = makeEl('div', 'an-section');
  const r1 = makeEl('div', 'an-row');
  const showLbl = makeEl('label');
  const showCb = document.createElement('input');
  showCb.type = 'checkbox'; showCb.checked = kin.show;
  showCb.addEventListener('change', () => {
    kin.show = showCb.checked;
    if (kin.show && (!legend.key || (legend.key === 'group' && !groups.length))) setLegendField('kin');
    if (!kin.show && legend.key === 'kin' && !kinShownAnywhere()) setLegendField('group');
    if (!kin.show && hazard.on) setHazardOn(false);
    kinChanged();
  });
  showLbl.appendChild(showCb); showLbl.appendChild(makeEl('b', '', 'Кинематический анализ'));
  r1.appendChild(showLbl);
  sec1.appendChild(r1);
  const seg = makeEl('div', 'an-seg');
  Object.entries(KIN_MODES).forEach(([k, label]) => {
    const b = makeEl('button', kin.mode === k ? 'active' : '', label);
    b.type = 'button';
    b.addEventListener('click', () => { kin.mode = k; kinChanged(); });
    seg.appendChild(b);
  });
  sec1.appendChild(seg);
  host.appendChild(sec1);

  const sec2 = makeEl('div', 'an-section');
  sec2.appendChild(makeEl('div', 'an-title', 'Откос'));
  const src = makeEl('div', 'an-row');
  [['manual', 'Задать вручную'], ['local', 'По поверхности у каждой точки']].forEach(([k, label]) => {
    const l = makeEl('label');
    const rb = document.createElement('input');
    rb.type = 'radio'; rb.name = 'kinSrc'; rb.checked = kin.slopeSrc === k;
    rb.addEventListener('change', () => { kin.slopeSrc = k; kinChanged(); });
    l.appendChild(rb); l.appendChild(makeEl('span', '', label));
    src.appendChild(l);
  });
  sec2.appendChild(src);
  const num = (id, val, min, max, onSet) => {
    const inp = document.createElement('input');
    inp.type = 'text'; inp.inputMode = 'decimal'; inp.className = 'an-num'; inp.id = id;
    inp.value = String(val);
    inp.addEventListener('change', () => {
      const v = Number(String(inp.value).replace(',', '.'));
      if (Number.isFinite(v)) onSet(clamp(v, min, max));
      kinChanged();
    });
    return inp;
  };
  if (kin.slopeSrc === 'manual'){
    const g = makeEl('div', 'an-grid');
    g.appendChild(makeEl('span', '', 'Dip'));
    g.appendChild(num('kinSlopeDip', fmtAngle(kin.slopeDip), 1, 90, v => { kin.slopeDip = v; }));
    g.appendChild(makeEl('span', '', 'Dip Dir'));
    g.appendChild(num('kinSlopeDd', fmtAngle(kin.slopeDipDir), 0, 360, v => { kin.slopeDipDir = wrap360(v); }));
    sec2.appendChild(g);
    const row = makeEl('div', 'an-row');
    const take = makeEl('button', 'an-btn', 'Взять с поверхности по выборке');
    take.type = 'button';
    take.disabled = !analysisLayer() || !getSubset().length;
    take.title = analysisLayer() ? 'Средний откос у точек выборки (если они на одном борту)' : 'Рельеф не назначен — загрузите каркас и назначьте его рельефом в «Данных»';
    take.addEventListener('click', () => {
      const s = rowsSlopeStats(getSubset());
      if (!s){ showToast('У точек выборки нет граней поверхности анализа в заданном радиусе', 'warn'); return; }
      if (!s.coherent){ showToast('Откосы у точек выборки смотрят в разные стороны (80 % в пределах ' + fmtAngle(s.spread) + '° от среднего) — выделите один борт или уступ', 'warn', 6000); return; }
      kin.slopeDip = Math.round(s.dip); kin.slopeDipDir = Math.round(s.dipDir);
      kinChanged();
    });
    row.appendChild(take);
    sec2.appendChild(row);
  }
  const L = analysisLayer();
  const surfRow = makeEl('div', 'an-note');
  surfRow.textContent = L ? 'Рельеф (поверхность анализа): ' + surfaceLayerTitle(L) : 'Рельеф не назначен — назначьте каркас рельефом в «Данных»';
  sec2.appendChild(surfRow);
  if (L){
    const g2 = makeEl('div', 'an-grid');
    g2.appendChild(makeEl('span', '', 'Радиус, м'));
    g2.appendChild(num('kinRadius', slopeOpts.radius, 2, 200, v => { slopeOpts.radius = v; }));
    g2.appendChild(makeEl('span', '', 'Грань от, °'));
    g2.appendChild(num('kinMinFace', slopeOpts.minFaceDip, 5, 85, v => { slopeOpts.minFaceDip = v; }));
    if (slopeOpts.mode === 'bench'){
      const ls = makeEl('span', '', 'Граней ≥, %');
      ls.title = 'Откос у точки берётся, только если крутые грани занимают не меньше этой доли рельефа в радиусе';
      g2.appendChild(ls);
      g2.appendChild(num('kinMinShare', slopeOpts.minFaceShare ?? 0, 0, 100, v => { slopeOpts.minFaceShare = v; }));
      const la = makeEl('span', '', 'и ≥, м²');
      la.title = '…и их площадь не меньше этой: один крутой треугольник на уступчике в пару метров откосом не считается';
      g2.appendChild(la);
      g2.appendChild(num('kinMinArea', slopeOpts.minFaceArea ?? 0, 0, 100000, v => { slopeOpts.minFaceArea = v; }));
    }
    sec2.appendChild(g2);
    const segm = makeEl('div', 'an-seg');
    [['bench', 'Грань уступа'], ['overall', 'Генеральный угол']].forEach(([k, label]) => {
      const b = makeEl('button', slopeOpts.mode === k ? 'active' : '', label);
      b.type = 'button';
      b.title = k === 'bench' ? 'Только крутые треугольники (грани уступов)' : 'Все треугольники в радиусе, с бермами';
      b.addEventListener('click', () => { slopeOpts.mode = k; kinChanged(); });
      segm.appendChild(b);
    });
    sec2.appendChild(segm);
  }
  host.appendChild(sec2);

  const sec3 = makeEl('div', 'an-section');
  sec3.appendChild(makeEl('div', 'an-title', 'Параметры'));
  const g3 = makeEl('div', 'an-grid');
  g3.appendChild(makeEl('span', '', 'Угол трения φ'));
  g3.appendChild(num('kinPhi', kin.phi, 0, 89, v => { kin.phi = v; }));
  if (kin.mode === 'planar'){
    g3.appendChild(makeEl('span', '', 'Боковой предел'));
    g3.appendChild(num('kinLatP', kin.latPlanar, 0, 90, v => { kin.latPlanar = v; }));
  } else if (kin.mode === 'topple'){
    g3.appendChild(makeEl('span', '', 'Боковой предел'));
    g3.appendChild(num('kinLatT', kin.latTopple, 0, 90, v => { kin.latTopple = v; }));
  }
  sec3.appendChild(g3);
  if (kin.mode === 'wedge'){
    const gw = makeEl('div', 'an-grid1');
    const row = (id, label, title, val, min, max, set) => {
      const l = makeEl('span', '', label); l.title = title;
      gw.appendChild(l); gw.appendChild(num(id, val, min, max, set));
    };
    row('kinWedgeR', 'Пары: соседи ближе, м', 'Клин образуют соседние трещины: пересечение считается для замеров, стоящих ближе этого расстояния друг к другу (в 3D)',
      kin.wedgeRadius ?? 20, 0.5, 500, v => { kin.wedgeRadius = v; });
    row('kinWedgeMinAng', 'Мин. угол между плоскостями пары, °', 'Пары почти параллельных трещин клина не образуют, а линия их пересечения очень чувствительна к ошибке замера — такие пары не рассматриваются',
      kin.wedgeMinAngle ?? 0, 0, 89, v => { kin.wedgeMinAngle = v; });
    row('kinWedgeMinPairs', 'Точка критична: критичных пар ≥', 'Сколько критичных пар с соседями нужно, чтобы точка считалась критичной',
      kin.wedgeMinPairs ?? 1, 1, 10000, v => { kin.wedgeMinPairs = Math.round(v); });
    row('kinWedgeMinShare', '…и их доля среди пар точки ≥, %', '0 — без порога по доле',
      kin.wedgeMinShare ?? 0, 0, 100, v => { kin.wedgeMinShare = v; });
    sec3.appendChild(gw);
  }
  host.appendChild(sec3);

  const sec4 = makeEl('div', 'an-section');
  sec4.appendChild(makeEl('div', 'an-title', 'Результат по выборке'));
  if (!kin.show){
  } else {
    const res = kinCompute();
    const box = makeEl('div', 'an-result');
    if (kin.mode === 'wedge' && !res.wedge){
      box.appendChild(makeEl('div', 'an-note', 'Нет откоса: задайте его вручную или выберите поверхность анализа.'));
    } else if (kin.mode === 'wedge'){
      const w = res.wedge;
      const base = w ? res.total - res.noSlope - w.noPairs : 0;
      const pct = base ? res.crit / base * 100 : 0;
      const nf = v => v.toLocaleString(numLoc());
      box.appendChild(makeEl('div', 'an-big' + (w.critPairs ? ' crit' : ''), 'Критичных пар: ' + (w.pairs ? fmtNum(w.critPairs / w.pairs * 100, 1) + ' %' : '—')));
      const pn = [nf(w.critPairs) + ' из ' + nf(w.pairs) + ' пересечений с соседями ≤ ' + fmtTrim(w.radius, 1) + ' м'];
      if (w.parallel) pn.push('почти параллельных (< ' + fmtTrim(Number(kin.wedgeMinAngle) || 0, 1) + '°) не рассматривается: ' + nf(w.parallel));
      if (w.rate < 1) pn.push('пар в радиусе ' + nf(w.totalPairs) + ' — посчитана равномерная выборка ' + fmtNum(w.rate * 100, 0) + ' %');
      box.appendChild(makeEl('div', 'an-note', pn.join(' · ')));
      const mp = Math.max(1, Number(kin.wedgeMinPairs) || 1), ms = Number(kin.wedgeMinShare) || 0;
      box.appendChild(makeEl('div', 'an-mid' + (res.crit ? ' crit' : ''), measLabel(res.crit) + ' критично · ' + fmtNum(pct, 1) + ' %'));
      const notes = ['точка критична при ' + (mp === 1 && !ms ? 'хотя бы одной критичной паре' : '≥ ' + mp + ' ' + plural(mp, 'критичной паре', 'критичных парах', 'критичных парах') + (ms ? ' и доле ≥ ' + fmtTrim(ms, 1) + ' %' : ''))];
      if (w.noPairs) notes.push('без соседей в радиусе: ' + w.noPairs);
      if (res.noSlope) notes.push(noSlopeText(res));
      if (w.lines.length < w.critPairs) notes.push('на диаграмме × — ' + nf(w.lines.length) + ' из ' + nf(w.critPairs) + ' (выбор постоянный)');
      box.appendChild(makeEl('div', 'an-note', notes.join(' · ')));
      if (w && w.setPairs.length){
        const tb = makeEl('table', 'an-table');
        tb.innerHTML = '<thead><tr><th>Пара систем</th><th>Пересечение</th><th></th></tr></thead>';
        const body = document.createElement('tbody');
        w.setPairs.forEach(sp => {
          const tr = document.createElement('tr');
          tr.appendChild(makeEl('td', '', fractureSets[sp.i].name + ' × ' + fractureSets[sp.j].name));
          tr.appendChild(makeEl('td', '', fmtAngle(sp.plunge) + '° → ' + fmtAngle(sp.trend) + '°'));
          const td = makeEl('td', sp.crit ? 'crit' : '', sp.crit ? 'клин' : (sp.parallel ? '∥' : '—'));
          if (sp.parallel) td.title = 'Средние плоскости систем почти параллельны (угол меньше ' + fmtTrim(Number(kin.wedgeMinAngle) || 0, 1) + '°) — клина не образуют';
          tr.appendChild(td);
          body.appendChild(tr);
        });
        tb.appendChild(body);
        box.appendChild(tb);
      }
    } else {
      const base = res.total - res.noSlope;
      const pct = base ? res.crit / base * 100 : 0;
      box.appendChild(makeEl('div', 'an-big' + (res.crit ? ' crit' : ''), measLabel(res.crit) + ' критично · ' + fmtNum(pct, 1) + ' %'));
      box.appendChild(makeEl('div', 'an-note', 'из ' + base + ' с откосом' + (res.noSlope ? ' · ' + noSlopeText(res) : '')));
    }
    const st = res.slopeStats;
    if (st){
      const nt = makeEl('div', 'an-note' + (st.coherent ? '' : ' an-warn'));
      nt.textContent = st.coherent
        ? 'Зоны на диаграмме — по среднему откосу у точек ' + fmtAngle(st.dip) + '°/' + fmtAngle(st.dipDir) + '° (80 % откосов в пределах ' + fmtAngle(st.spread) + '° от него).'
        : 'Откосы у точек смотрят в разные стороны: 80 % в пределах ' + fmtAngle(st.spread) + '° от среднего (' + fmtAngle(st.dip) + '°/' + fmtAngle(st.dipDir) + '°). Зоны на диаграмме' + (kin.mode === 'wedge' ? ' и пары систем' : '') + ' по одному откосу не показываются; критичность каждой точки — по её откосу. Чтобы увидеть зоны, выделите один борт или уступ.';
      box.appendChild(nt);
    }
    if (fractureSets.length){
      const tb = makeEl('table', 'an-table');
      tb.innerHTML = '<thead><tr><th>Система</th><th>n</th><th>крит.</th><th>%</th></tr></thead>';
      const body = document.createElement('tbody');
      fractureSets.forEach((s, i) => {
        const ps = res.perSet[i] || { n: 0, crit: 0 };
        const tr = document.createElement('tr');
        tr.appendChild(makeEl('td', '', s.name));
        tr.appendChild(makeEl('td', '', String(ps.n)));
        tr.appendChild(makeEl('td', ps.crit ? 'crit' : '', String(ps.crit)));
        tr.appendChild(makeEl('td', '', ps.n ? fmtNum(ps.crit / ps.n * 100, 0) : '—'));
        body.appendChild(tr);
      });
      tb.appendChild(body);
      box.appendChild(tb);
    }
    sec4.appendChild(box);
    const r4 = makeEl('div', 'an-row');
    const hl = makeEl('label');
    const hlCb = document.createElement('input');
    hlCb.type = 'checkbox'; hlCb.checked = legend.key === 'kin';
    hlCb.addEventListener('change', () => setLegendField(hlCb.checked ? 'kin' : 'group'));
    hl.appendChild(hlCb); hl.appendChild(makeEl('span', '', 'Окрасить точки: критичные — красным'));
    r4.appendChild(hl);
    sec4.appendChild(r4);
  }
  host.appendChild(sec4);
  buildHazardSection(host, num);
  if (focus){ const el = document.getElementById(focus); if (el) el.focus(); }
}

const TERZAGHI_DEFAULT_MIN_ANGLE = 15;
let terzaghiOn = false;
let terzaghiMinAngleDeg = TERZAGHI_DEFAULT_MIN_ANGLE;
let tzMapMode = 'none';
let weightsKey = '';
function terzaghiInvalidate(){ weightsKey = ''; }
function terzaghiActive(){ return terzaghiOn; }
function terzaghiCacheTag(){
  ensureWeights();
  return terzaghiOn ? 'tz|' + weightsKey : 'tz0';
}
function ensureWeights(){
  if (!terzaghiOn){
    if (weightsKey !== 'off'){ allData.forEach(r => { r.w = 1; }); weightsKey = 'off'; }
    return;
  }
  const key = [terzaghiMinAngleDeg, tzMapMode, dataVersion, kin.slopeSrc, kin.slopeDip, kin.slopeDipDir,
    tzMapMode !== 'none' && kin.slopeSrc === 'local' ? facesVersion : '', holes.length].join('|');
  if (key === weightsKey) return;
  if (tzMapMode !== 'none' && kin.slopeSrc === 'local') ensureRowFaces();
  const minSin = Math.sin(deg2rad(terzaghiMinAngleDeg));
  const holeMap = new Map(holes.map(h => [h.id, h]));
  allData.forEach(r => {
    if (r.src === 'hole'){
      const h = holeMap.get(r.hole);
      const a = h ? holeAxisAt(h, r.depth || 0) : null;
      r.w = a ? 1 / Math.max(Math.abs(dot3(r.pole, a)), minSin) : 1;
      return;
    }
    if (tzMapMode === 'none'){ r.w = 1; return; }
    const face = (kin.slopeSrc === 'local' && r.face) ? r.face : { dip: kin.slopeDip, dipDir: kin.slopeDipDir };
    const fp = poleVector3D(face.dipDir, face.dip);
    if (tzMapMode === 'window'){
      const c = cross3(r.pole, fp);
      r.w = 1 / Math.max(Math.hypot(c.n, c.e, c.d), minSin);
    } else {
      const st = deg2rad(face.dipDir - 90);
      r.w = 1 / Math.max(Math.abs(r.pole.n * Math.cos(st) + r.pole.e * Math.sin(st)), minSin);
    }
  });
  weightsKey = ensureWeightsKeyAfterFaces(key);
}
function ensureWeightsKeyAfterFaces(key){
  return [terzaghiMinAngleDeg, tzMapMode, dataVersion, kin.slopeSrc, kin.slopeDip, kin.slopeDipDir,
    tzMapMode !== 'none' && kin.slopeSrc === 'local' ? facesVersion : '', holes.length].join('|') || key;
}
function syncTerzaghiUI(){
  const inp = document.getElementById('terzaghiMinAngle');
  if (!inp) return;
  if (document.activeElement !== inp) inp.value = String(terzaghiMinAngleDeg);
  document.getElementById('tzMapMode').value = tzMapMode;
  renderTzStatus();
}
let tzPopAnchor = null;
function closeTzPop(){
  const pop = document.getElementById('tzPop');
  if (!pop || pop.hidden) return false;
  pop.hidden = true;
  if (tzPopAnchor){ tzPopAnchor.setAttribute('aria-expanded', 'false'); tzPopAnchor = null; }
  return true;
}
function openTzPop(anchor){
  const pop = document.getElementById('tzPop');
  if (!pop) return;
  if (!pop.hidden && tzPopAnchor === anchor){ closeTzPop(); return; }
  closeTzPop();
  headerPops.forEach(h => { if (!h.pop.hidden && !h.pop._float) h.close(); });
  tzPopAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  syncTerzaghiUI();
  pop.hidden = false;
  if (pop._float) return;
  const chip = anchor.closest('.chip-group') || anchor;
  const r = chip.getBoundingClientRect();
  const w = pop.offsetWidth;
  pop.style.left = Math.round(clamp(r.left, 6, winOf(pop).innerWidth - w - 6)) + 'px';
  pop.style.top = Math.round(r.bottom + 6) + 'px';
}
function renderTzStatus(){
  const el = document.getElementById('tzStatus');
  if (!el) return;
  el.innerHTML = '';
  if (!terzaghiOn){
    el.appendChild(makeEl('div', 'tz-note', 'У «' + tabName(liveTabId()) + '» поправка выключена — включите «Терцаги» над диаграммой. У скважин вес считается по оси ствола на глубине замера, у картирования — по откосу. Мин. угол и картирование — общие для всех.'));
    return;
  }
  ensureWeights();
  const list = makeEl('div', 'tz-list');
  holes.forEach(h => {
    const ds = datasets.find(d => d.holeId === h.id);
    if (ds && !ds.visible) return;
    let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
    allData.forEach(r => { if (r.hole === h.id && r.src === 'hole'){ lo = Math.min(lo, r.w); hi = Math.max(hi, r.w); sum += r.w; n++; } });
    if (!n) return;
    const row = makeEl('div', 'tz-line');
    row.appendChild(makeEl('span', 'tz-name', h.name));
    row.appendChild(makeEl('span', '', 'вес ' + fmtNum(lo, 2) + '–' + fmtNum(hi, 2) + ', ср. ' + fmtNum(sum / n, 2)));
    if (h.assumedVertical){
      const w = makeEl('span', 'tz-warn', 'ориентация ствола не задана — принят вертикальным');
      row.appendChild(w);
    } else row.appendChild(makeEl('span', 'tz-ok', h.path && h.path.length > 1 ? 'по инклинометрии' : 'по оси ствола'));
    list.appendChild(row);
  });
  if (!list.children.length) list.appendChild(makeEl('div', 'tz-note', 'Скважин нет — веса только у картирования (если выбран режим ниже).'));
  el.appendChild(list);
  const nMap = allData.filter(r => r.src !== 'hole').length;
  if (nMap) el.appendChild(makeEl('div', 'tz-note', 'Картирование: ' + (tzMapMode === 'none' ? 'без поправки (вес 1)' : (tzMapMode === 'window' ? 'окно на откосе' : 'линия вдоль откоса') + ', откос — из вкладки «Кинематика»')));
  el.appendChild(makeEl('div', 'tz-note', 'Поправка меняет только плотность (контур), а не точки и не n.'));
}
function bindTerzaghiUI(){
  const inp = document.getElementById('terzaghiMinAngle');
  const sel = document.getElementById('tzMapMode');
  const pop = document.getElementById('tzPop');
  const apply = () => { weightsKey = ''; syncTerzaghiUI(); invalidate('filter'); renderAllPanes(); };
  inp.addEventListener('change', () => {
    const v = Number(String(inp.value).replace(',', '.'));
    terzaghiMinAngleDeg = clamp(Number.isFinite(v) && inp.value !== '' ? v : TERZAGHI_DEFAULT_MIN_ANGLE, 1, 60);
    apply();
  });
  sel.addEventListener('change', () => {
    tzMapMode = sel.value;
    if (tzMapMode !== 'none' && kin.slopeSrc === 'manual' && !kin.show)
      showToast('Для картирования ориентация откоса берётся из вкладки «Кинематика» (заданная или по поверхности)', null, 5000);
    apply();
  });
  pop.querySelectorAll('[data-close]').forEach(x => x.addEventListener('click', e => { e.stopPropagation(); closeTzPop(); }));
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop._float && !pop.contains(e.target) && !(tzPopAnchor && tzPopAnchor.contains(e.target))) closeTzPop(); });
  pop.addEventListener('keydown', e => { if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeTzPop(); } });
  const title = pop.querySelector('.hp-title');
  title.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    const r = pop.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    title.setPointerCapture(e.pointerId);
    const move = ev => {
      pop.style.left = Math.round(clamp(ev.clientX - dx, 4, winOf(pop).innerWidth - pop.offsetWidth - 4)) + 'px';
      pop.style.top = Math.round(clamp(ev.clientY - dy, 4, winOf(pop).innerHeight - 40)) + 'px';
      pop._float = true;
      pop.classList.add('floating');
    };
    const up = () => { title.removeEventListener('pointermove', move); title.removeEventListener('pointerup', up); };
    title.addEventListener('pointermove', move);
    title.addEventListener('pointerup', up);
  });
  syncTerzaghiUI();
}
