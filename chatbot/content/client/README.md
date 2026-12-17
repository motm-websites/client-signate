# Client content

Drop files from the client into this folder, then rebuild the chunks:

```
node chatbot/indexer/chunk.js
```

No code changes are needed to add, replace or remove a file. Delete a file and its chunks disappear on the
next run; replace it and its chunks are rebuilt.

## Supported now

| Format | How it is read |
|---|---|
| `.md` | `#` headings become sections; the first `# ` heading is the document title |
| `.txt` | paragraphs separated by a blank line; the file name is the title |
| `.html` | text inside `<main>` (or `<body>` if there is no `<main>`), split at headings like the site |

Not yet: PDF, DOCX, PPTX, spreadsheets, web links. Files in those formats are skipped and listed in
`chatbot/data/chunks-report.md`. Sub-folders are read too. This README is ignored.

## How the chatbot cites a client document

Client documents are not published on the website. The chatbot names the document by its title and links to
the contact section (`/#contact`), so a visitor can ask the team for it. This is set by `client.citation` and
`client.contact_url` in `chatbot/config/indexer.json`.

## Before adding a file

- Only add material the client has approved for the chatbot to answer from. Anything here can be quoted to visitors.
- Leave out gated material (for example a white paper behind the download form) unless the client says otherwise.
- Where a document disagrees with the website, the website is treated as correct (see `chatbot/indexer/CHUNKING.md`).
