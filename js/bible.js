// Bibles: packs downloaded once from this site and kept on this computer, plus the reference reader.
import { db } from './db.js';
import { fold, squash } from './util.js';

export const CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
export const EN = ['Genesis','Exodus','Leviticus','Numbers','Deuteronomy','Joshua','Judges','Ruth','1 Samuel','2 Samuel','1 Kings','2 Kings','1 Chronicles','2 Chronicles','Ezra','Nehemiah','Esther','Job','Psalms','Proverbs','Ecclesiastes','Song of Songs','Isaiah','Jeremiah','Lamentations','Ezekiel','Daniel','Hosea','Joel','Amos','Obadiah','Jonah','Micah','Nahum','Habakkuk','Zephaniah','Haggai','Zechariah','Malachi','Matthew','Mark','Luke','John','Acts','Romans','1 Corinthians','2 Corinthians','Galatians','Ephesians','Philippians','Colossians','1 Thessalonians','2 Thessalonians','1 Timothy','2 Timothy','Titus','Philemon','Hebrews','James','1 Peter','2 Peter','1 John','2 John','3 John','Jude','Revelation'];

const YO = 'Gẹnẹsisi|Eksodu|Lefitiku|Numeri|Deuteronomi|Joṣua|Onidajọ|Rutu|1 Samuẹli|2 Samuẹli|1 Ọba|2 Ọba|1 Kronika|2 Kronika|Esra|Nehemiah|Esteri|Jobu|Saamu|Òwe|Oniwaasu|Orin Solomoni|Isaiah|Jeremiah|Ẹkún Jeremiah|Esekiẹli|Daniẹli|Hosea|Joẹli|Amosi|Obadiah|Jona|Mika|Nahumu|Habakuku|Sefaniah|Hagai|Sekariah|Malaki|Matiu|Marku|Luku|Johanu|Ìṣe àwọn Aposteli|Romu|1 Kọrinti|2 Kọrinti|Galatia|Efesu|Filipi|Kolose|1 Tẹsalonika|2 Tẹsalonika|1 Timotiu|2 Timotiu|Titu|Filemoni|Heberu|Jakọbu|1 Peteru|2 Peteru|1 Johanu|2 Johanu|3 Johanu|Juda|Ìfihàn'.split('|');
const ONE_CHAPTER = new Set(['OBA', 'PHM', '2JN', '3JN', 'JUD']);

// Extra short forms people type. Full names, the first three letters and the pack's own names are added automatically.
const EXTRA = {
  GEN: 'gn ge', EXO: 'ex exod', LEV: 'lv le', NUM: 'nm nb nu', DEU: 'dt deut', JOS: 'josh jsh', JDG: 'judg jg jdgs', RUT: 'ru rth',
  '1SA': '1sam 1sm 1s', '2SA': '2sam 2sm 2s', '1KI': '1kgs 1kg 1k 1king', '2KI': '2kgs 2kg 2k 2king', '1CH': '1chr 1ch 1chron', '2CH': '2chr 2ch 2chron',
  EZR: 'ezr', NEH: 'ne', EST: 'esth es', JOB: 'jb', PSA: 'ps psa pss psalm pslm', PRO: 'pr prov prv', ECC: 'eccl ec qoh ecclesiastes',
  SNG: 'song sos so songofsolomon songofsongs canticles cant ss', ISA: 'is isa', JER: 'je jr', LAM: 'la', EZK: 'ezek eze ezk', DAN: 'dn da',
  HOS: 'ho', JOL: 'jl joe', AMO: 'am', OBA: 'obad ob', JON: 'jnh jona', MIC: 'mc', NAM: 'na nah', HAB: 'hb', ZEP: 'zeph zp', HAG: 'hg',
  ZEC: 'zech zc', MAL: 'ml', MAT: 'mt matt', MRK: 'mk mr mrk', LUK: 'lk lu', JHN: 'jn jhn joh', ACT: 'ac acts', ROM: 'ro rm rom',
  '1CO': '1cor 1co', '2CO': '2cor 2co', GAL: 'ga', EPH: 'ephes', PHP: 'phil php pp philippians', COL: 'co', '1TH': '1thess 1th 1thes', '2TH': '2thess 2th 2thes',
  '1TI': '1tim 1ti 1tm', '2TI': '2tim 2ti 2tm', TIT: 'ti', PHM: 'philem phm phlm pm', HEB: 'he', JAS: 'jas jm jam', '1PE': '1pet 1pe 1pt 1p', '2PE': '2pet 2pe 2pt 2p',
  '1JN': '1jn 1jhn 1jo 1joh', '2JN': '2jn 2jhn 2jo', '3JN': '3jn 3jhn 3jo', JUD: 'jud jde', REV: 're rev rv revelations apocalypse',
};

