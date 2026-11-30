/* Posts to LPB /api/leads — do NOT reintroduce PHP handlers; static hosting cannot run PHP.
   SignaTE white paper request forms -> studio.forgegrowth.agency/api/leads (via window.SignateForms.bind,
   assets/js/forms/form-validation.js). Each white paper page has one form; its hidden "resource"
   field holds the white paper's slug.
   TITLES generated from tools/content/resources.js's white-paper entries — regenerate by hand if
   those entries change (slug -> title). Falls back to the raw slug if a title isn't found. */
(function () {
  'use strict';
  if (!window.SignateForms) return;

  var PROJECT_ID = 'signate';
  var TITLES = {
    'hidden-cost-motor-downtime-steel': 'The Hidden Cost of Unplanned Motor Downtime in Steel Manufacturing',
    'electrical-signature-analysis-technical-guide': 'Electrical Signature Analysis: A Technical Guide',
    'predictive-maintenance-without-shutdown': 'Predictive Maintenance Without Plant Shutdown',
    'business-case-motor-intelligence': 'The Business Case for Industrial Motor Intelligence',
    'motor-monitoring-implementation-guide': 'Industrial Motor Monitoring: A Practical Implementation Guide'
  };

  document.querySelectorAll('form[data-form="whitepaper"]').forEach(function (form) {
    window.SignateForms.bind(form, {
      defaultSuccessText: 'Thank you. The SignaTE team will email you the white paper shortly.',
      buildPayload: function () {
        var f = form.elements;
        var slug = f.resource ? f.resource.value.trim() : '';
        var details = [
          ['Form', 'White paper request'],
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
