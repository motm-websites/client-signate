# Chunks report

Generated 2026-12-12T18:05:15.770Z by `node chatbot/indexer/chunk.js`. Phase 1: chunking only, no embeddings.

Token counts are **estimates** (characters ÷ 4); Granite's real tokenizer is not used in this phase.

## Totals

| | |
|---|---|
| Site pages read | 21 |
| Client documents read | 0 |
| Chunks | 191 |
| Duplicate chunks merged (kept once, other URLs in `also_on`) | 21 |
| Tokens per chunk (est.) min / avg / max | 20 / 154 / 499 |
| Words per chunk min / avg / max | 9 / 87 / 264 |
| Chunks under 40 words | 24 |
| Chunks over 350 words | 0 |
| **Top-5 retrieved text, est. tokens**: typical (5 × avg) / worst case (5 largest) | **770 / 2254** |

Top-5 figures are the retrieved chunks only; the system prompt, question and history come on top.

## Chunks per type

| Type | Chunks | Tokens min / avg / max |
|---|---|---|
| definition | 1 | 163 / 163 / 163 |
| listing | 3 | 226 / 273 / 341 |
| faq | 48 | 55 / 84 / 137 |
| product | 30 | 20 / 163 / 499 |
| industry | 38 | 68 / 139 / 226 |
| blog | 55 | 33 / 241 / 482 |
| roi | 16 | 42 / 63 / 123 |

## Chunks per page

| Page | Type | Chunks | Words |
|---|---|---|---|
| / | product | 20 | 1855 |
| /industries/ | product | 4 | 212 |
| /industries/cement-mining/ | industry | 12 | 914 |
| /industries/chemicals/ | industry | 10 | 663 |
| /industries/oil-gas/ | industry | 10 | 752 |
| /industries/power-energy/ | industry | 10 | 734 |
| /industries/steel-metals/ | industry | 9 | 741 |
| /industries/water-wastewater/ | industry | 10 | 650 |
| /platform/ | product | 11 | 1343 |
| /resources/ | product | 2 | 145 |
| /resources/blogs/ | product | 1 | 14 |
| /resources/blogs/motor-current-signature-analysis/ | blog | 26 | 2858 |
| /resources/blogs/prevent-critical-motor-failures-steel-plants/ | blog | 29 | 2805 |
| /resources/blogs/traditional-motor-maintenance-methods/ | blog | 20 | 2116 |
| /roi-calculator/ | roi | 5 | 380 |
| /roi-calculator/cement-mining/ | roi | 2 | 79 |
| /roi-calculator/chemicals/ | roi | 2 | 78 |
| /roi-calculator/oil-gas/ | roi | 2 | 79 |
| /roi-calculator/power-energy/ | roi | 2 | 76 |
| /roi-calculator/steel-metals/ | roi | 2 | 80 |
| /roi-calculator/water-wastewater/ | roi | 2 | 77 |

## Pages with zero chunks

None.

## Generated chunks

Every line is verbatim site text (the script asserts this). Only the first line (page title › heading) and the listing separators ` — ` and `(/url/)` are added.

### Definition

`53783c92b4dc215a` · definition · /#faq · 96 words · ~163 tokens · also on /platform/#platform-overview, /#hero, /#contact

```
SignaTE | Motor Intelligence for Industrial Operations
SignaTE continuously monitors industrial electric motors.
It detects rotor faults, bearing degradation and winding failures from the motor's electrical signature, and gives every motor a 0 to 100 health score.
A CT clamp at the motor control panel monitors each motor, with nothing mounted on the motor body.
SignaTE reads the electrical signature of every critical motor and flags rotor, bearing and winding faults weeks before they cause unplanned downtime.
SignaTE is a product of Tata Elxsi.
Continuous motor monitoring using Electrical Signature Analysis (ESA/MCSA), edge computing and AI.
```

### Listing: /industries/

`324e8f5563f1a4df` · listing · /industries/ · 135 words · ~226 tokens

