# client-signate

Static site for SignaTE (A Tata Elxsi Product). There is no build step at deploy time: every page is a committed `.html` file.

## Editing

- **Header and footer:** edit `partials/header.html` and `partials/footer.html`. The deploy step copies them into every page. Preview locally with `node .lpb/preview.js`.
- **Homepage and platform page:** edit `index.html` and `platform/index.html` directly.
- **Industry, ROI calculator and resources pages:** these are generated. Edit `tools/content/industries.js` or `tools/content/resources.js`, then run:

  ```
  node tools/build-pages.js
  ```

  This rewrites `industries/`, `roi-calculator/` and `resources/`, and copies the current header and footer into every page. Commit the output.
- **Styles:** `assets/css/site.css`. **Scripts:** `assets/js/site.js` (forms, tabs, filters), `assets/js/roi.js` (calculators), `assets/js/chatbot.js` (assistant).

## Checks

```
node tools/check-links.js   # every internal link, image and anchor exists
node tools/test-roi.js      # ROI calculator formulas
```

## Chat assistant backend

Without a backend, the assistant answers from approved website content using keyword matching, and tells visitors so. To connect an AI model, host an endpoint that accepts `POST { message, history, page }` and returns `{ reply, links? }`, grounded in the same approved content. Then set `window.SIGNATE_CHAT_ENDPOINT` before `assets/js/chatbot.js` loads. Keep the model API key on the server.
