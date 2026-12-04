#!/usr/bin/env node
/* Builds the industry, ROI calculator and resources pages from tools/content/*.js,
   then stamps partials/header.html and partials/footer.html into every page (same format as the deploy step).
   Usage, from the repo root:  node tools/build-pages.js
   Generated pages are committed, so the site still needs no build step to deploy. */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const industries = require('./content/industries');
const resources = require('./content/resources');

const esc = (s) => String(s).replace(/&(?!(amp|lt|gt|quot|#\d+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const enc = encodeURIComponent;
const contactLink = (msg) => '/?msg=' + enc(msg) + '#contact';

const TYPES = {
  'blog': { label: 'Blog', plural: 'Blogs', dir: 'blogs', cta: 'Read More' },
  'white-paper': { label: 'White Paper', plural: 'White Papers', dir: 'white-papers', cta: 'Request Download' },
  'benchmark': { label: 'Benchmark Report', plural: 'Benchmark Reports', dir: 'benchmark-reports', cta: 'Register Interest' }
};
const resUrl = (r) => `/resources/${TYPES[r.type].dir}/${r.slug}/`;

/* Resource types shown on the public site. White papers and benchmark reports are hidden until the client
   supplies their content: their pages are not generated and nothing links to them. Their content
   (tools/content/resources.js), PHP handlers (api/) and form scripts (assets/js/forms/) are kept.
   To publish them again, add 'white-paper' and/or 'benchmark' here and run node tools/build-pages.js. */
const PUBLISHED_TYPES = ['blog'];
const isPublished = (r) => PUBLISHED_TYPES.includes(r.type);
const published = resources.filter(isPublished);
const bySlug = Object.fromEntries(published.map((r) => [r.slug, r]));

// Blog passages that point to a hidden type are wrapped in an element with data-requires="<type>"
// in tools/content/resources.js; they are left out until that type is published.
const withoutHidden = (html) => html.replace(/<(p|span)\b[^>]*\bdata-requires="([a-z-]+)"[^>]*>[\s\S]*?<\/\1>\s*/g,
  (m, tag, type) => (PUBLISHED_TYPES.includes(type) ? m : ''));

const ICONS = {
  motor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="7" width="15" height="10" rx="2"/><path d="M17 12h5M6 7V5h7v2M6 17v2h7v-2"/></svg>',
  fault: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>'
};

// true when a .webp in assets/ is taller than it is wide (reads the VP8/VP8L/VP8X header)
function isPortrait(file) {
  const b = fs.readFileSync(path.join(ROOT, 'assets', file));
  const t = b.toString('ascii', 12, 16);
  let w, h;
  if (t === 'VP8X') { w = 1 + b.readUIntLE(24, 3); h = 1 + b.readUIntLE(27, 3); }
  else if (t === 'VP8 ') { w = b.readUInt16LE(26) & 0x3fff; h = b.readUInt16LE(28) & 0x3fff; }
  else if (t === 'VP8L') { const v = b.readUInt32LE(21); w = (v & 0x3fff) + 1; h = ((v >> 14) & 0x3fff) + 1; }
  else throw new Error(`${file}: not a webp`);
  return h > w;
}

/* ───────── layout ───────── */
// live site origin, for canonical, og:url and og:image on pages that pass `path` (and `image`)
const SITE = 'https://signate.io';

/* The chat assistant is switched off for the client delivery: no page loads assets/js/chatbot.js,
   so there is no launcher and no request to the chat API. To switch it back on: set this to true,
   add the chatbot.js tag back to index.html and platform/index.html (before the footer block),
   restore the endpoint in partials/head.html, and run node tools/build-pages.js. See CHATBOT.md. */
const CHATBOT_ENABLED = false;

function seoTags({ title, description, path, image, imageAlt }) {
  return [
    path && `<link rel="canonical" href="${SITE}${path}">`,
    path && `<meta property="og:url" content="${SITE}${path}">`,
    image && `<meta property="og:image" content="${SITE}/assets/${image}">`,
    image && `<meta property="og:image:alt" content="${esc(imageAlt)}">`,
    path && `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    path && `<meta name="twitter:title" content="${esc(title)}">`,
    path && `<meta name="twitter:description" content="${esc(description)}">`,
    image && `<meta name="twitter:image" content="${SITE}/assets/${image}">`
  ].filter(Boolean).map((l) => l + '\n').join('');
}

function layout({ title, description, body, scripts = [], jsonld = null, ogType = 'website', path = null, image = null, imageAlt = '' }) {
  const ld = jsonld ? `\n<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${ogType}">
${seoTags({ title, description, path, image, imageAlt })}<meta name="theme-color" content="#dd5802">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='4' fill='%23dd5802'/><rect x='8' y='10' width='16' height='3' rx='1.5' fill='white'/><rect x='8' y='15' width='11' height='3' rx='1.5' fill='white'/><rect x='8' y='20' width='14' height='3' rx='1.5' fill='white'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/site.css?v=20261201-2">${ld}
</head>
<body>
<!-- lpb-header:start -->
<!-- lpb-header:end -->
<a href="#main" class="skip-link">Skip to main content</a>

<main id="main" tabindex="-1">
${body}
</main>

<script src="/assets/js/site.js" defer></script>
${scripts.map((s) => `<script src="${s}" defer></script>`).join('\n')}
${CHATBOT_ENABLED ? '<script src="/assets/js/chatbot.js" defer></script>\n' : ''}<!-- lpb-footer:start -->
<!-- lpb-footer:end -->
</body>
</html>
`;
}

/* ───────── shared blocks ───────── */
function heroSub({ crumbs, kicker, h1, lede, image, actions }) {
  return `  <section class="page-hero page-hero--sub" aria-label="${esc(kicker)}">
    <div class="page-hero-bg" role="presentation" aria-hidden="true" style="background-image:url('/assets/${image}')"></div>
    <div class="page-hero-scrim" aria-hidden="true"></div>
    <div class="page-hero-content">
      <div class="container">
        <div class="page-hero-inner">
${breadcrumb(crumbs)}
          <span class="page-hero-kicker">${esc(kicker)}</span>
          <h1>${esc(h1)}</h1>
          <p class="hero-lede">${esc(lede)}</p>
          <div class="page-hero-actions">
${actions}
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

function heroPlain({ crumbs, kicker, h1, lede, extra = '' }) {
  return `  <section class="page-hero page-hero--plain" aria-label="${esc(kicker)}">
    <div class="page-hero-content">
      <div class="container">
        <div class="page-hero-inner">
${breadcrumb(crumbs)}
          <span class="page-hero-kicker">${esc(kicker)}</span>
          <h1>${esc(h1)}</h1>
          <p class="hero-lede">${esc(lede)}</p>${extra}
        </div>
      </div>
    </div>
  </section>`;
}

function breadcrumb(crumbs) {
  const parts = [['/', 'Home']].concat(crumbs);
  return `          <nav class="breadcrumb" aria-label="Breadcrumb">${parts.map(([u, t], i) =>
    i === parts.length - 1 ? `<span aria-current="page">${esc(t)}</span>` : `<a href="${u}">${esc(t)}</a><span aria-hidden="true">/</span>`).join('')}</nav>`;
}

function sectionHead(label, h2, lede, center = false) {
  return `      <div class="reveal${center ? ' section-head-center' : ''}">
        <span class="section-label">${esc(label)}</span>
        <h2 class="section-heading">${esc(h2)}</h2>
        <div class="section-divider"></div>${lede ? `\n        <p class="section-lede">${esc(lede)}</p>` : ''}
      </div>`;
}

function resCard(r) {
  const t = TYPES[r.type];
  const meta = r.type === 'blog' ? `${r.minutes} min read` : r.type === 'benchmark' ? 'In preparation' : esc(r.pages);
  return `        <a class="res-card" href="${resUrl(r)}" data-type="${r.type}" data-industries="${r.industries.join(' ')}">
          <div class="res-card-img"><img src="/assets/${r.image}" alt="${esc(r.imageAlt)}" loading="lazy"></div>
          <div class="res-card-body">
            <span class="tag${r.type === 'blog' ? '' : ' tag-navy'}">${t.label}</span>
            <h3>${esc(r.title)}</h3>
            <p>${esc(r.description)}</p>
            <div class="res-meta"><span>${meta}</span><span class="link-arrow">${t.cta}</span></div>
          </div>
        </a>`;
}

function healthCard(motor) {
  return `<div class="health-card" data-health>
          <div class="health-card-top">
            <div class="hring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="46"/><circle class="val" cx="50" cy="50" r="46"/></svg>
              <div class="hring-num"><b>0</b><span>Health</span></div></div>
            <div><h4>${esc(motor)}: <span data-health-label>Healthy</span></h4>
              <p data-health-desc>No developing fault detected. Monitoring continues.</p></div>
          </div>
          <div class="health-controls" role="group" aria-label="Show an example health state">
            <button type="button" data-score="92" data-label="Healthy" data-desc="No developing fault detected. Monitoring continues." aria-pressed="true">Healthy</button>
            <button type="button" data-score="64" data-label="Watch" data-desc="Bearing-related signature developing. Plan intervention at the next suitable stop." aria-pressed="false">Watch</button>
            <button type="button" data-score="31" data-label="Act now" data-desc="Fault progressing quickly. Recommended window: schedule maintenance urgently." aria-pressed="false">Act now</button>
          </div>
          <div class="health-rows">
            <div class="health-row"><span>Dashboard refresh</span><b>Every 10 s</b></div>
            <div class="health-row"><span>AI baseline</span><b>7 days, per motor</b></div>
            <div class="health-row"><span>Alerts</span><b>Mobile app + email</b></div>
          </div>
          <p class="note health-note">Example states for illustration.</p>
        </div>`;
}

const HELPS = [
  'Continuously monitors each motor\'s electrical signature from the control panel',
  'Detects developing rotor, bearing and winding faults at the electrical source',
  'Tracks a 0 to 100 health score for every motor',
  'Shows the degradation trend and how fast a fault is progressing',
  'Gives maintenance teams a recommended window to plan intervention',
  'Reduces the risk of unexpected downtime on critical assets'
];

function installSteps() {
  return `      <div class="steps3 reveal-stagger">
        <div class="step3"><h3>Clamp &amp; Connect</h3><p>CT clamps fit at the motor control panel, outside the switchgear, not on the motors. Up to 5 motors are connected in under 2 hours, with no motor shutdown and no hot work on the motor. The edge device connects over 4G.</p><span class="tag">No motor shutdown</span></div>
        <div class="step3"><h3>Baseline &amp; Score</h3><p>An AI baseline is built for each motor over 7 days of real production, accounting for load and operating states. Every motor gets a 0 to 100 health score.</p><span class="tag">7-day baseline</span></div>
        <div class="step3"><h3>Alert &amp; Maintain</h3><p>Alerts arrive by mobile app and email with the fault type, severity trend and recommended window. They can raise work orders in SAP PM or Maximo.</p><span class="tag">Report within 7 days</span></div>
      </div>`;
}

function finalCta(heading, sub, primary, secondary) {
  return `  <section class="final-cta" id="get-started">
    <div class="container reveal">
      <h2>${esc(heading)}</h2>
      <p>${esc(sub)}</p>
      <div class="section-cta-row">
        ${primary}
        ${secondary || ''}
      </div>
    </div>
  </section>`;
}

function faqLd(faqs) {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
}

/* ───────── industry pages ───────── */
const HC_MSG = "I'd like to book a Free Motor Health Check.";
const PRIVACY_NOTE = '<p class="form-privacy">Your details are sent to the SignaTE team so they can respond to your request. See our <a href="/assets/pdfs/Tata-Elxsi-Privacy-Policy.pdf" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</p>';
// industries may list assets flat, or in titled groups (e.g. Thermal Power / Wind Energy)
industries.forEach((i) => { if (!i.assets) i.assets = i.assetGroups.flatMap((g) => g[1]); });
// three columns for grouped cards and multiples of 3, so rows don't end with a lone, stretched card
const assetCards = (list, grouped) => `      <div class="card-grid${grouped || list.length % 3 === 0 ? ' card-grid--3' : ''} reveal-stagger">
${list.map(([n, d]) => `        <div class="icard"><div class="icon">${ICONS.motor}</div><h3>${esc(n)}</h3><p>${esc(d)}</p></div>`).join('\n')}
      </div>`;

function industryPage(ind) {
  const hc = contactLink(`I'd like to book a Free Motor Health Check for our ${ind.name} plant.`);
  // the industry's chosen resources that are published, topped up to 3 with other published items for that industry
  const picked = ind.related.map((s) => bySlug[s]).filter(Boolean);
  const related = picked.concat(published.filter((r) => !picked.includes(r) && r.industries.includes(ind.slug))).slice(0, 3);
  const body = `${heroSub({
    crumbs: [['/industries/', 'Industries'], ['', ind.name]],
    kicker: ind.name, h1: ind.h1, lede: ind.lede, image: ind.image,
    actions: `            <a href="${roiUrl(ind)}" class="btn btn-primary btn-lg">Calculate Your ROI</a>
            <a href="${hc}" class="btn btn-outline-white btn-lg">Book a Free Motor Health Check</a>`
  })}

  <section id="critical-assets" class="section-pad bg-panel">
    <div class="container">
${sectionHead('Critical Assets', ind.assetGroups ? `The Assets That Matter Most in ${ind.name}` : `The Motors That Matter Most in ${ind.name}`, ind.assetsLede)}
${ind.assetGroups ? ind.assetGroups.map(([title, list]) => `      <h3 class="asset-group-title">${esc(title)}</h3>\n${assetCards(list, true)}`).join('\n') : assetCards(ind.assets)}
    </div>
  </section>

  <section id="failure-modes" class="section-pad bg-canvas">
    <div class="container">
${sectionHead('Failure Modes', 'Common Ways These Motors Fail', 'Most of these faults develop gradually, which gives your team a window to act if someone is watching.')}
      <div class="card-grid${ind.faults.length === 4 ? ' card-grid--4' : ''} reveal-stagger">
${ind.faults.map(([n, d]) => `        <div class="icard"><div class="icon">${ICONS.fault}</div><h3>${esc(n)}</h3><p>${esc(d)}</p></div>`).join('\n')}
      </div>
    </div>
  </section>

  <section id="how-signate-helps" class="section-pad bg-panel">
    <div class="container">
      <div class="split2">
        <div class="reveal">
          <span class="section-label">How SignaTE Helps</span>
          <h2 class="section-heading">From Electrical Signature to Planned Maintenance</h2>
          <div class="section-divider"></div>
          <p class="section-lede">${esc(ind.helpLede)}</p>
          <ul class="check-list">
${HELPS.map((h) => `            <li>${esc(h)}</li>`).join('\n')}
          </ul>
          <a class="link-arrow" href="/platform/">Explore the platform</a>
        </div>
        <div class="reveal">
        ${healthCard(ind.assets[0][0])}
        </div>
      </div>
    </div>
  </section>

  <section id="installation" class="section-pad bg-canvas">
    <div class="container">
${sectionHead('Installation', 'Live in 7 Days, With No Motor Shutdown', 'SignaTE connects at the motor control panel, so no sensors are installed on individual motors. That means no motor shutdown and no hot work on the motor, and your motors keep running throughout.')}
${installSteps()}
    </div>
  </section>

  <section id="roi-calculator" class="section-pad bg-panel">
    <div class="container">
      <div class="roi-cta reveal">
        <div class="roi-cta-text">
          <span class="section-label">ROI Calculator</span>
          <h2 class="section-heading">What Are Motor Failures Costing Your ${esc(ind.name)} Operation?</h2>
          <div class="section-divider"></div>
          <p class="section-lede">${esc(ind.roiLede)}</p>
        </div>
        <div class="roi-cta-action">
          <a href="${roiUrl(ind)}" class="btn btn-primary btn-lg">Calculate Your ROI</a>
          <p class="note">Opens the ${esc(ind.name)} ROI Calculator. Enter your own figures; every formula is shown.</p>
        </div>
      </div>
    </div>
  </section>

  <section id="scenario" class="section-pad bg-canvas">
    <div class="container">
${sectionHead('Scenario', 'How Early Detection Changes the Outcome', null)}
      <div class="scenario reveal">
        <span class="tag tag-navy">Illustrative scenario</span>
        <h3>${esc(ind.scenario.title)}</h3>
        <div class="timeline">
${ind.scenario.steps.map(([b, p]) => `          <div class="tl-step"><b>${esc(b)}</b><p>${esc(p)}</p></div>`).join('\n')}
        </div>
        <p class="note">This is a hypothetical example to show how monitoring works. It is not a customer case study, and the scores and timings are illustrative.</p>
      </div>
    </div>
  </section>

  <section id="resources" class="section-pad bg-panel">
    <div class="container">
${sectionHead('Related Resources', `Learn More About ${ind.name} Motor Reliability`, null)}
      <div class="res-grid reveal-stagger">
${related.map(resCard).join('\n')}
      </div>
    </div>
  </section>

  <section id="faq" class="section-pad bg-canvas">
    <div class="container">
${sectionHead('FAQs', `${ind.name}: Frequently Asked Questions`, null, true)}
      <div class="faq-list">
${ind.faqs.map(([q, a]) => `        <details class="faq-item"><summary>${esc(q)}</summary><div class="faq-a"><p>${esc(a)}</p></div></details>`).join('\n')}
      </div>
    </div>
  </section>

${finalCta('Know the Health of Your Critical Motors Before They Fail.', 'Start with up to 5 critical motors. Installation at the panel takes under 2 hours with no motor shutdown, and you receive your first full motor health report within 7 days. No cost, no commitment.',
    `<a href="${hc}" class="btn btn-primary btn-lg">Book a Free Motor Health Check</a>`,
    '<a href="/industries/" class="btn btn-outline-white btn-lg">Explore Other Industries</a>')}`;
  return layout({ title: ind.title, description: ind.description, body, jsonld: faqLd(ind.faqs) });
}

/* ───────── ROI calculators: one page per industry, plus a hub ───────── */
const roiUrl = (ind) => `/roi-calculator/${ind.slug}/`;
const ROI_STEPS = `      <div class="card-grid card-grid--3 reveal-stagger">
        <div class="icard"><h3>1. Potential annual losses</h3><p>Built from your failure frequency, downtime duration and the cost of each hour or event in your industry.</p></div>
        <div class="icard"><h3>2. Estimated savings</h3><p>Losses multiplied by the share you believe early warning could avoid. We don't assume a figure for you.</p></div>
        <div class="icard"><h3>3. Payback and ROI</h3><p>Compared with the annual investment you enter. The defaults are placeholders, not SignaTE pricing.</p></div>
      </div>`;

// links to every industry calculator, the current one marked
const roiSwitcher = (current) => `      <nav class="roi-picker" aria-label="ROI calculators by industry">
${industries.map((i) => `        <a class="tab-btn" href="${roiUrl(i)}"${i === current ? ' aria-current="page"' : ''}>${esc(i.name)}</a>`).join('\n')}
      </nav>`;

function roiCalculatorPage(ind) {
  const body = `${heroPlain({
    crumbs: [['/roi-calculator/', 'ROI Calculator'], ['', ind.name]],
    kicker: 'ROI Calculator', h1: `${ind.name} ROI Calculator`,
    lede: `${ind.roiLede} Enter your own figures to see estimated savings, payback and ROI.`,
    extra: `\n          <p class="hero-back"><a class="link-arrow" href="/industries/${ind.slug}/">${esc(ind.name)}: critical motors, failure modes and how SignaTE helps</a></p>`
  })}

  <section class="section-pad bg-panel">
    <div class="container">
${roiSwitcher(ind)}
      <div data-roi="${ind.slug}"><noscript><p class="note">The calculator needs JavaScript. <a href="${contactLink(`I'd like an ROI assessment for ${ind.name}.`)}">Request an ROI assessment</a> instead.</p></noscript></div>
    </div>
  </section>

  <section class="section-pad bg-canvas">
    <div class="container">
${sectionHead('How It Works', 'Transparent Formulas, Your Own Numbers', null)}
${ROI_STEPS}
    </div>
  </section>

${finalCta('Get a Detailed ROI Assessment', `The SignaTE team can build an assessment from your actual ${ind.name} motor fleet and failure history.`,
    `<a href="${contactLink(`I'd like a detailed ROI assessment for ${ind.name}.`)}" class="btn btn-primary btn-lg">Get a Detailed ROI Assessment</a>`,
    `<a href="/industries/${ind.slug}/" class="btn btn-outline-white btn-lg">Back to ${esc(ind.name)}</a>`)}`;
  return layout({ title: `${ind.name} ROI Calculator: Cost of Motor Downtime | SignaTE`, description: `Estimate what unplanned motor failures cost your ${ind.name} operation each year, and the payback and ROI of continuous motor monitoring. Your own figures, transparent formulas.`, body, scripts: ['/assets/js/roi.js'] });
}

function roiHub() {
  const body = `${heroPlain({ crumbs: [['', 'ROI Calculator']], kicker: 'ROI Calculator', h1: 'What Is Unplanned Motor Downtime Costing You?', lede: 'Choose your industry, enter your own production and failure figures, and see estimated savings, payback and ROI in real time.' })}

  <section class="section-pad bg-panel">
    <div class="container">
${sectionHead('Choose Your Industry', 'An ROI Calculator Built for Each Industry', 'Each calculator uses the cost drivers of its industry, such as production loss, restart costs or backup pumping.')}
      <div class="res-grid reveal-stagger">
${industries.map((i) => `        <a class="res-card" href="${roiUrl(i)}">
          <div class="res-card-img"><img src="/assets/${i.image}" alt="${esc(i.imageAlt)}" loading="lazy"></div>
          <div class="res-card-body">
            <h3>${esc(i.name)} ROI Calculator</h3>
            <p>${esc(i.roiLede)}</p>
            <div class="res-meta"><span>Your figures, every formula shown</span><span class="link-arrow">Calculate</span></div>
          </div>
        </a>`).join('\n')}
      </div>
    </div>
  </section>

  <section class="section-pad bg-canvas">
    <div class="container">
${sectionHead('How It Works', 'Transparent Formulas, Your Own Numbers', null)}
${ROI_STEPS}
    </div>
  </section>

${finalCta('Get a Detailed ROI Assessment', 'The SignaTE team can build an assessment from your actual motor fleet and failure history.',
    `<a href="${contactLink("I'd like a detailed ROI assessment.")}" class="btn btn-primary btn-lg">Get a Detailed ROI Assessment</a>`)}`;
  return layout({ title: 'Motor Downtime ROI Calculator by Industry | SignaTE', description: 'Estimate the annual cost of unplanned motor failures and the payback of continuous motor monitoring, with calculators for six industries and transparent formulas.', body });
}

function industriesHub() {
  const body = `${heroPlain({ crumbs: [['', 'Industries']], kicker: 'Industries', h1: 'Motor Intelligence for Production-Critical Industries', lede: 'Each industry runs different critical motors and loses them in different ways. Choose yours to see the assets, failure modes and an industry ROI calculator.' })}

  <section class="section-pad bg-canvas">
    <div class="container">
      <div class="res-grid reveal-stagger">
${industries.map((i) => `        <a class="res-card" href="/industries/${i.slug}/">
          <div class="res-card-img"><img src="/assets/${i.image}" alt="${esc(i.imageAlt)}" loading="lazy"></div>
          <div class="res-card-body">
            <h3>${esc(i.name)}</h3>
            <p>${esc(i.assets.map((a) => a[0]).slice(0, 3).join(', '))} and more.</p>
            <div class="res-meta"><span>With its own ROI calculator</span><span class="link-arrow">Explore</span></div>
          </div>
        </a>`).join('\n')}
      </div>
      <p class="note section-more">SignaTE also serves manufacturing, pharmaceutical and food plants. <a class="link-arrow" href="/#contact">Talk to the team</a></p>
    </div>
  </section>

${finalCta('Know the Health of Your Critical Motors Before They Fail.', 'Book a Free Motor Health Check on up to 5 critical motors, and receive your first full motor health report within 7 days.',
    `<a href="${contactLink(HC_MSG)}" class="btn btn-primary btn-lg">Book a Free Motor Health Check</a>`)}`;
  return layout({ title: 'Industries | SignaTE Motor Intelligence', description: 'SignaTE motor monitoring for oil and gas, steel and metals, power and energy, chemicals, cement and mining, and water and wastewater, with industry-specific ROI calculators.', body });
}

/* ───────── resources ───────── */
function filters(gridId, withTypes) {
  // type buttons only make sense when more than one type is published
  const types = withTypes && PUBLISHED_TYPES.length > 1 ? `        <button type="button" class="tab-btn" data-type="all" aria-pressed="true">All Resources</button>
${PUBLISHED_TYPES.map((k) => `        <button type="button" class="tab-btn" data-type="${k}" aria-pressed="false">${TYPES[k].plural}</button>`).join('\n')}
` : '';
  return `      <div class="res-filters" data-res-filter="${gridId}">
${types}        <label class="visually-hidden" for="${gridId}-ind">Filter by industry</label>
        <select id="${gridId}-ind">
          <option value="all">All industries</option>
${industries.map((i) => `          <option value="${i.slug}">${esc(i.name)}</option>`).join('\n')}
        </select>
      </div>`;
}

function resourcesHub() {
  const names = PUBLISHED_TYPES.map((k) => TYPES[k].plural);
  const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1].toLowerCase() : names[0];
  const body = `${heroPlain({ crumbs: [['', 'Resources']], kicker: 'Resources', h1: 'Insights on Motor Reliability and Predictive Maintenance', lede: `${list} for plant directors, maintenance heads and reliability engineers.` })}

  <section class="section-pad bg-canvas">
    <div class="container">
${filters('res-all', true)}
      <div class="res-grid" id="res-all">
${published.map(resCard).join('\n')}
      </div>
      <p class="res-empty" hidden>No resources match this filter yet.</p>
    </div>
  </section>`;
  return layout({ title: `Resources: ${names.join(', ')} | SignaTE`, description: `${list} on industrial motor reliability, Electrical Signature Analysis and predictive maintenance.`, body, path: '/resources/' });
}

function resourceCategory(type) {
  const t = TYPES[type];
  const list = resources.filter((r) => r.type === type);
  const ledes = {
    'blog': 'Practical articles on motor faults, maintenance strategy and reliability decisions.',
    'white-paper': 'In-depth guides on ESA, implementation and the business case for motor intelligence.',
    'benchmark': 'Planned benchmark reports built from verified, anonymised data. Register interest to receive them when they are published.'
  };
  const body = `${heroPlain({ crumbs: [['/resources/', 'Resources'], ['', t.plural]], kicker: t.plural, h1: t.plural, lede: ledes[type] })}

  <section class="section-pad bg-canvas">
    <div class="container">
${filters('res-' + type, false)}
      <div class="res-grid" id="res-${type}">
${list.map(resCard).join('\n')}
      </div>
      <p class="res-empty" hidden>No ${t.plural.toLowerCase()} for this industry yet. <a class="link-arrow" href="/resources/">See all resources</a></p>
    </div>
  </section>`;
  return layout({ title: `${t.plural} | SignaTE Resources`, description: `${t.plural} from SignaTE: ${ledes[type]}`, body, path: `/resources/${t.dir}/` });
}

// formType: 'whitepaper' or 'benchmark'. Posted by assets/js/forms/<formType>-form.js to api/<formType>-handler.php.
function leadForm(r, heading, text, button, formType, success) {
  const id = 'lf-' + r.slug;
  return `<div class="aside-card">
            <h3>${esc(heading)}</h3>
            <p>${esc(text)}</p>
            <form data-form="${formType}" action="/api/${formType}-handler.php" method="post" data-success="${esc(success)}">
              <input type="hidden" name="resource" value="${esc(r.slug)}">
              <div class="hp-field" aria-hidden="true"><label for="${id}-website">Leave this field empty</label><input type="text" id="${id}-website" name="website" tabindex="-1" autocomplete="off"></div>
              <div class="form-group"><label for="${id}-name">Name</label><input type="text" id="${id}-name" name="name" autocomplete="name" required></div>
              <div class="form-group"><label for="${id}-email">Work email</label><input type="email" id="${id}-email" name="email" autocomplete="email" required></div>
              <div class="form-group"><label for="${id}-company">Company</label><input type="text" id="${id}-company" name="company" autocomplete="organization" required></div>
              <div class="form-group"><label for="${id}-role">Role</label><input type="text" id="${id}-role" name="role" autocomplete="organization-title"></div>
              <div class="form-group"><label for="${id}-industry">Industry</label><select id="${id}-industry" name="industry"><option value="">Select</option>${industries.map((i) => `<option>${esc(i.name)}</option>`).join('')}<option>Other</option></select></div>
              <button type="submit" class="btn btn-primary">${esc(button)}</button>
              ${PRIVACY_NOTE}
              <div class="form-status" role="alert" aria-live="polite"></div>
            </form>
          </div>`;
}

function resourceDetail(r) {
  const t = TYPES[r.type];
  const related = published.filter((x) => x !== r && (x.type === r.type || x.industries.some((i) => r.industries.includes(i)))).slice(0, 3);
  const meta = r.type === 'blog' ? `${r.minutes} min read` : r.type === 'benchmark' ? 'In preparation' : r.pages;
  let main, aside;
  if (r.type === 'blog') {
    // approved articles carry their own structure, so the takeaways box is only added when an entry lists takeaways
    main = withoutHidden(r.body) + (r.takeaways ? `
          <div class="takeaways"><h2>Key takeaways</h2><ul>${r.takeaways.map((k) => `<li>${esc(k)}</li>`).join('')}</ul></div>` : '');
    aside = `<div class="aside-card">
            <h3>See it on your own motors</h3>
            <p>Find out what your most critical motors are telling you, with no motor shutdown and no cost.</p>
            <a href="${contactLink(HC_MSG)}" class="btn btn-primary">Book a Free Motor Health Check</a>
            <a href="${contactLink("I'd like to book a SignaTE demo.")}" class="btn btn-secondary">Book a Demo</a>
            <p class="aside-more"><a class="link-arrow" href="/roi-calculator/">Estimate your downtime cost by industry</a></p>
          </div>`;
  } else if (r.type === 'white-paper') {
    main = `<div class="takeaways"><h2>Key takeaways</h2><ul>${r.takeaways.map((k) => `<li>${esc(k)}</li>`).join('')}</ul></div>
${r.body}`;
    aside = leadForm(r, 'Request this white paper', 'Fill in your details and the SignaTE team will email you a copy.', 'Request the White Paper',
      'whitepaper', 'Thank you. The SignaTE team will email you the white paper shortly.');
  } else {
    main = `<div class="status-banner"><b>In preparation.</b> This report is being compiled. No figures are published until the data has been verified. Register your interest to receive it when it's released.</div>
          <h2>What the report will cover</h2>
          <ul>${r.scope.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          <h2>Methodology</h2>
          <p>${esc(r.method)}</p>`;
    aside = leadForm(r, 'Register your interest', 'Be first to receive this report when it is published.', 'Register Interest',
      'benchmark', 'Thank you. We will send you the report when it is published.');
  }
  const body = `${heroPlain({
    crumbs: [['/resources/', 'Resources'], [`/resources/${t.dir}/`, t.plural], ['', r.title]],
    kicker: t.label, h1: r.title, lede: r.description,
    extra: `\n          <div class="article-meta"><span class="tag">${t.label}</span><span>${esc(meta)}</span></div>`
  })}

  <section class="section-pad bg-panel">
    <div class="container">
      <div class="article-layout">
        <article class="prose">
          <div class="rounded-img${isPortrait(r.image) ? ' rounded-img--portrait' : ''}"><img src="/assets/${r.image}" alt="${esc(r.imageAlt)}"></div>
          ${main}
        </article>
        <aside>
          ${aside}
        </aside>
      </div>
    </div>
  </section>

  <section class="section-pad bg-canvas">
    <div class="container">
${sectionHead('Related Resources', 'Keep Reading', null)}
      <div class="res-grid reveal-stagger">
${related.map(resCard).join('\n')}
      </div>
    </div>
  </section>

${finalCta('Know the Health of Your Critical Motors Before They Fail.', 'Book a Free Motor Health Check or see the platform in a live demo.',
    `<a href="${contactLink(HC_MSG)}" class="btn btn-primary btn-lg">Book a Free Motor Health Check</a>`,
    `<a href="${contactLink("I'd like to book a SignaTE demo.")}" class="btn btn-outline-white btn-lg">Book a Demo</a>`)}`;
  const url = resUrl(r);
  const post = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: r.title, description: r.description, image: `${SITE}/assets/${r.image}`, mainEntityOfPage: SITE + url, author: { '@type': 'Organization', name: 'Tata Elxsi' }, publisher: { '@type': 'Organization', name: 'Tata Elxsi' } };
  const jsonld = r.type === 'blog' ? (r.faqs ? [post, faqLd(r.faqs)] : post) : null;
  const formType = { 'white-paper': 'whitepaper', benchmark: 'benchmark' }[r.type];
  const scripts = formType ? ['/assets/js/forms/form-validation.js', `/assets/js/forms/${formType}-form.js`] : [];
  // seoTitle: the approved SEO title, used as-is for <title>; otherwise the page title plus the brand
  return layout({ title: r.seoTitle || `${r.title} | SignaTE`, description: r.description, body, scripts, jsonld, ogType: r.type === 'blog' ? 'article' : 'website',
    path: r.type === 'blog' ? url : null, image: r.type === 'blog' ? r.image : null, imageAlt: r.imageAlt });
}

/* ───────── stamping (same output as the deploy step's wrapBlock) ───────── */
function stamp(html) {
  for (const t of ['header', 'footer']) {
    const part = fs.readFileSync(path.join(ROOT, 'partials', t + '.html'), 'utf8').trim();
    const re = new RegExp(`<!--\\s*lpb-${t}:start\\b[^>]*-->[\\s\\S]*?<!--\\s*lpb-${t}:end\\b[^>]*-->`, 'gi');
    const n = (html.match(re) || []).length;
    if (n !== 1) throw new Error(`expected 1 ${t} block, found ${n}`);
    html = html.replace(re, () => `<!-- lpb-${t}:start — edit partials/${t}.html, not this block -->\n${part}\n<!-- lpb-${t}:end -->`);
  }
  return html;
}

function write(rel, html) {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, stamp(html));
  return rel;
}

if (require.main === module) {
  const out = [];
  industries.forEach((i) => out.push(write(`industries/${i.slug}/index.html`, industryPage(i))));
  out.push(write('industries/index.html', industriesHub()));
  industries.forEach((i) => out.push(write(`roi-calculator/${i.slug}/index.html`, roiCalculatorPage(i))));
  out.push(write('roi-calculator/index.html', roiHub()));
  out.push(write('resources/index.html', resourcesHub()));
  PUBLISHED_TYPES.forEach((t) => out.push(write(`resources/${TYPES[t].dir}/index.html`, resourceCategory(t))));
  published.forEach((r) => out.push(write(resUrl(r).slice(1) + 'index.html', resourceDetail(r))));
  // hand-written pages: only refresh their header and footer
  ['index.html', 'platform/index.html'].forEach((rel) => {
    const file = path.join(ROOT, rel);
    if (fs.existsSync(file)) out.push(write(rel, fs.readFileSync(file, 'utf8')));
  });
  console.log(`built ${out.length} pages`);
  // hidden types: remove previously generated pages so they are not served (regenerated when re-published)
  Object.keys(TYPES).filter((t) => !PUBLISHED_TYPES.includes(t)).forEach((t) => {
    const dir = path.join(ROOT, 'resources', TYPES[t].dir);
    if (!fs.existsSync(dir)) return;
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      console.log(`hidden: removed resources/${TYPES[t].dir}/`);
    } catch (e) {
      console.warn(`hidden: could not remove resources/${TYPES[t].dir}/ (${e.code}); delete it by hand`);
    }
  });
  // the PHP form handlers only accept resources and industries that exist on the site
  const pick = (type) => Object.fromEntries(resources.filter((r) => r.type === type).map((r) => [r.slug, r.title]));
  const formData = { 'white-paper': pick('white-paper'), benchmark: pick('benchmark'), industries: industries.map((i) => i.name).concat('Other') };
  fs.writeFileSync(path.join(ROOT, 'api', 'resources.php'), `<?php
// Generated by tools/build-pages.js from tools/content/*.js. Do not edit by hand.
// Lists the white papers, benchmark reports and industries the form handlers accept.
if (!defined('SIGNATE_API')) { http_response_code(404); exit; }

return json_decode(<<<'JSON'
${JSON.stringify(formData, null, 2)}
JSON, true);
`);
  console.log('form data: api/resources.php');
  // the AI assistant may only answer from what the pages say, so refresh its knowledge from the new output
  const knowledge = require('./build-chat-knowledge').build();
  fs.writeFileSync(path.join(ROOT, 'chat-server', 'knowledge.json'), JSON.stringify(knowledge, null, 1) + '\n');
  console.log(`chat knowledge: ${knowledge.urls.length} source URLs`);
}

module.exports = { layout, heroPlain, sectionHead, healthCard, installSteps, finalCta, resCard, faqLd, contactLink, resources, industries };
