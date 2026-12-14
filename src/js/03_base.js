function deg2rad(d){ return d * Math.PI / 180; }
function rad2deg(r){ return r * 180 / Math.PI; }
function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
function wrap360(a){ return a >= 0 && a < 360 ? a : ((a % 360) + 360) % 360; }
function wrap180(a){ return ((a + 540) % 360) - 180; }
function angDiff(a, b){ return Math.abs(wrap180(a - b)); }
const nextTick = () => new Promise(r => setTimeout(r, 0));

function escapeHtml(v){
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const DRAG_END_EVENTS = ['pointerup', 'pointercancel', 'lostpointercapture'];
function pointerDrag(el, e, move, end){
  const id = e.pointerId;
  let done = false;
  const stop = ev => {
    if (done || (ev && ev.pointerId !== id)) return;
    done = true;
    el.removeEventListener('pointermove', mv);
    DRAG_END_EVENTS.forEach(t => el.removeEventListener(t, stop));
    try { if (el.hasPointerCapture(id)) el.releasePointerCapture(id); } catch (err) {}
    if (end) end(ev);
  };
  const mv = ev => {
    if (ev.pointerId !== id) return;
    if (!ev.buttons){ stop(ev); return; }
    move(ev);
  };
  try { el.setPointerCapture(id); } catch (err) {}
  el.addEventListener('pointermove', mv);
  DRAG_END_EVENTS.forEach(t => el.addEventListener(t, stop));
  return stop;
}
function makeEl(tag, cls, text){
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
function fmtAngle(v){ return v == null || !Number.isFinite(v) ? '—' : String(Math.round(v)); }
function fmtNum(v, digits){
  if (v == null || !Number.isFinite(v)) return '—';
  const d = digits == null ? (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2) : digits;
  return v.toFixed(d).replace('.', decSep());
}
function fmtTrim(v, digits){
  let t = fmtNum(v, digits);
  const ds = decSep();
  if (t.includes(ds)) t = t.replace(/0+$/, '').replace(ds === '.' ? /\.$/ : /,$/, '');
  return t;
}
function plural(n, one, few, many){
  if (LANG === 'en') return Math.abs(n) === 1 ? one : many;
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
function measLabel(n){ return n + ' ' + plural(n, 'замер', 'замера', 'замеров'); }
function pointCountLabel(n){ return n + ' ' + plural(n, 'точка', 'точки', 'точек'); }

function isEditableTarget(el){
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(el.type);
}

const APP_FONT_STACK = '"S3D Comic", "Comic Sans MS", "Comic Neue", "Chalkboard SE", Inter, system-ui, sans-serif';
function canvasFontFamily(){ return APP_FONT_STACK; }

const SET_PALETTE = ['#d62828','#1f6feb','#2a9d8f','#e07a00','#7b2cbf','#c2185b','#2e7d32','#8d5a2b'];
const PLANE_PALETTE = ['#1f1f1b','#b5179e','#0077b6','#6a994e','#bc6c25'];
const ATTR_PALETTE = ['#e63946','#3a86ff','#2a9d8f','#f4a261','#8338ec','#ff006e','#06923e','#ffbe0b','#3d348b','#d00000',
  '#4cc9f0','#8d5a2b','#7cb518','#b5179e','#577590','#f28482'];
const DEFAULT_POINT_FILL = '#f7f7f7';

function hexToRgb(hex){
  const h = String(hex || '').replace('#', '');
  if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}
function rgbToHex(r, g, b){
  return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}

const TRANSLIT_MAP = {
  а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ё:'e', ж:'zh', з:'z', и:'i', й:'y',
  к:'k', л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f',
  х:'h', ц:'ts', ч:'ch', ш:'sh', щ:'sch', ъ:'', ы:'y', ь:'', э:'e', ю:'yu', я:'ya'
};
function transliterate(text){
  return String(text).split('').map(ch => {
    const lower = ch.toLowerCase();
    const mapped = TRANSLIT_MAP[lower];
    if (mapped === undefined) return ch;
    return ch === lower ? mapped : (mapped.charAt(0).toUpperCase() + mapped.slice(1));
  }).join('');
}
function safeFileBase(text, fallback){
  const s = transliterate(String(text || '').trim()).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return s || fallback;
}

let saveInProgress = false;
async function saveBlobAs(blob, name, description, mime, ext){
  if (saveInProgress) return;
  saveInProgress = true;
  try {
    const W = uiWin();
    if (W.showSaveFilePicker){
      try {
        const handle = await W.showSaveFilePicker({
          suggestedName: name,
          types: [{ description, accept: { [mime]: [ext] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
      } catch (e) {
        const msg = String((e && e.message) || '').toLowerCase();
        const pickerNeverOpened = msg.includes('user activation') || msg.includes('gesture');
        if (e && e.name === 'AbortError' && !pickerNeverOpened) return false;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    uiDoc().body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, blob.size > 20e6 ? 120000 : 1500);
    return true;
  } finally {
    saveInProgress = false;
  }
}

function showToast(text, kind, ms){
  const D = uiDoc();
  let host = D.querySelector('.toast-host');
  if (!host){ host = makeEl('div', 'toast-host'); if (D === document) host.id = 'toastHost'; D.body.appendChild(host); }
  const el = makeEl('div', 'toast' + (kind ? ' ' + kind : ''), text);
  host.appendChild(el);
  const all = Array.from(host.children);
  all.slice(0, Math.max(0, all.length - 3)).forEach(x => x.remove());
  requestAnimationFrame(() => el.classList.add('visible'));
  setTimeout(() => { el.classList.remove('visible'); setTimeout(() => el.remove(), 300); }, ms || 4200);
}

let ctxMenuEl = null;
function showCtxMenu(clientX, clientY, items, title){
  hideCtxMenu();
  const el = makeEl('div', 'ctx-menu');
  el.setAttribute('role', 'menu');
  if (title) el.appendChild(makeEl('div', 'ctx-title', title));
  items.forEach(it => {
    if (it === 'sep'){ el.appendChild(makeEl('div', 'ctx-sep')); return; }
    if (it.head){ el.appendChild(makeEl('div', 'ctx-head', it.head)); return; }
    const b = makeEl('button', 'ctx-item' + (it.danger ? ' danger' : ''));
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.appendChild(makeEl('span', 'ctx-label', it.label));
    if (it.hint) b.appendChild(makeEl('span', 'ctx-hint', it.hint));
    b.disabled = !!it.disabled;
    b.addEventListener('click', e => { e.stopPropagation(); hideCtxMenu(); if (it.action) it.action(); });
    el.appendChild(b);
  });
  uiDoc().body.appendChild(el);
  const w = el.offsetWidth, h = el.offsetHeight, W = uiWin();
  el.style.left = Math.max(4, Math.min(clientX, W.innerWidth - w - 4)) + 'px';
  el.style.top = Math.max(4, Math.min(clientY, W.innerHeight - h - 4)) + 'px';
  ctxMenuEl = el;
  const first = el.querySelector('.ctx-item:not(:disabled)');
  if (first) first.focus({ preventScroll: true });
}
function hideCtxMenu(){
  if (ctxMenuEl){ ctxMenuEl.remove(); ctxMenuEl = null; }
}
document.addEventListener('pointerdown', e => { if (ctxMenuEl && !ctxMenuEl.contains(e.target)) hideCtxMenu(); }, true);
document.addEventListener('keydown', e => {
  if (!ctxMenuEl) return;
  if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); hideCtxMenu(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
    e.preventDefault();
    const items = Array.from(ctxMenuEl.querySelectorAll('.ctx-item:not(:disabled)'));
    const i = items.indexOf(document.activeElement);
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
    if (next) next.focus();
  }
}, true);
window.addEventListener('blur', hideCtxMenu);
window.addEventListener('resize', hideCtxMenu);

function showBusy(text){
  const el = document.getElementById('busyOverlay');
  if (!el) return;
  if (el.ownerDocument !== uiDoc()) uiDoc().body.appendChild(el);
  el.querySelector('.busy-text').textContent = text || 'Подождите…';
  el.classList.add('visible');
}
function hideBusy(){
  const el = document.getElementById('busyOverlay');
  if (el) el.classList.remove('visible');
}
function setBusyText(text){
  const el = document.getElementById('busyOverlay');
  if (el) el.querySelector('.busy-text').textContent = text;
}
async function withBusy(text, fn){
  showBusy(text);
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  try { return await fn(); }
  finally { hideBusy(); }
}

let closeActiveNotice = null;
function showAppNotice({ title, lines, nodes, okLabel, cancelLabel, onOk, onCancel, extraLabel, onExtra, wide }){
  if (closeActiveNotice) closeActiveNotice();
  const ov = document.getElementById('noticeOverlay');
  if (ov.ownerDocument !== uiDoc()) uiDoc().body.appendChild(ov);
  const box = ov.querySelector('.wiz-box');
  const body = document.getElementById('noticeBody');
  document.getElementById('noticeTitle').textContent = title;
  box.classList.toggle('wide', !!wide);
  box.classList.toggle('has-extra', !!extraLabel);
  body.innerHTML = '';
  (lines || []).forEach(line => { const el = document.createElement('p'); el.textContent = line; body.appendChild(el); });
  (nodes || []).forEach(n => body.appendChild(n));
  const okBtn = document.getElementById('noticeOk');
  const cancelBtn = document.getElementById('noticeCancel');
  okBtn.textContent = okLabel || 'OK';
  okBtn.style.display = okLabel === null ? 'none' : '';
  cancelBtn.textContent = cancelLabel || 'Отмена';
  cancelBtn.style.display = cancelLabel === null ? 'none' : '';
  const extraBtn = document.getElementById('noticeExtra');
  extraBtn.textContent = extraLabel || '';
  extraBtn.style.display = extraLabel ? '' : 'none';
  const close = () => {
    ov.classList.remove('visible');
    okBtn.onclick = cancelBtn.onclick = extraBtn.onclick = ov.onclick = null;
    document.removeEventListener('keydown', onKey);
    if (closeActiveNotice === close) closeActiveNotice = null;
  };
  const cancel = () => { close(); if (onCancel) onCancel(); };
  const onKey = e => { if (e.key === 'Escape') cancel(); };
  okBtn.onclick = () => { if (onOk && onOk() === false) return; close(); };
  extraBtn.onclick = () => { close(); if (onExtra) onExtra(); };
  cancelBtn.onclick = cancel;
  ov.onclick = e => { if (e.target === ov) cancel(); };
  document.addEventListener('keydown', onKey);
  closeActiveNotice = close;
  ov.classList.add('visible');
  (okLabel === null ? cancelBtn : okBtn).focus();
  return close;
}

function pickFiles(accept, multiple){
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept || '';
    input.multiple = !!multiple;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.remove();
      resolve(files);
    });
    input.addEventListener('cancel', () => { input.remove(); resolve([]); });
    input.click();
  });
}
