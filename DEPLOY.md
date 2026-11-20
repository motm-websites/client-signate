# Deploying the SignaTE website

The site is static HTML, CSS and JavaScript plus a small PHP backend for the forms. There is no build step, no database and no package manager. Copy the repository to a web server that runs PHP, set the mail settings, and test a real submission.

> **Email delivery is not verified yet.** The forms use PHP's built-in `mail()`, and delivery depends entirely on the hosting server's outbound mail setup. Do not treat the forms as working until a test enquiry has arrived in the recipient's inbox from the production server (step 4).

---

## 1. Server requirements

| Need | Details |
|---|---|
| PHP | **7.4 or newer** (8.1+ recommended). Extensions: `json` (standard). `mbstring` optional. No Composer packages. |
| Web server | Any server that runs `.php` files and serves static files (Apache, nginx + PHP-FPM, LiteSpeed, IIS, managed hosting). |
| Outbound email | PHP `mail()` must be enabled and the server allowed to send mail (sendmail/Postfix or the host's mail relay). Many cloud servers block port 25 by default. |
| Writable temp folder | For rate-limit and duplicate markers. Defaults to the system temp folder (`sys_get_temp_dir()`). Override with `SIGNATE_STORAGE_DIR`. Keep it outside the web root. If it isn't writable, forms still work but without rate limiting. |
| HTTPS | Required in production. |
| Directory URLs | `/industries/` must serve `/industries/index.html` (default on almost every server). |

## 2. Project structure

```
index.html, platform/, industries/, roi-calculator/, resources/   static pages (generated pages: see README.md)
assets/
  css/site.css
  js/site.js                       menus, tabs, cookie banner, filters
  js/roi.js                        ROI calculators (browser only)
  js/chatbot.js                    chat assistant (see CHATBOT.md)
  js/forms/form-validation.js      shared form submit: validation, double-submit guard, messages
  js/forms/contact-form.js         homepage contact form -> /api/contact-handler.php
  js/forms/whitepaper-form.js      white paper forms     -> /api/whitepaper-handler.php
  js/forms/benchmark-form.js       benchmark forms       -> /api/benchmark-handler.php
  signate-logo.png                 logo (header and footer)
  pdfs/                            Tata Elxsi Privacy Policy and Cookie Policy
api/
  contact-handler.php              endpoint: contact / demo / health check / pilot / ROI assessment
  whitepaper-handler.php           endpoint: white paper requests
  benchmark-handler.php            endpoint: benchmark report registrations
  form-helper.php                  shared: POST-only, origin check, validation, spam checks, rate limit, JSON
  mail-helper.php                  shared: email formatting and sending (the only file that sends mail)
  config.php                       settings (recipient, sender, limits); reads env vars and config.local.php
  resources.php                    generated list of valid white papers, reports and industries
  .htaccess                        Apache: blocks direct access to the helper files
chat-server/                       chat assistant API (separate Node service, see CHATBOT.md)
tools/                             page generator and tests (not needed on the web server)
```

Only the three `*-handler.php` files are web endpoints. The other PHP files return **404** if requested directly (a check inside each file), and Apache also blocks them through `api/.htaccess`.

## 3. Form endpoints

| Form | Pages | Endpoint | Fields (* required) | Email subject |
|---|---|---|---|---|
| Contact (also Book a Demo, Free Motor Health Check, 90-Day Pilot, ROI Assessment) | `/#contact` | `POST /api/contact-handler.php` | name*, email*, phone, company, message*, enquiry_type | `[SignaTE Website] <Enquiry type>: <Name> (<Company>)` |
| White paper request | 5 pages under `/resources/white-papers/` | `POST /api/whitepaper-handler.php` | name*, email*, company*, role, industry, resource* | `[SignaTE Website] White paper request: <Title> (<Company>)` |
| Benchmark report interest | 4 pages under `/resources/benchmark-reports/` | `POST /api/benchmark-handler.php` | name*, email*, company*, role, industry, resource* | `[SignaTE Website] Benchmark report interest: <Title> (<Company>)` |

How the enquiry type is chosen: the Demo, Health Check, Pilot and ROI buttons link to `/?msg=...#contact`. `contact-form.js` pre-fills the message and sets `enquiry_type` (`general`, `demo`, `health-check`, `pilot`, `roi-assessment`). If it's missing, the PHP works it out from the message the same way.

All endpoints accept JSON (what the site sends) or a normal form post, and reply with JSON:

| Status | Meaning |
|---|---|
| 200 `{ ok: true, message }` | Sent (or a repeat of an identical submission within 10 minutes, which is not sent twice) |
| 400 | Body could not be read |
| 403 | Posted from another website |
| 405 | Not a POST |
| 422 `{ ok: false, error, fields }` | Validation failed; `fields` names each problem field |
| 429 | Too many submissions from one IP (default 5 per 10 minutes) |
| 500 | Mail not configured or the server refused the message; details go to the PHP error log, never to the visitor |

Spam protection: a hidden `website` field (honeypot) and a minimum fill time of 2 seconds. Spam gets a normal-looking 200 so bots learn nothing, and no email is sent.

## 4. Configure email

Settings live in `api/config.php`. **Don't edit that file**; override it in one of two ways:

**Option A: environment variables** (hosting control panel, Apache `SetEnv`, PHP-FPM `env[...]`):

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `SIGNATE_MAIL_TO` | Yes (confirm) | `products@tataelxsi.co.in` | Who receives submissions |
| `SIGNATE_MAIL_FROM` | **Yes** | *(empty: forms refuse to send until set)* | Sender address. Must be on a domain the server may send for, e.g. `no-reply@client-domain.com` |
| `SIGNATE_MAIL_FROM_NAME` | No | `SignaTE Website` | Sender display name |
| `SIGNATE_MAIL_ENVELOPE_FROM` | Host-dependent | *(empty)* | Envelope sender passed to `mail()` as `-f`. Some hosts require it to equal the From address |
| `SIGNATE_MAIL_TRANSPORT` | No | `mail` | `mail` sends; `log` writes to a file instead (testing only) |
| `SIGNATE_MAIL_LOG_FILE` | No | system temp `/signate-mail.log` | Used by the `log` transport |
| `SIGNATE_RATE_LIMIT_MAX` / `SIGNATE_RATE_LIMIT_WINDOW` | No | `5` / `600` s | Per-IP limit |
| `SIGNATE_DUPLICATE_WINDOW` | No | `600` s | Identical resubmissions in this window are not re-sent |
| `SIGNATE_STORAGE_DIR` | No | system temp `/signate-forms` | Writable folder for rate-limit markers |
| `SIGNATE_TRUST_PROXY` | Behind a proxy/CDN | `false` | Take the visitor IP from `X-Forwarded-For` |
| `SIGNATE_ALLOWED_ORIGINS` | Rarely | *(empty)* | Extra origins allowed to post (the site's own host is always allowed) |

**Option B: `api/config.local.php`** (git-ignored, so it never goes to GitHub):

```php
<?php
return [
    'mail_to'   => 'leads@client-domain.com',
    'mail_from' => 'no-reply@client-domain.com',
    'mail_envelope_from' => 'no-reply@client-domain.com',
];
```

**Deliverability checklist for the sending domain:** SPF must include the hosting server or relay; DKIM signing is recommended; a DMARC record is advised. Without SPF, messages often land in spam or are rejected.

**If the host doesn't support `mail()`** (common on cloud VMs and containers): add an SMTP transport in `api/mail-helper.php` inside `signate_send_mail()`. That is the only file that needs to change; handlers and frontend stay the same.

### Test on the real server

1. Submit the contact form with your own email address.
2. Check that the message arrives at `SIGNATE_MAIL_TO`, isn't in spam, shows the right enquiry type, and that **Reply** goes to the visitor's address.
3. Repeat once from a white paper page and once from a benchmark page.
4. If nothing arrives, see section 7.

## 5. Web server notes

- **Apache / LiteSpeed:** works as is (`api/.htaccess` included). `AllowOverride` must permit `.htaccess` for the extra protection; the PHP-level 404 applies regardless.
- **nginx:** route `.php` to PHP-FPM as usual. Optional extra rule:
  ```nginx
  location ~ ^/api/(config|config\.local|form-helper|mail-helper|resources)\.php$ { return 404; }
  ```
- **Exclude from the web root** (not needed on the server): `tools/`, `.lpb/`, `.vscode/`, `*.md`. `chat-server/` is only needed where the chat API runs (see below).
- **Permissions:** PHP files readable by the web server; nothing in the project needs to be writable. Only `SIGNATE_STORAGE_DIR` (default: system temp) must be writable.
- **Search engines:** the current staging server sends `X-Robots-Tag: noindex`. Don't copy that header to production. Fill in `og:url` and `og:image` in `index.html` (marked `DEPLOY STEP`).

## 6. Test the PHP handlers (no email sent)

From the project root, with PHP and Node installed:

```bash
SIGNATE_MAIL_TRANSPORT=log SIGNATE_MAIL_LOG_FILE=/tmp/signate-mail.log SIGNATE_RATE_LIMIT_MAX=1000 \
SIGNATE_STORAGE_DIR=/tmp/signate-forms-test php -S localhost:8080
# second terminal
node tools/test-forms.js http://localhost:8080 /tmp/signate-mail.log
```

This covers: POST-only, helper files not readable, bad JSON, cross-site posts, required fields, invalid email and phone, unknown white paper or report, wrong industry, honeypot, instant submits, every enquiry type in the email, duplicate guard, header-injection attempts, HTML stripping and form-encoded posts. Open `/tmp/signate-mail.log` to read the emails that would have been sent.

**A passing test proves the PHP runs correctly. It does not prove email delivery.** That needs step 4 on the production server.

## 7. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Form shows "Your message could not be sent right now" | `SIGNATE_MAIL_FROM` not set, `mail()` disabled, or the mail system refused the message | Check the PHP error log for `[signate-forms]` lines; set the sender; enable `mail()` or add SMTP |
| Form says sent, but no email arrives | Server accepted the message but delivery failed or it went to spam | Check spam; check the server's mail log (`/var/log/mail.log`); add SPF/DKIM; set `SIGNATE_MAIL_ENVELOPE_FROM` |
| "This form can only be submitted from the SignaTE website" (403) | Site reached through a different host name than the browser uses (proxy/CDN rewriting `Host`) | Add the public origin to `SIGNATE_ALLOWED_ORIGINS` |
| Every visitor hits "Too many submissions" | Behind a proxy, all visitors share the proxy IP | Set `SIGNATE_TRUST_PROXY=true` |
| 404 on `/api/contact-handler.php` | `api/` not uploaded, or PHP not enabled for that folder | Upload `api/`; enable PHP |
| The PHP source is downloaded instead of run | Server isn't executing PHP | Enable PHP for `.php` files |
| Forms do nothing | JavaScript failed to load | Check that `/assets/js/forms/*.js` are deployed (browser dev tools → Network) |

## 8. Things that still depend on external services

| Item | Status |
|---|---|
| Lead forms | **Self-contained** (PHP in `api/`). No longer use `studio.b2botix.ai` or Resend. |
| Logo | **Self-contained** (`assets/signate-logo.png`). |
| Policy PDFs | **Self-contained** (`assets/pdfs/`). |
| Google Fonts | Third party (fonts.googleapis.com). Optional to self-host later. |
| Chat assistant | **Still runs on the current VPS** (`signate-chat.b2botix.ai`, endpoint set in `partials/head.html`). Migration is a separate task; see CHATBOT.md. If it is unavailable, the chat falls back to its built-in answers. |

## 9. Still to confirm once hosting is chosen

- [ ] Hosting provider and PHP version
- [ ] Whether `mail()` is available, or an SMTP relay is needed (then add an SMTP transport in `mail-helper.php`)
- [ ] `SIGNATE_MAIL_TO` (currently defaults to products@tataelxsi.co.in) and `SIGNATE_MAIL_FROM`
- [ ] SPF/DKIM for the sending domain
- [ ] Proxy/CDN in front (then `SIGNATE_TRUST_PROXY=true`)
- [ ] Real end-to-end test: enquiry received in the inbox from the production server
