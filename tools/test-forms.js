#!/usr/bin/env node
/* Tests the PHP form handlers over HTTP. Nothing is emailed: the server must use the "log" transport.
   1. Start PHP from the project root (Git Bash / Linux / macOS):
        SIGNATE_MAIL_TRANSPORT=log SIGNATE_MAIL_LOG_FILE=/tmp/signate-mail.log SIGNATE_RATE_LIMIT_MAX=1000 \
        SIGNATE_STORAGE_DIR=/tmp/signate-forms-test php -S localhost:8080
   2. In another terminal:
        node tools/test-forms.js http://localhost:8080 /tmp/signate-mail.log
   Passing proves the PHP validates, rejects and formats correctly. It does NOT prove email delivery:
   that needs a real send on the client's hosting (see README.md). */
const fs = require('fs');
const assert = require('assert');

const BASE = (process.argv[2] || 'http://localhost:8080').replace(/\/$/, '');
const LOG = process.argv[3];
if (!LOG) { console.error('usage: node tools/test-forms.js <base-url> <mail-log-file>'); process.exit(2); }

const ORIGIN = BASE;
const human = () => 5000; // took 5 s to fill in, like a person
const unique = () => Math.random().toString(36).slice(2, 8);
const logText = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '');

async function post(path, body, { origin = ORIGIN, raw = null, type = 'application/json', accept = 'application/json' } = {}) {
  const res = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': type, Accept: accept, Origin: origin }, body: raw !== null ? raw : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, type: res.headers.get('content-type') || '' };
}

const contact = (over = {}) => ({ name: 'Asha Rao', email: 'asha@example.com', phone: '+91 98765 43210', company: 'ACME Steel', message: 'Hello ' + unique(), enquiry_type: 'general', page: '/', website: '', form_elapsed: human(), ...over });
const lead = (resource, over = {}) => ({ name: 'Ravi Kumar', email: `ravi.${unique()}@example.com`, company: 'ACME', role: 'Reliability Engineer', industry: 'Steel & Metals', resource, page: '/x/', website: '', form_elapsed: human(), ...over });

const results = [];
async function t(name, fn) {
  try { await fn(); results.push('PASS  ' + name); } catch (e) { results.push('FAIL  ' + name + '\n      ' + e.message); }
}

