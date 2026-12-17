# SignaTE chat widget: design

Status: design only, no code. Written 2026-12-12.
Scope: our own embeddable widget in `chatbot/widget/`, talking to the API in `chatbot/api/`. The site's current widget
(`assets/js/chatbot.js`) and every site file stay untouched; switching the site over is a later, separate step.

---

## 1. What the client pastes

One tag, anywhere in the page (end of `<body>` is best):

```html
<script src="https://signate.io/chat-api/widget.js" defer
        data-api="https://signate.io/chat-api"
        data-title="SignaTE Assistant"
        data-launcher="Ask SignaTE"
        data-position="right"
        data-primary="#c24e02"
        data-header="#011f42"
        data-site="https://signate.io"></script>
```

| Attribute | Default | Rule (invalid value -> default + one `console.warn` for the site admin) |
|---|---|---|
| `data-api` | required | `https://...`, or `http://localhost:*` / `http://127.0.0.1:*` for testing; no path tricks (`..`, query) |
| `data-title` | `SignaTE Assistant` | plain text, at most 60 characters |
| `data-launcher` | `Ask SignaTE` | plain text, at most 30 characters |
| `data-position` | `right` | `right` or `left` |
| `data-primary` | `#c24e02` | `#rgb` / `#rrggbb`; launcher, send button, visitor bubbles (white text on it) |
| `data-header` | `#011f42` | `#rgb` / `#rrggbb`; panel header (white text on it) |
| `data-site` | the page's own origin | base URL for the API's `/...` links (see 5.3); `https://` origin only |
| `data-nonce` | none | only for old browsers on a site with a strict CSP (see 4) |
| `data-open` | `false` | `true` opens the panel on load (demo page only; never on the live site) |

Colours are checked at start: white text on `data-primary` and `data-header` must reach WCAG contrast 4.5:1, else the
default is used. (The site's own launcher orange `#dd5802` gives 3.8:1 with white text, so it fails; its hover orange
`#c24e02` gives 4.8:1 and is the default. The navy `#011f42` gives 16:1.)

Settings are read from `document.currentScript` while the script runs; if a site loads it with `async`/as a module
(where that is empty), the script falls back to `script[data-api][src*="widget.js"]`. One widget per page: a second
tag does nothing.

**Recommended hosting:** the client's reverse proxy serves the API under the site's own origin (`/chat-api/` ->
`127.0.0.1:8798`). Then the widget, the API and the site share one origin: no CORS, no CSP changes, and the API's
`ALLOWED_ORIGINS` is just the site. A separate host (`https://chat.signate.io`) also works; then see section 4.

---

## 2. Files and server additions

| File | What |
|---|---|
| `chatbot/widget/widget.js` | the whole widget: one file, no build step, no dependencies, target under 25 KB unminified |
| `chatbot/widget/widget.css` | its styles, loaded into the Shadow DOM (see 4); same content is also embedded in `widget.js` |
| `chatbot/widget/demo.html` | local test page (section 9) |
| `chatbot/widget/serve-demo.js` | tiny Node static server for the demo (no dependencies) |

The API gets two small read-only routes:

| Route | Returns | Notes |
|---|---|---|
| `GET /widget.js` (and `/widget.css`) | the static files | `Cache-Control: public, max-age=3600`; the tag may add `?v=2` to force an update |
| `GET /config` | the widget's text and chips (below) | same origin check as `/chat`; `Cache-Control: max-age=300`; no visitor data |

`GET /config` (built from `config/suggested.json` and `config/texts.json`, so the client edits chips and wording in
one place, and a change needs no change to the tag):

```json
{ "v": 1,
  "welcome": "Hi! I'm the SignaTE Motor Intelligence Assistant. I can help you understand motor health monitoring, explore industry solutions, and estimate the impact of unplanned downtime.",
  "chips": [{ "label": "Explore Motor Monitoring" }, { "label": "Calculate Downtime Risk" }, { "label": "Explore Resources" }, { "label": "Book a Free Motor Health Check" }],
  "privacy": { "text": "Your questions are sent to the SignaTE assistant to answer them. Please don't include personal or confidential details.", "link": { "label": "Privacy Policy", "href": "/assets/pdfs/Tata-Elxsi-Privacy-Policy.pdf" } },
  "contact": { "label": "Contact the SignaTE team", "href": "/#contact" },
  "errors": { "unavailable": "...", "busy": "...", "rateLimited": "...", "tooLong": "...", "timeout": "..." } }
```

