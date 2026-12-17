#!/usr/bin/env node
/* Indexer phase 1: turn the published site pages + client documents into chunks (no embeddings).
   Rules: chatbot/indexer/CHUNKING.md. Settings: chatbot/config/indexer.json.
     node chatbot/indexer/chunk.js     writes chatbot/data/chunks.json and chunks-report.md
   Reads only published index.html files of the site (read-only) and chatbot/content/client/. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { normalize } = require('../lib/normalize');

const CHATBOT = path.join(__dirname, '..');
const CFG = JSON.parse(fs.readFileSync(path.join(CHATBOT, 'config', 'indexer.json'), 'utf8'));
const ROOT = path.resolve(CHATBOT, CFG.site_root);
const C = CFG.chunk;
const OUT = path.join(CHATBOT, CFG.output);
const REPORT = path.join(CHATBOT, CFG.report);
const CLIENT_DIR = path.join(CHATBOT, CFG.client_folder);

/* ---------- text helpers ---------- */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rarr: '→', larr: '←', times: '×', minus: '−', mdash: '—', ndash: '–', hellip: '…', copy: '©', deg: '°', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', bull: '•' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  const v = ENTITIES[e.toLowerCase()];
  return v === undefined ? m : v;
});
const norm = (s) => normalize(s).replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (html) => norm(decode(html.replace(/<[^>]+>/g, ' ')));
const words = (s) => (s.match(/\S+/g) || []).length;
// shortcut: chars/4 approximates Granite's tokenizer; measure real counts via Ollama in phase 2
const tokens = (s) => Math.ceil(s.length / 4);
const H = '\u0001'; // heading marker inside the line stream

/* HTML fragment -> lines; headings become {h: level}. */
function toLines(html) {
  const t = html
    .replace(/<table\b[\s\S]*?<\/table>/gi, (tb) => '\n' + tableLines(tb).join('\n') + '\n')
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, x) => `\n${H}${n}${inline(x)}\n`)
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<dt\b[^>]*>/gi, '\n').replace(/<\/dt>/gi, ': ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|ul|ol|li|tr|dl|dd|blockquote|figure|figcaption|details|summary|article|aside|header|section)\b[^>]*>/gi, '\n')
    .replace(/<span class="section-label"[^>]*>([\s\S]*?)<\/span>/gi, (m, x) => `\n${H}1${inline(x)}\n`)
    .replace(/<span class="(hero-badge|tag|page-hero-kicker|cd-label)[^"]*"[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  // stripping an inline tag (e.g. a link) can leave "Policy ." -> remove the space before punctuation
  return decode(t).split('\n').map((l) => norm(l).replace(/ ([.,;:!?])(?=\s|$)/g, '$1')).filter((l) => l && l !== '-').map((l) =>
    l[0] === H ? { h: Number(l[1]), text: l.slice(2) } : { h: 0, text: l });
}

/* A table row becomes "Header: value; Header: value" (or "a | b" without a header row). */
function tableLines(tb) {
  const rows = (tb.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).map((r) => ({
    th: /<th\b/i.test(r), cells: (r.match(/<t[hd]\b[^>]*>[\s\S]*?<\/t[hd]>/gi) || []).map(inline)
  }));
  if (!rows.length) return [];
  const head = rows[0].th ? rows[0].cells : null;
  return (head ? rows.slice(1) : rows).map((r) =>
    head ? r.cells.map((c, i) => (head[i] ? `${head[i]}: ${c}` : c)).join('; ') : r.cells.join(' | '));
}

/* ---------- dropped-text log ---------- */
const dropped = {}; // reason -> Map(text -> count)
function drop(reason, text) {
  text = norm(text);
  if (!text) return;
  const m = dropped[reason] || (dropped[reason] = new Map());
  m.set(text, (m.get(text) || 0) + 1);
}
/* Remove matches of re from html, logging their visible text under reason. */
function cut(html, re, reason) {
  return html.replace(re, (m) => { if (reason) drop(reason, toLines(m).map((l) => l.text).join(' / ')); return '\n'; });
}