(async () => {
  // method, access and input handling
  await t('GET on a handler is refused with 405', async () => {
    const r = await fetch(BASE + '/api/contact-handler.php');
    assert.strictEqual(r.status, 405);
  });
  for (const f of ['config.php', 'mail-helper.php', 'form-helper.php', 'resources.php']) {
    await t(`api/${f} is not publicly readable`, async () => {
      const r = await fetch(BASE + '/api/' + f);
      const text = await r.text();
      assert.ok([403, 404].includes(r.status), 'status ' + r.status);
      assert.ok(!/mail_to|SIGNATE|<\?php/.test(text), 'content leaked');
    });
  }
  await t('broken JSON gets 400', async () => {
    const r = await post('/api/contact-handler.php', null, { raw: '{not json' });
    assert.strictEqual(r.status, 400);
  });
  await t('post from another website gets 403', async () => {
    const r = await post('/api/contact-handler.php', contact(), { origin: 'https://evil.example' });
    assert.strictEqual(r.status, 403);
  });

  // validation
  await t('missing name -> 422 naming the field', async () => {
    const r = await post('/api/contact-handler.php', contact({ name: '' }));
    assert.strictEqual(r.status, 422); assert.ok(r.json.fields.name);
  });
  await t('invalid email -> 422', async () => {
    const r = await post('/api/contact-handler.php', contact({ email: 'not-an-email' }));
    assert.strictEqual(r.status, 422); assert.ok(r.json.fields.email);
  });
  await t('whitespace-only message -> 422', async () => {
    const r = await post('/api/contact-handler.php', contact({ message: '   \n  ' }));
    assert.strictEqual(r.status, 422); assert.ok(r.json.fields.message);
  });
  await t('bad phone -> 422', async () => {
    const r = await post('/api/contact-handler.php', contact({ phone: 'call me maybe' }));
    assert.strictEqual(r.status, 422);
  });
  await t('white paper: company required', async () => {
    const r = await post('/api/whitepaper-handler.php', lead('business-case-motor-intelligence', { company: '' }));
    assert.strictEqual(r.status, 422); assert.ok(r.json.fields.company);
  });
  await t('white paper: unknown slug rejected', async () => {
    const r = await post('/api/whitepaper-handler.php', lead('made-up-paper'));
    assert.strictEqual(r.status, 422);
  });
  await t('white paper: benchmark slug is not accepted as a white paper', async () => {
    const r = await post('/api/whitepaper-handler.php', lead('downtime-cost-benchmark'));
    assert.strictEqual(r.status, 422);
  });
  await t('industry outside the list rejected', async () => {
    const r = await post('/api/benchmark-handler.php', lead('downtime-cost-benchmark', { industry: 'Banking' }));
    assert.strictEqual(r.status, 422);
  });

  // spam: looks successful, nothing sent
  await t('honeypot filled -> 200 but nothing sent', async () => {
    const before = logText().length;
    const r = await post('/api/contact-handler.php', contact({ website: 'http://spam.example' }));
    assert.strictEqual(r.status, 200); assert.strictEqual(logText().length, before);
  });
  await t('submitted instantly -> 200 but nothing sent', async () => {
    const before = logText().length;
    const r = await post('/api/contact-handler.php', contact({ form_elapsed: 300 }));
    assert.strictEqual(r.status, 200); assert.strictEqual(logText().length, before);
  });

  // real submissions: correct type in the email
  const types = { general: 'General enquiry', demo: 'Book a Demo', 'health-check': 'Free Motor Health Check', pilot: '90-Day Pilot', 'roi-assessment': 'ROI Assessment' };
  for (const [type, label] of Object.entries(types)) {
    await t(`contact ${type} -> email "${label}"`, async () => {
      const before = logText().length;
      const r = await post('/api/contact-handler.php', contact({ enquiry_type: type }));
      assert.strictEqual(r.status, 200, JSON.stringify(r.json)); assert.strictEqual(r.json.ok, true);
      const mail = logText().slice(before);
      assert.ok(mail.includes(`Subject: [SignaTE Website] ${label}: Asha Rao (ACME Steel)`), mail);
      assert.ok(mail.includes('Enquiry type: ' + label) && mail.includes('Reply-To: Asha Rao <asha@example.com>'), mail);
    });
  }
  await t('contact without enquiry_type infers it from the message', async () => {
    const before = logText().length;
    await post('/api/contact-handler.php', contact({ enquiry_type: '', message: "I'd like to book a Free Motor Health Check. " + unique() }));
    assert.ok(logText().slice(before).includes('Enquiry type: Free Motor Health Check'));
  });
  await t('white paper -> email names the paper', async () => {
    const before = logText().length;
    const r = await post('/api/whitepaper-handler.php', lead('electrical-signature-analysis-technical-guide'));
    assert.strictEqual(r.status, 200);
    assert.ok(logText().slice(before).includes('White paper: Electrical Signature Analysis: A Technical Guide'));
  });
  await t('benchmark -> email names the report', async () => {
    const before = logText().length;
    const r = await post('/api/benchmark-handler.php', lead('critical-motor-failure-risk'));
    assert.strictEqual(r.status, 200);
    assert.ok(logText().slice(before).includes('Benchmark report: Critical Motor Failure Risk Across Manufacturing Industries'));
  });

  // duplicates and injection
  await t('identical resubmission is accepted but sent only once', async () => {
    const body = contact({ message: 'dup ' + unique() });
    const before = logText().length;
    await post('/api/contact-handler.php', body);
    const second = await post('/api/contact-handler.php', body);
    assert.strictEqual(second.status, 200); assert.strictEqual(second.json.duplicate, true);
    assert.strictEqual((logText().slice(before).match(/^==== /gm) || []).length, 1);
  });
  await t('header injection in the name is neutralised', async () => {
    const before = logText().length;
    await post('/api/contact-handler.php', contact({ name: 'Bob\r\nBcc: victim@example.com', message: 'inj ' + unique() }));
    const mail = logText().slice(before);
    assert.ok(!/^Bcc:/m.test(mail), mail);
  });
  await t('HTML is stripped from the message', async () => {
    const before = logText().length;
    await post('/api/contact-handler.php', contact({ message: '<script>alert(1)</script>Plain ' + unique() }));
    assert.ok(!logText().slice(before).includes('<script>'));
  });
  await t('form-encoded posts work too', async () => {
    const r = await post('/api/contact-handler.php', null, { type: 'application/x-www-form-urlencoded', raw: new URLSearchParams(contact()).toString() });
    assert.strictEqual(r.status, 200);
  });
  await t('plain HTML form post (no JavaScript) gets an HTML page', async () => {
    const r = await post('/api/contact-handler.php', null, { type: 'application/x-www-form-urlencoded', accept: 'text/html', raw: new URLSearchParams((({ form_elapsed, page, ...rest }) => rest)(contact())).toString() });
    assert.strictEqual(r.status, 200);
    assert.ok(r.type.includes('text/html') && r.text.includes('Thank you'), 'expected the HTML thank-you page');
  });
  await t('plain HTML form post with an error gets an HTML error page', async () => {
    const r = await post('/api/contact-handler.php', null, { type: 'application/x-www-form-urlencoded', accept: 'text/html', raw: new URLSearchParams(contact({ email: '<b>x' })).toString() });
    assert.strictEqual(r.status, 422);
    assert.ok(r.text.includes('valid email') && !r.text.includes('<b>x'), 'expected the HTML error page');
  });

  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed. PHP ran correctly; email DELIVERY still has to be tested on the real host.`);
  process.exit(failed ? 1 : 0);
})();
