function decodeCsvBuffer(buffer){
  const bytes = new Uint8Array(buffer);
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.replace(/^\uFEFF/, '');
  } catch (e) {
    return new TextDecoder('windows-1251').decode(bytes).replace(/^\uFEFF/, '');
  }
}

function detectDelimiter(headerLine){
  const candidates = [',',';','\t'];
  let best = candidates[0];
  let bestCount = -1;
  for (const d of candidates){
    const count = splitCSVLine(headerLine, d).length;
    if (count > bestCount){ bestCount = count; best = d; }
  }
  return best;
}

function parseDelimitedText(text, delimiter){
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++){
    const ch = text[i];
    if (inQuotes){
      if (ch === '"'){
        if (text[i+1] === '"'){ cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
      continue;
    }
    if (ch === '"' && cur.trim() === ''){ cur = ''; inQuotes = true; }
    else if (ch === delimiter){ row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r'){
      if (ch === '\r' && text[i+1] === '\n') i++;
      row.push(cur); cur = '';
      rows.push(row); row = [];
    }
    else cur += ch;
  }
  row.push(cur);
  rows.push(row);
  return rows.map(r => r.map(v => v.trim()));
}

function splitCSVLine(line, delimiter){
  const rows = parseDelimitedText(line, delimiter);
  return rows[0] || [''];
}

function toNumericString(s){
  if (typeof s !== 'string') return s;
  const t = s.trim();
  if (/^-?\d+,\d+$/.test(t)) return t.replace(',', '.');
  return t;
}

async function inflateRawBytes(bytes){
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function parseZipEntries(buffer){
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--){
    if (view.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Файл не похож на книгу Excel (нет структуры архива).');
  const count = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);
  const entries = new Map();
  const decoder = new TextDecoder('utf-8');
  for (let i = 0; i < count; i++){
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    entries.set(name, { method, data: bytes.subarray(dataStart, dataStart + compSize) });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readZipText(entries, name){
  const entry = entries.get(name);
  if (!entry) return null;
  const raw = entry.method === 0 ? entry.data : await inflateRawBytes(entry.data);
  return new TextDecoder('utf-8').decode(raw);
}

function columnRefToIndex(ref){
  let n = 0;
  for (let i = 0; i < ref.length; i++){
    const code = ref.charCodeAt(i);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

async function readExcelWorkbook(arrayBuffer){
  if (typeof DecompressionStream !== 'function')
    throw new Error('Браузер не умеет распаковывать книги Excel. Сохраните файл как CSV.');
  const entries = parseZipEntries(arrayBuffer);
  const parser = new DOMParser();

  const shared = [];
  const richText = (node) => {
    let text = '';
    for (const ch of node.children){
      if (ch.localName === 't') text += ch.textContent;
      else if (ch.localName === 'r') for (const tn of ch.children) if (tn.localName === 't') text += tn.textContent;
    }
    return text;
  };
  const sharedXml = await readZipText(entries, 'xl/sharedStrings.xml');
  if (sharedXml){
    const doc = parser.parseFromString(sharedXml, 'application/xml');
    doc.querySelectorAll('si').forEach(si => shared.push(richText(si)));
  }

  const relsXml = await readZipText(entries, 'xl/_rels/workbook.xml.rels');
  const relMap = new Map();
  if (relsXml){
    parser.parseFromString(relsXml, 'application/xml')
      .querySelectorAll('Relationship').forEach(r => {
        relMap.set(r.getAttribute('Id'), r.getAttribute('Target'));
      });
  }

  const bookXml = await readZipText(entries, 'xl/workbook.xml');
  if (!bookXml) throw new Error('В файле не найдена книга Excel.');
  const bookDoc = parser.parseFromString(bookXml, 'application/xml');

  const sheets = [];
  const sheetNodes = Array.from(bookDoc.querySelectorAll('sheets > sheet'));
  for (let i = 0; i < sheetNodes.length; i++){
    const node = sheetNodes[i];
    const rid = node.getAttribute('r:id') || node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let target = relMap.get(rid) || `worksheets/sheet${i + 1}.xml`;
    target = target.replace(/^\/?xl\//, '');
    const sheetXml = await readZipText(entries, 'xl/' + target);
    if (!sheetXml) continue;

    const doc = parser.parseFromString(sheetXml, 'application/xml');
    const rows = [];
    doc.querySelectorAll('sheetData > row').forEach(rowNode => {
      const rowNum = Number(rowNode.getAttribute('r'));
      if (rowNum > 0) while (rows.length < rowNum - 1) rows.push([]);
      const cells = [];
      rowNode.querySelectorAll('c').forEach(c => {
        const ref = c.getAttribute('r') || '';
        const col = ref ? columnRefToIndex(ref) : cells.length;
        const type = c.getAttribute('t');
        let value = '';
        if (type === 'inlineStr'){
          const is = Array.from(c.children).find(ch => ch.localName === 'is');
          value = is ? richText(is) : '';
        } else {
          const v = c.querySelector('v');
          const raw = v ? v.textContent : '';
          value = type === 's' ? (shared[Number(raw)] || '') : raw;
        }
        while (cells.length < col) cells.push('');
        cells[col] = value;
      });
      rows.push(cells);
    });
    sheets.push({ name: node.getAttribute('name') || ('Лист ' + (i + 1)), rows });
  }
  if (!sheets.length) throw new Error('В книге не найдено ни одного листа.');
  return sheets;
}

function parseOleContainer(buffer){
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  if (!sig.every((b, i) => bytes[i] === b))
    throw new Error('Файл не похож на книгу Excel 97–2003.');

  const sectorSize = 1 << view.getUint16(30, true);
  const miniSectorSize = 1 << view.getUint16(32, true);
  const fatCount = view.getUint32(44, true);
  const dirStart = view.getUint32(48, true);
  const miniCutoff = view.getUint32(56, true);
  const miniFatStart = view.getUint32(60, true);
  const difatStart = view.getUint32(68, true);
  const difatCount = view.getUint32(72, true);
  const sectorOffset = (id) => (id + 1) * sectorSize;

  const fatSectors = [];
  for (let i = 0; i < 109 && fatSectors.length < fatCount; i++){
    const id = view.getUint32(76 + i * 4, true);
    if (id !== 0xFFFFFFFF) fatSectors.push(id);
  }
  let next = difatStart;
  for (let n = 0; n < difatCount && next !== 0xFFFFFFFE && next !== 0xFFFFFFFF; n++){
    const base = sectorOffset(next);
    const perSector = sectorSize / 4 - 1;
    for (let i = 0; i < perSector && fatSectors.length < fatCount; i++){
      const id = view.getUint32(base + i * 4, true);
      if (id !== 0xFFFFFFFF) fatSectors.push(id);
    }
    next = view.getUint32(base + sectorSize - 4, true);
  }

  const readChainTable = (sectors) => {
    const table = [];
    sectors.forEach(sec => {
      const base = sectorOffset(sec);
      for (let i = 0; i < sectorSize / 4; i++) table.push(view.getUint32(base + i * 4, true));
    });
    return table;
  };
  const fat = readChainTable(fatSectors);

  const chain = (start) => {
    const out = [];
    let id = start, guard = 0;
    while (id !== 0xFFFFFFFE && id !== 0xFFFFFFFF && id < fat.length && guard++ < 1e6){
      out.push(id);
      id = fat[id];
    }
    return out;
  };
  const readSectors = (start, size, small, miniStream) => {
    const out = new Uint8Array(size);
    let pos = 0;
    if (!small){
      chain(start).forEach(sec => {
        const base = sectorOffset(sec);
        const take = Math.min(sectorSize, size - pos);
        if (take > 0){ out.set(bytes.subarray(base, base + take), pos); pos += take; }
      });
    } else {
      miniChain(start).forEach(sec => {
        const base = sec * miniSectorSize;
        const take = Math.min(miniSectorSize, size - pos);
        if (take > 0){ out.set(miniStream.subarray(base, base + take), pos); pos += take; }
      });
    }
    return out;
  };

  let miniFat = null;
  const miniChain = (start) => {
    const out = [];
    let id = start, guard = 0;
    while (id !== 0xFFFFFFFE && id !== 0xFFFFFFFF && miniFat && id < miniFat.length && guard++ < 1e6){
      out.push(id);
      id = miniFat[id];
    }
    return out;
  };

  const dirBytes = readSectors(dirStart, chain(dirStart).length * sectorSize, false, null);
  const entries = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128){
    const dv = new DataView(dirBytes.buffer, dirBytes.byteOffset + off, 128);
    const nameLen = dv.getUint16(64, true);
    if (!nameLen) continue;
    let name = '';
    for (let i = 0; i < nameLen / 2 - 1; i++) name += String.fromCharCode(dv.getUint16(i * 2, true));
    entries.push({ name, type: dv.getUint8(66), start: dv.getUint32(116, true), size: dv.getUint32(120, true) });
  }

  const root = entries.find(e => e.type === 5);
  miniFat = readChainTable(chain(miniFatStart));
  const miniStream = root ? readSectors(root.start, root.size, false, null) : new Uint8Array(0);

  return {
    read(name){
      const entry = entries.find(e => e.name === name);
      if (!entry) return null;
      return readSectors(entry.start, entry.size, entry.size < miniCutoff, miniStream);
    }
  };
}

function splitBiffRecords(data){
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const records = [];
  let pos = 0;
  while (pos + 4 <= data.length){
    const id = view.getUint16(pos, true);
    const len = view.getUint16(pos + 2, true);
    if (pos + 4 + len > data.length) break;
    records.push({ id, data: data.subarray(pos + 4, pos + 4 + len) });
    pos += 4 + len;
  }
  return records;
}

function readSstStrings(blocks, count){
  let bi = 0, off = 0;
  const atEnd = () => bi >= blocks.length;
  const nextByte = () => {
    while (!atEnd() && off >= blocks[bi].length){ bi++; off = 0; }
    return atEnd() ? 0 : blocks[bi][off++];
  };
  const nextU16 = () => nextByte() | (nextByte() << 8);
  const nextU32 = () => nextU16() | (nextU16() << 16);

  const out = [];
  for (let i = 0; i < count && !atEnd(); i++){
    const cch = nextU16();
    let flags = nextByte();
    let high = flags & 0x01, rich = flags & 0x08, ext = flags & 0x04;
    const runs = rich ? nextU16() : 0;
    const extLen = ext ? nextU32() : 0;
    let text = '';
    for (let c = 0; c < cch; c++){
      while (!atEnd() && off >= blocks[bi].length){
        bi++; off = 0;
        if (!atEnd()){ high = blocks[bi][off++] & 0x01; }
      }
      if (atEnd()) break;
      text += String.fromCharCode(high ? nextU16() : nextByte());
    }
    for (let r = 0; r < runs * 4; r++) nextByte();
    for (let e = 0; e < extLen; e++) nextByte();
    out.push(text);
  }
  return out;
}

function readBiffString(data, pos, biff8, lenBytes){
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const cch = lenBytes === 1 ? data[pos] : view.getUint16(pos, true);
  pos += lenBytes;
  if (!biff8){
    const raw = data.subarray(pos, pos + cch);
    return { text: new TextDecoder('windows-1251').decode(raw), next: pos + cch };
  }
  const flags = data[pos++];
  const high = flags & 0x01;
  let text = '';
  for (let i = 0; i < cch; i++){
    text += String.fromCharCode(high ? view.getUint16(pos + i * 2, true) : data[pos + i]);
  }
  return { text, next: pos + cch * (high ? 2 : 1) };
}

function decodeRkNumber(rk){
  let value;
  if (rk & 0x02){
    value = rk >> 2;
  } else {
    const dv = new DataView(new ArrayBuffer(8));
    dv.setUint32(0, 0, true);
    dv.setUint32(4, rk & 0xFFFFFFFC, true);
    value = dv.getFloat64(0, true);
  }
  return (rk & 0x01) ? value / 100 : value;
}

function readLegacyExcelWorkbook(arrayBuffer){
  const ole = parseOleContainer(arrayBuffer);
  const stream = ole.read('Workbook') || ole.read('Book');
  if (!stream) throw new Error('В файле не найден лист Excel.');
  const records = splitBiffRecords(stream);
  if (!records.length) throw new Error('Файл повреждён: не удалось разобрать записи.');

  const firstBof = records.find(r => r.id === 0x0809);
  const biffVersion = firstBof ? new DataView(firstBof.data.buffer, firstBof.data.byteOffset).getUint16(0, true) : 0x0600;
  const biff8 = biffVersion >= 0x0600;

  const sheetsInfo = [];
  let sst = [];
  for (let i = 0; i < records.length; i++){
    const rec = records[i];
    if (rec.id === 0x0085){
      const dv = new DataView(rec.data.buffer, rec.data.byteOffset, rec.data.byteLength);
      const pos = dv.getUint32(0, true);
      const nameInfo = readBiffString(rec.data, 6, biff8, 1);
      sheetsInfo.push({ name: nameInfo.text, pos });
    } else if (rec.id === 0x00FC){
      const dv = new DataView(rec.data.buffer, rec.data.byteOffset, rec.data.byteLength);
      const unique = dv.getUint32(4, true);
      const blocks = [rec.data.subarray(8)];
      for (let j = i + 1; j < records.length && records[j].id === 0x003C; j++) blocks.push(records[j].data);
      sst = readSstStrings(blocks, unique);
    }
  }
  if (!sheetsInfo.length) sheetsInfo.push({ name: 'Лист 1', pos: -1 });

  let pos = 0;
  const offsets = new Map();
  for (const rec of records){
    offsets.set(pos, rec);
    pos += 4 + rec.data.length;
  }
  const orderedStarts = Array.from(offsets.keys());

  const sheets = sheetsInfo.map(info => {
    const rows = [];
    const put = (r, c, value) => {
      while (rows.length <= r) rows.push([]);
      const row = rows[r];
      while (row.length < c) row.push('');
      row[c] = value;
    };
    let idx = orderedStarts.indexOf(info.pos);
    if (idx < 0) idx = 0;
    let cursor = info.pos >= 0 ? info.pos : 0;
    let started = false;
    for (let k = orderedStarts.indexOf(cursor) >= 0 ? orderedStarts.indexOf(cursor) : 0; k < orderedStarts.length; k++){
      const rec = offsets.get(orderedStarts[k]);
      if (rec.id === 0x0809){ if (started) break; started = true; continue; }
      if (rec.id === 0x000A) break;
      const d = rec.data;
      const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
      if (rec.id === 0x0203){
        put(dv.getUint16(0, true), dv.getUint16(2, true), String(dv.getFloat64(6, true)));
      } else if (rec.id === 0x027E){
        put(dv.getUint16(0, true), dv.getUint16(2, true), String(decodeRkNumber(dv.getInt32(6, true))));
      } else if (rec.id === 0x00BD){
        const row = dv.getUint16(0, true), colFirst = dv.getUint16(2, true);
        const n = (d.length - 6) / 6;
        for (let c = 0; c < n; c++){
          put(row, colFirst + c, String(decodeRkNumber(dv.getInt32(4 + c * 6 + 2, true))));
        }
      } else if (rec.id === 0x00FD){
        put(dv.getUint16(0, true), dv.getUint16(2, true), sst[dv.getUint32(6, true)] || '');
      } else if (rec.id === 0x0204){
        put(dv.getUint16(0, true), dv.getUint16(2, true), readBiffString(d, 6, biff8, 2).text);
      } else if (rec.id === 0x0006){
        if (!(d[12] === 0xFF && d[13] === 0xFF)){
          put(dv.getUint16(0, true), dv.getUint16(2, true), String(dv.getFloat64(6, true)));
        } else {
          const next = offsets.get(orderedStarts[k + 1]);
          if (next && next.id === 0x0207){
            put(dv.getUint16(0, true), dv.getUint16(2, true), readBiffString(next.data, 0, biff8, 2).text);
          }
        }
      }
    }
    rows.forEach(r => { for (let i = 0; i < r.length; i++) if (r[i] == null) r[i] = ''; });
    return { name: info.name, rows };
  });

  return sheets;
}

function tableMatrix(src){
  const sheet = src.sheets[src.sheetIndex] || { rows: [] };
  return sheet.rows;
}

const tableWidthCache = new WeakMap();
function tableWidth(rows, headerRow){
  const c = tableWidthCache.get(rows);
  if (c && c.headerRow === headerRow && c.n === rows.length) return c.width;
  let width = (rows[headerRow] || []).length;
  for (let i = headerRow; i < rows.length; i++) if (rows[i].length > width) width = rows[i].length;
  tableWidthCache.set(rows, { headerRow, n: rows.length, width });
  return width;
}
function tableHeaders(src){
  const rows = tableMatrix(src);
  const header = rows[src.headerRow] || [];
  const width = tableWidth(rows, src.headerRow);
  return Array.from({ length: width }, (_, i) => {
    const title = String(header[i] == null ? '' : header[i]).trim();
    return title || ('Столбец ' + (i + 1));
  });
}

function tableDataRows(src){
  return tableMatrix(src).slice(src.headerRow + 1).filter(r => r.some(v => String(v).trim() !== ''));
}

async function readTableFile(file){
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.xls')){
    const sheets = readLegacyExcelWorkbook(await file.arrayBuffer());
    return { kind: 'xls', sheets };
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xlsm')){
    const buffer = await file.arrayBuffer();
    const sheets = await readExcelWorkbook(buffer);
    return { kind: 'xlsx', sheets };
  }
  const text = decodeCsvBuffer(await file.arrayBuffer());
  const firstLine = text.split(/\r?\n/).find(l => l.trim() !== '');
  if (firstLine === undefined) throw new Error('Файл пуст.');
  const delimiter = detectDelimiter(firstLine);
  const rows = parseDelimitedText(text, delimiter).filter(r => r.some(v => v !== ''));
  return { kind: 'csv', sheets: [{ name: file.name, rows }] };
}

const HDR_DEPTH = /глуб|depth|dist|\bmd\b|^md|from/;
const HDR_DIPDIR = /dip\s*[-_.]?\s*dir|азим|azim|направлен|\bdd\b|bearing/;
function findHeader(headers, re, skip){
  return headers.findIndex((h, i) => !skip.includes(i) && re.test(h));
}
function freeColumn(count, preferred, skip){
  if (preferred < count && !skip.includes(preferred)) return preferred;
  for (let i = 0; i < count; i++) if (!skip.includes(i)) return i;
  return Math.max(0, Math.min(preferred, count - 1));
}

function firstSheetWithData(sheets){
  const idx = sheets.findIndex(sh =>
    (sh.rows || []).filter(r => r.some(v => String(v).trim() !== '')).length >= 2);
  return idx >= 0 ? idx : 0;
}

function guessHeaderRow(rows){
  const info = rows.slice(0, 13).map(r => {
    const cells = (r || []).map(v => String(v == null ? '' : v).trim()).filter(v => v !== '');
    const numeric = cells.filter(v => Number.isFinite(Number(toNumericString(v)))).length;
    return { count: cells.length, textual: cells.length >= 2 && numeric <= cells.length / 2,
      numericRow: cells.length >= 2 && numeric > cells.length / 2 };
  });
  const cands = [];
  for (let i = 0; i < Math.min(info.length, 12); i++) if (info[i].textual) cands.push(i);
  if (!cands.length) return 0;
  const dataFollows = i => {
    let next = i + 1;
    while (next < info.length && info[next].count === 0) next++;
    return next < info.length && info[next].numericRow;
  };
  const withData = cands.find(dataFollows);
  if (withData !== undefined) return withData;
  const maxCount = Math.max(...cands.map(i => info[i].count));
  return cands.find(i => info[i].count >= maxCount * 0.75);
}
