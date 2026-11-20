#!/usr/bin/env node
/* Builds chat-server/knowledge.json: the ONLY information the AI chat assistant may answer from.
   It is extracted from the published pages, so the assistant can never say anything the website doesn't.
   Run after any content change (build-pages.js runs it for you):
     node tools/build-chat-knowledge.js           rebuild
     node tools/build-chat-knowledge.js --check   exit 1 if knowledge.json is out of date with the pages */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'chat-server', 'knowledge.json');
const SKIP_DIRS = ['.git', '.lpb', '.vscode', 'node_modules', 'tools', 'partials', 'chat-server', 'assets'];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name === 'index.html') out.push(p);
  }
  return out.sort();
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rarr: '→', larr: '←', times: '×', minus: '−', mdash: '—', ndash: '–', hellip: '…', copy: '©', deg: '°' };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] !== undefined ? ENTITIES[e.toLowerCase()] : m;
  });
}

/* Turn a page's <main> into plain text, split into sections keyed by their #id anchor. */
function extractPage(html, url) {
  const title = decode((html.match(/<title>([\s\S]*?)<\/title>/i) || [, ''])[1]).trim();
  let main = (html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) || [, ''])[1];
  main = main
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|noscript|form|select)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<nav class="breadcrumb"[\s\S]*?<\/nav>/gi, '')
    // resource cards repeat content that has its own page; the resource list is added separately
    .replace(/<a class="res-card"[\s\S]*?<\/a>/gi, '')
    // the health-score demo card shows example states, not facts about a motor
    .replace(/<div class="health-card" data-health>[\s\S]*?Example states for illustration\.<\/p>\s*<\/div>/gi, '')
    .replace(/<div class="marquee-strip"[\s\S]*?<\/div>\s*<\/div>/gi, '');

  const sections = [];
  let current = { id: '', text: '' };
  const parts = main.split(/(<section\b[^>]*>)/i);
  for (const part of parts) {
    const open = part.match(/^<section\b[^>]*\bid="([^"]+)"/i);
    if (/^<section\b/i.test(part)) {
      if (current.text.trim()) sections.push(current);
      current = { id: open ? open[1] : '', text: '' };
      continue;
    }
    current.text += part;
  }
  if (current.text.trim()) sections.push(current);

  return {
    url, title,
    sections: sections.map((s) => ({ url: s.id ? `${url}#${s.id}` : url, text: toText(s.text) })).filter((s) => s.text)
  };
}

