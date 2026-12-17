# Chunking and indexing design

Status: design only, nothing implemented yet. Written 2026-12-11.
Locked earlier: retrieval = hybrid BM25 + `snowflake-arctic-embed2` (RRF k=60), top 5; LLM = Granite 4.0 1B Q4_K_M.

Goal: one index built from the SignaTE site in this repo today, and from whatever the client sends later
(PDF, DOCX, PPTX, text, FAQs, web links), with **no code changes** to add content:
drop files into `chatbot/content/client/`, run one command.

---

## 0. Facts found while designing (read first)

1. **`chat-server/knowledge.json` is out of date.** `node tools/build-chat-knowledge.js --check` fails today.
   It still contains 5 white papers, 2 benchmark reports and the old placeholder blogs. The site now publishes
   only 3 blogs (`PUBLISHED_TYPES = ['blog']` in `tools/build-pages.js`).
2. **`resourceList()` in `tools/build-chat-knowledge.js` lists every resource in `tools/content/resources.js`,
   published or not.** If it is rebuilt today, the production chatbot would name white papers that have no page.
   (Pre-existing bug in a read-only file; flagged, not fixed.)
3. Two of the "3 remaining misses" are partly label problems caused by (1): the eval needles for
   "What is SignaTE?" and "What white papers do you have?" quote text that is no longer on the site.
   See section 7.

---

## 1. Source: repo HTML directly vs reuse `build-chat-knowledge.js` output

| | Read repo HTML `<main>` directly (new indexer) | Reuse `knowledge.json` |
|---|---|---|
| Freshness | What visitors see now | Only as fresh as the last manual rebuild (stale today) |
| Structure | Keeps h2/h3/h4, `<details>` FAQs, JSON-LD, `<title>`, meta description | Flat text; headings survive as `##`, FAQ Q/A partly, no meta |
| Published-only | Page exists on disk = published | Leaks unpublished resources (fact 2) |
| Dedup | Can dedup per chunk and keep the source list | Drops repeated *lines* across pages, which cuts FAQ answers out of later pages |
| Extra content | Must read ROI wording from `assets/js/roi.js` and resources from `tools/content/resources.js` itself | Already includes ROI, footer, keyword-KB answers |
| Coupling | Shares nothing with production code; production keeps working unchanged | Ties the new bot to a file built for the old one |
| Work | A new extractor (~150 lines; the regexes in `build-chat-knowledge.js` are a good template) | None |

**Recommendation: read the repo HTML directly.** Reuse two data files read-only by `require`:
`assets/js/roi.js` (`INDUSTRIES`, for the JS-rendered ROI pages) and `tools/content/resources.js` (titles and
descriptions), filtered to resources whose page exists on disk. Do **not** index the keyword-assistant answers in
`assets/js/chatbot.js`: they are summaries of the pages, so they duplicate facts and caused two-sources-say-it
noise. Copy the extraction regexes (strip script/style/svg/form/breadcrumb/res-card/health-card demo/marquee);
don't import from `tools/`.

Order of operations: `node tools/build-pages.js` (site) → re-index (section 6). The indexer never builds pages.

---

## 2. Chunk rules

**Unit of meaning = a heading.** Walk `<main>` and split at `<section id>`, then at h2 → h3 → h4 only as deep as
needed for each chunk to fit the size limit.

| Rule | Value | Why |
|---|---|---|
| Target size | 80–250 words | Today's blocks: median ~60 words, max ~700. Top 5 averaged 741 Granite tokens; this keeps top 5 under ~2,000 tokens in an 8,192 context. |
| Hard max | 350 words | Above that, split at the next heading level; if no heading, at paragraph (`<p>`, list) boundaries. |
| Min size | 40 words | Smaller pieces merge with the next sibling **under the same parent heading** (never across headings). |
| Overlap | **None** for site pages and FAQ/listing chunks (each is self-contained under its heading). **1 paragraph, max 60 words** for client prose split by size only (long PDF sections, plain text). | Overlap only helps when a split falls mid-argument. |
| Prefix | First line of every chunk: `Page title › Section heading › Sub-heading` | Used for BM25, embedding *and* shown to the LLM, so the model knows what the text describes. (Titles already lifted retrieval 32→33 hits.) |
| Lists and tables | Kept whole with their heading; a table row becomes `Header: value; Header: value` | A list item alone ("Monthly executive PDF report") means nothing without its heading. |
| Duplicates | Same normalised text on several pages → one chunk, highest-priority source as `url`, the others in `also_on` | Install steps and CTAs repeat on all 6 industry pages. |
| Excluded | nav, header/footer partials (footer → one company chunk), forms, scripts, breadcrumbs, cookie/CTA buttons, example health-card states | Not facts. |

