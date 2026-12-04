# SignaTE website: deployment guide

This package is the complete SignaTE website (A Tata Elxsi Product). It is a conventional static website:

- **HTML** pages, **CSS** and plain **JavaScript**, served as normal files. There is no build step, no database, no Node.js and nothing to install.
- **PHP** is used only to receive the website's forms and email them to your team (`api/` folder).

The site does not depend on any server or service run by the development team. No Node.js, Python or chat server is needed: the chat assistant is not part of this package.

## Contents

| Path | What it is |
|---|---|
| `index.html`, `platform/`, `industries/`, `roi-calculator/`, `resources/` | Website pages, one `index.html` per page |
| `resources/blogs/` | Blog listing and the three blog articles |
| `assets/css/`, `assets/js/` | Styles and scripts (menus, ROI calculators, forms) |
| `assets/*.webp`, `assets/signate-logo.png` | Images and logo |
| `assets/pdfs/` | Tata Elxsi Privacy Policy and Cookie Policy |
| `api/` | PHP form handlers and their settings |
| `.htaccess` | Apache/LiteSpeed settings: security headers and blocked files |

## 1. Hosting requirements

| Requirement | Details |
|---|---|
| Web server | Apache or LiteSpeed (uses the included `.htaccess` files), or nginx/IIS with the equivalent settings in section 8 |
| PHP | **7.4 or newer** (8.1+ recommended). Standard `json` extension. No Composer packages or extra libraries |
| Email | PHP's built-in `mail()` function must be enabled **and configured by the hosting provider** to send mail (section 4) |
| HTTPS | An SSL certificate for the domain (section 7) |
| Location | The site must be served from the **root of a domain or subdomain**, for example `https://signate.io/` or `https://www.example.com/`. It does not work from a subfolder such as `https://example.com/signate/`, because pages link to `/assets/...` and `/api/...` |
| Directory URLs | `/industries/` must serve `/industries/index.html` (the default on almost every server) |

## 2. Upload the files

1. Unzip the delivery package (`signate-website.zip`, or on GitHub: **Code → Download ZIP**).
2. Upload **everything inside the unzipped folder** to the domain's web root (often `public_html/`, `htdocs/` or `www/`), keeping the folder structure. `index.html` must sit directly in the web root.
3. Make sure the hidden `.htaccess` files are uploaded too (one in the web root, one in `api/`). Some FTP programs hide files starting with a dot.
4. Open the domain in a browser and check the home page, a blog article and the menu.

## 3. Domain

Point the domain's DNS to your hosting as your provider instructs.

The blog pages and the resources listings tell search engines their address is `https://signate.io/...` (canonical and social-sharing tags). **If the website will live on a different domain**, replace `https://signate.io` with your address in:

- `resources/index.html`
- `resources/blogs/index.html`
- the three `index.html` files inside `resources/blogs/`

The home page has two sharing tags to fill in, marked `DEPLOY STEP` near the top of `index.html`: `og:url` (your home page address) and `og:image` (the full address of a 1200 × 630 image).

## 4. Configure email delivery

Each form is a normal HTML form (`method="post"`, with its PHP handler in `action`). The handler checks the data and sends one plain-text email with PHP `mail()` to `signate@tataelxsi.co.in` (the `mail_to` setting):

| Form | Where it appears | Handler |
|---|---|---|
| Contact / General enquiry, Book a Demo, Free Motor Health Check, 90-Day Pilot, ROI Assessment | Home page, `#contact` | `api/contact-handler.php` |
| White paper request | White paper pages (not published yet) | `api/whitepaper-handler.php` |
| Benchmark report interest | Benchmark report pages (not published yet) | `api/benchmark-handler.php` |

The Book a Demo, Health Check, Pilot and ROI buttons open the home page contact form with a pre-filled message. The email subject shows which one was chosen, for example `[SignaTE Website] Book a Demo: Jane Smith (Acme Steel)`. **Reply** in your email program answers the visitor directly.

With JavaScript (every normal visit), the form is sent in the background and the result appears inside the form. If JavaScript is switched off or fails to load, the browser posts the form directly to the handler, which answers with a simple result page and a link back to the site. Both ways go through the same server checks and send the same email.

### Settings

Create `api/config.local.php` on the server by copying `api/config.local.example.php`, then edit the values:

