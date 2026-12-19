// Dialogs for adding and changing items in the order of service.
import { db } from './db.js';
import { $, el, uid, fold, squash, today, download, readFile, fmtBytes, blobToDataUrl, dataUrlToBlob } from './util.js';
import { app, addItem, replaceItem, showNow, refreshSlides, renderItems, renderView, savePlan, saveSettings, newPlan, addPlan, deletePlan, renderPlanSelect, toast, openOutput, pushState } from './app.js';
import { searchHymns, getHymn, hymnTitle, hymnSlides, hymnOfTheDay, hymnCount } from './hymns.js';
import { installedBibles, parseRef, getPack, versesFor, refLabel, canonicalRef } from './bible.js';
import { TYPES, parseLyrics } from './items.js';
import { mediaUrl } from './render.js';
import { iconEl } from './icons.js';
import { ASSEMBLIES, upcoming } from './calendar.js';

// ---------- modal ----------
export function modal({ title, body, buttons = [], width }) {
  const dlg = $('#dlg');
  $('#dlgTitle').textContent = title;
  const b = $('#dlgBody'); b.innerHTML = ''; b.append(...[].concat(body));
  const f = $('#dlgFoot'); f.innerHTML = '';
  dlg.style.width = width || '';
  return new Promise((resolve) => {
    let value;
    for (const btn of buttons) {
      f.append(el('button', {
        type: 'button', text: btn.label, class: [btn.primary ? 'primary' : '', btn.danger ? 'danger' : '', btn.left ? 'left' : ''].join(' '),
        onclick: async () => { const r = btn.onClick ? await btn.onClick() : btn.value; if (r !== false) { value = r; dlg.close(); } },
      }));
    }
    dlg.onclose = () => { resolve(value); };
    if (!dlg.open) dlg.showModal();
    const first = b.querySelector('[autofocus]') || b.querySelector('input, textarea, select');
    if (first) setTimeout(() => first.focus(), 30);
  });
}
const closeModal = () => $('#dlg').open && $('#dlg').close();

const field = (label, input, cls = 'grow') => el('label', { class: cls }, label, input);
const opt = (v, t, s) => el('option', { value: v, text: t, selected: s });

// ---------- add buttons ----------
export function addButtons(grid) {
  const order = ['hymn', 'bible', 'song', 'text', 'media', 'announce', 'countdown', 'cue', 'logo', 'blank'];
  for (const t of order) grid.append(el('button', { type: 'button', style: `--c: var(--c-${t})`, title: 'Add ' + TYPES[t].name.toLowerCase(), onclick: () => openFor(t) }, iconEl(t, 16), el('span', { text: TYPES[t].name })));
}

function openFor(type, existing, index) {
  switch (type) {
    case 'hymn': return hymnDialog(existing, index);
    case 'bible': return bibleDialog(existing, index);
    case 'song': return songDialog(existing, index);
    case 'text': return textDialog(existing, index);
    case 'media': return mediaDialog(existing, index);
    case 'announce': return announceDialog(existing, index);
    case 'countdown': return countdownDialog(existing, index);
    case 'cue': return cueDialog(existing, index);
    case 'logo': case 'blank': return existing ? null : addItem({ type });
  }
}

export function editItem(i) { const it = app.plan.items[i]; return openFor(it.type, it, i); }

// Buttons at the foot of every item dialog: Show now / Add (or Save when changing).
function itemButtons(make, index) {
  const editing = index != null;
  const out = [{ label: 'Show now', onClick: async () => { const it = await make(); if (!it) return false; closeModal(); showNow(it); } }];
  if (editing) out.push({ label: 'Save', primary: true, onClick: async () => { const it = await make(); if (!it) return false; closeModal(); if (index >= 0) replaceItem(index, it); else showNow(it); } });
  else out.push({ label: 'Add to service', primary: true, onClick: async () => { const it = await make(); if (!it) return false; closeModal(); addItem(it); } });
  return out;
}

