const hazard = { on: false, radius: 30, redPct: 30, minPct: 3, minJoints: 3 };
let hazardKey = '';
let hazardTimer = 0;
let hazardStats = null;
let hazardRunning = false;

function hazardRange(){ return [hazard.minPct / 100, Math.max(hazard.minPct + 1, hazard.redPct) / 100]; }
function hazardOnLayer(L){
  if (!hazard.on || !hazardKey || L.hazardKey !== hazardKey) return false;
  return L.idx ? !!(L.hazGpu && L.hazGpu.hazBuf) : !!(L.gpu && L.gpu.hazBuf);
}
function hazardLayers(){
  const out = [];
  surfaces.forEach(s => s.layers.forEach(L => { if (isReliefLayer(L) && L.visible && L.gpu) out.push(L); }));
  return out;
}
function hazardInvalidate(){
  if (!hazard.on) return;
  clearTimeout(hazardTimer);
  hazardTimer = setTimeout(() => { hazardUpdate(); }, 220);
}
function hazardStateForProject(){ return { on: hazard.on, radius: hazard.radius, redPct: hazard.redPct }; }
function restoreHazardState(st){
  hazardReset();
  if (!st) return;
  if (Number.isFinite(Number(st.radius)) && Number(st.radius) > 0) hazard.radius = Number(st.radius);
  if (Number.isFinite(Number(st.redPct)) && Number(st.redPct) > 0) hazard.redPct = Number(st.redPct);
  hazard.on = !!st.on;
  if (hazard.on) hazardInvalidate();
}
function hazardReset(){
  clearTimeout(hazardTimer);
  Object.assign(hazard, { on: false, radius: 30, redPct: 30 });
  hazardKey = '';
  hazardStats = null;
}
function setHazardOn(on){
  hazard.on = !!on;
  if (!hazard.on){ clearTimeout(hazardTimer); hazardKey = ''; hazardStats = null; v3Render(); renderKinPanel(); return; }
  hazardKey = '';
  hazardUpdate();
}
function hazardComputeKey(){
  return [liveTabId(), liveMemKey(), dataVersion, filterVersion, windowKey(), kinSettingsKey(), hazard.radius, hazard.minJoints,
    hazardLayers().map(L => L.id + ':' + (L.gpu ? 1 : 0)).join(','), analysisLayerId].join('|');
}
async function hazardUpdate(){
  if (!hazard.on || hazardRunning) return;
  const fp = focusedPane();
  const c = fp ? tabCtx(fp.tabId) : liveCtx;
  const key = withCtx(c, () => hazardComputeKey());
  if (key === hazardKey && hazardStats) return;
  const layers = hazardLayers();
  if (!layers.length || !worldOrigin){ hazardStats = { none: 'нет рельефа' }; hazardKey = key; renderKinPanel(); v3Render(); return; }
  const samples = layers.reduce((a, L) => a + (L.idx ? L.pos.length / 3 : L.pos.length / 9), 0);
  hazardRunning = true;
  const job = () => withCtx(c, () => computeHazard(layers));
  try {
    if (samples > 60000) await withBusy('Подсветка опасных участков…', async () => { hazardStats = job(); });
    else hazardStats = job();
  } catch (e) {
    console.error(e);
    hazardStats = { none: 'ошибка расчёта' };
  } finally {
    hazardRunning = false;
  }
  hazardKey = key;
  layers.forEach(L => { L.hazardKey = key; });
  if (!isPassive()) renderKinPanel();
  v3Render();
  if (hazard.on && withCtx(c, () => hazardComputeKey()) !== hazardKey) hazardInvalidate();
}
const HAZARD_MAX_SOURCES = 250000;
function hazardSources(){
  const o = worldOrigin;
  const rows = getSubset();
  const R = hazard.radius;
  let items = [];
  if (kin.mode === 'wedge'){
    const w = Math.max(0.5, Number(kin.wedgeRadius) || 20);
    forEachWedgePair(rows, w, (i, j, tp) => {
      const a = rows[i], b = rows[j];
      items.push({ x: (a.x + b.x) / 2 - o.x, y: (a.y + b.y) / 2 - o.y, z: (a.z + b.z) / 2 - o.z, trend: tp.trend, plunge: tp.plunge, h: pairHash(a.key, b.key) });
    });
  } else {
    rows.forEach(r => items.push({ x: r.x - o.x, y: r.y - o.y, z: r.z - o.z, dip: r.dip, dipDir: r.dipDir, h: pairHash(r.key, r.key) }));
  }
  const all = items.length;
  const rate = all > HAZARD_MAX_SOURCES ? HAZARD_MAX_SOURCES / all : 1;
  if (rate < 1) items = items.filter(it => it.h < rate);
  const grid = new Map();
  items.forEach((it, i) => { const k = Math.floor(it.x / R) + ',' + Math.floor(it.y / R); let a = grid.get(k); if (!a){ a = []; grid.set(k, a); } a.push(i); });
  return { items, grid, R, rows: rows.length, rate, all };
}
function computeHazard(layers){
  const src = hazardSources();
  const { items, grid, R, rate } = src;
  const R2 = R * R;
  const mode = kin.mode;
  const minNz = Math.cos(deg2rad(slopeOpts.minFaceDip));
  const minN = hazard.minJoints * rate;
  let colored = 0, faces = 0, maxFrac = 0;
  const evalAt = (x, y, z, sl) => {
    const gx = Math.floor(x / R), gy = Math.floor(y / R);
    let n = 0, c = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++){
      const arr = grid.get((gx + dx) + ',' + (gy + dy));
      if (!arr) continue;
      for (let k = 0; k < arr.length; k++){
        const it = items[arr[k]];
        const ddx = it.x - x, ddy = it.y - y, ddz = it.z - z;
        if (ddx * ddx + ddy * ddy + ddz * ddz > R2) continue;
        n++;
        if (mode === 'wedge'){ if (wedgeLineCrit(it.trend, it.plunge, sl)) c++; }
        else if (mode === 'planar'){ if (planarCrit(it, sl)) c++; }
        else if (toppleCrit(it, sl)) c++;
      }
    }
    return n > 0 && n >= minN ? c / n : -1;
  };
  layers.forEach(L => {
    const pos = L.pos, idx = L.idx;
    const nV = pos.length / 3;
    const si = L._hzIndex && L._hzIndex.cell === Math.max(2, slopeOpts.radius) ? L._hzIndex : (L._hzIndex = buildSurfIndex(L, Math.max(2, slopeOpts.radius)));
    const orient = (x, y, z, nx, ny, nz) => {
      const f = slopeFaceAt(x, y, z, si, slopeOpts.mode);
      if (f) return f;
      return { dip: rad2deg(Math.acos(clamp(nz, -1, 1))), dipDir: wrap360(rad2deg(Math.atan2(nx, ny))) };
    };
    if (idx){
      const nTri = idx.length / 3;
      const vals = new Float32Array(nTri * 3).fill(-1);
      for (let t = 0; t < nTri; t++){
        const ia = idx[t * 3] * 3, ib = idx[t * 3 + 1] * 3, ic = idx[t * 3 + 2] * 3;
        const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
        const ux = pos[ib] - ax, uy = pos[ib + 1] - ay, uz = pos[ib + 2] - az;
        const vx = pos[ic] - ax, vy = pos[ic + 1] - ay, vz = pos[ic + 2] - az;
        let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        const len = Math.hypot(x, y, z);
        if (len < 1e-9) continue;
        if (z < 0){ x = -x; y = -y; z = -z; }
        if (z / len > minNz) continue;
        faces++;
        const mx = (ax + pos[ib] + pos[ic]) / 3, my = (ay + pos[ib + 1] + pos[ic + 1]) / 3, mz = (az + pos[ib + 2] + pos[ic + 2]) / 3;
        const val = evalAt(mx, my, mz, orient(mx, my, mz, x / len, y / len, z / len));
        vals[t * 3] = vals[t * 3 + 1] = vals[t * 3 + 2] = val;
        if (val >= 0){ colored++; if (val > maxFrac) maxFrac = val; }
      }
      hazardUploadFlat(L, vals);
      return;
    } else {
      const out = new Float32Array(nV).fill(-1);
      for (let t = 0; t < nV; t += 3){
        const ax = pos[t * 3], ay = pos[t * 3 + 1], az = pos[t * 3 + 2];
        const bx = pos[t * 3 + 3], by = pos[t * 3 + 4], bz = pos[t * 3 + 5];
        const cx2 = pos[t * 3 + 6], cy2 = pos[t * 3 + 7], cz2 = pos[t * 3 + 8];
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx2 - ax, vy = cy2 - ay, vz = cz2 - az;
        let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        const len = Math.hypot(x, y, z);
        if (len < 1e-9) continue;
        if (z < 0){ x = -x; y = -y; z = -z; }
        if (z / len > minNz) continue;
        faces++;
        const mx = (ax + bx + cx2) / 3, my = (ay + by + cy2) / 3, mz = (az + bz + cz2) / 3;
        const val = evalAt(mx, my, mz, orient(mx, my, mz, x / len, y / len, z / len));
        out[t] = out[t + 1] = out[t + 2] = val;
        if (val >= 0){ colored++; if (val > maxFrac) maxFrac = val; }
      }
      hazardUpload(L, out);
    }
  });
  return { mode, colored, faces, maxFrac, sources: items.length, allSources: src.all, rate, rows: src.rows };
}
function hazardUploadFlat(L, vals){
  L._hzVals = vals;
  if (!v3.ok) return;
  const gl = v3.gl;
  if (!L.hazGpu){
    const idx = L.idx, pos = L.pos;
    const flat = new Float32Array(idx.length * 3);
    for (let i = 0; i < idx.length; i++){ const v = idx[i] * 3; flat[i * 3] = pos[v]; flat[i * 3 + 1] = pos[v + 1]; flat[i * 3 + 2] = pos[v + 2]; }
    L.hazGpu = v3MakeVao(flat, null);
  }
  gl.bindVertexArray(L.hazGpu.vao);
  if (!L.hazGpu.hazBuf) L.hazGpu.hazBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, L.hazGpu.hazBuf);
  gl.bufferData(gl.ARRAY_BUFFER, vals, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
}
function hazardUpload(L, values){
  L._hzVals = values;
  if (!v3.ok || !L.gpu) return;
  const gl = v3.gl;
  gl.bindVertexArray(L.gpu.vao);
  if (!L.gpu.hazBuf) L.gpu.hazBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, L.gpu.hazBuf);
  gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
}
function buildHazardSection(host, num){
  const sec = makeEl('div', 'an-section');
  sec.appendChild(makeEl('div', 'an-title', 'Подсветка рельефа'));
  const r = makeEl('div', 'an-row');
  const l = makeEl('label');
  const cb = document.createElement('input');
  cb.type = 'checkbox'; cb.checked = hazard.on;
  cb.addEventListener('change', () => setHazardOn(cb.checked));
  l.appendChild(cb); l.appendChild(makeEl('span', '', 'Опасные участки откоса: ' + KIN_MODES[kin.mode].toLowerCase()));
  r.appendChild(l);
  sec.appendChild(r);
  const g = makeEl('div', 'an-grid');
  const lr = makeEl('span', '', 'Радиус, м'); lr.title = 'Трещины в этом радиусе от участка рельефа считаются для его ориентации';
  g.appendChild(lr);
  g.appendChild(num('hzRadius', hazard.radius, 3, 500, v => { hazard.radius = v; hazardKey = ''; if (hazard.on) hazardInvalidate(); }, true));
  const lp = makeEl('span', '', 'Красный от, %'); lp.title = 'Доля критичных трещин, при которой участок полностью красный';
  g.appendChild(lp);
  g.appendChild(num('hzRed', hazard.redPct, 2, 100, v => { hazard.redPct = v; v3Render(); }, true));
  sec.appendChild(g);
  const legend = makeEl('div', 'hz-legend');
  legend.appendChild(makeEl('span', '', 'не красится'));
  const bar = makeEl('i', 'hz-bar');
  legend.appendChild(bar);
  legend.appendChild(makeEl('span', '', '≥ ' + fmtNum(hazard.redPct, 0) + ' %'));
  sec.appendChild(legend);
  let note = '';
  if (hazard.on && hazardStats){
    if (hazardStats.none) note = 'Нельзя посчитать: ' + hazardStats.none + '.';
    else note = 'Окрашено участков откоса: ' + hazardStats.colored.toLocaleString(numLoc()) + ' из ' + hazardStats.faces.toLocaleString(numLoc()) + ' (по ' + measLabel(hazardStats.rows) +
      (hazardStats.mode === 'wedge' ? ', ' + hazardStats.allSources.toLocaleString(numLoc()) + ' ' + plural(hazardStats.allSources, 'пересечение', 'пересечения', 'пересечений') : '') +
      '); максимум ' + fmtNum(hazardStats.maxFrac * 100, 0) + ' %.' +
      (hazardStats.rate < 1 ? ' Доля считается по равномерной выборке ' + fmtNum(hazardStats.rate * 100, 0) + ' % источников.' : '');
  }
  if (note) sec.appendChild(makeEl('div', 'an-note', note));
  host.appendChild(sec);
}
