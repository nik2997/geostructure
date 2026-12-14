const DLN_EPS = Math.pow(2, -52);
const DLN_STACK = new Uint32Array(512);

function delaunay(coords){
  const n = coords.length >> 1;
  const maxTriangles = Math.max(2 * n - 5, 0);
  const triangles = new Uint32Array(maxTriangles * 3);
  const halfedges = new Int32Array(maxTriangles * 3);
  const hashSize = Math.ceil(Math.sqrt(n));
  const hullPrev = new Uint32Array(n);
  const hullNext = new Uint32Array(n);
  const hullTri = new Uint32Array(n);
  const hullHash = new Int32Array(hashSize).fill(-1);
  const ids = new Uint32Array(n);
  const dists = new Float64Array(n);
  let trianglesLen = 0;
  let cx0, cy0, hullStart;

  if (n < 3) return { triangles: new Uint32Array(0), halfedges: new Int32Array(0) };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++){
    const x = coords[2 * i], y = coords[2 * i + 1];
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
    ids[i] = i;
  }
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  let i0 = 0, i1 = 0, i2 = 0;
  let minDist = Infinity;
  for (let i = 0; i < n; i++){
    const d = dist2(mx, my, coords[2 * i], coords[2 * i + 1]);
    if (d < minDist){ i0 = i; minDist = d; }
  }
  const i0x = coords[2 * i0], i0y = coords[2 * i0 + 1];
  minDist = Infinity;
  for (let i = 0; i < n; i++){
    if (i === i0) continue;
    const d = dist2(i0x, i0y, coords[2 * i], coords[2 * i + 1]);
    if (d < minDist && d > 0){ i1 = i; minDist = d; }
  }
  let i1x = coords[2 * i1], i1y = coords[2 * i1 + 1];
  let minRadius = Infinity;
  for (let i = 0; i < n; i++){
    if (i === i0 || i === i1) continue;
    const r = circumradius(i0x, i0y, i1x, i1y, coords[2 * i], coords[2 * i + 1]);
    if (r < minRadius){ i2 = i; minRadius = r; }
  }
  let i2x = coords[2 * i2], i2y = coords[2 * i2 + 1];
  if (minRadius === Infinity) return { triangles: new Uint32Array(0), halfedges: new Int32Array(0) };
  if (orient(i0x, i0y, i1x, i1y, i2x, i2y)){
    const i = i1, x = i1x, y = i1y;
    i1 = i2; i1x = i2x; i1y = i2y;
    i2 = i; i2x = x; i2y = y;
  }
  const center = circumcenter(i0x, i0y, i1x, i1y, i2x, i2y);
  cx0 = center.x; cy0 = center.y;
  for (let i = 0; i < n; i++) dists[i] = dist2(coords[2 * i], coords[2 * i + 1], cx0, cy0);
  quicksort(ids, dists, 0, n - 1);

  hullStart = i0;
  let hullSize = 3;
  hullNext[i0] = hullPrev[i2] = i1;
  hullNext[i1] = hullPrev[i0] = i2;
  hullNext[i2] = hullPrev[i1] = i0;
  hullTri[i0] = 0; hullTri[i1] = 1; hullTri[i2] = 2;
  hullHash[hashKey(i0x, i0y)] = i0;
  hullHash[hashKey(i1x, i1y)] = i1;
  hullHash[hashKey(i2x, i2y)] = i2;
  addTriangle(i0, i1, i2, -1, -1, -1);

  let xp = 0, yp = 0;
  for (let k = 0; k < ids.length; k++){
    const i = ids[k];
    const x = coords[2 * i], y = coords[2 * i + 1];
    if (k > 0 && Math.abs(x - xp) <= DLN_EPS && Math.abs(y - yp) <= DLN_EPS) continue;
    xp = x; yp = y;
    if (i === i0 || i === i1 || i === i2) continue;
    let start = 0;
    for (let j = 0, key = hashKey(x, y); j < hashSize; j++){
      start = hullHash[(key + j) % hashSize];
      if (start !== -1 && start !== hullNext[start]) break;
    }
    start = hullPrev[start];
    let e = start, q;
    while (q = hullNext[e], !orient(x, y, coords[2 * e], coords[2 * e + 1], coords[2 * q], coords[2 * q + 1])){
      e = q;
      if (e === start){ e = -1; break; }
    }
    if (e === -1) continue;
    let tt = addTriangle(e, i, hullNext[e], -1, -1, hullTri[e]);
    hullTri[i] = legalize(tt + 2);
    hullTri[e] = tt;
    hullSize++;
    let nn = hullNext[e];
    while (q = hullNext[nn], orient(x, y, coords[2 * nn], coords[2 * nn + 1], coords[2 * q], coords[2 * q + 1])){
      tt = addTriangle(nn, i, q, hullTri[i], -1, hullTri[nn]);
      hullTri[i] = legalize(tt + 2);
      hullNext[nn] = nn;
      hullSize--;
      nn = q;
    }
    if (e === start){
      while (q = hullPrev[e], orient(x, y, coords[2 * q], coords[2 * q + 1], coords[2 * e], coords[2 * e + 1])){
        tt = addTriangle(q, i, e, -1, hullTri[e], hullTri[q]);
        legalize(tt + 2);
        hullTri[q] = tt;
        hullNext[e] = e;
        hullSize--;
        e = q;
      }
    }
    hullStart = hullPrev[i] = e;
    hullNext[e] = hullPrev[nn] = i;
    hullNext[i] = nn;
    hullHash[hashKey(x, y)] = i;
    hullHash[hashKey(coords[2 * e], coords[2 * e + 1])] = e;
  }
  return { triangles: triangles.subarray(0, trianglesLen), halfedges: halfedges.subarray(0, trianglesLen) };

  function hashKey(x, y){
    return Math.floor(pseudoAngle(x - cx0, y - cy0) * hashSize) % hashSize;
  }
  function legalize(a){
    let i = 0;
    let ar = 0;
    while (true){
      const b = halfedges[a];
      const a0 = a - a % 3;
      ar = a0 + (a + 2) % 3;
      if (b === -1){
        if (i === 0) break;
        a = DLN_STACK[--i];
        continue;
      }
      const b0 = b - b % 3;
      const al = a0 + (a + 1) % 3;
      const bl = b0 + (b + 2) % 3;
      const p0 = triangles[ar];
      const pr = triangles[a];
      const pl = triangles[al];
      const p1 = triangles[bl];
      const illegal = inCircle(
        coords[2 * p0], coords[2 * p0 + 1],
        coords[2 * pr], coords[2 * pr + 1],
        coords[2 * pl], coords[2 * pl + 1],
        coords[2 * p1], coords[2 * p1 + 1]);
      if (illegal){
        triangles[a] = p1;
        triangles[b] = p0;
        const hbl = halfedges[bl];
        if (hbl === -1){
          let e = hullStart;
          do {
            if (hullTri[e] === bl){ hullTri[e] = a; break; }
            e = hullPrev[e];
          } while (e !== hullStart);
        }
        link(a, hbl);
        link(b, halfedges[ar]);
        link(ar, bl);
        const br = b0 + (b + 1) % 3;
        if (i < DLN_STACK.length) DLN_STACK[i++] = br;
      } else {
        if (i === 0) break;
        a = DLN_STACK[--i];
      }
    }
    return ar;
  }
  function link(a, b){
    halfedges[a] = b;
    if (b !== -1) halfedges[b] = a;
  }
  function addTriangle(a, b, c, ha, hb, hc){
    const tt = trianglesLen;
    triangles[tt] = a; triangles[tt + 1] = b; triangles[tt + 2] = c;
    link(tt, ha); link(tt + 1, hb); link(tt + 2, hc);
    trianglesLen += 3;
    return tt;
  }
}
function pseudoAngle(dx, dy){
  const p = dx / (Math.abs(dx) + Math.abs(dy));
  return (dy > 0 ? 3 - p : 1 + p) / 4;
}
function dist2(ax, ay, bx, by){ const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function orient(px, py, qx, qy, rx, ry){
  return (qy - py) * (rx - qx) - (qx - px) * (ry - qy) < 0;
}
function inCircle(ax, ay, bx, by, cx, cy, px, py){
  const dx = ax - px, dy = ay - py;
  const ex = bx - px, ey = by - py;
  const fx = cx - px, fy = cy - py;
  const ap = dx * dx + dy * dy;
  const bp = ex * ex + ey * ey;
  const cp = fx * fx + fy * fy;
  return dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) < 0;
}
function circumradius(ax, ay, bx, by, cx, cy){
  const dx = bx - ax, dy = by - ay;
  const ex = cx - ax, ey = cy - ay;
  const bl = dx * dx + dy * dy;
  const cl = ex * ex + ey * ey;
  const d = 0.5 / (dx * ey - dy * ex);
  const x = (ey * bl - dy * cl) * d;
  const y = (dx * cl - ex * bl) * d;
  return x * x + y * y;
}
function circumcenter(ax, ay, bx, by, cx, cy){
  const dx = bx - ax, dy = by - ay;
  const ex = cx - ax, ey = cy - ay;
  const bl = dx * dx + dy * dy;
  const cl = ex * ex + ey * ey;
  const d = 0.5 / (dx * ey - dy * ex);
  return { x: ax + (ey * bl - dy * cl) * d, y: ay + (dx * cl - ex * bl) * d };
}
function quicksort(ids, dists, left, right){
  if (right - left <= 20){
    for (let i = left + 1; i <= right; i++){
      const temp = ids[i];
      const tempDist = dists[temp];
      let j = i - 1;
      while (j >= left && dists[ids[j]] > tempDist) ids[j + 1] = ids[j--];
      ids[j + 1] = temp;
    }
  } else {
    const median = (left + right) >> 1;
    let i = left + 1;
    let j = right;
    swapIds(ids, median, i);
    if (dists[ids[left]] > dists[ids[right]]) swapIds(ids, left, right);
    if (dists[ids[i]] > dists[ids[right]]) swapIds(ids, i, right);
    if (dists[ids[left]] > dists[ids[i]]) swapIds(ids, left, i);
    const temp = ids[i];
    const tempDist = dists[temp];
    while (true){
      do i++; while (dists[ids[i]] < tempDist);
      do j--; while (dists[ids[j]] > tempDist);
      if (j < i) break;
      swapIds(ids, i, j);
    }
    ids[left + 1] = ids[j];
    ids[j] = temp;
    if (right - i + 1 >= j - left){
      quicksort(ids, dists, i, right);
      quicksort(ids, dists, left, j - 1);
    } else {
      quicksort(ids, dists, left, j - 1);
      quicksort(ids, dists, i, right);
    }
  }
}
function swapIds(arr, i, j){ const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp; }