```
Industries
- Oil & Gas — Pipeline Pump Motors, Gas Compressor Drives, LNG Train Compressor Motors and more. — With its own ROI calculator (/industries/oil-gas/)
- Steel & Metals — Blast Furnace Blower Motors, Hot Strip Mill Drives, Caster Withdrawal Motors and more. — With its own ROI calculator (/industries/steel-metals/)
- Power & Energy — Boiler Feed Pumps, Forced Draft Fans, Induced Draft Fans and more. — With its own ROI calculator (/industries/power-energy/)
- Chemicals & Petrochemicals — Reactor Agitators, Process Pump Motors, Compressor Motors and more. — With its own ROI calculator (/industries/chemicals/)
- Cement & Mining — Ball Mill Drives, Kiln Drives, Conveyor Motors and more. — With its own ROI calculator (/industries/cement-mining/)
- Water & Wastewater — Submersible Pumps, Aerator Drives, Sludge Pumps and more. — With its own ROI calculator (/industries/water-wastewater/)
```

### Listing: /resources/

`904f3f03387f8de7` · listing · /resources/ · 125 words · ~252 tokens · also on /resources/blogs/

```
Resources: Blogs
- Blog — Why Traditional Motor Maintenance Methods Often Fail to Detect Developing Faults — Discover why traditional motor maintenance methods often miss early-stage faults and how predictive monitoring helps improve motor reliability and reduce downtime. — 9 min read (/resources/blogs/traditional-motor-maintenance-methods/)
- Blog — How to Prevent Critical Motor Failures in Steel Manufacturing Plants — Learn how to prevent critical motor failures in steel manufacturing plants through predictive maintenance, Electrical Signature Analysis and continuous motor health monitoring. — 11 min read (/resources/blogs/prevent-critical-motor-failures-steel-plants/)
- Blog — Motor Current Signature Analysis: A Smarter Way to Detect Electrical Motor Faults — Discover how Motor Current Signature Analysis helps detect developing electric motor faults, improve predictive maintenance and reduce unexpected industrial downtime. — 12 min read (/resources/blogs/motor-current-signature-analysis/)
```

### Listing: /roi-calculator/

`8bd536426f903f40` · listing · /roi-calculator/ · 201 words · ~341 tokens

```
Motor Downtime ROI Calculator by Industry › An ROI Calculator Built for Each Industry
- Oil & Gas ROI Calculator — Estimate the yearly cost of pump and compressor motor failures from the production volume lost and its value. — Your figures, every formula shown (/roi-calculator/oil-gas/)
- Steel & Metals ROI Calculator — Estimate the yearly cost of motor-related stoppages from your production loss per hour and the share of production affected. — Your figures, every formula shown (/roi-calculator/steel-metals/)
- Power & Energy ROI Calculator — Estimate the yearly cost of motor failures from lost generation and repair and replacement costs. — Your figures, every formula shown (/roi-calculator/power-energy/)
- Chemicals & Petrochemicals ROI Calculator — Estimate the yearly cost of motor failures from lost batch production plus restart, cleaning and off-spec costs. — Your figures, every formula shown (/roi-calculator/chemicals/)
- Cement & Mining ROI Calculator — Estimate the yearly cost of kiln and mill stoppages from lost output plus restart fuel and repair costs. — Your figures, every formula shown (/roi-calculator/cement-mining/)
- Water & Wastewater ROI Calculator — Estimate the yearly cost of pump motor failures from emergency repairs and backup pumping or tankering. — Your figures, every formula shown (/roi-calculator/water-wastewater/)
```

### 3 random FAQ chunks (seed 42)

`935750ac5619bdb9` · faq · /resources/blogs/motor-current-signature-analysis/ · 52 words · ~98 tokens

```
Motor Current Signature Analysis: Detect Electrical Motor Faults Early › Frequently Asked Questions (FAQs)
Q: What is Motor Current Signature Analysis?
A: Motor Current Signature Analysis is a condition-monitoring technique that evaluates the electrical current drawn by an operating motor to identify abnormal frequency patterns associated with potential electrical and mechanical faults.
```

`31973bc56534f08f` · faq · /industries/steel-metals/#faq · 55 words · ~78 tokens

```
Motor Monitoring for Steel & Metals Plants › Steel & Metals: Frequently Asked Questions
Q: Does the hardware have to survive the mill environment?
A: No. The CT clamp is installed at the motor control panel, outside the switchgear, not on the motor. The hardware is also rated IP66 and works from -10 to +60°C.
```

