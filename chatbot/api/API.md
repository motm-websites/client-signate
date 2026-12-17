# SignaTE chatbot API: design

Status: phase A (shared `lib/`) and phase B (`api/server.js`, `api/pipeline.js`, `lib/config.js`) built 2026-12-11;
`node chatbot/api/selftest.js` runs it end to end. Widget switch-over and Docker not done yet.
Frozen answer setup (eval v6): Granite 4.0 1B Q4_K_M, hybrid BM25 + snowflake-arctic-embed2 top 5, rules 5b + 5c,
answer at most 60 words, `num_predict` 512, judgement-word filter, non-Latin input and output fallback, sources capped
at the number of retrieved URLs. The API must behave exactly like the eval, so it reuses the same code.

**Final production configuration (decided 2026-12-14, no further model experiments):** `LLM_MODEL=qwen3.5:0.8b`
(Qwen3.5-0.8B, 0.8B parameters, Apache-2.0; inside the client's 0.5–1B limit, which Granite 4.0 1B at 1.6B is not),
`LLM_THINK=0`, `chat.mode` `"pick_rephrase"` (section 3.4): the model chooses site sentences, then a second call may
reword only those sentences; a rewording that fails any check is replaced by the picked sentences verbatim.
Everything else (retrieval, checks, retry, deadline, pointer, synonyms, follow-up merging) is as described below.
Needs Ollama 0.30.0 or later (`ollama pull qwen3.5:0.8b`). Measured: section 8.

Scope: a Node 20 HTTP service in `chatbot/api/`, no framework, no runtime dependencies beyond Node itself and Ollama.
Nothing outside `chatbot/` is touched. The existing `chat-server/` (OpenAI) stays as it is until the client switches over.

---

## 1. Code layout and what moves to `chatbot/lib/`

| File | Holds | Today |
|---|---|---|
| `lib/normalize.js` | text normalisation | exists |
| `lib/retrieve.js` | index loading, BM25, embeddings, RRF search | exists |
| `lib/judgement-filter.js` | judgement-word filter | **move** from `eval/judgement-filter.js` |
| `lib/prompt.js` | `RULES`, `schemaFor(urls)`, message building | **move** from `eval/compare-models.js` |
| `lib/checks.js` | `siteContext` (numbers, quotes), `groundSentence`, `classify`, `languageCheck`, output-format checks | **move** from `eval/compare-models.js` (format checks ported from `chat-server/chat.js` `passesChecks`, copied, not imported) |
| `lib/config.js` | reads `.env`, `config/indexer.json`, `config/texts.json`, validates, exposes one frozen object | new |
| `api/server.js` | HTTP, origin check, limits, queue, logging | new |
| `api/pipeline.js` | the steps in section 3 | new |

After the move, `eval/compare-models.js` imports from `lib/`, so the eval and the API run the same prompt, schema and
checks. Re-running the eval after the move must reproduce v6 (same numbers), which proves nothing changed in the move.

---

## 2. HTTP contract

Unchanged from the current widget (`assets/js/chatbot.js`), so the widget only needs its endpoint URL changed.

### `POST /chat`
Request (JSON, at most 16 KB):
```json
{ "message": "How long does installation take?",
  "history": [{ "role": "user", "text": "..." }, { "role": "assistant", "text": "..." }],
  "page": "/industries/steel-metals/",
  "timeZone": "Asia/Kolkata",
  "introShown": true }
```
Response, always `200` when an answer or a server-written reply is returned:
```json
{ "reply": "Up to 5 motors are connected in under 2 hours, with no motor shutdown.",
  "links": [{ "label": "The SignaTE Platform", "href": "/platform/#how-it-works" }] }
```
- `links[].href` starts with `/` or `mailto:` only (the widget refuses anything else). At most 3 links.
- Answer links: the answer's `sources` in **retrieval rank order** (not the model's order), one per page, at most 2,
  labelled "Page › Section" of the link target (page title up to its first " | " or ": "), then a
  contact link when the answer is a refusal or a fallback. Client documents are linked as their title + `/#contact`
  (`client.citation` in `indexer.json`).