function tinLineCrossings(polylines, names){
  let ox = Infinity, oy = Infinity, mx = -Infinity, my = -Infinity, nS = 0;
  polylines.forEach(pl => { for (let i = 0; i < pl.length; i += 3){ const x = pl[i], y = pl[i + 1]; if (x < ox) ox = x; if (y < oy) oy = y; if (x > mx) mx = x; if (y > my) my = y; } nS += Math.max(0, pl.length / 3 - 1); });
  if (nS < 2) return { polylines, list: [] };
  const segL = new Int32Array(nS), segI = new Int32Array(nS);
  let k = 0;
  polylines.forEach((pl, li) => { for (let i = 0; i + 1 < pl.length / 3; i++){ segL[k] = li; segI[k] = i; k++; } });
  const cell = clamp(Math.sqrt(Math.max(1, (mx - ox) * (my - oy)) / nS) * 2, 2, 200);
  const grid = new Map();
  const P = (s, c) => polylines[segL[s]][segI[s] * 3 + c];
  for (let s = 0; s < nS; s++){
    const ax = P(s, 0) - ox, ay = P(s, 1) - oy, bx = P(s, 3) - ox, by = P(s, 4) - oy;
    const x0 = Math.floor(Math.min(ax, bx) / cell), x1 = Math.floor(Math.max(ax, bx) / cell);
    const y0 = Math.floor(Math.min(ay, by) / cell), y1 = Math.floor(Math.max(ay, by) / cell);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++){ const key = gx * 1048576 + gy; let a = grid.get(key); if (!a) grid.set(key, a = []); a.push(s); }
  }
  const tested = new Set();
  const ins = new Map();
  const list = [];
  const addIns = (li, seg, t, x, y) => { let a = ins.get(li); if (!a) ins.set(li, a = []); a.push({ seg, t, x, y }); };
  grid.forEach(arr => {
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++){
      const s1 = arr[i] < arr[j] ? arr[i] : arr[j], s2 = arr[i] < arr[j] ? arr[j] : arr[i];
      if (segL[s1] === segL[s2] && Math.abs(segI[s1] - segI[s2]) <= 1) continue;
      const key = s1 * nS + s2;
      if (tested.has(key)) continue;
      tested.add(key);
      const ax = P(s1, 0) - ox, ay = P(s1, 1) - oy, bx = P(s1, 3) - ox, by = P(s1, 4) - oy;
      const cx = P(s2, 0) - ox, cy = P(s2, 1) - oy, dx = P(s2, 3) - ox, dy = P(s2, 4) - oy;
      const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
      const l1 = Math.hypot(rx, ry), l2 = Math.hypot(sx, sy);
      if (t * l1 <= 1e-3 || (1 - t) * l1 <= 1e-3 || u * l2 <= 1e-3 || (1 - u) * l2 <= 1e-3) continue;
      const x = ax + rx * t + ox, y = ay + ry * t + oy;
      const za = P(s1, 2) + (P(s1, 5) - P(s1, 2)) * t, zb = P(s2, 2) + (P(s2, 5) - P(s2, 2)) * u;
      list.push({ x, y, za, zb, dz: Math.abs(za - zb), a: names ? names[segL[s1]] : '', b: names ? names[segL[s2]] : '' });
      addIns(segL[s1], segI[s1], t, x, y);
      addIns(segL[s2], segI[s2], u, x, y);
    }
  });
  if (!ins.size) return { polylines, list };
  const out = polylines.map((pl, li) => {
    const a = ins.get(li);
    if (!a) return pl;
    a.sort((p, q) => p.seg - q.seg || p.t - q.t);
    const m = pl.length / 3, w = new Float64Array((m + a.length) * 3);
    let o = 0, q = 0;
    for (let i = 0; i < m; i++){
      w[o++] = pl[i * 3]; w[o++] = pl[i * 3 + 1]; w[o++] = pl[i * 3 + 2];
      while (q < a.length && a[q].seg === i){
        const it = a[q++];
        w[o++] = it.x; w[o++] = it.y; w[o++] = pl[i * 3 + 2] + (pl[i * 3 + 5] - pl[i * 3 + 2]) * it.t;
      }
    }
    return w;
  });
  list.sort((p, q) => q.dz - p.dz);
  return { polylines: out, list, at: new Set(list.map(c => c.x + ',' + c.y)) };
}

