// Settings: how the words look, the hymn book, Bibles, screens, backup.
import { db } from './db.js';
import { $, el, download, readFile, fmtBytes, blobToDataUrl, dataUrlToBlob } from './util.js';
import { app, saveSettings, pushState, refreshSlides, renderStatus, toast, VERSION, DEFAULT_SETTINGS, switchPlan, renderPlanSelect } from './app.js';
import { modal, pickImage, forgetSongs } from './dialogs.js';
import { downloadHymns, hymnMeta, hymnCount, DEFAULT_API } from './hymns.js';
import { catalogue, installedBibles, installBible, removeBible } from './bible.js';
import { DEFAULT_THEME, BACKGROUNDS } from './render.js';

const opt = (v, t) => el('option', { value: v, text: t });
const field = (label, input, cls = 'grow') => el('label', { class: cls }, label, input);
const check = (label, on, onchange) => { const c = el('input', { type: 'checkbox', checked: !!on, onchange: () => onchange(c.checked) }); return el('label', { class: 'inline' }, c, label); };
const changed = async (redo = false) => { await saveSettings(); if (redo) await refreshSlides(); else pushState(); };

export async function openSettings(tab = 'display') {
  const tabs = { help: 'How to use', display: 'Look', hymns: 'Hymn book', bibles: 'Bibles', screens: 'Screens', backup: 'Backup', about: 'About' };
  const body = el('div');
  const bar = el('div', { class: 'tabs' });
  const pane = el('div');
  async function show(t) {
    tab = t;
    bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    pane.innerHTML = '';
    pane.append(await ({ help, display, hymns, bibles, screens, backup, about })[t]());
  }
  for (const [k, v] of Object.entries(tabs)) bar.append(el('button', { type: 'button', text: v, dataset: { t: k }, onclick: () => show(k) }));
  body.append(bar, pane);
  await show(tab);
  return modal({ title: 'Settings', body, buttons: [{ label: 'Done', primary: true }], width: 'min(880px, 94vw)' });
}

// ---------- help ----------
async function help() {
  const li = (...k) => el('li', {}, ...k);
  return el('div', {},
    el('h4', { text: 'Before the service' }),
    el('ol', { class: 'help' },
      li('Plug in the projector. Press the Windows key + P and choose ', el('b', { text: 'Extend' }), '.'),
      li('Choose the service at the top left (or make one with ⋯ → New service).'),
      li('Add items with the buttons at the bottom left: hymns, Bible readings, songs, text, pictures, announcements, a countdown, cues.'),
      li('Drag items to change the order. ✎ changes an item, ✕ removes it.'),
      li('Click ', el('b', { text: 'Projector' }), '. Allow “manage windows” the first time. Click once on the projector picture if it does not fill the screen.')),
    el('h4', { text: 'During the service' }),
    el('ul', { class: 'help' },
      li('Click a slide to show it. ', el('b', { text: '→' }), ' or ', el('b', { text: 'Space' }), ' shows the next one; at the end of an item it moves to the next item.'),
      li(el('b', { text: '1–9' }), ' jump straight to a verse of the hymn. ', el('b', { text: 'B' }), ' black screen, ', el('b', { text: 'L' }), ' logo, ', el('b', { text: 'C' }), ' hide the words. Press the same key again to bring the words back.'),
      li('Something not planned? Press ', el('b', { text: '/' }), ' and type a hymn number, some words, a song title or a Bible reference like ', el('b', { text: 'Jn 3 16' }), ' or ', el('b', { text: 'Johanu 3:16' }), '. Enter shows it at once; Shift+Enter adds it to the service.'),
      li('The panel on the right shows exactly what is on the projector, and what comes next.')),
    el('h4', { text: 'Songs' }),
    el('p', { class: 'help', text: 'If the choir sings from the hymn book, add it as a hymn. Otherwise use Song → New song and paste the words once, with the author if you know it. Every song gets a number (S1, S2 …): search S12 to find it. Songs stay on this laptop. To share them with another media team, use Song → Share songs… → Export, and send the file; they click Import. When they import, songs they already have are found, and they choose Keep mine, Take theirs or Keep both.' }),
    el('h4', { text: 'Stage screen and livestream' }),
    el('p', { class: 'help', text: 'Stage opens a screen for the choir or preacher with the words, what is next, the time, and any message you type under the live picture. Livestream opens words along the bottom for OBS.' }));
}

