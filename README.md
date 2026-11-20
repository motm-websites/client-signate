# client-signate

Static site for SignaTE (A Tata Elxsi Product), with a small PHP backend for the forms (`api/`). There is no build step at deploy time: every page is a committed `.html` file. **Deploying: see [DEPLOY.md](DEPLOY.md).**

## Editing

- **Header and footer:** edit `partials/header.html` and `partials/footer.html`. The deploy step copies them into every page. Preview locally with `node .lpb/preview.js`.
- **Homepage and platform page:** edit `index.html` and `platform/index.html` directly.
- **Industry, ROI calculator and resources pages:** these are generated. Edit `tools/content/industries.js` or `tools/content/resources.js`, then run:

  ```
  node tools/build-pages.js
  ```

  This rewrites `industries/`, `roi-calculator/` and `resources/`, and copies the current header and footer into every page. Commit the output.
- **Styles:** `assets/css/site.css`. **Scripts:** `assets/js/site.js` (menus, tabs, cookie banner, filters), `assets/js/roi.js` (calculators), `assets/js/chatbot.js` (assistant), `assets/js/forms/` (forms).
- **Forms:** each form type posts to its own PHP handler in `api/` (`contact-handler.php`, `whitepaper-handler.php`, `benchmark-handler.php`), which emails the submission with PHP `mail()`. Mail settings, hosting requirements and testing are in [DEPLOY.md](DEPLOY.md).
- **Cookie consent:** `assets/js/site.js` shows the banner and stores the choice. Add any analytics or tracking script as `<script type="text/plain" data-consent="analytics" ...>` so it only runs after the visitor accepts, check with Tata Elxsi that the Cookie Policy PDF (`assets/pdfs/`) covers it, and bump `CONSENT_VERSION` so visitors are asked again.
- **Policies:** the footer, forms and cookie banner link to the official Tata Elxsi PDFs in `assets/pdfs/` (Privacy Policy and Cookie Policy). Replace a PDF by overwriting the file with the same name.
- **Hidden resource types:** white papers and benchmark reports are hidden from the site for now (`PUBLISHED_TYPES` in `tools/build-pages.js`). Their content stays in `tools/content/resources.js`, and their PHP handlers and form scripts stay in `api/` and `assets/js/forms/`. To publish them, add `'white-paper'` and/or `'benchmark'` to `PUBLISHED_TYPES`, run `node tools/build-pages.js`, and add the menu links back in `partials/header.html` and `partials/footer.html`.

## Checks

```
node tools/check-links.js   # every internal link, image and anchor exists
node tools/test-roi.js      # ROI calculator formulas
node tools/test-chat.js     # chat assistant guardrails (no API key needed)
node tools/test-forms.js http://localhost:8080 /tmp/signate-mail.log   # PHP form handlers (see DEPLOY.md, needs PHP)
node tools/build-chat-knowledge.js --check   # chat knowledge matches the pages
```

## Chat assistant ("Ask SignaTE")

The chatbot answers with OpenAI, but only from the website's own text, through a small Node server on the VPS. **Everything about it is in [CHATBOT.md](CHATBOT.md):** how it works, guardrails, settings, the VPS setup, updating content or keys, and a debugging guide.

After changing website content, run `node tools/build-pages.js` (or `node tools/build-chat-knowledge.js` after hand-editing `index.html` or `platform/index.html`) so the chatbot knows about the change.
