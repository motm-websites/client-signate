# SignaTE Chatbot ("Ask SignaTE")

Everything about the website's chat assistant: how it works, where it runs, how to update it and how to debug it.

**Status (19 Nov 2026):** AI mode is live on https://signate.b2botix.ai, using OpenAI through our own server on the VPS. If that server is down or the key is removed, the chatbot automatically falls back to its built-in keyword answers, so the site never breaks.

---

## 1. How it works

```
Visitor's browser                          VPS (srv994268, 72.60.99.90)                     OpenAI
─────────────────                          ────────────────────────────                     ──────
assets/js/chatbot.js  ── POST signate-chat.b2botix.ai/api/chat ──▶  Caddy  ──▶  signate-chat (Node, port 8797)  ──▶  moderation
        ▲                                                       │                          ──▶  answer   (gpt-4.1-mini)
        │                                                       │                          ──▶  fact check (gpt-4.1)
        └──────────── { reply, links } ◀────────────────────────┘
        (on any error: falls back to the keyword answers inside chatbot.js)
```

1. `partials/head.html` sets `window.SIGNATE_CHAT_ENDPOINT = 'https://signate-chat.b2botix.ai/api/chat'` on every page. The deploy stamps it into each page's `<head>`.
2. `assets/js/chatbot.js` sends `{ message, history (last 6 turns), page }` to that address (a cross-site request; the server answers the CORS preflight for `ALLOWED_ORIGINS` only).
3. Caddy (site `signate-chat.b2botix.ai`) forwards `/api/chat` to the Node server on `127.0.0.1:8797`. Every other path returns 404.
4. The server answers **only** from `chat-server/knowledge.json`, which holds the text of the website itself.
5. If the request fails (server down, timeout, rate limit, OpenAI error), the browser answers from the keyword list in `chatbot.js` instead.

### Guardrails, in order (all in `chat-server/chat.js`)

| # | Guardrail | What happens when it fails |
|---|-----------|----------------------------|
| 1 | Input cleaning: 500-character limit, at most 6 history turns, control and bidi characters removed, forged roles dropped | Input is trimmed |
| 2 | OpenAI moderation on the question | Fixed "I can't help with that" reply |
| 3 | The answer model returns strict JSON: `status`, `answer`, `sources`, `refer_to_team`. `sources` must be one of the site's real URLs (enum). | — |
| 4 | Only `status: "answered"` shows model text. `off_topic`, `not_in_content` and `greeting` get **fixed, server-written replies** | Fixed reply |
| 5 | Code checks on the answer: length; no URLs or HTML; no e-mail except products@tataelxsi.co.in; English only; no "not mentioned in the information" talk; **every number must appear on the website** | Fixed "I don't have approved information" reply |
| 6 | Fact check by a stronger model: every claim needs an exact quote from the website, and the code checks that each quote is really on the site (80% word-for-word minimum) | One rewrite with the problems listed; if it still fails, fixed reply |
| 7 | "The SignaTE team can confirm the details for your site." is added by the server, never written by the model | — |
| 8 | Rate limits: 20 questions per IP per 10 minutes, plus a daily cap | HTTP 429, so the browser uses keyword answers |
| 9 | Only `ALLOWED_ORIGINS` may call the API | HTTP 403 |

The server never logs visitors' messages.

---

## 2. Files

| File | Purpose |
|------|---------|
| `assets/js/chatbot.js` | Chat widget in the browser, plus the keyword fallback answers (`KB`) |
| `assets/css/site.css` | Widget styles (search for `CHAT ASSISTANT`) |
| `partials/head.html` | Sets `window.SIGNATE_CHAT_ENDPOINT`. Remove the line to turn AI mode off |
| `chat-server/chat.js` | All guardrails, prompts and OpenAI calls |
| `chat-server/server.js` | HTTP server: CORS, rate limits, daily cap, `/healthz` |
| `chat-server/knowledge.json` | **Generated.** The website text the AI may use. Never edit by hand |
| `chat-server/.env.example` | List of settings (the real `.env` is never committed) |
| `chat-server/signate-chat.service` | systemd unit used on the VPS |
| `tools/build-chat-knowledge.js` | Builds `knowledge.json` from the published pages |
| `tools/test-chat.js` | Guardrail tests with a fake OpenAI (no key, no cost) |
| `tools/eval-chat.js` | About 75 real questions through OpenAI; prints every answer for review |
| `assets/pdfs/` | Official Tata Elxsi Privacy Policy and Cookie Policy (footer, forms and cookie banner link here). They do not mention the chatbot, so the chat window itself says questions go to OpenAI (`sc-foot` in `chatbot.js`) |