| Setting | Required | Default | Purpose |
|---|---|---|---|
| `mail_to` | Yes (confirm) | `signate@tataelxsi.co.in` | Who receives form submissions |
| `mail_from` | **Yes** | *(empty: forms refuse to send until set)* | Sender address. Must be on a domain your server is allowed to send for, e.g. `no-reply@your-domain.com` |
| `mail_from_name` | No | `SignaTE Website` | Sender display name |
| `mail_envelope_from` | Host-dependent | *(empty)* | Envelope sender passed to `mail()` as `-f`. Some hosts require it to equal `mail_from` |
| `storage_dir` | No | system temp folder | Writable folder for rate-limit markers. Best outside the web root |
| `trust_proxy` | Behind a proxy/CDN | `false` | Take the visitor IP from `X-Forwarded-For` (needed for correct rate limiting behind Cloudflare or a load balancer) |
| `allowed_origins` | Rarely | *(empty)* | Extra site addresses allowed to post to the forms (the site's own address is always allowed) |
| `rate_limit_max` / `rate_limit_window` | No | `5` / `600` s | Submissions allowed per visitor IP per window |

Instead of `config.local.php`, the same settings can be set as environment variables in the hosting control panel, Apache `SetEnv` or PHP-FPM `env[...]`: `SIGNATE_MAIL_TO`, `SIGNATE_MAIL_FROM`, `SIGNATE_MAIL_FROM_NAME`, `SIGNATE_MAIL_ENVELOPE_FROM`, `SIGNATE_STORAGE_DIR`, `SIGNATE_TRUST_PROXY`, `SIGNATE_ALLOWED_ORIGINS`, `SIGNATE_RATE_LIMIT_MAX`, `SIGNATE_RATE_LIMIT_WINDOW`. `config.local.php` wins if both are set.

`config.local.php` is blocked from web access by `api/.htaccess` and by a check inside the file. Keep it on the server only and never publish it.

### Mail server and credentials

The website sends with PHP `mail()`, which hands each message to the mail system your hosting provider configures for PHP (sendmail, Postfix or the host's mail relay). The website itself never stores an email password.

- On shared hosting, `mail()` usually works once `mail_from` is an address on your domain. Ask your provider if it is disabled.
- If your organisation requires sending through its own mail server or a relay service with a username and password, that is configured **on the server** by the hosting provider or server administrator (for example a sendmail/Postfix relay, or the host's "PHP mail relay" setting). Those credentials belong in the server's mail configuration, never in the website files.
- Many cloud servers (AWS, Azure, Google Cloud, plain VPS) block outgoing mail on port 25 by default, so `mail()` needs a configured relay there.

**For reliable delivery**, the sending domain needs an SPF record that includes your server or relay. DKIM signing is recommended and a DMARC record advised. Without SPF, messages often land in spam or are rejected.

**Email delivery has not been tested on your hosting.** Do not treat the forms as working until a test enquiry has arrived in the recipient's inbox (section 5).

## 5. Test each form

1. Open the home page, scroll to the contact form, and send a message using your own email address.
2. Open these links on your domain, and send the pre-filled form each time:
   - `/?msg=I'd like to book a SignaTE demo.#contact` (Book a Demo)
   - `/?msg=I'd like to book a Free Motor Health Check.#contact` (Free Motor Health Check)
   - `/?msg=I'd like to discuss a 90-Day Pilot.#contact` (90-Day Pilot)
   - `/?msg=I'd like an ROI assessment.#contact` (ROI Assessment)
3. For each, check that the email arrives at `mail_to`, is not in spam, shows the right enquiry type in the subject, and that **Reply** goes to the visitor's address.
4. Check that errors are handled: submit with an invalid email address (the form shows a message and nothing is sent), and send 6 different messages within 10 minutes (the 6th is refused with "Too many submissions"; an identical message sent twice is accepted but emailed only once).
5. Optional: switch JavaScript off in the browser, send the form once more, and check that a plain "Thank you" page appears and the email arrives.

What a visitor sees:

| Situation | Message |
|---|---|
| Sent | "Thank you, your enquiry has been sent…" |
| Missing or invalid field | The problem field is highlighted with a short explanation |
| Too many submissions | Asked to try again in a few minutes |
| Mail not configured or refused | "Your message could not be sent right now. Please email us directly at signate@tataelxsi.co.in." Details go to the PHP error log only |

Spam protection: a hidden honeypot field, a minimum fill time of 2 seconds, a per-IP rate limit, a guard against identical resubmissions within 10 minutes, and a check that the post came from this website. Detected spam gets a normal-looking reply and no email is sent.

To test without sending email, set `SIGNATE_MAIL_TRANSPORT=log` (or `'mail_transport' => 'log'` in `config.local.php`): each email is written to the file in `mail_log_file` instead. Remove the setting afterwards.

### Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "Your message could not be sent right now" | `mail_from` not set, `mail()` disabled, or the mail system refused the message | Check the PHP error log for `[signate-forms]` lines; set `mail_from`; ask the host to enable or configure `mail()` |
| Form says sent, but no email arrives | The server accepted the message but delivery failed or it went to spam | Check spam; check the server's mail log; add SPF/DKIM; set `mail_envelope_from` |
| "This form can only be submitted from the SignaTE website" | The site is reached through a host name the server doesn't see (proxy/CDN rewriting `Host`) | Add the public address to `allowed_origins` |
| Every visitor gets "Too many submissions" | Behind a proxy, all visitors share the proxy IP | Set `trust_proxy` to `true` |
| 404 on `/api/contact-handler.php` | `api/` not uploaded, or PHP not enabled for that folder | Upload `api/`; enable PHP |
| PHP source is downloaded instead of run | The server isn't executing PHP | Enable PHP for `.php` files |
| The result opens on a plain page instead of inside the form | The form scripts did not load, so the browser posted the form directly (it still works) | Check that `/assets/js/forms/*.js` were uploaded (browser developer tools → Network) |

## 6. Security

Already in place:

- The forms validate and clean every field on the server, strip characters that could inject email headers, and never show PHP errors, file paths or settings to visitors.
- `api/.htaccess` blocks direct access to the PHP settings and helper files, which also refuse direct requests themselves on servers that ignore `.htaccess`.
- The root `.htaccess` turns off directory listings, blocks hidden files (`.env`, `.git`, ...) plus documentation, log and backup files, and sends these headers:

| Header | Value | Status |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | On |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | On |
| `Permissions-Policy` | camera, microphone, geolocation, payment and USB off | On |
| `X-Frame-Options` and CSP `frame-ancestors 'self'` | Clickjacking protection | On |
| `Content-Security-Policy` (full policy) | Only this site's own files, plus Google Fonts | **Report-only**: logs problems in the browser console but blocks nothing. After checking every page on the live site with the developer console open, rename the header to `Content-Security-Policy` in `.htaccess` |
| `Strict-Transport-Security` | `max-age=31536000` | **Off**: enable only once HTTPS works (section 7) |

The full Content Security Policy allows one inline script (the menu in the page header) by its SHA-256 hash. If that script is ever edited, recalculate the value. The browser console shows the expected hash in its CSP report.

No passwords, API keys or other secrets are included in this package.

## 7. HTTPS

1. Install an SSL certificate for the domain. Most hosts offer free Let's Encrypt certificates in the control panel.
2. Check that `https://your-domain/` loads without browser warnings.
3. In the root `.htaccess`, uncomment the **HTTPS** block to redirect all visitors from `http://` to `https://`.
4. After a few days without problems, uncomment the `Strict-Transport-Security` line.

## 8. nginx or IIS

These servers ignore `.htaccess` files. Configure the equivalent rules. For nginx, inside the site's `server { }` block:

```nginx
index index.html;
location ~ /\.(?!well-known/) { return 404; }
location ~* \.(md|log|bak|old|orig|sql|sh|ini|dist|swp)$ { return 404; }
location ~ ^/api/(config|config\.local|config\.local\.example|form-helper|mail-helper|resources)\.php$ { return 404; }
location ~ \.php$ { include fastcgi_params; fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name; fastcgi_pass unix:/run/php/php-fpm.sock; }

add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header Content-Security-Policy "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'" always;
```

Copy the full report-only policy from the root `.htaccess` if you want it too. Adjust `fastcgi_pass` to your PHP-FPM socket.

## 9. What you need to provide

- [ ] The domain, DNS access and an SSL certificate
- [ ] PHP hosting with `mail()` enabled and configured (or a server-level mail relay)
- [ ] `mail_to`: the inbox that receives enquiries (currently `signate@tataelxsi.co.in`)
- [ ] `mail_from`: a sender address on your domain, with SPF (and ideally DKIM) set up
- [ ] Whether the site sits behind a proxy or CDN (then `trust_proxy`)
- [ ] The home page `og:url` and `og:image` values (section 3)

## 10. External services

| Service | Used for | Account needed |
|---|---|---|
| Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) | The Open Sans typeface | No. Optional: self-host the font files and remove the three Google Fonts lines from each page |

There is no analytics, tag manager, advertising, chat or map service. The cookie banner tells visitors the site uses no analytics or advertising cookies. If you add analytics later, you need your own account. Add the script as `<script type="text/plain" data-consent="analytics" src="..."></script>` so it runs only after the visitor accepts cookies, and check that the Cookie Policy covers it.
