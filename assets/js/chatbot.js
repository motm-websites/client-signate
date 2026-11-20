/* SignaTE Motor Intelligence Assistant.
   Without a backend it answers from the approved website content below (keyword matching).
   To connect a real AI backend, define before this script loads:
     window.SIGNATE_CHAT_ENDPOINT = 'https://your-server/api/chat';
   The page POSTs JSON { message, history: [{role, text}], page } and expects JSON { reply: "plain text", links?: [{label, href}] }.
   The server must hold the model API key and ground answers in the same approved content. Never put an API key in this file. */
(function () {
  'use strict';
  if (window.__signateChat) return;
  window.__signateChat = true;

  var NAME = 'SignaTE Motor Intelligence Assistant';
  var WELCOME = "Hi! I'm the SignaTE Motor Intelligence Assistant. I can help you understand motor health monitoring, explore industry solutions, and estimate the impact of unplanned downtime.";
  var HEALTH_CHECK = { label: 'Book a Free Motor Health Check', href: '/?msg=' + encodeURIComponent("I'd like to book a Free Motor Health Check.") + '#contact' };
  var DEMO = { label: 'Book a Demo', href: '/?msg=' + encodeURIComponent("I'd like to book a SignaTE demo.") + '#contact' };

  var INDUSTRIES = [
    ['Oil & Gas', 'oil-gas', ['oil', 'gas', 'pipeline', 'compressor', 'lng', 'refinery', 'upstream', 'wellhead', 'offshore']],
    ['Steel & Metals', 'steel-metals', ['steel', 'metal', 'rolling mill', 'rod mill', 'blast furnace', 'caster', 'eaf', 'smelter', 'aluminium', 'aluminum']],
    ['Power & Energy', 'power-energy', ['power', 'energy', 'boiler', 'generation', 'utility', 'feed pump', 'draft fan', 'thermal', 'wind', 'turbine', 'excitation']],
    ['Chemicals & Petrochemicals', 'chemicals', ['chemical', 'petrochemical', 'reactor', 'agitator', 'batch', 'pharma']],
    ['Cement & Mining', 'cement-mining', ['cement', 'mining', 'mine', 'kiln', 'ball mill', 'crusher', 'conveyor', 'quarry']],
    ['Water & Wastewater', 'water-wastewater', ['water', 'wastewater', 'sewage', 'submersible', 'aerator', 'sludge', 'pumping station', 'municipal']]
  ];

  /* Approved knowledge base: every answer is drawn from the SignaTE website content. */
  var KB = [
    { k: ['what is signate', 'how does signate work', 'how it works', 'how does it work', 'explain signate', 'what does signate do', 'overview', 'platform', 'motor monitoring'],
      a: '<p>SignaTE is a continuous motor monitoring platform from Tata Elxsi. A CT clamp at the motor control panel reads the motor\'s current. Edge computing and AI then turn that Electrical Signature Analysis (ESA) data into a 0 to 100 health score, fault alerts and degradation trends for each motor.</p><p>There are three steps: <strong>Clamp &amp; Connect</strong>, <strong>Baseline &amp; Score</strong>, then <strong>Alert &amp; Maintain</strong>.</p>',
      l: [{ label: 'Explore the platform', href: '/platform/' }, { label: 'How it works', href: '/platform/#how-it-works' }] },
    { k: ['esa', 'mcsa', 'electrical signature', 'current signature', 'signature analysis', 'current waveform'],
      a: '<p>Electrical Signature Analysis (ESA), also called Motor Current Signature Analysis (MCSA), reads fault signatures carried in the motor\'s supply current. It complements vibration monitoring and works from the panel, so nothing is mounted on the motor. Electrical signature analysis of three-phase induction motors is described in the international standard ISO 20958:2013.</p>',
      l: [{ label: 'Blog: ESA vs. vibration monitoring', href: '/resources/blogs/esa-vs-vibration-monitoring/' }, { label: 'White paper: ESA technical guide', href: '/resources/white-papers/electrical-signature-analysis-technical-guide/' }] },
    { k: ['vibration', 'accelerometer', 'replace vibration', 'versus vibration', 'vs vibration'],
      a: '<p>SignaTE complements vibration monitoring rather than replacing it. Vibration monitoring reads mechanical motion at the machine. ESA reads the motor\'s electrical signature from the panel, which covers faults and operating conditions vibration monitoring may not capture, and motors where vibration sensors have limited access, such as submersible pumps, ATEX hazardous-area motors and remote assets.</p><p>Most plants keep their vibration programme and use SignaTE to extend coverage.</p>',
      l: [{ label: 'Read: ESA vs. vibration monitoring', href: '/resources/blogs/esa-vs-vibration-monitoring/' }] },
    { k: ['fault', 'detect', 'rotor', 'bearing', 'winding', 'insulation', 'broken bar', 'imbalance', 'misalignment', 'failure mode'],
      a: '<p>SignaTE detects developing motor faults from their electrical signature, including:</p><p>• <strong>Rotor faults</strong>, such as rotor bar degradation<br>• <strong>Bearing degradation</strong><br>• <strong>Winding failures</strong>, such as insulation breakdown and turn-to-turn faults</p><p>Each fault is tracked on the motor\'s health score curve, so you can see how fast it is progressing.</p>',
      l: [{ label: 'Fault detection', href: '/platform/#fault-detection' }] },
    { k: ['install', 'installation', 'shutdown', 'downtime to install', 'how long', 'setup', 'set up', 'deploy', 'hot work', 'disassembly'],
      a: '<p>Installation is non-intrusive. SignaTE connects at the motor control panel, outside the switchgear, rather than fitting sensors to individual motors. That means no motor shutdown and no hot work on the motor. Up to 5 motors are connected in under 2 hours on a live plant.</p><p>Motors appear on the dashboard within hours, the AI baseline is built over 7 days, and the first full health report arrives within 7 days.</p>',
      l: [{ label: 'How it works', href: '/platform/#how-it-works' }] },
    { k: ['baseline', '7 days', 'seven days', 'vfd', 'variable frequency', 'false alarm', 'false alert', 'load'],
      a: '<p>Each motor gets its own AI baseline, built over 7 days of real production. The baseline accounts for load profile, VFD harmonics and ambient conditions. Operating states are separated, so a healthy motor running under transient load doesn\'t trigger a steady-state alert. The baseline re-anchors automatically after confirmed maintenance.</p>',
      l: [{ label: 'Platform details', href: '/platform/' }] },
    { k: ['health score', 'score', 'degradation', 'trend', 'dashboard'],
      a: '<p>Every motor gets a 0 to 100 health score instead of a simple on/off alarm. The score reflects fault severity, rate of decline and criticality. The fleet dashboard refreshes every 10 seconds, and you can filter it by health score, fault type, location and asset criticality.</p>',
      l: [{ label: 'Blog: How health scores improve maintenance decisions', href: '/resources/blogs/motor-health-scores-maintenance-decisions/' }] },
    { k: ['integration', 'integrate', 'scada', 'dcs', 'pi system', 'sap', 'maximo', 'opc', 'modbus', 'rest', 'webhook', 'api', 'work order', 'cmms'],
      a: '<p>SignaTE integrates with DCS, SCADA, PI System, SAP PM and Maximo through OPC-UA, Modbus TCP and REST/Webhooks. Fault alerts can create work orders in SAP PM or Maximo without manual data transfer.</p>',
      l: [{ label: 'Capabilities and integrations', href: '/platform/#platform-capabilities' }] },
    { k: ['4g', 'network', 'wifi', 'it team', 'firewall', 'connectivity', 'internet', 'sim'],
      a: '<p>The edge device connects through its own embedded 4G SIM. That means no dependency on your site network.</p><p>For questions about data handling for your site, the SignaTE team can take you through the details.</p>',
      l: [DEMO] },
    { k: ['hardware', 'ip66', 'temperature', 'atex', 'hazardous', 'iec', 'emi', 'certified', 'certification', 'zone 2', 'spec'],
      a: '<p>The SignaTE hardware and firmware are industrial-grade, designed for motor control centres and switch rooms, not laboratory conditions. The hardware is rated IP66, operates from −10 to +60 °C, is EMI-hardened and tested to the IEC 61000-4 series of EMC immunity standards. An ATEX Zone 2* configuration is available as an option for hazardous areas.</p><p>*ATEX Zone 2 certification applies only to the optional hazardous-area hardware configuration, not to every SignaTE hardware configuration.</p>',
      l: [{ label: 'Hardware overview', href: '/#hardware' }, { label: 'Standards and references', href: '/platform/#standards' }] },
    { k: ['iso', 'standard', 'standards', '20958', '17359', '13379', '13381'],
      a: '<p>Electrical signature analysis has its own international guidance. <strong>ISO 20958:2013</strong> covers electrical signature analysis of three-phase induction motors. ISO 17359, ISO 13379-1 and ISO 13381-1 give general guidance on condition monitoring, diagnostics and prognostics.</p><p>These are reference standards for the method. They do not certify SignaTE.</p>',
      l: [{ label: 'Standards and references', href: '/platform/#standards' }] },
    { k: ['alert', 'notification', 'email', 'mobile', 'app', 'report', 'pdf', 'monthly'],
      a: '<p>Alerts go out by mobile app and email. Each one includes the fault type, severity trend and recommended maintenance window. Leadership also receives an automated monthly PDF report covering fleet health, faults detected, recommended actions and an ROI summary.</p>',
      l: [{ label: 'Capabilities', href: '/platform/#platform-capabilities' }] },
    { k: ['free', 'health check', '72', 'trial', 'try', 'test it'],
      a: '<p>The <strong>Free Motor Health Check</strong> covers up to 5 of your most critical motors. SignaTE connects at the motor control panel in under 2 hours, with no motor shutdown, and you receive your first full motor health report within 7 days. There is no cost and no commitment.</p>',
      l: [HEALTH_CHECK, { label: 'About the health check', href: '/#free-health-check' }] },
    { k: ['pilot', '90 day', '90-day', 'evaluate', 'proof of concept', 'poc'],
      a: '<p>The <strong>90-Day Pilot Programme</strong> runs SignaTE on the critical motors you choose for 90 days, with regular reports. It ends with a review of what was detected, when it was caught and what that would have meant for your maintenance plan.</p>',
      l: [{ label: '90-Day Pilot details', href: '/platform/#pilot-programme' }, { label: 'Request a pilot', href: '/?msg=' + encodeURIComponent("I'd like to discuss a 90-Day Pilot.") + '#contact' }] },
    { k: ['price', 'pricing', 'cost', 'cost of signate', 'how much', 'quote', 'license', 'subscription'],
      a: '<p>Pricing depends on the number of motors and the scope of the deployment, so the SignaTE team prepares quotes directly. A good starting point is the free health check or a demo.</p>',
      l: [DEMO, HEALTH_CHECK] },
    { k: ['roi', 'return', 'savings', 'save', 'cost of downtime', 'downtime cost', 'calculate', 'calculator', 'payback', 'business case'],
      a: '<p>Each industry has its own ROI calculator. Enter your production loss, failure frequency and downtime, and it estimates potential losses, savings, payback and ROI, with every formula shown. Which industry are you in?</p>',
      l: [{ label: 'All ROI calculators', href: '/roi-calculator/' }], chips: 'roi' },
    { k: ['resource', 'blog', 'white paper', 'whitepaper', 'benchmark', 'article', 'guide', 'read', 'learn'],
      a: '<p>The Resources section has blogs, white papers and benchmark reports on motor reliability, ESA and predictive maintenance.</p>',
      l: [{ label: 'All resources', href: '/resources/' }, { label: 'Blogs', href: '/resources/blogs/' }, { label: 'White papers', href: '/resources/white-papers/' }, { label: 'Benchmark reports', href: '/resources/benchmark-reports/' }] },
    { k: ['predictive', 'preventive', 'reactive', 'maintenance strategy', 'calendar'],
      a: '<p>Calendar-based preventive maintenance services healthy motors unnecessarily and misses motors that start degrading between service dates. Predictive monitoring tracks each motor\'s actual condition, so you can plan work when it is needed.</p>',
      l: [{ label: 'Blog: Predictive vs. preventive maintenance', href: '/resources/blogs/predictive-vs-preventive-maintenance/' }] },
    { k: ['prioritise', 'prioritize', 'critical motor', 'which motors', 'criticality'],
      a: '<p>Start with the motors whose failure stops production, creates a safety risk or has a long repair lead time. The free health check covers up to 5 of these.</p>',
      l: [{ label: 'Blog: How to prioritise critical motors', href: '/resources/blogs/prioritize-critical-motors/' }, HEALTH_CHECK] },
    { k: ['tata', 'elxsi', 'who makes', 'company', 'about'],
      a: '<p>SignaTE is a product of Tata Elxsi, an engineering and technology services company with deep capability in industrial product development, embedded systems and AI-driven platforms.</p>',
      l: [{ label: 'Explore the platform', href: '/platform/' }] },
    { k: ['demo', 'contact', 'talk', 'sales', 'call', 'meeting', 'speak', 'human', 'person'],
      a: '<p>The SignaTE team can walk you through the dashboard, the health score system and fault detection in a live demo. You can also email <a href="mailto:products@tataelxsi.co.in">products@tataelxsi.co.in</a>.</p>',
      l: [DEMO, HEALTH_CHECK] }
  ];

  var QUICK = [
    { t: 'Explore Motor Monitoring', q: 'how does signate work' },
    { t: 'Calculate Downtime Risk', q: 'roi calculator' },
    { t: 'Find My Industry Solution', chips: 'industries' },
    { t: 'Explore Resources', q: 'resources' },
    { t: 'Book a Free Motor Health Check', q: 'free health check' }
  ];

  /* Conversation in built-in mode (used when the AI service is unavailable). Keep in step with
     chat-server/chat.js: same approved introduction, same templates, introduction shown once. */
  var INTRO_MARKER = '[SignaTE introduction shown]'; // stored in history instead of the full introduction
  var INTRO_LIST = '<p>I can help you with:</p><ul><li>How SignaTE works</li><li>Fault detection</li>' +
    '<li>Installation</li><li>Integrations</li><li>Industry solutions</li><li>ROI and resources</li></ul>' +
    '<p>For anything else, the SignaTE team can help you directly.</p>';
  function intro(opening) { return { a: '<p>' + esc(opening) + ' How can I help you with SignaTE?</p>' + INTRO_LIST, l: [], intro: true }; }

  // the browser's clock is already in the visitor's own time zone
  function localGreeting() {
    var h = new Date().getHours();
    return h >= 6 && h < 12 ? 'Good morning!' : h >= 12 && h < 17 ? 'Good afternoon!' : h >= 17 && h < 21 ? 'Good evening!' : 'Hello!';
  }

  function conversationKind(text) {
    var t = String(text || '').toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(hi+|hello|hey|hiya|greetings|namaste|good (morning|afternoon|evening|day))( there| team| signate)?$/.test(t)) return 'greeting';
    if (/^((hi|hello|hey) )?(how are you( doing)?( today)?|how r u|how's it going|how is it going)$/.test(t)) return 'how_are_you';
    if (/^((ok|okay|great|perfect) )?(thanks?( you)?( so much| a lot| very much)?|thank you( so much| very much)?|thx|ty|cheers)$/.test(t)) return 'thanks';
    if (/^(bye( bye)?|goodbye|see you( later)?|see ya|good night|take care)$/.test(t)) return 'goodbye';
    return null;
  }

  function introShown() {
    return history.some(function (h) { return h.role === 'assistant' && (h.text === INTRO_MARKER || h.text.indexOf('I can help you with:') !== -1); });
  }

  // firstContact: the visitor had not written anything before this message
  function builtInReply(shown, query, firstContact) {
    var kind = query ? null : conversationKind(shown); // quick-reply chips carry their own query
    var greet = localGreeting();
    if (kind === 'greeting') return firstContact && !introShown() ? intro(greet) : { a: '<p>' + greet + ' How can I help you with SignaTE today?</p>', l: [] };
    if (kind === 'how_are_you') {
      var fine = "I'm doing well, thank you!";
      return firstContact && !introShown() ? { a: '<p>' + fine + '</p>' + INTRO_LIST, l: [], intro: true } : { a: '<p>' + fine + ' How can I help you with SignaTE?</p>', l: [] };
    }
    if (kind === 'thanks') return { a: "<p>You're welcome! Happy to help!</p>", l: [] };
    if (kind === 'goodbye') return { a: '<p>Goodbye! Have a great day!</p>', l: [] };
    var m = match(query || shown);
    if (m) return m;
    // nothing matched: guide with the introduction once, then just ask to rephrase
    if (!introShown()) return intro(firstContact ? greet : "Sorry, I didn't quite catch that.");
    return { a: "<p>Sorry, I didn't quite catch that. Could you rephrase your question about SignaTE?</p>", l: [] };
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function match(text) {
    // match at word starts so 'boiler' does not hit 'oil'
    var t = ' ' + text.toLowerCase().replace(/[^a-z0-9&\- ]/g, ' ') + ' ';
    for (var i = 0; i < INDUSTRIES.length; i++) {
      var ind = INDUSTRIES[i];
      if (ind[2].some(function (w) { return t.indexOf(' ' + w) !== -1; }) && !/roi|calculat|saving|cost/.test(t)) {
        return { a: '<p>SignaTE has a dedicated page for <strong>' + esc(ind[0]) + '</strong>, covering the critical motors, common failure modes, an illustrative scenario and an industry ROI calculator.</p>',
          l: [{ label: ind[0] + ' solutions', href: '/industries/' + ind[1] + '/' }, { label: ind[0] + ' ROI calculator', href: '/roi-calculator/' + ind[1] + '/' }] };
      }
    }
    var best = null, bestScore = 0;
    KB.forEach(function (e) {
      var s = 0;
      e.k.forEach(function (w) { if (t.indexOf(' ' + w) !== -1) s += w.length > 4 ? 2 : 1; });
      if (s > bestScore) { best = e; bestScore = s; }
    });
    return best; // null when nothing matched: builtInReply decides what to say
  }

  function visitorTimeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
  }

  var endpoint = window.SIGNATE_CHAT_ENDPOINT || '';
  var history = [];

  var launcher = document.createElement('button');
  launcher.className = 'sc-launcher';
  launcher.type = 'button';
  launcher.setAttribute('aria-expanded', 'false');
  launcher.setAttribute('aria-controls', 'sc-panel');
  launcher.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg><span>Ask SignaTE</span>';
  launcher.setAttribute('aria-label', 'Open the ' + NAME);

  var panel = document.createElement('div');
  panel.className = 'sc-panel';
  panel.id = 'sc-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', NAME);
  panel.innerHTML =
    '<div class="sc-head"><div class="sc-head-avatar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M13 10V3L4 14h7v7l9-11h-7z"/></svg></div>' +
    '<div><b>' + NAME + '</b><small>' + (endpoint ? 'AI assistant' : 'Guided answers from SignaTE product information') + '</small></div>' +
    '<button type="button" class="sc-close" aria-label="Close assistant">&times;</button></div>' +
    '<div class="sc-log" role="log" aria-live="polite"></div>' +
    '<form class="sc-form"><input type="text" name="q" placeholder="Ask about motors, faults, ROI..." aria-label="Your question" maxlength="500" autocomplete="off"><button type="submit">Send</button></form>' +
    (endpoint ? '<p class="sc-foot">Answers are drafted by our AI model based on SignaTE website content.</p>' : '');

  document.body.appendChild(launcher);
  document.body.appendChild(panel);
  var log = panel.querySelector('.sc-log');
  var form = panel.querySelector('.sc-form');
  var input = form.querySelector('input');
  var started = false;

  function open(state) {
    panel.hidden = !state;
    launcher.setAttribute('aria-expanded', state ? 'true' : 'false');
    if (state) {
      if (!started) { started = true; bot('<p>' + esc(WELCOME) + '</p>', null, 'quick'); }
      input.focus();
    } else {
      launcher.focus();
    }
  }
  launcher.addEventListener('click', function () { open(panel.hidden); });
  panel.querySelector('.sc-close').addEventListener('click', function () { open(false); });
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') open(false); });

  function add(cls, html) {
    var d = document.createElement('div');
    d.className = 'sc-msg ' + cls;
    d.innerHTML = html;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }

  function bot(html, links, chips) {
    var extra = '';
    if (links && links.length) {
      extra += '<div class="sc-links">' + links.map(function (l) { return '<a href="' + esc(l.href) + '">' + esc(l.label) + ' &rarr;</a>'; }).join('') + '</div>';
    }
    add('sc-bot', html + extra);
    if (chips) chipRow(chips);
  }

  function chipRow(kind) {
    var row = document.createElement('div');
    row.className = 'sc-chips';
    var items = kind === 'quick' ? QUICK
      : INDUSTRIES.map(function (i) { return kind === 'roi' ? { t: i[0], href: '/roi-calculator/' + i[1] + '/' } : { t: i[0], href: '/industries/' + i[1] + '/' }; });
    items.forEach(function (it) {
      var el;
      if (it.href) {
        el = document.createElement('a');
        el.href = it.href;
      } else {
        el = document.createElement('button');
        el.type = 'button';
        el.addEventListener('click', function () {
          if (it.chips) { add('sc-user', esc(it.t)); bot('<p>Which industry are you in?</p>', null, it.chips); }
          else ask(it.t, it.q);
        });
      }
      el.className = 'sc-chip';
      el.textContent = it.t;
      row.appendChild(el);
    });
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
  }

  // AI replies are plain text: escape everything, then turn "- " lines into a list.
  function textToHtml(text) {
    var html = '', list = false;
    String(text).split(/\n+/).forEach(function (line) {
      line = line.trim();
      if (!line) return;
      var item = /^[-•]\s+/.test(line);
      if (item && !list) { html += '<ul>'; list = true; }
      if (!item && list) { html += '</ul>'; list = false; }
      html += item ? '<li>' + esc(line.replace(/^[-•]\s+/, '')) + '</li>' : '<p>' + esc(line) + '</p>';
    });
    return html + (list ? '</ul>' : '');
  }

  var busy = false;
  async function ask(shown, query) {
    if (busy) return;
    add('sc-user', esc(shown));
    var prior = history.slice(-6);
    var firstContact = !history.some(function (h) { return h.role === 'user'; });
    history.push({ role: 'user', text: shown });
    if (endpoint) {
      busy = true;
      var typing = add('sc-bot sc-typing', '<p>Thinking...</p>');
      var ctrl = 'AbortController' in window ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 30000) : null;
      try {
        var res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl ? ctrl.signal : undefined,
          body: JSON.stringify({ message: shown, history: prior, page: location.pathname, timeZone: visitorTimeZone(), introShown: introShown() }) });
        var data = await res.json();
        if (!res.ok || !data || typeof data.reply !== 'string' || !data.reply) throw new Error('bad reply');
        typing.remove();
        // the long introduction is remembered as a short marker so it doesn't fill the history sent next time
        history.push({ role: 'assistant', text: data.reply.indexOf('I can help you with:') !== -1 ? INTRO_MARKER : data.reply });
        bot(textToHtml(data.reply), Array.isArray(data.links) ? data.links.filter(function (l) { return l && typeof l.label === 'string' && /^(\/(?!\/)|mailto:)/.test(String(l.href)); }) : null);
        return;
      } catch (e) {
        typing.remove(); // server unavailable or busy: fall through to the guided answer
      } finally {
        if (timer) clearTimeout(timer);
        busy = false;
      }
    }
    var m = builtInReply(shown, query, firstContact);
    history.push({ role: 'assistant', text: m.intro ? INTRO_MARKER : m.a.replace(/<[^>]+>/g, '') });
    bot(m.a, m.l, m.chips);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = input.value.trim();
    if (!q) return;
    input.value = '';
    ask(q);
  });
})();
