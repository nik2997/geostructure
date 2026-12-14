const SNAPSHOT_SIZE = 2000;
let snapshotLegendBoxes = [];

function renderPlotAtSize(size){
  const savedW = canvas.width, savedH = canvas.height;
  isExporting = true;
  canvas.width = size;
  canvas.height = size;
  plotExportRender = true;
  try { render(false); } finally { plotExportRender = false; }
  const shot = document.createElement('canvas');
  shot.width = size;
  shot.height = size;
  shot.getContext('2d').drawImage(canvas, 0, 0);
  canvas.width = savedW;
  canvas.height = savedH;
  isExporting = false;
  render();
  return shot;
}
function subsetTitle(){
  const base = itemTitle(liveTabId());
  const w = windowRange();
  return w ? base + ', ' + windowLabelText(w) : base;
}
function subsetSourcesText(subset){
  const ids = Array.from(new Set(subset.map(r => r.ds)));
  const names = ids.map(dsName);
  if (names.length <= 3) return names.join(', ');
  return names.slice(0, 3).join(', ') + ' и ещё ' + (names.length - 3);
}
function kinConditionText(){
  if (!kin.show) return '';
  const res = kinCompute();
  const parts = ['Кинематика: ' + ({ planar: 'плоское скольжение', wedge: 'клиновое', topple: 'изгибное опрокидывание' })[kin.mode], 'φ = ' + kin.phi + '°'];
  if (kin.slopeSrc === 'manual') parts.push('откос ' + fmtAngle(kin.slopeDip) + '/' + String(Math.round(kin.slopeDipDir)).padStart(3, '0'));
  else {
    const L = analysisLayer();
    parts.push('откос по поверхности' + (L ? ' «' + L.name + '»' : '') + ', R ' + slopeOpts.radius + ' м');
  }
  if (res && res.total){
    if (kin.mode === 'wedge' && res.wedge){
      const w = res.wedge;
      parts.push('пары ближе ' + fmtTrim(w.radius, 1) + ' м' + (Number(kin.wedgeMinAngle) ? ', угол между плоскостями ≥ ' + fmtTrim(Number(kin.wedgeMinAngle), 1) + '°' : ''),
        'критичных пар ' + fmtNum(w.pairs ? 100 * w.critPairs / w.pairs : 0, 1) + '% (' + w.critPairs + ' из ' + w.pairs + (w.rate < 1 ? ', выборка пар ' + fmtNum(w.rate * 100, 0) + '%' : '') + ')');
    }
    else parts.push('критично ' + res.crit + ' из ' + (res.total - res.noSlope) + ' (' + fmtNum((res.total - res.noSlope) ? 100 * res.crit / (res.total - res.noSlope) : 0, 0) + '%)');
  }
  return parts.join(', ');
}
function snapshotConditions(){
  const lines = [];
  const fs = getFilterSummary();
  if (fs) lines.push('Фильтры: ' + fs);
  if (terzaghiActive()){
    const how = [];
    if (holes.length) how.push('скважины');
    if (tzMapMode !== 'none') how.push('картирование — ' + (tzMapMode === 'window' ? 'окно на откосе' : 'линия вдоль откоса'));
    lines.push('Поправка Терцаги (' + how.join(', ') + '), мин. угол ' + terzaghiMinAngleDeg + '°');
  }
  const k = kinConditionText();
  if (k) lines.push(k);
  if (!isContourOff()) lines.push('Контур: ' + contourCalcText(false));
  lines.push(projConditionText());
  return lines;
}
function drawSnapshotScale(c, rightEdge, top, height, scale, model){
  if (!model) return;
  const barW = Math.round(16 * scale);
  const x = Math.round(rightEdge - barW);
  const font = Math.round(15 * scale);
  const lineH = Math.round(font * 1.25);
  c.save();
  paintScaleBar(c, x, top, barW, height, model, true);
  c.strokeStyle = tcol('rgba(0,0,0,0.18)', 'rgba(255,255,255,0.2)');
  c.lineWidth = Math.max(1, scale);
  c.strokeRect(x + 0.5, top + 0.5, barW, height);
  c.fillStyle = tcol('#6f726d', '#9a9e98');
  c.font = font + 'px ' + canvasFontFamily();
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  model.ticks.forEach(t => c.fillText(t.text, x - 7 * scale, top + (height - 1) * (1 - t.frac)));
  const labelW = Math.max(c.measureText('100%').width, ...model.ticks.map(t => c.measureText(t.text).width));
  c.textAlign = 'left';
  c.textBaseline = 'bottom';
  c.fillText('Плотность', x - 7 * scale - labelW, top - font * 0.9);
  c.textBaseline = 'top';
  model.units.forEach((u, i) => c.fillText(u, x - 7 * scale - labelW, top + height + font * 0.6 + i * lineH));
  c.restore();
}
function drawSnapshotLegend(c, right, top, scale, subset){
  const info = legendInfo();
  if (!info || !subset.length) return top;
  const font = Math.round(16 * scale);
  const rowH = Math.round(25 * scale);
  const swatch = Math.round(14 * scale);
  const pad = 12 * scale;
  const title = info.field.name;
  c.save();
  c.font = '600 ' + font + 'px ' + canvasFontFamily();
  let boxW, boxH, drawBody;
  if (info.categorical){
    const counts = new Map();
    subset.forEach(r => { const v = fieldText(r, info.field); counts.set(v, (counts.get(v) || 0) + 1); });
    let values = info.values.filter(v => counts.get(v));
    if (!values.length){ c.restore(); return top; }
    let more = 0;
    if (values.length > 24){ more = values.length - 23; values = values.slice(0, 23); }
    const label = v => v === '' ? '(пусто)' : v;
    c.font = font + 'px ' + canvasFontFamily();
    const nameW = Math.max(...values.map(v => c.measureText(label(v)).width), more ? c.measureText('… ещё ' + more).width : 0);
    const cntW = Math.max(...values.map(v => c.measureText(String(counts.get(v))).width));
    c.font = '600 ' + font + 'px ' + canvasFontFamily();
    boxW = Math.max(c.measureText(title).width, swatch + 8 * scale + nameW + 18 * scale + cntW) + 2 * pad;
    boxH = rowH * (values.length + 1 + (more ? 1 : 0)) + 12 * scale;
    drawBody = (x) => {
      values.forEach((v, i) => {
        const y = top + 6 * scale + rowH * (i + 1) + rowH / 2;
        c.fillStyle = info.colorMap.get(v) || '#c9ccc6';
        roundRectPath(x + pad, y - swatch / 2, swatch, swatch, 3 * scale, c);
        c.fill();
        c.strokeStyle = tcol('rgba(60,60,60,0.55)', 'rgba(210,212,208,0.45)'); c.lineWidth = Math.max(1, scale); c.stroke();
        c.fillStyle = tcol('#1f1f1b', '#e3e5e0');
        c.font = font + 'px ' + canvasFontFamily();
        c.textAlign = 'left';
        c.fillText(label(v), x + pad + swatch + 8 * scale, y);
        c.fillStyle = tcol('#6f726d', '#9a9e98');
        c.textAlign = 'right';
        c.fillText(String(counts.get(v)), x + boxW - pad, y);
      });
      if (more){
        c.fillStyle = tcol('#6f726d', '#9a9e98'); c.textAlign = 'left';
        c.fillText('… ещё ' + more, x + pad, top + 6 * scale + rowH * (values.length + 1) + rowH / 2);
      }
    };
  } else {
    const barW = Math.round(260 * scale), barH = Math.round(14 * scale);
    const fmt = v => info.field.kind === 'date' ? formatDays(v) : fmtNum(v, Math.abs(v) >= 100 ? 0 : 1);
    boxW = Math.max(c.measureText(title).width, barW) + 2 * pad;
    boxH = rowH + barH + rowH + 18 * scale;
    drawBody = (x) => {
      const by = top + 6 * scale + rowH + 4 * scale;
      for (let i = 0; i < barW; i++){
        const [r, g, b] = rampRGB(legend.ramp, i / (barW - 1));
        c.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
        c.fillRect(x + pad + i, by, 1, barH);
      }
      c.strokeStyle = tcol('rgba(0,0,0,0.2)', 'rgba(255,255,255,0.22)'); c.lineWidth = Math.max(1, scale);
      c.strokeRect(x + pad + 0.5, by + 0.5, barW, barH);
      c.font = font + 'px ' + canvasFontFamily();
      c.fillStyle = tcol('#1f1f1b', '#e3e5e0');
      c.textBaseline = 'top';
      c.textAlign = 'left'; c.fillText(fmt(info.min), x + pad, by + barH + 5 * scale);
      c.textAlign = 'right'; c.fillText(fmt(info.max), x + pad + barW, by + barH + 5 * scale);
      c.textBaseline = 'middle';
    };
  }
  const x = right - boxW;
  c.fillStyle = tcol('rgba(255,255,255,0.92)', 'rgba(30,33,38,0.92)');
  c.strokeStyle = tcol('#d5d8d1', '#3a3e44');
  c.lineWidth = Math.max(1, scale);
  roundRectPath(x, top, boxW, boxH, 10 * scale, c);
  c.fill();
  c.stroke();
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = tcol('#6f726d', '#9a9e98');
  c.font = '600 ' + font + 'px ' + canvasFontFamily();
  c.fillText(title, x + pad, top + 6 * scale + rowH / 2);
  drawBody(x);
  c.restore();
  snapshotLegendBoxes.push({ x, y: top, w: boxW, h: boxH });
  return top + boxH + 12 * scale;
}
let snapshotSizeOverride = 0, snapshotLock = null, snapshotLockKey = 0;
function buildSnapshotCanvas(){
  const size = snapshotSizeOverride || SNAPSHOT_SIZE;
  const scale = size / 1000;
  const M = 26 * scale;
  const subset = getSubset();
  const probe = document.createElement('canvas');
  probe.width = size; probe.height = size;
  const pc = probe.getContext('2d');

  const nameFont = Math.round(30 * scale), lineFont = Math.round(22 * scale);
  const nMap = subset.filter(r => r.src !== 'hole').length, nHole = subset.length - nMap;
  const titleLines = [
    { text: subsetTitle(), font: '700 ' + nameFont + 'px ' + canvasFontFamily(), size: nameFont, color: tcol('#1f1f1b', '#e3e5e0') },
    { text: subsetSourcesText(subset), font: '600 ' + lineFont + 'px ' + canvasFontFamily(), size: lineFont, color: tcol('#1f1f1b', '#e3e5e0') },
    { text: 'n = ' + subset.length + (nMap && nHole ? ' (картирование ' + nMap + ', скважины ' + nHole + ')' : ''), font: lineFont + 'px ' + canvasFontFamily(), size: lineFont, color: tcol('#4a4c48', '#b4b8b2') }
  ].filter(l => l.text);
  const titleGap = 6 * scale;
  let titleW = 0, titleH = 0;
  titleLines.forEach((l, i) => { pc.font = l.font; titleW = Math.max(titleW, pc.measureText(l.text).width); titleH += l.size + (i ? titleGap : 0); });
  const titleBox = { x: M, y: M, w: titleW, h: titleH };

  const capInfo = densityScaleInfo(true);
  const scaleModel = capInfo ? densityScaleModel(capInfo.T, capInfo.R, capInfo.spec, capInfo.unit) : null;
  const scaleOn = !!scaleModel;
  const barW = Math.round(16 * scale), barH = Math.round(190 * scale);
  pc.font = Math.round(15 * scale) + 'px ' + canvasFontFamily();
  const labelW = Math.max(pc.measureText('100%').width, ...(scaleModel ? scaleModel.ticks.map(t => pc.measureText(t.text).width) : []));
  const capW = scaleModel ? Math.max(...scaleModel.units.map(u => pc.measureText(u).width)) : 0;
  const capH = scaleModel ? scaleModel.units.length * Math.round(15 * scale * 1.25) : 0;
  const scaleRight = Math.round(M + labelW + 7 * scale + barW);
  const scaleTop = Math.round(size - M - barH - capH - 12 * scale);
  const scaleBox = scaleOn ? { x: M, y: scaleTop - 15 * scale * 2, w: Math.max(scaleRight - M, capW), h: barH + 15 * scale * 2 + capH + 14 * scale } : null;

  const condFont = Math.round(16 * scale), condGap = Math.round(6 * scale);
  const condLines = snapshotConditions();
  pc.font = condFont + 'px ' + canvasFontFamily();
  const condW = condLines.length ? Math.max(...condLines.map(l => pc.measureText(l).width)) : 0;
  const condH = condLines.length ? condLines.length * condFont + (condLines.length - 1) * condGap : 0;
  snapshotLegendBoxes = [];
  const hasSets = setsModeOn && setsLegendRows(subset).length > 0;
  if (hasSets) drawSetsLegendBox(pc, { left: 0, top: 0 }, scale, subset);
  const setsBox = hasSets ? snapshotLegendBoxes[snapshotLegendBoxes.length - 1] : null;
  const before = snapshotLegendBoxes.length;
  drawSnapshotLegend(pc, size, 0, scale, subset);
  const colorBox = snapshotLegendBoxes.length > before ? snapshotLegendBoxes[snapshotLegendBoxes.length - 1] : null;
  const hasColumn = !!(setsBox || colorBox);
  const blockGap = 16 * scale;
  let colW = 0, colH = 0;
  if (hasColumn){
    const parts = [setsBox, colorBox].filter(Boolean);
    colW = Math.max(...parts.map(b => b.w), condW);
    colH = parts.reduce((h, b) => h + b.h, 0) + blockGap * (parts.length - 1) + (condLines.length ? blockGap * 1.5 + condH : 0);
  }
  const condBox = !hasColumn && condLines.length ? { x: size - M - condW, y: size - M - condH, w: condW, h: condH } : null;

  const cornerBoxes = [titleBox, scaleBox, condBox].filter(Boolean);
  const fits = (f) => {
    const R = size * f * PLOT_RADIUS_RATIO;
    const c0 = size / 2;
    const k = size * f / PLOT_LOGICAL;
    const letters = [[c0, c0 - R - 42 * k], [c0 + R + 44 * k, c0], [c0, c0 + R + 54 * k], [c0 - R - 44 * k, c0]];
    const half = 24 * k;
    return cornerBoxes.every(bx => {
      const dx = Math.max(bx.x - c0, 0, c0 - (bx.x + bx.w));
      const dy = Math.max(bx.y - c0, 0, c0 - (bx.y + bx.h));
      if (Math.hypot(dx, dy) <= R + 18 * k + 6 * scale) return false;
      return !letters.some(([lx, ly]) => lx + half > bx.x && lx - half < bx.x + bx.w && ly + half > bx.y && ly - half < bx.y + bx.h);
    });
  };
  let frac = 0.97;
  while (frac > 0.62 && !fits(frac)) frac -= 0.005;

  const colX = size + Math.round(6 * scale);
  let width = hasColumn ? Math.round(colX + colW + M) : size;
  let height = Math.round(Math.max(size, hasColumn ? colH + 2 * M : 0));
  if (snapshotLock){
    let L = snapshotLock.get(snapshotLockKey);
    if (!L){ L = { frac, width: Math.round(width + (hasColumn ? 40 * scale : 0)), height }; snapshotLock.set(snapshotLockKey, L); }
    frac = L.frac;
    width = L.width = Math.max(width, L.width);
    height = L.height = Math.max(height, L.height);
  }
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const c = out.getContext('2d');
  c.fillStyle = snapBg();
  c.fillRect(0, 0, width, height);
  const sqTop = Math.round((height - size) / 2);
  const plotSize = Math.round(size * frac);
  const offset = Math.round((size - plotSize) / 2);
  c.drawImage(renderPlotAtSize(plotSize), offset, sqTop + offset);

  c.save();
  c.textAlign = 'left';
  c.textBaseline = 'top';
  let ty = sqTop + M;
  titleLines.forEach((l, i) => {
    if (i) ty += titleGap;
    c.font = l.font;
    c.fillStyle = l.color;
    c.fillText(l.text, M, ty);
    ty += l.size;
  });
  c.restore();
  if (scaleOn) drawSnapshotScale(c, scaleRight, sqTop + scaleTop, barH, scale, scaleModel);

  snapshotLegendBoxes = [];
  if (hasColumn){
    let y = Math.round((height - colH) / 2);
    if (setsBox){ drawSetsLegendBox(c, { left: colX, top: y }, scale, subset); y += setsBox.h + blockGap; }
    if (colorBox){ drawSnapshotLegend(c, colX + colorBox.w, y, scale, subset); y += colorBox.h + blockGap; }
    if (condLines.length){
      c.save();
      c.font = condFont + 'px ' + canvasFontFamily();
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = tcol('#6f726d', '#9a9e98');
      let yy = y - blockGap + blockGap * 1.5;
      condLines.forEach(line => { c.fillText(line, colX, yy); yy += condFont + condGap; });
      c.restore();
    }
  } else if (condLines.length){
    c.save();
    c.font = condFont + 'px ' + canvasFontFamily();
    c.textAlign = 'right';
    c.textBaseline = 'bottom';
    c.fillStyle = tcol('#6f726d', '#9a9e98');
    condLines.slice().reverse().forEach((line, i) => c.fillText(line, size - M, sqTop + size - M - i * (condFont + condGap)));
    c.restore();
  }
  return out;
}
function snapshotFileName(){
  const id = liveTabId();
  const part = id === MAIN_TAB ? 'vyborka' : safeFileBase(tabName(id), 'element');
  const w = windowRange();
  const wp = !w ? '' : w.axis === 'depth' ? '_From' + Math.round(-w.hi) + '-' + Math.round(-w.lo) : '_Z' + Math.round(w.lo) + '-' + Math.round(w.hi);
  return projectBaseName() + '_' + part + wp + '_n' + getSubset().length + '.png';
}
async function saveSnapshot(){
  if (!snapshotPanesNow().length){ showToast('Диаграмма пуста — нечего сохранять', 'warn'); return; }
  if (isExporting || saveInProgress) return;
  const name = snapshotImageName();
  const blob = await new Promise(resolve => buildSnapshotImage().toBlob(resolve, 'image/png'));
  if (!blob) return;
  await saveBlobAs(blob, name, 'PNG', 'image/png', '.png');
}

const CP1251_HIGH = "ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—�™љ›њќћџ ЎўЈ¤Ґ¦§Ё©Є«¬­®Ї°±Ііґµ¶·ё№є»јЅѕїАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя";
let cp1251Map = null;
function encodeCp1251(str){
  if (!cp1251Map){
    cp1251Map = new Map();
    for (let i = 0; i < 128; i++) if (CP1251_HIGH[i] !== '�') cp1251Map.set(CP1251_HIGH[i], 0x80 + i);
  }
  const out = new Uint8Array(str.length);
  let k = 0;
  for (const ch of str){
    const c = ch.codePointAt(0);
    out[k++] = c < 128 ? c : (cp1251Map.has(ch) ? cp1251Map.get(ch) : 63);
  }
  return out.subarray(0, k);
}

