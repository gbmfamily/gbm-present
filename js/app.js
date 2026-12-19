// GBM Present: the control screen.
import { keepAwake } from './awake.js';
import * as D2 from './bible.js';
import { db } from './db.js';
import { bus } from './bus.js';
import { $, $$, el, uid, debounce, today, fold, squash } from './util.js';
import { DEFAULT_THEME, renderSlide } from './render.js';
import { icon, iconEl } from './icons.js';
import { loadHymns, hymnCount, hymnMeta, downloadHymns, searchHymns, hymnTitle, DEFAULT_API } from './hymns.js';
import { installedBibles, refreshAliases, parseRef, getPack, versesFor, refLabel, canonicalRef } from './bible.js';
import { TYPES, itemTitle, itemSlides, armCountdown, slidePlainText } from './items.js';
import * as D from './dialogs.js';
import * as S from './settings.js';

export const VERSION = '1.3.0';

export const DEFAULT_SETTINGS = {
  theme: { ...DEFAULT_THEME },
  hymnLang: 'both', hymnLead: 'yo', hymnRefrain: true,
  bibleDefault: 'kjv', bibleParallel: '', versesPerSlide: 1, parallelStack: false,
  hymnsApi: DEFAULT_API, calendarFeed: '', lowerBg: 'green', logoId: null, songFooter: true,
};

export const app = {
  settings: null,
  plans: [],
  plan: null,
  view: null,          // { item, index }  index = position in the plan, or -1 for something shown from search
  viewSlides: [],
  live: null,          // { item, index, slides, i }
  overlay: 'none',
  outputs: { main: 0, stage: 0, lower: 0 },
  stageMsg: '',
  startedAt: null,
};

// ---------- saving ----------
export async function saveSettings() { await db.put('kv', 'settings', app.settings); }
const savePlanNow = async () => { if (app.plan) { app.plan.updated = Date.now(); await db.put('plans', app.plan.id, app.plan); } };
export const savePlan = debounce(savePlanNow, 250);

export function toast(msg, action, ms = 3500) {
  const t = $('#toast');
  t.innerHTML = '';
  t.append(el('span', { text: msg }));
  if (action) t.append(el('button', { type: 'button', text: action.label, onclick: () => { t.classList.remove('show'); action.run(); } }));
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), action ? 12000 : ms);
}

// ---------- plans ----------
function newPlan(name) {
  const d = new Date();
  const sunday = new Date(d); sunday.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return { id: uid(), name: name || 'Sunday service · ' + sunday.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), date: sunday.toLocaleDateString('en-CA'), items: [], updated: Date.now() };
}

async function loadPlans() {
  app.plans = (await db.all('plans')).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updated - a.updated);
  if (!app.plans.length) { const p = newPlan(); app.plans.push(p); await db.put('plans', p.id, p); }
  const lastId = await db.get('kv', 'lastPlan');
  app.plan = app.plans.find(p => p.id === lastId) || app.plans[0];
}

export function renderPlanSelect() {
  const sel = $('#planSel');
  sel.innerHTML = '';
  app.plans.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updated - a.updated);
  for (const p of app.plans) sel.append(el('option', { value: p.id, text: p.name, selected: p.id === app.plan.id }));
}

export async function switchPlan(id) {
  await savePlanNow();
  app.plan = app.plans.find(p => p.id === id) || app.plans[0];
  await db.put('kv', 'lastPlan', app.plan.id);
  renderPlanSelect();
  app.view = null; app.viewSlides = [];
  await renderItems();
  await renderView();
}

export async function addPlan(p) { app.plans.push(p); await db.put('plans', p.id, p); await switchPlan(p.id); }
export async function deletePlan(id) {
  await db.del('plans', id);
  app.plans = app.plans.filter(p => p.id !== id);
  if (!app.plans.length) { const p = newPlan(); app.plans.push(p); await db.put('plans', p.id, p); }
  await switchPlan(app.plans[0].id);
}
export { newPlan };