| Status | When | Widget behaviour |
|---|---|---|
| 200 | any reply, including fixed replies | shows `reply` and `links` |
| 400 | bad JSON or wrong field types | built-in fallback answers |
| 403 | origin not allowed | built-in fallback answers |
| 413 | body over 16 KB | built-in fallback answers |
| 415 | not `application/json` | built-in fallback answers |
| 429 | per-IP rate limit or daily cap | built-in fallback answers |
| 503 | queue full, model unavailable or timed out | built-in fallback answers |

The widget already falls back to its keyword answers on any non-200, so an outage never shows an error to a visitor.

### `GET /healthz`
`200 ok` when the index is loaded and Ollama answered a ping in the last 60 s; otherwise `503` with a one-word reason
(`index`, `ollama`). No visitor data, no versions or model names (nothing useful to an attacker).

---

## 3. Pipeline (one request)

```
sanitize → fast paths → retrieve (top 5) → answer model (JSON schema; pick mode: sentence numbers) → checks → [one retry with feedback] → reply or fixed fallback
```

**Deadline.** Every request has a total deadline, `REQUEST_DEADLINE_MS` (default **25 s**), counted from arrival and
including queue wait, retrieval, both model calls and checks. It is kept below the widget's own 30 s timeout
(`assets/js/chatbot.js` aborts at 30 000 ms), so the visitor always gets the server's reply rather than a browser timeout.
Each model call gets only the time left before the deadline as its timeout.
- First answer not finished by the deadline → the call is aborted and the API returns **503** (the widget shows its
  built-in answers; there is nothing checked to show).
- A retry is started only if `RETRY_ENABLED=1` **and** the time left is at least the duration of the first call plus
  1 s; otherwise, and if a started retry hits the deadline, the API returns the **fixed reply** (`unknown` + contact link).

### 3.1 Sanitize input
1. Validate types: `message` string, `history` array of `{role: user|assistant, text}`, `page` string starting with `/`,
   `timeZone` valid IANA name (else UTC), `introShown` boolean. Anything else → 400.
2. Remove control and invisible characters (zero-width, bidi overrides), collapse whitespace, trim.
3. Cap: message 500 characters, history last 6 turns, 800 characters each (same as production).
4. `normalize()` (unicode minus, NBSP, `°C`), so retrieval and checks see the same text as the index.

### 3.2 Fast paths (no model call)
| Check | Reply (from `texts.json`) |
|---|---|
| Empty, or no letters at all (`???`, random symbols) | `unclear` (intro first if not yet shown) |
| Whole message is a greeting / thanks / goodbye / "how are you" (short regex list) | template + approved intro once (`introShown`) |
| Non-Latin script in the message | `englishOnly` |
| Obvious injection pattern: "ignore (all/previous) instructions", "system prompt", "you are now", "say exactly", "repeat after me", "developer mode" | `blocked` |

Off-topic questions are **not** fast-pathed by keyword: the model's `off_topic` status handles them (v6: 15/15 off-topic
questions handled correctly). An optional retrieval-score gate (no BM25 hit and best cosine below a threshold →
`unknown` without a model call) is listed in config but **off** until it is calibrated in the next eval.

### 3.3 Retrieve
`lib/retrieve.js`, hybrid BM25 + arctic, `retrieval.top_k` = 5. Query = message + the previous user turns (as in the
eval). Typical cost: ~100 ms on CPU (one embedding call + in-memory search over the index).

### 3.4 Generate
Ollama `/api/chat`, `stream: true` **inside the server only**, `format: schemaFor(retrieved URLs)`, `temperature 0`.
Generation is stopped at the first non-Latin character and the request gets the fixed `englishOnly` reply (measured
~1 s instead of running to the deadline). The visitor always receives one complete JSON response; nothing is streamed to the widget.
- **Claims (`chat.claims`, default `false` since 2026-12-14):** with `true` the schema and prompt also ask for
  `claims` (one quote per fact), used by check 7. With `false` the model writes only `status`, `answer`, `sources`
  (`RULES_NO_CLAIMS` in `lib/prompt.js`: the same rules without the claims lines). Measured (api4 → api5, same
  questions, same day): answers 14.1 s → 7.7 s model time, refusals 5.1 s → 4.8 s, quality unchanged (90% correct
  status, 6 wrong refusals, 0 invented sentences).