// ---------- hymn ----------
async function hymnDialog(existing, index) {
  const q = el('input', { type: 'search', placeholder: 'Hymn number, title or words', autofocus: true, value: existing ? String(existing.number) : '' });
  const lang = el('select', {}, opt('', 'Default (' + ({ both: 'both languages', yo: 'Yorùbá', en: 'English' })[app.settings.hymnLang] + ')'), opt('both', 'Both languages'), opt('yo', 'Yorùbá only'), opt('en', 'English only'));
  lang.value = existing?.lang || '';
  const list = el('div', { class: 'list' });
  const prev = el('div', { class: 'preview', text: 'Choose a hymn to see its words.' });
  let chosen = existing ? existing.number : null;
  const hotd = el('button', { type: 'button', text: '☀ Hymn of the day', onclick: async () => {
    try { const t = await hymnOfTheDay(app.settings.hymnsApi); q.value = String(t.number); chosen = t.number; draw(); if (t.note) toast(t.note); }
    catch (e) { toast('Could not reach the hymns site for the hymn of the day. Check the internet connection.'); }
  } });
  function draw() {
    list.innerHTML = '';
    const res = q.value.trim() ? searchHymns(q.value, 40) : [];
    if (!hymnCount()) list.append(el('div', { class: 'empty', text: 'The hymn book is not on this computer yet. Open Settings → Hymn book.' }));
    else if (!res.length) list.append(el('div', { class: 'empty', text: q.value.trim() ? 'No hymn found.' : 'Type a number, a title or a few words.' }));
    if (res.length && (chosen == null || !res.find(h => h.number === chosen))) chosen = res[0].number;
    for (const h of res) {
      const other = app.settings.hymnLead === 'en' ? 'yo' : 'en';
      list.append(el('div', { class: 'li' + (h.number === chosen ? ' sel' : ''), onclick: () => { chosen = h.number; draw(); }, ondblclick: () => { chosen = h.number; $('#dlgFoot .primary').click(); } },
        el('b', { text: String(h.number) }), el('div', { class: 't' }, hymnTitle(h, app.settings.hymnLead), el('small', { text: (h.title && h.title[other]) || '' }))));
    }
    const h = chosen && getHymn(chosen);
    prev.innerHTML = '';
    if (h) for (const s of hymnSlides(h, { lang: lang.value || app.settings.hymnLang, lead: app.settings.hymnLead }).slice(0, 3)) {
      prev.append(el('div', { class: 'lbl', text: s.label }), ...s.blocks.map(b => el('div', { text: b.lines.join('\n') + '\n' })));
    }
  }
  q.addEventListener('input', draw); lang.addEventListener('change', draw);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#dlgFoot .primary').click(); } });
  draw();
  const make = () => (chosen ? { type: 'hymn', number: chosen, ...(lang.value ? { lang: lang.value } : {}), ...(existing?.bg ? { bg: existing.bg } : {}) } : (toast('Choose a hymn first'), null));
  return modal({ title: existing ? 'Change hymn' : 'Add a hymn', body: [el('div', { class: 'row' }, field('Find', q), field('Language', lang, ''), el('div', { style: 'align-self:flex-end' }, hotd)), list, prev], buttons: itemButtons(make, index) });
}

// ---------- Bible ----------
async function bibleDialog(existing, index) {
  const bibles = await installedBibles();
  if (!bibles.length) {
    return modal({ title: 'No Bibles yet', body: el('p', { text: 'No Bible is installed on this computer yet. Open Settings → Bibles and install the ones your church reads (this needs the internet once).' }),
      buttons: [{ label: 'Open Settings', primary: true, onClick: async () => { closeModal(); (await import('./settings.js')).openSettings('bibles'); } }] });
  }
  const ver = el('select', {}, bibles.map(b => opt(b.id, b.abbr + ' · ' + b.name)));
  ver.value = existing?.version || (bibles.find(b => b.id === app.settings.bibleDefault) ? app.settings.bibleDefault : bibles[0].id);
  const par = el('select', {}, opt('', 'None'), bibles.map(b => opt(b.id, b.abbr + ' · ' + b.name)));
  par.value = existing ? existing.parallel || '' : app.settings.bibleParallel || '';
  const per = el('select', {}, opt('', 'Default (' + app.settings.versesPerSlide + ')'), opt('1', '1 verse'), opt('2', '2 verses'), opt('3', '3 verses'), opt('auto', 'As many as fit'));
  per.value = existing?.perSlide ? String(existing.perSlide) : '';
  const ref = el('input', { placeholder: 'e.g. John 3:16-18, Ps 23, Rom 8:28,31, Johanu 3:16', autofocus: true, value: existing?.ref || '' });
  const prev = el('div', { class: 'preview', text: 'Type a reference.' });
  async function draw() {
    prev.innerHTML = '';
    const r = parseRef(ref.value);
    if (!r) { prev.textContent = ref.value.trim() ? 'Not a reference I can read yet. Try “John 3:16” or “1 Cor 13:4-7”.' : 'Type a reference.'; return; }
    const p = await getPack(ver.value);
    const vs = versesFor(p, r);
    if (!vs.length) { prev.textContent = 'That passage is not in this Bible.'; return; }
    prev.append(el('div', { class: 'lbl', text: refLabel(p, r, vs) + ' · ' + p.abbr + ' · ' + vs.length + ' verse' + (vs.length > 1 ? 's' : '') }));
    for (const v of vs.slice(0, 40)) prev.append(el('div', {}, el('span', { class: 'vn', text: v.v }), v.text));
    if (vs.length > 40) prev.append(el('div', { text: '… and ' + (vs.length - 40) + ' more' }));
  }
  for (const x of [ref, ver]) x.addEventListener('input', draw);
  ref.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#dlgFoot .primary').click(); } });
  draw();
  const make = () => {
    const r = parseRef(ref.value);
    if (!r) { toast('Type a Bible reference first'); return null; }
    return { type: 'bible', ref: canonicalRef(r), version: ver.value, parallel: par.value !== ver.value ? par.value : '', ...(per.value ? { perSlide: per.value === 'auto' ? 'auto' : +per.value } : {}), ...(existing?.bg ? { bg: existing.bg } : {}) };
  };
  return modal({ title: existing ? 'Change Bible reading' : 'Add a Bible reading', body: [
    el('div', { class: 'row' }, field('Reference', ref)),
    el('div', { class: 'row' }, field('Bible', ver), field('Side by side with', par), field('On each slide', per, '')),
    el('p', { class: 'help', text: 'Side by side shows two Bibles together, for example KJV with the Yorùbá Bible. Book names can be typed in English or Yorùbá, short or long.' }),
    prev], buttons: itemButtons(make, index) });
}

