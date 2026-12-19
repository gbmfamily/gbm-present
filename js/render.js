// Draws one slide into a box. Used by every output window (projector, stage, livestream, preview)
// and by the slide pictures on the control screen.
import { db } from './db.js';

const urlCache = new Map();
export async function mediaUrl(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const m = await db.get('media', id);
  if (!m) return null;
  const u = URL.createObjectURL(m.blob);
  urlCache.set(id, u);
  return u;
}

export const FONTS = {
  'Inter': "'Inter', 'Segoe UI', Arial, sans-serif",
  'Barlow Condensed': "'Barlow Condensed', 'Arial Narrow', sans-serif",
  'Literata': "'Literata', Georgia, serif",
};

// Built-in backgrounds, all drawn with CSS so they cost nothing and work offline.
export const BACKGROUNDS = {
  navy: 'Church navy',
  royal: 'Royal blue',
  dawn: 'Dawn (warm)',
  wine: 'Deep red',
  charcoal: 'Charcoal',
  black: 'Plain black',
};

export const DEFAULT_THEME = {
  bg: 'navy', color: '#0d1b2a', imageId: null, dim: 0.5, font: 'Inter', textColor: '#ffffff',
  scale: 1, align: 'center', shadow: true, footer: true, bold: true, logoBug: true,
};