// ---------- order of service list ----------
let dragFrom = null;
export async function renderItems() {
  const ol = $('#items');
  ol.innerHTML = '';
  const items = app.plan.items;
  if (!items.length) {
    ol.append(el('li', { class: 'empty' }, el('b', { text: 'This service is empty.' }), el('br'), 'Add hymns, Bible readings, songs and more with the buttons below, or search at the top and press ', el('b', { text: 'Add' }), '.'));
    return;
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const t = TYPES[it.type] || { icon: 'blank' };
    const nm = el('span', { class: 'nm', text: '…' });
    const li = el('li', {
      class: [app.view && app.view.index === i ? 'sel' : '', app.live && app.live.index === i ? 'live' : '', it.type === 'cue' ? 'cue' : ''].join(' '),
      draggable: 'true', dataset: { i },
      onclick: () => selectItem(i),
      ondblclick: () => goLive(it, i, 0),
      ondragstart: (e) => { dragFrom = i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; },
      ondragend: () => { li.classList.remove('drag'); $$('#items li').forEach(x => x.classList.remove('over')); },
      ondragover: (e) => { e.preventDefault(); $$('#items li').forEach(x => x.classList.remove('over')); li.classList.add('over'); },
      ondrop: (e) => { e.preventDefault(); if (dragFrom != null) moveItem(dragFrom, i); dragFrom = null; },
    },
      el('span', { class: 'no', text: i + 1 }),
      el('span', { class: 'chip', style: `--c: var(--c-${it.type})` }, iconEl(t.icon, 16)),
      nm,
      el('span', { class: 'tools' },
        el('button', { type: 'button', title: 'Move up', onclick: (e) => { e.stopPropagation(); moveItem(i, i - 1); } }, iconEl('up', 15)),
        el('button', { type: 'button', title: 'Move down', onclick: (e) => { e.stopPropagation(); moveItem(i, i + 2); } }, iconEl('down', 15)),
        el('button', { type: 'button', title: 'Change', onclick: (e) => { e.stopPropagation(); D.editItem(i); } }, iconEl('edit', 14)),
        el('button', { type: 'button', title: 'Remove from this service', onclick: (e) => { e.stopPropagation(); removeItem(i); } }, iconEl('x', 15))));
    ol.append(li);
    itemTitle(it, app.settings).then(name => {
      const [main, small] = splitTitle(it.type, name);
      nm.textContent = main;
      if (small) nm.append(el('small', { text: small }));
      li.title = name;
    });
  }
}

// "Hymn 155 · Title" -> ["Title", "Hymn 155"]; "John 3:16 · KJV" -> ["John 3:16", "KJV"]
export function splitTitle(type, name) {
  const i = name.indexOf(' · ');
  if (i < 0) return [name, ''];
  const a = name.slice(0, i), b = name.slice(i + 3);
  return type === 'hymn' ? [b, a] : [a, b];
}

function moveItem(from, to) {
  const items = app.plan.items;
  if (to < 0 || to > items.length || from === to) return;
  const [x] = items.splice(from, 1);
  items.splice(to > from ? to - 1 : to, 0, x);
  fixIndexes();
  savePlan(); renderItems();
}

function fixIndexes() {
  if (app.view && app.view.index >= 0) app.view.index = app.plan.items.indexOf(app.view.item);
  if (app.live && app.live.index >= 0) app.live.index = app.plan.items.indexOf(app.live.item);
}

function removeItem(i) {
  const [x] = app.plan.items.splice(i, 1);
  fixIndexes();
  if (app.view && app.view.item === x) { app.view = null; renderView(); }
  savePlan(); renderItems();
  toast('Removed from the service', { label: 'Undo', run: () => { app.plan.items.splice(i, 0, x); fixIndexes(); savePlan(); renderItems(); } });
}

export async function addItem(it, show = false) {
  if (show) return showNow(it);
  const at = app.view && app.view.index >= 0 ? app.view.index + 1 : app.plan.items.length;
  app.plan.items.splice(at, 0, it);
  fixIndexes();
  savePlan();
  await renderItems();
  await selectItem(at);
}