// ---------- look ----------
async function display() {
  const t = app.settings.theme;
  const set = (k, v) => { t[k] = v; changed(); };
  const bgSel = { value: t.bg };
  const pick = (v) => { bgSel.value = v; set('bg', v); for (const x of sw.children) x.classList.toggle('sel', x.dataset.v === v); sync(); };
  const sw = el('div', { class: 'swatches' },
    ...Object.entries(BACKGROUNDS).map(([k, name]) => el('button', { type: 'button', class: 'swatch bg-' + k, dataset: { v: k }, onclick: () => pick(k) }, el('span', { text: name }))),
    el('button', { type: 'button', class: 'swatch sw-color', dataset: { v: 'color' }, onclick: () => pick('color') }, el('span', { text: 'A colour' })),
    el('button', { type: 'button', class: 'swatch sw-image', dataset: { v: 'image' }, onclick: () => pick('image') }, el('span', { text: 'A picture' })));
  for (const x of sw.children) x.classList.toggle('sel', x.dataset.v === t.bg);
  sw.querySelector('.sw-color').style.background = t.color;
  const color = el('input', { type: 'color', value: t.color, oninput: () => { set('color', color.value); sw.querySelector('.sw-color').style.background = color.value; } });
  const pic = el('button', { type: 'button', text: t.imageId ? 'Change picture' : 'Choose picture', onclick: async () => { const r = await pickImage('Background picture', t.imageId); openSettings('display'); if (r !== undefined) { t.imageId = r || null; t.bg = r ? 'image' : 'navy'; changed(); } } });
  const dim = el('input', { type: 'range', min: 0, max: 0.85, step: 0.05, value: t.dim, oninput: () => set('dim', +dim.value) });
  const font = el('select', { onchange: () => set('font', font.value) }, opt('Inter', 'Inter (clear, modern)'), opt('Barlow Condensed', 'Barlow Condensed (narrow, fits more)'), opt('Literata', 'Literata (book style)'));
  font.value = t.font;
  const tc = el('input', { type: 'color', value: t.textColor, oninput: () => set('textColor', tc.value) });
  const size = el('input', { type: 'range', min: 0.6, max: 1.4, step: 0.05, value: t.scale, oninput: () => set('scale', +size.value) });
  const align = el('select', { onchange: () => set('align', align.value) }, opt('center', 'Centre'), opt('left', 'Left'));
  align.value = t.align;
  const logo = el('button', { type: 'button', text: app.settings.logoId ? 'Change logo picture' : 'Use another logo picture', onclick: async () => { const r = await pickImage('Logo screen picture', app.settings.logoId); openSettings('display'); if (r !== undefined) { app.settings.logoId = r || null; changed(); } } });
  const colorRow = field('Colour', color, ''), picRow = el('div', { style: 'align-self:flex-end' }, pic), dimRow = field('Darken the picture', dim, '');
  function sync() { colorRow.hidden = bgSel.value !== 'color'; picRow.hidden = dimRow.hidden = bgSel.value !== 'image'; }
  sync();
  const prev = el('iframe', { class: 'mini-preview', src: 'output.html?mode=preview&sample=1', title: 'Sample' });
  prev.addEventListener('load', () => setTimeout(pushState, 150));
  return el('div', {},
    prev,
    el('h4', { text: 'Background' }),
    sw,
    el('div', { class: 'row' }, colorRow, picRow, dimRow),
    el('h4', { text: 'Words' }),
    el('div', { class: 'row' }, field('Font', font, ''), field('Colour', tc, ''), field('Size', size, ''), field('Line up', align, '')),
    el('div', { class: 'row' }, check('Shadow behind letters (easier to read on pictures)', t.shadow, v => set('shadow', v)), check('Bold', t.bold, v => set('bold', v)), check('Show the reference at the bottom', t.footer, v => set('footer', v))),
    el('h4', { text: 'Logo screen' }),
    el('div', { class: 'row' }, logo, el('button', { type: 'button', text: 'Reset the look', onclick: () => { app.settings.theme = { ...DEFAULT_THEME }; changed(); openSettings('display'); } })),
    el('p', { class: 'help', text: 'The words always grow or shrink to fill the screen. “Size” makes them a little smaller or bigger than that.' }));
}

