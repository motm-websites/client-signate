/* SignaTE chat widget (chatbot/widget/WIDGET.md). One file, no dependencies, no build step.
   Embed:  <script src="/chat-api/widget.js" defer data-api="/chat-api"></script>
   Optional: data-title, data-launcher, data-position (right|left), data-primary, data-header (#rrggbb, white text
   must reach 4.5:1), data-site (base for the API's /links), data-nonce, data-open.
   Safety: every server string is inserted as text, never parsed as HTML; links only / or mailto:.
   Storage: sessionStorage "signate-chat-v1" holds what is displayed (max 30 messages); nothing else is stored. */
(function () {
  'use strict';
  if (window.__signateChatLoaded) return; // one widget per page, however many tags
  window.__signateChatLoaded = true;

  var script = document.currentScript || document.querySelector('script[data-api][src*="widget.js"]');
  if (!script) return;
  var warn = function (msg) { if (window.console) console.warn('[SignaTE chat] ' + msg); };

  /* ---------- settings from data- attributes; anything invalid falls back to the default ---------- */
  var DEFAULTS = { title: 'SignaTE Assistant', launcher: 'Ask SignaTE', position: 'right', primary: '#c24e02', header: '#011f42' };
  var STORE_KEY = 'signate-chat-v1';
  var MAX_MESSAGES = 30;
  var TIMEOUT_MS = 30000;
  var HISTORY_TURNS = 6;

  function attr(name) { var v = script.getAttribute('data-' + name); return v == null ? null : String(v).trim(); }
  var isLocal = function (u) { return u.hostname === 'localhost' || u.hostname === '127.0.0.1'; };

  function apiBase() {
    var raw = attr('api');
    if (!raw) { warn('data-api is required'); return null; }
    var u;
    try { u = new URL(raw, location.href); } catch (e) { warn('data-api is not a URL'); return null; }
    var ok = (u.protocol === 'https:' || u.origin === location.origin || (u.protocol === 'http:' && isLocal(u))) &&
      !u.search && !u.hash && !/(^|\/)\.\.?(\/|$)/.test(raw) && !u.username && !u.password;
    if (!ok) { warn('data-api must be https (or this site, or localhost), with no query or ".."'); return null; }
    return u.origin + u.pathname.replace(/\/+$/, '');
  }
  function text(name, max, def) {
    var v = attr(name);
    if (v == null || v === '') return def;
    if (v.length > max) { warn('data-' + name + ' is longer than ' + max + ' characters; default used'); return def; }
    return v;
  }
  function luminance(hex) {
    var h = hex.length === 4 ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex;
    var c = [1, 3, 5].map(function (i) {
      var v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function colour(name, def) {
    var v = attr(name);
    if (v == null || v === '') return def;
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) { warn('data-' + name + ' must be #rgb or #rrggbb; default used'); return def; }
    var contrast = 1.05 / (luminance(v) + 0.05); // against white text
    if (contrast < 4.5) { warn('data-' + name + ' gives white text a contrast of ' + contrast.toFixed(2) + ':1 (needs 4.5:1); default used'); return def; }
    return v;
  }
  function siteOrigin() {
    var v = attr('site');
    if (!v) return location.origin;
    try {
      var u = new URL(v);
      if (u.protocol === 'https:' || isLocal(u)) return u.origin;
    } catch (e) { /* invalid */ }
    warn('data-site must be an https origin; this page\'s origin used');
    return location.origin;
  }

  var API = apiBase();
  if (!API) return;
  var S = {
    title: text('title', 60, DEFAULTS.title),
    launcher: text('launcher', 30, DEFAULTS.launcher),
    position: (function () { var p = attr('position'); if (p && p !== 'left' && p !== 'right') warn('data-position must be left or right'); return p === 'left' ? 'left' : 'right'; })(),
    primary: colour('primary', DEFAULTS.primary),
    header: colour('header', DEFAULTS.header),
    site: siteOrigin(),
    nonce: attr('nonce') || script.nonce || '',
    open: attr('open') === 'true'
  };

  /* ---------- built-in texts: only used when GET /config cannot be loaded ---------- */
  var BUILTIN = {
    welcome: 'Ask a question about SignaTE.',
    chips: [],
    privacy: null,
    contact: { label: 'Contact the SignaTE team', href: '/#contact' },
    errors: {
      unavailable: "The assistant isn't available right now. The SignaTE team can help you directly.",
      busy: 'The assistant is busy right now. Please try again in a moment, or contact the SignaTE team directly.',
      rateLimited: "You've sent a lot of questions in a short time. Please wait a few minutes, or contact the SignaTE team directly.",
      tooLong: "That message couldn't be sent. Please shorten it and try again.",
      timeout: 'The assistant took too long to answer. Please try again, or contact the SignaTE team directly.'
    }
  };
  var CONFIG = BUILTIN;

  /* ---------- styles: a constructed stylesheet (not blocked by CSP); old browsers get widget.css ---------- */
  var CSS = /* css-begin */ `
:host { all: initial; }
* { box-sizing: border-box; }
.sc { position: fixed; bottom: max(20px, env(safe-area-inset-bottom)); z-index: 2147483647; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; font-size: 15px; line-height: 1.45; color: #0d1117; text-align: left; }
.sc[data-pos="right"] { right: max(20px, env(safe-area-inset-right)); }
.sc[data-pos="left"] { left: max(20px, env(safe-area-inset-left)); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
button, input { font: inherit; color: inherit; margin: 0; }
button { cursor: pointer; }
:focus-visible { outline: 2px solid #1a56db; outline-offset: 2px; }
.launcher { display: inline-flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--sc-primary); color: #fff; font-weight: 600; box-shadow: 0 8px 24px rgba(0,0,0,0.25); }
.launcher svg { width: 22px; height: 22px; flex: none; }
.panel { position: absolute; bottom: 64px; width: 380px; height: min(600px, calc(100vh - 110px)); display: flex; flex-direction: column; background: #fff; border-radius: 14px; box-shadow: 0 16px 48px rgba(0,0,0,0.28); overflow: hidden; }
.sc[data-pos="right"] .panel { right: 0; }
.sc[data-pos="left"] .panel { left: 0; }
.panel[hidden] { display: none; }
.head { display: flex; align-items: center; gap: 8px; padding: 12px 12px 12px 16px; background: var(--sc-header); color: #fff; }
.head h2 { flex: 1; margin: 0; font-size: 16px; font-weight: 600; }
.head button { min-width: 44px; min-height: 44px; border: 0; border-radius: 8px; background: transparent; color: #fff; }
.head button:hover { background: rgba(255,255,255,0.12); }
.head .clear { font-size: 13px; padding: 0 8px; text-decoration: underline; }
.head svg { width: 20px; height: 20px; vertical-align: middle; }
.log { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #f6f8fb; }
.msg { max-width: 88%; }
.msg.user { align-self: flex-end; }
.bubble { padding: 10px 13px; border-radius: 12px; background: #fff; border: 1px solid #e2e8f0; overflow-wrap: anywhere; }
.msg.user .bubble { background: var(--sc-primary); color: #fff; border-color: transparent; }
.msg.error .bubble { border-color: #c53030; background: #fff5f5; }
.bubble p { margin: 0 0 8px; }
.bubble p:last-child, .bubble ul:last-child { margin-bottom: 0; }
.bubble ul { margin: 0 0 8px; padding-left: 20px; }
.links { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.links a { color: #1a4fa0; font-weight: 600; text-decoration: underline; }
.retry { margin-top: 8px; min-height: 44px; padding: 0 14px; border: 1px solid #1a4fa0; border-radius: 8px; background: #fff; color: #1a4fa0; font-weight: 600; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.chips button { min-height: 44px; padding: 8px 14px; border: 1px solid var(--sc-primary); border-radius: 999px; background: #fff; color: #0d1117; text-align: left; }
.chips button:hover:not(:disabled) { background: #fff4ec; }
.chips button:disabled { opacity: 0.55; cursor: default; }
.typing .bubble { display: inline-flex; gap: 5px; padding: 14px; }
.typing span { width: 7px; height: 7px; border-radius: 50%; background: #718096; animation: sc-bounce 1.2s infinite ease-in-out; }
.typing span:nth-child(2) { animation-delay: 0.15s; }
.typing span:nth-child(3) { animation-delay: 0.3s; }
@keyframes sc-bounce { 0%, 80%, 100% { transform: translateY(0); opacity: 0.5; } 40% { transform: translateY(-5px); opacity: 1; } }
.form { display: flex; gap: 8px; padding: 12px; border-top: 1px solid #e2e8f0; background: #fff; }
.form input { flex: 1; min-width: 0; min-height: 44px; padding: 0 12px; border: 1px solid #a0aec0; border-radius: 8px; font-size: 16px; background: #fff; }
.form button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 8px; background: var(--sc-primary); color: #fff; font-weight: 600; }
.form button:disabled { opacity: 0.6; cursor: default; }
.privacy { margin: 0; padding: 0 12px 12px; font-size: 12px; color: #4a5568; background: #fff; }
.privacy a { color: #1a4fa0; }
@media (max-width: 639px) {
  .sc.open { inset: 0; }
  .sc.open .launcher { display: none; }
  .sc.open .panel { position: fixed; inset: 0; width: 100%; height: 100dvh; border-radius: 0; bottom: 0; }
}
@media (prefers-reduced-motion: reduce) { .typing span { animation: none; } }
` /* css-end */;

  /* ---------- small DOM helpers (text only, never HTML) ---------- */
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] != null) n.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  var ICONS = {
    chat: 'M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z',
    close: 'M18 6L6 18M6 6l12 12'
  };
  function icon(name) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONS[name]);
    svg.appendChild(p);
    return svg;
  }

  // links from the API: only "/..." (resolved against the site) and mailto:, at most 8, labels as text
  function safeLink(l) {
    if (!l || typeof l.label !== 'string' || typeof l.href !== 'string' || !l.label.trim()) return null;
    var href = l.href.trim();
    if (/^mailto:[^\s@]+@[^\s@]+$/i.test(href)) return { label: l.label.slice(0, 120), href: href, external: false };
    if (!/^\/(?!\/)/.test(href)) return null;
    var u;
    try { u = new URL(href, S.site); } catch (e) { return null; }
    if (u.origin !== S.site) return null;
    return { label: l.label.slice(0, 120), href: u.href, external: u.origin !== location.origin };
  }
  function linkList(links) {
    var out = [];
    (Array.isArray(links) ? links : []).forEach(function (l) { var s = safeLink(l); if (s && out.length < 8) out.push(s); });
    return out;
  }
  // what is stored: the API's own {label, href} (re-checked by safeLink on every render), bad ones dropped with a warning
  function apiLinks(links) {
    var raw = Array.isArray(links) ? links : [];
    var ok = raw.filter(function (l) { return safeLink(l); });
    if (ok.length < raw.length) warn((raw.length - ok.length) + ' link(s) from the API were not / or mailto: and were not shown');
    return ok.slice(0, 8);
  }

  // plain text -> paragraphs; lines starting "- " become a list; nothing else is interpreted
  function formatText(container, str) {
    String(str).split(/\n{2,}/).forEach(function (block) {
      var lines = block.split('\n');
      var para = null;
      var list = null;
      lines.forEach(function (line) {
        var m = line.match(/^\s*[-•]\s+(.*)$/);
        if (m) {
          para = null;
          if (!list) { list = el('ul'); container.appendChild(list); }
          list.appendChild(el('li', null, [m[1]]));
        } else if (line.trim()) {
          list = null;
          if (!para) { para = el('p'); container.appendChild(para); } else para.appendChild(el('br'));
          para.appendChild(document.createTextNode(line));
        }
      });
    });
  }

  /* ---------- state, kept in sessionStorage: what is displayed, nothing else ---------- */
  var state = { v: 1, open: false, introShown: false, chipsUsed: false, messages: [] };
  var storage = null;
  try { storage = window.sessionStorage; storage.setItem(STORE_KEY + '-test', '1'); storage.removeItem(STORE_KEY + '-test'); } catch (e) { storage = null; }
  function load() {
    if (!storage) return;
    try {
      var s = JSON.parse(storage.getItem(STORE_KEY) || 'null');
      if (!s || s.v !== 1 || !Array.isArray(s.messages)) return;
      state.open = !!s.open;
      state.introShown = !!s.introShown;
      state.chipsUsed = !!s.chipsUsed;
      state.messages = s.messages.filter(function (m) { return m && (m.who === 'user' || m.who === 'bot') && typeof m.text === 'string'; })
        .slice(-MAX_MESSAGES).map(function (m) { return { who: m.who, text: m.text.slice(0, 2000), links: Array.isArray(m.links) ? m.links : [], kind: m.kind === 'error' || m.kind === 'welcome' ? m.kind : 'answer' }; });
    } catch (e) { /* corrupt: start fresh */ }
  }
  function save() {
    if (state.messages.length > MAX_MESSAGES) state.messages = state.messages.slice(-MAX_MESSAGES);
    if (!storage) return;
    try { storage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* full or blocked: memory only */ }
  }

  /* ---------- the widget ---------- */
  var host, root, wrap, launcher, panel, log, status, form, input, sendBtn, privacy;
  var busy = false;
  var mobile = window.matchMedia ? window.matchMedia('(max-width: 639px)') : { matches: false };

  function applyStyles() {
    try {
      if ('adoptedStyleSheets' in Document.prototype && typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype) {
        var sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS);
        root.adoptedStyleSheets = [sheet];
        return;
      }
    } catch (e) { /* fall through */ }
    if (S.nonce) { var st = el('style', { nonce: S.nonce }); st.textContent = CSS; root.appendChild(st); } // nonce for a strict style-src
    else root.appendChild(el('link', { rel: 'stylesheet', href: API + '/widget.css' }));
  }

  function build() {
    host = el('div', { id: 'signate-chat' });
    // the host lives in the page's DOM: inline !important (set via CSSOM, which CSP allows) beats any page rule
    [['all', 'initial'], ['position', 'fixed'], ['z-index', '2147483647'], ['top', '0'], ['left', '0'], ['width', '0'], ['height', '0']]
      .forEach(function (p) { host.style.setProperty(p[0], p[1], 'important'); });
    host.style.setProperty('--sc-primary', S.primary);
    host.style.setProperty('--sc-header', S.header);
    root = host.attachShadow({ mode: 'open' });
    applyStyles();

    launcher = el('button', { type: 'button', class: 'launcher', 'aria-expanded': 'false', 'aria-controls': 'sc-panel' }, [icon('chat'), el('span', null, [S.launcher])]);
    var title = el('h2', { id: 'sc-title' }, [S.title]);
    var clearBtn = el('button', { type: 'button', class: 'clear' }, ['Clear conversation']);
    var closeBtn = el('button', { type: 'button', class: 'close', 'aria-label': 'Close assistant' }, [icon('close')]);
    log = el('div', { class: 'log', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': 'Conversation' });
    status = el('div', { class: 'sr-only', role: 'status' });
    input = el('input', { id: 'sc-input', type: 'text', maxlength: '500', autocomplete: 'off', placeholder: 'Ask about motors, faults, ROI...' });
    sendBtn = el('button', { type: 'submit' }, ['Send']);
    form = el('form', { class: 'form' }, [el('label', { class: 'sr-only', for: 'sc-input' }, ['Your question']), input, sendBtn]);
    privacy = el('p', { class: 'privacy' });
    panel = el('div', { class: 'panel', id: 'sc-panel', role: 'dialog', 'aria-labelledby': 'sc-title', 'aria-modal': 'false', hidden: '' },
      [el('div', { class: 'head' }, [title, clearBtn, closeBtn]), log, status, form, privacy]);
    wrap = el('div', { class: 'sc', 'data-pos': S.position }, [panel, launcher]);
    root.appendChild(wrap);
    document.body.appendChild(host);

    launcher.addEventListener('click', function () { setOpen(!state.open, true); });
    closeBtn.addEventListener('click', function () { setOpen(false, true); });
    clearBtn.addEventListener('click', clearConversation);
    form.addEventListener('submit', function (e) { e.preventDefault(); var t = input.value; input.value = ''; send(t); });
    panel.addEventListener('keydown', onKey);
    if (mobile.addEventListener) mobile.addEventListener('change', updateModal);
  }

  function renderPrivacy() {
    privacy.textContent = '';
    if (!CONFIG.privacy || !CONFIG.privacy.text) { privacy.hidden = true; return; }
    privacy.hidden = false;
    privacy.appendChild(document.createTextNode(CONFIG.privacy.text + ' '));
    var l = safeLink(CONFIG.privacy.link);
    if (l) privacy.appendChild(linkEl(l));
  }
  function linkEl(l) {
    var a = el('a', { href: l.href }, [l.label]);
    if (l.external) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
    // on a phone the panel covers the page: close it when the visitor follows a link
    a.addEventListener('click', function () { if (mobile.matches) { state.open = false; save(); } });
    return a;
  }

  function messageEl(m) {
    var bubble = el('div', { class: 'bubble' });
    formatText(bubble, m.text);
    var node = el('div', { class: 'msg ' + (m.who === 'user' ? 'user' : 'bot') + (m.kind === 'error' ? ' error' : '') },
      [el('span', { class: 'sr-only' }, [m.who === 'user' ? 'You said: ' : (m.kind === 'error' ? 'Error: ' : S.title + ': ')]), bubble]);
    var links = linkList(m.links);
    if (links.length) bubble.appendChild(el('div', { class: 'links' }, links.map(linkEl)));
    if (m.kind === 'welcome' && CONFIG.chips.length) bubble.appendChild(chipsEl());
    return node;
  }
  function chipsEl() {
    var group = el('div', { class: 'chips', role: 'group', 'aria-label': 'Suggested questions' });
    CONFIG.chips.forEach(function (c) {
      var b = el('button', { type: 'button' }, [c.label]);
      if (state.chipsUsed || busy) b.disabled = true;
      b.addEventListener('click', function () { if (busy) return; state.chipsUsed = true; send(c.label); });
      group.appendChild(b);
    });
    return group;
  }
  function setChipsDisabled(d) {
    root.querySelectorAll('.chips button').forEach(function (b) { b.disabled = d || state.chipsUsed; });
  }

  function renderAll() {
    log.textContent = '';
    state.messages.forEach(function (m) { log.appendChild(messageEl(m)); });
    log.scrollTop = log.scrollHeight;
  }
  function addMessage(m, extra) {
    state.messages.push(m);
    save();
    var node = messageEl(m);
    if (extra) node.querySelector('.bubble').appendChild(extra);
    log.appendChild(node);
    while (log.children.length > MAX_MESSAGES) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
  }

  function ensureWelcome() {
    if (state.messages.length) return;
    addMessage({ who: 'bot', text: CONFIG.welcome, links: [], kind: 'welcome' });
  }

  function setOpen(open, byUser) {
    state.open = open;
    save();
    panel.hidden = !open;
    wrap.classList.toggle('open', open);
    launcher.setAttribute('aria-expanded', open ? 'true' : 'false');
    updateModal();
    if (open) {
      ensureWelcome();
      log.scrollTop = log.scrollHeight;
      if (byUser) input.focus();
    } else if (byUser) launcher.focus();
  }
  function updateModal() { panel.setAttribute('aria-modal', state.open && mobile.matches ? 'true' : 'false'); }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false, true); return; }
    if (e.key !== 'Tab' || !mobile.matches) return; // full-screen on a phone: keep Tab inside the panel
    var f = Array.prototype.filter.call(panel.querySelectorAll('button, input, a[href]'), function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0];
    var last = f[f.length - 1];
    var active = root.activeElement;
    if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  }

  function clearConversation() {
    state.messages = [];
    state.introShown = false;
    state.chipsUsed = false;
    log.textContent = '';
    save();
    ensureWelcome();
    input.focus();
  }

  function typingEl() {
    return el('div', { class: 'msg bot typing', 'aria-hidden': 'true' }, [el('div', { class: 'bubble' }, [el('span'), el('span'), el('span')])]);
  }

  // what the API gets: only the visitor's own earlier turns (never what is displayed for the assistant)
  function priorTurns(current) {
    var users = state.messages.filter(function (m) { return m.who === 'user'; }).map(function (m) { return m.text; });
    if (users.length && users[users.length - 1] === current) users.pop();
    return users.slice(-HISTORY_TURNS).map(function (t) { return { role: 'user', text: t }; });
  }

  function setBusy(b) {
    busy = b;
    sendBtn.disabled = b;
    setChipsDisabled(b);
  }

  async function send(raw, retry) {
    var message = String(raw || '').trim().slice(0, 500);
    if (!message || busy) return;
    if (!retry) addMessage({ who: 'user', text: message, links: [], kind: 'answer' });
    setBusy(true);
    var typing = typingEl();
    log.appendChild(typing);
    log.scrollTop = log.scrollHeight;
    status.textContent = S.title + ' is typing';
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS);
    var outcome;
    try {
      var tz = '';
      try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* none */ }
      var body = { message: message, history: priorTurns(message), page: location.pathname.slice(0, 300) || '/', introShown: state.introShown };
      if (tz) body.timeZone = tz;
      var res = await fetch(API + '/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        credentials: 'omit', referrerPolicy: 'strict-origin', cache: 'no-store', signal: ctrl.signal
      });
      if (res.ok) {
        var data = await res.json();
        outcome = typeof data.reply === 'string' ? { ok: data } : { error: 'unavailable', retry: true };
      } else if (res.status === 429) outcome = { error: 'rateLimited' };
      else if (res.status === 503) outcome = { error: 'busy', retry: true };
      else if (res.status === 400 || res.status === 413 || res.status === 415) outcome = { error: 'tooLong' };
      else {
        if (res.status === 403) warn('the API refused this site (403): add ' + location.origin + ' to ALLOWED_ORIGINS');
        outcome = { error: 'unavailable', retry: true };
      }
    } catch (e) {
      outcome = e && e.name === 'AbortError' ? { error: 'timeout', retry: true } : { error: 'unavailable', retry: true };
    } finally {
      clearTimeout(timer);
    }
    if (typing.parentNode) typing.parentNode.removeChild(typing);
    status.textContent = '';
    setBusy(false);
    if (outcome.ok) {
      state.introShown = true;
      addMessage({ who: 'bot', text: outcome.ok.reply, links: apiLinks(outcome.ok.links), kind: 'answer' });
    } else {
      var retryBtn = null;
      if (outcome.retry) {
        retryBtn = el('button', { type: 'button', class: 'retry' }, ['Try again']);
        retryBtn.addEventListener('click', function () { if (busy) return; retryBtn.disabled = true; send(message, true); });
      }
      var errors = CONFIG.errors || BUILTIN.errors;
      var links = outcome.error === 'tooLong' ? [] : [CONFIG.contact || BUILTIN.contact];
      addMessage({ who: 'bot', text: errors[outcome.error] || BUILTIN.errors[outcome.error], links: links, kind: 'error' }, retryBtn);
    }
    if (state.open && root.activeElement === null) input.focus(); // keep typing after a reply
  }

  /* ---------- config from the API (chips and texts are edited on the server) ---------- */
  async function loadConfig() {
    try {
      var res = await fetch(API + '/config', { credentials: 'omit', referrerPolicy: 'strict-origin' });
      if (!res.ok) throw new Error(String(res.status));
      var c = await res.json();
      CONFIG = {
        welcome: typeof c.welcome === 'string' && c.welcome ? c.welcome : BUILTIN.welcome,
        chips: Array.isArray(c.chips) ? c.chips.filter(function (x) { return x && typeof x.label === 'string' && x.label.trim(); }).slice(0, 8) : [],
        privacy: c.privacy && typeof c.privacy.text === 'string' ? c.privacy : null,
        contact: safeLink(c.contact) ? c.contact : BUILTIN.contact,
        errors: c.errors && typeof c.errors === 'object' ? Object.assign({}, BUILTIN.errors, c.errors) : BUILTIN.errors
      };
    } catch (e) {
      warn('could not load ' + API + '/config; built-in texts used');
      CONFIG = BUILTIN;
    }
  }

  async function start() {
    load();
    build();
    var cfgReady = loadConfig();
    await cfgReady;
    renderPrivacy();
    renderAll();
    if (state.open || S.open) setOpen(true, false); // restored after navigating: do not steal focus
  }

  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
