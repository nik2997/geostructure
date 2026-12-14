class GrowF64 {
  constructor(cap){ this.a = new Float64Array(cap || 1024); this.n = 0; }
  ensure(k){
    if (this.n + k <= this.a.length) return;
    let cap = this.a.length * 2;
    while (cap < this.n + k) cap *= 2;
    const b = new Float64Array(cap); b.set(this.a.subarray(0, this.n)); this.a = b;
  }
  push3(x, y, z){ this.ensure(3); const a = this.a, n = this.n; a[n] = x; a[n + 1] = y; a[n + 2] = z; this.n = n + 3; }
  pushArr(arr){ this.ensure(arr.length); this.a.set(arr, this.n); this.n += arr.length; }
  get length(){ return this.n; }
  view(){ return this.a.subarray(0, this.n); }
}

function aciToHex(i){
  i = Math.abs(i | 0);
  const base = { 1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff',
    7: '#2b2b2b', 8: '#808080', 9: '#c0c0c0', 250: '#333333', 251: '#505050', 252: '#696969',
    253: '#828282', 254: '#bebebe', 255: '#ffffff', 0: '#2b2b2b', 256: '#2b2b2b' };
  if (base[i]) return base[i];
  if (i >= 10 && i <= 249){
    const h = Math.floor((i - 10) / 10) * 15;
    const k = i % 10;
    const v = [255, 165, 127, 76, 38][Math.floor(k / 2)] / 255;
    const s = k % 2 === 0 ? 1 : 0.5;
    const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60){ r = c; g = x; } else if (h < 120){ r = x; g = c; } else if (h < 180){ g = c; b = x; }
    else if (h < 240){ g = x; b = c; } else if (h < 300){ r = x; b = c; } else { r = c; b = x; }
    return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }
  return '#2b2b2b';
}

function dxfParseInt(b, s, e){
  let i = s, neg = false;
  if (b[i] === 45){ neg = true; i++; } else if (b[i] === 43) i++;
  let v = 0;
  for (; i < e; i++){ const c = b[i]; if (c < 48 || c > 57) break; v = v * 10 + (c - 48); }
  return neg ? -v : v;
}
function dxfParseFloat(b, s, e){
  let i = s, neg = false;
  if (b[i] === 45){ neg = true; i++; } else if (b[i] === 43) i++;
  let v = 0;
  while (i < e){ const c = b[i]; if (c < 48 || c > 57) break; v = v * 10 + (c - 48); i++; }
  if (i < e && (b[i] === 46 || b[i] === 44)){
    i++;
    let f = 0, scale = 1;
    while (i < e){ const c = b[i]; if (c < 48 || c > 57) break; f = f * 10 + (c - 48); scale *= 10; i++; }
    v += f / scale;
  }
  if (i < e && (b[i] === 101 || b[i] === 69)){
    i++;
    let eneg = false;
    if (b[i] === 45){ eneg = true; i++; } else if (b[i] === 43) i++;
    let ex = 0;
    while (i < e){ const c = b[i]; if (c < 48 || c > 57) break; ex = ex * 10 + (c - 48); i++; }
    v *= Math.pow(10, eneg ? -ex : ex);
  }
  return neg ? -v : v;
}

const DXF_UTF8 = new TextDecoder('utf-8', { fatal: true });
const DXF_CP1251 = new TextDecoder('windows-1251');
function dxfString(b, s, e, cp){
  let ascii = true;
  for (let i = s; i < e; i++) if (b[i] > 127){ ascii = false; break; }
  let str;
  if (ascii){
    str = '';
    for (let i = s; i < e; i++) str += String.fromCharCode(b[i]);
  } else if (cp === 'utf-8'){
    try { str = DXF_UTF8.decode(b.subarray(s, e)); } catch (err){ str = DXF_CP1251.decode(b.subarray(s, e)); }
  } else {
    str = DXF_CP1251.decode(b.subarray(s, e));
  }
  if (str.indexOf('\\U+') >= 0) str = str.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  return str;
}

