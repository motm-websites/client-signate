# client-signate

Static site for SignaTE (A Tata Elxsi Product). There is no build step at deploy time: every page is a committed `.html` file.

## Editing

- **Header and footer:** edit `partials/header.html` and `partials/footer.html`. The deploy step copies them into every page. Preview locally with `node .lpb/preview.js`.
- **Homepage and platform page:** edit `index.html` and `platform/index.html` directly.
- **Industry, ROI calculator, resources and privacy pages:** these are generated. Edit `tools/content/industries.js` or `tools/content/resources.js`, then run:

  ```
  node tools/build-pages.js
  ```

  This rewrites `industries/`, `roi-calculator/`, `resources/` and `privacy/`, and copies the current header and footer into every page. Commit the output.
- **Styles:** `assets/css/site.css`. **Scripts:** `assets/js/site.js` (forms, tabs, filters), `assets/js/roi.js` (calculators), `assets/js/chatbot.js` (assistant).
- **Cookie consent:** `assets/js/site.js` shows the banner and stores the choice. Add any analytics or tracking script as `<script type="text/plain" data-consent="analytics" ...>` so it only runs after the visitor accepts, update `/privacy/` (in `tools/build-pages.js`), and bump `CONSENT_VERSION` so visitors are asked again.

## Checks

```
node tools/check-links.js   # every internal link, image and anchor exists
node tools/test-roi.js      # ROI calculator formulas
node tools/test-chat.js     # chat assistant guardrails (no API key needed)
node tools/build-chat-knowledge.js --check   # chat knowledge matches the pages
```

## Chat assistant ("Ask SignaTE")

The chatbot answers with OpenAI, but only from the website's own text, through a small Node server on the VPS. **Everything about it is in [CHATBOT.md](CHATBOT.md):** how it works, guardrails, settings, the VPS setup, updating content or keys, and a debugging guide.

After changing website content, run `node tools/build-pages.js` (or `node tools/build-chat-knowledge.js` after hand-editing `index.html` or `platform/index.html`) so the chatbot knows about the change.
