/* SignaTE shared site behaviour: reveal on scroll, tabs, health-score demo, cookie consent, resource filters.
   Forms live in assets/js/forms/ and post to the PHP handlers in api/. */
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

  /* Cookie consent. The site sets no non-essential cookies today; this records the visitor's choice and
     activates non-essential scripts only after Accept. Add any such script (analytics, pixels) as
     <script type="text/plain" data-consent="analytics" src="..."></script> so it stays inert until consent.
     Bump CONSENT_VERSION whenever the privacy policy changes, so visitors are asked again. */
  var CONSENT_KEY = 'signate-consent', CONSENT_VERSION = 3, CONSENT_DAYS = 365;
  function readConsent() {
    try {
      var c = JSON.parse(localStorage.getItem(CONSENT_KEY));
      if (c && c.v === CONSENT_VERSION && Date.now() - c.t < CONSENT_DAYS * 864e5) return c.choice;
    } catch (e) {}
    return null;
  }
  function activateConsentScripts() {
    document.querySelectorAll('script[type="text/plain"][data-consent]').forEach(function (old) {
      var s = document.createElement('script');
      Array.prototype.forEach.call(old.attributes, function (a) { if (a.name !== 'type') s.setAttribute(a.name, a.value); });
      s.text = old.text;
      old.parentNode.replaceChild(s, old);
    });
  }
  var cookieBanner = null;
  function showCookieBanner() {
    if (!cookieBanner) {
      cookieBanner = document.createElement('div');
      cookieBanner.className = 'cookie-banner';
      cookieBanner.setAttribute('role', 'region');
      cookieBanner.setAttribute('aria-label', 'Cookie choices');
      cookieBanner.innerHTML = '<p>This website does not currently use analytics or advertising cookies. It only stores the choice you make here. If non-essential cookies, such as analytics, are added, they will run only if you accept. See our <a href="/assets/pdfs/Tata-Elxsi-Privacy-Policy.pdf" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</p>' +
        '<div class="cookie-actions"><button type="button" class="btn btn-primary" data-choice="rejected">Reject non-essential</button><button type="button" class="btn btn-primary" data-choice="accepted">Accept</button></div>';
      cookieBanner.addEventListener('click', function (e) {
        var choice = e.target.getAttribute && e.target.getAttribute('data-choice');
        if (!choice) return;
        var before = readConsent();
        try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ v: CONSENT_VERSION, choice: choice, t: Date.now() })); } catch (err) {}
        cookieBanner.hidden = true;
        if (choice === 'accepted') activateConsentScripts();
        else if (before === 'accepted') location.reload(); // stop scripts that already ran
      });
      document.body.appendChild(cookieBanner);
    }
    cookieBanner.hidden = false;
  }
  try {
    if (readConsent() === 'accepted') activateConsentScripts();
    else if (!readConsent()) showCookieBanner();
    document.querySelectorAll('[data-cookie-settings]').forEach(function (b) {
      b.addEventListener('click', function () { showCookieBanner(); cookieBanner.querySelector('button').focus(); });
    });
  } catch (e) {}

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