// ---------- songs ----------
let songCache = null;
// Every song has a number on this laptop (S1, S2 …). Songs from before numbering get one, in title order.
async function allSongs() {
  if (songCache) return songCache;
  const all = await db.all('songs');
  let next = nextSongNo(all);
  const seen = new Set();   // a backup or shared service can bring a number that is already used
  for (const s of all.slice().sort((a, b) => (a.updated || 0) - (b.updated || 0))) { if (s.no && seen.has(s.no)) s.no = 0; if (s.no) seen.add(s.no); }
  for (const s of all.filter(x => !x.no).sort((a, b) => a.title.localeCompare(b.title))) { s.no = next++; await db.put('songs', s.id, s); }
  songCache = all.sort((a, b) => a.no - b.no);
  return songCache;
}
const nextSongNo = (all) => all.reduce((m, s) => Math.max(m, s.no || 0), 0) + 1;
export function forgetSongs() { songCache = null; }
export async function searchSongs(q, n = 10) {
  const f = fold(q); if (!f) return [];
  const all = await allSongs();
  const m = String(q).trim().match(/^s(?:ong)?\s*(\d+)$/i);
  const byNo = m ? all.filter(s => s.no === +m[1]) : [];
  const a = all.filter(s => !byNo.includes(s) && (fold(s.title).includes(f) || (s.author && fold(s.author).includes(f))));
  const b = all.filter(s => !byNo.includes(s) && !a.includes(s) && fold(s.lyrics).includes(f));
  const sq = squash(q);
  const c = sq.length < 4 ? [] : all.filter(s => !byNo.includes(s) && !a.includes(s) && !b.includes(s) && squash(s.title + ' ' + s.lyrics).includes(sq));
  return byNo.concat(a, b, c).slice(0, n);
}

async function songDialog(existing, index) {
  const q = el('input', { type: 'search', placeholder: 'Number (S12), title, words or author', autofocus: true });
  const list = el('div', { class: 'list' });
  const prev = el('div', { class: 'preview' });
  let chosen = existing?.songId || null;
  async function draw() {
    const all = await allSongs();
    const f = fold(q.value);
    const res = f ? await searchSongs(q.value, 200) : all;
    list.innerHTML = '';
    if (!all.length) list.append(el('div', { class: 'empty', text: 'Your song library is empty. Click “New song” to type or paste the words of a choir song or chorus.' }));
    else if (!res.length) list.append(el('div', { class: 'empty', text: 'No song found.' }));
    if (res.length && !res.find(s => s.id === chosen)) chosen = res[0].id;
    for (const s of res) list.append(el('div', { class: 'li' + (s.id === chosen ? ' sel' : ''), onclick: () => { chosen = s.id; draw(); }, ondblclick: () => { chosen = s.id; $('#dlgFoot .primary').click(); } },
      el('div', { class: 't' }, el('span', { class: 'no', text: 'S' + s.no }), s.title, el('small', { text: (s.author ? s.author + ' · ' : '') + (s.lyrics || '').replace(/\n+/g, ' / ').slice(0, 120) }))));
    const s = res.find(x => x.id === chosen);
    prev.innerHTML = '';
    if (s) for (const p of parseLyrics(s.lyrics, s.repeatChorus)) prev.append(el('div', { class: 'lbl', text: p.label + (p.repeat ? ' (again)' : '') }), el('div', { text: p.lines.join('\n') + '\n' }));
    else prev.textContent = 'Choose a song.';
  }
  q.addEventListener('input', draw);
  draw();
  const make = () => (chosen ? { type: 'song', songId: chosen, ...(existing?.bg ? { bg: existing.bg } : {}) } : (toast('Choose or make a song first'), null));
  const editBtns = [
    { label: 'New song', left: true, onClick: async () => { const s = await songEditor(); if (s) { chosen = s.id; } songDialog(chosen ? { type: 'song', songId: chosen } : existing, index); return false; } },
    { label: 'Edit song', onClick: async () => { if (!chosen) return false; await songEditor(await db.get('songs', chosen)); songDialog({ type: 'song', songId: chosen }, index); return false; } },
    { label: 'Share songs…', left: true, onClick: async () => { await shareSongs(); songDialog(existing, index); return false; } },
  ];
  return modal({ title: 'Songs', body: [el('div', { class: 'row' }, field('Find', q)), list, prev], buttons: [...editBtns, ...itemButtons(make, index)] });
}

// ---------- share songs (export / import a song file) ----------
// Songs stay on each laptop. A team shares them by sending a .gbmsongs file (WhatsApp, flash drive…).
let importLater = null;
async function shareSongs() {
  importLater = null;
  const all = await allSongs();
  const picks = new Set(all.map(x => x.id));
  const list = el('div', { class: 'list checks' });
  for (const x of all) {
    const c = el('input', { type: 'checkbox', checked: true, onchange: () => { c.checked ? picks.add(x.id) : picks.delete(x.id); } });
    list.append(el('label', { class: 'li' }, c, el('div', { class: 't' }, el('span', { class: 'no', text: 'S' + x.no }), x.title, el('small', { text: x.author || '' }))));
  }
  if (!all.length) list.append(el('div', { class: 'empty', text: 'There are no songs on this laptop yet.' }));
  const file = el('input', { type: 'file', accept: '.gbmsongs,.json', hidden: true });
  const r = modal({ title: 'Share songs', body: [
    el('p', { class: 'help', text: 'Songs are kept on this laptop only. To give them to another media team or laptop, tick the songs and click Export: it saves one file you can send on WhatsApp or copy to a flash drive. On the other laptop, click Import and choose that file.' }),
    list, file], buttons: [
    { label: 'Import a song file…', left: true, onClick: () => { file.click(); return false; } },
    { label: 'Close', value: null },
    { label: 'Export ticked songs', primary: true, onClick: () => {
      const songs = all.filter(x => picks.has(x.id)).map(({ id, no, title, author, lyrics, credit, repeatChorus, updated }) => ({ id, no, title, author, lyrics, credit, repeatChorus, updated }));
      if (!songs.length) { toast('Tick at least one song'); return false; }
      download('songs-' + today() + '.gbmsongs', JSON.stringify({ format: 'gbm-present-songs', version: 1, exported: new Date().toISOString(), songs }, null, 1), 'application/json');
      toast(songs.length + ' songs exported'); return false;
    } }] });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch (e) { toast('This is not a GBM Present song file.'); file.value = ''; return; }
    file.value = '';
    importLater = data; [...document.querySelectorAll('#dlgFoot button')].find(b => b.textContent === 'Close')?.click();
  });
  await r;
  if (importLater) { try { toast(await importSongs(importLater)); } catch (e) { toast(e.message); } importLater = null; }
}

