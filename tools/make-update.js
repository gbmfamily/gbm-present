#!/usr/bin/env node
/*
 * Makes a GBM Present update file (.gbmp) that the console (/admin/ → Updates) installs.
 *
 *   node tools/make-update.js --full --version 1.0.0 --title "The whole app"
 *   node tools/make-update.js --since v1.0.0 --version 1.0.1 --title "Bigger stage clock" --notes notes.md
 *
 * --full            every tracked file (first install, or a repair).
 * --since <ref>     only files changed since that git ref. Each file carries the blob it was based on,
 *                   so the console can spot edits made on GitHub since.
 * --requires <ver>  version that must be installed first. Defaults to the --since tag (v1.2.3 -> 1.2.3).
 * --notes <file|text>  plain-words notes shown before installing (Markdown).
 * --out <file>      default: dist/gbm-present-<version>.gbmp (full: dist/gbm-present-install-<version>.gbmp)
 *
 * Before making a release, set the same version in js/app.js (VERSION) and sw.js (VERSION),
 * so installed copies on the laptops update themselves. Node 18+ and git. No npm packages.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const FORMAT = 'gbm-present-update';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const root = path.resolve(__dirname, '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });

const version = opt('version');
if (!version || version === true || !/^\d+\.\d+\.\d+$/.test(version)) { console.error('Give --version MAJOR.MINOR.PATCH, e.g. --version 1.1.0'); process.exit(1); }
const full = !!opt('full', false);
const since = opt('since');
if (!full && (!since || since === true)) { console.error('Give --full or --since <git ref>'); process.exit(1); }

const appV = (fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').match(/VERSION = '([\d.]+)'/) || [])[1];
const swV = (fs.readFileSync(path.join(root, 'sw.js'), 'utf8').match(/gbm-present-([\d.]+)'/) || [])[1];
if (appV !== version || swV !== version) console.warn(`Warning: js/app.js says ${appV} and sw.js says ${swV}, but this update is ${version}. Laptops only refresh when sw.js changes.`);

const skip = (p) => p.startsWith('dist/') || p.startsWith('.git/') || p.startsWith('node_modules/') || p === 'site-version.json';
const TEXT = /\.(js|json|md|html|css|svg|txt|yml|yaml|xml|py|sh|gitignore|webmanifest)$|^(CNAME|README|LICENSE|\.gitignore|\.nojekyll)$/i;
const modeOf = (p) => { try { return git('ls-files', '-s', '--', p).split(' ')[0] || '100644'; } catch (e) { return '100644'; } };
function entry(p, base) {
  const buf = fs.readFileSync(path.join(root, p));
  const text = TEXT.test(path.basename(p)) && !buf.includes(0);
  if (text && buf.includes(13)) console.warn('Warning: ' + p + ' has CRLF line endings; the console compares exact bytes.');
  const e = text ? { content: buf.toString('utf8'), encoding: 'utf-8' } : { content: buf.toString('base64'), encoding: 'base64' };
  const m = modeOf(p); if (m === '100755') e.mode = m;
  if (base) e.base = base;
  return e;
}

if (git('status', '--porcelain', '--untracked-files=no').trim()) console.warn('Warning: uncommitted changes. The update is made from the files on disk; commit first so the next --since is right.');

const files = {}; const del = [];
if (full) {
  git('ls-files', '-z').split('\0').filter(Boolean).filter((p) => !skip(p)).forEach((p) => { files[p] = entry(p); });
} else {
  git('diff', '--name-status', '--no-renames', since, '--').trim().split('\n').filter(Boolean).forEach((line) => {
    const [st, p] = line.split('\t');
    if (skip(p)) return;
    if (st === 'D') { del.push(p); return; }
    let base; try { base = execFileSync('git', ['rev-parse', since + ':' + p], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { base = undefined; }
    files[p] = entry(p, base);
  });
}
let notes = opt('notes', '');
if (notes && notes !== true && fs.existsSync(notes)) notes = fs.readFileSync(notes, 'utf8');
let requires = opt('requires');
if ((!requires || requires === true) && !full) { const m = String(since).match(/^v?(\d+\.\d+\.\d+)$/); requires = m ? m[1] : undefined; }

const pkg = {
  format: FORMAT, version, full,
  title: opt('title', full ? 'The whole app' : 'Update ' + version),
  notes: notes === true ? '' : notes,
  created: new Date().toISOString(),
  requires: full ? undefined : (requires === true ? undefined : requires),
  files, delete: del
};
const out = opt('out', path.join(root, 'dist', full ? 'gbm-present-install-' + version + '.gbmp' : 'gbm-present-' + version + '.gbmp'));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(pkg));
console.log('Wrote ' + path.relative(process.cwd(), out) + ': ' + Object.keys(files).length + ' files, ' + del.length + ' removals' +
  (pkg.requires ? ', requires ' + pkg.requires : '') + ', ' + (fs.statSync(out).size / 1024 / 1024).toFixed(2) + ' MB');
