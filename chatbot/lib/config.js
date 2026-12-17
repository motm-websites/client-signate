/* One frozen config object for the API: chatbot/.env (deployment, security), config/indexer.json (retrieval, answer
   limits) and config/texts.json (every server-written sentence). Throws on anything broken, so the server refuses
   to start rather than run with a bad setting. Real environment variables win over .env.
     const cfg = loadConfig();   validateTexts(obj) -> list of problems ([] = ok) */
'use strict';

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..');
const TEXT_KEYS = ['intro', 'introBody', 'greeting', 'howAreYou', 'thanks', 'goodbye', 'handover', 'busy', 'welcome', 'privacyNote', 'pagePointer'];
const ERROR_KEYS = ['unavailable', 'busy', 'rateLimited', 'tooLong', 'timeout']; // widget messages (GET /config)
const FIXED_KEYS = ['unclear', 'unknown', 'offTopic', 'englishOnly', 'blocked'];
const LINK_KEYS = ['contact', 'healthCheck', 'demo', 'email', 'privacy'];
const TIME_KEYS = ['morning', 'afternoon', 'evening', 'night', 'unknown'];
const safeHref = (h) => typeof h === 'string' && (/^\/(?!\/)/.test(h) || /^mailto:[^\s@]+@[^\s@]+$/.test(h)); // no "//host" links