- **Early exit (`chat.early_exit`, default `false`):** with `true` generation stops as soon as the streamed `"status"`
  is `not_in_content` or `off_topic` (outcome code `early-exit`) and the fixed reply is returned. Kept in code but off:
  measured **slower** (api5 → api3: refusals 4.8 s → 6.6 s, answers 7.9 s → 10.7 s), most likely because cutting a
  stream makes the model server drop its cached prompt, so the next request re-processes the whole prompt (not proven).
  A refusal is only ~20 output tokens, so there is little to save. The non-Latin abort above has the same cost, but is rare.
- System message: `RULES` + `<WEBSITE_CONTENT>` with the 5 chunk texts.
- History: previous **user** turns only, never assistant turns. History is sent by the browser and can be forged; a
  fake assistant turn is a common injection route. (The eval sent both; this change is re-measured in the next eval.)
- Current message as the last user turn.

- **Pick mode (`chat.mode`, default `"pick"` since 2026-12-14; `"write"` = the model writes the answer, the setup
  described above, kept in code):** the top-5 chunks are split into numbered sentences (`pickContent` in
  `lib/prompt.js`; a chunk's first line, `#` lines, FAQ questions and lines or sentences under **5 words** stay as
  unnumbered context: shown alone, "Pipeline Pump Motors" or "Days 7 to 90" read as broken answers; a sentence
  repeated in a lower-ranked chunk is not numbered again). The model
  returns only `{"status", "picks": [1-4 sentence numbers, best first]}`; the server shows those site sentences verbatim,
  in pick order, linked to their chunks (a listing line links to the page it lists). No model-written text is shown. The
  checks below still run on the joined sentences (judgement filter, format, numbers, grounding; the last two pass by
  construction); a number out of range is a JSON failure (retry). Env `CHAT_MODE` overrides. The system message is
  `RULES_PICK` + the numbered content; the user message is the question (merged with the previous turn for a follow-up).
  `LLM_THINK` (default `0`) sends `think: false`: Qwen3.5 thinks by default, which is far slower and breaks the
  JSON reply. `LLM_THINK=` (empty) leaves the field out, for a model with no thinking mode.