function toText(html) {
  return decode(html
    .replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, t) => `\n${'#'.repeat(Number(n) + 1)} ${t.replace(/<[^>]+>/g, '')}\n`)
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(td|th)\b[^>]*>/gi, ' | ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<(dt)\b[^>]*>/gi, '\n')
    .replace(/<\/dt>/gi, ': ')
    .replace(/<a\b[^>]*href="(\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '$2')
    .replace(/<\/(p|div|ul|ol|h\d|tr|table|dl|details|summary|span class="tag[^"]*")>/gi, '\n')
    .replace(/<summary\b[^>]*>/gi, '\nQ: ')
    .replace(/<div class="faq-a"[^>]*>/gi, '\nA: ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean)
    .join('\n');
}

/* ROI calculators are rendered by JavaScript, so their wording comes from roi.js. */
function roiSection() {
  const { INDUSTRIES } = require('../assets/js/roi.js');
  const lines = ['## Industry ROI calculators',
    'Each industry has its own ROI calculator page, listed at /roi-calculator/ and in the ROI Calculator menu. Each industry page has a "Calculate Your ROI" button that opens it. Every value is entered by the visitor; example values are pre-filled for illustration only.',
    'Shared results: Estimated annual savings = potential annual losses × the share the visitor estimates early warning could avoid. Net annual benefit = estimated annual savings − annual SignaTE investment. Payback period = annual SignaTE investment ÷ estimated annual savings × 12 months. ROI = net annual benefit ÷ annual SignaTE investment × 100.',
    'The "Annual SignaTE investment" field is an example placeholder only, not SignaTE pricing; visitors replace it with their quotation.',
    'The calculator does not use industry benchmarks, customer results or SignaTE pricing. It does not include energy savings, avoided secondary damage or reduced spares, so the result may be conservative.',
    'Currencies: USD, INR, EUR, GBP.'];
  for (const [slug, cfg] of Object.entries(INDUSTRIES)) {
    lines.push(`- ${cfg.name} ROI Calculator (/roi-calculator/${slug}/): potential annual losses = ${cfg.formula}.`);
  }
  return { url: '/roi-calculator/', title: 'ROI calculators', sections: [{ url: '/roi-calculator/', text: lines.join('\n') }] };
}

/* The keyword assistant's approved answers (assets/js/chatbot.js) are also website content. */
function chatbotSection() {
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/chatbot.js'), 'utf8');
  const start = src.indexOf('var HEALTH_CHECK');
  const end = src.indexOf('var QUICK');
  if (start < 0 || end < 0) throw new Error('chatbot.js: could not find the KB block');
  const { KB } = vm.runInNewContext(src.slice(start, end) + ';({ KB: KB })', { encodeURIComponent });
  const sections = KB.map((e) => {
    const href = (e.l && e.l[0] && e.l[0].href) || '/';
    const url = href.startsWith('/?') ? '/' + href.slice(href.indexOf('#')) : href;
    return { url: url.startsWith('/') ? url : '/', text: toText(e.a) };
  });
  return { url: '/', title: 'Approved assistant answers', sections };
}

function footerSection() {
  const html = fs.readFileSync(path.join(ROOT, 'partials/footer.html'), 'utf8');
  const brand = toText((html.match(/<div class="footer-brand">([\s\S]*?)<div class="footer-contact-block">/) || [, ''])[1]);
  const copy = toText((html.match(/<div class="footer-bottom">\s*<p>([\s\S]*?)<\/p>/) || [, ''])[1]);
  const email = (html.match(/mailto:([^"]+)"/) || [, ''])[1];
  return { url: '/', title: 'Company and contact', sections: [{ url: '/#contact', text: [brand, copy, `Contact email: ${email}`].join('\n') }] };
}

function resourceList() {
  const resources = require('./content/resources.js');
  const dirs = { 'blog': 'blogs', 'white-paper': 'white-papers', 'benchmark': 'benchmark-reports' };
  const label = { 'blog': 'Blog', 'white-paper': 'White paper (request a copy by email through the form on its page)', 'benchmark': 'Benchmark report (in preparation; register interest on its page)' };
  const lines = ['## All published resources'];
  for (const r of resources) lines.push(`- ${label[r.type]}: "${r.title}" (/resources/${dirs[r.type]}/${r.slug}/): ${r.description}`);
  return { url: '/resources/', title: 'Resource list', sections: [{ url: '/resources/', text: lines.join('\n') }] };
}

function build() {
  const pages = walk(ROOT).map((file) => {
    const rel = '/' + path.relative(ROOT, path.dirname(file)).split(path.sep).join('/');
    return extractPage(fs.readFileSync(file, 'utf8'), rel === '/' ? '/' : rel + '/');
  });
  const all = pages.concat([footerSection(), resourceList(), roiSection(), chatbotSection()]);

  // drop lines repeated across pages (install steps, CTAs) so each fact appears once
  const seen = new Set();
  for (const p of all) {
    for (const s of p.sections) {
      s.text = s.text.split('\n').filter((l) => {
        if (l.length < 40 || l.startsWith('#')) return true;
        if (seen.has(l)) return false;
        seen.add(l);
        return true;
      }).join('\n');
      // a section left with only headings carries no facts
      if (s.text.split('\n').every((l) => l.startsWith('#') || l.length < 40)) s.text = '';
    }
    p.sections = p.sections.filter((s) => s.text);
  }

  const doc = all.filter((p) => p.sections.length).map((p) =>
    `=== PAGE: ${p.title} ===\n` + p.sections.map((s) => `[source: ${s.url}]\n${s.text}`).join('\n\n')).join('\n\n');
  const urls = [...new Set(all.flatMap((p) => p.sections.map((s) => s.url)).concat(pages.map((p) => p.url)))].sort();
  const titles = Object.fromEntries(pages.map((p) => [p.url, p.title.replace(/\s*\|\s*SignaTE.*$/i, '').replace(/^SignaTE\s*\|\s*/i, '') || 'SignaTE']));
  return { generatedFrom: 'tools/build-chat-knowledge.js — do not edit by hand', urls, titles, text: doc };
}

if (require.main === module) {
  const next = JSON.stringify(build(), null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== next) { console.log('chat-server/knowledge.json is out of date. Run: node tools/build-chat-knowledge.js'); process.exit(1); }
    console.log('chat knowledge up to date');
  } else {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, next);
    const k = JSON.parse(next);
    console.log(`chat knowledge: ${k.urls.length} source URLs, ${k.text.length} characters (~${Math.round(k.text.length / 4)} tokens)`);
  }
}

module.exports = { build };
