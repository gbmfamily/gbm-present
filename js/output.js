// Projector, stage, livestream and preview windows. They only show what the control screen sends.
import { keepAwake } from './awake.js';
import { bus } from './bus.js';
import { renderSlide, fmtCountdown } from './render.js';
import { slidePlainText } from './items.js';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') || 'main';
const scr = document.getElementById('screen');
const stage = document.getElementById('stage');
const fsBtn = document.getElementById('fs');
document.body.className = 'out out-' + mode;
document.title = 'GBM Present · ' + ({ main: 'Projector', stage: 'Stage', lower: 'Livestream', preview: 'Preview' }[mode] || mode);

let state = null, lastKey = '', video = null;
const SAMPLE = { kind: 'text', label: 'Verse 1', footer: 'Hymn 1 · Verse 1', blocks: [
  { lang: 'yo', lines: ['Ẹ fi iyin fun Jesu,', 'Olurapada wa;', 'Ẹyin ẹda, ẹ yin I,', 'Ẹ kede ifẹ Rẹ'] },
  { lang: 'en', lines: ['Praise Him! Praise Him!', 'Jesus, our blessed Redeemer!', 'Sing, O earth,', 'His wonderful love proclaim!'] }] };
const sample = params.has('sample');

function layoutPreview() {
  if (mode !== 'preview') return;
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  scr.style.transform = `scale(${s})`;
}

async function draw(force) {
  if (!state) return;
  if (mode === 'stage') return drawStage();
  const key = JSON.stringify([state.slide, state.overlay, state.theme, state.itemBg, state.logoId, state.lowerBg, mode === 'preview' ? 0 : innerWidth, innerHeight]);
  if (!force && key === lastKey) return;
  lastKey = key;
  const v = await renderSlide(scr, state, { mode, lowerBg: state.lowerBg });
  video = v && v.tagName === 'VIDEO' ? v : null;
}

function drawStage() {
  stage.hidden = false; scr.hidden = true;
  const s = state.slide;
  const ov = state.overlay;
  document.getElementById('stLabel').textContent = (ov === 'black' ? 'BLACK SCREEN · ' : ov === 'logo' ? 'LOGO · ' : ov === 'clear' ? 'WORDS HIDDEN · ' : '') + (state.liveLabel || '');
  const now = document.getElementById('stNow');
  clearInterval(drawStage.t);
  if (s && s.kind === 'countdown') {
    const tick = () => { now.textContent = (s.label ? s.label + '\n' : '') + fmtCountdown((s.target || 0) - Date.now()); };
    tick(); drawStage.t = setInterval(tick, 250);
  } else now.textContent = slidePlainText(s);
  document.getElementById('stNext').textContent = state.nextText || '';
  const msg = document.getElementById('stMsg');
  msg.hidden = !state.stageMsg; msg.textContent = state.stageMsg || '';
  fitStage();
}

function fitStage() {
  const now = document.getElementById('stNow');
  let size = 9; now.style.fontSize = size + 'vh';
  while (size > 2 && now.scrollHeight > now.clientHeight + 2) { size -= 0.5; now.style.fontSize = size + 'vh'; }
}

function clock() {
  const d = new Date();
  document.getElementById('stClock').textContent = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (state && state.startedAt) {
    const m = Math.floor((Date.now() - state.startedAt) / 60000);
    document.getElementById('stTimer').textContent = Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
  }
}

bus.on(async (m) => {
  if (m.t === 'state') { state = sample ? { ...m.state, slide: SAMPLE, overlay: 'none', itemBg: null } : m.state; draw(); }
  else if (m.t === 'video' && video) {
    if (m.cmd === 'play') video.play().catch(() => {});
    else if (m.cmd === 'pause') video.pause();
    else if (m.cmd === 'restart') { video.currentTime = 0; video.play().catch(() => {}); }
  } else if (m.t === 'ping') bus.send({ t: 'hello', mode });
  else if (m.t === 'close' && m.mode === mode && mode !== 'preview') window.close();
});

// Arrow keys pressed while this window has focus still work the slides.
addEventListener('keydown', (e) => {
  if (mode === 'preview') return;
  const k = e.key;
  if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', ' ', 'PageUp', 'PageDown', 'b', 'B', 'l', 'L', 'c', 'C', 'Home', 'End'].includes(k) || /^[1-9]$/.test(k)) {
    e.preventDefault(); bus.send({ t: 'key', key: k });
  }
});

// Full screen: the browser only allows it after a click in this window (or F11).
function goFull() { document.documentElement.requestFullscreen().catch(() => {}); }
if (mode === 'main' || mode === 'stage') {
  const upd = () => { fsBtn.hidden = !!document.fullscreenElement || (innerHeight >= window.screen.height - 2 && innerWidth >= window.screen.width - 2); };
  fsBtn.addEventListener('click', goFull);
  document.addEventListener('dblclick', () => (document.fullscreenElement ? document.exitFullscreen() : goFull()));
  document.addEventListener('fullscreenchange', upd);
  addEventListener('resize', upd);
  setTimeout(upd, 300);
  goFull();
  document.body.style.cursor = 'none';
  let t; addEventListener('mousemove', () => { document.body.style.cursor = ''; clearTimeout(t); t = setTimeout(() => (document.body.style.cursor = 'none'), 2000); });
}

let rt; addEventListener('resize', () => { layoutPreview(); clearTimeout(rt); rt = setTimeout(() => draw(true), 120); });
layoutPreview();
if (mode === 'stage') { clock(); setInterval(clock, 1000); }
addEventListener('beforeunload', () => bus.send({ t: 'bye', mode }));
bus.send({ t: 'hello', mode });

keepAwake();