let aliases = null;            // folded key -> book index
const packs = new Map();       // id -> pack (loaded)

function key(s) { return fold(s).replace(/\s+/g, ''); }

export function buildAliases(extraNames = []) {
  aliases = new Map();
  const add = (k, i) => { k = key(k); if (k && !aliases.has(k)) aliases.set(k, i); };
  EN.forEach((n, i) => { add(n, i); add(n.replace(/^(\d) /, '$1'), i); });
  CODES.forEach((c, i) => add(c, i));
  Object.entries(EXTRA).forEach(([c, s]) => s.split(' ').forEach(a => add(a, CODES.indexOf(c))));
  EN.forEach((n, i) => { const m = n.match(/^(\d )?(.*)$/); add((m[1] || '') + m[2].slice(0, 3), i); });
  for (const names of [YO, ...extraNames]) names.forEach((n, i) => add(n, i));
  add('orin dafidi', CODES.indexOf('PSA')); add('ise', CODES.indexOf('ACT')); add('ifihan', CODES.indexOf('REV'));
}

// Read a reference such as "John 3:16", "Jn 3 16-18", "1 Cor 13", "Ps 23:1-6", "Johanu 3:16", "Rom 8:28,31", "John 3:16-4:2".
export function parseRef(text) {
  if (!aliases) buildAliases();
  let s = String(text || '').trim();
  const roman = s.match(/^(iii|ii|i)\s+(?=[a-z])/i);
  if (roman) s = { i: '1', ii: '2', iii: '3' }[roman[1].toLowerCase()] + s.slice(roman[0].length);
  s = s.replace(/^(\d)(st|nd|rd)?\s*/i, '$1');
  const m = s.match(/^(\d?[^\d]+?)\s*\.?\s*(\d.*)?$/);
  if (!m) return null;
  const bk = key(m[1]);
  if (!bk) return null;
  let book = aliases.get(bk);
  if (book == null) {
    if (bk.replace(/^\d/, '').length < 2) return null;
    for (const [k, i] of aliases) if (k.startsWith(bk)) { if (book == null || i < book) book = i; }
  }
  if (book == null) return null;
  const rest = (m[2] || '').replace(/\s+/g, ' ').trim();
  if (!rest) return { book, segs: [{ c: 1, v1: 1, v2: null }], chapterOnly: true, partial: true };
  const r = rest.match(/^(\d+)(?:\s*[:.\s]\s*(\d+))?(?:\s*[-–]\s*(\d+)(?:\s*[:.]\s*(\d+))?)?((?:\s*,\s*\d+(?:\s*[-–]\s*\d+)?)*)\s*$/);
  if (!r) return null;
  const c = +r[1];
  const segs = [];
  if (ONE_CHAPTER.has(CODES[book]) && !r[2] && !/[:.]/.test(rest)) {
    return { book, segs: [{ c: 1, v1: c, v2: r[3] ? +r[3] : c }] };
  }
  if (!r[2]) {
    if (r[3]) { for (let x = c; x <= +r[3]; x++) segs.push({ c: x, v1: 1, v2: null }); }
    else segs.push({ c, v1: 1, v2: null });
    return { book, segs, chapterOnly: true };
  }
  const v1 = +r[2];
  if (r[4]) { segs.push({ c, v1, v2: null }); for (let x = c + 1; x < +r[3]; x++) segs.push({ c: x, v1: 1, v2: null }); segs.push({ c: +r[3], v1: 1, v2: +r[4] }); }
  else segs.push({ c, v1, v2: r[3] ? Math.max(v1, +r[3]) : v1 });
  if (r[5]) for (const part of r[5].split(',').map(x => x.trim()).filter(Boolean)) {
    const [a, b] = part.split(/[-–]/).map(x => +x.trim());
    segs.push({ c, v1: a, v2: b || a });
  }
  return { book, segs };
}

// ---------- packs ----------
export async function catalogue() {
  const r = await fetch('bibles/index.json', { cache: 'no-cache' });
  return (await r.json()).bibles;
}

export async function installedBibles() {
  const meta = (await db.get('kv', 'biblesMeta')) || {};
  return Object.values(meta).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.abbr.localeCompare(b.abbr));
}