// KEY=value lines; # comments; optional quotes. Does not override variables already set.
function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function validateTexts(t) {
  const bad = [];
  const plain = (k, s) => {
    if (typeof s !== 'string' || !s.trim()) bad.push(`${k}: missing or empty`);
    else if (/<[a-z/!]|\*\*|\]\(|https?:\/\//i.test(s)) bad.push(`${k}: must be plain text (no HTML, markdown or URLs)`);
  };
  if (!t || typeof t !== 'object') return ['texts.json: not a JSON object'];
  for (const k of TEXT_KEYS) plain(k, t[k]);
  for (const k of ['intro', 'greeting']) if (typeof t[k] === 'string' && !t[k].includes('{greet}')) bad.push(`${k}: must contain {greet}`);
  for (const k of TIME_KEYS) plain(`timeOfDay.${k}`, (t.timeOfDay || {})[k]);
  for (const k of ERROR_KEYS) plain(`errors.${k}`, (t.errors || {})[k]);
  const links = t.links || {};
  for (const k of LINK_KEYS) {
    const l = links[k];
    if (!l) { bad.push(`links.${k}: missing`); continue; }
    plain(`links.${k}.label`, l.label);
    if (!safeHref(l.href)) bad.push(`links.${k}.href: must start with / or mailto:`);
  }
  for (const k of FIXED_KEYS) {
    const f = t[k];
    if (!f || typeof f !== 'object') { bad.push(`${k}: missing (needs { reply, links })`); continue; }
    plain(`${k}.reply`, f.reply);
    if (!Array.isArray(f.links) || f.links.some((x) => !links[x])) bad.push(`${k}.links: must list keys of "links"`);
  }
  return bad;
}

function loadConfig({ env = process.env, dir = DIR } = {}) {
  const e = { ...readEnvFile(path.join(dir, '.env')), ...env };
  const problems = [];
  const int = (name, def, min, max) => {
    const raw = e[name] == null || e[name] === '' ? String(def) : e[name];
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) problems.push(`${name}: must be a whole number from ${min} to ${max} (got "${raw}")`);
    return n;
  };
  const flag = (name, def) => {
    const v = e[name] == null || e[name] === '' ? def : e[name];
    if (v !== '0' && v !== '1') problems.push(`${name}: must be 0 or 1`);
    return v === '1';
  };

  const origins = String(e.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origins.length) problems.push('ALLOWED_ORIGINS: required (comma-separated site origins, e.g. https://signate.io)');
  for (const o of origins) if (!/^https?:\/\/[^/\s]+$/.test(o)) problems.push(`ALLOWED_ORIGINS: "${o}" must be scheme + host only, no path`);

  const indexer = JSON.parse(fs.readFileSync(path.join(dir, 'config', 'indexer.json'), 'utf8'));
  const chat = indexer.chat || {};
  let texts;
  try { texts = JSON.parse(fs.readFileSync(path.join(dir, 'config', 'texts.json'), 'utf8')); } catch (err) { problems.push(`config/texts.json: ${err.message}`); }
  if (texts) problems.push(...validateTexts(texts).map((p) => 'config/texts.json ' + p));
  // suggested.json: chips the widget shows; a click sends the label. Each maps to a question (model, cached) or to a
  // server-written reply: a texts.json key plus the links of a listing chunk (no model).
  let chips = [];
  try {
    chips = JSON.parse(fs.readFileSync(path.join(dir, 'config', 'suggested.json'), 'utf8')).chips;
    if (!Array.isArray(chips) || chips.length > 50) throw new Error('"chips" must be a list of at most 50 entries');
    const seen = new Set();
    chips.forEach((c, i) => {
      const at = `config/suggested.json chips[${i}]`;
      if (!c || typeof c.label !== 'string' || !c.label.trim() || c.label.length > 100) { problems.push(`${at}: "label" must be 1-100 characters`); return; }
      const key = c.label.trim().toLowerCase();
      if (seen.has(key)) problems.push(`${at}: label "${c.label}" is listed twice`);
      seen.add(key);
      if (c.aliases !== undefined) {
        if (!Array.isArray(c.aliases) || c.aliases.length > 30 || !c.aliases.every((a) => typeof a === 'string' && a.trim() && a.length <= 100)) problems.push(`${at}: "aliases" must be a list of at most 30 texts of 1-100 characters`);
        else for (const a of c.aliases) { const k = a.trim().toLowerCase(); if (seen.has(k)) problems.push(`${at}: alias "${a}" is listed twice`); seen.add(k); }
      }
      const isQ = c.question !== undefined;
      const isR = c.reply !== undefined;
      const isC = c.chunk !== undefined;
      if (isQ + isR + isC !== 1) problems.push(`${at}: give exactly one of "question", "reply" (+ "links") or "chunk" (+ "link")`);
      if (isC) {
        const k = c.chunk && typeof c.chunk === 'object' ? Object.keys(c.chunk) : [];
        if (!(k.length === 1 && ((k[0] === 'type' && c.chunk.type === 'definition') || (k[0] === 'faq' && typeof c.chunk.faq === 'string' && c.chunk.faq.trim())))) {
          problems.push(`${at}: "chunk" must be {"type": "definition"} or {"faq": "<the FAQ question, exactly as on the site>"}`);
        }
        if (typeof c.link !== 'string' || !/^\/(?!\/)/.test(c.link)) problems.push(`${at}: "link" must be a site URL starting with /`);
      }
      if (isQ && (typeof c.question !== 'string' || !c.question.trim() || c.question.length > 500)) problems.push(`${at}: "question" must be 1-500 characters`);
      if (isR) {
        if (!texts || typeof texts[c.reply] !== 'string' || !texts[c.reply].trim()) problems.push(`${at}: "reply" must name a plain-text key in texts.json`);
        else if (/<[a-z/!]|\*\*|\]\(|https?:\/\//i.test(texts[c.reply])) problems.push(`${at}: texts.json "${c.reply}" must be plain text`);
        if (typeof c.links !== 'string' || !/^\/(?!\/)/.test(c.links)) problems.push(`${at}: "links" must be the URL of a listing page, e.g. /roi-calculator/`);
      }
    });
  } catch (err) { problems.push(`config/suggested.json: ${err.message}`); chips = []; }

  // synonyms.json: visitor words -> the site's words (used only when chat.synonyms / CHAT_SYNONYMS is on)
  let synonyms = {};
  try {
    const map = JSON.parse(fs.readFileSync(path.join(dir, 'config', 'synonyms.json'), 'utf8')).map;
    if (!map || typeof map !== 'object' || Array.isArray(map)) throw new Error('"map" must be an object');
    for (const [k, v] of Object.entries(map)) {
      const okWord = (x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9 -]{0,58}[A-Za-z0-9]$|^[A-Za-z0-9]$/.test(x);
      if (!okWord(k) || !okWord(v)) problems.push(`config/synonyms.json: "${String(k).slice(0, 40)}" -> "${String(v).slice(0, 40)}": letters, digits, spaces and hyphens only (1-60)`);
      else synonyms[k.toLowerCase()] = v;
    }
  } catch (err) { if (err.code !== 'ENOENT') problems.push(`config/synonyms.json: ${err.message}`); synonyms = {}; }

  const cfg = {
    host: e.HOST || '127.0.0.1',
    port: int('PORT', 8798, 0, 65535),
    allowedOrigins: new Set(origins),
    trustProxy: flag('TRUST_PROXY', '0'),
    rateLimitPerIp: int('RATE_LIMIT_PER_IP', 20, 1, 100000),
    rateLimitWindowMs: int('RATE_LIMIT_WINDOW_MIN', 10, 1, 1440) * 60000,
    dailyLimit: int('DAILY_REQUEST_LIMIT', 3000, 1, 10000000),
    ollamaUrl: (e.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    llmModel: e.LLM_MODEL || 'qwen3.5:0.8b',
    embedModel: e.EMBED_MODEL || 'snowflake-arctic-embed2',
    maxConcurrent: int('MAX_CONCURRENT', 1, 1, 64),
    maxQueue: int('MAX_QUEUE', 10, 0, 10000),
    // must stay under the widget's 30 s timeout; EVAL_LONG_DEADLINE=1 allows up to 120 s for quality evals only
    deadlineMs: int('REQUEST_DEADLINE_MS', 25000, 1000, e.EVAL_LONG_DEADLINE === '1' ? 120000 : 29000),
    retryEnabled: flag('RETRY_ENABLED', '1'),
    cacheTyped: flag('CACHE_TYPED', '0'), // chip answers are always cached; typed questions only when 1
    cacheMaxEntries: int('CACHE_MAX_ENTRIES', 500, 1, 100000),
    chips: chips.map((c) => ({ ...c, label: c.label.trim() })),
    topK: indexer.retrieval && indexer.retrieval.top_k,
    trimWords: chat.trim_words,
    numPredict: chat.num_predict,
    numCtx: chat.num_ctx,
    // chat.claims=false: no claims/quotes in the schema or prompt (quote check skipped); chat.early_exit: stop
    // generating as soon as the streamed "status" is not "answered". Env CHAT_CLAIMS / CHAT_EARLY_EXIT (0/1) win.
    claims: flag('CHAT_CLAIMS', chat.claims === false ? '0' : '1'),
    earlyExit: flag('CHAT_EARLY_EXIT', chat.early_exit === true ? '1' : '0'),
    // chat.synonyms: rewrite visitor words with config/synonyms.json before retrieval and the model. Env CHAT_SYNONYMS wins.
    synonyms: flag('CHAT_SYNONYMS', chat.synonyms === true ? '1' : '0') ? synonyms : null,
    // chat.pointer: { min_cos, coverage } turns a model refusal into a link to the page retrieval clearly hit
    // (lib/pointer.js); false = off. Env CHAT_POINTER=0 turns it off.
    pointer: chat.pointer && flag('CHAT_POINTER', '1') ? { minCos: chat.pointer.min_cos, coverage: chat.pointer.coverage } : null,
    // chat.mode: "write" (the model writes the answer) or "pick" (the model picks numbered site sentences, the server
    // shows them verbatim; lib/prompt.js pickContent). Env CHAT_MODE wins.
    mode: e.CHAT_MODE || chat.mode || 'write',
    // LLM_THINK=0 (default) sends think:false: Qwen3.5 thinks unless told not to. Empty = the field is not sent
    // (for a model without a thinking mode, if Ollama rejects the field)
    think: e.LLM_THINK === '' ? undefined : (e.LLM_THINK || '0') === '1',
    contactUrl: indexer.client && indexer.client.contact_url,
    texts
  };
  if (!['write', 'pick', 'pick_rephrase'].includes(cfg.mode)) problems.push('chat.mode / CHAT_MODE must be "write", "pick" or "pick_rephrase"');
  if (e.LLM_THINK !== undefined && !['0', '1', ''].includes(e.LLM_THINK)) problems.push('LLM_THINK must be 0 or 1');
  if (chat.pointer != null && chat.pointer !== false && !(chat.pointer && typeof chat.pointer.min_cos === 'number' && chat.pointer.min_cos > 0 && chat.pointer.min_cos < 1 && typeof chat.pointer.coverage === 'number' && chat.pointer.coverage > 0 && chat.pointer.coverage <= 1)) problems.push('config/indexer.json: chat.pointer must be false or { min_cos: 0-1, coverage: 0-1 }');
  for (const k of ['claims', 'early_exit', 'synonyms']) if (chat[k] != null && typeof chat[k] !== 'boolean') problems.push(`config/indexer.json: chat.${k} must be true or false`);
  for (const k of ['topK', 'trimWords', 'numPredict', 'numCtx']) if (!Number.isInteger(cfg[k]) || cfg[k] < 1) problems.push(`config/indexer.json: ${k} missing or not a positive whole number`);
  if (!safeHref(cfg.contactUrl)) problems.push('config/indexer.json: client.contact_url must start with /');
  if (problems.length) throw new Error('Configuration problems:\n  - ' + problems.join('\n  - '));
  cfg.contactEmail = texts.links.email.href.slice('mailto:'.length);
  return Object.freeze(cfg);
}

module.exports = { loadConfig, validateTexts, safeHref };