`a9e2056de9b3e85c` · faq · /resources/blogs/prevent-critical-motor-failures-steel-plants/ · 50 words · ~93 tokens

```
How to Prevent Critical Motor Failures in Steel Manufacturing Plants › Frequently Asked Questions (FAQs)
Q: Can motor faults be detected without stopping production?
A: Certain online electrical monitoring and diagnostic methods can assess motor operating conditions while equipment is running, subject to the monitoring system, installation and operating requirements.
```

## Monthly report chunk(s)

Every chunk whose text mentions "monthly":

`16a8b0fe016fc948` · faq · /industries/cement-mining/#faq · 45 words · ~72 tokens

```
Kiln, Mill & Conveyor Motor Monitoring for Cement and Mining › Cement & Mining: Frequently Asked Questions
Q: What does the maintenance team receive?
A: Mobile and email alerts with the fault type, severity trend and recommended maintenance window, plus a monthly executive PDF report.
```

`6df53e85d4918e70` · product · /#capabilities · 202 words · ~306 tokens

```
SignaTE | Motor Intelligence for Industrial Operations
## The Platform
### One Platform From Fault Signature to Work Order
#### Faults caught at the electrical source
Electrical Signature Analysis reads fault signatures in the motor's supply current, from the panel. It complements vibration monitoring and covers motors where vibration sensors have limited access.
- Rotor faults
- Bearing degradation
- Winding failures
#### A health score, not just an alarm
Every motor gets a 0 to 100 score that reflects fault severity, rate of decline and criticality.
- Per-motor AI baseline, aware of load and operating conditions
- Degradation trend for every fault
- Fleet view filtered by score, fault and location
#### The right alert, with a maintenance window
Alerts tell your team what is wrong, how fast it is progressing and when to act.
- Mobile app and email alerts
- Fault type, severity trend and recommended window
- Monthly executive PDF report
#### Works with the systems you already use
Motor health data flows into your plant and maintenance systems, so alerts can become work orders.
- DCS, SCADA, PI System, SAP PM and Maximo
- OPC-UA, Modbus TCP and REST/Webhooks
- Embedded 4G, independent of the site network
```

`c1a0b3cd373dd48c` · product · /platform/#platform-capabilities · 167 words · ~287 tokens

```
The SignaTE Platform: ESA Motor Fault Detection & Capabilities
## Capabilities
### Platform and Hardware Capabilities
Specified for the conditions and system demands of heavy industry.
#### Real-Time Dashboard Refreshing Every 10 Seconds
Fleet-wide motor health, filterable by score, fault type, location and criticality.
#### Hardware Rated for Industrial Environments
IP66, -10 to +60°C, EMI-hardened and tested to IEC 61000-4; optional ATEX Zone 2*.
*ATEX Zone 2 certification applies only to the optional hazardous-area hardware configuration, not to every SignaTE hardware configuration.
#### Plant System Integrations via OPC-UA, Modbus TCP and REST/Webhooks
Works with DCS, SCADA, PI System, SAP PM and Maximo; faults can trigger work orders.
#### Mobile App and Email Alerts With Fault Detail
Mobile app and email alerts with fault type, severity trend and maintenance window.
#### Monthly Automated Executive PDF Reports
A monthly report on fleet health, faults, recommended actions and ROI for leadership.
#### Wireless Connectivity via Embedded 4G SIM
Connects independently of the site network; data streams within hours of deployment.
```

`6b99292cbeadae75` · product · /platform/#who-its-for · 95 words · ~167 tokens

```
The SignaTE Platform: ESA Motor Fault Detection & Capabilities
## Who It's For
### Built for the People Responsible for Industrial Motor Reliability
Built for three audiences with different priorities.
Plant Directors & Owners
#### Operational Continuity and Financial Exposure
See every critical motor’s health, with alerts ahead of failure and a monthly summary.
Maintenance Heads
#### Planned Maintenance Within a Tight Schedule
Know which motors need attention now and plan work into existing stops.
Reliability Engineers
#### Accurate Detection, Full Coverage, Clean Integration
ESA fault detection, per-motor baselines and integration with your plant systems.
```

## Dropped text

Visible text in `<main>` that is not in any chunk. (Script, style, SVG and image alt text are not visible text and are not listed.)