function dipsText(v){
  return String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/"/g, "'").trim();
}
function dipsNum(v, digits = 2){
  const k = Math.pow(10, digits);
  const r = Math.round(v * k) / k;
  return String(Object.is(r, -0) ? 0 : r);
}
function dipsColor(hex){
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '192, 0, 0';
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}
function dipsGuid(){
  const h = () => Math.floor(Math.random() * 16).toString(16).toUpperCase();
  const s = n => Array.from({ length: n }, h).join('');
  return `{${s(8)}-${s(4)}-4${s(3)}-${'89AB'[Math.floor(Math.random() * 4)]}${s(3)}-${s(12)}}`;
}
function dipsDate(d){
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${d.getHours()}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function vecTrendPlunge(v){
  return { trend: wrap360(rad2deg(Math.atan2(v.e, v.n))), plunge: rad2deg(Math.asin(clamp(v.d, -1, 1))) };
}
function dipsScreenPoint(trend, plunge){
  const r = Math.tan(deg2rad(90 - plunge) / 2) * 10000;
  return { x: Math.round(r * Math.sin(deg2rad(trend))), y: Math.round(r * Math.cos(deg2rad(trend))) };
}
function lerpUnit(a, b, f){
  return normalizeVec({ n: a.n + (b.n - a.n) * f, e: a.e + (b.e - a.e) * f, d: a.d + (b.d - a.d) * f });
}
function densifyLoop(loop, stepDeg){
  const out = [];
  for (let i = 0; i < loop.length; i++){
    const a = loop[i], b = loop[(i + 1) % loop.length];
    out.push(a);
    const ang = rad2deg(Math.acos(clamp(dot3(a, b), -1, 1)));
    const k = Math.ceil(ang / stepDeg);
    for (let j = 1; j < k; j++) out.push(lerpUnit(a, b, j / k));
  }
  return out;
}
function clipLoopHemisphere(loop, sign){
  const out = [];
  const cross = (p, q) => {
    const f = p.d / (p.d - q.d);
    const n = p.n + (q.n - p.n) * f, e = p.e + (q.e - p.e) * f;
    const len = Math.hypot(n, e) || 1;
    return { n: n / len, e: e / len, d: 0 };
  };
  for (let i = 0; i < loop.length; i++){
    const prev = loop[(i + loop.length - 1) % loop.length], cur = loop[i];
    const cin = sign * cur.d >= 0, pin = sign * prev.d >= 0;
    if (cin){
      if (!pin) out.push(cross(prev, cur));
      out.push(cur);
    } else if (pin) out.push(cross(prev, cur));
  }
  return sign > 0 ? out : out.map(v => ({ n: -v.n, e: -v.e, d: Math.max(0, -v.d) }));
}
function windowLoopVecs(win){
  if (win.type === 'cone'){
    const c = planeVec(win.center);
    const { u, w } = perpBasis(c);
    const r = deg2rad(win.radius);
    const out = [];
    for (let i = 0; i < 360; i++){
      const phi = deg2rad(i);
      const cp = Math.cos(phi), sp = Math.sin(phi);
      out.push(normalizeVec({
        n: c.n * Math.cos(r) + (u.n * cp + w.n * sp) * Math.sin(r),
        e: c.e * Math.cos(r) + (u.e * cp + w.e * sp) * Math.sin(r),
        d: c.d * Math.cos(r) + (u.d * cp + w.d * sp) * Math.sin(r)
      }));
    }
    return out;
  }
  if (win.type === 'poly') return win.pts.map(extPlaneVec);
  return null;
}
function dipsFreehandPoints(loop){
  const raw = [];
  let ct = null, cp = null;
  loop.concat([loop[0]]).forEach(v => {
    const tp = vecTrendPlunge(v);
    let tt = Math.round(tp.trend);
    const pp = Math.round(clamp(tp.plunge, 0, 90));
    if (ct === null){ ct = tt; cp = pp; raw.push([ct, cp]); return; }
    tt = ct + wrap180(tt - ct);
    while (ct !== tt || cp !== pp){
      if (ct !== tt) ct += Math.sign(tt - ct); else cp += Math.sign(pp - cp);
      raw.push([ct, cp]);
    }
  });
  const pts = [];
  raw.forEach(([t, p], i) => {
    const m = wrap360(t);
    if (i > 0){
      const pm = wrap360(raw[i - 1][0]);
      if ((pm === 359 && m === 0) || (pm === 0 && m === 359)) pts.push([360, p]);
    }
    pts.push([m, p]);
  });
  return pts;
}
function dipsLoopArea(loop){
  const pts = loop.map(v => { const r = Math.tan((Math.PI / 2 - Math.asin(clamp(v.d, 0, 1))) / 2); const a = Math.atan2(v.e, v.n); return { x: r * Math.sin(a), y: r * Math.cos(a) }; });
  let s = 0;
  for (let i = 0; i < pts.length; i++){ const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}

function dipsWindowsOf(win){
  const res = [];
  if (win.type === 'trap'){
    const parts = [];
    const loHi = Math.min(win.dipMax, 90);
    if (loHi - win.dipMin > 0.05) parts.push({ dipLo: win.dipMin, dipHi: loHi, dd0: win.ddStart });
    if (win.dipMax > 90){
      const a = 180 - win.dipMax, b = 180 - Math.max(win.dipMin, 90);
      if (b - a > 0.05) parts.push({ dipLo: a, dipHi: b, dd0: win.ddStart + 180 });
    }
    parts.forEach(pt => {
      let P1 = Math.round(90 - pt.dipHi), P2 = Math.round(90 - pt.dipLo);
      if (P2 <= P1){ if (P2 < 90) P2 = P1 + 1; else P1 = P2 - 1; }
      const s = wrap360(pt.dd0 + 180);
      let S = Math.round(s), E = Math.round(s + win.ddSpan);
      if (E <= S) E = S + 1;
      if (E - S >= 360) E = S + 360;
      let a = S;
      while (a < E){
        const nextNorth = (Math.floor(a / 360) + 1) * 360;
        const b = Math.min(E, nextNorth, a + 180);
        const t1 = a - Math.floor(a / 360) * 360;
        const t2 = b === nextNorth ? 360 : b - Math.floor(a / 360) * 360;
        res.push({ kind: 'curved', trend1: t1, trend2: t2, plunge1: P2, plunge2: P1 });
        a = b;
      }
    });
    return res;
  }
  const loop0 = windowLoopVecs(win);
  if (!loop0 || loop0.length < 3) return res;
  const loop = densifyLoop(loop0, 0.5);
  [1, -1].forEach(sign => {
    const part = clipLoopHemisphere(loop, sign);
    if (part.length < 3) return;
    const dense = densifyLoop(part, 0.5);
    if (dipsLoopArea(dense) < 1e-5) return;
    const pts = dipsFreehandPoints(dense);
    if (pts.length >= 4) res.push({ kind: 'freehand', pts });
  });
  return res;
}

const DIPS_VIEW_COLORS = ['255, 255, 255', '255, 255, 255', '0, 0, 0', '0, 0, 0', '192, 192, 192', '50, 205, 50',
  '192, 192, 192', '0, 0, 94', '255, 128, 0', '0, 0, 0', '0, 85, 0', '192, 0, 0', '56, 142, 142', '56, 142, 142',
  '192, 192, 192', '0, 0, 0', '0, 0, 0', '0, 0, 128', '0, 0, 128', '0, 0, 128', '0, 0, 128', '0, 0, 128',
  '60, 179, 113', '139, 0, 0', '128, 128, 128', '56, 142, 142', '0, 0, 129', '192, 192, 192', '192, 160, 50'];
const DIPS_SYMBOLS = [
  ['{93653FAF-9EF8-4d48-ADAC-F10944DDFC5D}', 'Diamond', '0, 0, 52', '248, 248, 255'],
  ['{5CEAA25A-189A-4363-9D27-9C40A206D657}', 'Cross Diagonal', '255, 0, 0'],
  ['{9DA2C2D8-55EB-47b7-BC6A-4F5AE89224BB}', 'Triangle Down', '60, 179, 113'],
  ['{DDB28B5A-12B6-440d-9CDD-17FFA1DD75BA}', 'Cross Vertical', '255, 104, 32'],
  ['{4D77FAE8-DD16-4411-813D-9D00982B3CD6}', 'Triangle Up', '0, 128, 255'],
  ['{5065F8EA-F51C-436f-B9F1-C725FA2C0B90}', 'Square', '255, 215, 0'],
  ['{DCB5C443-CC55-4923-A3B2-437E9CD20D73}', 'Triangle Left', '0, 0, 255'],
  ['{95B5FB6C-580D-4b5a-8D49-278A65184568}', 'Circle', '255, 0, 0'],
  ['{08E2E05D-E733-4808-B706-C2F2F2C38D28}', 'Triangle Right', '123, 123, 192'],
  ['{C6676363-994B-493c-933C-A21CC9AE9699}', 'Asterisk', '255, 0, 255'],
  ['{5289DD96-C218-462a-AA7D-CB6D8F88703B}', 'Diamond', '142, 142, 232', '248, 248, 255'],
  ['{DE15DCD0-41D5-4ec3-BA8E-787C44C45420}', 'Cross Diagonal', '232, 81, 51'],
  ['{5888441A-0CF6-43ff-B904-F2B1317A31C5}', 'Triangle Down', '189, 140, 57'],
  ['{C415FAEF-1440-4998-9B1F-A8DE0A774328}', 'Cross Vertical', '230, 190, 227'],
  ['{6DD8A377-D76B-447f-A9A2-F7407BF328AD}', 'Triangle Up', '146, 40, 191'],
  ['{5AFB248A-AFE2-4d64-8028-29A38A0F8A66}', 'Square', '12, 82, 2'],
  ['{DD557197-C406-450a-892B-7E73739DA63D}', 'Triangle Left', '193, 242, 31'],
  ['{95D90BE8-F90A-43ca-91A9-BB8A5E571840}', 'Circle', '255, 155, 128'],
  ['{501DC58A-DB1F-4f17-9488-E7F1FC9151C3}', 'Triangle Right', '102, 5, 5'],
  ['{0AF5477B-049D-4047-8B75-610D13FC3213}', 'Asterisk', '57, 24, 99'],
  ['{915EE969-9A4F-4649-A932-346C56FCC63A}', 'None', '0, 0, 0']
];

function buildDipsViewState(exportSets, filterOn){
  const fid = filterOn ? 1 : 0;
  const L = [];
  const I = (n, s) => L.push(' '.repeat(n) + s);
  const toolHead = (n, type, color, pt) => {
    I(n, `tool type: "${type}"`); I(n, 'view id: ""'); I(n, `drawing color: ${color}`);
    I(n, 'line width: 40'); I(n, 'line style: 2'); I(n, 'line dash style: 0');
    I(n, 'temp drawing: no'); I(n, 'pole snap: no');
    I(n, `pt Current1 x: ${pt.x}`); I(n, `pt Current1 y: ${pt.y}`);
  };
  const stateId = dipsGuid(), viewId = dipsGuid();
  L.push('Dips View States File:', '  version: "8.028"', '', 'Views States Start:');
  I(2, 'num states: 1'); I(2, 'view state name 1: "Default"'); I(2, `view state ID 1: "${stateId}"`);
  I(2, `view state ${stateId} start:`);
  I(4, 'data sets start:');
  I(6, 'custom interval: 50');
  I(6, `num data sets: ${exportSets.length}`);
  exportSets.forEach(es => {
    const color = dipsColor(es.set.color);
    I(6, `set ${es.id} start:`);
    I(8, `ID: ${es.id}`);
    I(8, `show outline: ${es.set.showArea === false ? 'no' : 'yes'}`);
    I(8, `num windows: ${es.windows.length}`);
    I(8, 'windows start:');
    es.windows.forEach((w, wi) => {
      I(10, `wind ${wi + 1} start:`);
      if (w.kind === 'curved'){
        toolHead(12, 'curved window', color, dipsScreenPoint(w.trend2, w.plunge2));
        I(12, `set id: ${es.id}`); I(12, 'placed: yes'); I(12, 'wrap: no');
        I(12, `trend1: ${w.trend1}`); I(12, `trend2: ${w.trend2}`);
        I(12, `plunge1: ${w.plunge1}`); I(12, `plunge2: ${w.plunge2}`);
        I(12, 'point_placed: 1');
      } else {
        toolHead(12, 'freehand window', color, dipsScreenPoint(w.pts[0][0], w.pts[0][1]));
        I(12, `set id: ${es.id}`); I(12, 'placed: yes'); I(12, 'wrap: no'); I(12, 'wrapped: no');
        I(12, 'from cluster analysis: no');
        I(12, `num points: ${w.pts.length}`);
        I(12, `points: "${w.pts.map(([t, p]) => String(t).padStart(3, '0') + ':' + String(p).padStart(2, '0')).join(',')},"`);
      }
      I(10, `wind ${wi + 1} end:`);
    });
    I(8, 'windows end:');
    const label = dipsText(es.set.name) || String(es.id);
    const m = es.mean || { trend: 0, plunge: 90 };
    [['unweighted', 'm', 'no'], ['weighted', 'w', 'yes']].forEach(([kind, suf, wgt]) => {
      I(8, `mean plane ${kind} start:`);
      toolHead(10, 'mean plane', color, { x: 0, y: 0 });
      I(10, `trend: ${Math.round(m.trend) % 360}`); I(10, `plunge: ${Math.round(m.plunge)}`);
      I(10, `plane id: ${es.id}`); I(10, `plane string id: "${es.id}${suf}"`);
      I(10, 'daylight : no'); I(10, `label: "${label}"`);
      I(10, 'show pole: yes'); I(10, `show plane: ${es.set.showPlane === false ? 'no' : 'yes'}`);
      I(10, 'show pole label: yes'); I(10, `show plane label: ${es.set.showPlane === false ? 'no' : 'yes'}`);
      I(10, 'show pole id: no'); I(10, 'show plane id: no'); I(10, 'show ticks: no');
      I(10, 'label font size: 3'); I(10, `weighted: ${wgt}`);
      I(8, `mean plane ${kind} end:`);
    });
    [['unweighted', 'no'], ['weighted', 'yes']].forEach(([kind, wgt]) => {
      I(8, `statistics ${kind} start:`);
      I(10, `set id: ${es.id}`); I(10, `weighted: ${wgt}`);
      I(10, 'show confidence: no'); I(10, 'show variability: no');
      I(10, 'show level 0: no'); I(10, 'show level 1: no'); I(10, 'show level 2: yes'); I(10, 'show level 3: no');
      I(10, 'color confidence: 0, 0, 94'); I(10, 'color variability: 255, 128, 0');
      I(10, `k value: ${es.K ? String(Math.round(es.K * 1e9) / 1e9) : '0'}`);
      I(8, `statistics ${kind} end:`);
    });
    I(6, `set ${es.id} end:`);
  });
  I(4, 'data sets end:');

  const planes = setsModeOn ? userPlanes : [];
  I(4, 'user planes start:');
  I(6, `num planes: ${planes.length}`);
  planes.forEach((pl, i) => {
    const trend = wrap360(pl.dipDir + 180), plunge = 90 - pl.dip;
    I(6, `user plane ${i + 1} start:`);
    toolHead(8, 'user plane', dipsColor(pl.color), dipsScreenPoint(trend, plunge));
    I(8, `trend: ${dipsNum(trend, 1)}`); I(8, `plunge: ${dipsNum(plunge, 1)}`);
    I(8, `plane id: ${i + 1}`); I(8, `plane string id: "${i + 1}"`);
    I(8, 'daylight : no'); I(8, `label: "${dipsText(pl.name)}"`);
    I(8, 'show pole: no'); I(8, 'show plane: yes'); I(8, 'show pole label: yes'); I(8, 'show plane label: yes');
    I(8, 'show pole id: no'); I(8, 'show plane id: no'); I(8, 'show ticks: no'); I(8, 'label font size: 3');
    I(8, 'show lineations: no'); I(8, 'num lineations: 0');
    I(6, `user plane ${i + 1} end:`);
  });
  I(4, 'user planes end:');
  I(4, 'tools start:'); I(6, 'fold analysis next id: 1'); I(6, 'num tools: 0'); I(4, 'tools end:');
  I(4, 'print previews start:'); I(6, 'print view layouts start:'); I(8, 'num: 0'); I(6, 'print view layouts end:'); I(4, 'print previews end:');

  I(4, 'views start:'); I(6, 'num views: 1'); I(6, 'view 1 start:');
  I(8, 'view type: "Plot View"'); I(8, `view GUID: "${viewId}"`); I(8, `view filter ID: ${fid}`);
  I(8, 'stereonet start:');
  I(10, 'display options start:');
  const D = s => I(12, s);
  ['stereo grid center: yes', 'stereo grid outside: yes', 'stereo grid inside: yes', 'stereo grid ring: yes'].forEach(D);
  DIPS_VIEW_COLORS.forEach((c, i) => D(`color ${i}: ${c}`));
  ['stereo inner grid width: 20', 'stereo outer grid width: 60', 'stereo overlay width: 20', 'stereo line width: 40',
   'stereo tick spacing: 10', 'legend scale: 1', 'legend text font: "Arial"', 'legend text size: 3',
   'legend text color: 0, 0, 0', 'label text size: 3', 'legend location: 3', 'show filter label: yes',
   'direction labels: "LABEL NSEW"', 'projection: "EQUAL ANGLE"',
   `hemisphere: "${upperHemisphere ? 'UPPER SPHERE' : 'LOWER SPHERE'}"`,
   '3D plane transparency: 0', '3D sphere type: "SPHERE 3D WIRE"', '3D sphere north marker: "SPHERE 3D NORTH SMALL ARROW"',
   '3D axis: no', '3D stereo 2D: no', '3D inter trace: no', '3D joint trace: no', '3D pole trace: no',
   'stereo overlay show: no', 'stereo overlay plunge: 0', 'stereo overlay trend: 0', 'stereo show vectors: yes',
   'stereo show grid data planes: no', 'stereo 3D mode: no', 'stereo show legend: yes', 'stereo intersect show: no',
   'stereo show major planes: yes', 'stereo show mean planes: yes', 'stereo show user planes: yes',
   'stereo show contours: yes', 'stereo show set windows: yes', 'stereo show all tools: yes',
   'show global mean: no', 'show global best fit: no', 'show traverses: no', 'show traverses all: no',
   'show traverses last: no', 'stereo weighted: no', 'overlay type: "OVERLAY POLAR"',
   'stereonet mode: "STEREONET POLE"', 'vector type: "VECTOR POLE"', 'contour type: "CONTOUR VECTOR"'].forEach(D);
  for (let i = 0; i <= 4; i++) D(`show legend section ${i}: yes`);
  for (let i = 0; i <= 22; i++) D(`show tool ${i}: yes`);
  ['show user planes: yes', 'show mean planes: yes', 'num user plane ordering: 0', 'num mean plane ordering: 0',
   'num pole symbol ordering: 0', 'num symbolic symbol ordering: 0', 'num scatter symbol ordering: 0',
   'num contour section visibilities: 0', 'num kinematic section visibilities: 0',
   'num property section visibilities: 0'].forEach(D);
  I(10, 'display options end:');
  I(10, 'rosette options start:');
  ['UserDefinedScale: no', 'Weighted: no', 'Bins: 36', 'Plunge: 90', 'Trend: 0', 'BinUserMax: -1', 'WBinUserMax: -1',
   'BinStart: 0', 'BinIncr: 10', 'AngleMin: 45', 'AngleMax: 90'].forEach(D);
  I(10, 'rosette options end:');
  ['vector', 'intersection'].forEach(kind => {
    I(10, `contour ${kind} presets start:`);
    ['preset_name: "Default"', 'auto_range: yes', 'num_intervals: 10', 'fill_mode: "Filled"', 'clr_min: 255, 255, 255',
     'clr_max: 255, 0, 0', 'interpolation: "HSL Saturated"', 'fill_below_min: yes', 'fill_above_max: yes',
     'distribution: "Fisher"', 'counting circle size: 1', 'custom colors start:'].forEach(D);
    I(14, 'num: 0'); D('custom colors end:');
    I(10, `contour ${kind} presets end:`);
  });
  I(10, 'symbolic start:');
  D('symbolic settings start:');
  ['on: no', 'datatype: "ID"', 'mind: -1.79769313486232e+308', 'maxd: 1.79769313486232e+308', 'defaultdrange: yes',
   'qualitative: yes', 'logscale: no', 'num_quant_intervals: 7', 'num allocated: 0'].forEach(s => I(14, s));
  D('symbolic settings end:');
  D('scatter settings start:');
  ['scale1: 0.5', 'scale2: 3', 'c1_border: 0, 0, 128', 'c2_border: 0, 0, 128', 'c1_fill: 255, 255, 255',
   'c2_fill: 0, 0, 128', 'fill_bk: yes', 'style: "Circle"'].forEach(s => I(14, s));
  D('scatter settings end:');
  D('is scatter plot: no');
  D(`num defined symbols: ${DIPS_SYMBOLS.length}`);
  DIPS_SYMBOLS.forEach(([guid, style, pen, brush], i) => {
    D(`symbol ${i + 1} start:`);
    I(14, `guid: "${guid}"`); I(14, `style: "${style}"`); I(14, 'scale: 1');
    I(14, `pen color: ${pen}`); I(14, `brush color: ${brush || '255, 255, 255'}`);
    I(14, 'fill: yes'); I(14, 'line width: 1');
    D(`symbol ${i + 1} end:`);
  });
  I(10, 'symbolic end:');
  I(10, 'kinematic options start:');
  ['show in view: no', 'type to show: 2', 'show tools: yes', 'show tools plane: yes', 'show highlight: yes',
   'show outline: no', 'show labels: no', 'hide intersections: yes', 'declination correction: no',
   'highlight vectors: no', 'color tools: 0, 0, 0', 'color tools plane: 255, 128, 64', 'color highlight1: 255, 0, 0',
   'color highlight2: 255, 255, 0', 'color outline: 0, 0, 0', 'alpha highlight: 0.3', 'width outline: 40',
   'slope plane line width: 60', 'stereo intersect setid1: -1', 'stereo intersect setid2: -1',
   'intersection mode: "INTERSECT GRID PLANES"'].forEach(D);
  I(10, 'kinematic options end:');
  I(8, 'stereonet end:');
  I(6, 'view 1 end:'); I(4, 'views end:');
  I(4, 'view positions start:');
  I(6, 'mdi client: 0, 0, 1675, 1252'); I(6, 'num views: 2');
  I(6, 'view 1 start:'); I(8, 'view type: "Grid View"'); I(8, 'view GUID: ""'); I(8, 'view filter ID: 0');
  I(8, 'view rect: 0, 0, 1549, 865'); I(8, 'minimized: no'); I(6, 'view 1 end:');
  I(6, 'view 2 start:'); I(8, 'view type: "Plot View"'); I(8, `view GUID: "${viewId}"`); I(8, `view filter ID: ${fid}`);
  I(8, 'view rect: 26, 26, 1848, 1145'); I(8, 'minimized: no'); I(6, 'view 2 end:');
  I(6, 'maximized views: no'); I(6, 'active frame: 1');
  I(4, 'view positions end:');
  I(2, `view state ${stateId} end:`);
  L.push('Views States End:', '', '');
  return L.join('\r\n');
}

function dipsColumns(base){
  const cols = base.slice();
  const used = new Set(cols.map(c => c.toLowerCase()));
  const add = name => {
    let n = dipsText(name) || 'Column';
    let k = 2;
    while (used.has(n.toLowerCase())) n = `${dipsText(name)} (${k++})`;
    used.add(n.toLowerCase());
    cols.push(n);
    return n;
  };
  return { cols, add };
}
function holeAlphaBetaMap(hole, rows){
  const src = hole && hole.source;
  if (!src || src.format !== 'alphabeta' || !Array.isArray(src.rows) || !hole.input || !hole.input.convention) return null;
  const conv = conventionForMath(hole.input.convention);
  const byDepth = new Map();
  src.rows.forEach(q => {
    const k = Math.round(Number(q.depth) * 1000);
    if (!byDepth.has(k)) byDepth.set(k, []);
    byDepth.get(k).push(q);
  });
  const out = new Map();
  for (const r of rows){
    const cand = byDepth.get(Math.round(r.depth * 1000)) || [];
    const axis = holeAxisAt(hole, r.depth);
    let best = null, bestA = 0.05;
    cand.forEach(q => {
      const pl = alphaBetaToPlane(Number(q.a), Number(q.b), axis, conv);
      const ang = axialAngleDeg(poleVector3D(pl.dipDir, pl.dip), poleVector3D(r.dipDir, r.dip));
      if (ang <= bestA){ bestA = ang; best = q; }
    });
    if (!best) return null;
    const sign = conv.betaClockwise === false ? -1 : 1;
    out.set(r, { alpha: Number(best.a), beta: wrap360(sign * Number(best.b) + (conv.apexFar === false ? 180 : 0)) });
  }
  out.orient1 = wrap360(conv.refLineDeg || 0);
  out.ccw = conv.betaClockwise === false;
  out.near = conv.apexFar === false;
  return out;
}
function holeDipsStations(hole, rows){
  let st = hole.path && hole.path.length ? hole.path.map(s => ({ depth: s.depth, axis: s.axis }))
    : [{ depth: 0, axis: hole.axis || { n: 0, e: 0, d: 1 } }];
  st.sort((a, b) => a.depth - b.depth);
  if (st[0].depth > 0) st.unshift({ depth: 0, axis: st[0].axis });
  const bottom = Math.max(hole.maxDepth || 0, ...rows.map(r => r.depth).filter(Number.isFinite));
  const last = st[st.length - 1];
  if (bottom > last.depth) st.push({ depth: Math.ceil(bottom), axis: last.axis });
  const byKey = new Map();
  const key = d => Math.round(d * 1000);
  st.forEach(s => byKey.set(key(s.depth), { depth: key(s.depth) / 1000, axis: s.axis, original: true }));
  rows.forEach(r => {
    if (!Number.isFinite(r.depth)) return;
    const k = Math.round(r.depth * 1000) - 1;
    if (k < 0 || byKey.has(k)) return;
    byKey.set(k, { depth: k / 1000, axis: holeAxisAt(hole, r.depth), original: false });
  });
  return Array.from(byKey.values()).sort((a, b) => a.depth - b.depth);
}
function buildDipsDataFor(rowsIn, setIdOfRow, title, shownSet){
  const holeMap = new Map(holes.map(h => [h.id, h]));
  const travs = [];
  const byHole = new Map();
  rowsIn.forEach(r => {
    if (r.src !== 'hole' || !holeMap.has(r.hole) || !Number.isFinite(r.depth)) return;
    if (!byHole.has(r.hole)) byHole.set(r.hole, []);
    byHole.get(r.hole).push(r);
  });
  const usedIds = new Set();
  holes.forEach(h => {
    const rows = byHole.get(h.id);
    if (!rows) return;
    rows.sort((a, b) => a.depth - b.depth);
    let id = dipsText(h.name) || ('BH-' + h.id), k = 2;
    while (usedIds.has(id.toLowerCase())) id = (dipsText(h.name) || 'BH') + ' (' + (k++) + ')';
    usedIds.add(id.toLowerCase());
    const ab = holeAlphaBetaMap(h, rows);
    travs.push({ hole: h, rows, id, kind: ab ? 'oc' : 'tv', ab, stations: holeDipsStations(h, rows) });
  });
  const inTrav = new Set();
  travs.forEach(t => t.rows.forEach(r => inTrav.add(r)));
  const loose = rowsIn.filter(r => !inTrav.has(r));
  const rows = [].concat(...travs.map(t => t.rows), loose);
  const travOf = new Map();
  travs.forEach(t => t.rows.forEach(r => travOf.set(r, t)));
  const traverse = travs.length > 0;
  const hasXYZ = rows.some(r => Number.isFinite(r.x));

  const attrNames = [];
  const seenAttr = new Set();
  rows.forEach(r => { if (r.attrs) for (const k in r.attrs) if (!seenAttr.has(k)){ seenAttr.add(k); attrNames.push(k); } });
  attrNames.sort((a, b) => (a === 'Rock' ? -1 : b === 'Rock' ? 1 : 0));
  const dd = r => { const v = Number(dipsNum(wrap360(r.dipDir))); return String(v >= 360 ? 0 : v); };
  const xyz = (r, c) => Number.isFinite(r[c]) ? dipsNum(r[c], 3) : '';
  let cols, add;
  const getters = [];
  if (traverse){
    ({ cols, add } = dipsColumns(['Orient1', 'Orient2', 'Traverse', 'Set', 'Distance']));
    getters.push(
      r => { const t = travOf.get(r); return t && t.kind === 'oc' ? dipsNum(t.ab.get(r).alpha) : dipsNum(r.dip); },
      r => { const t = travOf.get(r); return t && t.kind === 'oc' ? dipsNum(t.ab.get(r).beta) : dd(r); },
      r => { const t = travOf.get(r); return t ? t.id : ''; },
      r => { const id = setIdOfRow(r); return id ? String(id) : ''; },
      r => travOf.has(r) ? dipsNum(r.depth, 3) : '');
  } else {
    ({ cols, add } = dipsColumns(['Dip', 'Dip Direction', 'Set']));
    getters.push(r => dipsNum(r.dip), dd, r => { const id = setIdOfRow(r); return id ? String(id) : ''; });
    if (rows.some(r => Number.isFinite(r.depth))){ add('Depth'); getters.push(r => Number.isFinite(r.depth) ? dipsNum(r.depth, 3) : ''); }
  }
  if (hasXYZ){
    add('X (Easting)'); add('Y (Northing)'); add('Z (Elevation)');
    getters.push(r => xyz(r, 'x'), r => xyz(r, 'y'), r => xyz(r, 'z'));
  }
  add('Источник'); getters.push(r => dipsText(dsName(r.ds)));
  const attrCol = new Map();
  attrNames.forEach(n => { attrCol.set(n, add(n)); getters.push(r => dipsText(r.attrs && r.attrs[n])); });
  if (terzaghiActive() && loose.length){
    ensureWeights();
    add('Terzaghi weight');
    getters.push(r => travOf.has(r) ? '' : dipsNum(Number.isFinite(r.w) ? r.w : 1, 4));
  }
  const colIdx = new Map(cols.map((c, i) => [c, i]));
  const flt = shownSet ? dipsFilterPlan(rows, shownSet, { traverse, travOf, colIdx, cols, add, getters, attrNames, attrCol }) : null;

  const L = [];
  L.push('Dips Data File:', '  version: 8.028', '');
  L.push('project settings:',
    '  Quantity: 0', `  Distance: ${traverse ? 1 : 0}`, `  XYZ: ${hasXYZ ? 1 : 0}`, '  Persistence: 0', '  Units: 0', '  Declination: 0',
    `  Min Bias Angle: ${Math.round(terzaghiMinAngleDeg) || 15}`, '  Desurvey method: "at measured"', '  cbh oc plunge neg is down: yes',
    '  Orientation: "DIP/DIPDIRECTION"', '  Convention: "DIP/DIPDIRECTION"',
    `  project title: "${dipsText(title)}"`, '  analysis: ""', '  author: ""', '  company: ""',
    `  date created: "${dipsDate(new Date())}"`,
    '  comments1: "Stereonet 3D export"', '  comments2: ""', '  comments3: ""', '  comments4: ""', '  comments5: ""', '');
  L.push('kinematic:', '  slope trend: 180', '  slope plunge: 20', '  friction angle: 30', '  lateral limits: 20',
    '  uncorrected dip direction: 0', '');
  L.push('traverses:', `  num: ${travs.length}`, '  items start:');
  travs.forEach((t, i) => {
    const n = i + 1;
    if (t.kind === 'oc') L.push(`    ${n} ID: "${t.id}"`, `    ${n} Type: "5"`, `    ${n} Orientation: "-1"`,
      `    ${n} Coord1: "${dipsNum(t.ab.orient1)}"`, `    ${n} Coord2: "0"`, `    ${n} Coord3: "0"`, `    ${n} Comment: ""`);
    else L.push(`    ${n} ID: "${t.id}"`, `    ${n} Type: "6"`, `    ${n} Orientation: "0"`,
      `    ${n} Coord1: "0"`, `    ${n} Coord2: "0"`, `    ${n} Coord3: "0"`, `    ${n} Comment: ""`);
  });
  L.push('  items end:');
  ['l_oc', 'l_tv'].forEach(k => L.push(`  num collars ${k}: 0`, `  ${k} collar entries start:`, `  ${k} collar entries end:`));
  ['oc', 'tv'].forEach(k => {
    const list = travs.filter(t => t.kind === k);
    L.push(`  num collars ${k}: ${list.length}`, `  ${k} collar entries start:`);
    list.forEach((t, i) => {
      const n = i + 1, c = t.hole.collar;
      const depth = Math.max(t.stations[t.stations.length - 1].depth, t.rows[t.rows.length - 1].depth);
      L.push(`    ${n} ID: "${t.id}"`, `    ${n} X: ${dipsNum(c.x, 3)}`, `    ${n} Y: ${dipsNum(c.y, 3)}`, `    ${n} Z: ${dipsNum(c.z, 3)}`,
        `    ${n} Depth: ${dipsNum(depth, 2)}`, `    ${n} Comment: ""`);
    });
    L.push(`  ${k} collar entries end:`);
    const st = [];
    list.forEach(t => t.stations.forEach(s => st.push({ t, s })));
    L.push(`  num survey ${k}: ${st.length}`, `  ${k} survey entries start:`);
    st.forEach(({ t, s }, i) => {
      const n = i + 1, tp = vecTrendPlunge(s.axis);
      L.push(`    ${n} ID: "${t.id}"`, `    ${n} Dist: ${dipsNum(s.depth, 3)}`,
        `    ${n} Trend: ${dipsNum(tp.trend >= 359.9995 ? 0 : tp.trend, 3)}`, `    ${n} Plunge: ${dipsNum(-tp.plunge, 3)}`,
        `    ${n} Comment: ${s.original ? '""' : '"Stereonet 3D"'}`);
    });
    L.push(`  ${k} survey entries end:`);
  });
  L.push('');
  L.push('columns:', `  num: ${cols.length}`, '  column names start:');
  cols.forEach((c, i) => L.push(`    ${i + 1}: "${c}"`));
  L.push('  column names end:', '', 'data start:', '', `num: ${rows.length}`);
  rows.forEach((r, i) => getters.forEach(g => L.push(`  ${i + 1}: ${g(r)}`)));
  L.push('', 'data end:', '');
  L.push('filters:', `  num filters: ${flt ? 1 : 0}`);
  if (flt) L.push('  Filter 0 start:', `    name: "${dipsText(flt.name)}"`, `    string: "${flt.def}"`,
    `    definition: "${flt.def}"`, '  Filter 0 end:');
  L.push('  auto delete filters: yes', '');
  L.push('rockmass settings:', '  center x: 0', '  center y: 0', '  center z: 0', '  dimension x: 1', '  dimension y: 1',
    '  dimension z: 1', '  global xyz: no', '  block transparency: 0', '  planes transparency: 0', '  show traverses: no',
    '  show block vertex locations: no', '  clip planes: no', '', '');
  const notes = travs.filter(t => t.kind === 'oc' && (t.ab.ccw || t.ab.near)).map(t => ({ id: t.id, ccw: t.ab.ccw, near: t.ab.near, orient1: t.ab.orient1 }));
  return { text: L.join('\r\n'), columns: cols, rows, travs, loose, betaNotes: notes, filter: flt };
}
const DIPS_FLT_BAD = /[()&|=<>!"]/;
function dipsFilterPlan(rows, shownSet, io){
  const { traverse, colIdx, add, getters } = io;
  const helper = new Map();
  const helperCol = (key, name, get) => {
    if (helper.has(key)) return helper.get(key);
    const c = add(name); getters.push(get); colIdx.set(c, getters.length - 1); helper.set(key, c); return c;
  };
  const colFor = key => {
    if (key === 'src') return helperCol('src', 'Вид', r => r.src === 'hole' ? 'Скважина' : 'Картирование');
    if (key === 'ds') return 'Источник';
    if (key === 'z') return helperCol('z', 'Отметка', r => Number.isFinite(r.z) ? dipsNum(r.z, 4) : '');
    if (key === 'depth') return traverse ? 'Distance' : (colIdx.has('Depth') ? 'Depth' : null);
    if (key === 'dip') return helperCol('dip', 'Падение', r => dipsNum(r.dip));
    if (key === 'dipDir') return helperCol('dipDir', 'Азимут', r => { const v = Number(dipsNum(wrap360(r.dipDir))); return String(v >= 360 ? 0 : v); });
    if (key === 'set') return helperCol('set', 'Система', r => dipsText(setNameOfRowSafe(r)));
    if (key === 'group') return helperCol('group', 'Группа', r => dipsText(groupNameOfRow(r)));
    if (key === 'kin') return helperCol('kin', 'Кинематика', r => dipsText(kinStatusOfRow(r)));
    return null;
  };
  const atoms = [], names = [];
  let bad = '';
  const fail = why => { if (!bad) bad = why; };
  const colNums = new Map();
  const numsOf = col => {
    if (colNums.has(col)) return colNums.get(col);
    const i = colIdx.get(col);
    const a = i == null ? [] : rows.map(r => Number(String(getters[i](r)).replace(',', '.'))).filter(Number.isFinite);
    colNums.set(col, a); return a;
  };
  const fmtB = (v, up, col) => {
    const vals = col ? numsOf(col) : [];
    for (const d of [0, 1, 2, 3, 4, 6]){
      const k = Math.pow(10, d);
      const c = (up ? Math.ceil(v * k - 1e-9) : Math.floor(v * k + 1e-9)) / k;
      const between = up ? vals.some(x => x > v && x <= c) : vals.some(x => x < v && x >= c);
      if (!between || d === 6) return String(c);
    }
  };
  const fromFilters = (list, rowsAff, guard) => {
    list.forEach(flt => {
      const f = getField(flt.key);
      if (!f) return;
      const sc = filterEffScope(flt, f);
      if (!sc.hole && !sc.map) return;
      const aff = rowsAff.filter(r => r.src === 'hole' ? sc.hole : sc.map);
      if (!aff.length) return;
      const g = guard.slice();
      if (!sc.hole || !sc.map){
        if (rowsAff.some(r => (r.src === 'hole') !== sc.hole)) g.push({ col: colFor('src'), val: sc.hole ? 'Картирование' : 'Скважина', eq: true });
      }
      const col = BUILTIN_FIELDS.some(b => b.key === f.key) ? colFor(f.key) : (io.attrCol.get(f.name) || null);
      if (!col){ fail('столбец «' + f.name + '»'); return; }
      if (flt.type === 'cat'){
        if (!flt.sel) return;
        const vals = new Set(aff.map(r => fieldText(r, f)));
        const exc = Array.from(vals).filter(v => !flt.sel.has(v));
        if (!exc.length) return;
        if (exc.includes('')){ fail('пустые значения «' + f.name + '»'); return; }
        exc.forEach(v => atoms.push({ col, op: '!=', val: dipsText(f.key === 'set' || f.key === 'group' || f.key === 'kin' ? v : v), guard: g }));
      } else {
        if (f.kind === 'date'){ fail('даты «' + f.name + '»'); return; }
        if (flt.min == null && flt.max == null) return;
        if (flt.min != null) atoms.push({ col, op: '>=', val: fmtB(flt.min, false, col), guard: g });
        if (flt.max != null) atoms.push({ col, op: '<=', val: fmtB(flt.max, true, col), guard: g });
      }
      if (!names.includes(f.name)) names.push(f.name);
    });
  };
  const hiddenDs = new Set(datasets.filter(d => !d.visible).map(d => d.id));
  const dsInRows = new Map();
  rows.forEach(r => { if (!dsInRows.has(r.ds)) dsInRows.set(r.ds, []); dsInRows.get(r.ds).push(r); });
  dsInRows.forEach((list, id) => { if (hiddenDs.has(id)){ atoms.push({ col: 'Источник', op: '!=', val: dipsText(dsName(id)), guard: [] }); names.push('скрытые наборы'); } });
  if (zRangeActive()){
    const zc = colFor('z');
    if (zRange.min != null) atoms.push({ col: zc, op: '>=', val: fmtB(zRange.min, false, zc), guard: [] });
    if (zRange.max != null) atoms.push({ col: zc, op: '<=', val: fmtB(zRange.max, true, zc), guard: [] });
    names.push('Z');
  }
  const win = windowRange();
  if (win && !win.whole){
    if (win.axis === 'depth'){
      const dc = colFor('depth');
      if (!dc) fail('окно From–To');
      else { atoms.push({ col: dc, op: '>=', val: fmtB(-win.hi - 1e-9, false, dc), guard: [] }, { col: dc, op: '<=', val: fmtB(-win.lo + 1e-9, true, dc), guard: [] }); names.push('From–To ' + fmtTrim(-win.hi, 1) + '–' + fmtTrim(-win.lo, 1)); }
    } else {
      const zc = colFor('z');
      atoms.push({ col: zc, op: '>=', val: fmtB(win.lo - 1e-9, false, zc), guard: [] }, { col: zc, op: '<=', val: fmtB(win.hi + 1e-9, true, zc), guard: [] });
      names.push('Z ' + fmtTrim(win.lo, 1) + '–' + fmtTrim(win.hi, 1));
    }
  }
  fromFilters(activeItemFilters(), rows, []);
  if (dsPassForLive()){
    dsInRows.forEach((list, id) => {
      const d = datasets.find(x => x.id === id);
      const c = d && itemCtxIfAny(dsItemId(d));
      if (!c || c === liveCtx) return;
      if (!(c.filters || []).length) return;
      withCtx(c, () => fromFilters(activeItemFilters(), list, [{ col: 'Источник', val: dipsText(d.name), eq: false }]));
    });
  }
  const cell = (r, col) => { const i = colIdx.get(col); return i == null ? undefined : String(getters[i](r)); };
  const num = v => { const t = String(v).trim().replace(',', '.'); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null; };
  const test = (r, a) => {
    const c = cell(r, a.col);
    if (c === undefined) return undefined;
    if (a.op === '!=' || a.op === '=='){
      const cn = num(c), vn = num(a.val);
      const eq = cn != null && vn != null ? cn === vn : c === a.val;
      return a.op === '==' ? eq : !eq;
    }
    const cn = num(c);
    if (cn == null) return undefined;
    return a.op === '>=' ? cn >= Number(a.val) : cn <= Number(a.val);
  };
  const guardText = g => `${g.col} ${g.eq ? '==' : '!='} ${g.val}`;
  const guardPass = (r, g) => { const c = cell(r, g.col); return g.eq ? c === g.val : c !== g.val; };
  if (!bad){
    for (const a of atoms){
      if (DIPS_FLT_BAD.test(a.col) || DIPS_FLT_BAD.test(a.val) || a.guard.some(g => DIPS_FLT_BAD.test(g.col) || DIPS_FLT_BAD.test(g.val))){ fail('знаки ( ) & | = < > ! в именах'); break; }
    }
  }
  if (!bad){
    for (const r of rows){
      let pass = true;
      for (const a of atoms){
        if (a.guard.some(g => guardPass(r, g))) continue;
        const t = test(r, a);
        if (t === undefined){ fail('пустые значения'); break; }
        if (!t){ pass = false; break; }
      }
      if (bad) break;
      if (pass !== shownSet.has(r)){ fail('несовпадение'); break; }
    }
  }
  if (!bad){
    if (!atoms.length) return null;
    const parts = atoms.map(a => {
      const t = `${a.col} ${a.op} ${a.val}`;
      return a.guard.length ? '(' + a.guard.map(guardText).concat([t]).join(' || ') + ')' : t;
    });
    return { name: 'Диаграмма: ' + names.join(', '), def: ' ' + parts.join(' && '), exact: true, n: atoms.length };
  }
  const dc = helperCol('diag', tr('Диаграмма'), r => shownSet.has(r) ? '1' : '0');
  return { name: tr('Диаграмма'), def: ` ${dc} == 1`, exact: false, why: bad };
}
function buildDipsExport(){
  const shown = getSubset().slice();
  const mem = liveMemberMask() || selMask;
  const all = allData.filter((r, i) => mem[i]);
  const exportSets = [];
  const idOfSetIndex = new Map();
  if (setsModeOn){
    fractureSets.forEach((set, i) => {
      const windows = [];
      set.windows.forEach(w => dipsWindowsOf(w).forEach(x => windows.push(x)));
      if (!windows.length) return;
      const id = exportSets.length + 1;
      idOfSetIndex.set(i, id);
      const vecs = shown.filter(r => setIndexOfRow(r) === i).map(r => poleVector3D(r.dipDir, r.dip));
      const fm = fisherMean(vecs);
      exportSets.push({ id, set, windows,
        mean: fm ? vecTrendPlunge(fm.vec.d >= 0 ? fm.vec : negVec(fm.vec)) : null,
        K: fm ? fm.K : null });
    });
  }
  const setIdOfRow = r => idOfSetIndex.get(setIndexOfRow(r)) || 0;
  const title = subsetTitle();
  const data = buildDipsDataFor(all, setIdOfRow, title, new Set(shown));
  const view = buildDipsViewState(exportSets, !!data.filter);
  const base = snapshotFileName().replace(/\.png$/i, '');
  return { data, exportSets, base,
    files: [{ name: base + '.dips8', data: encodeCp1251(data.text) }, { name: base + '.dipsvs', data: encodeCp1251(view) }] };
}
async function saveDipsExport(x){
  const blob = new Blob([await buildStoredZip(x.files).arrayBuffer()], { type: 'application/zip' });
  await saveBlobAs(blob, x.base + '.dips8', '.dips8', 'application/zip', '.dips8');
}
async function exportDips8(){
  if (isExporting || saveInProgress) return;
  const mem = liveMemberMask() || selMask;
  if (!mem.some(v => v)){ showToast('В элементе нет замеров — нечего сохранять', 'warn'); return; }
  const x = buildDipsExport();
  if (x.data.filter && !x.data.filter.exact)
    showToast('Фильтр записан столбцом «Диаграмма» (1 — точка на диаграмме): ' + x.data.filter.why + ' — условиями не записать', 'warn', 5000);
  const n = x.data.betaNotes;
  if (n.length){
    const how = v => v.ccw && v.near ? 'против часовой стрелки и до ближнего к устью апекса' : v.ccw ? 'против часовой стрелки' : 'до ближнего к устью апекса';
    showAppNotice({
      title: 'Экспорт .dips8: β пересчитан',
      lines: [
        'В файле .dips8 угол β отсчитывается по часовой стрелке до дальнего от устья апекса эллипса. У скважин ' +
          n.map(v => '«' + v.id + '» (' + how(v) + ')').join(', ') + ' β отсчитан иначе.',
        'Поэтому β в файле пересчитан. Ориентации трещин от этого не меняются, но столбец Orient2 не совпадёт с журналом керна. Линия ориентирования (Orient1 траверсы) — без изменений.'
      ],
      okLabel: 'Сохранить', cancelLabel: 'Отмена', onOk: () => saveDipsExport(x)
    });
    return;
  }
  await saveDipsExport(x);
}

function snapshotPanesNow(){
  const vis = splitTwoPanes() ? visiblePanes() : [focusedPane()];
  return vis.filter(p => p && withPane(p, () => getSubset().length > 0));
}
function buildSnapshotImage(panesList){
  const list = panesList || snapshotPanesNow();
  if (!list.length) return null;
  const shots = list.map((p, i) => withPane(p, () => { snapshotLockKey = i; return buildSnapshotCanvas(); }));
  if (shots.length === 1) return shots[0];
  const side = splitMode !== 'h';
  const gap = 48;
  const W = side ? shots.reduce((s, c) => s + c.width, 0) + gap * (shots.length - 1) : Math.max(...shots.map(c => c.width));
  const H = side ? Math.max(...shots.map(c => c.height)) : shots.reduce((s, c) => s + c.height, 0) + gap * (shots.length - 1);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const c = out.getContext('2d');
  c.fillStyle = snapBg(); c.fillRect(0, 0, W, H);
  let pos = 0;
  shots.forEach(s => {
    if (side){ c.drawImage(s, pos, Math.round((H - s.height) / 2)); pos += s.width + gap; }
    else { c.drawImage(s, Math.round((W - s.width) / 2), pos); pos += s.height + gap; }
  });
  return out;
}
function snapshotImageName(){
  const list = snapshotPanesNow();
  if (list.length < 2) return snapshotFileName();
  const parts = list.map(p => withPane(p, () => snapshotFileName().replace(/\.png$/i, '').replace(projectBaseName() + '_', '')));
  return projectBaseName() + '_' + parts.join('__') + '.png';
}
async function copySnapshot(){
  if (isExporting) return;
  if (!snapshotPanesNow().length){ showToast('Диаграмма пуста — нечего копировать', 'warn'); return; }
  const two = snapshotPanesNow().length > 1;
  const W = uiWin();
  if (!W.navigator.clipboard || !W.ClipboardItem){ showToast('Браузер не даёт копировать картинки — сохраните PNG', 'warn', 3500); return; }
  try {
    const blob = new Promise(resolve => buildSnapshotImage().toBlob(resolve, 'image/png'));
    await W.navigator.clipboard.write([new W.ClipboardItem({ 'image/png': blob })]);
    showToast(two ? 'Обе диаграммы скопированы картинкой — вставьте в документ (Ctrl+V)' : 'Диаграмма скопирована картинкой — вставьте в документ (Ctrl+V)', null, 2600);
  } catch (e){
    showToast('Не удалось скопировать картинку — сохраните PNG', 'warn', 3500);
  }
}

function pickVideoMime(){
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return '';
  const c = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4',
    'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return c.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e){ return false; } }) || '';
}
function showRecMenu(p, btn){
  const mime = pickVideoMime();
  const fmt = /mp4/i.test(mime) ? 'MP4' : 'WebM';
  const items = [
    { label: 'GIF', hint: 'открывается везде', action: () => withPane(p, () => exportWindowAnimation('gif')) },
    { label: mime ? 'Видео (' + fmt + ')' : 'Видео', hint: mime ? 'чётче и легче GIF' : 'этот браузер не умеет записывать видео', disabled: !mime,
      action: () => withPane(p, () => exportWindowAnimation('video')) }
  ];
  const r = btn.getBoundingClientRect();
  showCtxMenu(r.left, r.top, items, 'Записать проход окна');
  if (ctxMenuEl){
    const h = ctxMenuEl.offsetHeight, w = ctxMenuEl.offsetWidth, W = uiWin();
    ctxMenuEl.style.left = clamp(r.right - w, 4, W.innerWidth - w - 4) + 'px';
    ctxMenuEl.style.top = Math.max(4, r.top - h - 6) + 'px';
  }
}
function windowAnimTops(){
  const st = windowState;
  const w = windowRange();
  if (!w || w.whole || st.zMax == null) return [];
  const size = Math.min(st.size, st.zMax - st.zMin);
  const step = Math.max(0.1, st.step);
  const out = [];
  let top = st.zMax;
  for (let k = 0; k < 2000; k++){
    out.push(top);
    if (top - size <= st.zMin + 1e-9) break;
    top = Math.max(st.zMin + size, top - step);
  }
  return out;
}
function drawAnimWindowCol(c, x0, H, prep){
  const st = windowState;
  const s = H / 1000;
  const w = windowRange();
  const axis = windowAxis();
  const font = Math.round(16 * s);
  const histW = Math.round(54 * s), lithoW = prep.litho ? Math.round(16 * s) : 0, gap = Math.round(5 * s);
  const tx = x0 + Math.round(10 * s);
  const ty0 = Math.round(H * 0.12), ty1 = Math.round(H * 0.88);
  const th = ty1 - ty0;
  const span = Math.max(1e-9, st.zMax - st.zMin);
  const yOf = v => ty0 + (st.zMax - v) / span * th;
  c.save();
  c.font = '600 ' + font + 'px ' + canvasFontFamily();
  c.textBaseline = 'bottom'; c.textAlign = 'left';
  c.fillStyle = tcol('#6f726d', '#9a9e98');
  c.fillText(axis === 'depth' ? 'Глубина, м' : 'Отметка Z', tx, ty0 - Math.round(30 * s));
  c.font = font + 'px ' + canvasFontFamily();
  c.fillStyle = tcol('#1f1f1b', '#e3e5e0');
  c.fillText(fmtZ(winShow(st.zMax, axis)), tx, ty0 - Math.round(7 * s));
  c.textBaseline = 'top';
  c.fillText(fmtZ(winShow(st.zMin, axis)), tx, ty1 + Math.round(7 * s));
  c.fillStyle = tcol('#f6f7f5', '#24272b');
  c.strokeStyle = tcol('#c9cdc6', '#454a50');
  c.lineWidth = Math.max(1, s);
  roundRectPath(tx, ty0, histW, th, 6 * s, c); c.fill(); c.stroke();
  const B = prep.counts.length, bh = th / B;
  const mx = Math.max(1, ...prep.counts);
  c.fillStyle = tcol('rgba(15,107,112,0.32)', 'rgba(95,190,193,0.42)');
  prep.counts.forEach((v, i) => {
    if (!v) return;
    const len = Math.max(1.5 * s, (histW - 6 * s) * v / mx);
    c.fillRect(tx + histW - 2 * s - len, ty0 + i * bh, len, Math.max(0.8, bh - 0.4));
  });
  if (prep.litho){
    const lx = tx + histW + gap;
    c.save();
    roundRectPath(lx, ty0, lithoW, th, 4 * s, c); c.clip();
    c.fillStyle = tcol('#ffffff', '#1d2024'); c.fillRect(lx, ty0, lithoW, th);
    const rock = prep.litho.rock;
    for (let i = 0; i < rock.length; i++){
      const v = rock[i];
      if (v == null) continue;
      let j = i;
      while (j + 1 < rock.length && rock[j + 1] === v) j++;
      c.fillStyle = prep.hidden.has(v) ? tcol('#ffffff', '#1d2024') : (prep.colors.get(v) || '#c9ccc6');
      c.fillRect(lx, ty0 + i * bh, lithoW, (j - i + 1) * bh + 0.5);
      i = j;
    }
    c.restore();
    c.strokeStyle = tcol('#bcc2bc', '#4a4f55');
    roundRectPath(lx, ty0, lithoW, th, 4 * s, c); c.stroke();
  }
  if (w){
    const y0 = yOf(w.hi), y1 = yOf(w.lo);
    const ww = histW + (lithoW ? gap + lithoW : 0);
    c.fillStyle = 'rgba(15,107,112,0.20)';
    c.fillRect(tx - 3 * s, y0, ww + 6 * s, Math.max(3 * s, y1 - y0));
    c.strokeStyle = tcol('#0f6b70', '#4fb3b6');
    c.lineWidth = Math.max(2, 2.5 * s);
    c.strokeRect(tx - 3 * s, y0, ww + 6 * s, Math.max(3 * s, y1 - y0));
    c.font = '600 ' + font + 'px ' + canvasFontFamily();
    c.fillStyle = tcol('#0f6b70', '#7fd0d2');
    c.textAlign = 'left';
    const lx = tx + ww + Math.round(10 * s);
    c.textBaseline = 'middle';
    c.fillText(fmtZEdge(winShow(w.hi, axis)), lx, clamp(y0, ty0, ty1));
    c.fillText(fmtZEdge(winShow(w.lo, axis)), lx, clamp(y1, ty0, ty1));
  }
  c.restore();
}
function animWindowColPrep(){
  const B = 70;
  const counts = windowBins(B, windowState._rows || [], null).counts;
  const rows = windowContentRows();
  const lf = rows.length ? lithoFieldFor(rows) : null;
  const litho = lf ? windowBins(B, rows, lf) : null;
  return { counts, litho, colors: lf ? lithoColorMap(lf) : null, hidden: lf ? lithoHiddenValues(lf) : new Set() };
}
function buildAnimFrame(panesList, prep){
  const shot = buildSnapshotImage(panesList);
  const H = shot.height;
  const colW = Math.round(H * 0.17);
  const out = document.createElement('canvas');
  out.width = shot.width + colW; out.height = H;
  const c = out.getContext('2d');
  c.fillStyle = snapBg(); c.fillRect(0, 0, out.width, H);
  c.drawImage(shot, 0, 0);
  drawAnimWindowCol(c, shot.width, H, prep);
  return out;
}
function showAnimProgress(title){
  const doc = uiDoc();
  const wrap = doc.createElement('div');
  wrap.className = 'anim-prog';
  const box = doc.createElement('div');
  box.className = 'anim-prog-box';
  box.appendChild(makeEl('b', '', title));
  const bar = doc.createElement('div'); bar.className = 'anim-prog-bar';
  const fill = doc.createElement('i'); bar.appendChild(fill);
  box.appendChild(bar);
  const txt = makeEl('div', 'anim-prog-txt', '');
  box.appendChild(txt);
  const cancel = doc.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Отмена';
  box.appendChild(cancel);
  wrap.appendChild(box);
  doc.body.appendChild(wrap);
  const st = { cancelled: false, set(frac, text){ fill.style.width = Math.round(clamp(frac, 0, 1) * 100) + '%'; txt.textContent = text; },
    close(){ wrap.remove(); doc.removeEventListener('keydown', key, true); } };
  const key = e => { if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); st.cancelled = true; } };
  doc.addEventListener('keydown', key, true);
  cancel.addEventListener('click', () => { st.cancelled = true; cancel.disabled = true; txt.textContent = 'Останавливаю…'; });
  return st;
}
const animSleep = ms => new Promise(r => setTimeout(r, ms));
let animBusy = false;
function animFileName(ext, panesList){
  const parts = panesList.map(p => withPane(p, () => { const id = liveTabId(); return id === MAIN_TAB ? 'vyborka' : safeFileBase(tabName(id), 'element'); }));
  const st = windowState, axis = windowAxis();
  const rng = axis === 'depth' ? '_From' + Math.round(-st.zMax) + '-' + Math.round(-st.zMin) : '_Z' + Math.round(st.zMax) + '-' + Math.round(st.zMin);
  return projectBaseName() + '_' + parts.join('__') + rng + '_w' + String(Math.round(st.size * 10) / 10) + 'm.' + ext;
}
async function exportWindowAnimation(kind){
  if (animBusy || isExporting || saveInProgress) return;
  const tops = windowAnimTops();
  if (!tops.length){ showToast(windowRange() ? 'Окно шире всей шкалы — проходить нечего: сузьте окно' : 'Включите окно по Z', 'warn', 3200); return; }
  const mime = kind === 'video' ? pickVideoMime() : '';
  if (kind === 'video' && !mime){ showToast('Этот браузер не умеет записывать видео — сохраните GIF', 'warn', 3500); return; }
  const panesList = splitTwoPanes() ? visiblePanes() : [focusedPane()];
  stopWindowPlay();
  hideCtxMenu();
  animBusy = true;
  const recBtns = panes.map(p => p.rec).filter(Boolean);
  recBtns.forEach(b => b.classList.add('recording'));
  const savedTop = windowState.top;
  const delay = windowStepDelay();
  const prog = showAnimProgress(kind === 'gif' ? 'Запись GIF' : 'Запись видео');
  snapshotSizeOverride = kind === 'gif' ? 680 : 1000;
  snapshotLock = new Map();
  const prep = animWindowColPrep();
  const MAXW = kind === 'gif' ? 1280 : 1920, MAXH = kind === 'gif' ? 900 : 1080;
  let W = 0, H = 0, out = null, oc = null;
  const place = frame => {
    if (!out){
      const k = Math.min(1, MAXW / frame.width, MAXH / frame.height);
      W = Math.round(frame.width * k); H = Math.round(frame.height * k);
      if (kind === 'video'){ W -= W % 2; H -= H % 2; }
      out = document.createElement('canvas'); out.width = W; out.height = H;
      oc = out.getContext('2d');
    }
    const k = Math.min(W / frame.width, H / frame.height);
    const dw = Math.round(frame.width * k), dh = Math.round(frame.height * k);
    oc.fillStyle = snapBg(); oc.fillRect(0, 0, W, H);
    oc.imageSmoothingQuality = 'high';
    oc.drawImage(frame, Math.round((W - dw) / 2), Math.round((H - dh) / 2), dw, dh);
  };
  let blob = null;
  try {
    const N = tops.length;
    if (kind === 'gif'){
      const gif = new GifWriter();
      for (let i = 0; i < N; i++){
        if (prog.cancelled) break;
        windowState.top = tops[i]; moveWindowTo(tops[i]);
        place(buildAnimFrame(panesList, prep));
        gif.addFrame(oc.getImageData(0, 0, W, H), Math.max(2, Math.round(delay / 10)));
        prog.set((i + 1) / N, 'Кадр ' + (i + 1) + ' из ' + N);
        await animSleep(0);
      }
      if (!prog.cancelled){ prog.set(1, 'Сохраняю…'); blob = gif.finish(); }
    } else {
      const frames = [];
      for (let i = 0; i < N; i++){
        if (prog.cancelled) break;
        windowState.top = tops[i]; moveWindowTo(tops[i]);
        place(buildAnimFrame(panesList, prep));
        frames.push(await new Promise(r => out.toBlob(r, 'image/png')));
        prog.set((i + 1) / N * 0.5, 'Готовлю кадры: ' + (i + 1) + ' из ' + N);
        await animSleep(0);
      }
      if (!prog.cancelled){
        const stream = out.captureStream(30);
        const track = stream.getVideoTracks()[0];
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 });
        const chunks = [];
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        const stopped = new Promise(r => { rec.onstop = r; });
        let next = createImageBitmap(frames[0]);
        rec.start(250);
        for (let i = 0; i < frames.length; i++){
          if (prog.cancelled) break;
          const bmp = await next;
          if (i + 1 < frames.length) next = createImageBitmap(frames[i + 1]);
          const t0 = performance.now();
          while (performance.now() - t0 < delay){
            oc.drawImage(bmp, 0, 0);
            if (track && track.requestFrame) track.requestFrame();
            await animSleep(Math.min(40, Math.max(5, delay - (performance.now() - t0))));
          }
          if (bmp.close) bmp.close();
          prog.set(0.5 + (i + 1) / frames.length * 0.5, 'Записываю: ' + (i + 1) + ' из ' + frames.length + ' (вкладку не сворачивайте)');
        }
        if (rec.state !== 'inactive') rec.stop();
        await stopped;
        stream.getTracks().forEach(t => t.stop());
        if (!prog.cancelled) blob = new Blob(chunks, { type: (rec.mimeType || mime).split(';')[0] });
      }
    }
  } catch (err){
    console.error('Ошибка записи', err);
    showToast('Не удалось записать: ' + (err && err.message ? err.message : err), 'warn', 4000);
  } finally {
    snapshotSizeOverride = 0; snapshotLock = null; snapshotLockKey = 0;
    windowState.top = savedTop;
    if (savedTop != null) moveWindowTo(savedTop);
    invalidate('window', 'selection');
    prog.close();
    recBtns.forEach(b => b.classList.remove('recording'));
    animBusy = false;
  }
  if (!blob) return;
  const isMp4 = /mp4/i.test(blob.type);
  const ext = kind === 'gif' ? 'gif' : isMp4 ? 'mp4' : 'webm';
  await saveBlobAs(blob, animFileName(ext, panesList), kind === 'gif' ? 'GIF' : 'Видео', kind === 'gif' ? 'image/gif' : (isMp4 ? 'video/mp4' : 'video/webm'), '.' + ext);
}