Prefix examples:

```
The SignaTE Platform › Capabilities › Monthly Automated Executive PDF Reports
Steel & Metals › FAQ › What does my team receive?
SignaTE Product Brochure (client document, p. 4) › Installation
```

---

## 3. Special (generated) chunks

Generated from structured data on every index run, never hand-written, so they cannot drift from the site.
Each carries `generated: true` and the URL of the page it summarises.

| Chunk | Built from | Text pattern | Fixes |
|---|---|---|---|
| **Definition** `type: definition` | Home `<meta name="description">`, hero h1 + lead, footer "A product of Tata Elxsi Limited" | `What is SignaTE? SignaTE is a predictive motor intelligence platform that uses Electrical Signature Analysis and AI to … It reads the electrical signature of every critical motor … SignaTE is a product of Tata Elxsi.` | "What is SignaTE?", "Who makes SignaTE?" |
| **Resource listing** `type: listing`, one per published type | `tools/content/resources.js` filtered to resources whose `index.html` exists | `Blogs on the SignaTE website (3): 1. "…" (/resources/blogs/…/) — description …` | "What blogs/white papers/resources do you have?" |
| **Industries listing** | industry pages on disk | `SignaTE has pages for 6 industries: …` with URLs | "Which industries?" |
| **ROI calculators** | `assets/js/roi.js` | same wording as today's `roiSection()` | ROI questions |
| **Client documents listing** | client manifest (section 5) | `Documents provided by Tata Elxsi: "…" (date) …` | "Do you have a brochure / datasheet?" |
| **FAQ** `type: faq`, one per Q&A | `<details><summary>` + `.faq-a` on site pages; Q/A pairs in client files | `Q: … A: …` with the page prefix | FAQ answers ranked by their own question |

Rules for FAQ chunks: the home, platform and all 6 industry pages have `<details>` FAQs, and the same Q&As again
as FAQPage JSON-LD. Index the `<details>` only (the JSON-LD is a copy). Identical Q&As on several
industry pages dedup into one chunk with `also_on`.

The meta description is not visible on the page. It is published by the site (search results show it), so it
counts as site content, but the grounding/quote check must search the **chunk store**, not only `<main>` text.

---

## 4. Metadata per chunk

```json
{
  "id": "sha1(source + anchor + ordinal)",
  "text": "Prefix line\nchunk body",
  "source_kind": "site | client",
  "url": "/platform/#capabilities",
  "file": "platform/index.html",
  "title": "The SignaTE Platform",
  "section": ["Capabilities", "Monthly Automated Executive PDF Reports"],
  "type": "product | industry | blog | faq | listing | definition | client-doc",
  "priority": 1.0,
  "date_added": "2026-12-11",
  "source_date": "2026-11-02",
  "location": "p. 4 | slide 7 | row 12",
  "also_on": ["/industries/steel-metals/#faq"],
  "content_hash": "sha256 of text (embedding cache key, with model name)",
  "words": 132
}
```

`priority` comes from `chatbot/config/indexer.json` (no code change to tune):

```json
{
  "priority": { "site": 1.0, "definition": 1.0, "listing": 1.0, "faq": 1.0, "client-doc": 0.9, "blog": 0.8 },
  "chunk": { "min_words": 40, "target_words": 250, "max_words": 350, "client_overlap_words": 60 },
  "client_folder": "chatbot/content/client",
  "embed_model": "snowflake-arctic-embed2"
}
```

How priority is used: final score = RRF score × priority (so it only breaks near-ties; it never hides a strong
match), and in conflicts (section 5). `date_added` is kept from the manifest across re-index runs, so it means
"first indexed", not "last rebuilt".

