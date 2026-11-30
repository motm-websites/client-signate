/* Posts to LPB /api/leads — do NOT reintroduce PHP handlers; static hosting cannot run PHP.
   SignaTE forms: shared submit logic used by whitepaper-form.js and benchmark-form.js (contact-form.js
   no longer uses this — it posts directly, see its own header comment).
   SignateForms.bind(form, { buildPayload, defaultSuccessText, afterReset? }) validates in the browser,
   honors the "website" honeypot field (filled -> fake success, nothing sent), blocks double submits,
   posts buildPayload(form)'s result (must be the exact lead shape: { projectId, name, email, phone,
   company, message }) to studio.forgegrowth.agency/api/leads, and shows the result in the form's .form-status
   element — the form's own data-success attribute wins if set, else defaultSuccessText (/api/leads has
   no per-form message of its own to fall back to, unlike the old PHP handlers' json.message). */
(function () {
  'use strict';

  var LEADS_ENDPOINT = 'https://studio.forgegrowth.agency/api/leads';
  var FALLBACK = 'Please email us directly at products@tataelxsi.co.in.';
  var TIMEOUT_MS = 30000;

  function show(form, text, kind) {
    var status = form.querySelector('.form-status');
    if (!status) return;
    status.textContent = text;
    status.className = 'form-status ' + kind;
    status.style.display = 'block';
  }

  function clearStatus(form) {
    var status = form.querySelector('.form-status');
    if (status) { status.className = 'form-status'; status.style.display = 'none'; }
    form.querySelectorAll('[aria-invalid="true"]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
  }

  function markInvalid(form, fields) {
    if (!fields) return;
    var first = null;
    Object.keys(fields).forEach(function (name) {
      var el = form.elements[name];
      if (el && el.setAttribute) {
        el.setAttribute('aria-invalid', 'true');
        if (!first) first = el;
      }
    });
    if (first && first.focus) first.focus();
  }

  function bind(form, options) {
    if (!form || form.__signateBound) return;
    form.__signateBound = true;
    var btn = form.querySelector('[type="submit"]');
    var btnText = btn ? btn.textContent : '';
    var busy = false;

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (busy) return; // stops double clicks and repeated Enter presses
      clearStatus(form);
      if (!form.checkValidity()) { form.reportValidity(); return; }

      // Honeypot: a filled hidden "website" field means a bot. Faked
      // success, nothing is ever sent — judged here, client-side, since
      // there's no PHP backend left to judge it server-side.
      var honeypotEl = form.elements.website;
      var successText = form.getAttribute('data-success') || options.defaultSuccessText || 'Thank you, your message has been sent.';
      if (honeypotEl && honeypotEl.value.trim()) {
        show(form, successText, 'success');
        form.reset();
        if (typeof options.afterReset === 'function') options.afterReset(form);
        return;
      }

      var data = options.buildPayload(form);

      busy = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
      var ctrl = 'AbortController' in window ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
      try {
        var res = await fetch(LEADS_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(data),
          signal: ctrl ? ctrl.signal : undefined
        });
        var json = await res.json().catch(function () { return null; });
        if (res.ok && json && json.ok) {
          show(form, successText, 'success');
          form.reset();
          if (typeof options.afterReset === 'function') options.afterReset(form);
        } else {
          markInvalid(form, json && json.fields);
          show(form, (json && json.error) ? json.error : 'Something went wrong. ' + FALLBACK, 'error');
        }
      } catch (err) {
        show(form, 'Could not send your message. ' + FALLBACK, 'error');
      } finally {
        if (timer) clearTimeout(timer);
        busy = false;
        if (btn) { btn.disabled = false; btn.textContent = btnText; }
      }
    });
  }

  window.SignateForms = { bind: bind };
})();