### form / filter controls: 3 occurrences, 2 unique

- 2× All industries / Oil & Gas / Steel & Metals / Power & Energy / Chemicals & Petrochemicals / Cement & Mining / Water & Wastewater
- 1× Leave this field empty / Name / Email / Phone / Company / Message / Send Enquiry

### tab labels: 1 occurrences, 1 unique

- 1× Detect / Score / Alert / Integrate

### sentences referring to removed elements: 1 occurrences, 1 unique

- 1× Try the example states.

### marquee strip (decorative): 1 occurrences, 1 unique

- 1× Oil & Gas / Steel & Metals / Power & Energy / Chemicals & Petrochemicals / Cement & Mining / Water & Wastewater / Manufacturing / Pharma & Food / ESA Monitor…

### health-card demo (example states, not facts): 7 occurrences, 7 unique

- 1× 0 Health / Hot strip mill drive: Healthy / No developing fault detected. Monitoring continues. / Healthy / Watch / Act now / Dashboard refresh Every 10 s / A…
- 1× 0 Health / Ball Mill Drives: Healthy / No developing fault detected. Monitoring continues. / Healthy / Watch / Act now / Dashboard refresh Every 10 s / AI ba…
- 1× 0 Health / Reactor Agitators: Healthy / No developing fault detected. Monitoring continues. / Healthy / Watch / Act now / Dashboard refresh Every 10 s / AI b…
- 1× 0 Health / Pipeline Pump Motors: Healthy / No developing fault detected. Monitoring continues. / Healthy / Watch / Act now / Dashboard refresh Every 10 s / A…
- 1× 0 Health / Boiler Feed Pumps: Healthy / No developing fault detected. Monitoring continues. / Healthy / Watch / Act now / Dashboard refresh Every 10 s / AI b…
- 1× 0 Health / Blast Furnace Blower Motors: Healthy / No developing fault detected. Monitoring continues. / Healthy / Watch / Act now / Dashboard refresh Every 1…
- 1× 0 Health / Submersible Pumps: Healthy / No developing fault detected. Monitoring continues. / Healthy / Watch / Act now / Dashboard refresh Every 10 s / AI b…

### buttons / CTA links: 109 occurrences, 21 unique

- 28× Book a Free Motor Health Check
- 13× Calculate Your ROI
- 8× Book a Demo
- 7× Get a Detailed ROI Assessment
- 6× Explore Other Industries
- 6× Oil & Gas
- 6× Steel & Metals
- 6× Power & Energy
- 6× Chemicals & Petrochemicals
- 6× Cement & Mining
- 6× Water & Wastewater
- 2× Request a 90-Day Pilot
- 1× Find Your Industry ROI Calculator
- 1× Validate With a 90-Day Pilot
- 1× Explore SignaTE
- 1× Back to Cement & Mining
- 1× Back to Chemicals & Petrochemicals
- 1× Back to Oil & Gas
- 1× Back to Power & Energy
- 1× Back to Steel & Metals
- 1× Back to Water & Wastewater

### arrow links ("Read More", "All capabilities"): 68 occurrences, 18 unique

- 28× Read More
- 12× Explore
- 6× Explore the platform
- 6× Calculate
- 3× Estimate your downtime cost by industry
- 1× Why conventional maintenance leaves plants exposed
- 1× See the full deployment timeline
- 1× How fault detection works
- 1× All capabilities
- 1× Browse all resources
- 1× Talk to the team
- 1× See all resources
- 1× Cement & Mining: critical motors, failure modes and how SignaTE helps
- 1× Chemicals & Petrochemicals: critical motors, failure modes and how SignaTE helps
- 1× Oil & Gas: critical motors, failure modes and how SignaTE helps
- 1× Power & Energy: critical motors, failure modes and how SignaTE helps
- 1× Steel & Metals: critical motors, failure modes and how SignaTE helps
- 1× Water & Wastewater: critical motors, failure modes and how SignaTE helps

### related / featured resource cards (copies of listing entries): 22 occurrences, 3 unique