// Merge a song file (or a backup or shared service) into this laptop's songs.
// Identical songs are skipped. A song with the same title, or the same opening words, but other words
// or author is a duplicate: the person chooses Keep mine, Take theirs (my number and services stay)
// or Keep both. New songs keep their number when it is free here, otherwise they get the next free one.
export async function importSongs(data) {
  if (!data || !['gbm-present-songs', 'gbm-present-backup', 'gbm-present-plan'].includes(data.format) || !Array.isArray(data.songs)) throw new Error('This is not a GBM Present song file.');
  const all = await allSongs();
  const norm = (t) => fold(t).replace(/[^a-z0-9]+/g, ' ').trim();
  const body = (x) => norm(x.lyrics);
  const opening = (x) => norm((x.lyrics || '').split('\n').filter(l => l.trim() && !/^(verse|chorus|refrain|bridge|egbe|ègbè)\b/i.test(l.trim())).slice(0, 2).join(' '));
  const rows = [];
  let same = 0;
  for (const x of data.songs) {
    if (!x || !x.title || !x.lyrics) continue;
    if (all.some(m => norm(m.title) === norm(x.title) && body(m) === body(x) && (m.author || '') === (x.author || ''))) { same++; continue; }
    const mine = all.find(m => norm(m.title) === norm(x.title)) || all.find(m => opening(m) && opening(m) === opening(x));
    if (mine && body(mine) === body(x)) rows.push({ x, mine, kind: 'dup', choice: x.author && !mine.author ? 'theirs' : 'mine', small: true });
    else rows.push({ x, mine, kind: mine ? 'dup' : 'new', choice: mine ? 'mine' : 'add' });
  }
  if (!rows.length) return same ? 'Nothing new: all ' + same + ' songs in the file are already on this laptop.' : 'There are no songs in this file.';

  const fresh = rows.filter(r => r.kind === 'new'), dups = rows.filter(r => r.kind === 'dup');
  const first = (x) => ((x.lyrics || '').split('\n').find(l => l.trim() && !/^(verse|chorus|refrain|bridge)\b/i.test(l.trim())) || '').slice(0, 70);
  const body2 = [];
  if (fresh.length) {
    body2.push(el('h4', { text: fresh.length + ' new song' + (fresh.length === 1 ? '' : 's') }));
    const l = el('div', { class: 'list' });
    const taken = new Set(all.map(m => m.no));
    for (const r of fresh) {
      const c = el('input', { type: 'checkbox', checked: true, onchange: () => { r.choice = c.checked ? 'add' : 'skip'; } });
      const clash = r.x.no && taken.has(r.x.no);
      l.append(el('label', { class: 'li' }, c, el('div', { class: 't' }, r.x.no ? el('span', { class: 'no', text: 'S' + r.x.no }) : '', r.x.title,
        el('small', { text: [r.x.author, first(r.x)].filter(Boolean).join(' · ') + (clash ? ' · S' + r.x.no + ' is taken here, so it gets the next free number' : !r.x.no ? ' · gets the next free number' : '') }))));
    }
    body2.push(l);
  }
  if (dups.length) {
    body2.push(el('h4', { text: dups.length + ' already here in another form: choose what to keep' }));
    const l = el('div', { class: 'merge' });
    for (const r of dups) {
      const sel = el('select', { onchange: () => { r.choice = sel.value; } },
        el('option', { value: 'mine', text: 'Keep mine' }),
        el('option', { value: 'theirs', text: 'Take theirs (keeps my number S' + r.mine.no + ')' }),
        el('option', { value: 'both', text: 'Keep both (theirs gets a new number)' }));
      sel.value = r.choice;
      l.append(el('div', { class: 'mrow' },
        el('div', { class: 'side' }, el('b', { text: 'Mine: S' + r.mine.no + ' ' + r.mine.title }), el('small', { text: [r.mine.author || 'no author', first(r.mine)].join(' · ') })),
        el('div', { class: 'side' }, el('b', { text: 'Theirs: ' + (r.x.no ? 'S' + r.x.no + ' ' : '') + r.x.title }), el('small', { text: [r.x.author || 'no author', r.small ? 'same words' : first(r.x)].join(' · ') })),
        sel));
    }
    body2.push(l);
  }
  if (same) body2.push(el('p', { class: 'help', text: same + ' more song' + (same === 1 ? ' is' : 's are') + ' exactly the same as here and will be left alone.' }));
  const ok = await modal({ title: 'Import songs', body: body2, buttons: [{ label: 'Cancel', value: false }, { label: 'Import', primary: true, value: true }], width: 'min(860px, 94vw)' });
  if (!ok) return 'Import cancelled.';

  const used = new Set(all.map(x => x.no));
  let next = nextSongNo(all);
  const free = (n) => { if (n && !used.has(n)) { used.add(n); return n; } while (used.has(next)) next++; used.add(next); return next; };
  let added = 0, replaced = 0;
  for (const r of rows) {
    const x = r.x;
    if (r.choice === 'theirs') {
      await db.put('songs', r.mine.id, { ...r.mine, title: x.title, author: x.author || '', lyrics: x.lyrics, credit: x.credit || '', repeatChorus: !!x.repeatChorus, updated: Date.now() });
      replaced++;
    } else if (r.choice === 'add' || r.choice === 'both') {
      const id = !x.id || (await db.get('songs', x.id)) ? uid() : x.id;
      await db.put('songs', id, { id, no: free(r.choice === 'add' ? x.no : 0), title: x.title, author: x.author || '', lyrics: x.lyrics, credit: x.credit || '', repeatChorus: !!x.repeatChorus, updated: Date.now() });
      added++;
    }
  }
  forgetSongs(); await refreshSlides();
  return [added && added + ' added', replaced && replaced + ' replaced with theirs'].filter(Boolean).join(', ') + (added || replaced ? '.' : 'Nothing changed.');
}