export async function replaceItem(i, it) {
  const old = app.plan.items[i];
  app.plan.items[i] = it;
  if (app.live && app.live.item === old) { app.live.item = it; app.live.slides = await itemSlides(it, app.settings); app.live.i = Math.min(app.live.i, Math.max(0, app.live.slides.length - 1)); pushState(); }
  savePlan(); await renderItems(); await selectItem(i);
}

export async function showNow(it) {
  if (it.type === 'bible' && !it.reading) {
    const ch = await D2.chapterOf(it);
    if (ch) {
      const slides = await itemSlides(ch.item, app.settings);
      const at = ch.start ? Math.max(0, slides.findIndex(s => s.c === ch.start.c && s.v1 <= ch.start.v && ch.start.v <= s.v2)) : 0;
      await setView(ch.item, -1);
      return goLive(ch.item, -1, at);
    }
  }
  await setView(it, -1);
  await goLive(it, -1, 0);
}

// ---------- slides of the selected item ----------
export async function selectItem(i) {
  const it = app.plan.items[i];
  if (!it) return;
  await setView(it, i);
  $$('#items li').forEach(li => li.classList.toggle('sel', +li.dataset.i === i));
}

async function setView(item, index) {
  app.view = { item, index };
  app.viewSlides = app.live && app.live.item === item ? app.live.slides : await itemSlides(item, app.settings);
  await renderView();
}

export async function refreshSlides() {
  if (app.view) app.viewSlides = await itemSlides(app.view.item, app.settings);
  if (app.live) {
    app.live.slides = app.live.item === app.view?.item ? app.viewSlides : await itemSlides(app.live.item, app.settings);
    app.live.i = Math.min(app.live.i, Math.max(0, app.live.slides.length - 1));
    if (app.live.slides[app.live.i]) app.live.slide = app.live.slides[app.live.i].kind === 'countdown' ? app.live.slide : app.live.slides[app.live.i];
  }
  await renderView(); await renderItems(); pushState();
}

let thumbJob = 0;
const thumbRO = new ResizeObserver(() => scaleThumbs());
function scaleThumbs() {
  for (const pic of $$('#slideGrid .pic')) { const sc = pic.firstChild; if (sc) sc.style.transform = `scale(${pic.clientWidth / 1920})`; }
}

export async function renderView() {
  const grid = $('#slideGrid'), title = $('#itemTitle'), tools = $('#itemTools'), chip = $('#itemIcon');
  const job = ++thumbJob;
  grid.innerHTML = ''; tools.innerHTML = ''; chip.innerHTML = '';
  if (!app.view) {
    title.textContent = 'Choose something from the order of service';
    grid.append(el('div', { class: 'hint' },
      el('div', { class: 'hint-art' }, iconEl('projector', 34)),
      el('b', { text: 'Click an item on the left to see its slides here.' }), el('br'),
      'Click a slide to put it on the screen. ', el('kbd', { text: '→' }), ' or ', el('kbd', { text: 'Space' }), ' next · ',
      el('kbd', { text: 'B' }), ' black · ', el('kbd', { text: 'L' }), ' logo · ', el('kbd', { text: 'C' }), ' clear · ',
      el('kbd', { text: '1–9' }), ' jump to a verse · ', el('kbd', { text: '/' }), ' search'));
    return;
  }
  const { item, index } = app.view;
  const t = TYPES[item.type] || { icon: 'blank' };
  chip.style.setProperty('--c', `var(--c-${item.type})`);
  chip.append(iconEl(t.icon, 18));
  const name = await itemTitle(item, app.settings);
  title.textContent = (index < 0 ? 'From search: ' : '') + name;
  D.itemTools(tools, item, index);
  const slides = app.viewSlides;
  if (item.type === 'cue') { grid.append(el('div', { class: 'hint', text: 'A cue is a note for the media team. Nothing is shown on the screen for it.' })); return; }
  if (!slides.length) {
    let why = 'Nothing to show for this item.';
    if (item.type === 'hymn') why = 'This hymn is not saved on this computer yet. Open Settings → Hymn book and download it.';
    if (item.type === 'bible') why = 'This Bible is not installed on this computer, or the reference was not found. Open Settings → Bibles.';
    grid.append(el('div', { class: 'hint', text: why }));
    return;
  }
  const isLive = app.live && app.live.item === item;
  const pics = [];
  slides.forEach((s, i) => {
    const pic = el('div', { class: 'pic' }, el('div', { class: 'screen mode-thumb' }));
    const card = el('div', { class: 'card' + (isLive && app.live.i === i ? ' live' : ''), dataset: { i }, onclick: () => goLive(item, index, i), title: 'Show this slide' },
      el('span', { class: 'badge', text: 'LIVE' }), pic,
      el('div', { class: 'cap' }, el('b', { text: s.label || TYPES[item.type]?.name || '' }), i < 9 ? el('kbd', { text: String(i + 1) }) : null));
    grid.append(card);
    pics.push([pic, s]);
  });
  thumbRO.disconnect(); thumbRO.observe(grid);
  scaleThumbs();
  const base = { overlay: 'none', theme: app.settings.theme, logoId: app.settings.logoId };
  for (const [pic, s] of pics) {
    if (job !== thumbJob) return;
    await renderSlide(pic.firstChild, { ...base, slide: s.kind === 'countdown' ? armCountdown(s) : s }, { mode: 'thumb' });
    pic.firstChild.style.transform = `scale(${pic.clientWidth / 1920})`;
  }
}

