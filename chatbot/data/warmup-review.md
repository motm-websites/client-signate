# Chip warm-up review

Written by the chat API after every warm-up (server start or re-index). Check each answer below; a chip marked FAIL
shows visitors what is under "Visitors see" (for a question chip: the reply the pipeline gave instead).

- When: 2026-12-16T05:53:42.826Z (start), took 0.0 s
- Index built: 2026-12-12T18:05:18.917Z, 191 chunks; answer model qwen3.5:0.8b
- Result: 4 of 4 chips passed

## PASS: Explore Motor Monitoring

- Kind: verbatim chunk text (the definition chunk), link `/platform/`, no model
- Outcome: `chip:chunk`, 0.0 s
- Sources: `/#faq`

Visitors see:

> SignaTE continuously monitors industrial electric motors. It detects rotor faults, bearing degradation and winding failures from the motor's electrical signature, and gives every motor a 0 to 100 health score. A CT clamp at the motor control panel monitors each motor, with nothing mounted on the motor body. SignaTE reads the electrical signature of every critical motor and flags rotor, bearing and winding faults weeks before they cause unplanned downtime. SignaTE is a product of Tata Elxsi. Continuous motor monitoring using Electrical Signature Analysis (ESA/MCSA), edge computing and AI.
>
> - The SignaTE Platform (/platform/)

## PASS: Calculate Downtime Risk

- Kind: server-written reply (texts.json `roiIntro`, links from the listing at `/roi-calculator/`), no model
- Outcome: `chip:reply`, 0.0 s
- Sources: `/roi-calculator/`

Visitors see:

> There is an ROI calculator built for each industry. Enter your own figures to estimate the yearly cost of motor downtime; every formula is shown.
>
> - Oil & Gas ROI Calculator (/roi-calculator/oil-gas/)
> - Steel & Metals ROI Calculator (/roi-calculator/steel-metals/)
> - Power & Energy ROI Calculator (/roi-calculator/power-energy/)
> - Chemicals & Petrochemicals ROI Calculator (/roi-calculator/chemicals/)
> - Cement & Mining ROI Calculator (/roi-calculator/cement-mining/)
> - Water & Wastewater ROI Calculator (/roi-calculator/water-wastewater/)

## PASS: Explore Resources

- Kind: server-written reply (texts.json `resourcesIntro`, links from the listing at `/resources/`), no model
- Outcome: `chip:reply`, 0.0 s
- Sources: `/resources/`

Visitors see:

> These are the blogs published on the SignaTE website:
>
> - Why Traditional Motor Maintenance Methods Often Fail to Detect Developing Faults (/resources/blogs/traditional-motor-maintenance-methods/)
> - How to Prevent Critical Motor Failures in Steel Manufacturing Plants (/resources/blogs/prevent-critical-motor-failures-steel-plants/)
> - Motor Current Signature Analysis: A Smarter Way to Detect Electrical Motor Faults (/resources/blogs/motor-current-signature-analysis/)

## PASS: Book a Free Motor Health Check

- Kind: verbatim chunk text (the FAQ answer to "What do we get from the free health check?"), link `/#free-health-check`, no model
- Outcome: `chip:chunk`, 0.0 s
- Sources: `/#faq`

Visitors see:

> Your first full motor health report, for up to 5 critical motors, within 7 days. It covers health scores, any faults detected, degradation trajectories and recommended maintenance windows, at no cost and with no commitment.
>
> - SignaTE › Free Health Check (/#free-health-check)
