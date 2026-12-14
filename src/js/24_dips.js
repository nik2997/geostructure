function dipsUnquote(v){
  v = String(v ?? '').trim();
  return v.length >= 2 && v[0] === '"' && v[v.length - 1] === '"' ? v.slice(1, -1) : v;
}
function dipsNumber(v){
  const s = String(v ?? '').trim();
  if (!s) return NaN;
  return Number(s.replace(',', '.'));
}
function parseDipsDataFile(text){
  const L = text.split(/\r?\n/);
  if (!L.some(l => l.trim() === 'Dips Data File:')) throw new Error('это не файл данных .dips8');
  const out = { settings: {}, traverses: [], collars: {}, surveys: {}, columns: [], rows: [] };
  let i = L.indexOf('project settings:');
  if (i >= 0) for (i++; i < L.length && L[i].trim(); i++){
    const m = /^\s+([^:]+?)\s*:\s?(.*)$/.exec(L[i]);
    if (m) out.settings[m[1]] = dipsUnquote(m[2]);
  }
  const entries = (startLine, endLine) => {
    const a = L.indexOf(startLine);
    const b = a < 0 ? -1 : L.indexOf(endLine, a);
    if (a < 0 || b < 0) return [];
    const map = new Map();
    for (let k = a + 1; k < b; k++){
      const m = /^\s+(\d+) ([^:]+):\s?(.*)$/.exec(L[k]);
      if (!m) continue;
      if (!map.has(m[1])) map.set(m[1], {});
      map.get(m[1])[m[2].trim()] = dipsUnquote(m[3]);
    }
    return Array.from(map.values());
  };
  out.traverses = entries('  items start:', '  items end:');
  ['oc', 'tv', 'l_oc', 'l_tv'].forEach(k => {
    out.collars[k] = entries(`  ${k} collar entries start:`, `  ${k} collar entries end:`);
    out.surveys[k] = entries(`  ${k} survey entries start:`, `  ${k} survey entries end:`);
  });
  const cs = L.indexOf('  column names start:'), ce = L.indexOf('  column names end:');
  if (cs >= 0 && ce > cs) for (let k = cs + 1; k < ce; k++){
    const m = /^\s+\d+:\s?(.*)$/.exec(L[k]);
    if (m) out.columns.push(dipsUnquote(m[1]));
  }
  const ds = L.indexOf('data start:'), de = L.indexOf('data end:');
  if (ds < 0 || de < ds) throw new Error('в файле нет таблицы данных');
  for (let k = ds + 1; k < de; k++){
    const m = /^\s+(\d+):\s?(.*)$/.exec(L[k]);
    if (!m) continue;
    const n = Number(m[1]) - 1;
    (out.rows[n] || (out.rows[n] = [])).push(m[2].trim());
  }
  out.rows = out.rows.filter(Boolean);
  return out;
}
async function readDipsDataText(file){
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const dec = new TextDecoder('windows-1251');
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) return dec.decode(bytes);
  if (typeof DecompressionStream !== 'function') throw new Error('браузер не умеет распаковывать архивы — откройте файл в Chrome, Edge или Firefox');
  const entries = parseZipEntries(buf);
  const name = Array.from(entries.keys()).find(n => /\.dips\d*$/i.test(n));
  if (!name) throw new Error('в архиве нет файла данных .dips8');
  const e = entries.get(name);
  return dec.decode(e.method === 0 ? e.data : await inflateRawBytes(e.data));
}
function dipsHoleProjects(text, fileBase){
  const D = parseDipsDataFile(text);
  const cols = D.columns;
  if (cols.length < 2) throw new Error('нет столбцов ориентации');
  const lc = cols.map(c => c.toLowerCase());
  const idx = name => lc.indexOf(name);
  const iTrav = idx('traverse'), iDist = idx('distance'), iQty = idx('quantity');
  if (iDist < 0) throw new Error('нет глубин (столбца Distance) — у замеров скважины должна быть глубина');
  const special = new Set([0, 1, iTrav, idx('set'), iDist, iQty, idx('x (easting)'), idx('y (northing)'), idx('z (elevation)')].filter(i => i >= 0));
  const iRock = lc.findIndex((c, i) => !special.has(i) && c === 'rock');
  const attrIdx = cols.map((_, i) => i).filter(i => !special.has(i) && i !== iRock);
  const attrNames = attrIdx.map(i => cols[i]);
  const out = { projects: [], skipped: 0, notes: [] };
  if (Number(D.settings.Declination || 0)) out.notes.push('магнитное склонение (Declination) не учитывается');
  if (iQty >= 0 && D.rows.some(r => r[iQty] !== '' && dipsNumber(r[iQty]) !== 1)) out.notes.push('столбец Quantity не переносится — каждая строка одна трещина');
  const parts = [];
  const travs = D.traverses.filter(tv => tv.ID != null);
  if (travs.length && iTrav >= 0){
    travs.forEach(tv => {
      const rows = D.rows.filter(r => r[iTrav] === tv.ID);
      if (rows.length) parts.push({ trav: tv, rows });
    });
    if (!parts.length) throw new Error('нет трещин, привязанных к траверсам');
  } else {
    const fmt = String(D.settings.Orientation || 'DIP/DIPDIRECTION').toUpperCase();
    if (fmt !== 'DIP/DIPDIRECTION') throw new Error('формат ориентаций ' + fmt + ' пока не поддерживается');
    parts.push({ trav: null, rows: D.rows });
  }
  const num3 = v => String(Math.round(v * 1000) / 1000);
  parts.forEach(({ trav, rows: rowsSel }) => {
    let format = 'dipdir', kind = null, convention = null;
    if (trav){
      if (trav.Type === '5'){ kind = 'oc'; format = 'alphabeta'; }
      else if (trav.Type === '6' && String(trav.Orientation) === '0') kind = 'tv';
      else { out.notes.push('траверса «' + trav.ID + '» (тип ' + trav.Type + ') пока не поддерживается'); return; }
      if (kind === 'oc'){
        const o1 = wrap360(dipsNumber(trav.Coord1) || 0);
        const near = v => Math.abs(wrap180(o1 - v)) < 1e-9;
        convention = near(0) ? { refLine: '0', refCustom: '', betaDir: 'cw', apex: 'far' }
          : near(180) ? { refLine: '180', refCustom: '', betaDir: 'cw', apex: 'far' }
          : { refLine: 'custom', refCustom: String(Math.round(o1 * 1000) / 1000), betaDir: 'cw', apex: 'far' };
      }
    }
    let survey = [], collar = null;
    if (kind){
      const negDown = String(D.settings['cbh oc plunge neg is down'] || 'yes') !== 'no';
      survey = (D.surveys[kind] || []).filter(e => e.ID === trav.ID && e.Comment !== 'Dynamic Stereonet' && e.Comment !== 'Stereonet 3D').map(e => ({
        depth: dipsNumber(e.Dist), dip: (negDown ? -1 : 1) * dipsNumber(e.Plunge), dipDir: wrap360(dipsNumber(e.Trend))
      })).filter(st => [st.depth, st.dip, st.dipDir].every(Number.isFinite)).sort((a, b) => a.depth - b.depth);
      if (!survey.length){ out.notes.push('у траверсы «' + trav.ID + '» нет инклинометрии — пропущена'); return; }
      const c = (D.collars[kind] || []).find(e => e.ID === trav.ID);
      if (c){
        const xyz = [c.X, c.Y, c.Z].map(dipsNumber);
        if (xyz.every(Number.isFinite) && xyz.some(v => v !== 0)) collar = { x: xyz[0], y: xyz[1], z: xyz[2] };
      }
    }
    const path = kind ? buildSurveyPath(survey) : null;
    const conv = convention ? { refLineDeg: wrap360(convention.refLine === 'custom' ? Number(convention.refCustom) : Number(convention.refLine)), betaClockwise: true, apexFar: true } : null;
    const src = [];
    rowsSel.forEach(r => {
      const depth = dipsNumber(r[iDist]), a = dipsNumber(r[0]), b = dipsNumber(r[1]);
      if (![depth, a, b].every(Number.isFinite)){ out.skipped++; return; }
      const attrs = {};
      attrIdx.forEach(i => { attrs[cols[i]] = r[i] ?? ''; });
      src.push({ depth, a, b, rock: iRock >= 0 ? (r[iRock] ?? '') : '', attrs });
    });
    if (!src.length) return;
    const rows = src.map(q => {
      let dip = q.a, dipDir = q.b;
      if (format === 'alphabeta'){ const pl = alphaBetaToPlane(q.a, q.b, wellAxisAtDepth(path, q.depth), conv); dip = pl.dip; dipDir = pl.dipDir; }
      return { depth: q.depth, dip, dipDir: wrap360(dipDir), rock: q.rock, attrs: q.attrs };
    }).sort((x, y) => x.depth - y.depth);
    const minD = rows[0].depth, maxD = rows[rows.length - 1].depth;
    const name = trav ? String(trav.ID) : (D.settings['project title'] || fileBase);
    out.projects.push({
      format: 'dynamic-stereonet-project',
      well: { name, axis: path && path.length ? wellAxisAtDepth(path, (minD + maxD) / 2) : null, surveyPath: path && path.length > 1 ? path : null, collar },
      data: { rows },
      input: {
        orientMode: kind ? 'table' : 'none', surveyAngleFormat: 'dipdir', surveyDipSign: 'plusDown', orientManual: { dip: '', dipDir: '' },
        collar: collar ? { x: num3(collar.x), y: num3(collar.y), z: num3(collar.z) } : { x: '', y: '', z: '' },
        survey, dataFormat: format, dataMode: 'table', convention: convention || { ...wizardState.convention },
        source: { format, attrNames, rows: src }
      }
    });
  });
  return out;
}
async function readDipsEntries(files){
  const out = [];
  for (const f of files){
    if (/\.dips9$/i.test(f.name)){
      showToast('«' + f.name + '»: формат .dips9 закрытый — пересохраните проект как .dips8 («Сохранить как») и откройте его', 'warn', 8000);
      continue;
    }
    try {
      const res = dipsHoleProjects(await readDipsDataText(f), f.name.replace(/\.[^.]+$/, ''));
      res.projects.forEach(p => { const e = dsBatchEntry(f, p); e.srcName = p.well.name; out.push(e); });
      const notes = res.notes.slice();
      if (res.skipped) notes.unshift('пропущено трещин без глубины или ориентации: ' + res.skipped);
      if (!res.projects.length) showToast('«' + f.name + '»: нет трещин с глубиной и ориентацией' + (notes.length ? ' (' + notes.join('; ') + ')' : ''), 'warn', 8000);
      else if (notes.length) showToast('«' + f.name + '»: ' + notes.join('; '), 'warn', 8000);
    } catch (e) {
      showToast('«' + f.name + '» не прочитан как .dips8: ' + e.message, 'warn', 8000);
    }
  }
  return out;
}
async function openHoleProjectFiles(files){
  const dips = files.filter(f => /\.dips\d*$/i.test(f.name));
  const rest = files.filter(f => !dips.includes(f));
  if (rest.length) await openProjectFiles(rest);
  if (dips.length){
    const entries = await withBusy('Чтение файлов .dips8…', () => readDipsEntries(dips));
    addDsBatchEntries(entries);
  }
  updateEmptyState();
}
