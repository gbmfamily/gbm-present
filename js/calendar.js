// Announcements from the church calendar feed on gbmfamily.org (the same feed people add to their phones).
export const ASSEMBLIES = [
  ['', 'National programmes'], ['agunbelewo', 'Agunbelewo'], ['ayekale', 'Ayekale'], ['bethel', 'Bethel'], ['ibadan', 'Ibadan'],
  ['ilesa', 'Ilesa'], ['iludun', 'Iludun'], ['ilupeju', 'Ilupeju'], ['oba', 'Oba'], ['ogo-oluwa', 'Ogo Oluwa'], ['oke-ila', 'Oke Ila'],
  ['oke-oniti', 'Oke-Oniti'], ['olude', 'Olude'], ['owode-ede', 'Owode Ede'], ['solution', 'Solution'],
];
export const feedUrl = (slug) => 'https://gbmfamily.org/calendar/' + (slug || 'gbm') + '.ics';

function unfold(text) { return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, ''); }
function unescape(v) { return v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1'); }
function parseDate(v, params) {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return null;
  if (!m[4]) return { date: new Date(+m[1], m[2] - 1, +m[3]), allDay: true };
  if (m[7]) return { date: new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])), allDay: false };
  return { date: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]), allDay: false };
}

export function parseIcs(text) {
  const events = [];
  let cur = null;
  for (const line of unfold(text).split('\n')) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur && cur.start) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const [name, ...params] = line.slice(0, i).split(';');
    const val = line.slice(i + 1);
    if (name === 'SUMMARY') cur.title = unescape(val);
    else if (name === 'LOCATION') cur.where = unescape(val);
    else if (name === 'DESCRIPTION') cur.desc = unescape(val);
    else if (name === 'DTSTART') cur.start = parseDate(val, params);
    else if (name === 'DTEND') cur.end = parseDate(val, params);
  }
  return events.sort((a, b) => a.start.date - b.start.date);
}

const dfmt = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
const tfmt = (d) => d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '').replace(' ', '');

export function whenText(e) {
  const s = e.start.date;
  let end = e.end ? e.end.date : null;
  if (end && e.end.allDay) end = new Date(end.getTime() - 864e5);   // DTEND of an all-day event is the next day
  let t = dfmt(s);
  if (end && end.toDateString() !== s.toDateString()) {
    const sameMonth = end.getMonth() === s.getMonth() && end.getFullYear() === s.getFullYear();
    const wd = (d) => d.toLocaleDateString('en-GB', { weekday: 'short' }) + ' ' + d.getDate();
    t = sameMonth ? wd(s) + ' – ' + wd(end) + ' ' + end.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : dfmt(s) + ' – ' + dfmt(end);
  }
  if (!e.start.allDay) t += ', ' + tfmt(s);
  return t;
}

export async function upcoming(slug, days = 60) {
  const r = await fetch(feedUrl(slug), { cache: 'no-cache' });
  if (!r.ok) throw new Error('The church calendar answered ' + r.status);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const until = now.getTime() + days * 864e5;
  return parseIcs(await r.text()).filter(e => (e.end ? e.end.date : e.start.date) >= now && e.start.date.getTime() <= until)
    .map(e => ({ title: e.title || 'Programme', when: whenText(e), where: e.where || '', note: '', date: e.start.date.toISOString() }));
}