export async function songEditor(song) {
  const s = song ? { ...song } : { id: uid(), no: nextSongNo(await allSongs()), title: '', author: '', lyrics: '', credit: '', repeatChorus: false };
  const title = el('input', { value: s.title, placeholder: 'Song title', autofocus: true });
  const no = el('input', { type: 'number', min: 1, step: 1, value: s.no || '', style: 'width:90px' });
  const author = el('input', { value: s.author || '', placeholder: 'e.g. Fanny Crosby, or Traditional (optional)' });
  const lyrics = el('textarea', { rows: 14, placeholder: 'Verse 1\nFirst line of the song\nSecond line\n\nChorus\nChorus words here\n\nVerse 2\n…' });
  lyrics.value = s.lyrics;
  const credit = el('input', { value: s.credit || '', placeholder: 'Optional: © line or the church’s licence number' });
  const rep = el('input', { type: 'checkbox', checked: !!s.repeatChorus });
  const info = el('div', { class: 'help' });
  const upd = () => { const p = parseLyrics(lyrics.value, rep.checked); info.textContent = p.length ? p.length + ' slides: ' + p.map(x => x.label).join(', ') : ''; };
  lyrics.addEventListener('input', upd); rep.addEventListener('change', upd); upd();
  const r = await modal({ title: song ? 'Edit song' : 'New song', body: [
    el('div', { class: 'row' }, field('Number', no, 'S'), field('Title', title)),
    el('div', { class: 'row' }, field('Author / writer', author)),
    field('Words', lyrics),
    el('p', { class: 'help' }, 'Leave an empty line between slides. Start a slide with ', el('code', { text: 'Verse 1' }), ', ', el('code', { text: 'Chorus' }), ', ', el('code', { text: 'Bridge' }), ' or ', el('code', { text: 'Ègbè' }), ' on its own line to name it. A slide that is only ', el('code', { text: 'Chorus' }), ' repeats the chorus there.'),
    info,
    el('div', { class: 'row' }, el('label', { class: 'inline' }, rep, 'Sing the chorus after every verse')),
    el('div', { class: 'row' }, field('Copyright or licence (shown small with the author, optional)', credit)),
  ], buttons: [
    ...(song ? [{ label: 'Delete song', danger: true, left: true, onClick: async () => { if (!confirm('Delete “' + s.title + '” from the song library?')) return false; await db.del('songs', s.id); forgetSongs(); return null; } }] : []),
    { label: 'Cancel', value: null },
    { label: 'Save song', primary: true, onClick: async () => {
      if (!title.value.trim()) { title.focus(); toast('Give the song a title'); return false; }
      const n = parseInt(no.value, 10), all = await allSongs();
      if (!(n > 0)) { no.focus(); toast('Give the song a number'); return false; }
      const clash = all.find(x => x.no === n && x.id !== s.id);
      if (clash) { no.focus(); toast('S' + n + ' is already “' + clash.title + '”. The next free number is ' + nextSongNo(all) + '.'); return false; }
      Object.assign(s, { no: n, title: title.value.trim(), author: author.value.trim(), lyrics: lyrics.value, credit: credit.value.trim(), repeatChorus: rep.checked, updated: Date.now() });
      await db.put('songs', s.id, s); forgetSongs(); await refreshSlides(); return s;
    } }] });
  return r || null;
}

// ---------- text ----------
async function textDialog(existing, index) {
  const title = el('input', { value: existing?.title || '', placeholder: 'Optional heading, e.g. Announcements or Sermon', autofocus: true });
  const body = el('textarea', { rows: 10, placeholder: 'Words to show. Leave an empty line to start a new slide.' });
  body.value = existing?.body || '';
  const make = () => ((title.value.trim() || body.value.trim()) ? { type: 'text', title: title.value.trim(), body: body.value, ...(existing?.bg ? { bg: existing.bg } : {}) } : (toast('Type something to show'), null));
  return modal({ title: existing ? 'Change text' : 'Add text', body: [el('div', { class: 'row' }, field('Heading', title)), field('Words', body), el('p', { class: 'help', text: 'Good for the sermon title and points, memory verses, announcements and prayer points.' })], buttons: itemButtons(make, index) });
}

