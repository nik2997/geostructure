let upperHemisphere = false;

function poleVector3D(dipDir, dip){
  const plunge = deg2rad(90 - dip);
  const trend = deg2rad((dipDir + 180) % 360);
  const cosP = Math.cos(plunge);
  return { n: cosP * Math.cos(trend), e: cosP * Math.sin(trend), d: Math.sin(plunge) };
}
function wellAxisVector(dipDeg, dipDirDeg){
  const p = deg2rad(dipDeg);
  const t = deg2rad(dipDirDeg);
  return { n: Math.cos(p) * Math.cos(t), e: Math.cos(p) * Math.sin(t), d: Math.sin(p) };
}
const lineVector = wellAxisVector;

let projEqualArea = false;
let gridKind = 'polar';
let showAzLabels = false;
let showCondCaption = false;
function projR(theta){ return projEqualArea ? Math.SQRT2 * Math.sin(theta / 2) : Math.tan(theta / 2); }
function projTheta(r){ return projEqualArea ? 2 * Math.asin(Math.min(1, r / Math.SQRT2)) : 2 * Math.atan(r); }
function projConditionText(){ return (upperHemisphere ? 'Верхняя' : 'Нижняя') + ' полусфера, ' + (projEqualArea ? 'равноплощадная' : 'равноугольная') + ' проекция'; }
function hemiTag(){ return (upperHemisphere ? 'u' : 'l') + (projEqualArea ? 'A' : 'W'); }
function projectDownDir(n, e, d){
  if (upperHemisphere){ n = -n; e = -e; }
  const horiz = Math.hypot(n, e);
  const plunge = Math.atan2(Math.max(0, d), horiz);
  const r = projR(Math.PI / 2 - plunge);
  const trend = Math.atan2(e, n);
  return { x: r * Math.sin(trend), y: -r * Math.cos(trend) };
}
function projRadiusForAngle(angDeg){ return projR(deg2rad(angDeg)); }

function blindZoneCenterPolylines(axis, steps){
  let ux, uy, uz;
  if (Math.abs(axis.d) < 0.9){ ux = 0; uy = 0; uz = 1; }
  else { ux = 1; uy = 0; uz = 0; }
  let un = uy * axis.d - uz * axis.e;
  let ue = uz * axis.n - ux * axis.d;
  let ud = ux * axis.e - uy * axis.n;
  let len = Math.hypot(un, ue, ud) || 1;
  un /= len; ue /= len; ud /= len;
  const wn = axis.e * ud - axis.d * ue;
  const we = axis.d * un - axis.n * ud;
  const wd = axis.n * ue - axis.e * un;
  const lines = [];
  let current = [];
  let prevSign = 0;
  for (let i = 0; i <= steps; i++){
    const phi = (i / steps) * Math.PI * 2;
    const c = Math.cos(phi), s = Math.sin(phi);
    let n = un * c + wn * s;
    let e = ue * c + we * s;
    let d = ud * c + wd * s;
    const sign = d >= 0 ? 1 : -1;
    if (sign < 0){ n = -n; e = -e; d = -d; }
    if (prevSign !== 0 && sign !== prevSign){
      if (current.length > 1) lines.push(current);
      current = [];
    }
    prevSign = sign;
    current.push(projectDownDir(n, e, d));
  }
  if (current.length > 1) lines.push(current);
  return lines;
}
const greatCirclePolylines = blindZoneCenterPolylines;

function anyPerpendicular(a){
  const ref = Math.abs(a.d) < 0.9 ? { n: 0, e: 0, d: 1 } : { n: 1, e: 0, d: 0 };
  let un = ref.e * a.d - ref.d * a.e;
  let ue = ref.d * a.n - ref.n * a.d;
  let ud = ref.n * a.e - ref.e * a.n;
  const len = Math.hypot(un, ue, ud) || 1;
  return { n: un / len, e: ue / len, d: ud / len };
}