// ---------- hymn book ----------
async function hymns() {
  const meta = await hymnMeta();
  const s = app.settings;
  const lang = el('select', { onchange: () => { s.hymnLang = lang.value; changed(true); } }, opt('both', 'Both languages'), opt('yo', 'Yorùbá only'), opt('en', 'English only'));
  lang.value = s.hymnLang;
  const lead = el('select', { onchange: () => { s.hymnLead = lead.value; changed(true); } }, opt('yo', 'Yorùbá first'), opt('en', 'English first'));
  lead.value = s.hymnLead;
  const status = el('p', { text: hymnCount() ? `${hymnCount()} hymns saved on this computer${meta?.updated ? ', from the hymns site on ' + meta.updated : ''}.` : 'The hymn book is not on this computer yet.' });
  const btn = el('button', { type: 'button', class: 'primary', text: hymnCount() ? 'Check for corrections now' : 'Download the hymn book', onclick: async () => {
    btn.disabled = true;
    try { const n = await downloadHymns(s.hymnsApi, m => (status.textContent = m)); status.textContent = n + ' hymns saved. They now work without internet.'; await refreshSlides(); renderStatus(); }
    catch (e) { status.textContent = 'Could not download: ' + e.message + '. Check the internet connection and try again.'; }
    btn.disabled = false;
  } });
  const api = el('input', { value: s.hymnsApi, onchange: () => { s.hymnsApi = api.value.trim() || DEFAULT_API; saveSettings(); } });
  return el('div', {},
    el('h4', { text: 'Hymns of Grace' }), status, el('div', { class: 'row' }, btn),
    el('p', { class: 'help', text: 'The hymns come from hymns.gbmfamily.org, so corrections made there reach this app by themselves (it checks once a day when there is internet).' }),
    el('h4', { text: 'How hymns show' }),
    el('div', { class: 'row' }, field('Language', lang, ''), field('When both show', lead, '')),
    el('div', { class: 'row' }, check('Sing the refrain after every verse', s.hymnRefrain !== false, v => { s.hymnRefrain = v; changed(true); })),
    el('p', { class: 'help', text: 'With both languages, the two sit side by side at the same size and colour. Each hymn in a service can also have its own language (choose it above its slides).' }),
    el('details', {}, el('summary', { text: 'Advanced' }), el('div', { class: 'row', style: 'margin-top:8px' }, field('Hymns site address (API)', api))));
}

