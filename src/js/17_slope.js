const SLOPE_DEFAULTS = { radius: 15, mode: 'bench', minFaceDip: 40, minFaceShare: 5, minFaceArea: 10 };
let slopeFaceWhy = '';
const SLOPE_WHY_TEXT = { none: 'рельефа рядом нет', far: 'рельеф далеко по высоте', flat: 'рядом только пологие грани', weak: 'крутых граней мало' };
let slopeOpts = { ...SLOPE_DEFAULTS };
let surfIndex = null;
let facesVersion = 0;
let facesKey = '';

function analysisLayer(){
  for (const s of surfaces) for (const L of s.layers) if (L.id === analysisLayerId && L.type === 'mesh') return L;
  return null;
}
const isReliefLayer = L => !!L && L.type === 'mesh' && L.id === analysisLayerId;
const FAULT_NAME_RE = /разлом|fault|дайк|dyke|dike|разрыв|сброс|надвиг|shear/i;
function autoAssignRelief(surf, fileName){
  if (analysisLayerId != null || FAULT_NAME_RE.test(fileName || '')) return false;
  const m = surf.layers.find(l => l.type === 'mesh');
  if (!m) return false;
  analysisLayerId = m.id;
  return true;
}
function buildSurfIndex(L, cell){
  const pos = L.pos, idx = L.idx;
  const nTri = idx ? idx.length / 3 : pos.length / 9;
  const cx = new Float32Array(nTri), cy = new Float32Array(nTri), cz = new Float32Array(nTri);
  const nx = new Float32Array(nTri), ny = new Float32Array(nTri), nz = new Float32Array(nTri), area = new Float32Array(nTri);
  let minX = Infinity, minY = Infinity;
  for (let t = 0; t < nTri; t++){
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2];
    const qx = pos[c * 3], qy = pos[c * 3 + 1], qz = pos[c * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az;
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const len = Math.hypot(x, y, z);
    if (len < 1e-9) continue;
    if (z < 0){ x = -x; y = -y; z = -z; }
    nx[t] = x / len; ny[t] = y / len; nz[t] = z / len;
    area[t] = len / 2;
    cx[t] = (ax + bx + qx) / 3; cy[t] = (ay + by + qy) / 3; cz[t] = (az + bz + qz) / 3;
    if (cx[t] < minX) minX = cx[t]; if (cy[t] < minY) minY = cy[t];
  }
  const grid = new Map();
  for (let t = 0; t < nTri; t++){
    if (!area[t]) continue;
    const k = Math.floor((cx[t] - minX) / cell) + ',' + Math.floor((cy[t] - minY) / cell);
    let arr = grid.get(k); if (!arr){ arr = []; grid.set(k, arr); } arr.push(t);
  }
  return { layerId: L.id, cell, minX, minY, grid, cx, cy, cz, nx, ny, nz, area };
}
const surfIndexCache = new Map();
const rowFacesCache = new Map();
let facesVerSeq = 0;
function slopeCacheReset(){ surfIndex = null; facesKey = ''; surfIndexCache.clear(); rowFacesCache.clear(); }
const lruGet = (m, k) => { const v = m.get(k); if (v !== undefined){ m.delete(k); m.set(k, v); } return v; };
const lruPut = (m, k, v, max) => { m.set(k, v); while (m.size > max) m.delete(m.keys().next().value); };
function getSurfIndex(){
  const L = analysisLayer();
  if (!L) return null;
  const cell = Math.max(2, slopeOpts.radius);
  const key = L.id + '|' + cell;
  let si = lruGet(surfIndexCache, key);
  if (!si){ si = buildSurfIndex(L, cell); lruPut(surfIndexCache, key, si, 3); }
  surfIndex = si;
  return si;
}
function slopeFaceAt(x, y, z, si, mode){
  const R = slopeOpts.radius, R2 = R * R;
  const minNz = Math.cos(deg2rad(slopeOpts.minFaceDip));
  const gx = Math.floor((x - si.minX) / si.cell), gy = Math.floor((y - si.minY) / si.cell);
  let sx = 0, sy = 0, sz = 0, wsum = 0, inPlan = 0, near = 0;
  const zTol = Math.max(R * 1.5, 20);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++){
    const arr = si.grid.get((gx + dx) + ',' + (gy + dy));
    if (!arr) continue;
    for (const tt of arr){
      const ddx = si.cx[tt] - x, ddy = si.cy[tt] - y;
      if (ddx * ddx + ddy * ddy > R2) continue;
      inPlan++;
      if (Math.abs(si.cz[tt] - z) > zTol) continue;
      const w = si.area[tt];
      near += w;
      if (mode === 'bench' && si.nz[tt] > minNz) continue;
      sx += si.nx[tt] * w; sy += si.ny[tt] * w; sz += si.nz[tt] * w; wsum += w;
    }
  }
  if (!(wsum > 0)){ slopeFaceWhy = !inPlan ? 'none' : (!(near > 0) ? 'far' : 'flat'); return null; }
  if (mode === 'bench' && (wsum < (Number(slopeOpts.minFaceArea) || 0) || wsum < near * (Number(slopeOpts.minFaceShare) || 0) / 100)){ slopeFaceWhy = 'weak'; return null; }
  const len = Math.hypot(sx, sy, sz);
  if (len < 1e-9){ slopeFaceWhy = 'flat'; return null; }
  const ex = sx / len, ny = sy / len, uz = sz / len;
  const dip = rad2deg(Math.acos(clamp(uz, -1, 1)));
  const dipDir = wrap360(rad2deg(Math.atan2(ex, ny)));
  return { dip, dipDir, vec: poleVector3D(dipDir, dip) };
}
function ensureRowFaces(){
  const L = analysisLayer();
  const key = (L ? L.id : 'none') + '|' + slopeOpts.radius + '|' + slopeOpts.mode + '|' + slopeOpts.minFaceDip + '|' + slopeOpts.minFaceShare + '|' + slopeOpts.minFaceArea + '|' + dataVersion + '|' + rowsVersion;
  if (facesKey === key) return;
  let c = lruGet(rowFacesCache, key);
  if (!c || c.faces.length !== allData.length){
    const si = getSurfIndex();
    const o = worldOrigin;
    const faces = new Array(allData.length), why = new Array(allData.length);
    allData.forEach((r, i) => {
      slopeFaceWhy = 'none';
      faces[i] = (si && o && Number.isFinite(r.x)) ? slopeFaceAt(r.x - o.x, r.y - o.y, r.z - o.z, si, slopeOpts.mode) : null;
      why[i] = faces[i] ? '' : (si ? slopeFaceWhy : 'relief');
    });
    c = { faces, why, ver: ++facesVerSeq };
    lruPut(rowFacesCache, key, c, 3);
  }
  facesKey = key;
  facesVersion = c.ver;
  for (let i = 0; i < allData.length; i++){ allData[i].face = c.faces[i]; allData[i].faceWhy = c.why[i]; }
}
