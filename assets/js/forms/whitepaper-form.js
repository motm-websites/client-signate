/* SignaTE white paper request forms -> /api/whitepaper-handler.php
   Each white paper page has one form; its hidden "resource" field holds the white paper's slug. */
(function () {
  'use strict';
  if (!window.SignateForms) return;
  document.querySelectorAll('form[data-form="whitepaper"]').forEach(function (form) {
    window.SignateForms.bind(form, {
      endpoint: '/api/whitepaper-handler.php',
      extra: function () { return { page: location.pathname }; }
    });
  });
})();