export async function installBible(entry, onProgress) {
  const r = await fetch('bibles/' + entry.file, { cache: 'no-cache' });
  if (!r.ok) throw new Error('Could not download ' + entry.abbr + ' (' + r.status + ')');
  const total = +r.headers.get('content-length') || 0;
  let text;
  if (r.body && onProgress) {
    const reader = r.body.getReader(); const parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProgress(got, total); }
    text = new TextDecoder().decode(await new Blob(parts).arrayBuffer());
  } else text = await r.text();
  const pack = JSON.parse(text);
  await db.put('bibles', pack.id, pack);
  const meta = (await db.get('kv', 'biblesMeta')) || {};
  meta[pack.id] = { id: pack.id, abbr: pack.abbr, name: pack.name, lang: pack.lang, credit: pack.credit, license: pack.license, installed: Date.now(), bytes: entry.bytes, order: Object.keys(meta).length };
  await db.put('kv', 'biblesMeta', meta);
  packs.set(pack.id, pack);
  await refreshAliases();
}

export async function removeBible(id) {
  await db.del('bibles', id);
  const meta = (await db.get('kv', 'biblesMeta')) || {};
  delete meta[id];
  await db.put('kv', 'biblesMeta', meta);
  packs.delete(id);
  await refreshAliases();
}

export async function getPack(id) {
  if (packs.has(id)) return packs.get(id);
  const p = await db.get('bibles', id);
  if (p) packs.set(id, p);
  return p || null;
}

export async function refreshAliases() {
  const names = [];
  for (const b of await installedBibles()) { const p = await getPack(b.id); if (p) names.push(p.books.map(x => x.name)); }
  buildAliases(names);
}

export function bookName(pack, i) { return (pack && pack.books[i] && pack.books[i].name) || EN[i]; }
const refName = (pack, i, oneChapter) => { const n = bookName(pack, i); return n === 'Psalms' && oneChapter ? 'Psalm' : n; };

// Gather the verses a reference asks for. Returns [{ c, v, text }].
export function versesFor(pack, ref) {
  const out = [];
  const b = pack.books[ref.book];
  if (!b) return out;
  for (const s of ref.segs) {
    const ch = b.chapters[s.c - 1];
    if (!ch) continue;
    const end = Math.min(s.v2 || ch.length, ch.length);
    for (let v = s.v1; v <= end; v++) if (ch[v - 1]) out.push({ c: s.c, v, text: ch[v - 1] });
  }
  return out;
}

export function refLabel(pack, ref, verses) {
  if (!verses || !verses.length) return bookName(pack, ref.book);
  const first = verses[0], last = verses[verses.length - 1];
  const name = refName(pack, ref.book, first.c === last.c);
  if (ref.chapterOnly && ref.segs.length === 1 && verses.length > 1) return name + ' ' + first.c;
  if (first.c !== last.c) return `${name} ${first.c}:${first.v}–${last.c}:${last.v}`;
  // collapse runs: 3:16-18, 20
  const runs = []; let a = verses[0].v, p = a;
  for (const x of verses.slice(1)) { if (x.v === p + 1) p = x.v; else { runs.push(a === p ? a : a + '–' + p); a = p = x.v; } }
  runs.push(a === p ? a : a + '–' + p);
  return `${name} ${first.c}:${runs.join(', ')}`;
}

// Normalise a typed reference into a canonical English form we can store in a plan: "John 3:16-18".
export function canonicalRef(ref) {
  const s0 = ref.segs[0];
  if (ref.chapterOnly) return EN[ref.book] + ' ' + s0.c + (ref.segs.length > 1 ? '-' + ref.segs[ref.segs.length - 1].c : '');
  const last = ref.segs[ref.segs.length - 1];
  let t = `${EN[ref.book]} ${s0.c}:${s0.v1}`;
  if (ref.segs.length > 1 && last.c !== s0.c) return t + `-${last.c}:${last.v2}`;
  if (s0.v2 && s0.v2 !== s0.v1) t += '-' + s0.v2;
  for (const s of ref.segs.slice(1)) t += ',' + (s.v1 === s.v2 ? s.v1 : s.v1 + '-' + s.v2);
  return t;
}

