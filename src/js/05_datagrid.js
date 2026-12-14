function createDataGrid(opts){
  const allowCustomColumns = !!opts.allowCustomColumns;
  const fixedLayout = !!opts.fixedLayout;
  const minRows = opts.minRows || 8;
  const onChange = opts.onChange || (() => {});
  let columns = opts.columns.map(c => ({ ...c }));
  let rows = [];
  let cellEls = [];
  let active = { r: 0, c: 0 };
  let ext = { r: 0, c: 0 };
  let mode = 'ready';
  let editStart = null;
  let tabStartCol = null;
  const history = [];
  const future = [];

  const element = document.createElement('div');
  element.className = 'dgrid';
  const scroll = document.createElement('div');
  scroll.className = 'dgrid-scroll';
  const table = document.createElement('table');
  if (fixedLayout) table.classList.add('dgrid-fixed');
  const thead = document.createElement('thead');
  const tbody = document.createElement('tbody');
  table.appendChild(thead);
  table.appendChild(tbody);
  scroll.appendChild(table);
  const selBox = document.createElement('div');
  selBox.className = 'dgrid-selbox';
  scroll.appendChild(selBox);

  const toolbar = document.createElement('div');
  toolbar.className = 'dgrid-toolbar';
  const addRowBtn = document.createElement('button');
  addRowBtn.type = 'button';
  addRowBtn.textContent = '+ строка';
  const addColBtn = document.createElement('button');
  addColBtn.type = 'button';
  addColBtn.textContent = '+ столбец';
  addColBtn.className = 'dgrid-addcol';
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.textContent = 'Очистить';
  const status = document.createElement('div');
  status.className = 'dgrid-status';

  toolbar.appendChild(clearBtn);
  toolbar.appendChild(status);
  if (allowCustomColumns) toolbar.appendChild(addColBtn);

  const bottomBar = document.createElement('div');
  bottomBar.className = 'dgrid-toolbar dgrid-bottombar';
  bottomBar.appendChild(addRowBtn);

  element.appendChild(toolbar);
  element.appendChild(scroll);
  element.appendChild(bottomBar);

  function blankRow(){
    const r = {};
    columns.forEach(c => { r[c.key] = ''; });
    return r;
  }
  function ensureMinRows(){
    while (rows.length < minRows) rows.push(blankRow());
  }
  function rowIsEmpty(r){
    return columns.every(c => String(r[c.key] ?? '').trim() === '');
  }

  function cellError(col, raw){
    const v = String(raw ?? '').trim();
    if (v === '') return null;
    if (col.kind !== 'number') return null;
    const num = Number(v.replace(',', '.'));
    if (!Number.isFinite(num)) return 'не число';
    if (col.min !== undefined && num < col.min) return 'меньше ' + col.min;
    if (col.max !== undefined && num > col.max) return 'больше ' + col.max;
    return null;
  }

  function normalizeNumber(col, raw){
    const v = String(raw ?? '').trim();
    if (v === '') return null;
    let num = Number(v.replace(',', '.'));
    if (!Number.isFinite(num)) return null;
    if (col.wrap) num = ((num % 360) + 360) % 360;
    return num;
  }

  function updateStatus(){
    let invalid = 0;
    let filled = 0;
    rows.forEach(r => {
      if (!rowIsEmpty(r)) filled++;
      columns.forEach(c => { if (cellError(c, r[c.key])) invalid++; });
    });
    status.innerHTML = '';
    const parts = document.createElement('span');
    parts.textContent = 'Строк с данными: ' + filled;
    status.appendChild(parts);
    if (invalid){
      const bad = document.createElement('span');
      bad.className = 'bad';
      bad.textContent = '  ·  ошибок в ячейках: ' + invalid;
      status.appendChild(bad);
    }
  }

  function markCell(td, col, value){
    td.classList.toggle('invalid', !!cellError(col, value));
  }

  function render(focus){
    thead.innerHTML = '';
    tbody.innerHTML = '';
    const hr = document.createElement('tr');
    const corner = document.createElement('th');
    corner.className = 'dg-rownum';
    corner.textContent = '#';
    hr.appendChild(corner);
    columns.forEach((col, ci) => {
      const th = document.createElement('th');
      th.dataset.col = String(ci);
      if (col.width) th.style.width = col.width + 'px';
      const wrap = document.createElement('div');
      wrap.className = 'dgrid-colhead';
      const label = document.createElement('span');
      label.textContent = col.label;
      if (col.renameable){
        label.className = 'dgrid-colname';
        label.title = 'Нажмите, чтобы переименовать';
        label.addEventListener('click', () => startColumnRename(col, label));
      }
      wrap.appendChild(label);
      if (!col.fixed){
        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = '✕';
        del.title = 'Удалить столбец';
        del.addEventListener('click', () => {
          bulkChange(() => {
            columns = columns.filter(c => c.key !== col.key);
            rows.forEach(r => { delete r[col.key]; });
          }, true, true);
        });
        wrap.appendChild(del);
      }
      th.appendChild(wrap);
      hr.appendChild(th);
    });
    const delHead = document.createElement('th');
    hr.appendChild(delHead);
    thead.appendChild(hr);

    cellEls = [];
    rows.forEach((row, ri) => {
      const tr = document.createElement('tr');
      const line = [];
      cellEls.push(line);
      const num = document.createElement('td');
      num.className = 'dg-rownum';
      num.textContent = String(ri + 1);
      tr.appendChild(num);
      columns.forEach((col, ci) => {
        const td = document.createElement('td');
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = row[col.key] ?? '';
        inp.dataset.row = String(ri);
        inp.dataset.col = String(ci);
        if (col.placeholder) inp.placeholder = col.placeholder;
        inp.addEventListener('input', () => {
          row[col.key] = inp.value;
          markCell(td, col, inp.value);
          updateStatus();
          onChange();
        });
        markCell(td, col, row[col.key]);
        td.appendChild(inp);
        tr.appendChild(td);
        line.push(inp);
      });
      const delCell = document.createElement('td');
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'dgrid-rowdel';
      del.textContent = '✕';
      del.title = 'Удалить строку';
      del.addEventListener('click', () => {
        bulkChange(() => {
          rows.splice(ri, 1);
          ensureMinRows();
          active = clampPos({ r: ri, c: active.c });
          ext = { ...active };
        }, true);
      });
      delCell.appendChild(del);
      tr.appendChild(delCell);
      tbody.appendChild(tr);
    });

    updateStatus();
    active = clampPos(active);
    ext = clampPos(ext);
    if (focus){ active = clampPos({ r: focus.row, c: focus.col }); ext = { ...active }; focusInput(active.r, active.c); }
    drawSelection();
  }

  function startColumnRename(col, labelEl){
    const th = labelEl.closest('th');
    if (th) th.style.width = Math.round(th.getBoundingClientRect().width) + 'px';
    const width = Math.max(70, Math.ceil(labelEl.getBoundingClientRect().width));
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'dgrid-colrename';
    input.style.width = width + 'px';
    input.value = col.label;
    let nextTarget = null;
    labelEl.replaceWith(input);
    input.focus();
    input.select();
    let cancelled = false;
    const commit = () => {
      if (cancelled) return;
      const name = input.value.trim();
      if (name && name !== col.key && !columns.some(c => c.key === name)){
        const oldKey = col.key;
        bulkChange(() => {
          rows.forEach(r => { r[name] = r[oldKey]; delete r[oldKey]; });
          col.key = name;
          col.label = name;
        }, true, true);
      } else {
        render();
        onChange();
      }
      if (nextTarget !== null){
        const target = nextTarget;
        nextTarget = null;
        const heads = thead.querySelectorAll('.dgrid-colname');
        const idx = columns.filter(c => c.renameable).indexOf(target);
        if (idx >= 0 && heads[idx]) startColumnRename(target, heads[idx]);
      }
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter'){ e.preventDefault(); input.blur(); }
      if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); cancelled = true; nextTarget = null; render(); }
      if (e.key === 'Tab'){
        e.preventDefault();
        const renameable = columns.filter(c => c.renameable);
        const i = renameable.indexOf(col);
        const j = e.shiftKey ? i - 1 : i + 1;
        nextTarget = (j >= 0 && j < renameable.length) ? renameable[j] : null;
        input.blur();
      }
    });
    input.addEventListener('blur', commit);
  }

  function isCell(el){
    return el instanceof HTMLInputElement && el.dataset.row !== undefined && tbody.contains(el);
  }
  function clampPos(p){
    return { r: clamp(p.r, 0, Math.max(0, rows.length - 1)), c: clamp(p.c, 0, Math.max(0, columns.length - 1)) };
  }
  function valueAt(r, c){
    return String((rows[r] && columns[c] && rows[r][columns[c].key]) ?? '');
  }
  function isBlankAt(r, c){ return valueAt(r, c).trim() === ''; }
  function isMulti(){ return active.r !== ext.r || active.c !== ext.c; }
  function selRect(){
    return { r0: Math.min(active.r, ext.r), r1: Math.max(active.r, ext.r),
      c0: Math.min(active.c, ext.c), c1: Math.max(active.c, ext.c) };
  }
  function lastUsedRow(){
    for (let r = rows.length - 1; r >= 0; r--) if (!rowIsEmpty(rows[r])) return r;
    return -1;
  }
  function activeInput(){ return cellEls[active.r] && cellEls[active.r][active.c]; }

  function drawSelection(){
    const s = selRect();
    const a = cellEls[s.r0] && cellEls[s.r0][s.c0];
    const b = cellEls[s.r1] && cellEls[s.r1][s.c1];
    if (!isMulti() || !a || !b){ selBox.style.display = 'none'; return; }
    const ta = a.parentElement, tb = b.parentElement;
    selBox.style.display = 'block';
    selBox.style.left = (table.offsetLeft + ta.offsetLeft) + 'px';
    selBox.style.top = (table.offsetTop + ta.offsetTop) + 'px';
    selBox.style.width = (tb.offsetLeft + tb.offsetWidth - ta.offsetLeft) + 'px';
    selBox.style.height = (tb.offsetTop + tb.offsetHeight - ta.offsetTop) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(() => drawSelection()).observe(table);

  function prepareCell(inp){
    mode = 'ready';
    inp.classList.remove('editing');
    editStart = inp.value;
    inp.select();
  }
  function focusInput(r, c){
    const inp = cellEls[r] && cellEls[r][c];
    if (!inp) return;
    if (document.activeElement === inp) prepareCell(inp);
    else inp.focus();
  }
  function commitActive(){
    if (editStart === null) return;
    const row = rows[active.r], col = columns[active.c];
    if (row && col){
      const v = String(row[col.key] ?? '');
      if (v !== editStart){
        const sel = { active: { ...active }, ext: { ...ext } };
        pushHistory({ type: 'cells', cells: [{ r: active.r, key: col.key, before: editStart, after: v }],
          selBefore: sel, selAfter: sel, size: 1 });
      }
      editStart = v;
    } else editStart = null;
    mode = 'ready';
    const inp = activeInput();
    if (inp) inp.classList.remove('editing');
  }
  function moveActive(r, c){
    commitActive();
    active = clampPos({ r, c });
    ext = { ...active };
    focusInput(active.r, active.c);
    drawSelection();
  }
  function moveExt(r, c){
    commitActive();
    const inp = activeInput();
    if (inp && document.activeElement === inp) prepareCell(inp);
    ext = clampPos({ r, c });
    const target = cellEls[ext.r] && cellEls[ext.r][ext.c];
    if (target) target.parentElement.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    drawSelection();
  }
  function enterEdit(inp){
    mode = 'edit';
    inp.classList.add('editing');
    if (editStart === null) editStart = inp.value;
    const n = inp.value.length;
    inp.setSelectionRange(n, n);
  }
  function revertEdit(inp){
    const col = columns[active.c], row = rows[active.r];
    if (row && col && editStart !== null){
      row[col.key] = editStart;
      inp.value = editStart;
      markCell(inp.parentElement, col, editStart);
      updateStatus();
      onChange();
    }
    prepareCell(inp);
    drawSelection();
  }

  function edgeFrom(pos, dr, dc){
    const inside = (r, c) => r >= 0 && r < rows.length && c >= 0 && c < columns.length;
    let r = pos.r, c = pos.c;
    if (!inside(r + dr, c + dc)) return { r, c };
    if (!isBlankAt(r, c) && !isBlankAt(r + dr, c + dc)){
      while (inside(r + dr, c + dc) && !isBlankAt(r + dr, c + dc)){ r += dr; c += dc; }
      return { r, c };
    }
    r += dr; c += dc;
    while (inside(r + dr, c + dc) && isBlankAt(r, c)){ r += dr; c += dc; }
    return { r, c };
  }

  const HISTORY_LIMIT = 200000;
  function pushHistory(entry){
    history.push(entry);
    future.length = 0;
    let total = 0;
    for (let i = history.length - 1; i >= 0; i--){
      total += history[i].size || 1;
      if (total > HISTORY_LIMIT || history.length - i > 200){ history.splice(0, i + 1); break; }
    }
  }
  function snapshot(){
    return { columns: columns.map(c => ({ ...c })), rows: rows.map(r => ({ ...r })),
      active: { ...active }, ext: { ...ext } };
  }
  function restoreSnapshot(snap){
    const current = new Map(columns.map(c => [c.key, c]));
    columns = snap.columns.map(c => {
      const now = current.get(c.key);
      return (now && !c.renameable) ? { ...c, label: now.label } : { ...c };
    });
    rows = snap.rows.map(r => ({ ...r }));
    editStart = null;
    active = { ...snap.active }; ext = { ...snap.ext };
    render();
    focusInput(active.r, active.c);
    drawSelection();
    onChange();
  }
  function bulkChange(fn, structural, keepFocus){
    commitActive();
    const before = snapshot();
    if (fn() === false) return false;
    const sameShape = before.rows.length === rows.length && before.columns.length === columns.length &&
      before.columns.every((c, i) => c.key === columns[i].key && c.label === columns[i].label);
    if (sameShape && !structural){
      const cells = [];
      rows.forEach((row, r) => {
        const old = before.rows[r];
        columns.forEach(col => {
          const a = String(old[col.key] ?? ''), b = String(row[col.key] ?? '');
          if (a !== b) cells.push({ r, key: col.key, before: a, after: b });
        });
      });
      if (cells.length){
        pushHistory({ type: 'cells', cells, size: cells.length,
          selBefore: { active: before.active, ext: before.ext },
          selAfter: { active: { ...active }, ext: { ...ext } } });
      }
    } else {
      const after = snapshot();
      pushHistory({ type: 'snap', before, after, size: before.rows.length + after.rows.length });
    }
    editStart = null;
    if (!sameShape || structural) render();
    else refreshValues();
    if (!keepFocus) focusInput(active.r, active.c);
    drawSelection();
    onChange();
    return true;
  }
  function refreshValues(){
    for (let r = 0; r < cellEls.length; r++){
      const line = cellEls[r];
      for (let c = 0; c < line.length; c++){
        const v = valueAt(r, c);
        if (line[c].value !== v){ line[c].value = v; markCell(line[c].parentElement, columns[c], v); }
      }
    }
    updateStatus();
  }
  function applyHistory(entry, side){
    editStart = null;
    if (entry.type === 'snap'){ restoreSnapshot(entry[side]); return; }
    entry.cells.forEach(cell => { if (rows[cell.r]) rows[cell.r][cell.key] = cell[side]; });
    refreshValues();
    const sel = side === 'before' ? entry.selBefore : entry.selAfter;
    active = clampPos(sel.active);
    ext = clampPos(sel.ext);
    focusInput(active.r, active.c);
    drawSelection();
    onChange();
  }
  function undo(){
    commitActive();
    const entry = history.pop();
    if (!entry) return;
    future.push(entry);
    applyHistory(entry, 'before');
  }
  function redo(){
    commitActive();
    const entry = future.pop();
    if (!entry) return;
    history.push(entry);
    applyHistory(entry, 'after');
  }

  function setRangeValues(getValue){
    const s = selRect();
    let changed = false;
    for (let r = s.r0; r <= s.r1; r++){
      for (let c = s.c0; c <= s.c1; c++){
        const v = getValue(r, c);
        const key = columns[c].key;
        if (String(rows[r][key] ?? '') !== v){ rows[r][key] = v; changed = true; }
      }
    }
    return changed;
  }
  function clearRange(){ bulkChange(() => setRangeValues(() => '')); }
  function fillRange(value){ bulkChange(() => setRangeValues(() => value)); }
  function fillDown(){
    const s = selRect();
    if (s.r1 > s.r0) bulkChange(() => setRangeValues((r, c) => valueAt(s.r0, c)));
    else if (s.r0 > 0) bulkChange(() => setRangeValues((r, c) => valueAt(s.r0 - 1, c)));
  }
  function selectUsed(colOnly){
    const last = lastUsedRow();
    const r1 = last >= 0 ? last : rows.length - 1;
    if (colOnly === undefined){ moveActive(0, 0); ext = { r: r1, c: columns.length - 1 }; }
    else { moveActive(0, colOnly); ext = { r: r1, c: colOnly }; }
    drawSelection();
  }
  function rangeText(){
    const s = selRect();
    const q = v => /[\t\n\r"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    const lines = [];
    for (let r = s.r0; r <= s.r1; r++){
      const cells = [];
      for (let c = s.c0; c <= s.c1; c++) cells.push(q(valueAt(r, c)));
      lines.push(cells.join('\t'));
    }
    return lines.join('\r\n');
  }

  tbody.addEventListener('focusin', (e) => {
    const inp = e.target;
    if (!isCell(inp)) return;
    const r = Number(inp.dataset.row), c = Number(inp.dataset.col);
    if (r !== active.r || c !== active.c){
      commitActive();
      active = { r, c };
      ext = { r, c };
      drawSelection();
    } else if (mode !== 'ready' && editStart !== null){
      return;
    }
    if (lastPointerType !== 'mouse' && performance.now() - lastPointerTime < 1000){
      mode = 'edit';
      editStart = inp.value;
      inp.classList.add('editing');
      return;
    }
    prepareCell(inp);
  });
  element.addEventListener('focusout', (e) => {
    if (e.relatedTarget && element.contains(e.relatedTarget)) return;
    if (!e.relatedTarget){
      setTimeout(() => { if (document.activeElement !== activeInput()) commitActive(); }, 0);
      return;
    }
    commitActive();
  });
  tbody.addEventListener('input', (e) => {
    if (!isCell(e.target)) return;
    if (mode === 'ready'){ mode = 'enter'; e.target.classList.add('editing'); }
    drawSelection();
  });

  let lastPointerType = 'mouse';
  let lastPointerTime = -Infinity;
  let drag = null;
  element.addEventListener('pointerdown', (e) => {
    lastPointerType = e.pointerType || 'mouse';
    lastPointerTime = performance.now();
  }, true);
  function cellFromPoint(x, y){
    const rect = scroll.getBoundingClientRect();
    const px = clamp(x, rect.left + 44, rect.right - 8);
    const py = clamp(y, rect.top + 36, rect.bottom - 8);
    const el = document.elementFromPoint(px, py);
    const td = el && el.closest ? el.closest('td') : null;
    if (!td || !tbody.contains(td)) return null;
    const tr = td.parentElement;
    const r = Array.prototype.indexOf.call(tbody.children, tr);
    const inp = td.querySelector('input[data-row]');
    const c = inp ? Number(inp.dataset.col) : (td.classList.contains('dg-rownum') ? 0 : columns.length - 1);
    return r >= 0 ? { r, c } : null;
  }
  function onDragMove(e){
    if (!drag) return;
    if (!(e.buttons & 1)){ onDragEnd(); return; }
    const rect = scroll.getBoundingClientRect();
    if (e.clientY > rect.bottom - 6) scroll.scrollTop += Math.min(40, e.clientY - rect.bottom + 12);
    else if (e.clientY < rect.top + 36) scroll.scrollTop -= Math.min(40, rect.top + 36 - e.clientY);
    if (e.clientX > rect.right - 6) scroll.scrollLeft += Math.min(40, e.clientX - rect.right + 12);
    else if (e.clientX < rect.left + 44) scroll.scrollLeft -= Math.min(40, rect.left + 44 - e.clientX);
    const p = cellFromPoint(e.clientX, e.clientY);
    if (!p) return;
    const target = drag.rows ? { r: p.r, c: columns.length - 1 } : p;
    if (target.r === ext.r && target.c === ext.c) return;
    drag.pendingEdit = false;
    ext = clampPos(target);
    drawSelection();
  }
  function onDragEnd(){
    document.removeEventListener('mousemove', onDragMove);
    document.removeEventListener('mouseup', onDragEnd);
    const d = drag;
    drag = null;
    if (d && d.pendingEdit){ const inp = activeInput(); if (inp) enterEdit(inp); }
  }
  function startDrag(state){
    drag = state;
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragEnd);
  }
  tbody.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || lastPointerType !== 'mouse') return;
    if (e.target.closest('button')) return;
    tabStartCol = null;
    const td = e.target.closest('td');
    if (!td || !tbody.contains(td)) return;
    const r = Array.prototype.indexOf.call(tbody.children, td.parentElement);
    if (r < 0) return;
    if (td.classList.contains('dg-rownum')){
      e.preventDefault();
      if (e.shiftKey){ if (active.c !== 0) moveActive(active.r, 0); else commitActive(); }
      else moveActive(r, 0);
      ext = { r, c: columns.length - 1 };
      drawSelection();
      startDrag({ rows: true, pendingEdit: false });
      return;
    }
    const inp = td.querySelector('input[data-row]');
    if (!inp) return;
    const c = Number(inp.dataset.col);
    if (e.shiftKey){
      e.preventDefault();
      if (document.activeElement !== activeInput()) focusInput(active.r, active.c);
      moveExt(r, c);
      startDrag({ pendingEdit: false });
      return;
    }
    const same = document.activeElement === inp && r === active.r && c === active.c;
    if (same && mode === 'edit') return;
    e.preventDefault();
    if (same && e.detail >= 2){ startDrag({ pendingEdit: true }); return; }
    if (same){ if (isMulti()){ ext = { ...active }; drawSelection(); } startDrag({ pendingEdit: false }); return; }
    moveActive(r, c);
    startDrag({ pendingEdit: false });
  });
  thead.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    tabStartCol = null;
    if (e.target.closest('button, input, .dgrid-colname')) return;
    const th = e.target.closest('th');
    if (!th) return;
    e.preventDefault();
    if (th.classList.contains('dg-rownum')){ selectUsed(); return; }
    if (th.dataset.col === undefined) return;
    const c = Number(th.dataset.col);
    if (e.shiftKey){
      const last = lastUsedRow();
      if (active.r !== 0) moveActive(0, active.c); else commitActive();
      ext = { r: last >= 0 ? last : rows.length - 1, c };
      drawSelection();
    } else selectUsed(c);
  });

  element.addEventListener('copy', (e) => {
    if (!isCell(e.target) || (mode !== 'ready' && !isMulti())) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', rangeText());
  });
  element.addEventListener('cut', (e) => {
    if (!isCell(e.target) || (mode !== 'ready' && !isMulti())) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', rangeText());
    clearRange();
  });
  element.addEventListener('paste', (e) => {
    const inp = e.target;
    if (!isCell(inp)) return;
    const text = (e.clipboardData || window.clipboardData).getData('text');
    if (text == null || text === '') return;
    const hasTab = text.includes('\t');
    const firstLine = text.split(/\r?\n/)[0];
    const delimiter = hasTab ? '\t'
      : (firstLine.includes(';') ? ';' : (firstLine.includes(',') ? ',' : '\t'));
    const block = parseDelimitedText(text, delimiter);
    while (block.length > 1 && block[block.length - 1].length === 1 && block[block.length - 1][0] === '') block.pop();
    const single = block.length === 1 && block[0].length === 1;
    if (single && !isMulti() && mode !== 'ready') return;
    e.preventDefault();
    if (single){ fillRange(block[0][0]); return; }
    const s = selRect();
    const bh = block.length;
    const bw = Math.max(...block.map(line => line.length));
    const sh = s.r1 - s.r0 + 1, sw = s.c1 - s.c0 + 1;
    bulkChange(() => {
      if (isMulti() && sh % bh === 0 && sw % bw === 0){
        return setRangeValues((r, c) => String(block[(r - s.r0) % bh][(c - s.c0) % bw] ?? ''));
      }
      block.forEach((line, li) => {
        const ri = s.r0 + li;
        while (rows.length <= ri) rows.push(blankRow());
        line.forEach((val, lj) => {
          const ci = s.c0 + lj;
          while (ci >= columns.length){
            if (!allowCustomColumns) return;
            addAutoColumn();
          }
          rows[ri][columns[ci].key] = val;
        });
      });
      ensureMinRows();
      active = { r: s.r0, c: s.c0 };
      ext = clampPos({ r: s.r0 + bh - 1, c: s.c0 + bw - 1 });
    });
  });

  function step(dr, dc, extend, toEdge, col){
    tabStartCol = null;
    if (extend){
      const from = ext;
      const to = toEdge ? edgeFrom(from, dr, dc) : { r: from.r + dr, c: from.c + dc };
      moveExt(to.r, to.c);
      return;
    }
    const to = toEdge ? edgeFrom(active, dr, dc) : { r: active.r + dr, c: col ?? active.c + dc };
    if (!toEdge && dr > 0 && to.r >= rows.length){
      commitActive();
      rows.push(blankRow());
      render();
      onChange();
    }
    moveActive(to.r, to.c);
  }
  element.addEventListener('keydown', (e) => {
    const inp = e.target;
    if (!isCell(inp)) return;
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const key = e.key, code = e.code;
    const editing = mode === 'edit';
    if (ctrl && (code === 'KeyZ' || code === 'KeyY')){
      e.preventDefault();
      if (code === 'KeyY' || e.shiftKey){ redo(); return; }
      if (mode !== 'ready' && editStart !== null && inp.value !== editStart){ revertEdit(inp); return; }
      undo();
      return;
    }
    if (ctrl && code === 'KeyD'){ e.preventDefault(); fillDown(); return; }
    if (ctrl && code === 'KeyA' && mode === 'ready'){ e.preventDefault(); selectUsed(); return; }
    if (key === 'F2'){ e.preventDefault(); enterEdit(inp); return; }
    if (key === 'Escape'){
      if (mode !== 'ready'){ e.preventDefault(); e.stopPropagation(); revertEdit(inp); return; }
      if (isMulti()){ e.preventDefault(); e.stopPropagation(); ext = { ...active }; drawSelection(); return; }
      return;
    }
    if (key === 'Enter'){
      e.preventDefault();
      if (ctrl){ if (isMulti()) fillRange(inp.value); else commitActive(); return; }
      const back = !e.shiftKey ? tabStartCol : null;
      step(e.shiftKey ? -1 : 1, 0, false, false, back);
      return;
    }
    if (key === 'Tab'){
      let r = active.r, c = active.c + (e.shiftKey ? -1 : 1);
      if (c >= columns.length){ r++; c = 0; }
      if (c < 0){ r--; c = columns.length - 1; }
      if (r < 0 || r >= rows.length){ commitActive(); tabStartCol = null; return; }
      e.preventDefault();
      const sameRow = r === active.r;
      const start = tabStartCol === null ? active.c : tabStartCol;
      moveActive(r, c);
      tabStartCol = sameRow && !e.shiftKey ? start : null;
      return;
    }
    if (mode === 'ready' && (key === 'Delete' || (key === 'Backspace' && isMulti()))){
      e.preventDefault();
      clearRange();
      return;
    }
    const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (dirs[key]){
      const [dr, dc] = dirs[key];
      if (editing && dc !== 0) return;
      e.preventDefault();
      step(dr, dc, e.shiftKey, ctrl);
      return;
    }
    if (mode === 'ready' && (key === 'Home' || key === 'End')){
      e.preventDefault();
      tabStartCol = null;
      const last = lastUsedRow();
      const to = key === 'Home'
        ? { r: ctrl ? 0 : (e.shiftKey ? ext.r : active.r), c: 0 }
        : { r: ctrl ? Math.max(0, last) : (e.shiftKey ? ext.r : active.r), c: columns.length - 1 };
      if (e.shiftKey) moveExt(to.r, to.c); else moveActive(to.r, to.c);
      return;
    }
    if (!editing && (key === 'PageDown' || key === 'PageUp')){
      e.preventDefault();
      tabStartCol = null;
      const rowH = (cellEls[0] && cellEls[0][0]) ? cellEls[0][0].parentElement.offsetHeight || 28 : 28;
      const page = Math.max(1, Math.floor(scroll.clientHeight / rowH) - 2) * (key === 'PageDown' ? 1 : -1);
      if (e.shiftKey) moveExt(ext.r + page, ext.c); else moveActive(active.r + page, active.c);
    }
  });

  addRowBtn.addEventListener('click', () => {
    commitActive();
    rows.push(blankRow());
    render({ row: rows.length - 1, col: 0 });
    onChange();
  });
  clearBtn.addEventListener('click', () => {
    bulkChange(() => { rows = []; ensureMinRows(); active = { r: 0, c: 0 }; ext = { r: 0, c: 0 }; }, true);
  });
  function autoColumnName(){
    let i = columns.length + 1;
    while (columns.some(c => c.key === 'Столбец ' + i)) i++;
    return 'Столбец ' + i;
  }
  function addAutoColumn(){
    const name = autoColumnName();
    columns.push({ key: name, label: name, kind: 'text', renameable: true });
    rows.forEach(r => { r[name] = ''; });
    return name;
  }
  addColBtn.addEventListener('click', () => {
    bulkChange(() => { addAutoColumn(); }, true, true);
  });

  ensureMinRows();
  if (opts.rows) {
    rows = opts.rows.map(r => ({ ...blankRow(), ...r }));
    ensureMinRows();
  }
  render();

  return {
    element,
    get columns(){ return columns.map(c => ({ ...c })); },
    getRows(){ return rows.filter(r => !rowIsEmpty(r)).map(r => ({ ...r })); },
    getValidRows(){
      const ok = [];
      const rejected = [];
      rows.forEach((r, i) => {
        if (rowIsEmpty(r)) return;
        const out = {};
        let problem = null;
        for (const col of columns){
          const raw = String(r[col.key] ?? '').trim();
          const err = cellError(col, raw);
          if (err){ problem = col.label + ': ' + err; break; }
          if (col.kind === 'number'){
            if (raw === ''){
              if (col.required !== false){ problem = col.label + ': пусто'; break; }
              out[col.key] = null;
            } else out[col.key] = normalizeNumber(col, raw);
          } else {
            out[col.key] = raw;
          }
        }
        if (problem) rejected.push({ line: i + 1, reason: problem });
        else ok.push(out);
      });
      return { rows: ok, rejected };
    },
    setRows(list){
      rows = (list || []).map(r => ({ ...blankRow(), ...r }));
      ensureMinRows();
      history.length = 0;
      future.length = 0;
      editStart = null;
      active = { r: 0, c: 0 };
      ext = { r: 0, c: 0 };
      render();
      onChange();
    },
    relabel(labels){
      addRowBtn.textContent = '+ строка';
      addColBtn.textContent = '+ столбец';
      clearBtn.textContent = 'Очистить';
      columns.forEach(c => { if (labels && labels[c.key]) c.label = labels[c.key]; });
      render();
    },
    setColumnLabels(labels){
      let changed = false;
      columns.forEach(c => {
        if (labels[c.key] && labels[c.key] !== c.label){ c.label = labels[c.key]; changed = true; }
      });
      if (changed) render();
    },
    addColumn(name){
      if (!name || columns.some(c => c.key === name)) return false;
      columns.push({ key: name, label: name, kind: 'text', renameable: true });
      rows.forEach(r => { r[name] = ''; });
      render();
      return true;
    }
  };
}
