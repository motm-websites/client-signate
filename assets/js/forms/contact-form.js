/* SignaTE homepage contact form -> /api/contact-handler.php
   Also handles Book a Demo, Free Motor Health Check, 90-Day Pilot and ROI Assessment:
   those buttons link to /?msg=...#contact, which pre-fills the message and sets the enquiry type. */
(function () {
  'use strict';
  var form = document.querySelector('form[data-form="contact"]');
  if (!form || !window.SignateForms) return;

  // Keep in step with signate_infer_enquiry_type() in api/contact-handler.php
  function enquiryType(message) {
    var m = String(message || '').toLowerCase();
    if (m.indexOf('free motor health check') !== -1) return 'health-check';
    if (m.indexOf('90-day pilot') !== -1) return 'pilot';
    if (m.indexOf('roi assessment') !== -1) return 'roi-assessment';
    if (m.indexOf('demo') !== -1) return 'demo';
    return 'general';
  }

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

  window.SignateForms.bind(form, {
    endpoint: '/api/contact-handler.php',
    extra: function () { return { page: location.pathname }; },
    // after a successful send the form is blank, so the next enquiry is a general one
    afterReset: function () { if (typeField) typeField.value = 'general'; }
  });
})();
