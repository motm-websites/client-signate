/* SignaTE forms: shared submit logic used by contact-form.js, whitepaper-form.js and benchmark-form.js.
   The form's action attribute names its PHP handler. Without JavaScript the browser posts the form there
   normally and the handler answers with an HTML page; with JavaScript this script sends JSON instead.
   SignateForms.bind(form, { endpoint, extra }) validates in the browser, posts JSON to the PHP handler,
   blocks double submits and shows the result in the form's .form-status element.
   The PHP handler validates everything again; the browser checks are only for convenience. */
(function () {
  'use strict';

  var FALLBACK = 'Please email us directly at signate@tataelxsi.co.in.';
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

  // when the form was ready to use; the server treats near-instant submits as bots.
  // Only the elapsed time is sent, so a wrong clock on the visitor's computer can't matter.
  function stamp(form) {
    form.__signateReadyAt = Date.now();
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
    stamp(form);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (busy) return; // stops double clicks and repeated Enter presses
      clearStatus(form);
      if (!form.checkValidity()) { form.reportValidity(); return; }

      var data = {};
      new FormData(form).forEach(function (value, key) { data[key] = typeof value === 'string' ? value : ''; });
      var extra = typeof options.extra === 'function' ? options.extra(form) : (options.extra || {});
      Object.keys(extra).forEach(function (k) { data[k] = extra[k]; });
      data.form_elapsed = Date.now() - form.__signateReadyAt;

      busy = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
      var ctrl = 'AbortController' in window ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
      try {
        var res = await fetch(form.getAttribute('action') || options.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(data),
          signal: ctrl ? ctrl.signal : undefined
        });
        var json = await res.json().catch(function () { return null; });
        if (res.ok && json && json.ok) {
          show(form, form.getAttribute('data-success') || json.message || 'Thank you, your message has been sent.', 'success');
          form.reset();
          stamp(form);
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