function ocsMatrix(nx, ny, nz){
  if (nx == null && ny == null && nz == null) return null;
  nx = Number(nx) || 0; ny = Number(ny) || 0; nz = nz == null ? 1 : (Number(nz) || 0);
  const len = Math.hypot(nx, ny, nz);
  if (!(len > 0)) return null;
  nx /= len; ny /= len; nz /= len;
  if (Math.abs(nx) < 1e-12 && Math.abs(ny) < 1e-12 && nz > 0) return null;
  let ax, ay, az;
  if (Math.abs(nx) < 1 / 64 && Math.abs(ny) < 1 / 64){ ax = nz; ay = 0; az = -nx; }
  else { ax = -ny; ay = nx; az = 0; }
  const al = Math.hypot(ax, ay, az) || 1;
  ax /= al; ay /= al; az /= al;
  const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
  return [ax, ay, az, bx, by, bz, nx, ny, nz];
}

async function parseDxf(bytes, onProgress){
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 22));
  if (head.startsWith('AutoCAD Binary DXF'))
    throw new Error('Двоичный DXF не поддерживается. Сохраните файл как текстовый (ASCII) DXF.');
  const n = bytes.length;
  let pos = 0;
  let ls = 0, le = 0;
  const nextLine = () => {
    if (pos >= n) return false;
    let e = bytes.indexOf(10, pos);
    if (e < 0) e = n;
    let s = pos;
    pos = e + 1;
    while (s < e && (bytes[s] === 32 || bytes[s] === 9)) s++;
    let ee = e;
    while (ee > s && (bytes[ee - 1] === 13 || bytes[ee - 1] === 32 || bytes[ee - 1] === 9)) ee--;
    ls = s; le = ee;
    return true;
  };

  let codepage = 'utf-8';
  let version = '';
  const layerTable = new Map();
  const blocks = new Map();
  const layers = new Map();
  const counts = { faces: 0, segments: 0, points: 0, polylines: 0, inserts: 0 };
  const skipped = {};
  const bbox = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };

  const getLayer = (name) => {
    let L = layers.get(name);
    if (!L){
      const def = layerTable.get(name);
      L = { name, color: def ? def.color : '#2b2b2b', off: def ? def.off : false,
        tris: new GrowF64(4096), lines: new GrowF64(1024), points: new GrowF64(1024), polylines: [] };
      layers.set(name, L);
    }
    return L;
  };
  const grow = (x, y, z) => {
    if (x < bbox.minX) bbox.minX = x; if (x > bbox.maxX) bbox.maxX = x;
    if (y < bbox.minY) bbox.minY = y; if (y > bbox.maxY) bbox.maxY = y;
    if (z < bbox.minZ) bbox.minZ = z; if (z > bbox.maxZ) bbox.maxZ = z;
  };

  const tx = (M, x, y, z) => M ? [M[0] * x + M[1] * y + M[2] * z + M[3], M[4] * x + M[5] * y + M[6] * z + M[7], M[8] * x + M[9] * y + M[10] * z + M[11]] : [x, y, z];
  const outTri = (layer, a, b, c) => {
    const L = getLayer(layer);
    L.tris.ensure(9);
    L.tris.push3(a[0], a[1], a[2]); L.tris.push3(b[0], b[1], b[2]); L.tris.push3(c[0], c[1], c[2]);
    grow(a[0], a[1], a[2]); grow(b[0], b[1], b[2]); grow(c[0], c[1], c[2]);
    counts.faces++;
  };
  const outPolyline = (layer, pts, closed) => {
    if (pts.length < 2) return;
    const L = getLayer(layer);
    const flat = new Float64Array((pts.length + (closed ? 1 : 0)) * 3);
    pts.forEach((p, i) => { flat[i * 3] = p[0]; flat[i * 3 + 1] = p[1]; flat[i * 3 + 2] = p[2]; grow(p[0], p[1], p[2]); });
    if (closed){ const k = pts.length * 3; flat[k] = pts[0][0]; flat[k + 1] = pts[0][1]; flat[k + 2] = pts[0][2]; }
    L.polylines.push(flat);
    const m = flat.length / 3;
    L.lines.ensure((m - 1) * 6);
    for (let i = 1; i < m; i++){
      L.lines.push3(flat[(i - 1) * 3], flat[(i - 1) * 3 + 1], flat[(i - 1) * 3 + 2]);
      L.lines.push3(flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]);
    }
    counts.segments += m - 1;
    counts.polylines++;
  };
  const outPoint = (layer, p) => {
    getLayer(layer).points.push3(p[0], p[1], p[2]);
    grow(p[0], p[1], p[2]);
    counts.points++;
  };
  const ocsPts = (rec, pts2) => {
    const O = ocsMatrix(rec.ex, rec.ey, rec.ez);
    if (!O) return pts2;
    return pts2.map(([x, y, z]) => [x * O[0] + y * O[3] + z * O[6], x * O[1] + y * O[4] + z * O[7], x * O[2] + y * O[5] + z * O[8]]);
  };
  const layerOf = (rec, parentLayer) => (rec.layer === '0' && parentLayer) ? parentLayer : (rec.layer || '0');
  const DXF_ARC_TOL = 0.02;
  const arcSteps = (r, sweep) => {
    const byTol = r > DXF_ARC_TOL ? 2 * Math.acos(1 - DXF_ARC_TOL / r) : Math.PI / 2;
    return clamp(Math.ceil(Math.abs(sweep) / Math.min(byTol, deg2rad(5))), 1, 720);
  };
  const bulgePts = (p, q, b) => {
    const th = 4 * Math.atan(b);
    const dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy);
    if (!(c > 1e-9) || Math.abs(th) < 1e-9) return [];
    const ux = dx / c, uy = dy / c, k = c / 2 / Math.tan(th / 2);
    const cx = (p[0] + q[0]) / 2 - uy * k, cy = (p[1] + q[1]) / 2 + ux * k;
    const r = Math.hypot(p[0] - cx, p[1] - cy), a1 = Math.atan2(p[1] - cy, p[0] - cx);
    const n = arcSteps(r, th), out = [];
    for (let i = 1; i < n; i++){
      const t = i / n, a = a1 + th * t;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a), p[2] + (q[2] - p[2]) * t]);
    }
    return out;
  };
  const withArcs = (pts, bulgeAt, closed) => {
    const out = [];
    const m = pts.length;
    for (let i = 0; i < m; i++){
      out.push(pts[i]);
      const b = bulgeAt(i);
      if (b && (i + 1 < m || closed)) bulgePts(pts[i], pts[(i + 1) % m], b).forEach(q => out.push(q));
    }
    return out;
  };

  const emit = (rec, M, parentLayer, depth) => {
    const layer = layerOf(rec, parentLayer);
    switch (rec.type){
      case '3DFACE': {
        const p = rec.c;
        const A = tx(M, p[0], p[1], p[2]), B = tx(M, p[3], p[4], p[5]), C = tx(M, p[6], p[7], p[8]), D = tx(M, p[9], p[10], p[11]);
        outTri(layer, A, B, C);
        if (Math.abs(p[9] - p[6]) + Math.abs(p[10] - p[7]) + Math.abs(p[11] - p[8]) > 1e-9) outTri(layer, A, C, D);
        break;
      }
      case 'LINE':
        outPolyline(layer, [tx(M, rec.c[0], rec.c[1], rec.c[2]), tx(M, rec.c[3], rec.c[4], rec.c[5])], false);
        break;
      case 'POINT':
        outPoint(layer, tx(M, rec.c[0], rec.c[1], rec.c[2]));
        break;
      case 'LWPOLYLINE': {
        let pts = [];
        for (let i = 0; i < rec.xs.length; i++) pts.push([rec.xs[i], rec.ys[i] ?? 0, rec.elev || 0]);
        const closed = (rec.f70 & 1) === 1;
        if (rec.bulge) pts = withArcs(pts, i => rec.bulge[i] || 0, closed);
        outPolyline(layer, ocsPts(rec, pts).map(p => tx(M, p[0], p[1], p[2])), closed);
        break;
      }
      case 'ARC': case 'CIRCLE': {
        const c = rec.c || [0, 0, 0], r = rec.r;
        if (!(r > 0)) break;
        const a1 = rec.type === 'ARC' ? deg2rad(rec.rot || 0) : 0;
        let sweep = rec.type === 'ARC' ? deg2rad((rec.a2 ?? 360) - (rec.rot || 0)) : 2 * Math.PI;
        if (rec.type === 'ARC'){ while (sweep <= 0) sweep += 2 * Math.PI; }
        const n = arcSteps(r, sweep), pts = [];
        for (let i = 0; i <= n; i++){
          if (rec.type === 'CIRCLE' && i === n) break;
          const a = a1 + sweep * i / n;
          pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2]]);
        }
        outPolyline(layer, ocsPts(rec, pts).map(p => tx(M, p[0], p[1], p[2])), rec.type === 'CIRCLE');
        break;
      }
      case 'POLYLINE_FULL': emitPolyline(rec, M, layer); break;
      case 'MESH': {
        const vs = [];
        for (let i = 0; i < rec.xs.length; i++) vs.push(tx(M, rec.xs[i], rec.ys[i] ?? 0, rec.zs[i] ?? 0));
        const fl = rec.faceList || [];
        for (let i = 0; i < fl.length;){
          const cnt = fl[i++];
          const idx = fl.slice(i, i + cnt); i += cnt;
          for (let k = 1; k + 1 < idx.length; k++){
            const a = vs[idx[0]], b = vs[idx[k]], c = vs[idx[k + 1]];
            if (a && b && c) outTri(layer, a, b, c);
          }
        }
        break;
      }
      case 'INSERT': {
        const blk = blocks.get(rec.name);
        if (!blk || depth > 8) break;
        counts.inserts++;
        const sx = rec.sx ?? 1, sy = rec.sy ?? 1, sz = rec.sz ?? 1;
        const r = deg2rad(rec.rot || 0), c = Math.cos(r), s = Math.sin(r);
        const [bx, by, bz] = blk.base;
        let ins = [rec.c[0], rec.c[1], rec.c[2]];
        const O = ocsMatrix(rec.ex, rec.ey, rec.ez);
        let L = [c * sx, -s * sy, 0, 0, s * sx, c * sy, 0, 0, 0, 0, sz, 0];
        L[3] = -(L[0] * bx + L[1] * by + L[2] * bz) + ins[0];
        L[7] = -(L[4] * bx + L[5] * by + L[6] * bz) + ins[1];
        L[11] = -(L[8] * bx + L[9] * by + L[10] * bz) + ins[2];
        if (O){
          const R = [O[0], O[3], O[6], 0, O[1], O[4], O[7], 0, O[2], O[5], O[8], 0];
          L = mul34(R, L);
        }
        const MM = M ? mul34(M, L) : L;
        blk.items.forEach(it => emit(it, MM, layer, depth + 1));
        break;
      }
    }
  };
  function mul34(A, B){
    const o = new Array(12);
    for (let r = 0; r < 3; r++){
      for (let c = 0; c < 4; c++){
        o[r * 4 + c] = A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c] + (c === 3 ? A[r * 4 + 3] : 0);
      }
    }
    return o;
  }
  const emitPolyline = (rec, M, layer) => {
    const f = rec.head.f70 | 0;
    const verts = rec.vertices;
    if (f & 64){
      const coords = [];
      const faces = [];
      verts.forEach(v => {
        const vf = v.f70 | 0;
        if ((vf & 128) && !(vf & 64)) faces.push([v.i71, v.i72, v.i73, v.i74]);
        else coords.push(tx(M, v.c[0], v.c[1], v.c[2]));
      });
      faces.forEach(fc => {
        const idx = fc.filter(x => x).map(x => Math.abs(x) - 1);
        for (let k = 1; k + 1 < idx.length; k++){
          const a = coords[idx[0]], b = coords[idx[k]], c = coords[idx[k + 1]];
          if (a && b && c) outTri(layer, a, b, c);
        }
      });
      return;
    }
    if (f & 16){
      const m = rec.head.i71 | 0, nn = rec.head.i72 | 0;
      const P = verts.map(v => tx(M, v.c[0], v.c[1], v.c[2]));
      if (m < 2 || nn < 2 || P.length < m * nn) return;
      const closedM = !!(f & 1), closedN = !!(f & 32);
      for (let i = 0; i < m - 1 + (closedM ? 1 : 0); i++){
        for (let j = 0; j < nn - 1 + (closedN ? 1 : 0); j++){
          const i1 = (i + 1) % m, j1 = (j + 1) % nn;
          const a = P[i * nn + j], b = P[i1 * nn + j], c = P[i1 * nn + j1], d = P[i * nn + j1];
          outTri(layer, a, b, c); outTri(layer, a, c, d);
        }
      }
      return;
    }
    let pts;
    if (f & 8) pts = verts.map(v => [v.c[0], v.c[1], v.c[2]]);
    else {
      const elev = rec.head.c ? rec.head.c[2] : 0;
      let p2 = verts.map(v => [v.c[0], v.c[1], elev]);
      if (verts.some(v => v.bulge)) p2 = withArcs(p2, i => verts[i].bulge || 0, (f & 1) === 1);
      pts = ocsPts(rec.head, p2);
    }
    outPolyline(layer, pts.map(p => tx(M, p[0], p[1], p[2])), (f & 1) === 1);
  };

  let section = null;
  let rec = null;
  let curBlock = null;
  let curPoly = null;
  let headerVar = null;
  let tableName = null;
  let pairs = 0;

  const deliver = (r) => {
    if (section === 'BLOCKS'){ if (curBlock) curBlock.items.push(r); }
    else if (section === 'ENTITIES') emit(r, null, null, 0);
  };
  const finish = () => {
    if (!rec) return;
    const r = rec; rec = null;
    if (section === 'HEADER') return;
    if (section === 'TABLES'){
      if (r.type === 'TABLE') tableName = r.name || null;
      else if (r.type === 'LAYER' && tableName === 'LAYER' && r.name != null){
        const color = r.tc != null ? rgbToHex((r.tc >> 16) & 255, (r.tc >> 8) & 255, r.tc & 255) : aciToHex(r.color ?? 7);
        layerTable.set(r.name, { color, off: (r.color ?? 7) < 0 || !!(r.f70 & 1) });
      }
      return;
    }
    if (section !== 'BLOCKS' && section !== 'ENTITIES') return;
    switch (r.type){
      case 'BLOCK':
        curBlock = { name: r.name, base: r.c ? [r.c[0], r.c[1], r.c[2]] : [0, 0, 0], items: [] };
        return;
      case 'ENDBLK':
        if (curBlock && curBlock.name != null) blocks.set(curBlock.name, curBlock);
        curBlock = null;
        return;
      case 'POLYLINE':
        curPoly = { type: 'POLYLINE_FULL', layer: r.layer, head: r, vertices: [] };
        return;
      case 'VERTEX':
        if (curPoly) curPoly.vertices.push(r);
        return;
      case 'SEQEND':
        if (curPoly){ const p = curPoly; curPoly = null; deliver(p); }
        return;
      case '3DFACE': case 'LINE': case 'POINT': case 'LWPOLYLINE': case 'MESH': case 'INSERT': case 'ARC': case 'CIRCLE':
        deliver(r);
        return;
      default:
        skipped[r.type] = (skipped[r.type] || 0) + 1;
    }
  };

  while (nextLine()){
    const code = dxfParseInt(bytes, ls, le);
    if (!nextLine()) break;
    if (++pairs % 250000 === 0 && onProgress){ onProgress(pos / n); await nextTick(); }
    if (code === 0){
      finish();
      const val = dxfString(bytes, ls, le, codepage);
      if (val === 'SECTION'){ section = '?'; continue; }
      if (val === 'ENDSEC'){ section = null; continue; }
      if (val === 'EOF') break;
      rec = { type: val, layer: '0', c: null, xs: null, ys: null, zs: null };
      continue;
    }
    if (section === '?'){
      if (code === 2) section = dxfString(bytes, ls, le, codepage).toUpperCase();
      continue;
    }
    if (section === 'HEADER'){
      if (code === 9){ headerVar = dxfString(bytes, ls, le, codepage); continue; }
      if (headerVar === '$ACADVER' && code === 1){
        version = dxfString(bytes, ls, le, codepage);
        const num = parseInt(version.replace(/\D/g, ''), 10);
        codepage = num >= 1021 ? 'utf-8' : 'cp';
      } else if (headerVar === '$DWGCODEPAGE' && code === 3){
        const cp = dxfString(bytes, ls, le, codepage).toUpperCase();
        if (codepage !== 'utf-8') codepage = /1251|RUS/.test(cp) ? 'cp' : (/UTF/.test(cp) ? 'utf-8' : 'cp');
      }
      continue;
    }
    if (!rec) continue;
    switch (code){
      case 8: rec.layer = dxfString(bytes, ls, le, codepage); break;
      case 2: rec.name = dxfString(bytes, ls, le, codepage); break;
      case 62: rec.color = dxfParseInt(bytes, ls, le); break;
      case 420: rec.tc = dxfParseInt(bytes, ls, le); break;
      case 70: rec.f70 = dxfParseInt(bytes, ls, le); break;
      case 71: rec.i71 = dxfParseInt(bytes, ls, le); break;
      case 72: rec.i72 = dxfParseInt(bytes, ls, le); break;
      case 73: rec.i73 = dxfParseInt(bytes, ls, le); break;
      case 74: rec.i74 = dxfParseInt(bytes, ls, le); break;
      case 93: if (rec.type === 'MESH'){ rec.faceLeft = dxfParseInt(bytes, ls, le); rec.faceList = []; } break;
      case 90:
        if (rec.type === 'MESH' && rec.faceLeft > 0){ rec.faceList.push(dxfParseInt(bytes, ls, le)); rec.faceLeft--; }
        break;
      case 38: rec.elev = dxfParseFloat(bytes, ls, le); break;
      case 41: rec.sx = dxfParseFloat(bytes, ls, le); break;
      case 42:
        if (rec.type === 'INSERT') rec.sy = dxfParseFloat(bytes, ls, le);
        else if (rec.type === 'LWPOLYLINE' && rec.xs){ (rec.bulge || (rec.bulge = {}))[rec.xs.length - 1] = dxfParseFloat(bytes, ls, le); }
        else if (rec.type === 'VERTEX') rec.bulge = dxfParseFloat(bytes, ls, le);
        break;
      case 40: if (rec.type === 'ARC' || rec.type === 'CIRCLE') rec.r = dxfParseFloat(bytes, ls, le); break;
      case 51: if (rec.type === 'ARC') rec.a2 = dxfParseFloat(bytes, ls, le); break;
      case 43: rec.sz = dxfParseFloat(bytes, ls, le); break;
      case 50: rec.rot = dxfParseFloat(bytes, ls, le); break;
      case 210: rec.ex = dxfParseFloat(bytes, ls, le); break;
      case 220: rec.ey = dxfParseFloat(bytes, ls, le); break;
      case 230: rec.ez = dxfParseFloat(bytes, ls, le); break;
      default:
        if (code >= 10 && code <= 13){
          const v = dxfParseFloat(bytes, ls, le);
          if (rec.type === 'LWPOLYLINE' || rec.type === 'MESH'){ (rec.xs || (rec.xs = [])).push(v); }
          else { (rec.c || (rec.c = new Array(12).fill(0)))[(code - 10) * 3] = v; }
        } else if (code >= 20 && code <= 23){
          const v = dxfParseFloat(bytes, ls, le);
          if (rec.type === 'LWPOLYLINE' || rec.type === 'MESH'){ (rec.ys || (rec.ys = [])).push(v); }
          else { (rec.c || (rec.c = new Array(12).fill(0)))[(code - 20) * 3 + 1] = v; }
        } else if (code >= 30 && code <= 33){
          const v = dxfParseFloat(bytes, ls, le);
          if (rec.type === 'MESH'){ (rec.zs || (rec.zs = [])).push(v); }
          else if (rec.type !== 'LWPOLYLINE'){ (rec.c || (rec.c = new Array(12).fill(0)))[(code - 30) * 3 + 2] = v; }
        }
    }
  }
  finish();
  if (curPoly){ const p = curPoly; curPoly = null; if (section === 'ENTITIES' || !section) emit(p, null, null, 0); }
  if (onProgress) onProgress(1);
  for (const [name, L] of layers){
    if (!L.tris.length && !L.lines.length && !L.points.length) layers.delete(name);
  }
  return { layers, counts, skipped, bbox, version };
}

function parseXyzText(text){
  const pts = new GrowF64(65536);
  const bbox = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  let skipped = 0;
  const lines = text.split(/\r?\n/);
  for (const raw of lines){
    const line = raw.trim();
    if (!line) continue;
    let parts;
    if (line.includes(';')) parts = line.split(';');
    else if (line.includes('\t')) parts = line.split('\t');
    else if (/\d,\d/.test(line) && !/\s/.test(line)) parts = line.split(',');
    else parts = line.split(/[\s,]+/);
    const nums = [];
    for (const p of parts){
      const v = Number(String(p).trim().replace(',', '.'));
      if (p.trim() !== '' && Number.isFinite(v)) nums.push(v);
      if (nums.length === 3) break;
    }
    if (nums.length < 3){ skipped++; continue; }
    const [x, y, z] = nums;
    pts.push3(x, y, z);
    if (x < bbox.minX) bbox.minX = x; if (x > bbox.maxX) bbox.maxX = x;
    if (y < bbox.minY) bbox.minY = y; if (y > bbox.maxY) bbox.maxY = y;
    if (z < bbox.minZ) bbox.minZ = z; if (z > bbox.maxZ) bbox.maxZ = z;
  }
  return { points: pts, bbox, skipped };
}
