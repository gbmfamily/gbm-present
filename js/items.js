// Every kind of thing that can go in an order of service, and how each becomes slides.
import { db } from './db.js';
import { getHymn, hymnSlides, hymnTitle } from './hymns.js';
import { parseRef, getPack, bibleSlides, refLabel, versesFor, EN } from './bible.js';

export const TYPES = {
  hymn: { name: 'Hymn', icon: 'hymn' },
  bible: { name: 'Bible', icon: 'bible' },
  song: { name: 'Song', icon: 'song' },
  text: { name: 'Text', icon: 'text' },
  media: { name: 'Picture / video', icon: 'media' },
  announce: { name: 'Announcements', icon: 'announce' },
  countdown: { name: 'Countdown', icon: 'countdown' },
  cue: { name: 'Cue', icon: 'cue' },
  logo: { name: 'Logo', icon: 'logo' },
  blank: { name: 'Blank', icon: 'blank' },
};

const LABEL = /^\s*[\[(]?\s*(verse|v|chorus|refrain|bridge|pre[- ]?chorus|tag|ending|outro|intro|vamp|ègbè|egbe|ẹsẹ|ese|ẹ̀sẹ)\s*(\d+)?\s*[\])]?\s*:?\s*$/i;

// Lyrics: blank line between slides. A first line like "Verse 1", "Chorus" or "[Bridge]" names the slide.
// A slide that is only "Chorus" repeats the last chorus.
export function parseLyrics(text, repeatChorus = false) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/)
    .map(b => b.split('\n').map(l => l.trimEnd()).filter(l => l.trim()));
  const parts = [];
  let lastChorus = null, n = 0;
  for (const lines of blocks) {
    if (!lines.length) continue;
    const m = lines[0].match(LABEL);
    const word = m ? m[1].toLowerCase() : '';
    const kind = !m ? 'verse'
      : /^pre/.test(word) ? 'other'
      : /chorus|refrain|egbe|ègbè/.test(word) ? 'chorus'
      : /^(v|verse|ẹsẹ|ese|ẹ̀sẹ)$/.test(word) ? 'verse' : 'other';
    const body = m ? lines.slice(1) : lines;
    if (!body.length) { if (kind === 'chorus' && lastChorus) parts.push({ ...lastChorus, repeat: true }); continue; }
    let label;
    if (!m) { n++; label = 'Verse ' + n; }
    else if (kind === 'verse') { n = m[2] ? +m[2] : n + 1; label = 'Verse ' + n; }
    else label = lines[0].replace(/[\[\]():]/g, '').trim();
    const p = { label, lines: body, kind };
    if (kind === 'chorus') lastChorus = p;
    parts.push(p);
  }
  const chorus = parts.find(p => p.kind === 'chorus');
  if (!repeatChorus || !chorus) return parts;
  const out = [];
  parts.forEach((p, i) => {
    out.push(p);
    if (p.kind === 'verse' && parts.indexOf(chorus) < i && !['chorus'].includes(parts[i + 1]?.kind)) out.push({ ...chorus, repeat: true });
  });
  return out;
}

export async function itemTitle(it, settings) {
  switch (it.type) {
    case 'hymn': { const h = getHymn(it.number); return 'Hymn ' + it.number + (h ? ' · ' + hymnTitle(h, settings.hymnLead || 'yo') : ' (not saved yet)'); }
    case 'bible': {
      const ref = parseRef(it.ref); const p = ref && await getPack(it.version);
      if (!ref) return it.ref + ' (?)';
      const v = p ? versesFor(p, ref) : [];
      return (p ? refLabel(p, ref, v) : it.ref) + ' · ' + (it.version || '').toUpperCase() + (it.parallel ? ' + ' + it.parallel.toUpperCase() : '');
    }
    case 'song': { const s = await db.get('songs', it.songId); return s ? s.title + (s.no ? ' · S' + s.no : '') : 'Song (missing)'; }
    case 'text': return it.title || (it.body || '').split('\n')[0] || 'Text';
    case 'media': return it.name || 'Picture or video';
    case 'announce': return 'Announcements (' + (it.events || []).length + ')';
    case 'countdown': return 'Countdown · ' + (it.mode === 'until' ? 'until ' + it.until : it.minutes + ' min');
    case 'cue': return it.label || 'Cue';
    case 'logo': return 'Church logo';
    case 'blank': return 'Blank screen';
  }
  return it.type;
}