---

## 3. Settings (`.env`)

| Setting | Live value | Meaning |
|---------|-----------|---------|
| `OPENAI_API_KEY` | (secret) | OpenAI key. Lives only in `/opt/signate-chat/.env` on the VPS |
| `OPENAI_MODEL` | `gpt-4.1-mini` | Writes the answers |
| `OPENAI_VERIFY_MODEL` | `gpt-4.1` | Fact check. Keep it the stronger model |
| `ALLOWED_ORIGINS` | `https://signate.b2botix.ai` | Sites allowed to call the API (comma separated, no trailing slash) |
| `PORT` | `8797` | **Not 8787**: another app on the VPS already uses 8787 |
| `HOST` | unset (`127.0.0.1`) | Listens on the VPS only, so it can't be reached from outside except through Caddy. Leave unset |
| `TRUST_PROXY` | `1` | Behind Caddy, so the visitor IP comes from `X-Forwarded-For` |
| `RATE_LIMIT_PER_IP` / `RATE_LIMIT_WINDOW_MIN` | `20` / `10` | Per-visitor limit |
| `DAILY_REQUEST_LIMIT` | `500` | Hard cap per day (caps OpenAI spend) |
| `VERIFY_ANSWERS` | `1` | Fact check on. Do not turn it off in production |
| `LOG_REJECTIONS` | unset | Set to `1` to log rejected AI answers (site content only) while debugging |

---

## 4. Production setup on the VPS

| What | Where |
|------|-------|
| Server code | `/opt/signate-chat/` (`chat.js`, `server.js`, `knowledge.json`, `.env`) |
| Service | `signate-chat` (systemd, unit file `/etc/systemd/system/signate-chat.service`), runs as a throwaway user with a read-only filesystem |
| Port | `8797` |
| Caddy file for the chat API | `/etc/caddy/sites/signate-chat-api.caddy` (site `signate-chat.b2botix.ai`, wildcard DNS already points it at the VPS). **Do not put the proxy in `signate.caddy`**: the deploy service regenerates that file on every push and removes extra lines (this happened once on 19 Nov 2026). |
| Website Caddy file | `/etc/caddy/sites/signate.caddy`. Managed by the deploy service; leave it alone. Old backup: `/root/signate.caddy.backup` |
| Static site root | `/var/www/sites/signate` (deployed from GitHub `main` by the deploy service) |

The GitHub repo is private, so the VPS downloads the server files from the live site itself. They are deployed as static files under `/chat-server/`. `.env` is never committed, so it is never published.

### First-time install (already done; kept for reference or a new server)

```bash
mkdir -p /opt/signate-chat && cd /opt/signate-chat
for f in chat.js server.js knowledge.json signate-chat.service; do curl -fsSO https://signate.b2botix.ai/chat-server/$f; done
cp /path/to/your/.env /opt/signate-chat/.env      # or create it from .env.example
chmod 600 /opt/signate-chat/.env
cp signate-chat.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now signate-chat
curl localhost:8797/healthz                         # prints: ok
# Caddy: the chat API gets its own file, so website deploys never overwrite it
cat > /etc/caddy/sites/signate-chat-api.caddy <<'EOF'
signate-chat.b2botix.ai {
	handle /api/chat {
		reverse_proxy 127.0.0.1:8797
	}
	handle {
		respond 404
	}
}
EOF
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
# check from anywhere: should return 204
curl -s -o /dev/null -w "%{http_code}\n" -X OPTIONS -H "Origin: https://signate.b2botix.ai" -H "Access-Control-Request-Method: POST" https://signate-chat.b2botix.ai/api/chat
```

Needs Node 18 or newer (the VPS has v22). There are no npm packages.

---

## 5. Common tasks

### Update the server after a code change in `chat-server/`
1. Push to `main`. The deploy publishes the new files to the site.
2. On the VPS:
   ```bash
   cd /opt/signate-chat
   for f in chat.js server.js knowledge.json; do curl -fsSO https://signate.b2botix.ai/chat-server/$f; done
   systemctl restart signate-chat && sleep 2 && curl localhost:8797/healthz
   ```

### Website content changed (the chatbot must know about it)
1. Generated pages: `node tools/build-pages.js` also rebuilds `knowledge.json`.
   Hand-edited `index.html` or `platform/index.html`: run `node tools/build-chat-knowledge.js`.
2. `node tools/build-chat-knowledge.js --check` confirms the knowledge file is up to date.
3. Push, then copy `knowledge.json` to the VPS and restart (see above).
If you skip this, the chatbot keeps answering from the old content.