function gifQuantize(px){
  const n = px.length >> 2;
  const hist = new Uint32Array(32768);
  for (let i = 0; i < n; i++){
    const o = i << 2;
    hist[((px[o] >> 3) << 10) | ((px[o + 1] >> 3) << 5) | (px[o + 2] >> 3)]++;
  }
  const cols = [];
  for (let k = 0; k < 32768; k++) if (hist[k]) cols.push(k);
  const ch = (k, c) => c === 0 ? (k >> 10) & 31 : c === 1 ? (k >> 5) & 31 : k & 31;
  const boxStats = b => {
    let lo = [31, 31, 31], hi = [0, 0, 0], cnt = 0;
    for (let i = b.a; i < b.b; i++){ const k = cols[i]; cnt += hist[k]; for (let c = 0; c < 3; c++){ const v = ch(k, c); if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } }
    const r = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const axis = r[0] >= r[1] && r[0] >= r[2] ? 0 : r[1] >= r[2] ? 1 : 2;
    b.cnt = cnt; b.axis = axis; b.range = r[axis]; b.score = r[axis] * Math.sqrt(cnt);
    return b;
  };
  const boxes = [boxStats({ a: 0, b: cols.length })];
  while (boxes.length < 255){
    let bi = -1, best = 0;
    boxes.forEach((b, i) => { if (b.b - b.a > 1 && b.range > 0 && b.score > best){ best = b.score; bi = i; } });
    if (bi < 0) break;
    const b = boxes[bi];
    const seg = cols.slice(b.a, b.b).sort((x, y) => ch(x, b.axis) - ch(y, b.axis));
    for (let i = 0; i < seg.length; i++) cols[b.a + i] = seg[i];
    let acc = 0, m = b.a + 1;
    for (let i = b.a; i < b.b; i++){ acc += hist[cols[i]]; if (acc >= b.cnt / 2){ m = Math.min(b.b - 1, Math.max(b.a + 1, i + 1)); break; } }
    boxes.splice(bi, 1, boxStats({ a: b.a, b: m }), boxStats({ a: m, b: b.b }));
  }
  const pal = new Uint8Array(768);
  const map = new Uint8Array(32768);
  boxes.forEach((b, j) => {
    let r = 0, g = 0, bl = 0, w = 0;
    for (let i = b.a; i < b.b; i++){ const k = cols[i], h = hist[k]; r += ch(k, 0) * h; g += ch(k, 1) * h; bl += ch(k, 2) * h; w += h; map[k] = j; }
    pal[j * 3] = Math.round(r / w * 8.226); pal[j * 3 + 1] = Math.round(g / w * 8.226); pal[j * 3 + 2] = Math.round(bl / w * 8.226);
  });
  const idx = new Uint8Array(n);
  for (let i = 0; i < n; i++){
    const o = i << 2;
    idx[i] = map[((px[o] >> 3) << 10) | ((px[o + 1] >> 3) << 5) | (px[o + 2] >> 3)];
  }
  return { pal, idx };
}
function gifLzw(idx, out){
  const minCode = 8, clearCode = 256, eoi = 257;
  out.push(minCode);
  let codeSize = minCode + 1, next = eoi + 1;
  let table = new Map();
  let cur = 0, shift = 0;
  const block = [];
  const flushBlock = () => { out.push(block.length); for (let i = 0; i < block.length; i++) out.push(block[i]); block.length = 0; };
  const emit = code => {
    cur |= code << shift; shift += codeSize;
    while (shift >= 8){ block.push(cur & 255); cur >>>= 8; shift -= 8; if (block.length === 255) flushBlock(); }
  };
  emit(clearCode);
  let prefix = idx[0];
  for (let i = 1; i < idx.length; i++){
    const k = idx[i];
    const key = (prefix << 8) | k;
    const code = table.get(key);
    if (code !== undefined){ prefix = code; continue; }
    emit(prefix);
    if (next === 4096){ emit(clearCode); next = eoi + 1; codeSize = minCode + 1; table = new Map(); }
    else { if (next >= (1 << codeSize)) codeSize++; table.set(key, next++); }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (shift > 0){ block.push(cur & 255); if (block.length === 255) flushBlock(); }
  if (block.length) flushBlock();
  out.push(0);
}
class GifWriter {
  constructor(){ this.parts = []; this.w = 0; this.h = 0; }
  addFrame(img, delayCs){
    const w = img.width, h = img.height;
    const b = [];
    if (!this.parts.length){
      this.w = w; this.h = h;
      'GIF89a'.split('').forEach(ch => b.push(ch.charCodeAt(0)));
      b.push(w & 255, w >> 8, h & 255, h >> 8, 0, 0, 0);
      b.push(0x21, 0xFF, 11); 'NETSCAPE2.0'.split('').forEach(ch => b.push(ch.charCodeAt(0))); b.push(3, 1, 0, 0, 0);
    }
    const { pal, idx } = gifQuantize(img.data);
    b.push(0x21, 0xF9, 4, 0x04, delayCs & 255, (delayCs >> 8) & 255, 0, 0);
    b.push(0x2C, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0x87);
    for (let i = 0; i < 768; i++) b.push(pal[i]);
    gifLzw(idx, b);
    this.parts.push(new Uint8Array(b));
  }
  finish(){ this.parts.push(new Uint8Array([0x3B])); return new Blob(this.parts, { type: 'image/gif' }); }
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++){
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes){
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function buildStoredZip(files){
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  files.forEach(f => {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(local, name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(cen, name);
    offset += 30 + name.length + data.length;
  });
  const cenSize = central.reduce((s, x) => s + x.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true);
  end.setUint32(16, offset, true);
  return new Blob(parts.concat(central, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function xmlEscape(v){
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}
function xlsxColName(i){
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s;
  return s;
}
function buildSheetXml(headers, rows, widths){
  const lastCol = xlsxColName(headers.length - 1);
  const cell = (v, ref, style) => {
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
    if (v === null || v === undefined || v === '') return '';
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEscape(v)}</t></is></c>`;
  };
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  out.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');
  out.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
  out.push('<cols>' + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>');
  out.push('<sheetData>');
  out.push('<row r="1">' + headers.map((h, i) => cell(h, xlsxColName(i) + '1', ' s="1"')).join('') + '</row>');
  rows.forEach((r, ri) => {
    const n = ri + 2;
    out.push(`<row r="${n}">` + r.map((v, i) => cell(v, xlsxColName(i) + n, '')).join('') + '</row>');
  });
  out.push('</sheetData>');
  out.push(`<autoFilter ref="A1:${lastCol}${Math.max(1, rows.length + 1)}"/>`);
  out.push('</worksheet>');
  return out.join('');
}
function buildXlsxBlob(sheets){
  if (LANG === 'en') sheets = sheets.map(sh => ({ ...sh, name: tr(sh.name), headers: sh.headers.map(h => typeof h === 'string' ? tr(h) : h) }));
  const ns = 'http://schemas.openxmlformats.org';
  const files = [
    { name: '[Content_Types].xml', data:
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Types xmlns="${ns}/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '</Types>' },
    { name: '_rels/.rels', data:
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Relationships xmlns="${ns}/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      '</Relationships>' },
    { name: 'xl/workbook.xml', data:
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>` +
      sheets.map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets>' +
      '<definedNames>' + sheets.map((s, i) =>
        `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xmlEscape(s.name).replace(/'/g, "''")}'!$A$1:$${xlsxColName(s.headers.length - 1)}$${Math.max(1, s.rows.length + 1)}</definedName>`).join('') +
      '</definedNames></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data:
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Relationships xmlns="${ns}/package/2006/relationships">` +
      sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>' },
    { name: 'xl/styles.xml', data:
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<styleSheet xmlns="${ns}/spreadsheetml/2006/main">` +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>' }
  ];
  sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: buildSheetXml(s.headers, s.rows, s.widths) }));
  return buildStoredZip(files);
}
function sheetWidths(headers, rows){
  return headers.map((h, i) => {
    let longest = String(h).length;
    for (let k = 0; k < rows.length && k < 3000; k++) longest = Math.max(longest, String(rows[k][i] ?? '').length);
    return Math.min(40, Math.max(8, longest + 2));
  });
}
const r1 = (v, k) => v == null || !Number.isFinite(v) ? '' : Math.round(v * k) / k;
function buildMeasTable(list){
  const hasHoles = list.some(r => r.src === 'hole');
  const withSets = setsModeOn && fractureSets.length > 0;
  const withGrp = groups.length > 0;
  const withKin = kin.show;
  const withFace = kin.slopeSrc === 'local' && !!analysisLayer();
  if (withFace) ensureRowFaces();
  const tz = terzaghiActive();
  if (tz) ensureWeights();
  const headers = ['Источник', 'Файл / скважина'];
  if (hasHoles) headers.push('Глубина, м');
  headers.push('X', 'Y', 'Z', 'Dip, °', 'Dip Direction, °');
  attrFields.forEach(f => headers.push(f.name));
  if (withSets) headers.push('Система');
  if (withGrp) headers.push('Группа');
  if (withKin) headers.push('Кинематика: ' + KIN_MODES[kin.mode]);
  if (withFace) headers.push('Откос Dip, °', 'Откос Dip Dir, °');
  if (tz) headers.push('Вес Терцаги');
  const rows = list.map(r => {
    const o = [tr(r.src === 'hole' ? 'Скважина' : 'Картирование'), dsName(r.ds)];
    if (hasHoles) o.push(r1(r.depth, 100));
    o.push(r1(r.x, 1000), r1(r.y, 1000), r1(r.z, 1000), r1(r.dip, 10), r1(r.dipDir, 10));
    attrFields.forEach(f => {
      if (f.kind === 'num'){ const v = r.nums ? r.nums[f.name] : null; o.push(v != null ? v : (r.attrs[f.name] || '')); }
      else o.push(r.attrs[f.name] || '');
    });
    if (withSets) o.push(setNameOfRowSafe(r));
    if (withGrp) o.push(groupNameOfRow(r));
    if (withKin) o.push(tr(kinStatusOfRow(r)));
    if (withFace) o.push(r.face ? r1(r.face.dip, 10) : '', r.face ? r1(r.face.dipDir, 10) : '');
    if (tz) o.push(r1(r.w, 1000));
    return o;
  });
  return { headers, rows, widths: sheetWidths(headers, rows) };
}
function buildSetsSheet(subset){
  const stats = computeSetStats(subset);
  const kres = kin.show ? kinCompute() : null;
  const headers = ['Система', 'n', '% выборки', 'Dip, °', 'Dip Direction, °', 'K (Фишер)', 'α95, °'];
  if (kres && kin.mode !== 'wedge') headers.push('Критично');
  const rows = fractureSets.map((s, i) => {
    const st = stats.sets[i], m = st.mean;
    const o = [s.name, st.n, r1(subset.length ? 100 * st.n / subset.length : 0, 10),
      m ? r1(m.plane.dip, 10) : '', m ? r1(m.plane.dipDir, 10) : '', m && Number.isFinite(m.K) ? r1(m.K, 10) : '', m && Number.isFinite(m.a95) ? r1(m.a95, 10) : ''];
    if (kres && kin.mode !== 'wedge') o.push(kres.perSet[i] ? kres.perSet[i].crit : '');
    return o;
  });
  rows.push([tr('Вне систем'), stats.outside, r1(subset.length ? 100 * stats.outside / subset.length : 0, 10)]);
  return { name: 'Системы', headers, rows, widths: sheetWidths(headers, rows) };
}
async function exportXlsx(){
  if (!allData.length){ showToast('Нет данных для экспорта', 'warn'); return; }
  if (saveInProgress) return;
  const idNow = liveTabId();
  const tabLabel = tabName(idNow);
  const ctxNow = liveCtx;
  const fileBase = projectBaseName() + (idNow !== MAIN_TAB ? '_' + safeFileBase(tabLabel, 'element') : '');
  const blob = await withBusy('Экспорт в Excel…', async () => withCtx(ctxNow, () => {
    const subset = getSubset();
    const sheets = [];
    const sel = buildMeasTable(subset);
    sheets.push({ name: tabLabel.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Выборка', ...sel });
    if (subset.length !== allData.length){ const all = buildMeasTable(allData); sheets.push({ name: 'Все данные', ...all }); }
    if (setsModeOn && fractureSets.length) sheets.push(buildSetsSheet(subset));
    return buildXlsxBlob(sheets);
  }));
  await saveBlobAs(blob, fileBase + '.xlsx', 'Excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx');
}

const PROJECT_FORMAT = 'stereonet3d-project';
const PROJECT_FORMAT_VERSION = 3;
const PROJECT_BLOCK_HEAD = '<script id="embeddedProject" ' + 'type="application/json">';
let projectName = '';

function projectBaseName(){
  if (projectName) return safeFileBase(projectName, 'Stereonet3D');
  const ds = datasets.find(d => d.kind !== 'hole') || datasets[0];
  return 'Stereonet3D' + (ds ? '_' + safeFileBase(ds.name, '') : '');
}
function u8ToB64(u8){
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
function b64ToU8(b64){
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
const encTyped = a => u8ToB64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
let projBinReader = null;
function encBin(a, bins){
  if (!bins) return encTyped(a);
  bins.push(a);
  return { $b: bins.length - 1, bytes: a.byteLength };
}
function decTyped(v, T){
  if (ArrayBuffer.isView(v)) return v instanceof T ? v : new T(v.buffer, v.byteOffset, v.byteLength / T.BYTES_PER_ELEMENT);
  if (typeof v === 'string') return new T(b64ToU8(v).buffer);
  if (v && v.$b != null){
    if (!projBinReader) throw new Error('нет двоичных данных рельефа');
    const u8 = projBinReader(v);
    return new T(u8.buffer, u8.byteOffset, u8.byteLength / T.BYTES_PER_ELEMENT);
  }
  throw new Error('нет данных слоя');
}
const decF32 = v => decTyped(v, Float32Array);
const decU32 = v => decTyped(v, Uint32Array);
const B64_SLICE = 3 * 512 * 1024;
function b64Slice(u8){
  let s = '';
  for (let j = 0; j < u8.length; j += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(j, j + 0x8000));
  return btoa(s);
}
const B64_LUT = (() => {
  const t = new Uint8Array(256).fill(255);
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < 64; i++) t[abc.charCodeAt(i)] = i;
  return t;
})();
function b64DecodeBytes(src, start, end, bytes){
  const out = new Uint8Array(bytes);
  let o = 0, acc = 0, n = 0;
  for (let i = start; i < end && o < bytes; i++){
    const v = B64_LUT[src[i]];
    if (v === 255) continue;
    acc = (acc << 6) | v;
    if (++n === 4){
      out[o++] = (acc >> 16) & 255;
      if (o < bytes) out[o++] = (acc >> 8) & 255;
      if (o < bytes) out[o++] = acc & 255;
      acc = 0; n = 0;
    }
  }
  if (n === 2 && o < bytes) out[o++] = (acc >> 4) & 255;
  else if (n === 3){ if (o < bytes) out[o++] = (acc >> 10) & 255; if (o < bytes) out[o++] = (acc >> 2) & 255; }
  if (o !== bytes) throw new Error('блок данных рельефа повреждён');
  return out;
}
const PROJ_LOAD_MIN_MB = 20;
const projLoad = { el: null, fill: null, stage: null, pct: null, mb: 0, frac: 0 };
function projLoadShow(name, mb){
  if (mb) projLoad.mb = mb;
  if (projLoad.el) return;
  const el = document.createElement('div');
  el.className = 'proj-load'; el.id = 's3dLoad';
  const box = makeEl('div', 'proj-load-box');
  box.appendChild(makeEl('div', 'proj-load-app', 'Stereonet 3D · открытие проекта'));
  box.appendChild(makeEl('div', 'proj-load-name', name || 'Проект'));
  const bar = makeEl('div', 'proj-load-bar');
  projLoad.fill = document.createElement('i');
  bar.appendChild(projLoad.fill);
  box.appendChild(bar);
  const row = makeEl('div', 'proj-load-row');
  projLoad.stage = makeEl('span', '', 'Чтение файла');
  projLoad.pct = makeEl('b', '', '0 %');
  row.appendChild(projLoad.stage); row.appendChild(projLoad.pct);
  box.appendChild(row);
  el.appendChild(box);
  document.body.appendChild(el);
  projLoad.el = el; projLoad.frac = 0;
}
const PROJ_LOAD_STAGES = { read: [0, 0.6], unpack: [0.6, 0.82], check: [0.82, 0.9], build: [0.9, 1] };
function projLoadSet(stage, f, text){
  if (!projLoad.el) return;
  const [a, b] = PROJ_LOAD_STAGES[stage] || [0, 1];
  const frac = Math.max(projLoad.frac, a + (b - a) * clamp(f || 0, 0, 1));
  projLoad.frac = frac;
  projLoad.fill.style.width = (frac * 100).toFixed(1) + '%';
  projLoad.pct.textContent = Math.round(frac * 100) + ' %';
  if (text) projLoad.stage.textContent = text;
}
function projLoadHide(){
  const el = projLoad.el;
  if (!el) return;
  projLoad.el = null; projLoad.frac = 0; projLoad.mb = 0;
  el.classList.add('fade');
  setTimeout(() => el.remove(), 320);
}
const projFileTitle = () => decodeURIComponent((location.pathname || '').split('/').pop() || '').replace(/\.[^.]+$/, '');
function s3dLoadTick(frac, mb){
  if (document.readyState !== 'loading') return;
  if (!projLoad.el){
    if (!(mb >= PROJ_LOAD_MIN_MB)) return;
    projLoadShow(projFileTitle(), mb);
  }
  projLoadSet('read', frac, 'Чтение файла' + (projLoad.mb ? ' · ' + projLoad.mb + ' МБ' : ''));
}
window.s3dLoadTick = s3dLoadTick;
let projYieldAt = 0;
async function projYield(force){
  const now = performance.now();
  if (!force && now - projYieldAt < 40) return;
  await new Promise(r => setTimeout(r, 0));
  if (force) await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  projYieldAt = performance.now();
}
function projectBinRefs(p){
  const refs = new Map();
  const walk = o => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)){ if (o.length && typeof o[0] !== 'object') return; o.forEach(walk); return; }
    if (typeof o.$b === 'number' && typeof o.bytes === 'number'){ refs.set(o.$b, o); return; }
    for (const k in o) walk(o[k]);
  };
  walk(p);
  return [...refs.values()];
}
async function predecodeProjectBins(p, decodeAsync, onFrac){
  const refs = projectBinRefs(p);
  const total = refs.reduce((a, r) => a + r.bytes, 0) || 1;
  const done = new Map();
  let base = 0;
  for (const ref of refs){
    try { done.set(ref.$b, await decodeAsync(ref, b => onFrac((base + b) / total))); }
    catch (e) { done.set(ref.$b, e); }
    base += ref.bytes;
    onFrac(base / total);
  }
  return ref => {
    const v = done.get(ref.$b);
    if (v instanceof Error) throw v;
    if (!v) throw new Error('нет блока данных рельефа ' + ref.$b);
    return v;
  };
}
function domBinNodes(n){
  const out = [];
  const first = document.getElementById('s3dBin' + n);
  if (!first) return out;
  out.push(first);
  for (let k = 1; ; k++){ const el = document.getElementById('s3dBin' + n + '_' + k); if (!el) break; out.push(el); }
  return out;
}
async function domBinDecodeAsync(ref, onBytes){
  const nodes = domBinNodes(ref.$b);
  if (!nodes.length) throw new Error('нет блока данных рельефа ' + ref.$b);
  const out = new Uint8Array(ref.bytes);
  const STEP = 4 * 262144;
  let o = 0;
  for (const node of nodes){
    const text = node.textContent;
    for (let i = 0; i < text.length && o < out.length; i += STEP){
      const bin = atob(text.slice(i, i + STEP));
      for (let k = 0; k < bin.length && o < out.length; k++) out[o++] = bin.charCodeAt(k);
      if (onBytes) onBytes(o);
      await projYield();
    }
    node.textContent = '';
  }
  if (o !== ref.bytes) throw new Error('блок данных рельефа повреждён');
  return out;
}
function findBytes(buf, pat, from){
  const first = pat[0], last = buf.length - pat.length;
  for (let i = buf.indexOf(first, from); i >= 0 && i <= last; i = buf.indexOf(first, i + 1)){
    let k = 1;
    while (k < pat.length && buf[i + k] === pat[k]) k++;
    if (k === pat.length) return i;
  }
  return -1;
}
const asciiBytes = str => Uint8Array.from(str, ch => ch.charCodeAt(0));
function fileBinReader(buf, from){
  const head = asciiBytes('data-s3d-bin="'), close = asciiBytes('</' + 'script>');
  let index = null;
  const build = () => {
    index = new Map();
    let i = from;
    for (;;){
      const h = findBytes(buf, head, i);
      if (h < 0) break;
      let k = h + head.length, num = 0;
      while (buf[k] >= 48 && buf[k] <= 57){ num = num * 10 + buf[k] - 48; k++; }
      const gt = buf.indexOf(62, k);
      const end = gt < 0 ? -1 : findBytes(buf, close, gt + 1);
      if (end < 0) break;
      if (!index.has(num)) index.set(num, []);
      index.get(num).push([gt + 1, end]);
      i = end + close.length;
    }
  };
  const reader = ref => {
    if (!index) build();
    const r = index.get(ref.$b);
    if (!r) throw new Error('нет блока данных рельефа ' + ref.$b);
    if (r.length === 1) return b64DecodeBytes(buf, r[0][0], r[0][1], ref.bytes);
    return b64DecodeRanges(buf, r, ref.bytes);
  };
  reader.decodeAsync = async (ref, onBytes) => {
    if (!index) build();
    const r = index.get(ref.$b);
    if (!r) throw new Error('нет блока данных рельефа ' + ref.$b);
    const st = { out: new Uint8Array(ref.bytes), o: 0, acc: 0, n: 0 };
    const STEP = 4 * 1024 * 1024;
    for (const [a, b] of r){
      for (let i = a; i < b; i += STEP){
        b64DecodeStep(buf, i, Math.min(b, i + STEP), st);
        if (onBytes) onBytes(st.o);
        await projYield();
      }
    }
    return b64DecodeFinish(st, ref.bytes);
  };
  return reader;
}
function b64DecodeStep(src, start, end, st){
  const out = st.out, bytes = out.length;
  let o = st.o, acc = st.acc, n = st.n;
  for (let i = start; i < end && o < bytes; i++){
    const v = B64_LUT[src[i]];
    if (v === 255) continue;
    acc = (acc << 6) | v;
    if (++n === 4){
      out[o++] = (acc >> 16) & 255;
      if (o < bytes) out[o++] = (acc >> 8) & 255;
      if (o < bytes) out[o++] = acc & 255;
      acc = 0; n = 0;
    }
  }
  st.o = o; st.acc = acc; st.n = n;
}
function b64DecodeFinish(st, bytes){
  const out = st.out;
  let o = st.o;
  const acc = st.acc, n = st.n;
  if (n === 2 && o < bytes) out[o++] = (acc >> 4) & 255;
  else if (n === 3){ if (o < bytes) out[o++] = (acc >> 10) & 255; if (o < bytes) out[o++] = (acc >> 2) & 255; }
  if (o !== bytes) throw new Error('блок данных рельефа повреждён');
  return out;
}
function b64DecodeRanges(src, ranges, bytes){
  const st = { out: new Uint8Array(bytes), o: 0, acc: 0, n: 0 };
  ranges.forEach(([a, b]) => b64DecodeStep(src, a, b, st));
  return b64DecodeFinish(st, bytes);
}
function projectJsonFromBytes(buf){
  const mark = asciiBytes(PROJECT_BLOCK_HEAD);
  const at = findBytes(buf, mark, 0);
  if (at < 0) return { json: new TextDecoder('utf-8').decode(buf), end: buf.length };
  const start = at + mark.length;
  const end = findBytes(buf, asciiBytes('</' + 'script>'), start);
  if (end < 0) throw new Error('нет данных проекта');
  return { json: new TextDecoder('utf-8').decode(buf.subarray(start, end)), end };
}

function layerBytes(L){
  if (L.type === 'lines' && L.src && L.src.polylines) return L.src.polylines.reduce((a, p) => a + p.length / 3 * 12 + 4, 0);
  return L.pos.byteLength + (L.idx ? L.idx.byteLength : 0);
}
function reliefBytes(onlyVisible){
  let b = 0;
  surfaces.forEach(s => s.layers.forEach(L => { if (!onlyVisible || L.visible || L.id === analysisLayerId) b += layerBytes(L); }));
  if (v3Ortho && v3Ortho.bytes) b += v3Ortho.bytes.byteLength;
  return b * 4 / 3;
}
function layerForProject(L, bins){
  const o = { id: L.id, name: L.name, type: L.type, color: L.color, visible: L.visible, opacity: L.opacity, tin: L.tin || null };
  if (L.type === 'lines' && L.src && L.src.polylines){
    const polys = L.src.polylines;
    let total = 0;
    polys.forEach(p => { total += p.length; });
    const flat = new Float32Array(total);
    const counts = new Uint32Array(polys.length);
    const org = worldOrigin;
    let k = 0;
    polys.forEach((p, i) => {
      counts[i] = p.length / 3;
      for (let j = 0; j < p.length; j += 3){ flat[k++] = p[j] - org.x; flat[k++] = p[j + 1] - org.y; flat[k++] = p[j + 2] - org.z; }
    });
    o.poly = { flat: encBin(flat, bins), counts: encBin(counts, bins) };
  } else {
    o.pos = encBin(L.pos, bins);
    if (L.idx) o.idx = encBin(L.idx, bins);
    if (L.type === 'points') o.hasSrc = !!L.src;
  }
  return o;
}
function layerFromProject(o){
  const org = worldOrigin;
  let L;
  if (o.type === 'lines' && o.poly){
    const flat = decF32(o.poly.flat), counts = decU32(o.poly.counts);
    const polylines = [];
    let segs = 0;
    counts.forEach(c => { segs += Math.max(0, c - 1); });
    const pos = new Float32Array(segs * 6);
    let k = 0, q = 0;
    counts.forEach(c => {
      const w = new Float64Array(c * 3);
      for (let j = 0; j < c; j++){
        w[j * 3] = flat[k + j * 3] + org.x; w[j * 3 + 1] = flat[k + j * 3 + 1] + org.y; w[j * 3 + 2] = flat[k + j * 3 + 2] + org.z;
        if (j > 0){
          for (let d = 0; d < 3; d++) pos[q + d] = flat[k + (j - 1) * 3 + d];
          for (let d = 0; d < 3; d++) pos[q + 3 + d] = flat[k + j * 3 + d];
          q += 6;
        }
      }
      polylines.push(w);
      k += c * 3;
    });
    L = makeLayer(o.name, 'lines', o.color, pos, null, { polylines });
  } else if (o.type === 'mesh'){
    L = makeLayer(o.name, 'mesh', o.color, decF32(o.pos), o.idx ? decU32(o.idx) : null, null);
  } else {
    const pos = decF32(o.pos);
    let src = null;
    if (o.hasSrc){
      const w = new Float64Array(pos.length);
      for (let i = 0; i < pos.length; i += 3){ w[i] = pos[i] + org.x; w[i + 1] = pos[i + 1] + org.y; w[i + 2] = pos[i + 2] + org.z; }
      src = { points: w };
    }
    L = makeLayer(o.name, o.type === 'lines' ? 'lines' : 'points', o.color, pos, null, src);
  }
  L.visible = o.visible !== false;
  L.opacity = Number.isFinite(o.opacity) ? o.opacity : 100;
  if (o.tin) L.tin = o.tin;
  return L;
}

function buildProjectData(reliefMode, bins){
  const rnd = (v, k) => v == null || !Number.isFinite(v) ? null : Math.round(v * k) / k;
  const attrNames = attrFields.map(f => f.name);
  const surfOut = reliefMode === 'none' ? [] : surfaces.map(s => ({
    id: s.id, name: s.name, file: s.file,
    layers: s.layers.filter(L => reliefMode !== 'visible' || L.visible || L.id === analysisLayerId).map(L => layerForProject(L, bins))
  })).filter(s => s.layers.length);
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_FORMAT_VERSION,
    savedAt: new Date().toISOString(),
    origin: worldOrigin,
    datasets: datasets.map(d => ({ id: d.id, name: d.name, kind: d.kind, visible: d.visible, holeId: d.holeId ?? null, manual: !!d.manual })),
    holes: holes.map(h => ({ id: h.id, name: h.name, collar: h.collar, path: h.path, axis: h.axis, input: h.input,
      source: h.source, maxDepth: h.maxDepth, assumedVertical: !!h.assumedVertical })),
    rows: {
      attrNames,
      data: allData.map(r => [r.key, r.ds, r.src === 'hole' ? 1 : 0, r.hole, rnd(r.depth, 1e4), rnd(r.x, 1e4), rnd(r.y, 1e4), rnd(r.z, 1e4),
        rnd(r.dip, 1e6), rnd(r.dipDir, 1e6)].concat(attrNames.map(n => r.attrs[n] || '')))
    },
    surfaces: surfOut,
    ortho: reliefMode === 'none' ? null : orthoForProject(bins),
    analysisLayerId,
    reliefRole: 1,
    view: {
      asCat: Object.fromEntries(attrFields.map(f => [f.name, !!f.asCat])),
      zRange: { min: zRange.min, max: zRange.max },
      legend: { ...legend },
      legendColors,
      tabs: {
        main: tabForProject(mainCtx),
        groups: groups.map(g => ({ id: g.id, name: g.name, color: g.color, ...tabForProject(g.ctx), keys: Array.from(g.members) })),
        items: datasets.filter(d => d.ctx).map(d => { const t = tabForProject(d.ctx); delete t.keys; return { ds: d.id, ...t }; }),
        layout: { split: splitMode, panes: visiblePanes().map(p => p.tabId), focus: focusIdx }
      },
      window: windowStateForProject(),
      hazard: typeof hazardStateForProject === 'function' ? hazardStateForProject() : null,
      terzaghi: { minAngle: terzaghiMinAngleDeg, mapMode: tzMapMode },
      stereo: { pointSize: pointSizeEl.value, contour: smoothContourStrength, densityScale: isDensityScaleOn(), upperHemisphere, autoContour: smoothAutoEnabled,
        contourOpt: { ...contourOpt }, pointAlpha: diagPointAlpha, singleColor: singlePointColor,
        projection: projEqualArea ? 'area' : 'angle', grid: gridKind, azLabels: showAzLabels, caption: showCondCaption },
      v3: { cam: { ...v3.cam }, settings: { ...v3.settings } }
    }
  };
}
function blindFromProject(b){
  if (!b || typeof b !== 'object') return null;
  const w = Number(b.width);
  return { on: !!b.on, width: Number.isFinite(w) ? clamp(Math.round(w), 0, 90) : BLIND_DEFAULT_WIDTH };
}
function tabForProject(c){
  return withCtx(c, () => ({ keys: Array.from(selectedKeySet), sets: setsStateForProject(), kin: { ...kin }, slopeOpts: { ...slopeOpts },
    blind: c.blind ? { on: !!c.blind.on, width: c.blind.width } : null, filters: filtersForProject(filters), tz: !!terzaghiOn }));
}
function filtersForProject(list){
  return (list || []).map(f => ({ key: f.key, type: f.type, sel: f.sel ? Array.from(f.sel) : null, min: f.min, max: f.max, keepEmpty: !!f.keepEmpty,
    scope: f.scope ? { hole: !!f.scope.hole, map: !!f.scope.map } : null }));
}
const fixFilterKey = k => k === 'domain' ? 'group' : k;
function filtersFromProject(list){
  return (Array.isArray(list) ? list : []).filter(f => f && (getField(fixFilterKey(f.key)) || DYNAMIC_FIELD_KEYS.includes(fixFilterKey(f.key)))).map(f => {
    const flt = { id: nextFilterId++, key: fixFilterKey(f.key), type: f.type === 'range' ? 'range' : 'cat', sel: Array.isArray(f.sel) ? new Set(f.sel) : null,
      min: f.min ?? null, max: f.max ?? null, keepEmpty: !!f.keepEmpty,
      scope: f.scope && (f.scope.hole || f.scope.map) ? { hole: !!f.scope.hole, map: !!f.scope.map } : null };
    const fd = getField(flt.key);
    if (flt.type === 'cat' && flt.sel && fd){
      const vals = categoryValues(fd);
      const cur = new Set(vals);
      Array.from(flt.sel).forEach(v => { if (!cur.has(v)) flt.sel.delete(v); });
      flt.total = vals.length; flt.known = cur;
    }
    return flt;
  });
}
function ctxFromProject(c, t){
  c.blind = blindFromProject(t.blind);
  withCtx(c, () => {
    restoreSetsState(t.sets);
    if (t.kin) Object.assign(kin, t.kin);
    if (t.slopeOpts) Object.assign(slopeOpts, t.slopeOpts);
    filters = filtersFromProject(t.filters);
    terzaghiOn = !!t.tz;
  });
}
async function buildProjectBlob(mode, onProgress){
  const bins = [];
  const data = buildProjectData(mode, bins);
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const bodyTag = '</' + 'body>';
  const at = APP_TEMPLATE.lastIndexOf(bodyTag);
  const total = bins.reduce((a, b) => a + b.byteLength, 0);
  const dataChars = json.length + bins.reduce((a, b) => a + Math.ceil(b.byteLength / 3) * 4, 0);
  const fileMb = Math.max(1, Math.round((APP_TEMPLATE.length + dataChars) / 1e6));
  const tick = f => '<script data-s3d-tick>window.s3dLoadTick&&s3dLoadTick(' + Math.min(1, f).toFixed(4) + ',' + fileMb + ')</' + 'script>\n';
  const PART_CHARS = 8e6;
  const parts = [at < 0 ? APP_TEMPLATE : APP_TEMPLATE.slice(0, at), tick(0), PROJECT_BLOCK_HEAD + json + '</' + 'script>\n'];
  let readChars = json.length;
  parts.push(tick(readChars / dataChars));
  let done = 0, chunks = [], chunkChars = 0;
  const flush = () => { if (chunks.length){ parts.push(new Blob(chunks)); chunks = []; chunkChars = 0; } };
  for (let n = 0; n < bins.length; n++){
    const a = bins[n];
    const u8 = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    let part = 0, partChars = 0;
    const open = () => parts.push('<script type="application/octet-stream" ' + 'data-s3d-bin="' + n + '" id="s3dBin' + n + (part ? '_' + part : '') + '">');
    open();
    for (let i = 0; i < u8.length; i += B64_SLICE){
      const piece = b64Slice(u8.subarray(i, Math.min(u8.length, i + B64_SLICE)));
      chunks.push(piece);
      chunkChars += piece.length;
      partChars += piece.length;
      readChars += piece.length;
      done += Math.min(B64_SLICE, u8.length - i);
      if (partChars >= PART_CHARS && i + B64_SLICE < u8.length){
        flush();
        parts.push('</' + 'script>\n' + tick(readChars / dataChars));
        part++; partChars = 0;
        open();
      }
      if (chunkChars >= 16e6){
        flush();
        if (onProgress) onProgress(done / total);
        await new Promise(r => setTimeout(r, 0));
      }
    }
    flush();
    parts.push('</' + 'script>\n' + tick(readChars / dataChars));
  }
  bins.length = 0;
  if (at >= 0) parts.push(APP_TEMPLATE.slice(at));
  return new Blob(parts, { type: 'text/html' });
}
async function saveProject(){
  if (!allData.length && !surfaces.length) return false;
  const doSave = async (mode) => {
    let blob = null;
    try {
      blob = await withBusy('Сохранение проекта…', () => buildProjectBlob(mode, f => setBusyText('Сохранение проекта… ' + Math.round(f * 100) + ' %')));
    } catch (e) {
      console.error(e);
      showToast('Проект не удалось собрать: ' + (e && e.message ? e.message : e) + '. Попробуйте сохранить без каркасов или только видимые слои.', 'warn', 9000);
      return false;
    }
    const ok = await saveBlobAs(blob, projectBaseName() + '.html', 'Проект Stereonet 3D', 'text/html', '.html');
    if (ok) markProjectSaved();
    return !!ok;
  };
  const all = reliefBytes(false);
  if (all < 25e6) return doSave('all');
  const mb = b => Math.max(1, Math.round(b / 1e6)) + ' МБ';
  let mode = 'visible';
  const box = makeEl('div', 'imp-radio-list');
  [['all', 'Все каркасы — ' + mb(all)], ['visible', 'Только видимые слои — ' + mb(reliefBytes(true))], ['none', 'Без каркасов (только замеры и настройки)']].forEach(([k, label]) => {
    const l = makeEl('label', 'imp-check');
    const rb = document.createElement('input'); rb.type = 'radio'; rb.name = 'prjRelief'; rb.checked = k === mode;
    rb.addEventListener('change', () => { if (rb.checked) mode = k; });
    l.appendChild(rb); l.appendChild(makeEl('span', '', label));
    box.appendChild(l);
  });
  return new Promise(resolve => showAppNotice({
    title: 'Сохранение проекта',
    lines: ['Проект — копия приложения с данными: открывается двойным щелчком. Каркасы занимают много места — что сохранить?'],
    nodes: [box],
    okLabel: 'Сохранить',
    onOk: () => { setTimeout(async () => resolve(await doSave(mode)), 0); },
    onCancel: () => resolve(false)
  }));
}

function resetTabs(){
  closeItemSwitcher();
  if (splitMode !== 'none') setSplit('none');
  if (focusIdx !== 0){ focusIdx = 0; paneUse(panes[0]); }
  loadCtx(mainCtx);
  panes.forEach(p => { p.tabId = MAIN_TAB; });
  groups = [];
  nextGroupId = 1;
  groupsVersion++;
  navMulti.ids = new Set();
  panes.forEach(x => x.root.classList.toggle('focused', x === focusedPane()));
}
function resetAll(){
  resetTabs();
  if (typeof v3Ortho !== 'undefined' && v3Ortho){ if (v3Ortho.tex && v3.ok) v3.gl.deleteTexture(v3Ortho.tex); v3Ortho = null; }
  surfaces.forEach(s => s.layers.forEach(L => { v3FreeGpu(L.gpu); if (L.hazGpu) v3FreeGpu(L.hazGpu); }));
  surfaces = [];
  analysisLayerId = null;
  allData = []; datasets = []; holes = []; attrFields = [];
  worldOrigin = null;
  pickedKeys = new Set(); hoverRow = null;
  filters = [];
  zRange = { min: null, max: null };
  legend.key = 'group'; legend.min = null; legend.max = null;
  Object.keys(legendColors).forEach(k => delete legendColors[k]);
  selectedKeySet.clear(); selMask = new Uint8Array(0); selCount = 0;
  kin = { ...KIN_DEFAULTS }; slopeOpts = { ...SLOPE_DEFAULTS };
  if (typeof resetWindowState === 'function') resetWindowState();
  if (typeof hazardReset === 'function') hazardReset();
  selHistory.length = 0; selFuture.length = 0;
  lassoPreviewMask = null;
  restoreSetsState(null);
  v3.fittedOnce = false;
  v3.fittedPts = false;
  v3.ptsBox = null;
  densityCache = null;
  kinInvalidate();
  weightsKey = '';
  slopeCacheReset();
  projectName = '';
  markProjectSaved();
  dataChanged();
}
function validateProject(p){
  if (!p || typeof p !== 'object' || p.format !== PROJECT_FORMAT) return 'Это не файл проекта Stereonet 3D.';
  if (typeof p.version !== 'number' || p.version > PROJECT_FORMAT_VERSION) return 'Проект сохранён более новой версией приложения.';
  if (!p.rows || !Array.isArray(p.rows.data) || !Array.isArray(p.datasets)) return 'Проект повреждён: нет таблицы замеров.';
  return null;
}

const HOLE_MAX_DEPTH = 5000;
const projNum = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : null;
const isPlainObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const KIN_RULES = { show: ['bool'], mode: ['enum', Object.keys(KIN_MODES)], slopeSrc: ['enum', ['manual', 'local']],
  slopeDip: ['num', 0, 90], slopeDipDir: ['num', -360, 720], phi: ['num', 0, 89], latPlanar: ['num', 0, 90], latTopple: ['num', 0, 90], wedgeRadius: ['num', 0.5, 500],
  wedgeMinAngle: ['num', 0, 89], wedgeMinPairs: ['num', 1, 10000], wedgeMinShare: ['num', 0, 100] };
const SLOPE_RULES = { radius: ['num', 2, 200], mode: ['enum', ['bench', 'overall']], minFaceDip: ['num', 5, 85], minFaceShare: ['num', 0, 100], minFaceArea: ['num', 0, 100000] };
const V3_SETTING_RULES = { pointSize: ['num', 0, 100], pointAlpha: ['num', 0, 1], pointStyle: ['enum', ['point', 'ball', 'disc']], sizeMode: ['enum', ['rel', 'abs']],
  pointSizeM: ['num', 0.01, 1000], meshOpacity: ['num', 0, 100], meshColorMode: ['enum', ['flat', 'elev', 'ortho']], dimUnselected: ['bool'], pointsOnTop: ['bool'],
  labels: ['bool'], zExag: ['num', 0.01, 100], lift: ['num', 0, 1000], clipToZFilter: ['bool'] };
const V3_CAM_RULES = { tx: ['num', -1e9, 1e9], ty: ['num', -1e9, 1e9], tz: ['num', -1e9, 1e9], dist: ['num', 1e-3, 1e9], yaw: ['num', -1e6, 1e6], pitch: ['num', -90, 90],
  persp: ['bool'], fov: ['num', 5, 150] };
const KIN_FIELD_NAMES = { show: 'вкл.', mode: 'вид анализа', slopeSrc: 'откос', slopeDip: 'угол откоса', slopeDipDir: 'направление откоса', phi: 'φ',
  minFaceShare: 'доля граней', minFaceArea: 'площадь граней', latPlanar: 'боковой предел', latTopple: 'боковой предел', wedgeRadius: 'радиус пар', wedgeMinAngle: 'мин. угол пары', wedgeMinPairs: 'порог пар', wedgeMinShare: 'порог доли', radius: 'радиус откоса', minFaceDip: 'грань от' };
function sanitizeByRules(src, rules, defaults, bad){
  const out = { ...defaults };
  if (!isPlainObj(src)){ if (src != null) bad.push('весь блок'); return out; }
  for (const [k, rule] of Object.entries(rules)){
    if (!(k in src)) continue;
    const v = src[k];
    let ok = null;
    if (rule[0] === 'bool') ok = typeof v === 'boolean' ? v : (v === 0 || v === 1 ? !!v : null);
    else if (rule[0] === 'enum') ok = rule[1].includes(v) ? v : null;
    else { const n = projNum(v); ok = n != null && n >= rule[1] && n <= rule[2] ? n : null; }
    if (ok === null){ bad.push(k); continue; }
    out[k] = ok;
  }
  return out;
}
function prepareProjectLayer(lo){
  if (!isPlainObj(lo)) throw new Error('нет описания слоя');
  const type = lo.type;
  if (!['mesh', 'lines', 'points'].includes(type)) throw new Error('неизвестный вид слоя');
  const finiteAll = a => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
  const read = (v, T) => {
    try { return decTyped(v, T); }
    catch (e) { throw new Error(e instanceof RangeError ? 'данные обрезаны' : (e.message || 'данные не читаются')); }
  };
  const o = { id: lo.id, name: String(lo.name ?? 'Слой').slice(0, 200), type, color: /^#[0-9a-f]{6}$/i.test(String(lo.color || '')) ? lo.color : '#c9c1b2',
    visible: lo.visible !== false, opacity: projNum(lo.opacity) != null ? clamp(projNum(lo.opacity), 0, 100) : 100, tin: null };
  if (isPlainObj(lo.tin)){
    const t = lo.tin;
    o.tin = { densify: projNum(t.densify) ?? 0, maxEdge: projNum(t.maxEdge) ?? 0, use: Array.isArray(t.use) ? t.use.filter(x => projNum(x) != null) : [] };
    if (isPlainObj(t.check)) o.tin.check = t.check;
    if (isPlainObj(t.report)) o.tin.report = t.report;
  }
  if (type === 'lines' && lo.poly){
    if (!isPlainObj(lo.poly)) throw new Error('нет вершин линий');
    const flat = read(lo.poly.flat, Float32Array), counts = read(lo.poly.counts, Uint32Array);
    let total = 0;
    for (let i = 0; i < counts.length; i++) total += counts[i];
    if (total * 3 !== flat.length) throw new Error('число вершин не сходится — данные обрезаны');
    if (!finiteAll(flat)) throw new Error('в координатах вершин не числа');
    o.poly = { flat, counts };
    return o;
  }
  const pos = read(lo.pos, Float32Array);
  const per = type === 'lines' ? 6 : (type === 'mesh' && !lo.idx ? 9 : 3);
  if (!pos.length || pos.length % per) throw new Error('число вершин не сходится — данные обрезаны');
  if (!finiteAll(pos)) throw new Error('в координатах вершин не числа');
  o.pos = pos;
  if (lo.idx != null){
    if (type !== 'mesh') throw new Error('лишние индексы');
    const idx = read(lo.idx, Uint32Array);
    const nv = pos.length / 3;
    if (!idx.length || idx.length % 3) throw new Error('треугольники обрезаны');
    for (let i = 0; i < idx.length; i++) if (idx[i] >= nv) throw new Error('треугольники ссылаются на несуществующие вершины');
    o.idx = idx;
  }
  if (type === 'points') o.hasSrc = !!lo.hasSrc;
  return o;
}
function prepareProject(p0){
  const problem = validateProject(p0);
  if (problem) return { error: problem };
  const issues = [];
  const p = { ...p0 };
  const nf = n => n.toLocaleString(numLoc());

  const vec = v => isPlainObj(v) && [v.n, v.e, v.d].every(x => projNum(x) != null) && Math.hypot(+v.n, +v.e, +v.d) > 1e-9 ? normalizeVec({ n: +v.n, e: +v.e, d: +v.d }) : null;
  const holeIds = new Set(), badHoles = [];
  p.holes = [];
  (Array.isArray(p0.holes) ? p0.holes : []).forEach(h => {
    if (!isPlainObj(h)){ badHoles.push('без описания'); return; }
    const id = projNum(h.id), c = h.collar;
    const collar = isPlainObj(c) && [c.x, c.y, c.z].every(x => projNum(x) != null) ? { x: +c.x, y: +c.y, z: +c.z } : null;
    let path = null, badPath = false;
    if (Array.isArray(h.path) && h.path.length){
      path = h.path.map(st => isPlainObj(st) && projNum(st.depth) != null && vec(st.axis) ? { ...st, depth: +st.depth, axis: vec(st.axis) } : null);
      if (path.some(x => !x)){ badPath = true; path = null; }
    }
    const axis = h.axis != null ? vec(h.axis) : null;
    const md = projNum(h.maxDepth);
    const name = String(h.name ?? ('№ ' + id));
    if (id == null || holeIds.has(id) || !collar || badPath || (!path && h.axis != null && !axis) || (md != null && (md <= 0 || md > HOLE_MAX_DEPTH))){ badHoles.push('«' + name + '»'); return; }
    holeIds.add(id);
    const hole = { ...h, id, name, collar, path, axis: axis || null, maxDepth: md != null ? md : 1 };
    if (!path && !axis){ hole.axis = { n: 0, e: 0, d: 1 }; hole.assumedVertical = true; }
    p.holes.push(hole);
  });
  const dsIds = new Set();
  let badDs = 0;
  p.datasets = [];
  p0.datasets.forEach(d => {
    const id = isPlainObj(d) ? projNum(d.id) : null;
    if (id == null || dsIds.has(id)){ badDs++; return; }
    const kind = d.kind === 'hole' ? 'hole' : 'map';
    const holeId = d.holeId == null ? null : projNum(d.holeId);
    if (kind === 'hole' && !holeIds.has(holeId)) return;
    dsIds.add(id);
    p.datasets.push({ id, name: String(d.name ?? ('Набор ' + id)).slice(0, 200), kind, visible: d.visible !== false, holeId, manual: !!d.manual });
  });
  if (badHoles.length) issues.push((badHoles.length === 1 ? 'Скважина ' : 'Скважины ') + badHoles.slice(0, 6).join(', ') + (badHoles.length > 6 ? ' и ещё ' + (badHoles.length - 6) : '') +
    ': нет устья, траектории или глубины — ' + (badHoles.length === 1 ? 'пропущена' : 'пропущены') + ' вместе с замерами.');
  if (badDs) issues.push('Наборы замеров без номера: ' + badDs + ' — пропущены вместе с замерами.');

  const rows = p0.rows;
  const names = Array.isArray(rows.attrNames) ? rows.attrNames.map(n => String(n)) : (rows.attrNames == null ? [] : null);
  if (!names) issues.push('Список полей замеров (порода, участок и др.) повреждён — значения полей не загружены, ориентация и координаты — загружены.');
  const holeMap = new Map(p.holes.map(h => [h.id, h]));
  const keys = new Set();
  let badRows = 0, noCoord = 0, lostWithDs = 0;
  const data = [];
  for (const a of rows.data){
    if (!Array.isArray(a)){ badRows++; continue; }
    const key = projNum(a[0]), ds = projNum(a[1]);
    if (!dsIds.has(ds)){ lostWithDs++; continue; }
    const dip = projNum(a[8]), dd = projNum(a[9]);
    if (key == null || !Number.isInteger(key) || keys.has(key) || dip == null || dd == null || dip < -1e-6 || dip > 90 + 1e-6){ badRows++; continue; }
    const isHole = !!a[2];
    let x = projNum(a[5]), y = projNum(a[6]), z = projNum(a[7]);
    const depth = a[4] == null ? null : projNum(a[4]);
    let holeId = null;
    if (isHole){
      holeId = projNum(a[3]);
      const h = holeMap.get(holeId);
      if (!h || depth == null || depth < 0){ badRows++; continue; }
      if (x == null || y == null || z == null){ const q = holePositionAt(h, depth); x = q.x; y = q.y; z = q.z; }
    } else if (x == null || y == null || z == null){ noCoord++; continue; }
    keys.add(key);
    data.push([key, ds, isHole ? 1 : 0, holeId, depth, x, y, z, clamp(dip, 0, 90), dd].concat(names ? names.map((n, i) => a[10 + i] ?? '') : []));
  }
  p.rows = { attrNames: names || [], data };
  if (badRows) issues.push('Замеры с неверной ориентацией, номером или глубиной: ' + nf(badRows) + ' — пропущены.');
  if (noCoord) issues.push('Замеры картирования без координат X, Y, Z: ' + nf(noCoord) + ' — пропущены.');
  if (lostWithDs && !badHoles.length && !badDs) issues.push('Замеры без набора: ' + nf(lostWithDs) + ' — пропущены.');

  const o = p0.origin;
  p.origin = isPlainObj(o) && [o.x, o.y, o.z].every(v => projNum(v) != null) ? { x: +o.x, y: +o.y, z: +o.z } : null;
  const srcSurf = Array.isArray(p0.surfaces) ? p0.surfaces.filter(isPlainObj) : [];
  const nLayers = srcSurf.reduce((s, x) => s + (Array.isArray(x.layers) ? x.layers.length : 0), 0);
  let analysisName = null;
  srcSurf.forEach(s => (Array.isArray(s.layers) ? s.layers : []).forEach(lo => { if (isPlainObj(lo) && lo.id === p0.analysisLayerId) analysisName = String(lo.name ?? '') + '» (' + String(s.name ?? '') + ')'; }));
  let reliefLost = false, reliefWhy = '';
  p.surfaces = [];
  if (nLayers && !p.origin){
    issues.push('Привязка рельефа к координатам повреждена — каркасы и поверхности (' + nLayers + ' сл.) не загружены.');
    reliefLost = p0.analysisLayerId != null;
  } else {
    const badLayers = [];
    srcSurf.forEach(s => {
      const out = { id: s.id, name: String(s.name ?? 'Рельеф'), file: String(s.file || s.name || 'Рельеф'), layers: [] };
      (Array.isArray(s.layers) ? s.layers : []).forEach(lo => {
        try { out.layers.push(prepareProjectLayer(lo)); }
        catch (e) {
          if (lo && lo.id === p0.analysisLayerId){ reliefLost = true; reliefWhy = e.message || String(e); }
          else badLayers.push('«' + String((lo && lo.name) ?? '?') + '» (' + out.name + '): ' + (e.message || e));
        }
      });
      if (out.layers.length) p.surfaces.push(out);
    });
    badLayers.slice(0, 8).forEach(t => issues.push('Слой рельефа ' + t + ' — не загружен.'));
    if (badLayers.length > 8) issues.push('И ещё слоёв рельефа с повреждёнными данными: ' + (badLayers.length - 8) + '.');
  }
  if (reliefLost) issues.unshift('Рельеф анализа ' + (analysisName ? '«' + analysisName + ' ' : '') + 'не загружен' + (reliefWhy ? ': ' + reliefWhy : '') +
    '. Без него нет откоса у точек: кинематика с откосом «по поверхности», поправка Терцаги по откосу и подсветка опасных участков не считаются, пока рельеф не назначен заново.');
  p.ortho = null;
  if (isPlainObj(p0.ortho) && p0.ortho.data != null){
    const t = p0.ortho, aff = t.aff;
    try {
      if (!isPlainObj(aff) || !['A', 'B', 'C', 'D', 'E', 'F'].every(k => projNum(aff[k]) != null) || !(projNum(t.cols) > 0) || !(projNum(t.rows) > 0)) throw new Error('нет привязки снимка');
      p.ortho = { ...t, data: new Uint8Array(decTyped(t.data, Uint8Array)) };
    } catch (e) { issues.push('Ортофотоплан не прочитан (' + (e instanceof RangeError ? 'данные обрезаны' : e.message) + ') — не загружен.'); }
  }
  if (!p.rows.data.length && !p.surfaces.length && (rows.data.length || nLayers)) return { error: 'В проекте не осталось ни одного читаемого замера или слоя рельефа.' };

  const view = isPlainObj(p0.view) ? { ...p0.view } : {};
  const kinBad = new Map();
  const note = (label, list) => { if (!list.length) return; if (!kinBad.has(label)) kinBad.set(label, new Set()); list.forEach(k => kinBad.get(label).add(KIN_FIELD_NAMES[k] || k)); };
  const keyList = v => Array.isArray(v) ? v.map(projNum).filter(k => k != null) : [];
  const fixTab = (t, label) => {
    if (!isPlainObj(t)) return null;
    const out = { ...t };
    if ('kin' in t){
      const bad = [];
      out.kin = sanitizeByRules(t.kin, KIN_RULES, KIN_DEFAULTS, bad);
      if (isPlainObj(t.kin) && !('wedgeMinAngle' in t.kin)) out.kin.wedgeMinAngle = 0;
      note(label, bad);
    }
    if ('slopeOpts' in t){
      const bad = [];
      out.slopeOpts = sanitizeByRules(t.slopeOpts, SLOPE_RULES, SLOPE_DEFAULTS, bad);
      if (isPlainObj(t.slopeOpts) && !('minFaceShare' in t.slopeOpts)){ out.slopeOpts.minFaceShare = 0; out.slopeOpts.minFaceArea = 0; }
      note(label, bad);
    }
    if ('keys' in t) out.keys = keyList(t.keys);
    if ('filters' in t) out.filters = Array.isArray(t.filters) ? t.filters.filter(isPlainObj).map(f => ({ ...f, min: f.min == null ? null : projNum(f.min), max: f.max == null ? null : projNum(f.max) })) : [];
    return out;
  };
  const dsName = id => { const d = p.datasets.find(x => x.id === id); return d ? '«' + d.name + '»' : 'набор'; };
  if (isPlainObj(view.tabs)){
    const tv = { ...view.tabs };
    tv.main = fixTab(tv.main, '«Выборка»');
    tv.groups = Array.isArray(tv.groups) ? tv.groups.map((g, i) => fixTab(g, 'группа «' + String((g && g.name) || i + 1) + '»')).filter(Boolean) : [];
    tv.items = Array.isArray(tv.items) ? tv.items.map(t => fixTab(t, dsName(projNum(t && t.ds)))).filter(Boolean) : [];
    view.tabs = tv;
  } else {
    delete view.tabs;
    if ('kin' in view){ const bad = []; const raw = view.kin; view.kin = sanitizeByRules(raw, KIN_RULES, KIN_DEFAULTS, bad); if (isPlainObj(raw) && !('wedgeMinAngle' in raw)) view.kin.wedgeMinAngle = 0; note('«Выборка»', bad); }
    if ('slopeOpts' in view){ const bad = []; const raw = view.slopeOpts; view.slopeOpts = sanitizeByRules(raw, SLOPE_RULES, SLOPE_DEFAULTS, bad); if (isPlainObj(raw) && !('minFaceShare' in raw)){ view.slopeOpts.minFaceShare = 0; view.slopeOpts.minFaceArea = 0; } note('«Выборка»', bad); }
    if ('selection' in view) view.selection = keyList(view.selection);
    if (Array.isArray(view.domains)) view.domains = view.domains.filter(isPlainObj).map(d => ({ ...d, keys: keyList(d.keys) }));
  }
  kinBad.forEach((set, label) => issues.push('Кинематика, ' + label + ': неверные значения (' + Array.from(set).join(', ') + ') заменены значениями по умолчанию.'));
  if (isPlainObj(view.v3)){
    const bad = [];
    const v3o = { ...view.v3 };
    if ('settings' in v3o){
      v3o.settings = sanitizeByRules(v3o.settings, V3_SETTING_RULES, { ...v3.settings }, bad);
    }
    if ('cam' in v3o) v3o.cam = sanitizeByRules(v3o.cam, V3_CAM_RULES, { ...v3.cam }, bad);
    if (bad.length) issues.push('Часть настроек 3D-вида (вид точек, камера) повреждена — они оставлены как сейчас.');
    view.v3 = v3o;
  } else delete view.v3;
  if (view.legend != null){
    const lg = view.legend;
    view.legend = isPlainObj(lg) ? { key: typeof lg.key === 'string' ? lg.key : null, ramp: typeof lg.ramp === 'string' ? lg.ramp : 'viridis',
      min: lg.min == null ? null : projNum(lg.min), max: lg.max == null ? null : projNum(lg.max) } : null;
  }
  if (view.legendColors != null && !isPlainObj(view.legendColors)) view.legendColors = null;
  else if (view.legendColors) view.legendColors = Object.fromEntries(Object.entries(view.legendColors).filter(([, m]) => isPlainObj(m)));
  if (view.asCat != null && !isPlainObj(view.asCat)) view.asCat = null;
  if (view.stereo != null && !isPlainObj(view.stereo)) view.stereo = null;
  if (view.zRange != null && !isPlainObj(view.zRange)) view.zRange = null;
  if (view.terzaghi != null && !isPlainObj(view.terzaghi)) view.terzaghi = null;
  if (view.window != null && !isPlainObj(view.window)) view.window = null;
  if (view.hazard != null && !isPlainObj(view.hazard)) view.hazard = null;
  p.view = view;
  if (p.analysisLayerId != null && reliefLost) p.analysisLayerId = null;
  return { p, issues };
}
function applyProject(p){
  resetAll();
  worldOrigin = p.origin || null;
  datasets = p.datasets.map(d => ({ id: d.id, name: d.name, kind: d.kind, visible: d.visible !== false, holeId: d.holeId ?? null, manual: !!d.manual, count: 0 }));
  holes = (p.holes || []).map(h => {
    const hole = { ...h };
    hole.trace = holeTracePoints(hole, hole.maxDepth || 1, 5);
    return hole;
  });
  const names = p.rows.attrNames || [];
  let maxKey = 0;
  allData = p.rows.data.filter(a => Array.isArray(a) && Number.isFinite(a[8]) && Number.isFinite(a[9])).map(a => {
    const attrs = {};
    names.forEach((n, i) => { const v = a[10 + i]; if (v !== '' && v != null) attrs[n] = String(v); });
    const r = makeRow(a[2] ? 'hole' : 'map', a[1], { hole: a[3], depth: a[4], x: a[5], y: a[6], z: a[7], dip: a[8], dipDir: a[9], attrs });
    r.key = a[0];
    if (r.key > maxKey) maxKey = r.key;
    return r;
  });
  datasets.forEach(d => { d.count = allData.filter(r => r.ds === d.id).length; });
  if (!worldOrigin && allData.length) ensureOrigin(bboxOfRows(allData));
  nextRowKey = maxKey + 1;
  nextDsId = Math.max(0, ...datasets.map(d => d.id)) + 1;
  nextHoleId = Math.max(0, ...holes.map(h => h.id)) + 1;
  retypeAttrFields();
  const view = p.view || {};
  if (view.asCat) attrFields.forEach(f => { if (f.name in view.asCat) f.asCat = !!view.asCat[f.name] && (f.kind === 'num'); });
  const idMap = new Map();
  (p.surfaces || []).forEach(so => {
    const surf = { id: nextSurfId++, name: so.name, file: so.file || so.name, layers: [], visible: true };
    (so.layers || []).forEach(lo => {
      try {
        const L = layerFromProject(lo);
        idMap.set(lo.id, L.id);
        surf.layers.push(L);
      } catch (e) { console.error('Слой «' + lo.name + '» не прочитан', e); }
    });
    if (surf.layers.length){ surfaces.push(surf); surf.layers.forEach(v3UploadLayer); }
  });
  analysisLayerId = p.analysisLayerId != null && idMap.has(p.analysisLayerId) ? idMap.get(p.analysisLayerId) : null;
  if (analysisLayerId == null && !p.reliefRole) surfaces.some(sf => autoAssignRelief(sf, sf.file || sf.name));
  surfaces.forEach(s => s.layers.forEach(L => { if (L.tin && Array.isArray(L.tin.use)) L.tin.use = L.tin.use.map(id => idMap.get(id)).filter(v => v != null); }));
  const st = view.stereo || {};
  if (st.pointSize != null) pointSizeEl.value = String(st.pointSize);
  contourOpt = { ...CONTOUR_DEFAULTS, ...(st.contourOpt && typeof st.contourOpt === 'object' ? st.contourOpt : {}) };
  if (!st.contourOpt && st.contour != null && Number(st.contour) === 0) contourOpt.on = false;
  if (!CONTOUR_STYLES[contourOpt.style]) contourOpt.style = 'smooth';
  if (!CONTOUR_PALETTES[contourOpt.palette]) contourOpt.palette = 'std';
  if (st.contour != null && Number(st.contour) > 0) smoothContourStrength = clamp(Number(st.contour), 1, 100);
  diagPointAlpha = Number.isFinite(Number(st.pointAlpha)) && st.pointAlpha != null ? clamp(Number(st.pointAlpha), 0.05, 1) : 1;
  if (/^#[0-9a-f]{6}$/i.test(String(st.singleColor || ''))) singlePointColor = st.singleColor;
  if (densityScaleEnabledEl) densityScaleEnabledEl.checked = !!st.densityScale;
  if (autoContourEl){ smoothAutoEnabled = st.autoContour !== false; autoContourApplied = ''; syncAutoContourUI(); }
  syncContourPop();
  upperHemisphere = !!st.upperHemisphere;
  projEqualArea = st.projection === 'area';
  gridKind = st.grid === 'equatorial' ? 'equatorial' : 'polar';
  showAzLabels = !!st.azLabels;
  showCondCaption = !!st.caption;
  syncDiagPop();
  densityGridGeom = null;
  densityCache = null;
  if (view.legend){ legend.key = view.legend.key || null; legend.ramp = view.legend.ramp || 'viridis'; legend.min = view.legend.min ?? null; legend.max = view.legend.max ?? null; }
  if (view.legendColors) Object.entries(view.legendColors).forEach(([k, m]) => { legendColors[k] = { ...m }; });
  if (legend.key === 'domain') legend.key = 'group';
  const zr = view.zRange || {};
  zRange = { min: Number.isFinite(zr.min) ? zr.min : null, max: Number.isFinite(zr.max) ? zr.max : null };
  const tv = view.tabs;
  const mainTab = tv && tv.main ? tv.main : { sets: view.sets, kin: view.kin, slopeOpts: view.slopeOpts, keys: view.selection };
  ctxFromProject(mainCtx, mainTab);
  const setsCb = document.getElementById('setsEnabled');
  if (setsCb) setsCb.checked = setsModeOn;
  const color = (c, i) => /^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : GROUP_PALETTE[i % GROUP_PALETTE.length];
  if (tv && Array.isArray(tv.groups)){
    groups = tv.groups.map((go, i) => {
      const g = { id: Number(go.id) || i + 1, name: String(go.name || ('Группа ' + (i + 1))).slice(0, 40), color: color(go.color, i), ctx: null,
        members: null, memMask: null, memCount: 0, memStamp: -1, memVersion: 0 };
      setGroupMembers(g, go.keys || []);
      g.ctx = makeTabCtx(g.id, null, []);
      ctxFromProject(g.ctx, go);
      return g;
    });
  } else {
    groups = (view.domains || []).map((d, i) => {
      const g = { id: Number(d.id) || i + 1, name: String(d.name || ('Группа ' + (i + 1))).slice(0, 40), color: color(d.color, i), ctx: null,
        members: null, memMask: null, memCount: 0, memStamp: -1, memVersion: 0 };
      setGroupMembers(g, d.keys || []);
      g.ctx = makeTabCtx(g.id, mainCtx, []);
      return g;
    });
  }
  nextGroupId = Math.max(0, ...groups.map(g => g.id)) + 1;
  (tv && Array.isArray(tv.items) ? tv.items : []).forEach(it => {
    const ds = datasets.find(d => d.id === it.ds);
    if (!ds) return;
    ds.ctx = makeTabCtx(dsItemId(ds), null, []);
    ctxFromProject(ds.ctx, it);
  });
  if (view.terzaghi){
    if (view.terzaghi.on && !(tv && tv.main && 'tz' in tv.main)) allTabCtxs().forEach(c => { if (c === liveCtx) terzaghiOn = true; else c.terzaghiOn = true; });
    terzaghiMinAngleDeg = clamp(Number(view.terzaghi.minAngle) || TERZAGHI_DEFAULT_MIN_ANGLE, 1, 60);
    tzMapMode = ['none', 'window', 'line'].includes(view.terzaghi.mapMode) ? view.terzaghi.mapMode : 'none';
  }
  weightsKey = '';
  syncTerzaghiUI();
  if (view.v3){
    if (view.v3.settings) Object.assign(v3.settings, view.v3.settings);
    v3.settings.zExag = 1;
    if (!['point', 'ball', 'disc'].includes(v3.settings.pointStyle)) v3.settings.pointStyle = 'ball';
    if (!Number.isFinite(Number(v3.settings.pointAlpha))) v3.settings.pointAlpha = 1;
    delete v3.settings.onlyVisible;
    if (view.v3.cam) Object.assign(v3.cam, view.v3.cam);
    v3.fittedOnce = true;
    v3.fittedPts = true;
  }
  reindexRows();
  dataVersion++; filterVersion++; selVersion = nextVer();
  setSelectionKeys(mainTab.keys || [], false);
  groupsVersion++;
  const migrated = migrateOldProject(view);
  if (typeof restoreWindowState === 'function') restoreWindowState(view.window);
  if (typeof restoreHazardState === 'function') restoreHazardState(view.hazard);
  kinInvalidate();
  v3SceneVersion++;
  v3UploadPoints();
  v3UploadHoles();
  v3RecomputeScene();
  if (!view.v3) v3FitTo(v3.sceneBox);
  slopeCacheReset();
  orthoFromProject(p.ortho);
  renderViewUI();
  renderSetsPanel();
  invalidate('data', 'surfaces', 'sets', 'kin', 'groups', 'colors', 'selection', 'window');
  updateEmptyState();
  const lay = tv && tv.layout;
  const mapId = id => migrated.ids.has(id) ? migrated.ids.get(id) : id;
  if (lay && Array.isArray(lay.panes)){
    const p0 = mapId(lay.panes[0]), p1 = mapId(lay.panes[1]);
    if (itemExists(p0) && p0 !== MAIN_TAB) openItem(p0);
    if ((lay.split === 'v' || lay.split === 'h') && itemExists(p1) && p1 !== p0){
      setSplit(lay.split);
      if (splitMode !== 'none'){
        openItem(p1, panes[1]);
        focusPane(lay.focus === 1 ? panes[1] : panes[0]);
      }
    }
  }
  syncNav();
  renderAnalysisForFocus();
  if (migrated.holes) setTimeout(() => showToast('Группы скважин (' + migrated.holes + ') стали самими скважинами: их системы, кинематика и фильтры — у скважин в «Данных»', null, 6500), 400);
}
function migrateOldProject(view){
  const out = { ids: new Map(), holes: 0 };
  const tv = view.tabs || {};
  const perItem = tv.main && Array.isArray(tv.main.filters);
  if (!perItem && Array.isArray(view.filters) && view.filters.length){
    const old = filtersFromProject(view.filters);
    const z = old.find(f => f.key === 'z' && f.type === 'range');
    if (z && (z.min != null || z.max != null)) zRange = { min: z.min, max: z.max };
    const rest = old.filter(f => f.key !== 'z' && filterLooksActive(f));
    if (rest.length){
      const ids = navOrder();
      ids.forEach(id => withCtx(tabCtx(id), () => {
        const own = new Set(itemFields(true).map(f => f.key));
        filters = rest.filter(f => own.has(f.key)).map(cloneFilter);
      }));
    }
  }
  const holeKeys = new Map();
  allData.forEach(r => { if (r.src === 'hole'){ if (!holeKeys.has(r.ds)) holeKeys.set(r.ds, []); holeKeys.get(r.ds).push(r.key); } });
  const colors = {};
  groups.slice().forEach(g => {
    for (const ds of datasets){
      if (ds.kind !== 'hole' || out.ids.has(g.id)) continue;
      const ks = holeKeys.get(ds.id);
      if (!ks || ks.length !== g.members.size || !ks.every(k => g.members.has(k))) continue;
      if ([...out.ids.values()].includes(dsItemId(ds))) continue;
      const c = g.ctx;
      c.id = dsItemId(ds);
      ds.ctx = c;
      out.ids.set(g.id, dsItemId(ds));
      colors[ds.name] = g.color;
      groups = groups.filter(x => x !== g);
      out.holes++;
      break;
    }
  });
  if (out.holes){
    groupsVersion++;
    if (legend.key === 'group' && !groups.length){
      legend.key = 'ds';
      legendColors.ds = { ...(legendColors.ds || {}), ...colors };
    }
  }
  return out;
}
async function readFileBytesWithProgress(file, onFrac){
  const out = new Uint8Array(file.size);
  const CH = 16 * 1024 * 1024;
  for (let o = 0; o < file.size; o += CH){
    out.set(new Uint8Array(await file.slice(o, Math.min(file.size, o + CH)).arrayBuffer()), o);
    onFrac(Math.min(1, (o + CH) / file.size));
    await projYield();
  }
  return out;
}
const projFileBig = file => file && file.size >= PROJ_LOAD_MIN_MB * 1e6;
async function readProjectJson(file){
  let buf;
  try {
    if (projFileBig(file)){
      projLoadShow(file.name.replace(/\.[^.]+$/, ''), Math.round(file.size / 1e6));
      await projYield(true);
      buf = await readFileBytesWithProgress(file, f => projLoadSet('read', f, 'Чтение файла · ' + projLoad.mb + ' МБ'));
    } else buf = await withBusy('Чтение «' + file.name + '»…', async () => new Uint8Array(await file.arrayBuffer()));
  }
  catch (e) { projLoadHide(); return { error: 'Не удалось прочитать файл «' + file.name + '»' }; }
  try {
    const { json, end } = projectJsonFromBytes(buf);
    const p = JSON.parse(json);
    return { p, bin: fileBinReader(buf, end) };
  }
  catch (e) { projLoadHide(); return { error: '«' + file.name + '» — не файл проекта (в нём нет данных)' }; }
}
async function openProjectFiles(files){
  const ds = [], own = [];
  for (const f of files){
    const r = await readProjectJson(f);
    if (r.error){ showToast(r.error, 'warn', 6000); continue; }
    if (r.p && r.p.format === 'dynamic-stereonet-project'){ projLoadHide(); ds.push({ f, p: r.p }); }
    else own.push({ f, p: r.p, bin: r.bin });
  }
  if (ds.length) addDsBatchEntries(ds.map(x => dsBatchEntry(x.f, x.p)));
  if (own.length){
    if (own.length > 1) showToast('Открывается один проект Stereonet 3D: «' + own[0].f.name + '»', 'warn', 5000);
    await openProjectFile(own[0].f, own[0]);
  }
}
async function openProjectFile(file, parsed){
  let r = parsed || null;
  if (!r){
    r = await readProjectJson(file);
    if (r.error){ showToast(r.error, 'warn', 6000); return; }
  }
  const p = r.p;
  if (p && p.format === 'dynamic-stereonet-project'){ projLoadHide(); await importDsProject(file, p); return; }
  const haveData = !!(allData.length || surfaces.length);
  let prep;
  try {
    if (projLoad.el && r.bin && r.bin.decodeAsync){
      projLoadSet('unpack', 0, 'Распаковка каркасов');
      await projYield(true);
      projBinReader = await predecodeProjectBins(p, r.bin.decodeAsync, f => projLoadSet('unpack', f, 'Распаковка каркасов'));
      projLoadSet('check', 0.5, 'Проверка данных');
      await projYield(true);
      prep = prepareProject(p);
    } else {
      projBinReader = r.bin || null;
      prep = await withBusy('Проверка проекта…', () => prepareProject(p));
    }
  }
  catch (e) { console.error(e); prep = { error: 'проект повреждён (' + (e.message || e) + ')' }; }
  finally { projBinReader = null; }
  const big = !!projLoad.el;
  projLoadHide();
  if (prep.error){
    showAppNotice({ title: 'Проект не открыт', lines: ['«' + file.name + '»: ' + prep.error, haveData ? 'Текущие данные не изменены.' : ''].filter(Boolean), okLabel: 'Понятно', cancelLabel: null });
    return;
  }
  const go = () => openPreparedProject(file, prep, big);
  if (!haveData && !prep.issues.length){ await go(); return; }
  const nodes = [];
  if (prep.issues.length){
    const lead = document.createElement('p');
    lead.textContent = 'Часть проекта не прочитана — она будет пропущена:';
    nodes.push(lead, projectIssuesList(prep.issues));
  }
  if (haveData){
    const q = document.createElement('p');
    q.textContent = 'Текущие данные будут заменены данными проекта.' + (projectUnsaved ? ' В них есть несохранённые изменения.' : '');
    nodes.push(q);
  }
  const unsaved = haveData && projectUnsaved;
  showAppNotice({
    title: 'Открыть проект «' + file.name + '»',
    nodes,
    okLabel: unsaved ? 'Сохранить и открыть' : (prep.issues.length ? 'Открыть без них' : 'Открыть'),
    extraLabel: unsaved ? 'Открыть без сохранения' : null,
    onOk: () => {
      if (!unsaved){ setTimeout(go, 0); return; }
      setTimeout(async () => {
        const saved = await saveProject();
        if (saved) await go();
        else showToast('Проект «' + file.name + '» не открыт: текущий не сохранён', 'warn', 5000);
      }, 0);
    },
    onExtra: () => { setTimeout(go, 0); }
  });
}
function projectIssuesList(issues){
  const ul = makeEl('ul', 'notice-list');
  issues.forEach(t => ul.appendChild(makeEl('li', '', t)));
  return ul;
}
function snapshotProjectState(){
  if (!(allData.length || surfaces.length)) return null;
  const bins = [];
  return { data: buildProjectData('all', bins), bins, name: projectName, title: document.title, unsaved: projectUnsaved };
}
function restoreProjectState(snap){
  if (!snap){ try { resetAll(); } catch (e) { console.error(e); } return false; }
  projBinReader = ref => { const a = snap.bins[ref.$b]; return new Uint8Array(a.buffer, a.byteOffset, a.byteLength); };
  try {
    applyProject(snap.data);
    projectName = snap.name; document.title = snap.title; projectUnsaved = snap.unsaved;
    return true;
  } catch (e) {
    console.error(e);
    try { resetAll(); } catch (e2) { console.error(e2); }
    return false;
  } finally { projBinReader = null; }
}
async function openPreparedProject(file, prep, big){
  let failed = null, restored = false;
  if (big){
    projLoadShow(file.name.replace(/\.[^.]+$/, ''), Math.round(file.size / 1e6));
    projLoadSet('build', 0.1, 'Построение сцены');
    await projYield(true);
  }
  await (big ? (async fn => { try { await fn(); } finally { projLoadSet('build', 1, 'Готово'); await projYield(true); projLoadHide(); } }) : (fn => withBusy('Открытие проекта…', fn)))(async () => {
    let snap = null;
    try { snap = snapshotProjectState(); }
    catch (e) { console.error(e); failed = 'не удалось запомнить текущие данные (' + (e.message || e) + ')'; return; }
    try {
      applyProject(prep.p);
      markProjectSaved();
      projectName = file.name.replace(/\.[^.]+$/, '');
      document.title = projectName;
    } catch (e) {
      console.error(e);
      failed = e.message || String(e);
      restored = restoreProjectState(snap);
      if (!snap) restored = null;
    }
  });
  if (failed){
    showAppNotice({ title: 'Проект не открыт', lines: ['«' + file.name + '»: ' + failed + '.',
      restored === null ? '' : (restored ? 'Прежние данные восстановлены.' : 'Прежние данные восстановить не удалось.')].filter(Boolean), okLabel: 'Понятно', cancelLabel: null });
    return false;
  }
  showToast('Проект «' + file.name + '» открыт' + (prep.issues.length ? ' без повреждённых частей' : ''));
  return true;
}
function syncProjectButtons(){
  const b = document.getElementById('saveProjectBtn');
  if (b) b.disabled = !(allData.length || surfaces.length);
}