const TIN_MERGE_TOL = 0.01;
const TIN_MERGE_DZ = 0.5;
function tinMergePoints(raw, tol){
  const nRaw = raw.length / 3;
  let ox = Infinity, oy = Infinity;
  for (let i = 0; i < nRaw; i++){ if (raw[i * 3] < ox) ox = raw[i * 3]; if (raw[i * 3 + 1] < oy) oy = raw[i * 3 + 1]; }
  const map = new Int32Array(nRaw);
  const xs = [], ys = [], zs = [], cnt = [], zmin = [], zmax = [];
  const grid = new Map();
  const tol2 = tol * tol;
  for (let i = 0; i < nRaw; i++){
    const x = raw[i * 3], y = raw[i * 3 + 1], z = raw[i * 3 + 2];
    const gx = Math.floor((x - ox) / tol), gy = Math.floor((y - oy) / tol);
    let best = -1, bd = tol2;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++){
      const a = grid.get((gx + dx) * 67108864 + gy + dy);
      if (!a) continue;
      for (const j of a){ const d = (xs[j] - x) * (xs[j] - x) + (ys[j] - y) * (ys[j] - y); if (d <= bd){ bd = d; best = j; } }
    }
    if (best >= 0){
      map[i] = best; zs[best] += z; cnt[best]++;
      if (z < zmin[best]) zmin[best] = z; if (z > zmax[best]) zmax[best] = z;
      continue;
    }
    const j = xs.length;
    map[i] = j; xs.push(x); ys.push(y); zs.push(z); cnt.push(1); zmin.push(z); zmax.push(z);
    const key = gx * 67108864 + gy;
    let a = grid.get(key); if (!a) grid.set(key, a = []); a.push(j);
  }
  const n = xs.length;
  for (let j = 0; j < n; j++) zs[j] /= cnt[j];
  return { map, xs, ys, zs, zmin, zmax, n, merged: nRaw - n };
}