- 9× Blog / Why Traditional Motor Maintenance Methods Often Fail to Detect Developing Faults / Discover why traditional motor maintenance methods often miss early…
- 9× Blog / Motor Current Signature Analysis: A Smarter Way to Detect Electrical Motor Faults / Discover how Motor Current Signature Analysis helps detect develop…
- 4× Blog / How to Prevent Critical Motor Failures in Steel Manufacturing Plants / Learn how to prevent critical motor failures in steel manufacturing plants thro…

### breadcrumb: 20 occurrences, 20 unique

- 1× Home / Industries
- 1× Home / Industries / Cement & Mining
- 1× Home / Industries / Chemicals & Petrochemicals
- 1× Home / Industries / Oil & Gas
- 1× Home / Industries / Power & Energy
- 1× Home / Industries / Steel & Metals
- 1× Home / Industries / Water & Wastewater
- 1× Home / Platform
- 1× Home / Resources
- 1× Home / Resources / Blogs
- 1× Home / Resources / Blogs / Motor Current Signature Analysis: A Smarter Way to Detect Electrical Motor Faults
- 1× Home / Resources / Blogs / How to Prevent Critical Motor Failures in Steel Manufacturing Plants
- 1× Home / Resources / Blogs / Why Traditional Motor Maintenance Methods Often Fail to Detect Developing Faults
- 1× Home / ROI Calculator
- 1× Home / ROI Calculator / Cement & Mining
- 1× Home / ROI Calculator / Chemicals & Petrochemicals
- 1× Home / ROI Calculator / Oil & Gas
- 1× Home / ROI Calculator / Power & Energy
- 1× Home / ROI Calculator / Steel & Metals
- 1× Home / ROI Calculator / Water & Wastewater

### score graphic (example value): 1 occurrences, 1 unique

- 1× 75 / Score

### step numbers: 8 occurrences, 8 unique

- 1× 01
- 1× 02
- 1× 03
- 1× 04
- 1× 1
- 1× 2
- 1× 3
- 1× 4

### hidden messages (shown only by JavaScript): 2 occurrences, 2 unique

- 1× No resources match this filter yet.
- 1× No blogs for this industry yet.

### Heading-only pieces (no line of 5+ words: section labels and headings left after FAQs/cards were taken out): 22

- /#faq: FAQs
- /#featured-resources: Resources / Insights on Motor Reliability
- /industries/cement-mining/#resources: Related Resources / Learn More About Cement & Mining Motor Reliability
- /industries/cement-mining/#faq: FAQs
- /industries/chemicals/#resources: Related Resources / Learn More About Chemicals & Petrochemicals Motor Reliability
- /industries/chemicals/#faq: FAQs
- /industries/oil-gas/#resources: Related Resources / Learn More About Oil & Gas Motor Reliability
- /industries/oil-gas/#faq: FAQs
- /industries/power-energy/#resources: Related Resources / Learn More About Power & Energy Motor Reliability
- /industries/power-energy/#faq: FAQs
- /industries/steel-metals/#resources: Related Resources / Learn More About Steel & Metals Motor Reliability
- /industries/steel-metals/#faq: FAQs
- /industries/water-wastewater/#resources: Related Resources / Learn More About Water & Wastewater Motor Reliability
- /industries/water-wastewater/#faq: FAQs
- /resources/: Filter by industry
- /resources/blogs/: Filter by industry
- /resources/blogs/motor-current-signature-analysis/: Frequently Asked Questions (FAQs)
- /resources/blogs/motor-current-signature-analysis/: Related Resources / Keep Reading
- /resources/blogs/prevent-critical-motor-failures-steel-plants/: Frequently Asked Questions (FAQs)
- /resources/blogs/prevent-critical-motor-failures-steel-plants/: Related Resources / Keep Reading
- /resources/blogs/traditional-motor-maintenance-methods/: Frequently Asked Questions (FAQs)
- /resources/blogs/traditional-motor-maintenance-methods/: Related Resources / Keep Reading

### Duplicate chunks merged: 21

Same text on several pages; kept once, the other URLs are in `also_on`.

- 7× ### Know the Health of Your Critical Motors Before They Fail.
- 6× ## How It Works
- 5× ## Installation
- 2× #### See it on your own motors
- 1× - Blog — Why Traditional Motor Maintenance Methods Often Fail to Detect Developing Faults — Discover why traditional …
