# client-signate

Static site for SignaTE (A Tata Elxsi Product). There is no build step at deploy time: every page is a committed `.html` file.

## Editing

- **Header and footer:** edit `partials/header.html` and `partials/footer.html`. The deploy step copies them into every page. Preview locally with `node .lpb/preview.js`.
- **Homepage and platform page:** edit `index.html` and `platform/index.html` directly.
- **Industry, resources and privacy pages:** these are generated. Edit `tools/content/industries.js` or `tools/content/resources.js`, then run:

  ```
  node tools/build-pages.js
  ```

  This rewrites `industries/`, `resources/` and `privacy/`, and copies the current header and footer into every page. Commit the output.
- **Styles:** `assets/css/site.css`. **Scripts:** `assets/js/site.js` (forms, tabs, filters), `assets/js/roi.js` (calculators), `assets/js/chatbot.js` (assistant).
- **Cookie consent:** `assets/js/site.js` shows the banner and stores the choice. Add any analytics or tracking script as `<script type="text/plain" data-consent="analytics" ...>` so it only runs after the visitor accepts, update `/privacy/` (in `tools/build-pages.js`), and bump `CONSENT_VERSION` so visitors are asked again.

## Checks

```
node tools/check-links.js   # every internal link, image and anchor exists
node tools/test-roi.js      # ROI calculator formulas
node tools/test-chat.js     # chat assistant guardrails (no API key needed)
node tools/build-chat-knowledge.js --check   # chat knowledge matches the pages
```

## Chat assistant (OpenAI)

Without a backend, the assistant answers from approved website content using keyword matching. `chat-server/` is the AI backend: a dependency-free Node server (Node 20.6+) that answers **only** from the website's own text.

- **Knowledge:** `chat-server/knowledge.json` is generated from the published pages, the ROI calculators and the assistant's approved answers. `node tools/build-pages.js` refreshes it. After editing `index.html` or `platform/index.html` by hand, run `node tools/build-chat-knowledge.js`. If it is stale, the assistant can't know about the change.
- **Guardrails** (see the top of `chat-server/chat.js`):
  - OpenAI moderation runs on every question.
  - The model returns strict JSON, and its sources must be real site URLs.
  - Off-topic and unknown questions get fixed, pre-written replies.
  - Answers are rejected if they contain URLs, other e-mail addresses, or numbers that aren't on the site.
  - A second, stronger model (`OPENAI_VERIFY_MODEL`, default `gpt-4.1`) fact-checks every claim. It must quote the website for each claim, and the code confirms the quote is really on the site. A failed answer gets one rewrite; if that fails too, the visitor gets a fixed hand-over to the team.
  - Answers are English only, and "the SignaTE team can confirm…" is added by the server, never written by the model.
  - Rate limits and a daily cap limit spend.
  - If anything fails, the browser falls back to the keyword answers.
- **Run:** copy `chat-server/.env.example` to `chat-server/.env`, fill it in, then `node --env-file=chat-server/.env chat-server/server.js`. Put it behind HTTPS (e.g. nginx with `TRUST_PROXY=1`). The API key stays on the server only.
- **Go live:**
  1. Deploy the server.
  2. Add `<script>window.SIGNATE_CHAT_ENDPOINT = 'https://<chat-host>/api/chat';</script>` to `partials/head.html`.
  3. Set `CHAT_AI_ENABLED = true` in `tools/build-pages.js` and rebuild, so the privacy policy describes the AI chat.
  4. Bump `CONSENT_VERSION` in `assets/js/site.js`.
- **Test:** `node tools/test-chat.js` checks the guardrails with a fake OpenAI. `node tools/eval-chat.js` asks about 75 real questions through OpenAI (normal, unanswerable, off-topic and attacks) and prints every answer for review. It needs `chat-server/.env` and costs a dollar or two per run. Rerun it after any content or prompt change.
