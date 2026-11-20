// Resources content. Edit here, then run: node tools/build-pages.js
// type: 'blog' | 'white-paper' | 'benchmark'. industries: slugs this resource is relevant to.
// Blog passages that link to a white paper or benchmark report are wrapped in an element with
// data-requires="white-paper" or data-requires="benchmark"; build-pages.js leaves them out while that type is hidden.
// Do not add statistics without a verified source. Benchmark reports stay "in preparation" until real data exists.
const ALL = ['steel-metals', 'oil-gas', 'chemicals', 'power-energy', 'cement-mining', 'water-wastewater'];

module.exports = [
  /* ───────────── BLOGS ───────────── */
  {
    type: 'blog', slug: 'motor-failure-warning-signs', industries: ALL, minutes: 6,
    title: 'Why Motor Failures Are Rarely Sudden: 5 Warning Signs Maintenance Teams Miss',
    description: 'Most motor failures develop over weeks. These five early signals are easy to miss without continuous monitoring.',
    image: 'fault-detection-esa.webp', imageAlt: 'Motor rotor, bearing and winding fault signatures with a declining health score',
    takeaways: [
      'Most motor faults develop over weeks, giving a window to act if someone is watching.',
      'Some early signals show up in the motor\'s electrical signature, including on motors where heat, noise or vibration are hard to observe.',
      'Continuous monitoring catches gradual change that periodic checks miss.'
    ],
    body: `
<p>When a critical motor trips, it can feel sudden. The line stops, the alarm sounds and the team goes into recovery mode. Yet most motor failures are the end of a gradual process that started weeks earlier. The problem is not that there was no warning. The warning was in signals nobody was watching.</p>
<h2>1. A slow change in current draw</h2>
<p>A motor with a developing rotor or winding fault often needs more current to do the same work. The change is small at first and easy to dismiss as a load variation. Tracked against the motor's own normal behaviour, it becomes a clear trend.</p>
<h2>2. Rotor bar signatures in the current spectrum</h2>
<p>Cracked or weakened rotor bars change the motor's current waveform in characteristic ways. Electrical Signature Analysis (ESA) reads this signature directly from the supply cables, so it can be tracked without access to the motor.</p>
<h2>3. Early bearing degradation</h2>
<p>Bearing wear usually becomes obvious only when vibration or temperature rises. By then it has often progressed a long way. Bearing-related patterns can also show up in the current spectrum, which gives an independent, complementary view without touching the motor.</p>
<h2>4. Insulation stress that shows in electrical behaviour</h2>
<p>Winding insulation degrades with heat, moisture and voltage stress. Turn-to-turn faults change how the motor behaves electrically, and catching them early is what makes a planned rewind possible instead of an in-service breakdown.</p>
<h2>5. Motors that nobody can reach</h2>
<p>The most commonly missed warning sign is the one never measured. Submersible pumps, motors in hazardous areas and remote assets are often left out of route-based inspection and vibration programmes. They fail without warning because nothing was collecting one.</p>
<h2>Turning warning signs into a maintenance window</h2>
<p>Any one of these signals can be explained away on its own. Tracked continuously against each motor's baseline, they become a health score and a degradation trend that show how fast a fault is progressing and when to act. That is the difference between a planned repair and an emergency.</p>
<p>See how this works in practice on the <a href="/platform/#fault-detection">fault detection</a> page, or check your own critical motors with a <a href="/#free-health-check">Free Motor Health Check</a>.</p>`
  },
  {
    type: 'blog', slug: 'esa-vs-vibration-monitoring', industries: ALL, minutes: 7,
    title: 'Electrical Signature Analysis vs. Vibration Monitoring',
    description: 'How ESA and vibration monitoring differ, what each detects best, and why most plants use them together.',
    image: 'ct-clamp-installation.webp', imageAlt: 'Engineer installing a CT clamp on motor supply cables inside a control panel',
    takeaways: [
      'Vibration monitoring reads the mechanical symptom. ESA reads the electrical signature of a developing fault.',
      'ESA is measured at the motor control panel, so it covers submersible, hazardous-area and remote motors.',
      'The two methods complement each other. Most plants keep vibration monitoring and add ESA to close the gaps.'
    ],
    body: `
<p>Vibration monitoring has been the backbone of rotating equipment condition monitoring for decades. Electrical Signature Analysis (ESA), also called Motor Current Signature Analysis (MCSA), takes a different approach. It reads the motor's health from its electrical supply. The useful question isn't which one is better, but what each one sees and where.</p>
<h2>Where each measurement is taken</h2>
<div class="table-wrap"><table>
<thead><tr><th></th><th>Vibration monitoring</th><th>Electrical Signature Analysis</th></tr></thead>
<tbody>
<tr><td><strong>Sensor location</strong></td><td>Mounted on the motor or driven equipment</td><td>CT clamp at the motor control panel</td></tr>
<tr><td><strong>What it reads</strong></td><td>Mechanical motion and its frequencies</td><td>Current waveform and its fault signatures</td></tr>
<tr><td><strong>Access needed</strong></td><td>Physical access to the machine</td><td>Access to the panel only</td></tr>
<tr><td><strong>Hard-to-reach motors</strong></td><td>Often difficult to cover</td><td>Covered from the panel</td></tr>
</tbody></table></div>
<h2>Where vibration monitoring is strong</h2>
<p>Vibration analysis is well established for mechanical issues in the driven train, such as imbalance, misalignment and bearing defects once they produce measurable motion. It has a large base of trained analysts and is valuable on accessible, high-speed machinery.</p>
<h2>Where ESA adds value</h2>
<ul>
<li><strong>A view of electrical faults.</strong> Rotor bar and winding problems produce signatures in the supply current, covering faults and operating conditions that vibration monitoring may not adequately capture.</li>
<li><strong>Coverage without access.</strong> Submersible pumps, motors in ATEX hazardous areas and remote assets can be monitored from the panel.</li>
<li><strong>No sensors on the motor.</strong> Nothing to mount, cable or replace on a hot, dusty or wet machine.</li>
</ul>
<h2>Why plants use both</h2>
<p>ESA and vibration monitoring detect different things at different points in the fault timeline. Most plants that add SignaTE keep their vibration programme. SignaTE fills the coverage gaps and adds an electrical view of motor health, while vibration continues to serve the machines it covers well.</p>
<p>Electrical signature analysis of three-phase induction motors also has its own international guidance, ISO 20958:2013. See <a href="/platform/#standards">standards and references</a>.</p>
<p data-requires="white-paper">For a deeper technical view, read the white paper <a href="/resources/white-papers/electrical-signature-analysis-technical-guide/">Electrical Signature Analysis: A Technical Guide</a>.</p>`
  },
  {
    type: 'blog', slug: 'predictive-vs-preventive-maintenance', industries: ALL, minutes: 6,
    title: 'Predictive vs. Preventive Maintenance',
    description: 'Calendar-based maintenance services healthy motors and misses failing ones. Here is how condition-based prediction changes the plan.',
    image: 'platform-dashboard-overview.webp', imageAlt: 'Engineer reviewing a motor health dashboard on a tablet in a motor control room',
    takeaways: [
      'Preventive maintenance follows the calendar. Predictive maintenance follows the motor\'s actual condition.',
      'Fixed intervals waste effort on healthy motors and leave gaps where failing motors go unnoticed.',
      'A practical path is to move the most critical motors to condition-based plans first.'
    ],
    body: `
<p>Most plants run a mix of maintenance strategies. Some equipment runs until it fails, some is serviced on a calendar, and a growing share is maintained based on its measured condition. For critical motors, the choice of strategy decides whether a failure is a surprise or a scheduled job.</p>
<h2>Reactive maintenance: fix it when it breaks</h2>
<p>Reactive maintenance has the lowest planning effort and the highest disruption. Every failure becomes an unplanned stop, an emergency call-out and often a rush order for parts.</p>
<h2>Preventive maintenance: service on a schedule</h2>
<p>Preventive maintenance services motors at fixed intervals. It brings structure, but it has two blind spots:</p>
<ul>
<li><strong>Healthy motors are serviced anyway.</strong> That uses budget, labour and planned downtime that wasn't needed.</li>
<li><strong>Degradation between intervals is missed.</strong> A motor that starts to fail just after a service can progress to failure before the next one.</li>
</ul>
<h2>Predictive maintenance: act on condition</h2>
<p>Predictive maintenance uses continuous measurement to decide when work is needed. For motors, that means tracking a health score and degradation trend for each asset. Maintenance is then scheduled when the data shows it is needed, ideally in an existing planned stop.</p>
<h2>What changes for the maintenance team</h2>
<ul>
<li>Work orders come with a reason: a fault type, a trend and a recommended window.</li>
<li>Planned stops are scoped to the motors that need attention.</li>
<li>Healthy motors are left to run, which frees time for the ones that aren't.</li>
</ul>
<h2>Where to start</h2>
<p>You don't need to convert the whole plant at once. Start with the motors whose failure stops production or creates a safety risk. Read <a href="/resources/blogs/prioritize-critical-motors/">how to prioritise critical motors</a>, or try condition monitoring on up to 5 of them with a <a href="/#free-health-check">Free Motor Health Check</a>.</p>`
  },
  {
    type: 'blog', slug: 'motor-health-scores-maintenance-decisions', industries: ALL, minutes: 5,
    title: 'How Motor Health Scores Improve Maintenance Decisions',
    description: 'A 0 to 100 health score with a trend tells you more than an alarm. Here is how teams use it to plan work.',
    image: 'motor-health-check-dashboard.webp', imageAlt: 'SignaTE fleet dashboard showing health scores for each motor in a hot strip mill',
    takeaways: [
      'An alarm says a threshold was crossed. A health score with a trend says how fast a fault is progressing.',
      'Scores make a whole fleet comparable, so teams can rank which motors need attention first.',
      'The trend gives each fault a recommended maintenance window, not just a warning.'
    ],
    body: `
<p>Traditional control system alarms are binary: a parameter is either inside its limit or not. By the time an alarm fires, the fault has already developed and there is no advance window, only confirmation that a problem has arrived. Health scores work differently.</p>
<h2>What a health score represents</h2>
<p>A SignaTE health score is a 0 to 100 value for each motor. It reflects fault severity, rate of decline and criticality weighting. Because it is built from each motor's own baseline, a score means the same thing whether the motor is a small pump or a large mill drive.</p>
<h2>Three decisions a health score makes easier</h2>
<h3>1. What needs attention first</h3>
<p>Sorting a fleet by health score turns hundreds of motors into a short list. The fleet dashboard can be filtered by score, fault type, location and asset criticality.</p>
<h3>2. When to intervene</h3>
<p>The trend matters as much as the number. A motor at 70 that has been stable for months is very different from one that fell from 90 to 70 in two weeks. The degradation curve gives a recommended maintenance window for each fault.</p>
<h3>3. What to tell leadership</h3>
<p>Scores and trends translate into the language plant directors use: which assets are at risk, what is planned, and what was avoided. The monthly executive PDF report summarises this without anyone logging into the dashboard.</p>
<h2>Score bands in practice</h2>
<ul>
<li><strong>Healthy:</strong> no action, continue monitoring.</li>
<li><strong>Watch:</strong> a fault is developing. Track the trend and plan for the next suitable stop.</li>
<li><strong>Act now:</strong> the fault is progressing quickly. Schedule intervention urgently.</li>
</ul>
<p>Try the interactive health score demo on the <a href="/#capabilities">homepage</a>, or see how scores are calculated on the <a href="/platform/#fault-detection">platform page</a>.</p>`
  },
  {
    type: 'blog', slug: 'prioritize-critical-motors', industries: ALL, minutes: 6,
    title: 'How to Prioritize Critical Motors in Manufacturing Plants',
    description: 'A simple, practical way to decide which motors to monitor first, based on consequence, lead time and access.',
    image: 'personas-industrial-team.webp', imageAlt: 'Plant director, maintenance head and reliability engineer reviewing motor data in a control room',
    takeaways: [
      'Rank motors by the consequence of failure, not by size or cost alone.',
      'Repair lead time and lack of redundancy raise a motor\'s priority sharply.',
      'Motors that are hard to inspect are often the biggest blind spots.'
    ],
    body: `
<p>Most plants have hundreds of motors, and they don't all matter equally. A structured ranking helps you put monitoring where it protects the most production, safety and budget. It also gives you a defensible list for a first deployment.</p>
<h2>Step 1: List motors by process consequence</h2>
<p>For each motor, ask what happens if it fails without warning:</p>
<ul>
<li>Does the line, unit or batch stop?</li>
<li>Is there a safety or environmental risk?</li>
<li>Is product lost or spoiled, or is there a costly restart?</li>
</ul>
<h2>Step 2: Check for redundancy</h2>
<p>A motor with a running standby is less critical than one with no backup. Be honest about whether the standby is actually maintained and ready.</p>
<h2>Step 3: Factor in repair lead time</h2>
<p>Large or special motors can take a long time to rewind or replace. The longer the lead time, the more valuable advance warning becomes.</p>
<h2>Step 4: Flag hard-to-inspect motors</h2>
<p>Submersible pumps, motors in hazardous areas and remote assets are often outside existing inspection routes. Because they are rarely checked, they deserve extra weight.</p>
<h2>Step 5: Score and shortlist</h2>
<p>A simple 1 to 3 score for consequence, redundancy, lead time and accessibility, added together, is usually enough to produce a clear top-10 list. Start there.</p>
<div class="table-wrap"><table>
<thead><tr><th>Factor</th><th>Low (1)</th><th>High (3)</th></tr></thead>
<tbody>
<tr><td>Consequence of failure</td><td>Minor inconvenience</td><td>Line or unit stops</td></tr>
<tr><td>Redundancy</td><td>Ready standby</td><td>No backup</td></tr>
<tr><td>Repair lead time</td><td>Spare on the shelf</td><td>Long rewind or replacement</td></tr>
<tr><td>Accessibility</td><td>Easy to inspect</td><td>Submersible, hazardous or remote</td></tr>
</tbody></table></div>
<p>Your top 5 are a natural fit for the <a href="/#free-health-check">Free Motor Health Check</a>. To estimate what those failures cost, use the <a href="/roi-calculator/">ROI calculator for your industry</a>.</p>`
  },
  {
    type: 'blog', slug: 'hidden-cost-unplanned-downtime-steel', industries: ['steel-metals'], minutes: 6,
    title: 'The Hidden Cost of Unplanned Downtime in Steel Manufacturing',
    description: 'The repair bill is the smallest part of a motor failure in a steel plant. Here is where the rest of the cost hides.',
    image: 'industry-steel-plant.webp', imageAlt: 'Steel plant rolling mill with a hot billet and heavy motor-driven equipment',
    takeaways: [
      'Lost production usually outweighs the repair cost of the failed motor.',
      'Knock-on effects (reheating, quality, scheduling) are often left out of downtime estimates.',
      'Use your own figures in the steel ROI calculator to size your exposure.'
    ],
    body: `
<p>When a critical motor fails in a steel plant, the cost conversation usually starts with the repair: the rewind, the replacement and the call-out. That is often the smallest part of the bill. In an integrated, continuous process, the bigger costs spread out from the point of failure.</p>
<h2>Direct costs</h2>
<ul>
<li><strong>Lost production</strong> for every hour the affected line or unit is down.</li>
<li><strong>Emergency repair</strong>, including expedited parts and overtime.</li>
<li><strong>Secondary damage</strong> to gearboxes, couplings or driven equipment when a motor fails hard.</li>
</ul>
<h2>Hidden costs</h2>
<ul>
<li><strong>Process knock-on.</strong> Upstream and downstream units may have to slow or hold, and material may need reheating.</li>
<li><strong>Quality impact.</strong> Interrupted rolling or casting can produce off-spec material.</li>
<li><strong>Schedule disruption.</strong> Delayed orders, changed campaigns and expediting costs.</li>
<li><strong>Safety exposure.</strong> Emergency work on hot, heavy equipment carries more risk than planned work.</li>
</ul>
<h2>Why planned repairs cost less</h2>
<p>The same repair costs far less when it is planned. Parts are staged, crews are scheduled and the work fits into a stop that was happening anyway, such as a roll change. Early fault detection is what turns one into the other.</p>
<h2>Size your own exposure</h2>
<p>Every plant's numbers are different, so we don't quote generic figures here. Use the <a href="/roi-calculator/steel-metals/">Steel &amp; Metals ROI calculator</a> with your own production loss per hour and failure history.<span data-requires="white-paper"> For a fuller treatment, request the white paper <a href="/resources/white-papers/hidden-cost-motor-downtime-steel/">The Hidden Cost of Unplanned Motor Downtime in Steel Manufacturing</a>.</span></p>`
  },

  /* ───────────── WHITE PAPERS ───────────── */
  {
    type: 'white-paper', slug: 'hidden-cost-motor-downtime-steel', industries: ['steel-metals'], pages: 'White paper',
    title: 'The Hidden Cost of Unplanned Motor Downtime in Steel Manufacturing',
    description: 'A framework for steel plants to quantify the direct and knock-on costs of critical motor failures.',
    image: 'industry-steel-plant.webp', imageAlt: 'Steel plant rolling mill with heavy motor-driven equipment',
    takeaways: [
      'A structured way to list every cost a motor failure causes, beyond the repair bill.',
      'How to identify the motors with the highest cost exposure in a steel plant.',
      'How to build a business case for monitoring from your own plant data.'
    ],
    body: `
<p>This white paper gives steel and metals plants a practical framework to quantify what unplanned motor downtime really costs. It goes beyond the repair invoice to production, quality, scheduling and safety impacts.</p>
<h2>What's inside</h2>
<ul>
<li>A cost model covering lost production, emergency repair, secondary damage and process knock-on effects</li>
<li>Critical motor assets across ironmaking, steelmaking, casting and rolling</li>
<li>A worksheet for estimating exposure from your own failure history</li>
<li>How early fault detection moves repairs into planned stops</li>
</ul>
<h2>Who it's for</h2>
<p>Plant directors, maintenance heads and reliability engineers building the case for condition monitoring on critical motors.</p>`
  },
  {
    type: 'white-paper', slug: 'electrical-signature-analysis-technical-guide', industries: ALL, pages: 'Technical guide',
    title: 'Electrical Signature Analysis: A Technical Guide',
    description: 'How ESA and MCSA detect rotor, bearing and winding faults from the motor supply, and how to apply them in a plant.',
    image: 'fault-detection-esa.webp', imageAlt: 'Motor with rotor, bearing and winding signatures visualised',
    takeaways: [
      'The principles behind reading motor faults from current signatures.',
      'Which fault types ESA is suited to, and how it complements vibration.',
      'Practical considerations: VFDs, load variation and baselining.'
    ],
    body: `
<p>A technical introduction to Electrical Signature Analysis (ESA) and Motor Current Signature Analysis (MCSA) for reliability engineers. It explains how fault signatures appear in a motor's supply current and how they are turned into actionable health information.</p>
<h2>What's inside</h2>
<ul>
<li>How rotor, bearing and winding faults show up in the current spectrum</li>
<li>Measuring at the motor control panel: CT clamps, signal quality and safety</li>
<li>Handling VFD harmonics, load variation and changing operating states</li>
<li>Per-motor baselining and why it reduces false alerts</li>
<li>Where ESA and vibration monitoring each fit in a reliability programme</li>
</ul>
<h2>Who it's for</h2>
<p>Reliability engineers, condition monitoring specialists and electrical maintenance teams.</p>`
  },
  {
    type: 'white-paper', slug: 'predictive-maintenance-without-shutdown', industries: ALL, pages: 'White paper',
    title: 'Predictive Maintenance Without Plant Shutdown',
    description: 'How connecting at the motor control panel lets you deploy continuous motor monitoring on a live plant, with no motor shutdown and no hot work on the motor.',
    image: 'From-Installation-to-First-Health-Report-in-7-Days.webp', imageAlt: 'Engineer fitting a CT clamp, with steps from day 0 installation to day 7 health report',
    takeaways: [
      'Why installation, not technology, is often the barrier to predictive maintenance.',
      'How connecting at the motor control panel avoids motor shutdowns and on-motor work.',
      'A realistic timeline from installation to a first health report.'
    ],
    body: `
<p>Many predictive maintenance programmes stall before they start because deployment needs a shutdown, hot work permits or an IT integration project. This paper explains how panel-based monitoring removes those barriers.</p>
<h2>What's inside</h2>
<ul>
<li>The deployment barriers that slow condition monitoring programmes</li>
<li>Installing CT clamps at the motor control panel on live equipment</li>
<li>Standalone 4G connectivity versus site network integration</li>
<li>From day 0 to a first health report: a step-by-step timeline</li>
<li>Scaling from a first set of critical motors to the fleet</li>
</ul>
<h2>Who it's for</h2>
<p>Operations and maintenance leaders who need results without disrupting production.</p>`
  },
  {
    type: 'white-paper', slug: 'business-case-motor-intelligence', industries: ALL, pages: 'White paper',
    title: 'The Business Case for Industrial Motor Intelligence',
    description: 'How to build a credible, plant-specific business case for continuous motor monitoring.',
    image: 'personas-industrial-team.webp', imageAlt: 'Plant leadership and engineers reviewing motor data together',
    takeaways: [
      'The value categories: avoided downtime, avoided repair cost and energy.',
      'How to use your own data instead of generic industry claims.',
      'How a pilot turns estimates into evidence.'
    ],
    body: `
<p>A guide for plant directors and finance stakeholders evaluating continuous motor monitoring. It sets out where the value comes from and how to estimate it credibly with your own operational data.</p>
<h2>What's inside</h2>
<ul>
<li>Three value categories: avoided unplanned downtime, avoided repair and replacement costs, and energy efficiency</li>
<li>Building the estimate from your failure history and production economics</li>
<li>Payback and ROI: formulas and sensible assumptions</li>
<li>Using a free health check or 90-day pilot to validate the case</li>
</ul>
<h2>Who it's for</h2>
<p>Plant directors, operations leaders and finance teams.</p>`
  },
  {
    type: 'white-paper', slug: 'motor-monitoring-implementation-guide', industries: ALL, pages: 'Implementation guide',
    title: 'Industrial Motor Monitoring: A Practical Implementation Guide',
    description: 'From selecting motors to integrating alerts into SAP PM or Maximo: a step-by-step guide to rolling out motor monitoring.',
    image: 'SignaTE-Motor-Intelligence-Platform.webp', imageAlt: 'Engineer checking a motor health score on a tablet next to a SignaTE sensor in a panel',
    takeaways: [
      'How to choose the first motors and define success.',
      'How to connect alerts into existing maintenance workflows.',
      'How to scale from pilot to fleet.'
    ],
    body: `
<p>A practical, step-by-step guide to implementing continuous motor monitoring, from the first motor list to fleet-wide rollout and integration with maintenance systems.</p>
<h2>What's inside</h2>
<ul>
<li>Selecting and prioritising critical motors</li>
<li>Installation planning, safety and site readiness</li>
<li>Baselining, alert thresholds and roles and responsibilities</li>
<li>Integration with DCS, SCADA, PI System, SAP PM and Maximo</li>
<li>Measuring results and scaling across sites</li>
</ul>
<h2>Who it's for</h2>
<p>Maintenance heads, reliability engineers and project leads.</p>`
  },

  /* ───────────── BENCHMARK REPORTS (in preparation) ───────────── */
  {
    type: 'benchmark', slug: 'industrial-motor-reliability-benchmark', industries: ALL, pages: 'Benchmark report',
    title: 'Industrial Motor Reliability Benchmark',
    description: 'A planned benchmark of motor health and fault patterns across monitored industrial fleets.',
    image: 'motor-health-check-dashboard.webp', imageAlt: 'Fleet dashboard showing motor health scores',
    scope: ['Distribution of motor health scores across monitored fleets', 'Most frequently detected fault types by asset class', 'Typical time between first detection and recommended intervention'],
    method: 'The report will use anonymised, aggregated data from monitored motors, with customer consent. Figures will be published only after verification, along with the sample size and time period.'
  },
  {
    type: 'benchmark', slug: 'downtime-cost-benchmark', industries: ALL, pages: 'Benchmark report',
    title: 'Downtime Cost Benchmark Across Critical Industries',
    description: 'A planned comparison of how unplanned motor downtime costs are structured across six process industries.',
    image: 'Hero-image.webp', imageAlt: 'Industrial motor in a process plant',
    scope: ['Cost components of unplanned motor downtime by industry', 'How production loss, repair and knock-on costs compare', 'Ranges reported by participating plants'],
    method: 'Built from structured input submitted by participating plants. Ranges will be shown with the number of respondents, and no single plant will be identifiable.'
  },
  {
    type: 'benchmark', slug: 'maintenance-maturity-assessment', industries: ALL, pages: 'Assessment',
    title: 'Industrial Maintenance Maturity Assessment',
    description: 'A planned self-assessment and benchmark of maintenance practice, from reactive to predictive.',
    image: 'platform-dashboard-overview.webp', imageAlt: 'Engineer reviewing a motor health dashboard',
    scope: ['Maturity levels from reactive to predictive maintenance', 'Self-assessment questions for your plant', 'How your answers compare once enough responses are collected'],
    method: 'Plants will complete a structured questionnaire. Comparisons will be published only once enough responses exist to be meaningful.'
  },
  {
    type: 'benchmark', slug: 'critical-motor-failure-risk', industries: ALL, pages: 'Benchmark report',
    title: 'Critical Motor Failure Risk Across Manufacturing Industries',
    description: 'A planned view of which motor applications carry the highest failure risk and consequence in process industries.',
    image: 'tata-elxsi-engineering.webp', imageAlt: 'Engineering team reviewing industrial designs',
    scope: ['Motor applications with the highest consequence of failure by industry', 'Common failure modes by application', 'Coverage gaps in typical monitoring programmes'],
    method: 'The report will combine anonymised monitoring data with structured plant input. All figures will be verified, with sources and sample sizes stated.'
  }
];