---

## 5. Client content

### 5.1 Supported formats and parsing

| Format | How it is parsed | Chunking |
|---|---|---|
| `.md`, `.txt` | as is; `#` headings in md, blank-line paragraphs in txt | by heading, then size + overlap |
| `.html` | same extractor as the site (`<main>` if present, else `<body>`) | same as site |
| `.pdf` | text layer via `pdftotext -layout` (poppler, installed in the indexer image) | by detected headings (larger/bold lines are lost, so mostly by page + size); `location: p. N` |
| `.docx` | unzip, read `word/document.xml`; `Heading1..3` styles → headings; tables → rows | by heading |
| `.pptx` | unzip, read `ppt/slides/slideN.xml` + notes | **one chunk per slide** (title = prefix); `location: slide N` |
| `.csv`, `.xlsx` FAQ | columns `question,answer` (header row required) | one Q&A per chunk, `type: faq` |
| `links.txt` | one URL per line; fetched at index time with the same polite rules as the scan (robots.txt, 1–2 s, clear User-Agent), `<main>`/`<article>` text | as html; re-fetched only with `--refresh-links` |
| anything else, scanned PDF (no text layer), password-protected, empty | **skipped and listed in the index report**; no OCR | — |

Parsing for zip-based Office files needs either a small zip reader or one dependency (e.g. `mammoth` for DOCX);
decide when building. PDF needs poppler in the image. Old binary `.doc`/`.ppt` are not supported: ask the client
for the newer format or a PDF.

### 5.2 Optional manifest

Files work with defaults. To set title, date, citation and status, the client team adds an entry to
`chatbot/content/client/sources.json` (a config file, not code):

```json
[
  { "file": "SignaTE-brochure-2027.pdf", "title": "SignaTE Product Brochure", "date": "2027-01-15",
    "public": true, "link": "/docs/signate-brochure-2027/" },
  { "file": "pilot-faq.xlsx", "title": "90-Day Pilot FAQ", "public": false },
  { "file": "old-datasheet.pdf", "exclude": true }
]
```

Defaults when there is no entry: title = file name, date = file date, `public: false`.

### 5.3 How a client doc gets a citable link

The widget only renders links that start with `/` or `mailto:`, so a client doc needs a page on the site:

- **`public: true`** → re-index also writes a plain page `/docs/<slug>/` (generated HTML: title, date,
  extracted text with anchors `#p4` / `#slide-7` / `#q12`). Chunks cite `/docs/<slug>/#p4`. The original file is
  linked from that page only if the client approves distribution of the file itself.
- **`public: false`** (default) → the chatbot may answer from it, but the source shows as the document title
  with a link to `/#contact` ("ask us for this document"). No file or text is published.
- **Gated material** (e.g. a white paper behind the download form): mark `public: false` or `exclude: true`,
  otherwise the chatbot gives away content the form is meant to collect leads for. **Client decision.**

### 5.4 Conflicts between client content and the site

The website is the approved public statement, so **the site wins by default**. Two known examples from the
tataelxsi.com discovery: "sensors on three-phase motors" vs the site's "0 sensors mounted on the motor body", and
"built on AWS Cloud" (hosting is not on the SignaTE site).

A 1B model cannot weigh contradictory sources reliably, so conflicts are handled at index time, not in the prompt:

1. For each client chunk, find site chunks with cosine ≥ 0.85.
2. If they share a key term but differ in a **number, unit or negation** ("0 sensors" vs "sensors", 7 days vs
   10 days), mark the client chunk `conflict` and list both quotes in `index-report.md`.
3. Conflicting chunks are **left out of the index** until a person decides in
   `chatbot/content/client/overrides.json`: `"keep"` (client is newer and correct → site page should be fixed too),
   or `"drop"`.
4. Detection is a heuristic; it catches number/negation clashes, not every disagreement in meaning. Someone should
   read the report after each new client batch.

---

## 6. Re-index flow

One command (also wrapped as a `docker compose run indexer` service):

```
node chatbot/indexer/index.js            # incremental
node chatbot/indexer/index.js --dry-run  # report what would change, write nothing
node chatbot/indexer/index.js --full     # ignore caches (after changing chunk rules or embedding model)
```