// Returns an array of slides for one plan item.
export async function itemSlides(it, settings) {
  const bg = it.bg || null;
  const tag = (arr) => arr.map(s => (bg ? { ...s, bg } : s));
  switch (it.type) {
    case 'hymn': {
      const h = getHymn(it.number);
      if (!h) return [];
      return tag(hymnSlides(h, { lang: it.lang || settings.hymnLang || 'both', lead: settings.hymnLead || 'yo', refrain: settings.hymnRefrain !== false }));
    }
    case 'bible': {
      const ref = parseRef(it.ref);
      const p = await getPack(it.version);
      if (!ref || !p) return [];
      const q = it.parallel ? await getPack(it.parallel) : null;
      return tag(bibleSlides([p, q], ref, { perSlide: it.perSlide || settings.versesPerSlide || 1, stack: settings.parallelStack }));
    }
    case 'song': {
      const s = await db.get('songs', it.songId);
      if (!s) return [];
      const parts = parseLyrics(s.lyrics, s.repeatChorus);
      const head = (s.no ? 'S' + s.no + ' · ' : '') + s.title;
      const out = parts.map(p => ({ kind: 'text', label: p.label, blocks: [{ lines: p.lines }], footer: settings.songFooter === false ? '' : head, kicker: settings.songFooter === false ? '' : head, sub: p.label }));
      const credit = [s.author, s.credit].filter(Boolean).join(' · ');
      if (credit) out.forEach(x => { x.credit = credit; });
      return tag(out);
    }
    case 'text': {
      const parts = String(it.body || '').replace(/\r/g, '').split(/\n\s*\n/).filter(x => x.trim());
      if (!parts.length) return tag([{ kind: 'text', label: it.title || 'Text', title: it.title, blocks: [] }]);
      return tag(parts.map((b, i) => ({ kind: 'text', label: (it.title || 'Text') + (parts.length > 1 ? ' ' + (i + 1) : ''), title: i === 0 || it.titleEvery ? it.title : '', blocks: [{ lines: b.split('\n') }], small: true })));
    }
    case 'media': return [{ kind: 'media', label: it.name || 'Media', mediaId: it.mediaId, mime: it.mime, fit: it.fit || 'contain', loop: !!it.loop, muted: !!it.muted }];
    case 'announce': return tag((it.events || []).map(e => ({ kind: 'announce', label: e.title, title: e.title, when: e.when, where: e.where, note: e.note, date: e.date })));
    case 'countdown': return [{ kind: 'countdown', label: it.label || 'Countdown', countdown: { mode: it.mode, minutes: it.minutes, until: it.until }, ...(bg ? { bg } : {}) }];
    case 'logo': return [{ kind: 'logo', label: 'Logo' }];
    case 'blank': return [{ kind: 'blank', label: 'Blank' }];
    case 'cue': return [];
  }
  return [];
}

// When a countdown slide goes live, fix its end time.
export function armCountdown(slide) {
  if (slide.kind !== 'countdown') return slide;
  const c = slide.countdown || {};
  let target;
  if (c.mode === 'until' && c.until) {
    const [h, m] = c.until.split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    target = d.getTime();
  } else target = Date.now() + (+c.minutes || 5) * 60000;
  return { ...slide, target };
}

export function slidePlainText(s) {
  if (!s) return '';
  if (s.kind === 'announce') return [s.title, s.when, s.where].filter(Boolean).join(' · ');
  if (s.kind === 'media') return s.label;
  if (s.kind === 'countdown') return s.label;
  if (s.kind === 'logo' || s.kind === 'blank') return s.label;
  const b = (s.blocks || [])[0];
  if (!b) return s.title || '';
  return b.verses ? b.verses.map(v => v.n + ' ' + v.text).join(' ') : (b.lines || []).join('\n');
}
export { EN };