// opts: { perSlide: 1|2|3|'auto' }
export function bibleSlides(packs2, ref, opts = {}) {
  const [main, second] = packs2;
  const verses = versesFor(main, ref);
  const groups = [];
  const per = second ? 1 : (opts.perSlide || 1);
  if (per === 'auto') {
    let g = [], len = 0;
    for (const v of verses) { if (g.length && len + v.text.length > 320) { groups.push(g); g = []; len = 0; } g.push(v); len += v.text.length; }
    if (g.length) groups.push(g);
  } else for (let i = 0; i < verses.length; i += +per) groups.push(verses.slice(i, i + +per));
  const credit = [main.credit, second && second.credit].filter(Boolean).join('  ·  ');
  return groups.map(g => {
    const blocks = [{ lang: main.lang, verses: g.map(v => ({ n: v.v, text: v.text })), showNums: g.length > 1 }];
    let footer = refLabel(main, ref, g) + ' (' + main.abbr + ')';
    let kicker = refLabel(main, ref, g);
    let sub = main.abbr;
    if (second) {
      const sv = g.map(v => ({ n: v.v, text: (second.books[ref.book]?.chapters[v.c - 1] || [])[v.v - 1] || '' })).filter(v => v.text);
      if (sv.length) {
        blocks.push({ lang: second.lang, verses: sv, head: second.abbr });
        blocks[0].head = main.abbr;
        const other = refLabel(second, ref, g);
        if (other !== kicker) kicker += '  ·  ' + other;
        footer += '  ·  ' + refLabel(second, ref, g) + ' (' + second.abbr + ')';
        sub = main.abbr + ' · ' + second.abbr;
      }
    }
    return { kind: 'bible', c: g[0].c, v1: g[0].v, v2: g[g.length - 1].v, label: g[0].c + ':' + g[0].v + (g.length > 1 ? '–' + g[g.length - 1].v : ''), blocks, footer, kicker, sub, credit, stack: !!opts.stack };
  });
}

// ---------- find a verse by its words ----------
// Each Bible gets a folded copy of its text in memory the first time it is searched (about a
// quarter of a second), so later searches are instant. Exact phrase first, then verses with all the words.
const textIndex = new Map();
function indexFor(id, pack) {
  if (textIndex.has(id)) return textIndex.get(id);
  const rows = [];
  (pack.books || []).forEach((b, bi) => {
    if (!b) return;
    b.chapters.forEach((ch, ci) => (ch || []).forEach((t, vi) => { if (t) rows.push({ b: bi, c: ci + 1, v: vi + 1, f: ' ' + fold(t) + ' ', s: squash(t) }); }));
  });
  textIndex.set(id, rows);
  return rows;
}
export async function warmVerseSearch(id) { const p = await getPack(id); if (p) indexFor(id, p); }
export async function searchVerses(id, q, limit = 6) {
  const f = fold(q);
  const words = f.split(' ').filter(w => w.length > 1);
  if (f.length < 4 || !words.length) return [];
  const p = await getPack(id); if (!p) return [];
  const rows = indexFor(id, p);
  const phrase = ' ' + f + ' ', loose = f;
  const out = [], seen = new Set();
  const add = (r) => { if (seen.has(r)) return; seen.add(r); out.push(r); };
  for (const r of rows) { if (r.f.includes(phrase)) { add(r); if (out.length >= limit) break; } }
  if (out.length < limit) for (const r of rows) { if (r.f.includes(loose)) { add(r); if (out.length >= limit) break; } }
  if (out.length < limit && words.length > 1) for (const r of rows) { if (words.every(w => r.f.includes(' ' + w))) { add(r); if (out.length >= limit) break; } }
  const sq = squash(q);   // joined or split words: “fiyin fun” finds “fi iyin fun”
  if (out.length < limit && sq.length >= 5) for (const r of rows) { if (r.s.includes(sq)) { add(r); if (out.length >= limit) break; } }
  return out.map(r => {
    const ref = { book: r.b, segs: [{ c: r.c, v1: r.v, v2: r.v }] };
    return { ref, text: p.books[r.b].chapters[r.c - 1][r.v - 1], label: refLabel(p, ref, [{ c: r.c, v: r.v }]) };
  });
}

// ---------- reading on: a whole chapter, and the chapter before or after ----------
// For “Show now” a reading opens as its whole chapter, starting at the verse asked for, so Next and
// Back move verse by verse and on into the next or previous chapter.
export async function chapterOf(item, dir = 0) {
  const ref = parseRef(item.ref);
  const p = ref && await getPack(item.version);
  if (!ref || !p) return null;
  let b = ref.book, c = (dir < 0 ? ref.segs[0].c : ref.segs[ref.segs.length - 1].c) + dir;
  const chs = (i) => (p.books[i] && p.books[i].chapters.length) || 0;
  while (c < 1 || c > chs(b)) {
    if (c < 1) { do { b--; } while (b >= 0 && !chs(b)); if (b < 0) return null; c = chs(b); }
    else { do { b++; } while (b < p.books.length && !chs(b)); if (b >= p.books.length) return null; c = 1; }
  }
  const first = dir === 0 && !ref.chapterOnly ? { c: ref.segs[0].c, v: ref.segs[0].v1 } : null;
  return { item: { ...item, ref: canonicalRef({ book: b, segs: [{ c }], chapterOnly: true }), reading: true }, start: first };
}