// ---------- pictures and videos ----------
export async function storeFiles(files) {
  const out = [];
  for (const f of files) {
    if (!/^(image|video)\//.test(f.type)) { toast(f.name + ' is not a picture or video'); continue; }
    const m = { id: uid(), name: f.name.replace(/\.[^.]+$/, ''), mime: f.type, size: f.size, blob: f, added: Date.now() };
    await db.put('media', m.id, m);
    out.push(m);
  }
  return out;
}

export async function mediaThumb(card, s) {
  const u = await mediaUrl(s.mediaId);
  if (!u) return;
  if ((s.mime || '').startsWith('video')) card.append(el('video', { src: u, muted: true, preload: 'metadata' }));
  else card.append(el('img', { src: u, alt: '' }));
}

async function mediaGrid(onPick, { images = false, selected } = {}) {
  const wrap = el('div', { class: 'thumbs' });
  async function draw() {
    wrap.innerHTML = '';
    const all = (await db.all('media')).filter(m => !images || m.mime.startsWith('image')).sort((a, b) => b.added - a.added);
    if (!all.length) wrap.append(el('div', { class: 'help', text: images ? 'No pictures yet. Add one with the button above.' : 'Nothing here yet. Add pictures or short videos from this computer.' }));
    for (const m of all) {
      const u = await mediaUrl(m.id);
      const t = el('div', { class: 'thumb' + (m.id === selected ? ' sel' : ''), title: m.name + ' · ' + fmtBytes(m.size), onclick: () => { selected = m.id; onPick(m); draw(); } },
        m.mime.startsWith('video') ? el('video', { src: u, muted: true, preload: 'metadata' }) : el('img', { src: u, alt: '' }),
        el('span', { text: (m.mime.startsWith('video') ? '▶ ' : '') + m.name }),
        el('button', { type: 'button', class: 'rm', title: 'Delete from this computer', onclick: async (e) => { e.stopPropagation(); if (confirm('Delete “' + m.name + '” from this computer? Services that use it will show nothing there.')) { await db.del('media', m.id); draw(); } } }, iconEl('x', 14)));
      wrap.append(t);
    }
  }
  const input = el('input', { type: 'file', accept: images ? 'image/*' : 'image/*,video/*', multiple: true, hidden: true, onchange: async () => { const added = await storeFiles(input.files); if (added[0]) { selected = added[0].id; onPick(added[0]); } input.value = ''; draw(); } });
  const btn = el('button', { type: 'button', text: images ? '+ Add a picture' : '+ Add pictures or videos', onclick: () => input.click() });
  await draw();
  return el('div', {}, el('div', { class: 'row' }, btn, input), wrap);
}

async function mediaDialog(existing, index) {
  let chosen = existing ? { id: existing.mediaId, name: existing.name, mime: existing.mime } : null;
  const fit = el('select', {}, opt('contain', 'Show all of it'), opt('cover', 'Fill the screen (may crop)'));
  fit.value = existing?.fit || 'contain';
  const loop = el('input', { type: 'checkbox', checked: !!existing?.loop });
  const muted = el('input', { type: 'checkbox', checked: !!existing?.muted });
  const grid = await mediaGrid((m) => { chosen = m; }, { selected: existing?.mediaId });
  const make = () => (chosen ? { type: 'media', mediaId: chosen.id, name: chosen.name, mime: chosen.mime, fit: fit.value, loop: loop.checked, muted: muted.checked } : (toast('Choose a picture or video'), null));
  return modal({ title: 'Pictures and videos', body: [grid, el('div', { class: 'row', style: 'margin-top:12px' }, field('Size', fit, ''), el('label', { class: 'inline' }, loop, 'Repeat video'), el('label', { class: 'inline' }, muted, 'No sound')),
    el('p', { class: 'help', text: 'Pictures and videos are kept on this computer only. Videos play on the projector; use Play, Pause and Restart under the live screen.' })], buttons: itemButtons(make, index), width: 'min(900px, 94vw)' });
}

export async function pickImage(title, selected) {
  let chosen = selected || null;
  const grid = await mediaGrid((m) => { chosen = m.id; }, { images: true, selected });
  return modal({ title, body: grid, buttons: [{ label: 'No picture', left: true, value: '' }, { label: 'Cancel', value: undefined }, { label: 'Use this picture', primary: true, onClick: () => chosen || false }], width: 'min(900px, 94vw)' });
}

// ---------- announcements from the church calendar ----------
async function announceDialog(existing, index) {
  const feed = el('select', {}, ASSEMBLIES.map(([v, t]) => opt(v, t)));
  feed.value = existing?.feed ?? app.settings.calendarFeed ?? '';
  const days = el('select', {}, opt('14', 'Next 2 weeks'), opt('31', 'Next month'), opt('62', 'Next 2 months'), opt('93', 'Next 3 months'));
  days.value = '31';
  const list = el('div', { class: 'list' });
  let events = existing ? existing.events.map(e => ({ ...e, on: true })) : [];
  function draw() {
    list.innerHTML = '';
    if (!events.length) list.append(el('div', { class: 'empty', text: 'Click “Get programmes” to load what is coming up from gbmfamily.org.' }));
    for (const e of events) {
      const cb = el('input', { type: 'checkbox', checked: e.on, onchange: () => { e.on = cb.checked; } });
      list.append(el('label', { class: 'li' }, cb, el('div', { class: 't' }, el('b', { text: e.title }), el('small', { text: [e.when, e.where].filter(Boolean).join(' · ') }))));
    }
  }
  const load = el('button', { type: 'button', class: 'primary', text: 'Get programmes', onclick: async () => {
    load.disabled = true; load.textContent = 'Loading…';
    try { events = (await upcoming(feed.value, +days.value)).map(e => ({ ...e, on: true })); if (!events.length) toast('No programmes in that period.'); app.settings.calendarFeed = feed.value; saveSettings(); }
    catch (e) { toast('Could not reach the church calendar. Check the internet connection.'); }
    load.disabled = false; load.textContent = 'Get programmes'; draw();
  } });
  draw();
  const make = () => { const ev = events.filter(e => e.on).map(({ on, ...e }) => e); return ev.length ? { type: 'announce', feed: feed.value, events: ev, ...(existing?.bg ? { bg: existing.bg } : {}) } : (toast('Choose at least one programme'), null); };
  return modal({ title: 'Announcements from the church calendar', body: [el('div', { class: 'row' }, field('Calendar', feed), field('Period', days, ''), el('div', { style: 'align-self:flex-end' }, load)), list,
    el('p', { class: 'help', text: 'One slide per programme, with its date and place. The list is saved in this service, so it still shows without internet. For other notices, add a Text item.' })], buttons: itemButtons(make, index) });
}

// ---------- countdown ----------
async function countdownDialog(existing, index) {
  const label = el('input', { value: existing?.label ?? 'Service begins in', autofocus: true });
  const mode = el('select', {}, opt('minutes', 'A number of minutes'), opt('until', 'Until a time of day'));
  mode.value = existing?.mode || 'minutes';
  const minutes = el('input', { type: 'number', min: 1, max: 240, value: existing?.minutes || 5, style: 'width:90px' });
  const until = el('input', { type: 'time', value: existing?.until || '09:00' });
  const sync = () => { minutes.parentElement.hidden = mode.value !== 'minutes'; until.parentElement.hidden = mode.value !== 'until'; };
  mode.addEventListener('change', sync);
  const body = [el('div', { class: 'row' }, field('Words above the clock', label)), el('div', { class: 'row' }, field('Count down', mode, ''), field('Minutes', minutes, ''), field('Until', until, ''))];
  setTimeout(sync);
  const make = () => ({ type: 'countdown', label: label.value.trim(), mode: mode.value, minutes: +minutes.value || 5, until: until.value, ...(existing?.bg ? { bg: existing.bg } : {}) });
  return modal({ title: existing ? 'Change countdown' : 'Add a countdown', body, buttons: itemButtons(make, index) });
}

// ---------- cue ----------
async function cueDialog(existing, index) {
  const label = el('input', { value: existing?.label || '', placeholder: 'e.g. Offering, Sermon, Prayer, Choir ministration', autofocus: true });
  const make = () => (label.value.trim() ? { type: 'cue', label: label.value.trim() } : null);
  return modal({ title: existing ? 'Change cue' : 'Add a cue', body: [el('div', { class: 'row' }, field('Cue', label)), el('p', { class: 'help', text: 'A cue is a reminder in the order of service for the media team. It does not change what is on the screen.' })],
    buttons: [{ label: 'Cancel' }, { label: existing ? 'Save' : 'Add to service', primary: true, onClick: () => { const it = make(); if (!it) return false; closeModal(); if (existing) replaceItem(index, it); else addItem(it); } }] });
}

// ---------- quick options above the slides ----------
export async function itemTools(box, item, index) {
  const update = async (patch) => {
    const it = { ...item, ...patch };
    for (const k of Object.keys(it)) if (it[k] === '' || it[k] == null) delete it[k];
    if (index >= 0) await replaceItem(index, it);
    else { app.view.item = it; if (app.live && app.live.item === item) app.live.item = it; await refreshSlides(); }
  };
  if (item.type === 'hymn') {
    const s = el('select', { onchange: () => update({ lang: s.value }) }, opt('', 'Default language'), opt('both', 'Both languages'), opt('yo', 'Yorùbá only'), opt('en', 'English only'));
    s.value = item.lang || '';
    box.append(el('label', {}, 'Language', s));
  }
  if (item.type === 'bible') {
    const bibles = await installedBibles();
    const v = el('select', { onchange: () => update({ version: v.value }) }, bibles.map(b => opt(b.id, b.abbr)));
    v.value = item.version;
    const p = el('select', { onchange: () => update({ parallel: p.value }) }, opt('', '—'), bibles.map(b => opt(b.id, b.abbr)));
    p.value = item.parallel || '';
    box.append(el('label', {}, 'Bible', v), el('label', {}, 'With', p));
    if (!item.reading) box.append(el('button', { type: 'button', title: 'Show the whole chapter from here, to read on verse by verse', onclick: () => {
      const live = app.live && app.live.item === item ? app.live.slide : null;
      showNow(live && live.c ? { ...item, ref: item.ref.replace(/\s+[\d:,–-]+$/, '') + ' ' + live.c + ':' + live.v1 } : item);
    } }, iconEl('bible', 15), 'Read on'));
    else box.append(el('span', { class: 'help', text: 'Reading on: Next and Back go verse by verse into the next chapter.' }));
  }
  if (['hymn', 'bible', 'song', 'text', 'announce', 'countdown'].includes(item.type)) {
    const b = el('button', { type: 'button', title: 'Use a picture behind this item only', onclick: async () => {
      const r = await pickImage('Background for this item', item.bg);
      if (r !== undefined) update({ bg: r || '' });
    } }, iconEl('image', 15), item.bg ? 'Background ✓' : 'Background');
    box.append(b);
  }
  if (!['logo', 'blank'].includes(item.type)) box.append(el('button', { type: 'button', onclick: () => openFor(item.type, item, index) }, iconEl('edit', 15), 'Change'));
  if (item.type === 'song') box.append(el('button', { type: 'button', text: 'Edit words', onclick: async () => { const s = await db.get('songs', item.songId); if (s) await songEditor(s); } }));
  if (index < 0) box.append(el('button', { type: 'button', class: 'primary', onclick: () => addItem(item) }, iconEl('plus', 15), 'Add to service'));
}

// ---------- service menu ----------
export async function planMenu() {
  const p = app.plan;
  const name = el('input', { value: p.name });
  const date = el('input', { type: 'date', value: p.date || '' });
  const file = el('input', { type: 'file', accept: '.json,.gbmplan,application/json', hidden: true, onchange: async () => { if (file.files[0]) { closeModal(); await importPlan(file.files[0]); } } });
  return modal({ title: 'This service', body: [
    el('div', { class: 'row' }, field('Name', name), field('Date', date, '')),
    el('p', { class: 'help', text: 'Share sends this order of service (with its songs and pictures) as one file, for example on WhatsApp, so another laptop can open it.' }), file],
  buttons: [
    { label: 'Delete', danger: true, left: true, onClick: async () => { if (!confirm('Delete “' + p.name + '”? This cannot be undone.')) return false; await deletePlan(p.id); } },
    { label: 'New service', onClick: async () => { await addPlan(newPlan()); } },
    { label: 'Make a copy', onClick: async () => { const c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.name = p.name + ' (copy)'; c.updated = Date.now(); await addPlan(c); } },
    { label: 'Share as file', onClick: async () => { await exportPlan(p); return false; } },
    { label: 'Open shared file', onClick: () => { file.click(); return false; } },
    { label: 'Save', primary: true, onClick: async () => { p.name = name.value.trim() || p.name; p.date = date.value; savePlan(); renderPlanSelect(); } },
  ] });
}

async function exportPlan(p) {
  const songs = [], media = [];
  for (const it of p.items) {
    if (it.type === 'song') { const s = await db.get('songs', it.songId); if (s && !songs.find(x => x.id === s.id)) songs.push(s); }
    for (const id of [it.mediaId, it.bg].filter(Boolean)) { const m = await db.get('media', id); if (m && !media.find(x => x.id === id)) media.push({ id: m.id, name: m.name, mime: m.mime, size: m.size, added: m.added, data: await blobToDataUrl(m.blob) }); }
  }
  const data = { format: 'gbm-present-plan', version: 1, exported: new Date().toISOString(), plan: p, songs, media };
  download(p.name.replace(/[^\w\- .]+/g, '').trim() + '.gbmplan.json', JSON.stringify(data));
  toast('Saved the file in Downloads. Send it to the other laptop and open it from “This service → Open shared file”.', null, 7000);
}

async function importPlan(file) {
  try {
    const data = JSON.parse(await readFile(file));
    if (data.format !== 'gbm-present-plan') throw new Error('This is not a GBM Present service file.');
    for (const s of data.songs || []) { const have = await db.get('songs', s.id); if (!have || (s.updated || 0) > (have.updated || 0)) await db.put('songs', s.id, s); }
    for (const m of data.media || []) if (!(await db.get('media', m.id))) await db.put('media', m.id, { id: m.id, name: m.name, mime: m.mime, size: m.size, added: m.added || Date.now(), blob: await dataUrlToBlob(m.data) });
    forgetSongs();
    const p = data.plan;
    if (app.plans.find(x => x.id === p.id)) { p.id = uid(); p.name += ' (shared)'; }
    p.updated = Date.now();
    await addPlan(p);
    toast('Opened “' + p.name + '”.');
  } catch (e) { toast('Could not open that file: ' + e.message, null, 7000); }
}

// ---------- livestream ----------
export async function livestreamHelp() {
  const bg = el('select', { onchange: () => { app.settings.lowerBg = bg.value; saveSettings(); pushState(); } }, opt('green', 'Green (use a Chroma Key filter)'), opt('black', 'Black (use a Luma Key filter)'), opt('transparent', 'Transparent (OBS browser source only)'));
  bg.value = app.settings.lowerBg || 'green';
  return modal({ title: 'Words for the livestream', body: [
    el('p', { text: 'This opens a window that shows the words in a band along the bottom, for laying over the camera picture in OBS Studio or similar.' }),
    el('ol', { class: 'help' },
      el('li', { text: 'Click “Open livestream window” below. Leave it open (it can sit behind other windows, but do not minimise it).' }),
      el('li', { text: 'In OBS, add a source: Window Capture → choose “GBM Present · Livestream”.' }),
      el('li', { text: 'Right-click that source → Filters → add “Chroma Key” (green background). Put it above the camera source.' })),
    el('div', { class: 'row' }, field('Window background', bg))],
  buttons: [{ label: 'Close' }, { label: 'Open livestream window', primary: true, onClick: () => openOutput('lower') }] });
}