// ---------- Bibles ----------
async function bibles() {
  const s = app.settings;
  const wrap = el('div');
  let cat = [];
  try { cat = await catalogue(); } catch (e) { /* offline: show only what is installed */ }
  const inst = await installedBibles();
  const have = new Set(inst.map(b => b.id));
  for (const b of inst) if (!cat.find(c => c.id === b.id)) cat.push(b);
  const list = el('div', { class: 'list bibles', style: 'max-height:none' });
  for (const b of cat) {
    const bar = el('div', { class: 'prog', hidden: true }, el('i'));
    const act = el('button', { type: 'button', text: have.has(b.id) ? 'Remove' : 'Install', class: have.has(b.id) ? 'danger' : 'primary', onclick: async () => {
      act.disabled = true;
      try {
        if (have.has(b.id)) { if (!confirm('Remove ' + b.abbr + ' from this computer? You can install it again later.')) { act.disabled = false; return; } await removeBible(b.id); }
        else {
          if (!navigator.onLine) throw new Error('No internet connection');
          bar.hidden = false;
          await installBible(b, (got, total) => { bar.firstChild.style.width = Math.round(100 * got / (total || b.bytes || got)) + '%'; });
          if (!inst.length) { s.bibleDefault = b.id; saveSettings(); }
        }
        await refreshSlides(); renderStatus(); openSettings('bibles');
      } catch (e) { toast('Could not install ' + b.abbr + ': ' + e.message); act.disabled = false; bar.hidden = true; }
    } });
    list.append(el('div', { class: 'li' },
      el('div', { class: 't' }, el('b', { text: b.abbr + ' · ' }), b.name, el('small', { text: (b.license === 'Public domain' ? 'Public domain' : b.license + ' · ' + b.credit) + (b.bytes ? ' · ' + fmtBytes(b.bytes) : '') })),
      have.has(b.id) ? el('span', { class: 'tag ok', text: 'Installed' }) : null, bar, act));
  }
  const def = el('select', { onchange: () => { s.bibleDefault = def.value; saveSettings(); } }, inst.map(b => opt(b.id, b.abbr)));
  def.value = s.bibleDefault;
  const par = el('select', { onchange: () => { s.bibleParallel = par.value; saveSettings(); } }, opt('', 'None'), inst.map(b => opt(b.id, b.abbr)));
  par.value = s.bibleParallel || '';
  const per = el('select', { onchange: () => { s.versesPerSlide = per.value === 'auto' ? 'auto' : +per.value; changed(true); } }, opt('1', '1 verse'), opt('2', '2 verses'), opt('3', '3 verses'), opt('auto', 'As many as fit'));
  per.value = String(s.versesPerSlide);
  wrap.append(
    el('p', { class: 'help', text: 'Install the Bibles your church reads. Each is downloaded once and then works without internet. Only Bibles we are free to show are listed; ones under a Creative Commons licence show their credit line small on the screen, as the licence asks.' }),
    list,
    el('h4', { text: 'Defaults' }),
    inst.length ? el('div', { class: 'row' }, field('Bible for search', def, ''), field('Side by side with', par, ''), field('On each slide', per, '')) : el('p', { class: 'help', text: 'Install a Bible first.' }),
    inst.length ? el('div', { class: 'row' }, check('Put side-by-side Bibles one above the other', s.parallelStack, v => { s.parallelStack = v; changed(true); })) : '',
    el('p', { class: 'help', text: 'Not included: NKJV, NIV, ESV, Amplified and other modern versions are under copyright, and the traditional Bíbélì Mímọ́ needs permission from the Bible Society of Nigeria. They can be added once the church has permission.' }));
  return wrap;
}

// ---------- screens ----------
async function screens() {
  const s = app.settings;
  const out = el('div');
  const info = el('div');
  async function find() {
    info.innerHTML = '';
    if (!('getScreenDetails' in window)) { info.append(el('p', { class: 'help', text: 'This browser cannot place windows on another screen by itself. Use Google Chrome or Microsoft Edge, or drag the projector window across and press F11.' })); return; }
    try {
      const sd = await window.getScreenDetails();
      const labels = sd.screens.map((x, i) => x.label || 'Screen ' + (i + 1));
      const mk = (key) => { const sel = el('select', { onchange: () => { s[key] = sel.value; saveSettings(); } }, opt('', 'Automatic'), sd.screens.map((x, i) => opt(x.label, labels[i] + (x === sd.currentScreen ? ' (this one)' : '') + ' · ' + x.width + '×' + x.height))); sel.value = s[key] || ''; return sel; };
      info.append(el('p', { text: sd.screens.length + ' screen' + (sd.screens.length > 1 ? 's' : '') + ' found.' }),
        el('div', { class: 'row' }, field('Projector', mk('projectorScreen'), ''), field('Stage screen', mk('stageScreen'), '')));
      if (sd.screens.length < 2) info.append(el('p', { class: 'help', text: 'Only one screen. Connect the projector, then press the Windows key + P and choose “Extend”.' }));
    } catch (e) { info.append(el('p', { class: 'help', text: 'Permission was not given. Click the icon at the left of the address bar, allow “Window management”, then try again.' })); }
  }
  out.append(
    el('p', { text: 'Before service: connect the projector, press the Windows key + P and choose “Extend” (not “Duplicate”). Then click Projector at the top. The first time, Chrome or Edge asks to “manage windows on all your displays”: click Allow.' }),
    el('p', { text: 'While GBM Present is open, it keeps the laptop screen and the projector from going to sleep. Keep the laptop plugged in and the lid open: closing the lid can still put Windows to sleep.' }),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'primary', text: 'Find screens', onclick: find })), info,
    el('h4', { text: 'If the words do not fill the projector' }),
    el('p', { class: 'help', text: 'Click once on the projector picture (or the white button on it), or press F11 there. If the window opened on the laptop instead, drag it onto the projector and press F11. Double-click the projector window to leave full screen.' }),
    el('h4', { text: 'Presenter clicker' }),
    el('p', { class: 'help', text: 'Any wireless presenter clicker works: its buttons send Page Up and Page Down, which move to the previous and next slide.' }));
  return out;
}