/* ---------- site pages ---------- */
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (CFG.skip_dirs.includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name === 'index.html') out.push(p);
  }
  return out;
}
const pageUrl = (file) => {
  const rel = path.relative(ROOT, path.dirname(file)).split(path.sep).join('/');
  return rel ? `/${rel}/` : '/';
};
const pageType = (url) => url.startsWith('/resources/blogs/') && url !== '/resources/blogs/' ? 'blog'
  : url.startsWith('/industries/') && url !== '/industries/' ? 'industry'
  : url.startsWith('/roi-calculator/') ? 'roi' : 'product';

function mainOf(html) {
  const m = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  return m ? m[1] : null;
}
function cleanMain(main) {
  main = main.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg|noscript|template)\b[\s\S]*?<\/\1>/gi, '');
  // keep the form's privacy note (moved after the form) before the form itself is dropped
  main = main.replace(/<form\b[\s\S]*?<\/form>/gi, (f) => f + (f.match(/<p class="form-privacy">[\s\S]*?<\/p>/gi) || []).join(''));
  main = main.replace(/(<form\b[\s\S]*?)<p class="form-privacy">[\s\S]*?<\/p>([\s\S]*?<\/form>)/gi, '$1$2');
  main = cut(main, /<(form|select)\b[\s\S]*?<\/\1>/gi, 'form / filter controls');
  // stat and spec blocks: join value and label into one line
  main = main.replace(/<div class="stat-val">([\s\S]*?)<\/div>\s*<p>([\s\S]*?)<\/p>/gi, (m, v, l) => `<p>${esc(inline(v))} ${esc(inline(l))}</p>`);
  main = main.replace(/<div class="spec-val">([\s\S]*?)<\/div>\s*<div class="spec-label">([\s\S]*?)<\/div>/gi, (m, v, l) => `<p>${esc(inline(l))}: ${esc(inline(v))}</p>`);
  main = cut(main, /<div class="score-label">[\s\S]*?<\/div>/gi, 'score graphic (example value)');
  main = cut(main, /<div class="tab-list"[\s\S]*?<\/div>/gi, 'tab labels');
  main = cut(main, /<div class="(step-num|problem-num)">[\s\S]*?<\/div>/gi, 'step numbers');
  for (const sent of CFG.drop_sentences || []) {
    if (main.includes(sent)) { drop('sentences referring to removed elements', sent); main = main.split(sent).join(''); }
  }
  main = cut(main, /<nav class="breadcrumb"[\s\S]*?<\/nav>/gi, 'breadcrumb');
  main = cut(main, /<div class="marquee-strip"[\s\S]*?<\/div>\s*<\/div>/gi, 'marquee strip (decorative)');
  main = cut(main, /<div class="health-card" data-health>[\s\S]*?Example states for illustration\.<\/p>\s*<\/div>/gi, 'health-card demo (example states, not facts)');
  main = cut(main, /<a\b[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi, 'buttons / CTA links');
  main = cut(main, /<(a|span)\b[^>]*class="link-arrow"[^>]*>[\s\S]*?<\/\1>/gi, 'arrow links ("Read More", "All capabilities")');
  main = cut(main, /<p\b[^>]*\shidden\b[^>]*>[\s\S]*?<\/p>/gi, 'hidden messages (shown only by JavaScript)');
  return main;
}

/* Cards of a res-grid -> one listing line each, from the card's own text only. */
function cardLines(grid) {
  return (grid.match(/<a class="res-card"[\s\S]*?<\/a>/gi) || []).map((card) => {
    const href = (card.match(/href="([^"]+)"/) || [, ''])[1];
    const parts = toLines(card).map((l) => l.text);
    return { href, parts };
  });
}