Steps:

1. **Collect sources**: site `index.html` files (same skip list as today), generated chunks, every file in the
   client folder (minus `exclude`), `links.txt` (cached text unless `--refresh-links`).
2. **File hash check**: sha256 of each file vs `chatbot/data/manifest.json`
   (`file → {hash, chunk_ids, date_added}`). Unchanged file → keep its chunks, skip parsing.
3. **Parse + chunk** changed/new files; regenerate generated chunks every run (cheap).
4. **Embed only new text**: cache key = `embed_model + sha256(chunk text)` (same idea as `emb-*.json` in
   `chatbot/eval/`). Unchanged text is never re-embedded, even if the file around it changed.
5. **Remove** chunks of deleted/excluded files and of old versions of changed files (replace a file = new
   version; old chunks disappear).
6. **Conflict check** for new client chunks (5.4).
7. **Write atomically**: `chunks.json` + `vectors.bin` (float32, 1,024 dims) to a temp folder, then rename. The API
   reloads when the index version changes, so it never reads a half-built index. 4,000 chunks ≈ 16 MB of vectors;
   brute-force search stays under ~10 ms, so no vector database is needed.
8. **Report** `chatbot/data/index-report.md`: added / changed / removed chunks per file, skipped files and why,
   conflicts, chunks over the size limit, total chunks and tokens.

Speed: full re-embed of ~4,000 chunks measured at ~59 min on this PC (CPU); a typical client batch (a few
documents) re-embeds only its own chunks, a few minutes. Exit code ≠ 0 if a file failed to parse, so a CI or
deploy step can stop.

---

## 7. The 3 remaining misses

Hybrid top 5 found 36 of 39 labelled questions; these 3 failed.

| Question | Why it misses today | Fix in this design | Expected result |
|---|---|---|---|
| **What white papers do you have?** | Label points at `White paper (request a copy…` from the stale `resourceList()`. The site publishes **no** white papers now; the 5 titles are spread over 5 separate (stale) blocks, so top 5 named only 2. | Resource listing chunks are built only from published pages. Today: one "Blogs (3)" chunk, no white-paper chunk. | Correct answer becomes **"not on the site"** (refusal + contact). Move the eval question from `answer` to `unknown` (or `either`). When the client publishes white papers (`PUBLISHED_TYPES`) or sends them, a single "White papers (5)" chunk appears with no code change and the question goes back to `answer`. |
| **What is SignaTE?** | Label quotes "continuous condition monitoring and motor intelligence platform", which is no longer on the site. The real definition sits in the meta description (not in `<main>`), and the hero text is split across a large hero block. In v5 the judgement filter also dropped every sentence of the answer. | Definition chunk (section 3) starting `What is SignaTE? SignaTE is a predictive motor intelligence platform…` + footer "product of Tata Elxsi". | Retrieved at rank 1 for "What is SignaTE?" / "Who makes it?". Update the needle to `predictive motor intelligence platform`. Check the judgement-filter drop separately: retrieval alone won't fix that. |
| **What is in the monthly report?** | The facts are a one-line list item on the home page, an h3 + one sentence inside the long platform capabilities block, and an FAQ line on the cement page; each is a small part of a big chunk. | Heading-level split makes `The SignaTE Platform › Capabilities › Monthly Automated Executive PDF Reports` its own chunk; the cement FAQ becomes its own Q&A chunk; the home list keeps its heading. | Two strong, short matches containing "monthly … PDF report" in top 5. Label needle stays valid. |

Verify by re-running `chatbot/eval/retrieval-test.js` (hybrid + arctic, top 5) against the new chunk store with the
two updated labels, then compare-models (Granite) once. Target: 39/39 at top 5, with the white-paper question
scored as a correct refusal.

---

## Open decisions for the client / team

1. May client documents be published as `/docs/` pages, and may original files be downloaded? (default: no)
2. Should gated material (white papers) ever be answerable by the chatbot? (default: no)
3. Fix `resourceList()` in `tools/build-chat-knowledge.js` and rebuild `knowledge.json` for the current
   production bot? (out of scope here; `tools/` is read-only)
