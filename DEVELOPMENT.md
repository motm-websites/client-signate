# Development notes (not part of the client package)

Static site for SignaTE (A Tata Elxsi Product) with a small PHP backend for the forms (`api/`). Every page is a committed `.html` file, so hosting needs no build step. **Hosting and deployment for the client: [README.md](README.md).**

## Client package

GitHub's **Download ZIP** leaves out everything marked `export-ignore` in `.gitattributes`: this file, `tools/`, `partials/`, `.lpb/`, `.vscode/`, `chat-server/`, `CHATBOT.md`, `README-PREVIEW.md`, `assets/js/chatbot.js`, the source Word files and the images no published page uses. Build the client ZIP from the last commit, and check what it contains, with:

```
git archive --format=zip --prefix=signate-website/ -o dist/signate-website.zip HEAD
git archive --format=tar HEAD | tar -t
```

`dist/` is git-ignored.

Never zip the working folder directly: it can contain git-ignored secrets such as `chat-server/.env` and `api/config.local.php`.

## Editing

- **Header and footer:** edit `partials/header.html` and `partials/footer.html`. `node tools/build-pages.js` copies them into every page (our own deploy step does the same). Preview locally with `node .lpb/preview.js`.
- **Homepage and platform page:** edit `index.html` and `platform/index.html` directly.
- **Industry, ROI calculator and resources pages:** these are generated. Edit `tools/content/industries.js` or `tools/content/resources.js`, then run `node tools/build-pages.js`. This rewrites `industries/`, `roi-calculator/` and `resources/`, and copies the current header and footer into every page. Commit the output.
- **Styles:** `assets/css/site.css`. Bump the `?v=` value on the stylesheet link (all pages and `tools/build-pages.js`) after changing it, so browsers fetch the new file.
- **Scripts:** `assets/js/site.js` (menus, tabs, cookie banner, filters), `assets/js/roi.js` (calculators), `assets/js/forms/` (forms).
- **Header menu script:** the root `.htaccess` allows it by SHA-256 hash in the Content Security Policy. If you edit the inline `<script>` in `partials/header.html`, recalculate the hash and update `.htaccess` and README.md.
- **Forms:** each form names its PHP handler in `action` (`method="post"`): `api/contact-handler.php`, `whitepaper-handler.php` or `benchmark-handler.php`, which emails the submission with PHP `mail()` to `mail_to` (`signate@tataelxsi.co.in`). `assets/js/forms/` sends the form as JSON and shows the result in place; without JavaScript the browser posts it normally and the handler answers with an HTML page (`signate_wants_json()` in `api/form-helper.php` decides which). Keep the browser checks in `assets/js/forms/` in step with the server rules in the handlers.
- **Cookie consent:** `assets/js/site.js` shows the banner and stores the choice. Add any analytics script as `<script type="text/plain" data-consent="analytics" ...>`, check with Tata Elxsi that the Cookie Policy PDF covers it, and bump `CONSENT_VERSION`.
- **Policies:** the footer, forms and cookie banner link to the Tata Elxsi PDFs in `assets/pdfs/`. Replace a PDF by overwriting the file with the same name.
- **Hidden resource types:** white papers and benchmark reports are hidden for now (`PUBLISHED_TYPES` in `tools/build-pages.js`). To publish them, add `'white-paper'` and/or `'benchmark'` to `PUBLISHED_TYPES`, run `node tools/build-pages.js`, and add the menu links back in `partials/header.html` and `partials/footer.html`.

## Checks

```
node tools/check-links.js   # every internal link, image and anchor exists
node tools/test-roi.js      # ROI calculator formulas
node tools/test-forms.js http://localhost:8080 /tmp/signate-mail.log   # PHP form handlers, see below
```

### Testing the PHP handlers locally (no email sent)

From the project root, with PHP and Node installed:

```bash
SIGNATE_MAIL_TRANSPORT=log SIGNATE_MAIL_LOG_FILE=/tmp/signate-mail.log SIGNATE_RATE_LIMIT_MAX=1000 \
SIGNATE_STORAGE_DIR=/tmp/signate-forms-test php -S localhost:8080
# second terminal
node tools/test-forms.js http://localhost:8080 /tmp/signate-mail.log
```

This covers POST-only, helper files not readable, bad JSON, cross-site posts, required fields, invalid email and phone, unknown white paper or report, wrong industry, honeypot, instant submits, every enquiry type, the duplicate guard, header-injection attempts, HTML stripping and form-encoded posts. A passing run proves the PHP works; it does not prove email delivery, which needs a real send on the client's hosting. Run `php -l` on each file in `api/` after editing.

## Chat assistant ("Ask SignaTE"): switched off

The chatbot is disabled for the client delivery. No page loads `assets/js/chatbot.js`, and `partials/head.html` no longer sets the chat API endpoint, so the browser makes no request to `signate-chat.b2botix.ai`. The chatbot code, its server (`chat-server/`), knowledge file and VPS are unchanged.

To switch it back on:

1. Set `CHATBOT_ENABLED = true` in `tools/build-pages.js`.
2. Add `<script src="/assets/js/chatbot.js" defer></script>` back to `index.html` and `platform/index.html`, just before the `lpb-footer:start` comment.
3. Restore the endpoint line in `partials/head.html` (it is kept there as a comment).
4. Run `node tools/build-pages.js`, which also refreshes `chat-server/knowledge.json` from the pages.
5. Remove `assets/js/chatbot.js` from `.gitattributes` if the client package should include it, and add the chat API origin to `connect-src` in the `.htaccess` Content Security Policy.

How the assistant works, its settings and the VPS setup are in [CHATBOT.md](CHATBOT.md).
