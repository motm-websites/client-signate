#!/usr/bin/env node
/* Checks every internal link, image and anchor in the site's HTML (plus links in assets/js).
   Usage: node tools/check-links.js   (exits 1 if anything is broken) */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

function walk(dir, out = []) {
  let entries;
  // a folder Windows is still deleting (e.g. a just-hidden resource type) cannot be read; skip it
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { if (err.code === 'EPERM' || err.code === 'ENOENT') return out; throw err; }
  for (const e of entries) {
    if (['.git', '.shots', 'node_modules', 'tools', '.vscode', 'partials', '.lpb'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

const pages = walk(ROOT);
const ids = new Map(pages.map((p) => [p, new Set([...fs.readFileSync(p, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
const problems = [];

function resolve(fromFile, url) {
  const [pathPart, hash] = url.split('#');
  const clean = pathPart.split('?')[0];
  let target;
  if (clean === '') target = fromFile;
  else if (clean.startsWith('/')) target = path.join(ROOT, clean);
  else target = path.join(path.dirname(fromFile), clean);
  if (clean.endsWith('/') || clean === '/') target = path.join(target, 'index.html');
  return { target, hash };
}

function check(fromFile, url, label) {
  if (/^(https?:|mailto:|tel:|data:|javascript:)/.test(url)) return;
  const { target, hash } = resolve(fromFile, url);
  if (!fs.existsSync(target)) { problems.push(`${label}: missing ${url}`); return; }
  if (hash && target.endsWith('.html') && !(ids.get(target) || new Set()).has(hash)) problems.push(`${label}: no #${hash} in ${url}`);
}

for (const p of pages) {
  const html = fs.readFileSync(p, 'utf8');
  const rel = path.relative(ROOT, p);
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) check(p, m[1], rel);
  for (const m of html.matchAll(/url\('([^']+)'\)/g)) check(p, m[1], rel + ' (css url)');
}
for (const f of ['assets/js/chatbot.js', 'assets/js/roi.js']) {
  const js = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of js.matchAll(/'(\/(?:industries|resources|platform|roi-calculator)[^'#?]*\/)(#[a-z-]+)?'/g)) check(path.join(ROOT, 'index.html'), m[1] + (m[2] || ''), f);
}
const css = fs.readFileSync(path.join(ROOT, 'assets/css/site.css'), 'utf8');
for (const m of css.matchAll(/url\('(\/[^']+)'\)/g)) check(path.join(ROOT, 'index.html'), m[1], 'site.css');

console.log(`${pages.length} pages checked`);
if (problems.length) { console.log([...new Set(problems)].join('\n')); process.exit(1); }
console.log('all links ok');
