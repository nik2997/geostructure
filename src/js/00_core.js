'use strict';

let diagWin = null;
let lastUiDoc = document;
function diagDoc(){ return diagWin && !diagWin.closed && diagWin.document && diagWin.document.body ? diagWin.document : null; }
function uiDoc(){ return lastUiDoc !== document && diagDoc() === lastUiDoc ? lastUiDoc : document; }
function uiWin(){ return uiDoc().defaultView || window; }
function winOf(el){ return (el && el.ownerDocument && el.ownerDocument.defaultView) || window; }
(() => {
  const D = Document.prototype;
  const gid = D.getElementById, qs = D.querySelector, qsa = D.querySelectorAll;
  document.getElementById = function(id){ const r = gid.call(document, id); if (r) return r; const d = diagDoc(); return d ? gid.call(d, id) : null; };
  document.querySelector = function(sel){ const r = qs.call(document, sel); if (r) return r; const d = diagDoc(); return d ? qs.call(d, sel) : null; };
  document.querySelectorAll = function(sel){ const a = qsa.call(document, sel); const d = diagDoc(); if (!d) return a; const b = qsa.call(d, sel); return b.length ? Array.from(a).concat(Array.from(b)) : a; };
  const ae = Object.getOwnPropertyDescriptor(D, 'activeElement').get;
  Object.defineProperty(document, 'activeElement', { configurable: true, get(){
    const d = diagDoc();
    if (d && d.hasFocus && d.hasFocus()) return ae.call(d);
    return ae.call(document);
  } });
  const SHARED = new Set(['keydown', 'keyup', 'keypress', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup',
    'click', 'dblclick', 'contextmenu', 'wheel', 'resize', 'dragenter', 'dragover', 'dragleave', 'drop', 'focusin', 'focusout', 'scroll', 'blur', 'paste', 'copy']);
  const ET = EventTarget.prototype, add = ET.addEventListener, rem = ET.removeEventListener;
  const reg = [];
  const twin = t => { const d = diagDoc(); if (!d) return null; return t === document ? d : t === window ? diagWin : null; };
  [document, window].forEach(t => {
    t.addEventListener = function(type, fn, opts){
      add.call(t, type, fn, opts);
      if (!SHARED.has(type)) return;
      reg.push({ t, type, fn, opts });
      const o = twin(t); if (o) add.call(o, type, fn, opts);
    };
    t.removeEventListener = function(type, fn, opts){
      rem.call(t, type, fn, opts);
      const i = reg.findIndex(r => r.t === t && r.type === type && r.fn === fn);
      if (i >= 0) reg.splice(i, 1);
      const o = twin(t); if (o) rem.call(o, type, fn, opts);
    };
  });
  window.__s3dAttachShared = (w) => reg.forEach(r => add.call(r.t === document ? w.document : w, r.type, r.fn, r.opts));
  const mark = e => { const d = e.target && (e.target.ownerDocument || (e.target.document) || null); if (d && d.nodeType === 9) lastUiDoc = d; };
  ['pointerdown', 'keydown', 'contextmenu', 'focusin', 'dragenter', 'drop'].forEach(t => document.addEventListener(t, mark, true));
  const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = function(cb){
    const w = diagWin;
    if (document.hidden && w && !w.closed && !w.document.hidden) return -w.requestAnimationFrame(cb);
    return raf(cb);
  };
  window.cancelAnimationFrame = function(id){
    if (id < 0){ const w = diagWin; if (w && !w.closed) w.cancelAnimationFrame(-id); return; }
    caf(id);
  };
})();

const APP_TEMPLATE = (() => {
  if (typeof document === 'undefined') return '';
  const root = document.documentElement.cloneNode(true);
  const embedded = root.querySelector('#embeddedProject');
  if (embedded) embedded.remove();
  root.querySelectorAll('script[data-s3d-bin], script[data-s3d-tick], #s3dLoad').forEach(n => n.remove());
  return '<!DOCTYPE html>\n' + root.outerHTML;
})();