// ---------- backup ----------
async function backup() {
  const withMedia = el('input', { type: 'checkbox' });
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => { if (file.files[0]) await restore(file.files[0]); file.value = ''; } });
  const last = await db.get('kv', 'lastBackup');
  return el('div', {},
    el('p', { text: 'Services, songs and settings are kept inside this browser on this computer. Keep a backup on a flash drive or Google Drive, so nothing is lost if the computer is changed or the browser is reset.' }),
    el('p', { class: 'help', text: last ? 'Last backup: ' + new Date(last).toLocaleString('en-GB') : 'No backup made on this computer yet.' }),
    el('div', { class: 'row' }, el('label', { class: 'inline' }, withMedia, 'Include pictures and videos (makes the file much bigger)')),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'primary', text: 'Save a backup file', onclick: () => makeBackup(withMedia.checked) }), el('button', { type: 'button', text: 'Restore from a backup file', onclick: () => file.click() }), file),
    el('p', { class: 'help', text: 'Restoring adds the services and songs from the file to the ones already here; anything with the same name and date is replaced by the copy in the file. Hymns and Bibles are not in the backup: download them again in their tabs.' }),
    el('p', { class: 'help', text: 'Important: on the media laptop, never use “Clear browsing data” with “Cookies and site data” ticked. That removes everything this app saved.' }));
}

async function makeBackup(withMedia) {
  const data = { format: 'gbm-present-backup', version: 1, app: VERSION, exported: new Date().toISOString(), settings: app.settings, plans: await db.all('plans'), songs: await db.all('songs'), media: [] };
  if (withMedia) for (const m of await db.all('media')) data.media.push({ id: m.id, name: m.name, mime: m.mime, size: m.size, added: m.added, data: await blobToDataUrl(m.blob) });
  download('gbm-present-backup-' + new Date().toLocaleDateString('en-CA') + '.json', JSON.stringify(data));
  await db.put('kv', 'lastBackup', Date.now());
  toast('Backup saved in Downloads. Copy it somewhere safe.');
}

async function restore(file) {
  try {
    const data = JSON.parse(await readFile(file));
    if (data.format !== 'gbm-present-backup') throw new Error('This is not a GBM Present backup file.');
    if (!confirm(`Restore ${data.plans.length} services and ${data.songs.length} songs from ${data.exported.slice(0, 10)}?`)) return;
    for (const p of data.plans) await db.put('plans', p.id, p);
    for (const s of data.songs) await db.put('songs', s.id, s);
    for (const m of data.media || []) await db.put('media', m.id, { id: m.id, name: m.name, mime: m.mime, size: m.size, added: m.added, blob: await dataUrlToBlob(m.data) });
    if (data.settings) { app.settings = Object.assign({}, DEFAULT_SETTINGS, data.settings, { theme: Object.assign({}, DEFAULT_THEME, data.settings.theme) }); await saveSettings(); }
    forgetSongs();
    app.plans = await db.all('plans');
    renderPlanSelect();
    await switchPlan(app.plan.id);
    toast('Backup restored.');
  } catch (e) { toast('Could not restore: ' + e.message, null, 7000); }
}