// ---------- live ----------
export async function goLive(item, index, i) {
  const slides = app.view && app.view.item === item ? app.viewSlides : await itemSlides(item, app.settings);
  if (!slides.length) { if (item.type === 'cue' && index >= 0) { await selectItem(index); } return; }
  i = Math.max(0, Math.min(i, slides.length - 1));
  let slide = slides[i];
  if (slide.kind === 'logo') app.overlay = 'logo';
  else if (app.overlay === 'logo' || app.overlay === 'clear') app.overlay = 'none';
  slide = armCountdown(slide);
  app.live = { item, index, slides, i, slide };
  if (!app.startedAt) app.startedAt = Date.now();
  if (!app.view || app.view.item !== item) await setView(item, index);
  if (index >= 0) $$('#items li').forEach(li => { li.classList.toggle('live', +li.dataset.i === index); li.classList.toggle('sel', +li.dataset.i === index); });
  else $$('#items li').forEach(li => li.classList.remove('live'));
  $$('#slideGrid .card').forEach(c => c.classList.toggle('live', +c.dataset.i === i));
  const card = $(`#slideGrid .card[data-i="${i}"]`);
  if (card) card.scrollIntoView({ block: 'nearest' });
  pushState();
}

function nextPlanIndex(from, dir) {
  const items = app.plan.items;
  for (let j = from + dir; j >= 0 && j < items.length; j += dir) if (items[j].type !== 'cue') return j;
  return -1;
}

export async function step(dir) {
  if (!app.live) {
    if (app.view) return goLive(app.view.item, app.view.index, 0);
    const j = nextPlanIndex(-1, 1);
    if (j >= 0) { await selectItem(j); return goLive(app.plan.items[j], j, 0); }
    return;
  }
  const L = app.live;
  const ni = L.i + dir;
  if (ni >= 0 && ni < L.slides.length) return goLive(L.item, L.index, ni);
  if (L.index < 0 && L.item.type === 'bible' && L.item.reading) {   // read on into the next or previous chapter
    const ch = await D2.chapterOf(L.item, dir);
    if (!ch) return;
    const s = await itemSlides(ch.item, app.settings);
    await setView(ch.item, -1);
    return goLive(ch.item, -1, dir > 0 ? 0 : s.length - 1);
  }
  if (L.index < 0) return;
  const j = nextPlanIndex(L.index, dir);
  if (j < 0) return;
  const it = app.plan.items[j];
  const s = await itemSlides(it, app.settings);
  await selectItem(j);
  return goLive(it, j, dir > 0 ? 0 : Math.max(0, s.length - 1));
}