function rotateAroundAxis(v, a, angle){
  const c = Math.cos(angle), s = Math.sin(angle);
  const dot = v.n * a.n + v.e * a.e + v.d * a.d;
  const cx = a.e * v.d - a.d * v.e;
  const cy = a.d * v.n - a.n * v.d;
  const cz = a.n * v.e - a.e * v.n;
  return {
    n: v.n * c + cx * s + a.n * dot * (1 - c),
    e: v.e * c + cy * s + a.e * dot * (1 - c),
    d: v.d * c + cz * s + a.d * dot * (1 - c)
  };
}
function normalizeVec(v){
  const len = Math.hypot(v.n, v.e, v.d) || 1;
  return { n: v.n / len, e: v.e / len, d: v.d / len };
}
function cross3(a, b){
  return { n: a.e * b.d - a.d * b.e, e: a.d * b.n - a.n * b.d, d: a.n * b.e - a.e * b.n };
}
function dot3(a, b){ return a.n * b.n + a.e * b.e + a.d * b.d; }
function negVec(v){ return { n: -v.n, e: -v.e, d: -v.d }; }
function axialAngleDeg(a, b){ return rad2deg(Math.acos(clamp(Math.abs(dot3(a, b)), 0, 1))); }

function vecToPlane(v){
  let { n, e, d } = v;
  if (d < 0){ n = -n; e = -e; d = -d; }
  const plunge = Math.asin(clamp(d, -1, 1));
  const trend = Math.atan2(e, n);
  return { dip: 90 - rad2deg(plunge), dipDir: wrap360(rad2deg(trend) + 180) };
}
function vecToExtPlane(v){
  const plunge = Math.asin(clamp(v.d, -1, 1));
  const trend = Math.atan2(v.e, v.n);
  return { dip: 90 - rad2deg(plunge), dipDir: wrap360(rad2deg(trend) + 180) };
}
function extPlaneVec(pl){
  const plunge = deg2rad(90 - pl.dip);
  const trend = deg2rad(pl.dipDir + 180);
  const c = Math.cos(plunge);
  return { n: c * Math.cos(trend), e: c * Math.sin(trend), d: Math.sin(plunge) };
}
function planeVec(pl){ return poleVector3D(pl.dipDir, pl.dip); }
function vecToTrendPlunge(v){
  let { n, e, d } = v;
  if (d < 0){ n = -n; e = -e; d = -d; }
  const len = Math.hypot(n, e, d) || 1;
  return { trend: wrap360(rad2deg(Math.atan2(e, n))), plunge: rad2deg(Math.asin(clamp(d / len, -1, 1))) };
}
function nearerExt(v, ref){
  const r = extPlaneVec(ref);
  return vecToExtPlane(dot3(v, r) >= 0 ? v : negVec(v));
}
function unitToVec(x, y, clampToCircle = true){
  let rr = Math.hypot(x, y);
  if (clampToCircle && rr > 1){ x /= rr; y /= rr; rr = 1; }
  const plunge = Math.PI / 2 - projTheta(rr);
  let trend = Math.atan2(x, -y);
  if (upperHemisphere) trend += Math.PI;
  const c = Math.cos(plunge);
  return { n: c * Math.cos(trend), e: c * Math.sin(trend), d: Math.sin(plunge) };
}
function pointInPoly(x, y, pts){
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++){
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function perpBasis(c){
  const ref = Math.abs(c.d) < 0.9 ? { n: 0, e: 0, d: 1 } : { n: 1, e: 0, d: 0 };
  let u = { n: ref.e * c.d - ref.d * c.e, e: ref.d * c.n - ref.n * c.d, d: ref.n * c.e - ref.e * c.n };
  u = normalizeVec(u);
  const w = { n: c.e * u.d - c.d * u.e, e: c.d * u.n - c.n * u.d, d: c.n * u.e - c.e * u.n };
  return { u, w };
}
function rotationBetween(a, b){
  const axis = { n: a.e * b.d - a.d * b.e, e: a.d * b.n - a.n * b.d, d: a.n * b.e - a.e * b.n };
  const s = Math.hypot(axis.n, axis.e, axis.d);
  if (s < 1e-9) return v => v;
  const ang = Math.atan2(s, dot3(a, b));
  const ax = { n: axis.n / s, e: axis.e / s, d: axis.d / s };
  return v => rotateAroundAxis(v, ax, ang);
}
function sphereToLines(vecs){
  const lines = [];
  let cur = [];
  let prevSign = 0;
  let flips = 0;
  vecs.forEach(v0 => {
    let v = v0;
    const sign = v.d >= 0 ? 1 : -1;
    if (sign < 0) v = negVec(v);
    if (prevSign !== 0 && sign !== prevSign){ if (cur.length > 1) lines.push(cur); cur = []; flips++; }
    prevSign = sign;
    cur.push(projectDownDir(v.n, v.e, v.d));
  });
  if (cur.length > 1) lines.push(cur);
  return { lines, flips };
}
function fisherMean(vecs, weights){
  if (!vecs.length) return null;
  let ref = vecs[0];
  let sum = null;
  for (let pass = 0; pass < 2; pass++){
    sum = { n: 0, e: 0, d: 0 };
    vecs.forEach((v, i) => {
      const w = weights ? weights[i] : 1;
      const s = (dot3(v, ref) < 0 ? -1 : 1) * w;
      sum.n += s * v.n; sum.e += s * v.e; sum.d += s * v.d;
    });
    const len = Math.hypot(sum.n, sum.e, sum.d) || 1;
    ref = { n: sum.n / len, e: sum.e / len, d: sum.d / len };
  }
  const R = Math.hypot(sum.n, sum.e, sum.d);
  const N = weights ? weights.reduce((a, b) => a + b, 0) : vecs.length;
  const K = (vecs.length > 1 && N - R > 1e-9) ? (N - 1) / (N - R) : null;
  let a95 = null;
  if (vecs.length > 2 && R > 0){
    const c = 1 - (N - R) / R * (Math.pow(20, 1 / (N - 1)) - 1);
    a95 = c >= -1 && c <= 1 ? rad2deg(Math.acos(c)) : null;
  }
  return { vec: ref, plane: vecToPlane(ref), K, R, N, a95 };
}

function axisFromSurveyStation(dipDeg, dipDirDeg){ return wellAxisVector(dipDeg, dipDirDeg); }

function coreTopDirection(axis){
  const up = { n: 0, e: 0, d: -1 };
  const dot = up.n * axis.n + up.e * axis.e + up.d * axis.d;
  let t = { n: up.n - axis.n * dot, e: up.e - axis.e * dot, d: up.d - axis.d * dot };
  if (Math.hypot(t.n, t.e, t.d) < 1e-9){
    const north = { n: 1, e: 0, d: 0 };
    const dn = north.n * axis.n + north.e * axis.e + north.d * axis.d;
    t = { n: north.n - axis.n * dn, e: north.e - axis.e * dn, d: north.d - axis.d * dn };
  }
  return normalizeVec(t);
}
function alphaBetaToPlane(alphaDeg, betaDeg, axis, conv){
  const a = deg2rad(clamp(alphaDeg, 0, 90));
  const top = coreTopDirection(axis);
  const refLine = rotateAroundAxis(top, axis, deg2rad(conv.refLineDeg || 0));
  const betaSigned = conv.betaClockwise === false ? -betaDeg : betaDeg;
  let apex = rotateAroundAxis(refLine, axis, deg2rad(betaSigned));
  if (conv.apexFar === false) apex = { n: -apex.n, e: -apex.e, d: -apex.d };
  const sinA = Math.sin(a), cosA = Math.cos(a);
  let pole = normalizeVec({
    n: sinA * axis.n - cosA * apex.n,
    e: sinA * axis.e - cosA * apex.e,
    d: sinA * axis.d - cosA * apex.d
  });
  if (pole.d < 0) pole = { n: -pole.n, e: -pole.e, d: -pole.d };
  const plunge = Math.asin(clamp(pole.d, -1, 1));
  const trend = Math.atan2(pole.e, pole.n);
  const dip = 90 - rad2deg(plunge);
  const dipDir = ((rad2deg(trend) + 180) % 360 + 360) % 360;
  return { dip: clamp(dip, 0, 90), dipDir };
}
function buildSurveyPath(survey){
  return survey
    .filter(s => Number.isFinite(s.depth) && Number.isFinite(s.dip) && Number.isFinite(s.dipDir))
    .map(s => ({ depth: s.depth, axis: axisFromSurveyStation(s.dip, s.dipDir) }))
    .sort((x, y) => x.depth - y.depth);
}
function wellAxisAtDepth(path, depth){
  if (!path || !path.length) return null;
  if (depth <= path[0].depth) return path[0].axis;
  const last = path[path.length - 1];
  if (depth >= last.depth) return last.axis;
  let i = 1;
  while (i < path.length && path[i].depth < depth) i++;
  const a = path[i - 1], b = path[i];
  const span = b.depth - a.depth;
  const tt = span > 1e-9 ? (depth - a.depth) / span : 0;
  let dot = clamp(a.axis.n * b.axis.n + a.axis.e * b.axis.e + a.axis.d * b.axis.d, -1, 1);
  const omega = Math.acos(dot);
  if (omega < 1e-6){
    return normalizeVec({
      n: a.axis.n + (b.axis.n - a.axis.n) * tt,
      e: a.axis.e + (b.axis.e - a.axis.e) * tt,
      d: a.axis.d + (b.axis.d - a.axis.d) * tt
    });
  }
  const s = Math.sin(omega);
  const k1 = Math.sin((1 - tt) * omega) / s;
  const k2 = Math.sin(tt * omega) / s;
  return normalizeVec({
    n: a.axis.n * k1 + b.axis.n * k2,
    e: a.axis.e * k1 + b.axis.e * k2,
    d: a.axis.d * k1 + b.axis.d * k2
  });
}

function mcStep(a0, a1, len){
  const beta = Math.acos(clamp(dot3(a0, a1), -1, 1));
  const rf = beta > 1e-7 ? (2 / beta) * Math.tan(beta / 2) : 1;
  const k = len / 2 * rf;
  return { n: (a0.n + a1.n) * k, e: (a0.e + a1.e) * k, d: (a0.d + a1.d) * k };
}
function holeAxisAt(hole, depth){
  if (hole.path && hole.path.length) return wellAxisAtDepth(hole.path, depth);
  return hole.axis || { n: 0, e: 0, d: 1 };
}
function holePositionAt(hole, depth){
  const c = hole.collar;
  let x = c.x, y = c.y, z = c.z;
  if (!(depth > 0)) return { x, y, z };
  const breaks = [0];
  if (hole.path) hole.path.forEach(st => { if (st.depth > 0 && st.depth < depth) breaks.push(st.depth); });
  breaks.push(depth);
  for (let i = 1; i < breaks.length; i++){
    const d0 = breaks[i - 1], d1 = breaks[i];
    if (d1 <= d0) continue;
    const s = mcStep(holeAxisAt(hole, d0), holeAxisAt(hole, d1), d1 - d0);
    x += s.e; y += s.n; z -= s.d;
  }
  return { x, y, z };
}
function holeTracePoints(hole, maxDepth, step){
  const depths = new Set([0, maxDepth]);
  for (let d = step; d < maxDepth; d += step) depths.add(d);
  if (hole.path) hole.path.forEach(st => { if (st.depth > 0 && st.depth < maxDepth) depths.add(st.depth); });
  const sorted = Array.from(depths).sort((a, b) => a - b);
  const pts = [];
  let cur = { x: hole.collar.x, y: hole.collar.y, z: hole.collar.z };
  pts.push({ ...cur, depth: 0 });
  for (let i = 1; i < sorted.length; i++){
    const d0 = sorted[i - 1], d1 = sorted[i];
    const s = mcStep(holeAxisAt(hole, d0), holeAxisAt(hole, d1), d1 - d0);
    cur = { x: cur.x + s.e, y: cur.y + s.n, z: cur.z - s.d };
    pts.push({ ...cur, depth: d1 });
  }
  return pts;
}