const pages = [];
const faqs = [];
const listings = [];
function readSite() {
  const files = walk(ROOT).sort((a, b) => (pageUrl(a) === '/' ? -1 : pageUrl(b) === '/' ? 1 : pageUrl(a).localeCompare(pageUrl(b))));
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    const url = pageUrl(file);
    const rawTitle = inline((html.match(/<title>([\s\S]*?)<\/title>/i) || [, ''])[1]);
    const title = url === '/' ? rawTitle : rawTitle.replace(/\s*\|\s*SignaTE.*$/i, '') || rawTitle;
    const page = { url, file: path.relative(ROOT, file).split(path.sep).join('/'), title, type: pageType(url), sections: [], rawText: '' };
    pages.push(page);
    const rawMain = mainOf(html);
    if (rawMain === null) { page.noMain = true; continue; }
    page.rawText = norm(toLines(rawMain).map((l) => l.text).join(' '));
    const main = cleanMain(rawMain);
    for (const part of main.split(/(?=<section\b)/i)) {
      const id = (part.match(/^<section\b[^>]*\bid="([^"]+)"/i) || [, ''])[1];
      const surl = id ? `${url}#${id}` : url;
      const h2 = (part.match(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/i) || [, ''])[1];
      let rest = part.replace(/<details class="faq-item">([\s\S]*?)<\/details>/gi, (m, inner) => {
        const q = inline((inner.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i) || [, ''])[1]);
        const a = toLines(inner.replace(/<summary\b[\s\S]*?<\/summary>/i, '')).map((l) => l.text).join(' ');
        faqs.push({ url: surl, page, section: inline(h2), q, a });
        return '\n';
      });
      rest = rest.replace(/<div class="res-grid[^"]*"[^>]*>[\s\S]*?<\/a>\s*<\/div>/gi, (grid) => {
        const cards = cardLines(grid);
        // a grid is a listing only on the page its cards live under (/resources/ -> /resources/blogs/x/)
        if (url !== '/' && cards.length && cards.every((c) => c.href.startsWith(url) && c.href !== url)) {
          listings.push({ url: surl, page, heading: inline(h2), cards });
        } else {
          for (const c of cards) drop('related / featured resource cards (copies of listing entries)', c.parts.join(' / '));
        }
        return '\n';
      });
      // blocks that become their own chunk: the form privacy note, the blog side CTA card
      const own = [];
      rest = rest.replace(/<p class="form-privacy">[\s\S]*?<\/p>|<div class="aside-card">[\s\S]*?<\/div>/gi, (m) => { own.push(m); return '\n'; });
      const lines = toLines(rest);
      if (lines.length) page.sections.push({ url: surl, lines });
      for (const m of own) page.sections.push({ url: surl, lines: toLines(m), basePath: /form-privacy/.test(m) && h2 ? [inline(h2)] : [] });
    }
  }
}

