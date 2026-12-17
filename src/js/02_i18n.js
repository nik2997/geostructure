let LANG = (() => {
  try { const s = localStorage.getItem('s3d.lang'); if (s === 'ru' || s === 'en') return s; } catch (e) {}
  const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map(x => String(x).toLowerCase());
  if (langs.some(l => /^(ru|be|uk|kk)\b/.test(l))) return 'ru';
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  return /^(Europe\/(Moscow|Kaliningrad|Samara|Volgograd|Saratov|Ulyanovsk|Astrakhan|Kirov|Minsk|Simferopol)|Asia\/(Yekaterinburg|Omsk|Novosibirsk|Barnaul|Tomsk|Novokuznetsk|Krasnoyarsk|Irkutsk|Chita|Yakutsk|Khandyga|Vladivostok|Ust-Nera|Magadan|Sakhalin|Srednekolymsk|Kamchatka|Anadyr|Almaty|Qostanay|Aqtobe|Aqtau|Atyrau|Oral|Qyzylorda|Bishkek|Tashkent|Dushanbe))$/.test(tz) ? 'ru' : 'en';
})();
const I18N = (() => {
  const CYR = /[А-Яа-яЁё]/;
  const dict = new Map(Object.entries(I18N_DICT));
  const cache = new Map();
  let fragRe = null;
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function buildFrag(){
    const keys = [...dict.keys()].filter(k => k.length >= 2 && CYR.test(k)).sort((a, b) => b.length - a.length);
    const L = /^[А-Яа-яЁё]/, Rr = /[А-Яа-яЁё]$/;
    fragRe = new RegExp(keys.map(k => (L.test(k) ? '(?<![А-Яа-яЁё])' : '') + esc(k) + (Rr.test(k) ? '(?![А-Яа-яЁё])' : '')).join('|'), 'g');
  }
  const RULES = [
    [/(\d)(\s?)м(?![А-Яа-яЁё²])/g, '$1$2m'],
    [/(\d)(\s?)м²/g, '$1$2m²'],
    [/(^|[^А-Яа-яЁё])К(\d+)/g, '$1C$2'],
    [/(\d)(\s?)мс(?![А-Яа-яЁё])/g, '$1$2ms'],
    [/(\d)(\s?)см(?![А-Яа-яЁё])/g, '$1$2cm'],
  ];
  const quotesEn = s => s.replace(/«/g, '\u201C').replace(/»/g, '\u201D');
  function core(s){
    const lead = s.match(/^\s*/)[0], trail = s.slice(lead.length).match(/\s*$/)[0];
    const mid = s.slice(lead.length, s.length - trail.length);
    let hit = dict.get(mid);
    if (hit == null){ const n = mid.replace(/\s+/g, ' '); if (n !== mid) hit = dict.get(n); }
    if (hit != null) return lead + quotesEn(hit) + trail;
    if (!fragRe) buildFrag();
    let out = mid.replace(fragRe, m => { const v = dict.get(m); return v != null ? v : m; });
    if (CYR.test(out)) RULES.forEach(([re, rep]) => { out = out.replace(re, rep); });
    if (CYR.test(out)) I18N.missed.add(mid.length > 200 ? mid.slice(0, 200) + '…' : mid);
    return lead + quotesEn(out) + trail;
  }
  function enOf(s){
    if (typeof s !== 'string' || !CYR.test(s)) return s;
    let r = cache.get(s);
    if (r === undefined){ r = core(s); if (cache.size > 30000) cache.clear(); cache.set(s, r); }
    return r;
  }
  function tr(s){
    if (LANG !== 'en' || typeof s !== 'string' || !CYR.test(s)) return s;
    let r = cache.get(s);
    if (r !== undefined) return r;
    r = core(s);
    if (cache.size > 30000) cache.clear();
    cache.set(s, r);
    return r;
  }
  return { tr, enOf, CYR, missed: new Set(), dict };
})();
const tr = I18N.tr;
function numLoc(){ return LANG === 'en' ? 'en-US' : 'ru-RU'; }
function decSep(){ return LANG === 'en' ? '.' : ','; }
const I18N_MEASURE = (() => {
  const mt = CanvasRenderingContext2D.prototype.measureText;
  let c = null;
  return (text, font) => { if (!c) c = document.createElement('canvas').getContext('2d'); c.font = font; return mt.call(c, text).width; };
})();
const I18N_STABLE_HOST = 'button, label, .chip, .tab, [role=tab], .chip-btn, .pop-btn, .ct-chip, .pts-chip, .an-grid, .wiz-inline-row';
const I18N_STABLE_LIST = new Set();
window.addEventListener('resize', () => { clearTimeout(window.__i18nRz); window.__i18nRz = setTimeout(() => i18nStableRefresh(true), 200); });
function i18nStableRefresh(blocksOnly){
  I18N_STABLE_LIST.forEach(e => {
    if (!e.node.isConnected){ I18N_STABLE_LIST.delete(e); return; }
    if (blocksOnly && !(e.node.parentElement && e.node.parentElement.closest(I18N_BLOCK_SEL))) return;
    i18nStable(e.node, e.ru, e.en, true);
  });
}
const I18N_BLOCK_SEL = '.an-note, .an-big';
let i18nBlkPend = null;
function i18nStableBlockLater(el){
  if (!i18nBlkPend){ i18nBlkPend = new Set(); queueMicrotask(() => { const l = i18nBlkPend; i18nBlkPend = null; l.forEach(i18nStableBlock); }); }
  i18nBlkPend.add(el);
}
function i18nStableBlock(el){
  try {
    if (!el.isConnected || !el.offsetWidth) return;
    const w = el.ownerDocument.defaultView, cs = w.getComputedStyle(el);
    el.style.minHeight = '';
    const probe = el.cloneNode(true);
    probe.removeAttribute('id');
    probe.style.cssText += ';position:absolute;visibility:hidden;left:-9999px;top:0;box-sizing:border-box;width:' + el.getBoundingClientRect().width + 'px;min-height:0';
    const texts = n => { const out = [], tw = n.ownerDocument.createTreeWalker(n, 4); for (let t = tw.nextNode(); t; t = tw.nextNode()) out.push(t); return out; };
    const src = texts(el), dst = texts(probe);
    const ruOf = t => { const o = I18N_ORIG.get(t); return o && t.data === o.en ? o.ru : t.data; };
    const enOfN = t => { const o = I18N_ORIG.get(t); return o && t.data === o.en ? o.en : I18N.enOf(t.data); };
    el.parentNode.appendChild(probe);
    const hOf = f => { dst.forEach((t, i) => { if (src[i]){ t.__i18nSet = true; t.data = f(src[i]); t.__i18nSet = false; } }); return probe.getBoundingClientRect().height; };
    const h = Math.max(hOf(ruOf), hOf(enOfN));
    probe.remove();
    const extra = cs.boxSizing === 'border-box' ? 0 : (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    el.style.minHeight = Math.max(0, h - extra).toFixed(2) + 'px';
    el.__i18nBlk = true;
  } catch (e) {}
}
function i18nStable(node, ru, en, again){
  try {
    if (!node || !ru || !en || ru === en) return;
    if (!again){
      if (I18N_STABLE_LIST.size > 3000) I18N_STABLE_LIST.forEach(e => { if (!e.node.isConnected) I18N_STABLE_LIST.delete(e); });
      I18N_STABLE_LIST.add({ node, ru, en });
    }
    const blk = node.parentElement && node.parentElement.closest(I18N_BLOCK_SEL);
    if (blk){ i18nStableBlockLater(blk); return; }
    let el = node.parentElement;
    if (!el || el.closest('[data-nt]')) return;
    const txt = el.textContent.trim();
    if (txt.length > 40 || txt.length === 0) return;
    if (el.children.length){
      if (!el.matches(I18N_STABLE_HOST)) return;
      const sp = el.ownerDocument.createElement('span');
      sp.className = 'i18n-t';
      el.insertBefore(sp, node); sp.appendChild(node);
      el = sp;
    } else if (!el.matches(I18N_STABLE_HOST) && !(el.parentElement && el.parentElement.matches(I18N_STABLE_HOST)) && !el.matches('.tb-cap, .pts-lbl, .tbq-txt')) return;
    const w = el.ownerDocument.defaultView;
    const cs = w.getComputedStyle(el), pcs = el.parentElement ? w.getComputedStyle(el.parentElement) : null;
    const fs = parseFloat(cs.fontSize) || 12;
    const flexItem = pcs && /flex|grid/.test(pcs.display);
    if (cs.display === 'inline' && !flexItem){ el.style.display = 'inline-block'; }
    else if (cs.display === 'block' && !flexItem && el.nodeName !== 'BUTTON') return;
    const tt = cs.textTransform === 'uppercase' ? (x => x.toUpperCase()) : (x => x);
    const font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    const ls = parseFloat(cs.letterSpacing) || 0;
    const wid = x => I18N_MEASURE(tt(x.trim()), font) + ls * x.trim().length;
    const mx = Math.max(wid(ru), wid(en)) + 0.5;
    const pad = cs.boxSizing === 'border-box' ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0) : 0;
    if (el.style.minWidth && el.style.minWidth !== el.__i18nMW) return;
    el.style.minWidth = el.__i18nMW = 'calc(' + (mx / fs).toFixed(4) + 'em + ' + pad + 'px)';
    el.__i18nMW = el.style.minWidth;
    if (el.nodeName === 'BUTTON' || (el.parentElement && el.parentElement.nodeName === 'BUTTON') || el.matches('.tab, [role=tab]')) el.style.textAlign = 'center';
  } catch (e) {}
}
const I18N_ORIG = new WeakMap();
const I18N_ATTR = new WeakMap();
const I18N_ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'label', 'data-tip'];
function i18nText(node){
  const v = node.data;
  if (!I18N.CYR.test(v)) return;
  const p = node.parentNode;
  if (p && (p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || p.nodeName === 'TEXTAREA')) return;
  if (p && p.closest && p.closest('[data-nt]')) return;
  const en = tr(v);
  if (en !== v){ I18N_ORIG.set(node, { ru: v, en }); node.__i18nSet = true; node.data = en; node.__i18nSet = false; i18nStable(node, v, en); }
}
function i18nAttr(el, name){
  const v = el.getAttribute(name);
  if (!v || !I18N.CYR.test(v)) return;
  const en = tr(v);
  if (en === v) return;
  let m = I18N_ATTR.get(el); if (!m){ m = new Map(); I18N_ATTR.set(el, m); }
  m.set(name, { ru: v, en });
  el.__i18nSetAttr = true; el.setAttribute(name, en); el.__i18nSetAttr = false;
}
function i18nTree(root){
  if (LANG !== 'en' || !root) return;
  const doc = root.ownerDocument || root;
  if (root.nodeType === 3){ i18nText(root); return; }
  const w = doc.createTreeWalker(root, 5 );
  let n = root.nodeType === 1 ? root : w.nextNode();
  for (; n; n = w.nextNode()){
    if (n.nodeType === 3) i18nText(n);
    else if (n.nodeType === 1){ for (const a of I18N_ATTRS) if (n.hasAttribute(a)) i18nAttr(n, a); if ((n.nodeName === 'INPUT' && /^(button|submit)$/i.test(n.type))) i18nAttr(n, 'value'); }
  }
}
let i18nPend = [];
function i18nStableLater(node, ru, en){
  if (!i18nPend.length) queueMicrotask(() => { const list = i18nPend; i18nPend = []; list.forEach(([n, r, e]) => { if (n.isConnected) i18nStable(n, r, e || I18N.enOf(r)); }); });
  i18nPend.push([node, ru, en]);
}
function i18nStableTree(root){
  if (!root) return;
  const w = (root.ownerDocument || root).createTreeWalker(root, 4);
  const list = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (I18N.CYR.test(n.data) && !(n.parentElement && n.parentElement.closest('[data-nt]')) && (n.data.length <= 40 || (n.parentElement && n.parentElement.closest(I18N_BLOCK_SEL)))) list.push(n);
  list.forEach(n => { const p = n.parentNode; if (p && !/^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) i18nStable(n, n.data, I18N.enOf(n.data)); });
}
function i18nRestore(root){
  const doc = root.ownerDocument || root;
  const w = doc.createTreeWalker(root, 5);
  for (let n = w.currentNode; n; n = w.nextNode()){
    if (n.nodeType === 3){ const o = I18N_ORIG.get(n); if (o && n.data === o.en) n.data = o.ru; }
    else if (n.nodeType === 1){ const m = I18N_ATTR.get(n); if (m) m.forEach((o, a) => { if (n.getAttribute(a) === o.en) n.setAttribute(a, o.ru); }); }
  }
}
function installI18n(win){
  if (!win || win.__i18nOn) return;
  win.__i18nOn = true;
  const N = win.Node.prototype, E = win.Element.prototype, H = win.HTMLElement.prototype;
  const desc = (o, p) => Object.getOwnPropertyDescriptor(o, p);
  const tc = desc(N, 'textContent');
  Object.defineProperty(N, 'textContent', { configurable: true, enumerable: true, get(){ return tc.get.call(this); },
    set(v){
      if (LANG !== 'en' || typeof v !== 'string' || !I18N.CYR.test(v) || this.nodeName === 'SCRIPT' || this.nodeName === 'STYLE'){
        tc.set.call(this, v);
        if (typeof v === 'string' && (v.length <= 40 || (this.closest && this.closest(I18N_BLOCK_SEL))) && this.nodeType === 1 && I18N.CYR.test(v) && this.firstChild && this.firstChild.nodeType === 3) i18nStableLater(this.firstChild, v, null);
        return;
      }
      const en = tr(v);
      tc.set.call(this, en);
      if (en !== v){ const t = this.nodeType === 3 ? this : this.firstChild; if (t && t.nodeType === 3){ I18N_ORIG.set(t, { ru: v, en }); if (this.nodeType === 1 && (v.length <= 40 || this.closest(I18N_BLOCK_SEL))) i18nStableLater(t, v, en); } }
    } });
  const nv = desc(N, 'nodeValue');
  Object.defineProperty(N, 'nodeValue', { configurable: true, enumerable: true, get(){ return nv.get.call(this); },
    set(v){ if (LANG === 'en' && this.nodeType === 3 && typeof v === 'string' && I18N.CYR.test(v)){ const en = tr(v); nv.set.call(this, en); if (en !== v) I18N_ORIG.set(this, { ru: v, en }); } else nv.set.call(this, v); } });
  const cd = win.CharacterData.prototype, dd = desc(cd, 'data');
  Object.defineProperty(cd, 'data', { configurable: true, enumerable: true, get(){ return dd.get.call(this); },
    set(v){ if (LANG === 'en' && !this.__i18nSet && this.nodeType === 3 && typeof v === 'string' && I18N.CYR.test(v)){ const en = tr(v); dd.set.call(this, en); if (en !== v) I18N_ORIG.set(this, { ru: v, en }); } else dd.set.call(this, v); } });
  const it = desc(H, 'innerText');
  if (it) Object.defineProperty(H, 'innerText', { configurable: true, enumerable: true, get(){ return it.get.call(this); }, set(v){ it.set.call(this, LANG === 'en' && typeof v === 'string' ? tr(v) : v); } });
  const ih = desc(E, 'innerHTML');
  Object.defineProperty(E, 'innerHTML', { configurable: true, enumerable: true, get(){ return ih.get.call(this); },
    set(v){ ih.set.call(this, v); if (LANG === 'en' && typeof v === 'string' && I18N.CYR.test(v) && this.nodeName !== 'SCRIPT' && this.nodeName !== 'STYLE') i18nTree(this); } });
  const iah = E.insertAdjacentHTML;
  E.insertAdjacentHTML = function(pos, html){ iah.call(this, pos, html); if (LANG === 'en' && typeof html === 'string' && I18N.CYR.test(html)) i18nTree(/^(beforebegin|afterend)$/i.test(pos) && this.parentNode ? this.parentNode : this); };
  const sa = E.setAttribute;
  E.setAttribute = function(name, v){
    if (LANG === 'en' && !this.__i18nSetAttr && typeof v === 'string' && I18N.CYR.test(v) && I18N_ATTRS.includes(String(name).toLowerCase())){
      const en = tr(v);
      if (en !== v){ let m = I18N_ATTR.get(this); if (!m){ m = new Map(); I18N_ATTR.set(this, m); } m.set(String(name).toLowerCase(), { ru: v, en }); }
      return sa.call(this, name, en);
    }
    return sa.call(this, name, v);
  };
  const attrProp = (proto, prop, attr) => {
    const d = desc(proto, prop); if (!d || !d.set) return;
    Object.defineProperty(proto, prop, { configurable: true, enumerable: true, get(){ return d.get.call(this); },
      set(v){ if (LANG === 'en' && typeof v === 'string' && I18N.CYR.test(v)){ const en = tr(v); if (en !== v){ let m = I18N_ATTR.get(this); if (!m){ m = new Map(); I18N_ATTR.set(this, m); } m.set(attr, { ru: v, en }); } d.set.call(this, en); } else d.set.call(this, v); } });
  };
  attrProp(H, 'title', 'title');
  attrProp(win.HTMLInputElement.prototype, 'placeholder', 'placeholder');
  attrProp(win.HTMLTextAreaElement.prototype, 'placeholder', 'placeholder');
  attrProp(win.HTMLOptionElement.prototype, 'label', 'label');
  const ot = desc(win.HTMLOptionElement.prototype, 'text');
  if (ot) Object.defineProperty(win.HTMLOptionElement.prototype, 'text', { configurable: true, enumerable: true, get(){ return ot.get.call(this); }, set(v){ ot.set.call(this, LANG === 'en' && typeof v === 'string' ? tr(v) : v); } });
  const OptionC = win.Option;
  win.Option = function(text, value, ds, sel){ return new OptionC(LANG === 'en' && typeof text === 'string' ? tr(text) : text, value, ds, sel); };
  win.Option.prototype = OptionC.prototype;
  const ctn = win.Document.prototype.createTextNode;
  win.Document.prototype.createTextNode = function(v){
    if (LANG !== 'en' || typeof v !== 'string' || !I18N.CYR.test(v)) return ctn.call(this, v);
    const en = tr(v), n = ctn.call(this, en); if (en !== v) I18N_ORIG.set(n, { ru: v, en }); return n;
  };
  const wrapStr = (proto, fn) => { const f = proto[fn]; if (!f) return; proto[fn] = function(...args){ if (LANG === 'en') args = args.map(a => typeof a === 'string' && I18N.CYR.test(a) ? this.ownerDocument ? this.ownerDocument.createTextNode(a) : win.document.createTextNode(a) : a); return f.apply(this, args); }; };
  [E, win.DocumentFragment.prototype, win.Document.prototype].forEach(p => ['append', 'prepend', 'replaceChildren'].forEach(fn => wrapStr(p, fn)));
  [E, win.CharacterData.prototype].forEach(p => ['before', 'after', 'replaceWith'].forEach(fn => wrapStr(p, fn)));
  const dt = desc(win.Document.prototype, 'title');
  if (dt) Object.defineProperty(win.Document.prototype, 'title', { configurable: true, enumerable: true, get(){ return dt.get.call(this); }, set(v){ dt.set.call(this, LANG === 'en' ? tr(v) : v); } });
  [win.CanvasRenderingContext2D, win.OffscreenCanvasRenderingContext2D].forEach(C => {
    if (!C) return;
    ['fillText', 'strokeText', 'measureText'].forEach(fn => { const f = C.prototype[fn]; if (!f) return; C.prototype[fn] = function(text, ...rest){ return f.call(this, LANG === 'en' && typeof text === 'string' ? tr(text) : text, ...rest); }; });
  });
  ['alert', 'confirm', 'prompt'].forEach(fn => { const f = win[fn]; if (f) win[fn] = function(msg, ...rest){ return f.call(win, LANG === 'en' && typeof msg === 'string' ? tr(msg) : msg, ...rest); }; });
  const mo = new win.MutationObserver(list => {
    if (LANG !== 'en'){
      for (const m of list) if (m.type === 'childList') m.addedNodes.forEach(n => {
        if (n.nodeType === 3){ if ((n.data.length <= 40 || (n.parentElement && n.parentElement.closest(I18N_BLOCK_SEL))) && I18N.CYR.test(n.data)) i18nStable(n, n.data, I18N.enOf(n.data)); }
        else if (n.nodeType === 1 && n.nodeName !== 'SCRIPT' && n.nodeName !== 'STYLE') i18nStableTree(n);
      });
      return;
    }
    for (const m of list){
      if (m.type === 'characterData'){ if (I18N.CYR.test(m.target.data)) i18nText(m.target); }
      else if (m.type === 'attributes'){ if (I18N_ATTRS.includes(m.attributeName)) i18nAttr(m.target, m.attributeName); }
      else m.addedNodes.forEach(n => { if (n.nodeType === 3 ? I18N.CYR.test(n.data) : n.nodeType === 1 && I18N.CYR.test(n.textContent + (n.getAttribute('title') || ''))) i18nTree(n); });
    }
  });
  mo.observe(win.document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS });
}
installI18n(window);
document.documentElement.lang = LANG;
if (window.pgRender) window.pgRender();
if (LANG === 'en') i18nTree(document.documentElement);
else i18nStableTree(document.body);