// Make the text as large as fits the box.
export function fit(box, inner, maxPx, minPx = 10) {
  const cs = getComputedStyle(box);
  const H = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const W = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const fits = () => inner.scrollHeight <= H + 1 && inner.scrollWidth <= W + 1;
  let lo = minPx, hi = Math.max(minPx, maxPx), best = lo;
  for (let i = 0; i < 14 && lo <= hi; i++) {
    const mid = Math.floor((lo + hi) / 2);
    inner.style.fontSize = mid + 'px';
    if (fits()) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  inner.style.fontSize = best + 'px';
  return best;
}

const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function appendLines(p, text) {
  String(text).split('\n').forEach((t, i) => { if (i) p.append(document.createElement('br')); p.append(t); });
}

function blockEl(b) {
  const d = mk('div', 'blk' + (b.lang ? ' lang-' + b.lang : ''));
  if (b.head) d.append(mk('div', 'bhead', b.head));
  if (b.verses) {
    for (const v of b.verses) {
      const p = mk('p');
      if (b.verses.length > 1 || b.showNums) { p.append(mk('sup', null, v.n), ' '); }
      appendLines(p, v.text);
      d.append(p);
    }
  } else for (const line of b.lines || []) { const p = mk('p'); appendLines(p, line); d.append(p); }
  return d;
}

export function fmtCountdown(ms) {
  ms = Math.max(0, ms);
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}

async function paintBackground(root, state, theme, mode) {
  const bg = mk('div', 'bg');
  const slide = state.slide;
  const overlay = state.overlay || 'none';
  const img = (slide && slide.bg) || state.itemBg || (theme.bg === 'image' ? theme.imageId : null);
  if (mode === 'lower') bg.classList.add('lb-' + (state.lowerBg || 'green'));
  else if (overlay === 'black') bg.classList.add('bg-black');
  else if (overlay === 'logo') bg.classList.add('bg-' + (theme.bg in BACKGROUNDS ? theme.bg : 'navy'), 'logo-bg');
  else if (img) {
    const u = await mediaUrl(img);
    if (u) { bg.style.backgroundImage = `url("${u}")`; bg.classList.add('img'); }
    const dim = mk('div', 'dim'); dim.style.opacity = theme.dim; bg.append(dim);
  } else if (theme.bg === 'color') bg.style.background = theme.color;
  else bg.classList.add('bg-' + (theme.bg in BACKGROUNDS ? theme.bg : 'navy'));
  root.append(bg);
}

// state: { slide, overlay: 'none'|'black'|'logo'|'clear', theme, logoId, itemBg, lowerBg }
// opts.mode: main | preview | stage | lower | thumb
export async function renderSlide(root, state, opts = {}) {
  const theme = Object.assign({}, DEFAULT_THEME, state.theme || {});
  const mode = opts.mode || 'main';
  const slide = state.slide;
  const overlay = state.overlay || 'none';
  clearInterval(root._tick);
  root.innerHTML = '';
  root.className = 'screen mode-' + mode;
  // 1u = 1% of this screen's height, so the layout is the same on a projector and in a small picture.
  root.style.setProperty('--u', ((root.clientHeight || innerHeight) / 100) + 'px');
  root.style.setProperty('--text', theme.textColor);
  root.style.setProperty('--font', FONTS[theme.font] || FONTS.Inter);
  root.style.setProperty('--weight', theme.bold ? 700 : 500);
  root.style.setProperty('--align', theme.align);
  root.classList.toggle('shadow', !!theme.shadow);
  const lower = mode === 'lower';

  await paintBackground(root, state, theme, mode);
  if (overlay === 'black') return;
  if (overlay === 'logo' || (slide && slide.kind === 'logo')) {
    if (lower) return;
    const ring = mk('div', 'logo-ring');
    const img = mk('img', 'logo'); img.alt = '';
    img.src = (await mediaUrl(state.logoId)) || (opts.base || '') + 'icons/logo.jpg';
    ring.append(img); root.append(ring);
    root.append(mk('div', 'logo-name', 'Grace Bible Mission'));
    return;
  }
  if (!slide || overlay === 'clear' || slide.kind === 'blank') return;

  if (slide.kind === 'media') {
    if (lower) return;
    const u = await mediaUrl(slide.mediaId);
    if (!u) return;
    let m;
    if ((slide.mime || '').startsWith('video')) {
      m = mk('video');
      m.src = u; m.loop = !!slide.loop; m.muted = mode !== 'main' || !!slide.muted; m.playsInline = true;
      if (mode === 'main' || mode === 'preview') m.autoplay = true; else m.preload = 'metadata';
    } else { m = mk('img'); m.src = u; m.alt = ''; }
    m.className = 'media fit-' + (slide.fit || 'contain');
    root.append(m);
    return m;
  }

  const wrap = mk('div', 'wrap kind-' + slide.kind);
  root.append(wrap);

  // Small heading at the top: "Hymn 155 · Verse 2 of 4", "John 3:16 · KJV", song title.
  if (!lower && theme.footer && (slide.kicker || slide.sub) && slide.kind !== 'announce' && slide.kind !== 'countdown') {
    const h = mk('div', 'head');
    if (slide.kicker) h.append(mk('span', 'kicker', slide.kicker));
    if (slide.sub) h.append(mk('span', 'sub', slide.sub));
    wrap.append(h);
  }

  const box = mk('div', 'box'), inner = mk('div', 'inner');
  box.append(inner); wrap.append(box);

  if (slide.kind === 'countdown') {
    inner.append(mk('div', 'cd-label', slide.label || ''));
    const num = mk('div', 'cd-num');
    inner.append(num);
    const tick = () => { num.textContent = fmtCountdown((slide.target || Date.now() + ((slide.countdown && slide.countdown.minutes) || 5) * 60000) - Date.now()); };
    tick();
    if (mode !== 'thumb') root._tick = setInterval(tick, 250);
  } else if (slide.kind === 'announce') {
    const card = mk('div', 'an');
    if (slide.date) {
      const d = new Date(slide.date);
      const cal = mk('div', 'an-date');
      cal.append(mk('span', 'an-mon', d.toLocaleDateString('en-GB', { month: 'short' })), mk('span', 'an-day', String(d.getDate())), mk('span', 'an-wd', d.toLocaleDateString('en-GB', { weekday: 'short' })));
      card.append(cal);
    }
    const body = mk('div', 'an-body');
    body.append(mk('div', 'an-title', slide.title || ''));
    for (const line of [slide.when, slide.where, slide.note].filter(Boolean)) { const p = mk('p', 'an-line'); appendLines(p, line); body.append(p); }
    card.append(body);
    inner.append(card);
  } else {
    if (slide.title) inner.append(mk('div', 'title', slide.title));
    const blocks = slide.blocks || [];
    const cols = mk('div', 'cols n' + blocks.length + (slide.stack ? ' stack' : ''));
    for (const b of blocks) cols.append(blockEl(b));
    inner.append(cols);
  }

  if (lower) {
    if (slide.kicker) { const f = mk('div', 'tag', slide.kicker + (slide.sub && slide.kind === 'bible' ? ' · ' + slide.sub : '')); wrap.prepend(f); }
  } else {
    const foot = mk('div', 'foot');
    foot.append(mk('span', 'credit', theme.footer && slide.credit ? slide.credit : ''));
    if (theme.logoBug && slide.kind !== 'countdown') {
      const bug = mk('img', 'bug'); bug.alt = '';
      bug.src = (await mediaUrl(state.logoId)) || (opts.base || '') + 'icons/logo.jpg';
      foot.append(bug);
    }
    wrap.append(foot);
  }

  if (document.fonts) await document.fonts.ready;
  const h = box.clientHeight || root.clientHeight;
  const base = lower ? h * 0.36 : slide.kind === 'countdown' ? h * 0.3 : h * 0.15;
  const scale = theme.scale || 1;
  const px = fit(box, inner, Math.round(base * Math.max(scale, 1)), 6);
  if (scale < 1) inner.style.fontSize = Math.max(6, Math.round(px * scale)) + 'px';
  return null;
}