function tinConstrain(coords, T, H, nPts, segs){
  const nE = T.length;
  const nxt = e => (e % 3 === 2 ? e - 2 : e + 1);
  const prv = e => (e % 3 === 0 ? e + 2 : e - 1);
  const vEdge = new Int32Array(nPts).fill(-1);
  for (let e = 0; e < nE; e++){ const v = T[e]; if (vEdge[v] < 0) vEdge[v] = e; }
  const cons = new Uint8Array(nE);
  const X = coords;
  const orient = (a, b, c) => (X[2 * b] - X[2 * a]) * (X[2 * c + 1] - X[2 * a + 1]) - (X[2 * b + 1] - X[2 * a + 1]) * (X[2 * c] - X[2 * a]);
  const len = (a, b) => Math.hypot(X[2 * b] - X[2 * a], X[2 * b + 1] - X[2 * a + 1]);
  const onLine = (p, q, v) => Math.abs(orient(p, q, v)) <= 1e-6 * len(p, q);
  const sgn = v => (v > 0 ? 1 : v < 0 ? -1 : 0);
  const outEdges = (v, fn) => {
    const e0 = vEdge[v];
    if (e0 < 0) return;
    let e = e0;
    for (;;){ if (fn(e)) return; const t = H[prv(e)]; if (t < 0) break; e = t; if (e === e0) return; }
    e = e0;
    for (;;){ const t = H[e]; if (t < 0) return; e = nxt(t); if (e === e0) return; if (fn(e)) return; }
  };
  const findEdge = (a, b) => { let r = -1; outEdges(a, e => { if (T[nxt(e)] === b){ r = e; return true; } return false; }); return r; };
  const edgeOf = (a, b) => { const e = findEdge(a, b); return e >= 0 ? e : findEdge(b, a); };
  const mark = e => { cons[e] = 1; if (H[e] >= 0) cons[H[e]] = 1; };
  const link = (a, b) => { H[a] = b; if (b >= 0) H[b] = a; };
  const flip = a => {
    const b = H[a];
    const a0 = a - a % 3, b0 = b - b % 3;
    const al = a0 + (a + 1) % 3, ar = a0 + (a + 2) % 3, bl = b0 + (b + 2) % 3, br = b0 + (b + 1) % 3;
    const p0 = T[ar], pr = T[a], pl = T[al], p1 = T[bl];
    const cbl = cons[bl], car = cons[ar];
    T[a] = p1; T[b] = p0;
    link(a, H[bl]); link(b, H[ar]); link(ar, bl);
    cons[a] = cbl; cons[b] = car; cons[ar] = 0; cons[bl] = 0;
    if (vEdge[pr] === a) vEdge[pr] = br;
    if (vEdge[pl] === b) vEdge[pl] = al;
    return ar;
  };
  const convex = e => {
    const f = H[e];
    if (f < 0) return false;
    const u = T[e], v = T[nxt(e)], w = T[prv(e)], x = T[prv(f)];
    const s1 = sgn(orient(w, x, u)), s2 = sgn(orient(w, x, v));
    return s1 !== 0 && s2 !== 0 && s1 !== s2;
  };
  const crosses = (u, v, p, q) => {
    if (u === p || u === q || v === p || v === q) return false;
    const a = sgn(orient(p, q, u)), b = sgn(orient(p, q, v));
    if (a === 0 || b === 0 || a === b) return false;
    const c = sgn(orient(u, v, p)), d = sgn(orient(u, v, q));
    return c !== 0 && d !== 0 && c !== d;
  };
  const inCircleOf = e => {
    const f = H[e];
    if (f < 0) return false;
    const a = T[e], b = T[nxt(e)], c = T[prv(e)], d = T[prv(f)];
    const ax = X[2 * a] - X[2 * d], ay = X[2 * a + 1] - X[2 * d + 1];
    const bx = X[2 * b] - X[2 * d], by = X[2 * b + 1] - X[2 * d + 1];
    const cx = X[2 * c] - X[2 * d], cy = X[2 * c + 1] - X[2 * d + 1];
    const det = (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
    return det * sgn(orient(a, b, c)) > 1e-9;
  };
  let present = 0, inserted = 0, failed = 0;
  const fails = [];
  const noteFail = (p, q, why) => { failed++; if (fails.length < 100) fails.push({ x: X[2 * p], y: X[2 * p + 1], x2: X[2 * q], y2: X[2 * q + 1], why }); };
  const startFrom = (p, q) => {
    let res = null;
    const pq = len(p, q);
    const ahead = v => onLine(p, q, v) && ((X[2 * v] - X[2 * p]) * (X[2 * q] - X[2 * p]) + (X[2 * v + 1] - X[2 * p + 1]) * (X[2 * q + 1] - X[2 * p + 1])) > 0 && len(p, v) < pq;
    outEdges(p, e => {
      const b = T[nxt(e)], c = T[prv(e)];
      if (ahead(b)){ res = { via: b }; return true; }
      if (ahead(c)){ res = { via: c }; return true; }
      const s = sgn(orient(p, b, c));
      if (s && sgn(orient(p, b, q)) === s && sgn(orient(p, q, c)) === s){ res = { edge: nxt(e) }; return true; }
      return false;
    });
    return res;
  };
  const insertOne = (p, q) => {
    const st = startFrom(p, q);
    if (!st) return { fail: 'start' };
    if (st.via != null) return { via: st.via };
    const cross = [];
    let e = st.edge;
    for (let g = 0; g < 1e6; g++){
      cross.push([T[e], T[nxt(e)]]);
      const f = H[e];
      if (f < 0) return { fail: 'hull' };
      const d = T[prv(f)];
      if (d === q) break;
      if (onLine(p, q, d)){ return { via: d, cross }; }
      const b = T[nxt(f)];
      e = sgn(orient(p, q, d)) === sgn(orient(p, q, b)) ? prv(f) : nxt(f);
    }
    const fresh = [];
    let qi = 0, guard = 0;
    const limit = cross.length * 30 + 200;
    while (qi < cross.length){
      if (++guard > limit) return { fail: 'loop' };
      const [u, v] = cross[qi++];
      const ee = edgeOf(u, v);
      if (ee < 0) continue;
      if (cons[ee]) return { fail: 'cons' };
      if (!convex(ee)){ cross.push([u, v]); continue; }
      const nd = flip(ee);
      const w = T[nd], x = T[nxt(nd)];
      if (crosses(w, x, p, q)) cross.push([w, x]); else fresh.push([w, x]);
    }
    const pe = edgeOf(p, q);
    if (pe < 0) return { fail: 'lost' };
    mark(pe);
    for (let pass = 0, changed = true; changed && pass < 20; pass++){
      changed = false;
      for (let i = 0; i < fresh.length; i++){
        const [u, v] = fresh[i];
        const ee = edgeOf(u, v);
        if (ee < 0 || cons[ee] || H[ee] < 0) continue;
        if (inCircleOf(ee) && convex(ee)){ const nd = flip(ee); fresh[i] = [T[nd], T[nxt(nd)]]; changed = true; }
      }
    }
    return { ok: true };
  };
  for (let i = 0; i < segs.length; i += 2){
    const stack = [[segs[i], segs[i + 1]]];
    let guard = 0;
    while (stack.length){
      const [p, q] = stack.pop();
      if (p === q) continue;
      if (vEdge[p] < 0 || vEdge[q] < 0 || ++guard > 10000){ noteFail(p, q, 'vertex'); break; }
      const ex = edgeOf(p, q);
      if (ex >= 0){ mark(ex); present++; continue; }
      const r = insertOne(p, q);
      if (r.fail){ noteFail(p, q, r.fail); continue; }
      if (r.via != null){ stack.push([r.via, q]); stack.push([p, r.via]); continue; }
      inserted++;
    }
  }
  return { segs: segs.length / 2, present, inserted, failed, fails };
}

function buildTin(src, opts){
  const densify = Math.max(0, opts.densify || 0);
  const constrain = opts.constrain !== false;
  const pts = new GrowF64(1 << 16);
  (src.points || []).forEach(arr => pts.pushArr(arr));
  const xr = constrain && (src.polylines || []).length ? tinLineCrossings(src.polylines, src.names) : { polylines: src.polylines || [], list: [] };
  const ranges = [], crossRaw = [];
  xr.polylines.forEach(pl => {
    const m = pl.length / 3;
    const start = pts.length / 3;
    for (let i = 0; i < m; i++){
      const x = pl[i * 3], y = pl[i * 3 + 1], z = pl[i * 3 + 2];
      if (xr.at && xr.at.has(x + ',' + y)) crossRaw.push(pts.length / 3);
      pts.push3(x, y, z);
      if (densify > 0 && i + 1 < m){
        const x2 = pl[i * 3 + 3], y2 = pl[i * 3 + 4], z2 = pl[i * 3 + 5];
        const len = Math.hypot(x2 - x, y2 - y);
        const k = Math.floor(len / densify);
        for (let s = 1; s < k; s++){
          const f = s / k;
          pts.push3(x + (x2 - x) * f, y + (y2 - y) * f, z + (z2 - z) * f);
        }
      }
    }
    ranges.push(start, pts.length / 3);
  });
  const raw = pts.view();
  const nRaw = raw.length / 3;
  if (nRaw < 3) throw new Error('Для поверхности нужно хотя бы три точки.');
  const mg = tinMergePoints(raw, TIN_MERGE_TOL);
  const n = mg.n, xs = mg.xs, ys = mg.ys, zs = mg.zs;
  const isCross = new Uint8Array(n);
  crossRaw.forEach(i => { isCross[mg.map[i]] = 1; });
  let bigDz = 0, maxDz = 0, maxAt = null;
  for (let j = 0; j < n; j++){
    const dz = mg.zmax[j] - mg.zmin[j];
    if (dz > TIN_MERGE_DZ && !isCross[j]){ bigDz++; if (dz > maxDz){ maxDz = dz; maxAt = { x: xs[j], y: ys[j], zMin: mg.zmin[j], zMax: mg.zmax[j] }; } }
  }
  let ox = Infinity, oy = Infinity;
  for (let i = 0; i < n; i++){ if (xs[i] < ox) ox = xs[i]; if (ys[i] < oy) oy = ys[i]; }
  const coords = new Float64Array(n * 2);
  for (let i = 0; i < n; i++){ coords[i * 2] = xs[i] - ox; coords[i * 2 + 1] = ys[i] - oy; }
  const d = delaunay(coords);
  const tri = d.triangles;
  let cdt = null;
  if (constrain && ranges.length){
    const seen = new Set(), sg = [];
    for (let r = 0; r < ranges.length; r += 2){
      for (let i = ranges[r]; i + 1 < ranges[r + 1]; i++){
        const a = mg.map[i], b = mg.map[i + 1];
        if (a === b) continue;
        const key = a < b ? a * n + b : b * n + a;
        if (seen.has(key)) continue;
        seen.add(key);
        sg.push(a, b);
      }
    }
    cdt = tinConstrain(coords, tri, d.halfedges, n, sg);
  }
  const maxEdge = opts.maxEdge > 0 ? opts.maxEdge : Infinity;
  const max2 = maxEdge * maxEdge;
  const keep = new Uint32Array(tri.length);
  let k = 0, dropped = 0;
  for (let t = 0; t < tri.length; t += 3){
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    if (maxEdge < Infinity){
      const ab = dist2(coords[2 * a], coords[2 * a + 1], coords[2 * b], coords[2 * b + 1]);
      const bc = dist2(coords[2 * b], coords[2 * b + 1], coords[2 * c], coords[2 * c + 1]);
      const ca = dist2(coords[2 * c], coords[2 * c + 1], coords[2 * a], coords[2 * a + 1]);
      if (ab > max2 || bc > max2 || ca > max2){ dropped++; continue; }
    }
    keep[k++] = a; keep[k++] = b; keep[k++] = c;
  }
  const positions = new Float64Array(n * 3);
  for (let i = 0; i < n; i++){ positions[i * 3] = xs[i]; positions[i * 3 + 1] = ys[i]; positions[i * 3 + 2] = zs[i]; }
  return { positions, indices: keep.slice(0, k), stats: { points: n, rawPoints: nRaw, triangles: k / 3, dropped },
    crossings: xr.list, merge: { merged: mg.merged, bigDz, maxDz, maxAt }, cdt };
}

function typicalSpacing(points){
  const m = points.length / 3;
  if (m < 10) return 10;
  const step = Math.max(1, Math.floor(m / 400));
  const sample = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < m; i++){
    const x = points[i * 3], y = points[i * 3 + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const area = Math.max(1, (maxX - minX) * (maxY - minY));
  const cell = Math.max(0.5, Math.sqrt(area / m) * 2);
  const grid = new Map();
  for (let i = 0; i < m; i++){
    const gx = Math.floor((points[i * 3] - minX) / cell), gy = Math.floor((points[i * 3 + 1] - minY) / cell);
    const kk = gx + ',' + gy;
    let arr = grid.get(kk); if (!arr){ arr = []; grid.set(kk, arr); } arr.push(i);
  }
  for (let i = 0; i < m; i += step){
    const x = points[i * 3], y = points[i * 3 + 1];
    const gx = Math.floor((x - minX) / cell), gy = Math.floor((y - minY) / cell);
    let best = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++){
      const arr = grid.get((gx + dx) + ',' + (gy + dy));
      if (!arr) continue;
      for (const j of arr){
        if (j === i) continue;
        const d2 = dist2(x, y, points[j * 3], points[j * 3 + 1]);
        if (d2 > 1e-6 && d2 < best) best = d2;
      }
    }
    if (best < Infinity) sample.push(Math.sqrt(best));
  }
  sample.sort((a, b) => a - b);
  return sample.length ? sample[Math.floor(sample.length / 2)] : 10;
}

const TIN_LINE_SEARCH = 30;
function tinLineSpacing(polylines){
  const segs = [];
  let ox = Infinity, oy = Infinity;
  polylines.forEach(pl => { for (let i = 0; i < pl.length; i += 3){ if (pl[i] < ox) ox = pl[i]; if (pl[i + 1] < oy) oy = pl[i + 1]; } });
  if (!Number.isFinite(ox)) return null;
  polylines.forEach((pl, li) => {
    for (let i = 0; i + 5 < pl.length; i += 3){
      const ax = pl[i] - ox, ay = pl[i + 1] - oy, bx = pl[i + 3] - ox, by = pl[i + 4] - oy;
      if (Math.abs(bx - ax) + Math.abs(by - ay) > 1e-3) segs.push(ax, ay, bx, by, li);
    }
  });
  const nS = segs.length / 5;
  if (nS < 2) return null;
  const cell = TIN_LINE_SEARCH, grid = new Map();
  for (let s = 0; s < nS; s++){
    const o = s * 5;
    const x0 = Math.floor(Math.min(segs[o], segs[o + 2]) / cell), x1 = Math.floor(Math.max(segs[o], segs[o + 2]) / cell);
    const y0 = Math.floor(Math.min(segs[o + 1], segs[o + 3]) / cell), y1 = Math.floor(Math.max(segs[o + 1], segs[o + 3]) / cell);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++){ const k = gx * 1048576 + gy; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(s); }
  }
  const step = Math.max(1, Math.floor(nS / 6000));
  const out = [];
  const R2 = TIN_LINE_SEARCH * TIN_LINE_SEARCH;
  for (let s = 0; s < nS; s += step){
    const o = s * 5, li = segs[o + 4];
    const px = (segs[o] + segs[o + 2]) / 2, py = (segs[o + 1] + segs[o + 3]) / 2;
    const gx = Math.floor(px / cell), gy = Math.floor(py / cell);
    let best = R2;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++){
      const arr = grid.get((gx + dx) * 1048576 + gy + dy);
      if (!arr) continue;
      for (const t of arr){
        const q = t * 5;
        if (segs[q + 4] === li) continue;
        const ax = segs[q], ay = segs[q + 1], ux = segs[q + 2] - ax, uy = segs[q + 3] - ay;
        const l2 = ux * ux + uy * uy;
        const f = ((px - ax) * ux + (py - ay) * uy) / l2;
        if (f <= 0.001 || f >= 0.999) continue;
        const ex = ax + ux * f - px, ey = ay + uy * f - py;
        const d2 = ex * ex + ey * ey;
        if (d2 > 1e-4 && d2 < best) best = d2;
      }
    }
    if (best < R2) out.push(Math.sqrt(best));
  }
  if (out.length < 20) return null;
  out.sort((a, b) => a - b);
  return { p10: out[Math.floor(out.length * 0.1)], med: out[Math.floor(out.length / 2)], n: out.length };
}
const TIN_MAX_POINTS = 3e6;
function tinDefaultDensify(polylines, nPoints, spacing){
  const gap = polylines.length ? tinLineSpacing(polylines) : null;
  let d = gap ? clamp(Math.round(gap.p10 * 0.5 * 2) / 2, 1, 2) : (polylines.length ? 2 : Math.round(clamp(spacing, 1, 20)));
  let len = 0, verts = 0;
  polylines.forEach(pl => { const m = pl.length / 3; verts += m; for (let i = 1; i < m; i++) len += Math.hypot(pl[i * 3] - pl[i * 3 - 3], pl[i * 3 + 1] - pl[i * 3 - 2]); });
  const room = TIN_MAX_POINTS - nPoints - verts;
  if (len > 0 && len / d > room) d = room > 0 ? Math.ceil(len / room * 2) / 2 : 0;
  return { densify: d, gap };
}
function tinBreaklineCheck(tin, polylines){
  const P = tin.positions, I = tin.indices;
  const nT = I.length / 3;
  if (!polylines.length || !nT) return { crossEdges: 0, edges: 0, crossTri: 0, triangles: nT, pct: 0 };
  const ox = P[0], oy = P[1];
  const segs = [];
  polylines.forEach(pl => {
    for (let i = 0; i + 5 < pl.length; i += 3){
      const ax = pl[i] - ox, ay = pl[i + 1] - oy, bx = pl[i + 3] - ox, by = pl[i + 4] - oy;
      if (Math.abs(bx - ax) + Math.abs(by - ay) > 1e-3) segs.push(ax, ay, bx, by);
    }
  });
  const nS = segs.length / 4;
  const cell = 10, grid = new Map();
  for (let s = 0; s < nS; s++){
    const o = s * 4;
    const x0 = Math.floor(Math.min(segs[o], segs[o + 2]) / cell), x1 = Math.floor(Math.max(segs[o], segs[o + 2]) / cell);
    const y0 = Math.floor(Math.min(segs[o + 1], segs[o + 3]) / cell), y1 = Math.floor(Math.max(segs[o + 1], segs[o + 3]) / cell);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++){ const k = gx * 1048576 + gy; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(s); }
  }
  const X = new Float64Array(P.length / 3), Y = new Float64Array(P.length / 3);
  for (let i = 0; i < X.length; i++){ X[i] = P[i * 3] - ox; Y[i] = P[i * 3 + 1] - oy; }
  const crosses = (i, j) => {
    const ax = X[i], ay = Y[i], bx = X[j], by = Y[j];
    const lab = Math.hypot(bx - ax, by - ay);
    const x0 = Math.floor(Math.min(ax, bx) / cell), x1 = Math.floor(Math.max(ax, bx) / cell);
    const y0 = Math.floor(Math.min(ay, by) / cell), y1 = Math.floor(Math.max(ay, by) / cell);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++){
      const arr = grid.get(gx * 1048576 + gy);
      if (!arr) continue;
      for (const s of arr){
        const o = s * 4, cx = segs[o], cy = segs[o + 1], dx = segs[o + 2], dy = segs[o + 3];
        if (Math.max(cx, dx) < Math.min(ax, bx) || Math.min(cx, dx) > Math.max(ax, bx) || Math.max(cy, dy) < Math.min(ay, by) || Math.min(cy, dy) > Math.max(ay, by)) continue;
        const e1 = 1e-3 * lab, e2 = 1e-3 * Math.hypot(dx - cx, dy - cy);
        const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
        if (!((d1 > e1 && d2 < -e1) || (d1 < -e1 && d2 > e1))) continue;
        const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
        if ((d3 > e2 && d4 < -e2) || (d3 < -e2 && d4 > e2)) return true;
      }
    }
    return false;
  };
  const seen = new Map();
  let crossTri = 0, crossEdges = 0, edges = 0;
  const edgeX = new Uint8Array(I.length);
  for (let t = 0; t < I.length; t += 3){
    for (let e = 0; e < 3; e++){
      const i = I[t + e], j = I[t + (e + 1) % 3];
      const lo = i < j ? i : j, hi = i < j ? j : i;
      const key = lo * 4194304 + hi;
      let v = seen.get(key);
      if (v === undefined){ v = crosses(lo, hi) ? 1 : 0; seen.set(key, v); edges++; if (v) crossEdges++; }
      else seen.delete(key);
      edgeX[t + e] = v;
    }
    if (edgeX[t] || edgeX[t + 1] || edgeX[t + 2]) crossTri++;
  }
  return { crossEdges, edges, crossTri, triangles: nT, pct: crossTri / nT * 100 };
}
const TIN_CROSS_WARN_PCT = 1;
