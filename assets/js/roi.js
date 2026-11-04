/* SignaTE industry ROI calculators.
   Mount with <div data-roi="steel-metals"></div>, or <div data-roi-hub></div> for the industry picker.
   All default values are illustrative examples, not benchmarks or SignaTE pricing. */
(function (root) {
  'use strict';

  /* Shared fields appended to every industry */
  function common(avoid, invest) {
    return [
      { id: 'avoid', label: 'Share of these losses early warning could avoid', unit: '%', min: 0, max: 100, step: 5, value: avoid,
        hint: 'Your own estimate. There is no universal figure; it depends on how much lead time your team can act on.' },
      { id: 'invest', label: 'Annual SignaTE investment', unit: '$', money: true, min: 0, max: 1000000, step: 1000, value: invest,
        hint: 'Example placeholder only, not SignaTE pricing. Replace it with your quotation.' }
    ];
  }

  var INDUSTRIES = {
    'steel-metals': {
      name: 'Steel & Metals',
      inputs: [
        { id: 'lossHr', label: 'Production loss per hour of stoppage', unit: '$', money: true, min: 0, max: 500000, step: 1000, value: 25000 },
        { id: 'events', label: 'Unplanned motor-related stoppages per year', unit: 'events', min: 0, max: 50, step: 1, value: 4 },
        { id: 'hours', label: 'Average downtime per stoppage', unit: 'hours', min: 0, max: 168, step: 1, value: 8 },
        { id: 'affected', label: 'Share of production affected by the stoppage', unit: '%', min: 0, max: 100, step: 5, value: 60 }
      ].concat(common(40, 60000)),
      exposure: function (v) { return v.events * v.hours * v.lossHr * (v.affected / 100); },
      formula: 'Stoppages per year × hours per stoppage × production loss per hour × share of production affected'
    },
    'oil-gas': {
      name: 'Oil & Gas',
      inputs: [
        { id: 'volume', label: 'Production volume lost per hour of downtime', unit: 'units/h', min: 0, max: 20000, step: 50, value: 500,
          hint: 'Barrels, m³ or tonnes, as long as the value per unit below uses the same unit.' },
        { id: 'value', label: 'Value per unit of production', unit: '$', money: true, min: 0, max: 1000, step: 1, value: 60 },
        { id: 'hours', label: 'Average downtime per failure', unit: 'hours', min: 0, max: 336, step: 1, value: 12 },
        { id: 'events', label: 'Pump or compressor motor failures per year', unit: 'events', min: 0, max: 50, step: 1, value: 3 }
      ].concat(common(40, 60000)),
      exposure: function (v) { return v.events * v.hours * v.volume * v.value; },
      formula: 'Failures per year × hours per failure × volume lost per hour × value per unit'
    },
    'chemicals': {
      name: 'Chemicals & Petrochemicals',
      inputs: [
        { id: 'batchHr', label: 'Batch production value lost per hour of interruption (per line)', unit: '$', money: true, min: 0, max: 200000, step: 500, value: 8000 },
        { id: 'hours', label: 'Process interruption duration', unit: 'hours', min: 0, max: 168, step: 1, value: 10 },
        { id: 'restart', label: 'Restart, cleaning and off-spec costs per event', unit: '$', money: true, min: 0, max: 1000000, step: 1000, value: 20000 },
        { id: 'lines', label: 'Production lines affected per event', unit: 'lines', min: 1, max: 20, step: 1, value: 1 },
        { id: 'events', label: 'Motor failure events per year', unit: 'events', min: 0, max: 50, step: 1, value: 3 }
      ].concat(common(40, 50000)),
      exposure: function (v) { return v.events * (v.lines * v.hours * v.batchHr + v.restart); },
      formula: 'Events per year × (lines affected × interruption hours × value lost per hour + restart costs per event)'
    },
    'power-energy': {
      name: 'Power & Energy',
      inputs: [
        { id: 'mw', label: 'Generation capacity affected', unit: 'MW', min: 0, max: 2000, step: 5, value: 100 },
        { id: 'hours', label: 'Outage or derate duration per event', unit: 'hours', min: 0, max: 336, step: 1, value: 10 },
        { id: 'mwh', label: 'Value of lost generation', unit: '$/MWh', money: true, min: 0, max: 1000, step: 1, value: 50 },
        { id: 'events', label: 'Motor failure events per year', unit: 'events', min: 0, max: 50, step: 1, value: 2 },
        { id: 'repair', label: 'Repair and replacement cost per event', unit: '$', money: true, min: 0, max: 2000000, step: 5000, value: 40000 }
      ].concat(common(40, 60000)),
      exposure: function (v) { return v.events * (v.mw * v.hours * v.mwh + v.repair); },
      formula: 'Events per year × (MW affected × outage hours × value per MWh + repair and replacement cost)'
    },
    'cement-mining': {
      name: 'Cement & Mining',
      inputs: [
        { id: 'tph', label: 'Tonnes of output lost per hour of stoppage', unit: 't/h', min: 0, max: 5000, step: 10, value: 150 },
        { id: 'perT', label: 'Value per tonne', unit: '$', money: true, min: 0, max: 1000, step: 1, value: 60,
          hint: 'Together these give your production loss per hour.' },
        { id: 'hours', label: 'Kiln or mill stoppage duration', unit: 'hours', min: 0, max: 336, step: 1, value: 12 },
        { id: 'events', label: 'Motor failure events per year', unit: 'events', min: 0, max: 50, step: 1, value: 3 },
        { id: 'recovery', label: 'Recovery costs per event (restart fuel, repairs)', unit: '$', money: true, min: 0, max: 1000000, step: 1000, value: 25000 }
      ].concat(common(40, 50000)),
      exposure: function (v) { return v.events * (v.hours * v.tph * v.perT + v.recovery); },
      formula: 'Events per year × (stoppage hours × tonnes lost per hour × value per tonne + recovery costs per event)'
    },
    'water-wastewater': {
      name: 'Water & Wastewater',
      inputs: [
        { id: 'cap', label: 'Pump capacity', unit: 'm³/h', min: 0, max: 20000, step: 50, value: 800,
          hint: 'Used to show the volume of service at risk; it does not change the financial result.' },
        { id: 'hours', label: 'Service interruption duration per failure', unit: 'hours', min: 0, max: 336, step: 1, value: 24 },
        { id: 'repair', label: 'Emergency repair cost per failure', unit: '$', money: true, min: 0, max: 500000, step: 1000, value: 15000 },
        { id: 'backup', label: 'Backup pumping or tankering cost per hour', unit: '$', money: true, min: 0, max: 20000, step: 50, value: 400 },
        { id: 'events', label: 'Pump motor failures per year', unit: 'events', min: 0, max: 50, step: 1, value: 4 }
      ].concat(common(40, 30000)),
      exposure: function (v) { return v.events * (v.repair + v.hours * v.backup); },
      formula: 'Failures per year × (emergency repair cost + interruption hours × backup pumping cost per hour)',
      extra: function (v, fmt) { return { label: 'Pumping capacity at risk per year', value: fmt.num(v.events * v.hours * v.cap) + ' m³' }; }
    }
  };

  /* Pure result maths, shared by every industry. */
  function results(exposure, avoidPct, invest) {
    var savings = exposure * (avoidPct / 100);
    var net = savings - invest;
    return {
      exposure: exposure,
      savings: savings,
      invest: invest,
      net: net,
      paybackMonths: savings > 0 ? (invest / savings) * 12 : null,
      roiPct: invest > 0 ? (net / invest) * 100 : null
    };
  }

  var CURRENCIES = { USD: '$', INR: '₹', EUR: '€', GBP: '£' };

  function fmtFor(code) {
    var locale = code === 'INR' ? 'en-IN' : 'en-US';
    return {
      money: function (n) { return (n < 0 ? '-' : '') + CURRENCIES[code] + Math.round(Math.abs(n)).toLocaleString(locale); },
      num: function (n) { return Math.round(n).toLocaleString(locale); }
    };
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function mount(el, key) {
    var cfg = INDUSTRIES[key];
    if (!cfg) return;
    var uid = 'roi-' + key;
    var currency = 'USD';
    var html = '<div class="roi-calc">' +
      '<div class="roi-inputs"><div class="roi-inputs-head"><h3>' + esc(cfg.name) + ': your plant\'s numbers</h3>' +
      '<label class="roi-currency">Currency <select data-currency>' +
      Object.keys(CURRENCIES).map(function (c) { return '<option value="' + c + '">' + c + ' (' + CURRENCIES[c] + ')</option>'; }).join('') +
      '</select></label></div>' +
      '<p class="note">Example values are pre-filled for illustration. Replace them with your own figures.</p>' +
      cfg.inputs.map(function (f) {
        var id = uid + '-' + f.id;
        return '<div class="roi-field"><div class="roi-field-top"><label for="' + id + '">' + esc(f.label) + '</label>' +
          '<span class="roi-num"><input type="number" id="' + id + '" data-f="' + f.id + '" min="' + f.min + '" step="' + f.step + '" value="' + f.value + '">' +
          '<span class="unit" data-unit="' + (f.money ? 'money' : '') + '" data-raw="' + esc(f.unit) + '">' + esc(f.unit) + '</span></span></div>' +
          '<input type="range" data-r="' + f.id + '" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" value="' + f.value + '" aria-label="' + esc(f.label) + '">' +
          (f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '') + '</div>';
      }).join('') +
      '<details class="roi-formula"><summary>How this is calculated</summary><div>' +
      '<p><strong>Potential annual losses</strong> = ' + esc(cfg.formula) + '.</p><ul>' +
      '<li><strong>Estimated annual savings</strong> = potential annual losses × the share you estimate early warning could avoid.</li>' +
      '<li><strong>Net annual benefit</strong> = estimated annual savings − annual SignaTE investment.</li>' +
      '<li><strong>Payback period</strong> = annual SignaTE investment ÷ estimated annual savings × 12 months.</li>' +
      '<li><strong>ROI</strong> = net annual benefit ÷ annual SignaTE investment × 100.</li></ul>' +
      '<p>Assumptions: every input is yours to set. The calculator does not use industry benchmarks, customer results or SignaTE pricing. It does not include energy savings, avoided secondary damage or reduced spares, so the result may be conservative.</p>' +
      '</div></details></div>' +
      '<div class="roi-results" aria-live="polite"><h3>Estimated annual impact</h3>' +
      out('exposure', 'Potential annual losses from motor failures') +
      out('savings', 'Estimated annual savings', 'big') +
      out('invest', 'Annual SignaTE investment') +
      out('net', 'Net annual benefit') +
      out('payback', 'Estimated payback period') +
      out('roi', 'ROI') +
      (cfg.extra ? out('extra', '') : '') +
      '<div class="roi-bar" aria-hidden="true"><i data-bar></i></div><div class="roi-bar-label" data-bar-label></div>' +
      '<a class="btn btn-primary btn-lg" data-assess href="/?msg=#contact">Get a Detailed ROI Assessment</a>' +
      '<p class="note">Illustrative estimate based only on the figures you enter. A SignaTE assessment uses your actual motor fleet and failure history.</p>' +
      '</div></div>';
    el.innerHTML = html;

    function out(k, label, cls) {
      return '<div class="roi-out ' + (cls || '') + '" data-o="' + k + '"><span>' + esc(label) + '</span><b>–</b></div>';
    }

    var nums = el.querySelectorAll('input[data-f]');
    var ranges = el.querySelectorAll('input[data-r]');

    function values() {
      var v = {};
      nums.forEach(function (n) {
        var x = parseFloat(n.value);
        v[n.getAttribute('data-f')] = isFinite(x) && x >= 0 ? x : 0;
      });
      return v;
    }

    function render() {
      var v = values();
      var fmt = fmtFor(currency);
      var r = results(cfg.exposure(v), Math.min(v.avoid, 100), v.invest);
      set('exposure', fmt.money(r.exposure));
      set('savings', fmt.money(r.savings));
      set('invest', fmt.money(r.invest));
      set('net', fmt.money(r.net), r.net < 0);
      set('payback', r.paybackMonths === null ? 'No payback at these inputs' : r.paybackMonths < 1 ? 'Under 1 month' : r.paybackMonths.toFixed(1) + ' months');
      set('roi', r.roiPct === null ? 'Enter an investment' : Math.round(r.roiPct).toLocaleString() + '%', r.roiPct !== null && r.roiPct < 0);
      if (cfg.extra) {
        var x = cfg.extra(v, fmt);
        var row = el.querySelector('[data-o="extra"]');
        row.querySelector('span').textContent = x.label;
        row.querySelector('b').textContent = x.value;
      }
      var pct = r.savings > 0 ? Math.min(100, (r.invest / r.savings) * 100) : 100;
      el.querySelector('[data-bar]').style.width = (r.savings > 0 ? 100 - pct : 0) + '%';
      el.querySelector('[data-bar-label]').textContent = r.savings > 0
        ? 'Investment equals ' + Math.round(pct) + '% of estimated annual savings'
        : 'No savings at these inputs';
      var summary = 'I would like a detailed ROI assessment for ' + cfg.name + '. My calculator estimate: potential annual losses ' +
        fmt.money(r.exposure) + ', estimated savings ' + fmt.money(r.savings) + ' (' + v.avoid + '% avoidable), investment ' + fmt.money(r.invest) + '.';
      el.querySelector('[data-assess]').href = '/?msg=' + encodeURIComponent(summary) + '#contact';
    }

    function set(k, text, neg) {
      var row = el.querySelector('[data-o="' + k + '"]');
      row.querySelector('b').textContent = text;
      row.classList.toggle('neg', !!neg);
    }

    nums.forEach(function (n) {
      n.addEventListener('input', function () {
        var r = el.querySelector('input[data-r="' + n.getAttribute('data-f') + '"]');
        if (r) r.value = n.value;
        render();
      });
    });
    ranges.forEach(function (r) {
      r.addEventListener('input', function () {
        el.querySelector('input[data-f="' + r.getAttribute('data-r') + '"]').value = r.value;
        render();
      });
    });
    el.querySelector('[data-currency]').addEventListener('change', function (e) {
      currency = e.target.value;
      el.querySelectorAll('[data-unit="money"]').forEach(function (u) {
        u.textContent = u.getAttribute('data-raw').replace('$', CURRENCIES[currency]);
      });
      render();
    });
    render();
  }

  function mountHub(hub) {
    var target = hub.querySelector('[data-roi-target]');
    var btns = hub.querySelectorAll('[data-pick]');
    var links = hub.querySelectorAll('[data-pick-link]');
    function pick(key, push) {
      if (!INDUSTRIES[key]) key = 'steel-metals';
      btns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-pick') === key ? 'true' : 'false'); });
      links.forEach(function (a) { a.href = '/industries/' + key + '/'; a.textContent = 'Read about motor monitoring in ' + INDUSTRIES[key].name; });
      mount(target, key);
      if (push) history.replaceState(null, '', '?industry=' + key);
    }
    btns.forEach(function (b) { b.addEventListener('click', function () { pick(b.getAttribute('data-pick'), true); }); });
    pick(new URLSearchParams(location.search).get('industry'), false);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { INDUSTRIES: INDUSTRIES, results: results };
    return;
  }
  document.querySelectorAll('[data-roi]').forEach(function (el) { mount(el, el.getAttribute('data-roi')); });
  document.querySelectorAll('[data-roi-hub]').forEach(mountHub);
})(this);