New `texts.json` keys: `welcome` (today's widget wording, copied), `privacyNote`, `links.privacy`, and the five
`errors.*` texts (proposed wording in section 6). They are validated at server start like the others. Only chip
**labels** go to the browser; what a chip does stays on the server.

If `/config` fails, the widget still works: it shows a one-line built-in welcome ("Ask a question about SignaTE.") and
no chips. That built-in line and the built-in error lines (used when the API is unreachable) are the only texts in
`widget.js`.

---

## 3. API contract (unchanged)

`POST {data-api}/chat` with `{ message, history, page, timeZone, introShown }` -> `{ reply, links }`, exactly as
`api/API.md` section 2. Widget side:

- `message`: the visitor's text (trimmed, at most 500 characters, the input enforces it) or a chip's label.
- `history`: the last 6 turns `{role, text}` (the server only uses the visitor's own turns).
- `page`: `location.pathname`. `timeZone`: `Intl.DateTimeFormat().resolvedOptions().timeZone`.
- `introShown`: `false` until the first reply of the session has been shown, then `true`. (The current widget detects
  the intro by searching reply text for "I can help you with:", which breaks if the wording changes.)
- One request at a time: Send and the chips are disabled while waiting.

---

## 4. Isolation, CSP and safety

- **Shadow DOM** on one host element (`<div id="signate-chat">` appended to `<body>`), `mode: 'open'` (easier to test;
  the site owns the page anyway). `:host { all: initial; }` resets inherited font and colour, so site CSS can neither
  break the widget nor be broken by it. Colours pass in as CSS custom properties.
- **Fonts:** system font stack only (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`). No web fonts, no CDN,
  no images: icons are inline SVG built with `createElementNS`.
- **CSP-friendly:** no `eval`, no `new Function`, no inline event handlers, no `style="..."` attributes (blocked by a
  strict `style-src`); styles go in through a constructed stylesheet (`adoptedStyleSheets`), which CSP does not block.
  Browsers without it (Safari before 16.4) get a `<link rel="stylesheet">` to `widget.css` from the API origin, or an
  inline `<style>` carrying `data-nonce` if given.
  - Same-origin hosting needs nothing beyond `script-src 'self'; connect-src 'self'`.
  - A separate API host needs `script-src`, `connect-src` (and `style-src` for the old-Safari fallback) to allow it.
- **No `innerHTML` anywhere.** Every server string goes in with `textContent`; structure is built with
  `createElement`. That also makes the widget compatible with Trusted Types (`require-trusted-types-for 'script'`).
  A test greps `widget.js` for `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` and `eval`.
- **Reply formatting** from plain text only: blank line -> new paragraph; lines starting `- ` -> a list (`<ul><li>`).
  Nothing else is interpreted (no markdown, no auto-linking of URLs or emails in reply text).
- **Links** (from `links[]` only; at most 8 shown):
  - `href` must match `^/(?!/)` or `^mailto:[^\s@]+@[^\s@]+$`; anything else is dropped (and counted in a console warning).
  - `/...` is resolved against `data-site` with `new URL(href, site)`; the result must keep the site's origin.
  - Same origin as the page: same tab. Different origin (widget exported to another site): new tab with
    `rel="noopener noreferrer"`. `mailto:` as is.
  - Label via `textContent`, at most 120 characters.
- **Requests:** `fetch` with `credentials: 'omit'` (no cookies sent to the API), `referrerPolicy: 'strict-origin'`,
  `cache: 'no-store'`, `Content-Type: application/json`.

---

## 5. Behaviour

### 5.1 Layout
- **Launcher:** a fixed round button with icon + `data-launcher` text, bottom-right (or left), 20 px from the edges,
  respecting `env(safe-area-inset-*)`. `z-index: 2147483000`.
- **Panel (desktop, 640 px and wider):** 380 x min(600 px, 80vh), anchored above the launcher.
  - Header: title + "Clear conversation" + close.
  - Message log.
  - Chips under the welcome message.
  - Input + Send.
  - Privacy line under the input.
- **Mobile (under 640 px):** the panel fills the screen (`100dvh`, so the on-screen keyboard does not hide the input),
  launcher hidden while open. Touch targets at least 44 x 44 px; text at least 16 px in the input, so iOS does not zoom.

### 5.2 Conversation
- **On first open:** the welcome text from `/config` and the chips. Chips stay in the log where they appeared (not
  repeated after every answer).
- **Clicking a chip** posts its label exactly as if typed (the server recognises it); the chip row is then disabled.
- **Typing indicator:** three animated dots in a bot bubble while waiting (dots are `aria-hidden`; screen readers hear
  "SignaTE Assistant is typing" once). No animation with `prefers-reduced-motion`.
- **Timeout 30 s** (`AbortController`), matching today's widget. The server's own deadline is 25 s, so a timeout
  normally means the network or the server is down.

### 5.3 Errors (no keyword fallback; reasoning in section 7)

| What happened | Visitor sees (from `/config` `errors`, built-in copy if `/config` also failed) | Plus |
|---|---|---|
| network error, timeout, 5xx | `unavailable`: "The assistant isn't available right now. The SignaTE team can help you directly." | contact link + "Try again" button (re-sends the same message) |
| 503 | `busy`: "The assistant is busy right now. Please try again in a moment, or contact the SignaTE team directly." | contact link + "Try again" |
| 429 | `rateLimited`: "You've sent a lot of questions in a short time. Please wait a few minutes, or contact the SignaTE team directly." | contact link (no "Try again") |
| 400 / 413 | `tooLong`: "That message couldn't be sent. Please shorten it and try again." | none |
| 403 | `unavailable` | `console.warn` for the site admin: "origin not allowed: add it to ALLOWED_ORIGINS" |

An error message is marked as an error for screen readers (it is announced in the same polite log).

---

## 6. Accessibility

- **Launcher:**
  - a real `<button>` with a visible label;
  - `aria-expanded` and `aria-controls`;
  - the keyboard can reach it in page order (no positive `tabindex`).
- **Panel:**
  - `role="dialog"`, `aria-labelledby` = the title;
  - non-modal on desktop (`aria-modal="false"`: the page stays usable);
  - modal on mobile full-screen: `aria-modal="true"`, and Tab / Shift+Tab stay inside the panel.
- **Focus:**
  - Opening moves focus to the input.
  - Esc or the close button closes the panel and returns focus to the launcher.
  - After a reply arrives, focus stays in the input, so the visitor can keep typing.
  - Visible focus ring on every control (`:focus-visible`, 2 px, contrast at least 3:1).
- **Log:**
  - `role="log"`, `aria-live="polite"`, `aria-relevant="additions"`.
  - Each message starts with a visually hidden "You said:" / "SignaTE Assistant:".
  - Links and "Try again" are ordinary focusable elements inside the message.
- **Chips:**
  - a `role="group"` labelled "Suggested questions";
  - buttons, operable with Enter and Space.
- **Input:** a labelled `<input>` (visually hidden label "Your question"), `maxlength="500"`; Enter sends.
- **Colours and text:**
  - contrast checked at start (section 1);
  - layout works at 200% zoom and 320 px width;
  - no information by colour alone.
- **Motion:** none with `prefers-reduced-motion: reduce` (dots, open/close transition).
- **Checked with:** keyboard only, NVDA + Firefox, VoiceOver + Safari (macOS and iOS), TalkBack + Chrome, and an axe
  browser-extension scan of the demo page (a tool used by hand, not a dependency).

---

## 7. Decisions and recommendations

**No keyword fallback (recommended).** When the API is down the widget says so and offers the contact link, instead of
guessing an answer from keywords:
- The fallback answers today live in `assets/js/chatbot.js` as a second copy of site facts. That copy goes stale with
  every content change, and nothing checks it the way the API checks every answer.
- An outage is rare and short (the API's deadline, queue and rate limit already return 503/429 quickly), and "contact
  the team" is the honest reply.
- The chips still give the visitor something to click once the API is back.

**Conversation kept in `sessionStorage` (recommended), nothing else stored.**
- Why: answers link to other pages of the site, and an in-memory conversation (as today) is lost the moment the visitor
  follows one. `sessionStorage` keeps it while the visitor moves around the site in that tab.
- What is stored, under one key `signate-chat-v1`:
  - the shown messages (text and validated links), at most 30, oldest dropped;
  - whether the panel is open;
  - whether the first reply has been shown.
- Not stored:
  - the visitor's identity, or anything else;
  - cookies, `localStorage` or IndexedDB;
  - anything sent to third parties.
- It ends when the tab closes. It stays in the visitor's own browser, for the same site only.
- "Clear conversation" empties it at once.
- If storage is unavailable (private mode, blocked), the widget works in memory only.
- Corrupt or old-version data is discarded.

**Privacy note**, always visible under the input (from `/config`):
- Wording: "Your questions are sent to the SignaTE assistant to answer them. Please don't include personal or
  confidential details." plus the Privacy Policy link (the PDF the site already links from its enquiry form).
- This matches what the server does: no visitor text or IP in its logs (verified in `eval/api-eval.js`), typed
  questions not cached (`CACHE_TYPED=0`), no accounts.

---

## 8. How the client adds it to a site

1. Deploy the API (`chatbot/api`, see the deployment notes to come) and route `/chat-api/` on the site's reverse
   proxy to it. Put the site origin in `ALLOWED_ORIGINS`.
2. Paste the `<script>` tag (section 1) into the page template, before `</body>`, on every page that should show
   the assistant.
3. If the site has a Content-Security-Policy and the API is on another host, add that host to `script-src` and
   `connect-src` (and `style-src` for old Safari).
4. When switching the SignaTE site itself: remove the old `<script src="/assets/js/chatbot.js">` tag from the pages
   that carry it (the client's step, not ours) and add the new tag instead; the old widget's CSS can stay until a later
   clean-up.
5. To change chips or wording later: edit `config/suggested.json` / `config/texts.json` on the server and restart. Pages
   pick it up within 5 minutes (the `/config` cache time), with no change to the site.

---

## 9. Testing

`node chatbot/widget/serve-demo.js` serves `chatbot/widget/` at `http://localhost:8080`, and prints the matching API
command: `ALLOWED_ORIGINS=http://localhost:8080 node chatbot/api/server.js`.

`demo.html` is deliberately hostile, to prove isolation:
- **A strict CSP** in a `<meta>` tag: `default-src 'none'; script-src 'self' http://localhost:8798;
  connect-src http://localhost:8798; style-src 'self'`, with no `'unsafe-inline'`. Any inline style or script in the
  widget would fail visibly in the console.
- **Aggressive site CSS:** `* { font: 30px serif !important; color: red !important; }`, `button { display: none; }`
  and `div { position: static !important; }`. The widget must look and work exactly the same.
- **A long scrolling page with its own fixed footer**, to check stacking and the mobile keyboard.
- **Two tags on the page**, to check "one widget per page".

Test list (manual, recorded in `chatbot/widget/TESTS.md` when built):

| # | Test | Pass when |
|---|---|---|
| 1 | Embed with defaults, then each `data-` attribute, then invalid values | invalid -> default + one warning |
| 2 | Chips from `/config`; change `suggested.json`, restart API, reload | new chips appear; `/config` down -> built-in welcome, no chips |
| 3 | Each chip and a typed question | same replies as `api/selftest.js` |
| 4 | API stopped / `RATE_LIMIT_PER_IP=2` / `REQUEST_DEADLINE_MS` short / 20 KB message | messages from 5.3, "Try again" works |
| 5 | Timeout: API that never answers (a stub port) | message after 30 s, input usable again |
| 6 | Hostile reply text (`<img onerror>`, `javascript:` and `//evil` links) via a stub API | shown as plain text; bad links dropped |
| 7 | Navigate via an answer link | conversation still there; gone after closing the tab; "Clear" empties it |
| 8 | Keyboard only; NVDA, VoiceOver, TalkBack; axe scan | full flow without a mouse; no axe violations |
| 9 | 360 x 640 and 390 x 844 (device emulation), a real iPhone and an Android phone | full-screen panel, input visible above the keyboard |
| 10 | Chrome, Edge, Firefox, Safari 16.4+ (and Safari 15 for the stylesheet fallback) | same look and behaviour |
| 11 | Grep `widget.js` for `innerHTML` / `eval` / `document.write` / `insertAdjacentHTML` | none found |
| 12 | Network tab | only `widget.js`, `/config`, `/chat`; no cookies; no third-party requests |

Automated browser tests (e.g. Playwright) would need a dev dependency; recommended only if the widget changes often.

---

## Open points for the client

1. The public URL of the API: same origin under `/chat-api/` (recommended) or a separate host.
2. Brand colours: confirm `#c24e02` (accessible orange) for buttons instead of today's `#dd5802`.
3. Privacy wording and link: confirm the text and that the Privacy Policy PDF is the right target.
4. Whether the assistant should open by itself on any page (recommended: never).