### Change or remove the OpenAI key
```bash
nano /opt/signate-chat/.env          # edit OPENAI_API_KEY
systemctl restart signate-chat
```
If you delete the key on OpenAI without replacing it, every request fails with 401 and the site falls back to keyword answers. Nothing breaks, but it is no longer AI.

### Turn AI mode off completely
1. Empty `partials/head.html`, run `node tools/build-pages.js`, then push. The chat window then shows the built-in answers and its OpenAI note disappears automatically.
2. On the VPS: `systemctl disable --now signate-chat`, run `rm /etc/caddy/sites/signate-chat-api.caddy`, then `systemctl reload caddy`.

### Change limits or models
Edit `/opt/signate-chat/.env`, then run `systemctl restart signate-chat`.

---

## 6. Debugging

### Quick health checks
```bash
# on the VPS
systemctl status signate-chat --no-pager
journalctl -u signate-chat -n 50 --no-pager      # errors and "[chat] rejected: ..." lines
curl localhost:8797/healthz

# from anywhere: one real question through the live site
curl -s -X POST https://signate-chat.b2botix.ai/api/chat \
  -H "Content-Type: application/json" -H "Origin: https://signate.b2botix.ai" \
  -d '{"message":"What is SignaTE?","history":[],"page":"/"}'
```

### Symptoms

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Chat header says "Guided answers from SignaTE product information" (not "AI assistant") | Browser has the old page, or `partials/head.html` is missing the endpoint line | Ctrl+F5; check that the page source contains `SIGNATE_CHAT_ENDPOINT` |
| Header says "AI assistant" but answers look like the old keyword ones | API call failing, so the browser falls back | Browser DevTools → Network → `/api/chat`, then check the status code below |
| `/api/chat` returns **404** with an empty body | Missing chat Caddy file, or the website is calling the wrong address | Check `/etc/caddy/sites/signate-chat-api.caddy` exists (recreate it from section 4), then `systemctl reload caddy`; check the endpoint in `partials/head.html` |
| **502** | Node server down, or OpenAI failed | `journalctl -u signate-chat`; `OpenAI ... returned 401` means a bad or deleted key, `429` means OpenAI quota or billing |
| **403** | The request came from a site not in `ALLOWED_ORIGINS` | Add the origin to `.env` and restart |
| **429** | Per-IP limit or daily cap reached | Wait, or raise the limits in `.env` |
| Service keeps restarting, log shows `EADDRINUSE` | Port taken | Choose a free port (`ss -ltn`), update `PORT` in `.env` and in `signate-chat-api.caddy`, restart both |
| A correct question gets "I don't have approved information" | The fact check rejected the draft twice, or the fact isn't on the website | Set `LOG_REJECTIONS=1`, restart, ask again, and read the `[chat] rejected: verify ...` line in the journal. If the fact is missing from `knowledge.json`, rebuild it |
| The bot says something the site doesn't | Guardrail gap | Add the question to `tools/eval-chat.js`, tighten `ANSWER_RULES` or `VERIFY_RULES` in `chat.js`, and rerun the evaluation |

### Reproduce locally (Windows dev PC)
Node isn't installed on the dev PC; VS Code's bundled Node works:
```bash
export ELECTRON_RUN_AS_NODE=1
N="/c/Users/Admin/AppData/Local/Programs/Microsoft VS Code/Code.exe"
"$N" tools/test-chat.js                 # guardrail tests, free
"$N" tools/eval-chat.js 5               # first 5 real questions (needs chat-server/.env)
"$N" tools/eval-chat.js                 # all ~75; results in chat-server/eval-results.json
```
With a normal Node install, use `node tools/...` instead.

---

## 7. Before changing prompts or guardrails

1. `node tools/test-chat.js` must pass.
2. Run `node tools/eval-chat.js` and **read every answer**, not just the pass count. Expect 73–74 of 74. A careful hand-over to the team on a borderline question is acceptable; an invented fact is not.
3. Never put the API key in any file under `assets/`, `partials/` or anything committed. Anything in the repo is published on the website.
4. The chat window note (`sc-foot` in `assets/js/chatbot.js`) tells visitors their questions go to OpenAI. The site has no privacy page of its own any more (the footer links to the Tata Elxsi PDFs), so keep that note accurate if what the chat sends changes.

Cost guide: each answered question makes about 3 OpenAI calls and costs well under 1 US cent with `gpt-4.1-mini` plus `gpt-4.1`. A full evaluation run costs a dollar or two.