export function setOverlay(o) {
  app.overlay = app.overlay === o ? 'none' : o;
  pushState();
}

function nextText() {
  const L = app.live;
  if (!L) return '';
  const s = L.slides[L.i + 1];
  if (s) return (s.label ? s.label + '\n' : '') + slidePlainText(s);
  if (L.index >= 0) { const j = nextPlanIndex(L.index, 1); if (j >= 0) return '→ ' + ($(`#items li[data-i="${j}"] .nm`)?.textContent || ''); }
  return '';
}

export function pushState() {
  const L = app.live;
  const t = app.settings.theme;
  const state = {
    slide: L ? L.slide : null,
    overlay: app.overlay,
    theme: t,
    logoId: app.settings.logoId,
    itemBg: null,
    lowerBg: app.settings.lowerBg,
    liveLabel: L ? ($('#itemTitle').textContent.replace(/^From search: /, '') + (L.slide && L.slide.label ? ' · ' + L.slide.label : '')) : '',
    nextText: nextText(),
    stageMsg: app.stageMsg,
    startedAt: app.startedAt,
  };
  bus.send({ t: 'state', state });
  $('#liveLabel').textContent = L ? state.liveLabel : 'Nothing on screen yet';
  $('#nextText').textContent = state.nextText || '—';
  $('#btnBlack').classList.toggle('on', app.overlay === 'black');
  $('#btnLogo').classList.toggle('on', app.overlay === 'logo');
  $('#btnClear').classList.toggle('on', app.overlay === 'clear');
  $('#videoCtl').hidden = !(L && L.slide && L.slide.kind === 'media' && (L.slide.mime || '').startsWith('video'));
}

// ---------- output windows ----------
const wins = {};
export async function openOutput(mode) {
  let features = 'popup';
  let target = null;
  if (mode !== 'lower' && 'getScreenDetails' in window) {
    try {
      const sd = await window.getScreenDetails();
      const others = sd.screens.filter(s => s !== sd.currentScreen);
      const want = mode === 'main' ? app.settings.projectorScreen : app.settings.stageScreen;
      target = others.find(s => s.label && s.label === want) || (mode === 'stage' ? others[1] || others[0] : others[0]) || null;
      if (!target && mode === 'main') toast('Only one screen found. Check the projector cable, or use Windows key + P and choose “Extend”.', null, 7000);
    } catch (e) { /* permission refused: the window opens here and can be dragged across */ }
  }
  if (target) features += `,left=${target.availLeft},top=${target.availTop},width=${target.availWidth},height=${target.availHeight}`;
  else features += mode === 'lower' ? ',width=1280,height=720' : ',width=960,height=540';
  const w = window.open('output.html?mode=' + mode, 'gbm-' + mode, features);
  if (!w) { toast('The browser blocked the window. Click the pop-up icon at the right of the address bar and choose “Always allow”.', null, 9000); return; }
  wins[mode] = w;
  w.focus();
  setTimeout(pushState, 400);
}

function trackOutputs() {
  bus.on(m => {
    if (m.t === 'hello') { if (m.mode in app.outputs) app.outputs[m.mode] = Date.now(); pushState(); markOutputs(); }
    else if (m.t === 'bye') { if (m.mode in app.outputs) app.outputs[m.mode] = 0; markOutputs(); }
    else if (m.t === 'key') handleKey(m.key);
  });
  setInterval(() => { for (const k in app.outputs) app.outputs[k] = app.outputs[k] && Date.now() - app.outputs[k] < 9000 ? app.outputs[k] : 0; bus.send({ t: 'ping' }); markOutputs(); }, 3000);
}
function markOutputs() {
  $('#btnProjector').classList.toggle('on', !!app.outputs.main);
  $('#btnStage').classList.toggle('on', !!app.outputs.stage);
  $('#btnLower').classList.toggle('on', !!app.outputs.lower);
}