// ---------- about ----------
async function about() {
  let cat = [];
  try { cat = await catalogue(); } catch (e) { cat = await installedBibles(); }
  return el('div', {},
    el('p', {}, el('b', { text: 'GBM Present ' + VERSION }), ' · free presentation app for Grace Bible Mission media teams.'),
    el('p', { class: 'help', text: 'Updates to the app are installed by the church at present.gbmfamily.org/admin/. This laptop picks them up by itself when it has internet.' }),
    el('h4', { text: 'Hymns' }),
    el('p', { class: 'help', text: 'Hymns of Grace, from hymns.gbmfamily.org.' }),
    el('h4', { text: 'Bibles' }),
    el('ul', { class: 'help' }, cat.map(b => el('li', { text: b.abbr + ': ' + b.name + '. ' + (b.license === 'Public domain' ? 'Public domain.' : b.credit) }))),
    el('p', { class: 'help', text: 'Bible texts from eBible.org, shown as published. Creative Commons texts: creativecommons.org/licenses/by-sa/4.0.' }),
    el('h4', { text: 'Fonts' }),
    el('p', { class: 'help', text: 'Inter, Barlow Condensed and Literata, under the SIL Open Font Licence.' }));
}

// ---------- first run ----------
export async function openSetup() {
  let cat = [];
  try { cat = await catalogue(); } catch (e) { /* offline */ }
  const want = new Set(['kjv', 'oycb']);
  const boxes = cat.map(b => { const c = el('input', { type: 'checkbox', checked: want.has(b.id), value: b.id }); return [b, c]; });
  const hymnsBox = el('input', { type: 'checkbox', checked: true });
  const log = el('div', { class: 'help' });
  return modal({ title: 'Welcome to GBM Present', body: [
    el('p', { text: 'Set up this computer once. While there is internet, download the hymn book and the Bibles you need. After that, everything works without internet.' }),
    el('div', { class: 'row' }, el('label', { class: 'inline' }, hymnsBox, el('b', { text: 'Hymns of Grace' }), ' (683 hymns, Yorùbá and English, about 1.5 MB)')),
    el('h4', { text: 'Bibles' }),
    el('div', { class: 'checks' }, boxes.map(([b, c]) => el('label', {}, c, el('span', {}, el('b', { text: b.abbr }), ' ' + b.name, el('small', { text: fmtBytes(b.bytes) }))))),
    el('p', { class: 'help', text: 'You can add or remove Bibles later in Settings → Bibles.' }),
    log],
  buttons: [{ label: 'Later', left: true }, { label: 'Set up now', primary: true, onClick: async () => {
    const btns = $('#dlgFoot').querySelectorAll('button'); btns.forEach(b => (b.disabled = true));
    let ok = true;
    try {
      if (hymnsBox.checked) await downloadHymns(app.settings.hymnsApi, m => (log.textContent = m));
      const pick = boxes.filter(([, c]) => c.checked).map(([b]) => b);
      for (const b of pick) { log.textContent = 'Installing ' + b.abbr + '…'; await installBible(b, (g, t) => (log.textContent = 'Installing ' + b.abbr + '… ' + Math.round(100 * g / (t || b.bytes)) + '%')); }
      if (pick.length) { app.settings.bibleDefault = pick[0].id; await saveSettings(); }
      if (navigator.storage && navigator.storage.persist) await navigator.storage.persist().catch(() => {});
    } catch (e) { ok = false; log.textContent = 'Stopped: ' + e.message + '. Check the internet connection and try again.'; }
    btns.forEach(b => (b.disabled = false));
    await refreshSlides(); renderStatus();
    if (ok) toast('All set. Add items to the service on the left, or search at the top.');
    return ok ? undefined : false;
  } }] });
}
