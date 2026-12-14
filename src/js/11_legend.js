let legend = { key: 'group', ramp: 'viridis', min: null, max: null };
const legendColors = {};
let singlePointColor = DEFAULT_POINT_FILL;
function effLegendKey(){ return legend.key === 'kin' && !(kin && kin.show) ? 'group' : legend.key; }
const RAMPS = {
  viridis: [[0, [68, 1, 84]], [0.25, [59, 82, 139]], [0.5, [33, 145, 140]], [0.75, [94, 201, 98]], [1, [253, 231, 37]]],
  spectral: [[0, [43, 131, 186]], [0.25, [171, 221, 164]], [0.5, [255, 255, 191]], [0.75, [253, 174, 97]], [1, [215, 25, 28]]],
  heat: [[0, [254, 247, 228]], [0.3, [251, 203, 112]], [0.6, [237, 108, 54]], [1, [146, 22, 42]]]
};
const RAMP_NAMES = { viridis: 'Виридис', spectral: 'Синий — красный', heat: 'Тёплая' };
const FIXED_CAT_COLORS = {
  src: { 'Картирование': '#e07a00', 'Скважина': '#1f6feb' },
  kin: { 'Критично': '#d62828', 'Не критично': '#a9b3b0', 'Нет откоса': '#e2e5e0', 'Анализ выключен': '#e2e5e0' }
};
function rampRGB(name, tt){
  const stops = RAMPS[name] || RAMPS.viridis;
  const x = clamp(tt, 0, 1);
  for (let i = 0; i < stops.length - 1; i++){
    const [t0, c0] = stops[i], [t1, c1] = stops[i + 1];
    if (x >= t0 && x <= t1){
      const k = (x - t0) / (t1 - t0 || 1);
      return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
    }
  }
  return stops[stops.length - 1][1].slice();
}
function rampCss(name){
  const stops = RAMPS[name] || RAMPS.viridis;
  return 'linear-gradient(90deg,' + stops.map(([tt, c]) => `rgb(${c.join(',')}) ${tt * 100}%`).join(',') + ')';
}
function numericValueSort(values){
  return values.slice().sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
}

const catValuesCache = new Map();
function categoryValues(f){
  if (f.key === 'set') return fractureSets.map(s => s.name).concat(['Вне систем']);
  if (f.key === 'group') return groups.map(g => g.name).concat(['Вне групп']);
  if (f.key === 'kin'){
    if (!kin.show) return ['Анализ выключен'];
    return kin.mode === 'wedge' ? ['Критично', 'Не критично', 'Нет соседей', 'Нет откоса', 'Вне выборки'] : ['Критично', 'Не критично', 'Нет откоса'];
  }
  if (f.key === 'src') return ['Картирование', 'Скважина'].filter(v => allData.some(r => fieldText(r, f) === v));
  const ck = String(f.key).startsWith('a:') ? [f.key, f.asCat ? 1 : 0, f.kind, dataVersion, rowsVersion, allData.length].join('|') : '';
  if (ck){ const hit = catValuesCache.get(f.key); if (hit && hit.ck === ck) return hit.vals.slice(); }
  const set = new Set();
  allData.forEach(r => set.add(fieldText(r, f)));
  const vals = numericValueSort(Array.from(set).filter(v => v !== ''));
  if (set.has('')) vals.push('');
  if (ck){ if (catValuesCache.size > 300) catValuesCache.clear(); catValuesCache.set(f.key, { ck, vals: vals.slice() }); }
  return vals;
}
const LITHO_PALETTE = ['#c9a66b', '#8fa8c9', '#a3c98f', '#c98fae', '#c9c08f', '#8fc9bd', '#b28fc9', '#c98f8f', '#8fb0c9', '#9ec98f'];
function isLithoFieldKey(key){
  const f = typeof lithoFieldBase === 'function' ? lithoFieldBase() : null;
  return !!f && f.key === key;
}
function categoryColor(f, value, index){
  if (f.key === 'set'){
    const s = fractureSets.find(x => x.name === value);
    return s ? s.color : DEFAULT_POINT_FILL;
  }
  if (f.key === 'group'){
    const g = groups.find(x => x.name === value);
    return g ? g.color : DEFAULT_POINT_FILL;
  }
  const map = legendColors[f.key] || (legendColors[f.key] = {});
  if (map[value]) return map[value];
  if (FIXED_CAT_COLORS[f.key] && FIXED_CAT_COLORS[f.key][value]) return FIXED_CAT_COLORS[f.key][value];
  if (value === '') return '#c9ccc6';
  if (isLithoFieldKey(f.key)) return LITHO_PALETTE[index % LITHO_PALETTE.length];
  return ATTR_PALETTE[index % ATTR_PALETTE.length];
}

let legendCache = { key: '', info: null };
function legendInfo(){
  const key = effLegendKey();
  const f = key ? getField(key) : null;
  if (!f) return null;
  const cacheKey = [key, legend.ramp, legend.min, legend.max, !!f.asCat, dataVersion,
    f.dynamic ? (setsVersion + ':' + groupsVersion + ':' + kinVersion + ':' + (liveCtx ? liveCtx.id : '')) : '', JSON.stringify(legendColors[f.key] || {})].join('|');
  if (legendCache.key === cacheKey) return legendCache.info;
  let info;
  if (fieldIsCategorical(f)){
    const vals = categoryValues(f);
    const colorMap = new Map();
    const rgbMap = new Map();
    vals.forEach((v, i) => { const c = categoryColor(f, v, i); colorMap.set(v, c); rgbMap.set(v, hexToRgb(c)); });
    info = { field: f, categorical: true, values: vals, colorMap, rgbMap };
  } else {
    let lo = Infinity, hi = -Infinity;
    allData.forEach(r => { const v = fieldNumber(r, f); if (v != null && Number.isFinite(v)){ if (v < lo) lo = v; if (v > hi) hi = v; } });
    if (!Number.isFinite(lo)){ lo = 0; hi = 1; }
    const min = legend.min != null ? legend.min : lo;
    const max = legend.max != null ? legend.max : hi;
    info = { field: f, categorical: false, min, max, dataMin: lo, dataMax: hi };
  }
  legendCache = { key: cacheKey, info };
  return info;
}
const NO_VALUE_RGB = [201, 204, 198];
const DEFAULT_RGB = hexToRgb(DEFAULT_POINT_FILL);
function rowColorRgb(r){
  const info = legendInfo();
  if (!info) return singlePointRgb();
  if (info.categorical){
    const c = info.rgbMap.get(fieldText(r, info.field));
    return c || NO_VALUE_RGB;
  }
  const v = fieldNumber(r, info.field);
  if (v == null || !Number.isFinite(v)) return NO_VALUE_RGB;
  const span = info.max - info.min;
  return rampRGB(legend.ramp, span > 0 ? (v - info.min) / span : 0.5);
}
function rowColorHex(r){
  const c = rowColorRgb(r);
  return rgbToHex(c[0], c[1], c[2]);
}
function resolvePointColor(row){ return effLegendKey() ? rowColorHex(row) : singlePointColor; }
let singleRgbCache = { hex: '', rgb: DEFAULT_RGB };
function singlePointRgb(){
  if (singleRgbCache.hex !== singlePointColor) singleRgbCache = { hex: singlePointColor, rgb: hexToRgb(singlePointColor) };
  return singleRgbCache.rgb;
}

function setLegendField(key){
  legend.key = key || null;
  legend.min = null;
  legend.max = null;
  invalidate('colors');
  renderLegendUI();
}
