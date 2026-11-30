/* SignaTE homepage contact form -> studio.forgegrowth.agency/api/leads
   Also handles Book a Demo, Free Motor Health Check, 90-Day Pilot and ROI Assessment:
   those buttons link to /?msg=...#contact, which pre-fills the message and sets the enquiry type.
   Self-contained submit handler (does not use window.SignateForms.bind) so this fix stays scoped
   to this one form and doesn't touch the shared helper other forms still use. */
(function () {
  'use strict';
  var LEADS_ENDPOINT = 'https://studio.forgegrowth.agency/api/leads';
  var PROJECT_ID = 'signate';
  var FALLBACK = 'Please email us directly at products@tataelxsi.co.in.';

  var form = document.querySelector('form[data-form="contact"]');
  if (!form) return;

  function enquiryType(message) {
    var m = String(message || '').toLowerCase();
    if (m.indexOf('free motor health check') !== -1) return 'health-check';
    if (m.indexOf('90-day pilot') !== -1) return 'pilot';
    if (m.indexOf('roi assessment') !== -1) return 'roi-assessment';
    if (m.indexOf('demo') !== -1) return 'demo';
    return 'general';
  }

  var ENQUIRY_LABELS = {
    general: 'General enquiry',
    demo: 'Book a Demo',
    'health-check': 'Free Motor Health Check',
    pilot: '90-Day Pilot',
    'roi-assessment': 'ROI Assessment'
  };

  var typeField = form.querySelector('input[name="enquiry_type"]');
  var initialType = 'general';
  try {
    var msg = new URLSearchParams(location.search).get('msg');
    if (msg) {
      var box = form.querySelector('textarea[name="message"]');
      if (box && !box.value) box.value = msg.slice(0, 2000);
      initialType = enquiryType(msg);
    }
  } catch (e) {}
  if (typeField) typeField.value = initialType;

  var readyAt = Date.now();
  var busy = false;

  function show(text, kind) {
    var status = form.querySelector('.form-status');
    if (!status) return;
    status.textContent = text;
    status.className = 'form-status ' + kind;
    status.style.display = 'block';
  }
  function clearStatus() {
    var status = form.querySelector('.form-status');
    if (status) { status.className = 'form-status'; status.style.display = 'none'; }
  }
  function silentlySucceed() {
    show(form.getAttribute('data-success') || 'Thank you, your message has been sent.', 'success');
    form.reset();
    readyAt = Date.now();
    if (typeField) typeField.value = 'general';
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    clearStatus();
    if (!form.checkValidity()) { form.reportValidity(); return; }

    var f = form.elements;

    // Honeypot: a filled hidden "website" field means a bot. Same bot
    // signal this form always had — only where it's judged moved client-
    // side, since there's no PHP backend left to judge it. Faked success,
    // nothing is ever sent.
    var honeypot = f.website ? f.website.value.trim() : '';
    // "Ready at" timing was previously sent to the PHP handler as
    // form_elapsed for it to judge; /api/leads has no use for that field,
    // so the same near-instant-submit-is-a-bot check now runs here instead
    // of being sent anywhere.
    var elapsed = Date.now() - readyAt;
    if (honeypot || elapsed < 1500) {
      silentlySucceed();
      return;
    }

    var name = f.name.value.trim();
    var email = f.email.value.trim();
    var phone = f.phone ? f.phone.value.trim() : '';
    var company = f.company ? f.company.value.trim() : '';
    var challenge = f.message.value.trim();
    var typeLabel = ENQUIRY_LABELS[typeField ? typeField.value : initialType] || ENQUIRY_LABELS.general;

    var details = [
      ['Message', challenge],
      ['Enquiry type', typeLabel],
      ['Page', location.pathname]
    ];
    var message = details.filter(function (d) { return d[1]; }).map(function (d) {
      return d[0] + ': ' + d[1];
    }).join('\n');

    var btn = form.querySelector('[type="submit"]');
    var btnText = btn ? btn.textContent : '';
    busy = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }

    fetch(LEADS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: PROJECT_ID,
        name: name,
        email: email,
        phone: phone,
        company: company,
        message: message
      })
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (json) { return { ok: res.ok, json: json }; });
      })
      .then(function (result) {
        if (result.ok && result.json && result.json.ok) {
          silentlySucceed();
        } else {
          var errMsg = (result.json && result.json.error) ? result.json.error : ('Something went wrong. ' + FALLBACK);
          show(errMsg, 'error');
        }
      })
      .catch(function () {
        show('Could not send your message. ' + FALLBACK, 'error');
      })
      .finally(function () {
        busy = false;
        if (btn) { btn.disabled = false; btn.textContent = btnText; }
      });
  });
})();
