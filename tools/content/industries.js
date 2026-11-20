// Industry page content. Edit here, then run: node tools/build-pages.js
// Keep claims within what the SignaTE website states. Scenarios are illustrative and labelled as such.
module.exports = [
  {
    slug: 'oil-gas',
    roiLede: 'Estimate the yearly cost of pump and compressor motor failures from the production volume lost and its value.',
    name: 'Oil & Gas',
    title: 'Pump & Compressor Motor Monitoring for Oil & Gas | SignaTE',
    description: 'Monitor pipeline pumps, gas compressors and injection motors in hazardous areas from the motor control panel. ESA fault detection with an oil and gas ROI calculator.',
    image: 'Hero-image.webp',
    imageAlt: 'Electric motor monitored by a SignaTE sensor in a process plant with overhead pipework',
    h1: 'Monitor Hazardous-Area Motors Without Entering the Zone',
    lede: 'Pumps and compressors in classified areas are hard to inspect and costly to lose. SignaTE monitors them from the motor control panel, with nothing mounted on the motor.',
    assetsLede: 'These assets keep product moving, and many sit in areas where manual inspection is restricted.',
    assets: [
      ['Pipeline Pump Motors', 'Mainline and booster pumps where a trip interrupts throughput along the line.'],
      ['Gas Compressor Drives', 'Electric-driven compression that sets the capacity of the whole facility.'],
      ['LNG Train Compressor Motors', 'Very high-value drives where an unplanned stop affects a full train.'],
      ['Water Injection Pump Motors', 'Reservoir pressure support that is costly to interrupt.']
    ],
    faults: [
      ['Bearing degradation', 'Long continuous runs and process-driven load cycling wear bearings over time.'],
      ['Rotor faults', 'High-inertia compressor starts stress rotor bars and end rings.'],
      ['Winding insulation failure', 'Moisture, heat and voltage stress degrade insulation in remote installations.'],
      ['Mechanical faults', 'Coupling misalignment and pump-side issues such as cavitation load the motor unevenly.'],
      ['Phase imbalance', 'Weak or remote supplies can feed motors with unbalanced voltage.']
    ],
    helpLede: 'Measuring at the panel means motors in classified areas can be covered without sensor work in the zone.',
    scenario: {
      title: 'A booster pump motor flagged ahead of a planned outage',
      steps: [
        ['Detection', 'A pipeline booster pump motor shows a bearing-related signature. Its health score drops into the Watch band.'],
        ['Weeks 1 to 3', 'The degradation curve steepens. An alert reaches the maintenance planner with the fault type and recommended window.'],
        ['Planned work', 'The bearing replacement is scheduled for the next planned pigging outage, with the standby pump covering.'],
        ['Outcome', 'The pump is repaired in a planned window instead of tripping during peak throughput.']
      ]
    },
    faqs: [
      ['Is SignaTE suitable for hazardous areas?', 'Yes. The CT clamp is fitted at the motor control panel, so nothing is installed on the motor in the classified area. An ATEX Zone 2* hardware configuration is also available as an option. *ATEX Zone 2 certification applies only to the optional hazardous-area hardware configuration, not to every SignaTE hardware configuration.'],
      ['Do remote sites need network access?', 'No. The edge device connects through its own embedded 4G SIM, so it does not depend on a site network connection.'],
      ['Can alerts flow into our maintenance system?', 'Yes. SignaTE integrates with DCS, SCADA, PI System, SAP PM and Maximo via OPC-UA, Modbus TCP and REST/Webhooks, so alerts can create work orders.'],
      ['How quickly do we see results?', 'Motors appear on the dashboard within hours. The first full health report follows within 7 days, once each motor\'s baseline is built.']
    ],
    related: ['esa-vs-vibration-monitoring', 'predictive-maintenance-without-shutdown', 'critical-motor-failure-risk']
  },
  {
    slug: 'steel-metals',
    roiLede: 'Estimate the yearly cost of motor-related stoppages from your production loss per hour and the share of production affected.',
    name: 'Steel & Metals',
    title: 'Motor Monitoring for Steel & Metals Plants | SignaTE',
    description: 'Detect rotor, bearing and winding faults in blast furnace blowers, rolling mill drives and caster motors before they stop production. Non-intrusive ESA monitoring with a steel-specific ROI calculator.',
    image: 'industry-steel-plant.webp',
    imageAlt: 'Steel plant rolling mill with a hot billet and heavy motor-driven equipment',
    h1: 'Keep Every Critical Drive in Your Steel Plant Running',
    lede: 'A failed mill drive or blower motor can halt an entire line. SignaTE reads the electrical signature of each critical motor from the panel and flags developing faults weeks before they stop production.',
    assetsLede: 'Continuous heavy load, heat and scale make these motors the most consequential to lose.',
    assets: [
      ['Blast Furnace Blower Motors', 'Large, continuous-duty motors where an unplanned stop affects hot metal production.'],
      ['Hot Strip Mill Drives', 'High-power, frequently reversing drives under heavy shock load.'],
      ['Caster Withdrawal Motors', 'An unplanned stop mid-cast risks a breakout and a long recovery.'],
      ['Rod & Rolling Mill Motors', 'Stand and auxiliary drives on rod and rolling mills, running under heavy, varying load.'],
      ['EAF Auxiliary Motors', 'Cooling-water pumps and fume-extraction fans that the furnace cannot run without.'],
      ['Cooling Water Pumps', 'Process cooling across furnaces, casters and mills, often running 24/7.']
    ],
    faults: [
      ['Rotor bar degradation', 'Frequent starts and shock loads on mill drives stress rotor bars until they crack.'],
      ['Bearing wear', 'Heat, scale and water ingress shorten bearing life on mill-side equipment.'],
      ['Winding insulation breakdown', 'High ambient temperature and drive switching age insulation faster.'],
      ['Mechanical faults', 'Misalignment and looseness in roll and gearbox drivetrains under impact load.'],
      ['Phase imbalance', 'Supply disturbances from arc furnaces and large drives on the same network.']
    ],
    helpLede: 'SignaTE monitors from the motor control panel, away from the heat and dust of the mill floor.',
    scenario: {
      title: 'A mill drive caught between roll changes',
      steps: [
        ['Week 1', 'A hot strip mill drive motor shows an emerging rotor-bar signature. Its health score moves from 91 to 84.'],
        ['Weeks 2 to 4', 'The trend continues steadily. The reliability engineer reviews the degradation curve and the recommended window.'],
        ['Planned stop', 'Rotor inspection and repair are scheduled into the next planned roll change, with parts staged in advance.'],
        ['Outcome', 'The repair happens in planned downtime instead of an in-campaign failure that would stop the line.']
      ]
    },
    faqs: [
      ['Can SignaTE monitor VFD-driven mill drives?', 'Yes. Each motor gets its own AI baseline over 7 days of real production, which accounts for load profile and VFD harmonics. That way normal drive behaviour isn\'t flagged as a fault.'],
      ['Does the hardware have to survive the mill environment?', 'No. The CT clamp is installed at the motor control panel, outside the switchgear, not on the motor. The hardware is also rated IP66 and works from −10 to +60 °C.'],
      ['Will installation interrupt production?', 'No. SignaTE connects at the motor control panel rather than on individual motors, so there is no motor shutdown and no hot work on the motor. Up to 5 motors are connected in under 2 hours on a live plant.'],
      ['Does it replace our vibration programme?', 'No, it complements it. ESA reads the electrical signature of a developing fault and extends coverage to motors where vibration sensors have limited access. Most plants keep their vibration programme alongside SignaTE.']
    ],
    related: ['hidden-cost-unplanned-downtime-steel', 'hidden-cost-motor-downtime-steel', 'motor-failure-warning-signs']
  },
  {
    slug: 'power-energy',
    roiLede: 'Estimate the yearly cost of motor failures from lost generation and repair and replacement costs.',
    name: 'Power & Energy',
    title: 'Thermal Power & Wind Energy Motor Monitoring | SignaTE',
    description: 'Protect generation availability by monitoring boiler feed pumps, draft fans and cooling water pumps in thermal plants, and wind turbine generators. Electrical signature fault detection with a power and energy ROI calculator.',
    image: 'ct-clamp-installation.webp',
    imageAlt: 'Field engineer fitting a SignaTE CT clamp in a motor control panel, with steps from installation to day-7 health report',
    h1: 'Protect Generation Availability From Auxiliary Motor Failures',
    lede: 'When a boiler feed pump or draft fan motor fails, output drops with it. SignaTE tracks the health of critical assets in thermal plants and wind turbine generators continuously, so problems are fixed before they force a derate.',
    assetsLede: 'The assets that directly limit how much a unit or wind turbine can generate.',
    assetGroups: [
      ['Thermal Power', [
        ['Boiler Feed Pumps', 'Among the largest auxiliary drives. Losing one can force a derate.'],
        ['Forced Draft Fans', 'Combustion air supply, sized to the unit\'s full load.'],
        ['Induced Draft Fans', 'Flue gas extraction under heavy, dusty duty.'],
        ['Cooling Water Pumps', 'Condenser cooling that sets vacuum and efficiency.'],
        ['Coal Mill Drives', 'Fuel preparation motors under abrasive load.'],
        ['Generator Excitation', 'The excitation system that keeps the generator on line and in voltage control.']
      ]],
      ['Wind Energy', [
        ['Wind Turbine Generators', 'Generators in the nacelle, where access is limited and downtime means lost generation.']
      ]]
    ],
    faults: [
      ['Bearing degradation', 'High-speed, continuous-duty fans and pumps wear bearings steadily.'],
      ['Rotor faults', 'Large-inertia fan starts stress rotor bars.'],
      ['Winding insulation failure', 'Thermal cycling with load-following operation ages insulation.'],
      ['Mechanical faults', 'Fan imbalance from ash build-up, plus coupling misalignment.'],
      ['Phase imbalance', 'Auxiliary supply issues that overheat motors.']
    ],
    helpLede: 'Health trends tell your team which auxiliaries can run to the next outage and which need attention sooner.',
    scenario: {
      title: 'An ID fan motor repaired in a planned outage',
      steps: [
        ['Detection', 'An induced draft fan motor shows a bearing-related signature. Its health score drifts from 88 toward the Watch band.'],
        ['Tracking', 'The degradation rate shows the motor can safely reach the planned outage two months away, under watch.'],
        ['Planning', 'The bearing replacement is added to the outage scope and parts are ordered early.'],
        ['Outcome', 'The unit avoids a forced derate, and the outage scope is set by data instead of assumptions.']
      ]
    },
    faqs: [
      ['Which generator applications does SignaTE cover?', 'In power and energy, the confirmed generator applications are generator excitation in thermal plants and wind turbine generators, alongside the motor-driven auxiliaries: pumps, fans and mills. Ask the team about any specific asset.'],
      ['Can it help plan outage scope?', 'Yes. Health scores, degradation curves and recommended maintenance windows show which motors to include in an outage and which can safely run on.'],
      ['Will data reach our plant historian?', 'Yes. SignaTE integrates with PI System, DCS and SCADA via OPC-UA, Modbus TCP and REST/Webhooks.'],
      ['Does it need a unit outage to install?', 'No. SignaTE connects at the motor control panel rather than on the equipment itself, so no unit outage or motor shutdown is required.']
    ],
    related: ['motor-health-scores-maintenance-decisions', 'business-case-motor-intelligence', 'industrial-motor-reliability-benchmark']
  },
  {
    slug: 'chemicals',
    roiLede: 'Estimate the yearly cost of motor failures from lost batch production plus restart, cleaning and off-spec costs.',
    name: 'Chemicals & Petrochemicals',
    title: 'Motor Health Monitoring for Chemical Plants | SignaTE',
    description: 'Early warning for reactor agitators, process pumps, compressors and cooling tower fans in continuous and batch chemical plants. ESA monitoring with a chemicals ROI calculator.',
    image: 'fault-detection-esa.webp',
    imageAlt: 'Industrial motor with rotor, bearing and winding fault signatures and a falling health score trend',
    h1: 'Protect Batches and Continuous Runs From Motor Failure',
    lede: 'One failed agitator or feed pump can spoil a batch or force a process shutdown. SignaTE gives your team enough warning to plan the stop on your terms.',
    assetsLede: 'These motors decide whether a batch completes and whether a continuous unit stays on line.',
    assets: [
      ['Reactor Agitators', 'Losing mixing mid-batch can mean off-spec product or a safety review.'],
      ['Process Pump Motors', 'Feed, transfer and circulation pumps throughout the unit.'],
      ['Compressor Motors', 'Process gas and instrument air compression.'],
      ['Cooling Tower Fans', 'Heat rejection that limits plant throughput when lost.']
    ],
    faults: [
      ['Bearing degradation', 'Corrosive atmospheres and washdown shorten bearing life.'],
      ['Winding insulation failure', 'Chemical exposure, moisture and heat attack insulation systems.'],
      ['Rotor faults', 'Viscosity changes during a batch put cyclic load on agitator rotors.'],
      ['Mechanical faults', 'Agitator shaft and gearbox misalignment, and impeller imbalance.'],
      ['Phase imbalance', 'Supply issues that overheat motors gradually.']
    ],
    helpLede: 'Advance notice turns an emergency shutdown into a planned stop between batches or runs.',
    scenario: {
      title: 'An agitator motor serviced between batches',
      steps: [
        ['Detection', 'A reactor agitator motor shows a winding-related signature and its health score enters the Watch band.'],
        ['Tracking', 'Over the following weeks the trend is tracked against load, and the planner sees the recommended maintenance window.'],
        ['Planning', 'The motor change is scheduled for the gap between two batches, with a spare prepared in advance.'],
        ['Outcome', 'The batch in progress completes, and the repair avoids a mid-batch failure and the restart and cleaning that would follow.']
      ]
    },
    faqs: [
      ['Does SignaTE work on batch processes with changing load?', 'Yes. The per-motor baseline separates operating states, so normal load changes during a batch don\'t trigger steady-state alerts.'],
      ['Do we need access to the motor?', 'No. Measurement is taken at the motor control panel. That suits enclosed, corrosive or hard-to-reach equipment.'],
      ['Can it support our planned shutdown schedule?', 'Yes. Health scores and degradation trends show which motors need attention at the next planned stop and which can safely run on.'],
      ['How do we start?', 'Book a Free Motor Health Check. It covers up to 5 critical motors, with no motor shutdown and no cost, and you receive your first full motor health report within 7 days.']
    ],
    related: ['predictive-vs-preventive-maintenance', 'predictive-maintenance-without-shutdown', 'motor-health-scores-maintenance-decisions']
  },
  {
    slug: 'cement-mining',
    roiLede: 'Estimate the yearly cost of kiln and mill stoppages from lost output plus restart fuel and repair costs.',
    name: 'Cement & Mining',
    title: 'Kiln, Mill & Conveyor Motor Monitoring for Cement and Mining | SignaTE',
    description: 'Continuous health monitoring for ball mill drives, kiln drives, crushers and conveyors in dusty, high-temperature sites. ESA fault detection with a cement and mining ROI calculator.',
    image: 'health-check-report.webp',
    imageAlt: 'Engineer holding a motor health report beside an industrial motor control panel',
    h1: 'See Motor Faults Through the Dust and Heat',
    lede: 'Dust and heat make kilns, mills and crushers hard to inspect, and vibration sensors are hard to keep reliable there. SignaTE monitors these motors from the panel, whatever the conditions on the floor.',
    assetsLede: 'Motors in harsh environments where one stop can idle the whole process.',
    assets: [
      ['Ball Mill Drives', 'High-power grinding drives that run for long continuous campaigns.'],
      ['Kiln Drives', 'An unplanned kiln stop means a long, costly restart.'],
      ['Conveyor Motors', 'Long conveyor runs where one motor can stop the material flow.'],
      ['Crusher Drives', 'Severe shock loading at the start of the process.']
    ],
    faults: [
      ['Bearing degradation', 'Abrasive dust gets past seals and wears bearings quickly.'],
      ['Rotor faults', 'Heavy starts on loaded mills and crushers stress rotor bars.'],
      ['Winding insulation failure', 'Dust build-up blocks cooling, so windings run hot.'],
      ['Mechanical faults', 'Girth gear, coupling and conveyor drive misalignment under shock load.'],
      ['Phase imbalance', 'Long cable runs and remote supplies on mine sites.']
    ],
    helpLede: 'Panel-based measurement keeps working where dust and heat make on-motor sensors unreliable.',
    scenario: {
      title: 'A ball mill drive repaired before the campaign ends badly',
      steps: [
        ['Detection', 'A ball mill drive motor shows a rotor-related signature and its health score starts to fall.'],
        ['Tracking', 'Weekly trends show the rate of decline. The reliability engineer confirms that the motor can reach the planned stop.'],
        ['Planning', 'The repair is aligned with the next scheduled liner change, so the mill stops only once.'],
        ['Outcome', 'The grinding circuit avoids an unplanned stop and the kiln feed stays stable.']
      ]
    },
    faqs: [
      ['Does dust affect the measurement?', 'No. The CT clamp sits at the motor control panel, usually in an electrical room, so dust on the motor doesn\'t affect it.'],
      ['Can it cover remote conveyors and crushers?', 'Yes. The edge device connects through its embedded 4G SIM and needs no site network, which suits remote or spread-out equipment.'],
      ['How many motors can we start with?', 'The Free Motor Health Check covers up to 5 critical motors. The 90-Day Pilot can cover a larger set.'],
      ['What does the maintenance team receive?', 'Mobile and email alerts with the fault type, severity trend and recommended maintenance window, plus a monthly executive PDF report.']
    ],
    related: ['prioritize-critical-motors', 'motor-monitoring-implementation-guide', 'downtime-cost-benchmark']
  },
  {
    slug: 'water-wastewater',
    roiLede: 'Estimate the yearly cost of pump motor failures from emergency repairs and backup pumping or tankering.',
    name: 'Water & Wastewater',
    title: 'Submersible Pump Motor Monitoring for Water & Wastewater | SignaTE',
    description: 'Monitor submersible pumps, aerators, sludge pumps and high-lift stations from the control panel, with no access to the motor. ESA fault detection with a water utility ROI calculator.',
    image: 'industry-submersible-pump.webp',
    imageAlt: 'Vertical pump motors at a water treatment plant beside the aeration basins',
    h1: 'Monitor Pumps You Cannot See, Before Service Stops',
    lede: 'Submersible and remote pump motors are some of the hardest assets to monitor. SignaTE reads their health from the control panel, without lifting the pump or visiting the site.',
    assetsLede: 'The motors that keep water moving and treatment running, often underwater or far from site staff.',
    assets: [
      ['Submersible Pumps', 'Fully immersed motors where on-motor sensors are impractical.'],
      ['Aerator Drives', 'Blowers and surface aerators that keep biological treatment working.'],
      ['Sludge Pumps', 'Heavy, abrasive duty that wears motors and pumps.'],
      ['High-Lift Stations', 'Distribution pumping where a failure affects supply pressure across the network.']
    ],
    faults: [
      ['Winding insulation failure', 'Moisture ingress through seals is a common risk for submersible motors.'],
      ['Bearing degradation', 'Continuous duty and abrasive solids wear bearings.'],
      ['Rotor faults', 'Frequent starts and stops on level-controlled pumps stress rotors.'],
      ['Mechanical faults', 'Impeller wear, blockage and ragging load the motor unevenly.'],
      ['Phase imbalance', 'Remote pumping stations on weak supplies.']
    ],
    helpLede: 'Panel measurement covers immersed and remote motors without lifting a pump or sending a crew.',
    scenario: {
      title: 'A submersible pump replaced on schedule, not in an emergency',
      steps: [
        ['Detection', 'A submersible lift pump shows a winding-related signature and its health score enters the Watch band.'],
        ['Tracking', 'The trend is tracked remotely through the dashboard, with no site visit needed.'],
        ['Planning', 'Pump replacement is booked for a low-demand period, with the duty and standby arrangement adjusted.'],
        ['Outcome', 'Emergency lifting, overflow risk and backup tankering are avoided.']
      ]
    },
    faqs: [
      ['Can SignaTE really monitor submersible pumps?', 'Yes. The measurement is taken from the motor\'s electrical supply at the control panel, so no access to the immersed motor is needed.'],
      ['Do remote pumping stations need IT infrastructure?', 'No. The edge device uses its own embedded 4G connection.'],
      ['Can we see all stations in one place?', 'Yes. The fleet dashboard shows every monitored motor across all sites, filtered by health score, fault type, location and criticality.'],
      ['Does it work alongside our SCADA?', 'Yes. SignaTE integrates with SCADA via OPC-UA, Modbus TCP and REST/Webhooks.']
    ],
    related: ['motor-failure-warning-signs', 'prioritize-critical-motors', 'electrical-signature-analysis-technical-guide']
  }
];
