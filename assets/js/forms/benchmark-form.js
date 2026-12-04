/* SignaTE benchmark report "register interest" forms -> /api/benchmark-handler.php
   Each benchmark report page has one form; its hidden "resource" field holds the report's slug. */
(function () {
  'use strict';
  if (!window.SignateForms) return;
  document.querySelectorAll('form[data-form="benchmark"]').forEach(function (form) {
    window.SignateForms.bind(form, {
      endpoint: '/api/benchmark-handler.php',
      extra: function () { return { page: location.pathname }; }
    });
  });
})();