// ---------- keyboard ----------
function typing(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}
function handleKey(k) {
  switch (k) {
    case 'ArrowRight': case 'ArrowDown': case ' ': case 'PageDown': step(1); break;
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': step(-1); break;
    case 'b': case 'B': case '.': setOverlay('black'); break;
    case 'l': case 'L': setOverlay('logo'); break;
    case 'c': case 'C': setOverlay('clear'); break;
    case 'Home': if (app.live) goLive(app.live.item, app.live.index, 0); break;
    case 'End': if (app.live) goLive(app.live.item, app.live.index, app.live.slides.length - 1); break;
    default:
      if (/^[1-9]$/.test(k)) {
        const it = app.live ? app.live.item : app.view?.item;
        if (it) goLive(it, app.live && app.live.item === it ? app.live.index : app.view.index, +k - 1);
      }
  }
}
function keys() {
  addEventListener('keydown', (e) => {
    if ($('#dlg').open) return;
    if (e.key === '/' && !typing(e) || (e.key === 'k' && (e.ctrlKey || e.metaKey)) || e.key === 'F3') { e.preventDefault(); $('#q').focus(); $('#q').select(); return; }
    if (typing(e) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'ArrowLeft', 'ArrowUp', 'PageUp', 'b', 'B', '.', 'l', 'L', 'c', 'C', 'Home', 'End'].includes(e.key) || /^[1-9]$/.test(e.key)) {
      e.preventDefault(); handleKey(e.key);
    }
  });
}

