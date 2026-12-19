// The hymn book, taken from the church hymns site (hymns.gbmfamily.org) and kept on this computer.
import { db } from './db.js';
import { fold, squash } from './util.js';

export const DEFAULT_API = 'https://hymns.gbmfamily.org/api/';
let list = null;   // [{ number, title, first_line, words, h }]

export async function loadHymns() {
  const all = await db.all('hymns');
  all.sort((a, b) => a.number - b.number);
  list = all.map(h => ({
    number: h.number, h,
    titleFold: fold([h.title?.en, h.title?.yo, h.first_line?.en, h.first_line?.yo].join(' ')),
    words: fold(h.stanzas.map(s => [...(s.en || []), ...(s.yo || [])].join(' ')).join(' ')),
    titleSq: squash([h.title?.en, h.title?.yo, h.first_line?.en, h.first_line?.yo].join(' ')),
    sq: squash([h.title?.en, h.title?.yo, h.first_line?.en, h.first_line?.yo].join(' ') + ' ' + h.stanzas.map(s => [...(s.en || []), ...(s.yo || [])].join(' ')).join(' ')),
  }));
  return list.length;
}

export const hymnCount = () => (list ? list.length : 0);
export const getHymn = (n) => (list || []).find(x => x.number === +n)?.h || null;

export async function hymnMeta() { return (await db.get('kv', 'hymnsMeta')) || null; }

// Download the whole book in one file (about 450 KB) and save every hymn.
export async function downloadHymns(api, onProgress) {
  api = api || DEFAULT_API;
  onProgress && onProgress('Downloading the hymn book…');
  const r = await fetch(api.replace(/\/?$/, '/') + 'all.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('The hymns site answered ' + r.status);
  const data = await r.json();
  if (!data.hymns || !data.hymns.length) throw new Error('The hymn book file was empty');
  onProgress && onProgress('Saving ' + data.hymns.length + ' hymns…');
  await db.clear('hymns');
  await db.putMany('hymns', data.hymns.map(h => [h.number, h]));
  await db.put('kv', 'hymnsMeta', { updated: data.updated, count: data.hymns.length, checked: Date.now(), api });
  await loadHymns();
  return data.hymns.length;
}

export function searchHymns(q, limit = 30) {
  if (!list) return [];
  q = String(q || '').trim();
  if (!q) return [];
  const out = [];
  const num = q.match(/^#?\s*(\d{1,3})$/);
  if (num) { const h = getHymn(num[1]); if (h) out.push(h); }
  const f = fold(q);
  if (!f || num) return out;
  const sq = squash(q), loose = sq.length >= 4;
  const add = (x) => { if (out.length < limit && !out.includes(x.h)) out.push(x.h); };
  // Title first, then words; each first as typed, then with joined or split words (Yorùbá spelling).
  for (const x of list) if (x.titleFold.includes(f)) add(x);
  if (loose) for (const x of list) if (x.titleSq.includes(sq)) add(x);
  for (const x of list) if (x.words.includes(f)) add(x);
  if (loose) for (const x of list) if (x.sq.includes(sq)) add(x);
  return out;
}

export function hymnTitle(h, lead = 'en') {
  const other = lead === 'en' ? 'yo' : 'en';
  return (h.title && (h.title[lead] || h.title[other])) || ('Hymn ' + h.number);
}

// Turn a hymn into slides. opts: { lang: 'en'|'yo'|'both', lead: 'en'|'yo', refrain: true }
export function hymnSlides(h, opts = {}) {
  const lang = opts.lang || 'both', lead = opts.lead || 'yo';
  const order = lang === 'both' ? [lead, lead === 'en' ? 'yo' : 'en'] : [lang];
  const st = h.stanzas || [];
  const seq = [];
  const firstRefrain = st.find(s => s.type === 'refrain');
  st.forEach((s, i) => {
    seq.push(s);
    if (opts.refrain !== false && s.type === 'verse' && firstRefrain && i > 0 && st[i + 1]?.type !== 'refrain' && st.indexOf(firstRefrain) < i) seq.push(firstRefrain);
  });
  const words = { en: { verse: 'Verse', refrain: 'Refrain' }, yo: { verse: 'Ẹsẹ', refrain: 'Ègbè' } };
  const verses = st.filter(s => s.type === 'verse').length;
  return seq.map(s => {
    const blocks = [];
    for (const l of order) {
      const lines = s[l] || (lang !== 'both' ? s[l === 'en' ? 'yo' : 'en'] : null);
      if (lines && lines.length) blocks.push({ lang: l, lines });
    }
    const label = s.type === 'refrain' ? words.en.refrain : 'Verse ' + s.number;
    return {
      kind: 'text', label, blocks,
      kicker: 'Hymn ' + h.number, sub: s.type === 'refrain' ? 'Refrain' : 'Verse ' + s.number + (verses > 1 ? ' of ' + verses : ''),
      footer: 'Hymn ' + h.number + ' · ' + (s.type === 'refrain' ? 'Refrain' : 'Verse ' + s.number),
    };
  });
}

// Hymn of the day, by the hymns site's own rule (see HYMNS-API.md).
export async function hymnOfTheDay(api) {
  const r = await fetch((api || DEFAULT_API).replace(/\/?$/, '/') + 'hymn-of-the-day.json', { cache: 'no-cache' });
  const s = await r.json();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: s.timezone });
  const day = s.days && s.days[today];
  if (day && day.hymns.length) return { number: day.hymns[0], note: day.note || null };
  const ms = (t) => { const p = t.split('-'); return Date.UTC(+p[0], p[1] - 1, +p[2]); };
  const d = Math.round((ms(today) - ms(s.fallback.epoch)) / 864e5), c = s.fallback.count;
  return { number: ((d * s.fallback.step) % c + c) % c + 1, note: null };
}
