export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Fold text for searching: lower case, no accents, under-dots or punctuation (same idea as the hymns site).
// Looser than fold, for Yorùbá spelling: no spaces and no doubled letters, so “Fiyin fun”,
// “Fi iyin fun” and “F’iyin fun” all become “fiyinfun”.
export function squash(s) { return fold(s).replace(/ /g, '').replace(/(.)\1+/g, '$1'); }

export function fold(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[ƙ]/g, 'k').replace(/[ɗ]/g, 'd').replace(/[ɓ]/g, 'b')
    .replace(/[‘’'`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function debounce(fn, ms = 150) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function download(name, data, type = 'application/json') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function readFile(file, as = 'text') {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result); r.onerror = () => reject(r.error);
    if (as === 'text') r.readAsText(file); else if (as === 'dataurl') r.readAsDataURL(file); else r.readAsArrayBuffer(file);
  });
}

export function today() { return new Date().toLocaleDateString('en-CA'); }

export function fmtBytes(n) { return n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB'; }

export async function blobToDataUrl(b) { return readFile(b, 'dataurl'); }
export async function dataUrlToBlob(u) { return (await fetch(u)).blob(); }