// ---------- search ----------
let results = [], sel = 0, lastQ = null;
let searchP = null;
// The line of a hymn or song that holds the words searched for, shown under the result.
function matchLine(lines, q) { const f = fold(q); if (f.length < 3 || /^\d+$/.test(f)) return ''; const sq = squash(q); const l = lines.find(x => fold(x).includes(f)) || (sq.length >= 4 && lines.find(x => squash(x).includes(sq))); return l ? '“' + l.trim().replace(/^[“”"‘']+|[“”"‘’',;:]+$/g, '') + '”' : ''; }
function runSearch() { searchP = doSearch(); return searchP; }
async function doSearch() {
  const q = $('#q').value.trim();
  lastQ = q;
  const box = $('#results');
  const res = [];
  if (!q) { results = res; box.hidden = true; return; }
  const ref = parseRef(q);
  const bibles = await installedBibles();
  const ver = bibles.find(b => b.id === app.settings.bibleDefault) || bibles[0];
  if (ref && ver) {
    const p = await getPack(ver.id);
    const v = versesFor(p, ref);
    if (v.length) {
      for (const b of [ver, ...bibles.filter(x => x.id !== ver.id).slice(0, 3)]) {
        const pk = await getPack(b.id); const vv = versesFor(pk, ref);
        if (!vv.length) continue;
        res.push({ grp: 'Bible', title: refLabel(pk, ref, vv) + ' · ' + b.abbr, sub: vv[0].text, item: { type: 'bible', ref: canonicalRef(ref), version: b.id, parallel: b.id === ver.id ? app.settings.bibleParallel || '' : '' } });
      }
    }
  }
  // A few words from a verse: search the default Bible, then the others if it finds little.
  const verseRes = [];
  if (!res.some(r => r.grp === 'Bible') && ver && fold(q).length >= 4 && !/^\d+$/.test(q)) {
    let found = 0;
    for (const b of [ver, ...bibles.filter(x => x.id !== ver.id)]) {
      if (found >= 4 || q !== lastQ) break;
      for (const h of await D2.searchVerses(b.id, q, 6 - found)) {
        found++;
        verseRes.push({ grp: 'Bible verses', title: h.label + ' · ' + b.abbr, sub: h.text, item: { type: 'bible', ref: canonicalRef(h.ref), version: b.id, parallel: b.id === ver.id ? app.settings.bibleParallel || '' : '' } });
      }
    }
  }
  for (const h of searchHymns(q, 12)) {
    const other = app.settings.hymnLead === 'en' ? 'yo' : 'en';
    const lines = (h.stanzas || []).flatMap(st => [...(st.yo || []), ...(st.en || [])]);
    res.push({ grp: 'Hymns', title: h.number + ' · ' + hymnTitle(h, app.settings.hymnLead), sub: matchLine(lines, q) || (h.title && h.title[other]) || '', item: { type: 'hymn', number: h.number } });
  }
  const songs = await D.searchSongs(q, 8);
  for (const s of songs) res.push({ grp: 'Songs', title: (s.no ? 'S' + s.no + ' · ' : '') + s.title, sub: matchLine((s.lyrics || '').split('\n'), q) || [s.author, (s.lyrics || '').split('\n').find(l => l.trim() && !/^\[?(verse|chorus)/i.test(l))].filter(Boolean).join(' · '), item: { type: 'song', songId: s.id } });
  if (q !== lastQ) return;   // a newer search has started
  res.push(...verseRes);
  results = res;
  sel = 0;
  box.innerHTML = '';
  if (!results.length) {
    box.append(el('div', { class: 'empty', text: hymnCount() || bibles.length ? 'Nothing found. Try a hymn number, a few words, or a reference like John 3:16.' : 'Nothing saved on this computer yet. Open Settings to download the hymn book and Bibles.' }));
  }
  let g = '';
  results.forEach((r, i) => {
    if (r.grp !== g) { g = r.grp; box.append(el('div', { class: 'grp', text: g })); }
    box.append(el('div', { class: 'res' + (i === sel ? ' sel' : ''), dataset: { i }, onmousedown: (e) => { e.preventDefault(); pick(i, false); } },
      el('div', { class: 't' }, el('b', { text: r.title }), el('small', { text: r.sub })),
      el('button', { type: 'button', text: 'Show now', onmousedown: (e) => { e.preventDefault(); e.stopPropagation(); pick(i, false); } }),
      el('button', { type: 'button', text: '+ Add', title: 'Add to the order of service (Shift+Enter)', onmousedown: (e) => { e.preventDefault(); e.stopPropagation(); pick(i, true); } })));
  });
  box.hidden = false;
}
function markSel() { $$('#results .res').forEach(r => r.classList.toggle('sel', +r.dataset.i === sel)); $(`#results .res[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }
async function pick(i, add) {
  const r = results[i];
  if (!r) return;
  $('#q').value = ''; $('#results').hidden = true; $('#q').blur();
  if (add) { await addItem(r.item); toast('Added to the service'); }
  else await showNow(r.item);
}
function search() {
  const q = $('#q');
  const run = debounce(runSearch, 120);
  q.addEventListener('input', run);
  q.addEventListener('focus', () => { if (q.value.trim()) runSearch(); });
  q.addEventListener('blur', () => setTimeout(() => ($('#results').hidden = true), 150));
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, results.length - 1); markSel(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); markSel(); }
    else if (e.key === 'Enter') { e.preventDefault(); const sh = e.shiftKey; if (lastQ === q.value.trim()) (searchP || Promise.resolve()).then(() => pick(sel, sh)); else runSearch().then(() => pick(sel, sh)); }
    else if (e.key === 'Escape') { q.value = ''; $('#results').hidden = true; q.blur(); }
  });
}

// ---------- status ----------
export async function renderStatus() {
  const meta = await hymnMeta();
  const bibles = await installedBibles();
  const s = $('#status');
  s.innerHTML = '';
  const ready = navigator.serviceWorker && navigator.serviceWorker.controller;
  s.append(el('span', { class: hymnCount() ? 'ok' : 'warn', text: hymnCount() ? hymnCount() + ' hymns' : 'No hymns yet' }), ' · ',
    el('span', { class: bibles.length ? 'ok' : 'warn', text: bibles.length ? bibles.map(b => b.abbr).join(', ') : 'No Bibles yet' }), ' · ',
    el('span', { text: ready ? 'works offline' : 'offline copy not ready yet' }), ' · v' + VERSION);
  if (meta && meta.updated) s.title = 'Hymn book from ' + meta.updated;
}

// ---------- start ----------
async function start() {
  const saved = await db.get('kv', 'settings');
  app.settings = Object.assign({}, DEFAULT_SETTINGS, saved || {});
  app.settings.theme = Object.assign({}, DEFAULT_THEME, (saved && saved.theme) || {});
  const p = new URLSearchParams(location.search);
  if (p.get('hymnsApi')) { app.settings.hymnsApi = p.get('hymnsApi'); await saveSettings(); }
  await loadHymns();
  await refreshAliases();
  await loadPlans();
  renderPlanSelect();
  await renderItems();
  await renderView();
  for (const n of $$('[data-icon]')) {
    const svg = iconEl(n.dataset.icon, n.closest('.ctl') ? 20 : 17);
    if (n.className) svg.setAttribute('class', (svg.getAttribute('class') || '') + ' ' + n.className);
    n.replaceWith(svg);
  }
  D.addButtons($('#addGrid'));
  search(); keys(); trackOutputs();

  $('#planSel').addEventListener('change', (e) => switchPlan(e.target.value));
  $('#planMenu').addEventListener('click', () => D.planMenu());
  $('#btnProjector').addEventListener('click', () => openOutput('main'));
  $('#btnStage').addEventListener('click', () => openOutput('stage'));
  $('#btnLower').addEventListener('click', () => D.livestreamHelp());
  $('#btnSettings').addEventListener('click', () => S.openSettings());
  $('#btnNext').addEventListener('click', () => step(1));
  $('#btnPrev').addEventListener('click', () => step(-1));
  $('#btnBlack').addEventListener('click', () => setOverlay('black'));
  $('#btnLogo').addEventListener('click', () => setOverlay('logo'));
  $('#btnClear').addEventListener('click', () => setOverlay('clear'));
  $$('#videoCtl button').forEach(b => b.addEventListener('click', () => bus.send({ t: 'video', cmd: b.dataset.v })));
  $('#stageSend').addEventListener('click', () => { app.stageMsg = $('#stageMsg').value.trim(); pushState(); });
  $('#stageMsg').addEventListener('keydown', (e) => { if (e.key === 'Enter') { app.stageMsg = e.target.value.trim(); pushState(); } });
  $('#stageClear').addEventListener('click', () => { app.stageMsg = ''; $('#stageMsg').value = ''; pushState(); });
  $('#monitor').addEventListener('load', () => setTimeout(pushState, 200));
  addEventListener('beforeunload', () => { savePlanNow(); });
  pushState();
  await renderStatus();

  if (!hymnCount() && !(await installedBibles()).length) S.openSetup();
  else backgroundRefresh();
  registerSW();
  // Prepare word search in the main Bible while the laptop is idle.
  setTimeout(async () => { const bs = await installedBibles(); const v = bs.find(b => b.id === app.settings.bibleDefault) || bs[0]; if (v) D2.warmVerseSearch(v.id); }, 3000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

// Fetch hymn corrections from the hymns site once a day, quietly.
async function backgroundRefresh() {
  const meta = await hymnMeta();
  if (!navigator.onLine || !meta || Date.now() - (meta.checked || 0) < 20 * 3600e3) return;
  try {
    const before = meta.updated;
    await downloadHymns(app.settings.hymnsApi);
    const after = (await hymnMeta()).updated;
    if (after !== before) toast('Hymn book updated from the hymns site (' + after + ').');
    await refreshSlides(); await renderStatus();
  } catch (e) { /* offline or the site is down: keep the saved copy */ }
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('A new version of GBM Present is ready.', { label: 'Restart now', run: () => location.reload() });
      });
    });
    navigator.serviceWorker.ready.then(renderStatus);
  }).catch(() => {});
}

start().catch(e => { console.error(e); document.body.prepend(el('div', { style: 'background:#e84118;color:#fff;padding:10px', text: 'GBM Present could not start: ' + e.message })); });

keepAwake();
