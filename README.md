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
```

## Chat assistant backend

Without a backend, the assistant answers from approved website content using keyword matching. To connect an AI model, host an endpoint that accepts `POST { message, history, page }` and returns `{ reply, links? }`, grounded in the same approved content. Then set `window.SIGNATE_CHAT_ENDPOINT` before `assets/js/chatbot.js` loads. Keep the model API key on the server.