/* ---------- client documents ---------- */
const skippedClient = [];
function readClient() {
  if (!fs.existsSync(CLIENT_DIR)) return;
  const files = [];
  (function w(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.name.startsWith('.') || e.name.startsWith('_')) continue;
      if (e.isDirectory()) w(p); else if (!CFG.client.skip_files.includes(e.name)) files.push(p);
    }
  })(CLIENT_DIR);
  for (const file of files.sort()) {
    const rel = path.relative(CHATBOT, file).split(path.sep).join('/');
    const ext = path.extname(file).toLowerCase();
    const raw = fs.readFileSync(file, 'utf8');
    let lines;
    let title = path.basename(file, ext);
    if (ext === '.md') {
      lines = mdLines(raw);
      const h1 = lines.find((l) => l.h === 1);
      if (h1) title = h1.text;
    } else if (ext === '.txt') {
      lines = raw.split(/\r?\n\s*\r?\n/).map(norm).filter(Boolean).map((text) => ({ h: 0, text }));
    } else if (ext === '.html' || ext === '.htm') {
      const t = inline((raw.match(/<title>([\s\S]*?)<\/title>/i) || [, ''])[1]);
      if (t) title = t;
      const body = mainOf(raw) || (raw.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [, raw])[1];
      lines = toLines(cleanMain(body));
    } else { skippedClient.push(`${rel} (format ${ext || 'none'} not supported yet)`); continue; }
    if (!lines.length) { skippedClient.push(`${rel} (no text)`); continue; }
    pages.push({
      url: CFG.client.contact_url, // citation "title_contact": cite by title, link to contact
      file: rel, title, type: 'client-doc', client: true, sourceDate: fs.statSync(file).mtime.toISOString().slice(0, 10),
      sections: [{ url: CFG.client.contact_url, lines }], rawText: norm(lines.map((l) => l.text).join(' '))
    });
  }
}
function mdLines(md) {
  const out = [];
  let para = [];
  const flush = () => { if (para.length) out.push({ h: 0, text: norm(para.join(' ')) }); para = []; };
  for (const l of md.split(/\r?\n/)) {
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) { flush(); out.push({ h: h[1].length, text: norm(h[2]) }); }
    else if (/^\s*([-*+]|\d+\.)\s+/.test(l)) { flush(); out.push({ h: 0, text: '- ' + norm(l.replace(/^\s*([-*+]|\d+\.)\s+/, '')) }); }
    else if (!l.trim()) flush();
    else para.push(l);
  }
  flush();
  return out.map((l) => ({ ...l, text: l.text.replace(/\*\*|__|`/g, '') })).filter((l) => l.text && l.text !== '-');
}

/* ---------- splitting ---------- */
const wl = (lines) => lines.reduce((n, l) => n + words(l.text), 0);

/* Annotate each line with the headings above it (its section path). */
function withPaths(lines) {
  const stack = [];
  return lines.map((l) => {
    if (l.h) stack.length = l.h - 1; // a heading's path is its ancestors only, not earlier siblings
    const p = stack.filter(Boolean);
    if (l.h) stack[l.h - 1] = l.text;
    return { ...l, path: p };
  });
}

/* Split at the shallowest heading level needed to get under max_words; merge tiny siblings. */
function split(lines, client) {
  if (wl(lines) <= C.max_words) return [lines];
  const lv = Math.min(...lines.slice(1).filter((l) => l.h).map((l) => l.h));
  if (!Number.isFinite(lv)) return pack(lines, client);
  const groups = [];
  let cur = [];
  for (const l of lines) {
    if (l.h && l.h <= lv && cur.length) { groups.push(cur); cur = []; }
    cur.push(l);
  }
  groups.push(cur);
  return mergeSmall(groups).flatMap((g) => (g.length < lines.length ? split(g, client) : pack(g, client)));
}
function mergeSmall(groups) {
  const out = [];
  for (const g of groups) {
    const prev = out[out.length - 1];
    if (prev && wl(prev) < C.min_words && wl(prev) + wl(g) <= C.max_words) prev.push(...g); else out.push([...g]);
  }
  const last = out[out.length - 1];
  if (out.length > 1 && wl(last) < C.min_words && wl(out[out.length - 2]) + wl(last) <= C.max_words) out[out.length - 2].push(...out.pop());
  return out;
}
/* No heading to split at: pack whole lines up to target_words (sentences if one line is too long). */
function pack(lines, client) {
  const units = lines.flatMap((l) => (words(l.text) > C.max_words
    ? l.text.split(/(?<=[.!?])\s+/).map((s) => ({ ...l, h: 0, text: s })) : [l]));
  const out = [];
  let cur = [];
  for (const u of units) {
    if (cur.length && wl(cur) + words(u.text) > C.target_words) {
      out.push(cur);
      const tail = cur[cur.length - 1];
      cur = client && !tail.h && words(tail.text) <= C.client_overlap_words ? [tail] : [];
    }
    cur.push(u);
  }
  if (cur.length) out.push(cur);
  return mergeSmall(out);
}

/* ---------- chunk records ---------- */
const prevDates = (() => {
  try { return Object.fromEntries(JSON.parse(fs.readFileSync(OUT, 'utf8')).chunks.map((c) => [c.id, c.date_added])); } catch { return {}; }
})();
const TODAY = new Date().toISOString().slice(0, 10);
const renderLine = (l) => (l.h ? `${'#'.repeat(Math.min(l.h + 1, 6))} ${l.text}` : l.text);

function record({ url, file, title, sectionPath, type, body, ordinal, client, sourceDate, generated, priority }) {
  const prefix = [title, ...sectionPath].filter(Boolean).join(' › ');
  const text = `${prefix}\n${body}`;
  const id = crypto.createHash('sha1').update(`${file}|${url}|${type}|${ordinal}`).digest('hex').slice(0, 16);
  return {
    id, text, source_kind: client ? 'client' : 'site', url, file, title, section: sectionPath, type,
    priority: priority ?? CFG.priority[type] ?? 1.0, date_added: prevDates[id] || TODAY,
    ...(sourceDate ? { source_date: sourceDate } : {}), ...(generated ? { generated: true } : {}),
    also_on: [], words: words(text), tokens_est: tokens(text),
    content_hash: crypto.createHash('sha256').update(text).digest('hex')
  };
}

/* Cut a section's lines into segments; under an "FAQ" heading each sub-heading + its text is one Q&A segment. */
const FAQ_HEADING = /^(frequently asked questions|faqs?)\b/i;
function segments(lines) {
  const out = [];
  let cur = { lines: [] };
  let faqLevel = 0;
  const start = (faq) => { if (cur.lines.length) out.push(cur); cur = { faq, lines: [] }; };
  for (const l of lines) {
    if (l.h && faqLevel && l.h <= faqLevel) { faqLevel = 0; start(false); }
    if (l.h && FAQ_HEADING.test(l.text)) { start(false); faqLevel = l.h; }
    else if (l.h && faqLevel && l.h > faqLevel) start(true);
    cur.lines.push(l);
  }
  if (cur.lines.length) out.push(cur);
  return out.filter((sg) => !sg.faq || sg.lines.length > 1);
}

function buildChunks() {
  const chunks = [];
  const headingOnly = [];
  for (const p of pages) {
    let ord = 0;
    for (const s of p.sections) {
      const base = s.basePath || [];
      for (const seg of segments(withPaths(s.lines))) {
        if (seg.faq) {
          const [q, ...a] = seg.lines;
          chunks.push(record({
            url: s.url, file: p.file, title: p.title, sectionPath: base.concat(q.path), type: 'faq', priority: CFG.priority[p.type],
            body: `Q: ${q.text.replace(/^\d+\.\s*/, '')}\nA: ${a.map((l) => l.text).join('\n')}`, ordinal: ord++, client: p.client, sourceDate: p.sourceDate
          }));
          continue;
        }
        for (const g of split(seg.lines, p.client)) {
          // site pages only: shell left after FAQs/cards were pulled out (headings + labels, no line of 5+ words)
          if (!p.client && !g.some((l) => !l.h && words(l.text) >= 5)) { headingOnly.push(`${s.url}: ${g.map((l) => l.text).join(' / ')}`); continue; }
          chunks.push(record({
            url: s.url, file: p.file, title: p.title, sectionPath: base.concat(g[0].path), type: p.type,
            body: g.map(renderLine).join('\n'), ordinal: ord++, client: p.client, sourceDate: p.sourceDate
          }));
        }
      }
    }
  }
  return { chunks, headingOnly };
}

/* Generated chunks: every line is verbatim site text (checked by verifyGenerated). */
function generatedChunks() {
  const out = [];
  const home = pages.find((p) => p.url === '/');
  // definition: the configured sentences, each found verbatim on a site page (its URL goes in also_on)
  const sents = CFG.definition.sentences.map((t) => {
    const text = norm(t);
    const sec = pages.filter((p) => !p.client).flatMap((p) => p.sections).find((s) => s.lines.some((l) => l.text.includes(text)));
    const f = faqs.find((x) => x.a.includes(text));
    assert.ok(sec || f, `definition sentence not on the site: "${t}"`);
    return { text, url: sec ? sec.url : f.url };
  });
  if (sents.length) {
    const urls = [...new Set(sents.map((s) => s.url))];
    out.push({ ...record({ url: urls[0], file: home ? home.file : '', title: home ? home.title : 'SignaTE', sectionPath: [], type: 'definition', body: sents.map((s) => s.text).join('\n'), ordinal: 0, generated: true }), also_on: urls.slice(1), parts: sents.map((s) => s.text) });
  }
  // listings: one chunk per listing grid, the page heading then one line per card
  listings.forEach((l, i) => {
    const lines = l.cards.map((c) => `- ${c.parts.join(' — ')} (${c.href})`);
    out.push({ ...record({ url: l.url, file: l.page.file, title: l.page.title, sectionPath: l.heading ? [l.heading] : [], type: 'listing', body: lines.join('\n'), ordinal: i, generated: true }), parts: l.cards.flatMap((c) => c.parts) });
  });
  // FAQ: one Q&A per chunk
  faqs.forEach((f, i) => {
    out.push({ ...record({ url: f.url, file: f.page.file, title: f.page.title, sectionPath: f.section ? [f.section] : [], type: 'faq', body: `Q: ${f.q}\nA: ${f.a}`, ordinal: i, generated: true }), parts: [f.q, f.a] });
  });
  return out;
}

function verifyGenerated(gen) {
  const site = pages.filter((p) => !p.client).map((p) => p.rawText).join(' \n ');
  for (const g of gen) for (const part of g.parts) assert.ok(site.includes(norm(part)), `generated ${g.type} chunk uses text not on the site: "${part}"`);
}

/* Identical bodies -> one chunk; the copies' URLs go to also_on. */
function dedup(chunks) {
  const seen = new Map();
  const removed = [];
  const out = [];
  for (const c of chunks) {
    const key = norm(c.text.slice(c.text.indexOf('\n') + 1)).toLowerCase();
    const first = seen.get(key);
    if (first) { if (!first.also_on.includes(c.url) && c.url !== first.url) first.also_on.push(c.url); removed.push(c); continue; }
    seen.set(key, c);
    out.push(c);
  }
  for (const c of out) if (c.type !== 'definition') neutralHeading(c);
  return { out, removed };
}

/* A chunk found on several pages is titled after their common parent page (e.g. /industries/), not the first page. */
function neutralHeading(c) {
  const paths = [c.url, ...c.also_on].map((u) => u.split('#')[0]);
  if (new Set(paths).size < 2) return;
  const segs = paths.map((u) => u.split('/').filter(Boolean));
  const common = [];
  for (let i = 0; segs.every((sg) => i < sg.length && sg[i] === segs[0][i]); i++) common.push(segs[0][i]);
  let parent;
  for (let n = common.length; n >= 0 && !parent; n--) parent = pages.find((p) => p.url === (n ? `/${common.slice(0, n).join('/')}/` : '/'));
  if (!parent || parent.title === c.title) return;
  const body = c.text.slice(c.text.indexOf('\n') + 1);
  c.title = parent.title;
  c.text = `${[parent.title, ...c.section].join(' › ')}\n${body}`;
  Object.assign(c, { words: words(c.text), tokens_est: tokens(c.text), content_hash: crypto.createHash('sha256').update(c.text).digest('hex') });
}

/* ---------- report ---------- */
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const stat = (xs) => xs.length ? { min: Math.min(...xs), avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), max: Math.max(...xs) } : { min: 0, avg: 0, max: 0 };
const block = (c) => `\`${c.id}\` · ${c.type} · ${c.url} · ${c.words} words · ~${c.tokens_est} tokens${c.also_on.length ? ` · also on ${c.also_on.join(', ')}` : ''}\n\n\`\`\`\n${c.text}\n\`\`\`\n`;

function report(chunks, removedDup, headingOnly) {
  const tk = chunks.map((c) => c.tokens_est);
  const sorted = [...tk].sort((a, b) => b - a);
  const s = stat(tk);
  const byType = {};
  for (const c of chunks) (byType[c.type] = byType[c.type] || []).push(c);
  const site = pages.filter((p) => !p.client);
  const zero = pages.filter((p) => !chunks.some((c) => c.file === p.file));
  const r = rng(42);
  const faqC = chunks.filter((c) => c.type === 'faq');
  const pick = [];
  while (pick.length < Math.min(3, faqC.length)) { const c = faqC[Math.floor(r() * faqC.length)]; if (!pick.includes(c)) pick.push(c); }
  const L = [];
  L.push('# Chunks report', '', `Generated ${new Date().toISOString()} by \`node chatbot/indexer/chunk.js\`. Phase 1: chunking only, no embeddings.`, '');
  L.push('Token counts are **estimates** (characters ÷ 4); Granite\'s real tokenizer is not used in this phase.', '');
  L.push('## Totals', '', '| | |', '|---|---|',
    `| Site pages read | ${site.length} |`, `| Client documents read | ${pages.length - site.length} |`,
    `| Chunks | ${chunks.length} |`, `| Duplicate chunks merged (kept once, other URLs in \`also_on\`) | ${removedDup.length} |`,
    `| Tokens per chunk (est.) min / avg / max | ${s.min} / ${s.avg} / ${s.max} |`,
    `| Words per chunk min / avg / max | ${Object.values(stat(chunks.map((c) => c.words))).join(' / ')} |`,
    `| Chunks under ${C.min_words} words | ${chunks.filter((c) => c.words < C.min_words).length} |`,
    `| Chunks over ${C.max_words} words | ${chunks.filter((c) => c.words > C.max_words).length} |`,
    `| **Top-5 retrieved text, est. tokens**: typical (5 × avg) / worst case (5 largest) | **${s.avg * 5} / ${sorted.slice(0, 5).reduce((a, b) => a + b, 0)}** |`,
    '', 'Top-5 figures are the retrieved chunks only; the system prompt, question and history come on top.', '');
  L.push('## Chunks per type', '', '| Type | Chunks | Tokens min / avg / max |', '|---|---|---|');
  for (const [t, cs] of Object.entries(byType)) L.push(`| ${t} | ${cs.length} | ${Object.values(stat(cs.map((c) => c.tokens_est))).join(' / ')} |`);
  L.push('', '## Chunks per page', '', '| Page | Type | Chunks | Words |', '|---|---|---|---|');
  for (const p of pages) {
    const cs = chunks.filter((c) => c.file === p.file);
    L.push(`| ${p.client ? p.file : p.url} | ${p.type} | ${cs.length} | ${cs.reduce((a, c) => a + c.words, 0)} |`);
  }
  L.push('', '## Pages with zero chunks', '');
  L.push(zero.length ? zero.map((p) => `- ${p.url} (${p.file})${p.noMain ? ': no <main>' : ''}`).join('\n') : 'None.');
  if (skippedClient.length) L.push('', '### Client files skipped', '', skippedClient.map((x) => `- ${x}`).join('\n'));
  L.push('', '## Generated chunks', '', 'Every line is verbatim site text (the script asserts this). Only the first line (page title › heading) and the listing separators ` — ` and `(/url/)` are added.', '');
  for (const c of chunks.filter((c) => c.type === 'definition')) L.push('### Definition', '', block(c));
  for (const c of chunks.filter((c) => c.type === 'listing')) L.push(`### Listing: ${c.url}`, '', block(c));
  L.push('### 3 random FAQ chunks (seed 42)', '');
  for (const c of pick) L.push(block(c));
  L.push('## Monthly report chunk(s)', '', 'Every chunk whose text mentions "monthly":', '');
  for (const c of chunks.filter((c) => /monthly/i.test(c.text))) L.push(block(c));
  L.push('## Dropped text', '', 'Visible text in `<main>` that is not in any chunk. (Script, style, SVG and image alt text are not visible text and are not listed.)', '');
  for (const [reason, m] of Object.entries(dropped)) {
    L.push(`### ${reason}: ${[...m.values()].reduce((a, b) => a + b, 0)} occurrences, ${m.size} unique`, '');
    for (const [t, n] of [...m.entries()].sort((a, b) => b[1] - a[1])) L.push(`- ${n}× ${t.length > 160 ? t.slice(0, 157) + '…' : t}`);
    L.push('');
  }
  L.push(`### Heading-only pieces (no line of 5+ words: section labels and headings left after FAQs/cards were taken out): ${headingOnly.length}`, '');
  for (const h of headingOnly) L.push(`- ${h}`);
  L.push('', `### Duplicate chunks merged: ${removedDup.length}`, '', 'Same text on several pages; kept once, the other URLs are in `also_on`.', '');
  const dupCount = new Map();
  for (const c of removedDup) { const k = c.text.slice(c.text.indexOf('\n') + 1).split('\n')[0]; dupCount.set(k, (dupCount.get(k) || 0) + 1); }
  for (const [k, n] of [...dupCount.entries()].sort((a, b) => b[1] - a[1])) L.push(`- ${n}× ${k.length > 120 ? k.slice(0, 117) + '…' : k}`);
  return L.join('\n') + '\n';
}

/* ---------- self-check on a tiny fixture ---------- */
function selfCheck() {
  const lines = withPaths(toLines('<h2>A</h2><p>one two</p><h3>B</h3><ul><li>x</li></ul><table><tr><th>K</th><th>V</th></tr><tr><td>a</td><td>1</td></tr></table>'));
  assert.deepStrictEqual(lines.map((l) => [l.h, l.text]), [[2, 'A'], [0, 'one two'], [3, 'B'], [0, '- x'], [0, 'K: a; V: 1']]);
  assert.deepStrictEqual(lines[3].path, ['A', 'B']);
  const sib = withPaths(toLines('<h2>A</h2><p>x</p><h2>B</h2><h3>C</h3><h2>D</h2>'));
  assert.deepStrictEqual(sib.map((l) => l.path), [[], ['A'], [], ['B'], []], 'a heading path holds ancestors, not siblings');
  const sg = segments(withPaths(toLines('<h2>Intro</h2><p>i</p><h2>FAQs</h2><h3>1. Q1?</h3><p>a1</p><h3>2. Q2?</h3><p>a2</p><h2>Conclusion</h2><p>c</p>')));
  assert.deepStrictEqual(sg.map((x) => [!!x.faq, x.lines.map((l) => l.text).join('|')]),
    [[false, 'Intro|i'], [false, 'FAQs'], [true, '1. Q1?|a1'], [true, '2. Q2?|a2'], [false, 'Conclusion|c']]);
  assert.strictEqual(norm('−10 to +60 °C'), '-10 to +60°C');
  const big = Array.from({ length: 3 }, (_, i) => [{ h: 3, text: `S${i}` }, { h: 0, text: 'w '.repeat(150).trim() }]).flat();
  const parts = split(withPaths([{ h: 2, text: 'Top' }, ...big]), false);
  assert.ok(parts.length >= 2 && parts.every((p) => wl(p) <= C.max_words), 'split at h3 keeps chunks under max');
  assert.deepStrictEqual(mdLines('# T\n\npara\nline\n\n- item').map((l) => l.text), ['T', 'para line', '- item']);
}

function main() {
  selfCheck();
  readSite();
  readClient();
  const { chunks: body, headingOnly } = buildChunks();
  const gen = generatedChunks();
  verifyGenerated(gen);
  // generated chunks first so the dedup keeps them over the same text inside a page chunk
  const { out: chunks, removed } = dedup([...gen.map(({ parts, ...c }) => c), ...body]);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({
    generatedBy: 'chatbot/indexer/chunk.js — do not edit by hand', generatedAt: new Date().toISOString(), config: C, chunks
  }, null, 1) + '\n');
  fs.writeFileSync(REPORT, report(chunks, removed, headingOnly));
  const t = stat(chunks.map((c) => c.tokens_est));
  console.log(`${pages.filter((p) => !p.client).length} pages, ${pages.filter((p) => p.client).length} client docs -> ${chunks.length} chunks (${removed.length} duplicates merged); tokens est min/avg/max ${t.min}/${t.avg}/${t.max}`);
  console.log(`wrote ${path.relative(ROOT, OUT)} and ${path.relative(ROOT, REPORT)}`);
}

if (require.main === module) main();
module.exports = { toLines, split, withPaths, mdLines };
