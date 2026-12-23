/* Posts to LPB /api/leads — do NOT reintroduce PHP handlers; static hosting cannot run PHP.
   SignaTE benchmark report "register interest" forms -> studio.forgegrowth.agency/api/leads (via
   window.SignateForms.bind, assets/js/forms/form-validation.js). Each benchmark report page has
   one form; its hidden "resource" field holds the report's slug.
   TITLES generated from tools/content/resources.js's benchmark entries — regenerate by hand if
   those entries change (slug -> title). Falls back to the raw slug if a title isn't found. */
(function () {
  'use strict';
  if (!window.SignateForms) return;

  var PROJECT_ID = 'signate';
  var TITLES = {
    'industrial-motor-reliability-benchmark': 'Industrial Motor Reliability Benchmark',
    'downtime-cost-benchmark': 'Downtime Cost Benchmark Across Critical Industries',
    'maintenance-maturity-assessment': 'Industrial Maintenance Maturity Assessment',
    'critical-motor-failure-risk': 'Critical Motor Failure Risk Across Manufacturing Industries'
  };

  document.querySelectorAll('form[data-form="benchmark"]').forEach(function (form) {
    window.SignateForms.bind(form, {
      defaultSuccessText: 'Thank you. We will send you the report when it is published.',
      buildPayload: function () {
        var f = form.elements;
        var slug = f.resource ? f.resource.value.trim() : '';
        var details = [
          ['Form', 'Benchmark report request'],
          ['Resource', TITLES[slug] || slug],
          ['Role', f.role ? f.role.value.trim() : ''],
          ['Industry', f.industry ? f.industry.value.trim() : ''],
          ['Page', location.pathname]
        ];
        var message = details.filter(function (d) { return d[1]; }).map(function (d) {
          return d[0] + ': ' + d[1];
        }).join('\n');
        return {
          projectId: PROJECT_ID,
          name: f.name.value.trim(),
          email: f.email.value.trim(),
          phone: f.phone ? f.phone.value.trim() : '',
          company: f.company.value.trim(),
          message: message
        };
      }
    });
  });
})();
