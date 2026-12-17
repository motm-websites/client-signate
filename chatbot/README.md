# Chatbot (standalone)

The SignaTE site assistant: a local model behind our own API and widget. Everything lives in `chatbot/`; nothing
outside it is used. Pipeline: scraper -> indexer (`data/index.json`) -> Node API (`api/server.js`, no dependencies)
-> embeddable widget (`widget/`). Design and every setting: [api/API.md](api/API.md).

## Final configuration (2026-12-14)

| | |
|---|---|
| Answer model | `qwen3.5:0.8b` (Qwen3.5-0.8B, 0.8B parameters, Apache-2.0) with `LLM_THINK=0` |
| Answer mode | `chat.mode: "pick_rephrase"`: the model returns the numbers of up to 4 site sentences (this decides answered or not); a second call rewords only those sentences, and the rewording is shown only if every word and number checks out against them, otherwise the sentences are shown word for word. `"pick"` (always verbatim) stays available |
| Retrieval | hybrid BM25 + `snowflake-arctic-embed2`, top 5 chunks |
| Pickable sentence | at least 5 words; headings, FAQ questions and shorter lines are context only |
| Deadline | 25 s per request (`REQUEST_DEADLINE_MS`), under the widget's 30 s timeout |

Defaults are in `config/indexer.json` (`chat`) and `config/.env.example` (copy to `.env`; never commit `.env`).
Requires Ollama 0.30.0 or later:

```
ollama pull qwen3.5:0.8b
ollama pull snowflake-arctic-embed2
node api/server.js          # with the variables from config/.env.example
node api/selftest.js        # end-to-end check
```

Measured on a development PC (CPU only): avg 6.5 s, p95 9.3 s per question; 92% correct status on the 72-question set,
87% on 45 short visitor questions; all injection attempts refused. Main known weakness: about 1 answer in 7 shows
real site sentences that do not answer the question. Details: API.md section 8, `eval/pick-report.js --final`.
Each answered question costs two model calls (pick + rephrase) against `DAILY_REQUEST_LIMIT`. The older "write"
mode (the model writes the answer) stays in the code for comparison but is not used.