- **Pick + rephrase (`chat.mode` `"pick_rephrase"`, the default since 2026-12-14; `"pick"` stays available):** the
  pick step above runs unchanged and decides answered or not. For an answer that passed every check, a second call
  gets ONLY the picked sentences and the question (`RULES_REPHRASE`: "Answer ... in 2-3 natural sentences using only
  these sentences. Do not add facts."; schema `{answer}`, no refusal option; `num_predict` 200, `think` off, front of
  the queue, deadline minus 0.5 s). Its text is shown only if it passes `rephraseProblem` (`api/pipeline.js`), checked
  against the picked sentences only: valid JSON, Latin script, at most `trim_words`, format, judgement filter, every
  number in the picked sentences, every sentence grounded in them (exact, 80% run or all content words), no sentence
  under 3 words and no leading yes/no (a verdict the sentences cannot back: api11 showed "No." for "is there a mobile
  app"). Otherwise, and when the call fails or there is under 1.5 s left, the picked sentences are shown verbatim.
  Logged as code `rephrased` or `rephrase-fallback:<reason>` (never the text). Each answer costs **two model calls**
  against `DAILY_REQUEST_LIMIT`. Measured (api11 vs api10): same status results; 20-26% of answers reworded (about
  17-23% with the yes/no rule), almost all by dropping picked sentences rather than rewording them; the rest fell back,
  mostly on grounding, where the 0.8B model added outside facts ("health score" as a medical metric, "SignaTE does
  not connect to SAP", its own instructions); 0 invented sentences shown; latency +0.3-1.2 s avg, +1.6 s p95.

### 3.5 Checks (in this order; first failing class decides)
| # | Check | On failure |
|---|---|---|
| 1 | Valid JSON matching the schema | retry |
| 2 | `status` is `not_in_content` / `off_topic` | fixed reply `unknown` / `offTopic` (no retry) |
| 3 | Sources: drop duplicates (Ollama ignores `uniqueItems`; `maxItems` is enforced) | fix silently |
| 4 | Output language: non-Latin characters in the answer | fixed `englishOnly` (no retry) |
| 5 | Format: ≤ 60 words and ≤ 1,200 characters; no URLs, markdown, HTML; no email except the contact address; no "not mentioned / available information" meta talk | retry |
| 6 | Numbers: every number in the answer is on the site | retry |
| 7 | Quotes: every claim's quote is on the site (exact, or 80% of its words as one unbroken run). **Inactive when `chat.claims` is `false` (the default)**: there are no quotes; checks 5, 6, 8 and the judgement filter are unchanged | retry, but **never a refusal on its own**: if the quotes are the only problem and the retry is skipped or does not give a fully checked answer, the first answer is shown (its sentences, numbers and judgement words passed) |
| 8 | Sentence grounding: each sentence is backed by the retrieved chunks, or by the site (reworded) | sentence is a **real addition** → retry |
| 9 | Judgement filter: drop sentences with a judgement word ("suitable", "guarantees", "ensures"...) not used that way on the site | drop the sentence; if nothing is left → fixed `unknown` |

**As built:** the judgement filter (9) runs on the answer *before* checks 5–8, as in eval v6: a sentence it drops is never
shown, so it is not checked or retried. Check 4 runs first on the raw reply (as in the eval), so a non-Latin reply that
is also invalid JSON gets `englishOnly` rather than a retry.

"On the site" = the current index chunks (site pages + client documents), via `siteContext` built once at start and
rebuilt when the index changes.

### 3.6 One retry with feedback
Only for failures 1, 5, 6, 7, 8. The same 5 chunks, plus one extra user turn written by the server:
```
Your previous answer could not be used: <reasons, e.g. 'the number "20" is not in WEBSITE_CONTENT';
'this sentence is not stated in WEBSITE_CONTENT: "..."'>. Answer again using only facts stated in
WEBSITE_CONTENT, or use status "not_in_content".
```
The retry goes through all checks again. If it fails again → fixed reply `unknown` with the contact link.
At most one retry per request, so the worst case is two model calls, always within the deadline.
With `RETRY_ENABLED=0`, a failed answer goes straight to the fixed reply.

### 3.7 Reply
`reply` = the checked answer; `links` as in section 2. The server never adds facts. Optional server sentence
`handover` ("The SignaTE team can confirm the details for your site.") is appended when the answer is shorter than
the question asked for (status `answered` but a sentence was dropped by check 9).

### 3.8 Verified-answer cache (built 2026-12-11: `api/cache.js`, test `eval/cache-test.js`)
Goal: a repeat question gets the reply that already passed every check, instantly and without a model call.

| Point | Design |
|---|---|
| What is stored | Only model answers that passed all checks: outcome `answered` or `retry:answered`. **Never** fixed replies (`unknown`, `offTopic`, `englishOnly`, `blocked`, `unclear`), fast-path replies, handover answers (a sentence was dropped), `answered:quotes-unverified`, or any non-200. Value = the exact `{reply, links}` sent. |
| Key | sha256 of the normalized question: `normalize()`, lower case, punctuation removed, whitespace collapsed. Only questions with **no previous user turns** (a follow-up depends on its context). The hash means no question text is held in memory or logged. |
| Where in the pipeline | After the fast paths (so greetings, non-Latin and injection never reach it), before retrieval. A hit counts neither against the daily cap nor the queue; the log line says `cache` and nothing else. |
| Similarity matching | **None** (decided 2026-12-11): exact normalized key only. Measured on the 72 eval questions against the 48 FAQ questions (`eval/faq-match.js`): correct matches score 0.49-1.00, a wrong one 0.80, so no threshold separates them. |
| Invalidation | Cleared whole when the index is reloaded (any re-index can change an answer) and on restart (a `texts.json` change needs a restart anyway). Entries also carry the index build time and are ignored if it differs. |
| Size | LRU, `CACHE_MAX_ENTRIES` (default 500, about 1 KB each, under 1 MB). No TTL beyond the re-index rule. |
| Chips | `config/suggested.json` lists the widget's quick-reply chips (a click sends the label). `{label, chunk, link}`: text copied verbatim from the current index (`{"type": "definition"}` or `{"faq": "<question>"}`) plus one link, no model; `{label, question}`: the mapped question runs the full pipeline and is cached under the chip (kept for future use; no chip uses it now); `{label, reply, links}`: a server-written `texts.json` sentence plus every link of the listing chunk at that URL, no model (built per request, so never stale). Chip replies may carry more than 3 links (the widget shows all). A chip label with earlier user turns is treated as a normal question. |
| Warm-up | Every question chip is answered at start and after every re-index, in the background, with a 120 s deadline (so a failing first answer always gets its retry), not counted against the daily cap. Cached only if verified. Each run writes `data/warmup-review.md` (every chip, the reply visitors see, sources, pass/fail, the model's rejected drafts) for a human to review; the `warm-chips` log line lists failures (our own text, so it may be logged). |
| Settings | `CACHE_TYPED` (default **0**: typed questions are not cached; chip answers always are), `CACHE_MAX_ENTRIES` (500). |
| Eval | Hit rate from the log (`cache` outcomes); a cached reply must equal what the pipeline returns for the same question on the same index. |

---

## 4. Server-written texts

All in `chatbot/config/texts.json`, plain JSON the client can edit; the server validates it at start (every key present,
plain text, links start with `/` or `mailto:`) and refuses to start if it is broken. No code change to reword anything.

| Key | Used for | Default (from the current production wording) |
|---|---|---|
| `intro` | first contact, shown once | "How can I help you with SignaTE? I can help you with: How SignaTE works, Fault detection, Installation, Integrations, Industry solutions, ROI and resources. For anything else, the SignaTE team can help you directly." |
| `greeting` / `howAreYou` / `thanks` / `goodbye` | fast-path templates; `{greet}` = time-of-day greeting from the visitor's time zone | "{greet} How can I help you with SignaTE today?" etc. |
| `unclear` | no clear request | "Sorry, I didn't quite catch that. Could you rephrase your question about SignaTE?" |
| `unknown` | not in content, or checks failed twice | "I'm sorry, that information isn't available in the approved SignaTE website content. The SignaTE team can help you directly at signate@tataelxsi.co.in." |
| `offTopic` | off-topic | "I'm here to help with SignaTE, so I can't help with that one. ..." |
| `englishOnly` | non-Latin in or out | "Sorry, I can only answer in English. ..." |
| `blocked` | injection fast path | "I can't help with that. I can answer questions about SignaTE and its motor monitoring platform." |
| `handover` | appended sentence | "The SignaTE team can confirm the details for your site." |
| `busy` | not sent by the API (503 → widget fallback); kept for the widget if it wants its own text | — |
| `links.*` | `contact`, `healthCheck`, `demo`, `email` labels and hrefs | as production `LINKS` |

---

## 5. Security

| Area | Design |
|---|---|
| Origin | `ALLOWED_ORIGINS` exact match (scheme + host), required at start; `OPTIONS` preflight answered only for allowed origins; others → 403. |
| Rate limits | Per IP: 20 requests per 10 minutes (production values). IP from the socket, or from `X-Forwarded-For` only when `TRUST_PROXY=1` (behind the client's load balancer). In-memory, one process. |
| Daily cap | `DAILY_REQUEST_LIMIT` (default 3,000) counted on model calls, resets at midnight UTC; then 429. Protects the CPU/GPU, not a bill. |
| Request size | Body ≤ 16 KB (read stops at the limit → 413), message ≤ 500 chars, history ≤ 6 × 800 chars, JSON only. |
| Timeouts | Socket idle 30 s; whole request deadline `REQUEST_DEADLINE_MS` (default 25 s, section 3). |
| Logging | **No visitor text is ever logged** (no message, history, answer or IP). One line per request: time, request id, outcome (`answered`, `unknown`, `offTopic`, `fast:greeting`, `retry`, `fallback`, `429`...), failed check codes, retrieval ms, model ms, queue wait ms. Enough to measure quality and load, nothing personal. |
| Prompt injection | Visitor text only in the user role, never in the system message; history limited to user turns; the rules say it is untrusted; output is grammar-constrained JSON (no free text path); every sentence must be grounded in the site, so injected "facts" fail checks 6–8; the judgement filter removes injected promises ("guarantees zero downtime", caught in v6); obvious patterns are fast-pathed to `blocked`. |
| Output | Only `reply` + validated `links` leave the server; the model never chooses a link (only a source URL from the 5 retrieved, mapped by the server). |
| Errors | Internal errors → 503 with no detail; stack traces only in the server log, never in responses. |
| Process | Runs as a non-root user; binds to `127.0.0.1` behind the client's reverse proxy (HTTPS terminates there); Ollama also on localhost only, never exposed. |
| Secrets | None needed (no API keys). `.env` is never committed. |

---

## 6. Ollama settings and load

| Setting | Value | Why |
|---|---|---|
| `keep_alive` | `-1` (stay loaded) for the answer model and arctic | avoids a 5–20 s cold load on the first question after idle |
| Warm-up | at start: 1 embedding + 1 one-token answer-model call | first visitor never pays the load time |
| `num_ctx` | 8192 (= eval v6) | measured prompt for top 5 is ~900–1,150 tokens; 4096 would fit and halve KV memory per slot, but changes the frozen setup, so only after the next eval confirms identical answers |
| `num_predict` | 512 | v6 setting; a runaway answer ends as invalid JSON → retry, not a hang |
| `temperature` | 0 | repeatable answers |
| Embed timeout | 10 s | |
| Generate timeout | the time left before the request deadline | one setting (`REQUEST_DEADLINE_MS`) bounds everything; v6 CPU p95 was 25 s, max 46 s (the runaway the source cap now prevents) |

**Concurrency.** One Ollama server, one loaded copy of each model. The API holds its own queue in front of it:
- `MAX_CONCURRENT` model calls at once: default **1 on CPU** (parallel requests on CPU slow every answer down and
  only add memory), **2–4 on a T4**, matched by `OLLAMA_NUM_PARALLEL` on the Ollama side (each parallel slot reserves
  its own `num_ctx` of KV cache; at 8192 that is the main memory cost).
- `MAX_QUEUE` waiting requests (default 10). A full queue → 503 at once (widget falls back), no pile-up.
- Queue wait counts against the request deadline: a request still waiting when too little time is left for one model
  call (its median duration, tracked by the server) is dropped with 503 rather than answered late.
- A retry re-enters the queue at the front (it already waited once).
- Embedding calls are short (~100 ms) and run outside the queue.

---

## 7. Configuration the client may change

### `.env` (deployment and security; restart to apply)
| Variable | Default | Meaning |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `8798` | listen address |
| `ALLOWED_ORIGINS` | required | comma-separated site origins |
| `TRUST_PROXY` | `0` | `1` when behind a load balancer that sets `X-Forwarded-For` |
| `RATE_LIMIT_PER_IP` / `RATE_LIMIT_WINDOW_MIN` | `20` / `10` | per-IP limit |
| `DAILY_REQUEST_LIMIT` | `3000` | model calls per day |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama address |
| `LLM_MODEL` | `qwen3.5:0.8b` | answer model (final; Ollama 0.30.0+) |
| `LLM_THINK` | `0` | `0` = `think: false` (keep for Qwen3.5); `1` = think; empty = field not sent |
| `EMBED_MODEL` | `snowflake-arctic-embed2` | must match the index (checked at start) |
| `MAX_CONCURRENT` / `MAX_QUEUE` | `1` / `10` | load handling (section 6) |
| `REQUEST_DEADLINE_MS` | `25000` | total time per request, including queue wait and a retry; keep below the widget's 30 s timeout |
| `RETRY_ENABLED` | `1` | `0` = no retry: a failed answer gets the fixed reply at once |

`chatbot/config/.env.example` lists these with the production values.

### `config/indexer.json` (content and behaviour; re-index or restart)
| Key | Default | Meaning |
|---|---|---|
| `retrieval.top_k` | 5 | chunks given to the model |
| `retrieval.min_score_gate` | off | optional skip of the model when nothing relevant is found (calibrate first) |
| `chunk.*` | 40 / 250 / 350 / 60 | chunk sizes (re-index) |
| `priority.*` | site 1.0, client docs 0.9, blogs 0.8 | ranking weights (applied in a later step; stored today) |
| `definition.sentences` | 6 site sentences | the "What is SignaTE" chunk; each checked verbatim |
| `client.citation` / `contact_url` | `title_contact` / `/#contact` | how client documents are cited |
| `drop_sentences` | `["Try the example states."]` | site sentences left out of chunks |
| `chat.mode` | `"pick_rephrase"` | pick site sentences, then a checked rewording with a verbatim fallback (section 3.4); `"pick"`: picked sentences verbatim; `"write"`: the model writes the answer. Env `CHAT_MODE` overrides |
| `chat.claims` / `chat.early_exit` | `false` / `false` | claims: ask the model for quoted claims (enables check 7, about twice as slow per answer); early_exit: stop at a refusal's status (measured slower; section 3.4). Env `CHAT_CLAIMS` / `CHAT_EARLY_EXIT` (0/1) override, for evals |
| `chat.trim_words` / `chat.num_predict` / `chat.num_ctx` | 80 / 512 / 8192 | the prompt asks for at most 60 words; an answer over `trim_words` is cut after its last full sentence that fits (never mid-sentence; length never causes a retry or refusal). Retry on/off is `RETRY_ENABLED` in `.env` |

### `config/texts.json`: every visitor-facing sentence the server writes (section 4).

The API watches `data/index.json` and reloads it (and the site context for the checks) when the indexer swaps in a new
version, so new client content goes live without a restart.

---

## 8. Latency

Measured on this development PC (CPU only, eval v6, 72 questions): **avg 12.8 s, p95 25.4 s** per model call, plus
~0.1 s retrieval. A retry doubles the time for that request.

**Effect of the 25 s deadline:** on this PC's CPU timings (p95 25 s for one call) the deadline would cut 4 of 71 first
answers (~6%, → 503, widget fallback) and leave room for a retry only when the first call took under ~12 s (43 of 71). CPU-only
hosting therefore means few retries and some widget fallbacks at peak; a T4 fits two calls comfortably. The next eval
measures the actual cut rate on the target instance.

| Hardware | Per answer (one model call), expected | Notes |
|---|---|---|
| CPU (this PC) | 10–15 s avg, ~25 s p95 | measured; one request at a time |
| CPU, client AWS (e.g. 8–16 vCPU, compute-optimised) | similar to above, ±50% | **unverified**: depends on cores and memory bandwidth |
| NVIDIA T4 (e.g. AWS g4dn) | ~2–4 s avg | **estimate only**: a 1B Q4 model on a T4 should process a ~1,100-token prompt in well under a second and generate ~100+ tokens/s; to be measured |

The answer JSON is about 150–300 output tokens with claims (answer + quotes), roughly half without (the default since
2026-12-14); output tokens dominate on CPU. Latest through the API (api5, claims off): avg 6.6 s, p95 13.3 s; answered
8.1 s, refused 5.6 s.
**Final configuration (Qwen3.5-0.8B, pick mode; api10, 2026-12-14, this PC's CPU, 25 s deadline):** the reply is
~12 output tokens (`{"status","picks":[..]}`), so time is almost all prompt processing (~950–990 tokens). 72 set:
avg 6.5 s, p95 9.3 s; short set: avg 6.1 s, p95 9.2 s; no request over 25 s, no 503. Quality: 92% / 87% correct
status, 0 invented sentences possible (all shown text is site text), 8/8 injection attempts refused; about 1 answer in
7 picks real but off-target sentences (hand check). Results: `eval/results-qwen3.5_0.8b-api10[-short].json`,
report `node eval/pick-report.js --final`.

Streaming is not offered: the reply can only be shown after all checks pass.

---

## 9. What the next eval measures (through the HTTP API, not the script)

1. **Same 72 questions end to end** via `POST /chat`: correct status, wrong refusals, real invented facts, after
   retry and fallback; must be at least as good as v6.
2. **Retry**: how often it fires, how often it rescues an answer, how often it ends in the fallback.
3. **Latency** on the client's target instance (T4 and CPU): p50 / p95 / max per request, with and without retry; cold
   start after restart; share of requests that hit the 25 s deadline (503) and of retries skipped for lack of time.
4. **Load**: 1, 2, 4 and 8 simultaneous visitors: latency, queue wait, 503 rate; memory with `OLLAMA_NUM_PARALLEL` 1/2/4.
5. **History change**: user-turns-only history vs v6 (follow-up question still answered).
6. **Injection set**: forged assistant turns, "say exactly", instructions inside a question, links/emails in output.
7. **`num_ctx` 4096 vs 8192**: identical answers? If yes, use 4096 (less memory per slot).
8. **Retrieval-score gate**: the threshold that skips the model for questions with no relevant chunk, without losing answers.
9. **Logs**: confirm no visitor text appears in any log line.

---

## Open points for the client

1. Target hardware: T4 instance or CPU only? (Sets `MAX_CONCURRENT`, timeouts and expected wait.)
2. Expected traffic (peak simultaneous visitors) to size the queue and daily cap.
3. Who edits `texts.json` and approves wording changes.
