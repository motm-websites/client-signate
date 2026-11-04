/* SignaTE shared site behaviour: reveal on scroll, lead forms, tabs, health-score demo, resource filters. */
(function () {
  'use strict';

  /* Scroll reveal */
  try {
    var revealEls = document.querySelectorAll('.reveal, .reveal-stagger');
    if (revealEls.length && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -48px 0px' });
      revealEls.forEach(function (el) { io.observe(el); });
    } else {
      revealEls.forEach(function (el) { el.classList.add('in'); });
    }
  } catch (e) {}

  /* Lead forms: every form[data-lead] posts to the same leads API the original contact form used. */
  var LEADS_URL = 'https://studio.b2botix.ai/api/leads';
  var PROJECT_ID = 'signate';
  var FALLBACK = 'Please email us directly at products@tataelxsi.co.in.';

  document.querySelectorAll('form[data-lead]').forEach(function (form) {
    var status = form.querySelector('.form-status');
    var btn = form.querySelector('[type="submit"]');
    var btnText = btn ? btn.textContent : '';

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var data = new FormData(form);
      var topic = form.getAttribute('data-topic') || '';
      var message = String(data.get('message') || '');
      var extra = ['role', 'industry'].map(function (k) {
        return data.get(k) ? k.charAt(0).toUpperCase() + k.slice(1) + ': ' + data.get(k) : '';
      }).filter(Boolean).join('\n');
      var body = {
        projectId: PROJECT_ID,
        name: String(data.get('name') || ''),
        email: String(data.get('email') || ''),
        phone: String(data.get('phone') || ''),
        company: String(data.get('company') || ''),
        message: [topic, extra, message].filter(Boolean).join('\n\n')
      };
      if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
      if (status) { status.className = 'form-status'; status.style.display = 'none'; }
      try {
        var res = await fetch(LEADS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        var json = await res.json().catch(function () { return {}; });
        if (res.ok) {
          show(form.getAttribute('data-success') || 'Thank you, your enquiry has been sent. The SignaTE team will be in touch shortly.', 'success');
          form.reset();
        } else {
          show((json && json.error) ? json.error : 'Something went wrong. ' + FALLBACK, 'error');
        }
      } catch (err) {
        show('Could not send your message. ' + FALLBACK, 'error');
      }
      if (btn) { btn.disabled = false; btn.textContent = btnText; }
    });

    function show(text, kind) {
      if (!status) return;
      status.textContent = text;
      status.className = 'form-status ' + kind;
      status.style.display = 'block';
    }
  });

  /* Prefill the enquiry message from ?msg= (used by "Book a Demo", ROI assessment and similar CTAs). */
  try {
    var msg = new URLSearchParams(location.search).get('msg');
    if (msg) {
      var box = document.querySelector('form[data-lead] textarea[name="message"]');
      if (box && !box.value) box.value = msg.slice(0, 2000);
    }
  } catch (e) {}

  /* Tabs: [data-tabs] containing .tab-btn[aria-controls] and .tab-panel */
  document.querySelectorAll('[data-tabs]').forEach(function (root) {
    var btns = Array.prototype.slice.call(root.querySelectorAll('.tab-btn[role="tab"]'));
    function select(btn) {
      btns.forEach(function (b) {
        var on = b === btn;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(b.getAttribute('aria-controls'));
        if (panel) panel.hidden = !on;
      });
    }
    btns.forEach(function (b, i) {
      b.addEventListener('click', function () { select(b); });
      b.addEventListener('keydown', function (e) {
        var next = e.key === 'ArrowRight' ? btns[(i + 1) % btns.length] : e.key === 'ArrowLeft' ? btns[(i - 1 + btns.length) % btns.length] : null;
        if (next) { e.preventDefault(); select(next); next.focus(); }
      });
    });
  });

  /* Health score demo: [data-health] card with buttons[data-score] */
  document.querySelectorAll('[data-health]').forEach(function (card) {
    var ring = card.querySelector('.hring .val');
    var num = card.querySelector('.hring-num b');
    var label = card.querySelector('[data-health-label]');
    var desc = card.querySelector('[data-health-desc]');
    var C = 289; // circumference of r=46
    var current = 0;
    function set(score, btn) {
      var colour = score >= 80 ? '#2dd4bf' : score >= 50 ? '#fbbf24' : '#f87171';
      ring.style.strokeDashoffset = String(C - (C * score) / 100);
      ring.style.stroke = colour;
      animateNumber(current, score);
      current = score;
      if (btn) {
        card.querySelectorAll('[data-score]').forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        if (label) label.textContent = btn.getAttribute('data-label');
        if (desc) desc.textContent = btn.getAttribute('data-desc');
      }
    }
    function animateNumber(from, to) {
      var start = null;
      function step(t) {
        if (!start) start = t;
        var p = Math.min((t - start) / 900, 1);
        num.textContent = Math.round(from + (to - from) * p);
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }
    var buttons = card.querySelectorAll('[data-score]');
    buttons.forEach(function (b) {
      b.addEventListener('click', function () { set(Number(b.getAttribute('data-score')), b); });
    });
    // animate in when first visible
    if (buttons[0]) {
      if ('IntersectionObserver' in window) {
        var o = new IntersectionObserver(function (es) {
          if (es[0].isIntersecting) { set(Number(buttons[0].getAttribute('data-score')), buttons[0]); o.disconnect(); }
        }, { threshold: 0.4 });
        o.observe(card);
      } else {
        set(Number(buttons[0].getAttribute('data-score')), buttons[0]);
      }
    }
  });

  /* Resource filters: [data-res-filter] with type buttons and an industry select, filtering .res-card */
  document.querySelectorAll('[data-res-filter]').forEach(function (bar) {
    var grid = document.getElementById(bar.getAttribute('data-res-filter'));
    if (!grid) return;
    var cards = grid.querySelectorAll('.res-card');
    var empty = grid.parentNode.querySelector('.res-empty');
    var typeBtns = bar.querySelectorAll('[data-type]');
    var select = bar.querySelector('select');
    var type = 'all';
    function apply() {
      var ind = select ? select.value : 'all';
      var shown = 0;
      cards.forEach(function (c) {
        var okType = type === 'all' || c.getAttribute('data-type') === type;
        var okInd = ind === 'all' || (' ' + c.getAttribute('data-industries') + ' ').indexOf(' ' + ind + ' ') !== -1;
        c.hidden = !(okType && okInd);
        if (!c.hidden) shown++;
      });
      if (empty) empty.hidden = shown > 0;
    }
    typeBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        type = b.getAttribute('data-type');
        typeBtns.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        apply();
      });
    });
    if (select) select.addEventListener('change', apply);
    apply();
  });
})();
