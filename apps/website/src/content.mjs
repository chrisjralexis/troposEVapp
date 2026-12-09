// Tropos Systems corporate website: CONTENT (C.9.0.14). Every capability carries an honest status:
//   live      — working software in Tropos today (tested; not yet operated for customers)
//   demo      — shown in the demonstration with synthetic or simulated data
//   verify    — built, but the external system (vendor, provider) has not been verified with real equipment or accounts
//   planned   — on the roadmap, not built
// Rules: no testimonials, customers, partners, endorsements, deployments or prices; nothing presented as operational
// that is not. "Tropos Systems" is a working name, subject to trademark clearance.
export const STATUS = {
  live: { label: 'Working software', note: 'Built and tested in Tropos today; not yet operated for customers.' },
  demo: { label: 'Demonstration', note: 'Shown with synthetic or simulated data.' },
  verify: { label: 'Awaiting external verification', note: 'Built, but not yet verified with real equipment or provider accounts.' },
  planned: { label: 'Planned', note: 'On the roadmap; not built.' },
};

export const SITE = {
  name: 'Tropos Systems',
  tagline: 'Energy and mobility intelligence, built in Grenada for the Caribbean.',
  description: 'Tropos Systems is an integrated platform for renewable energy assets, EV charging and fleets, and energy-transition data, developed in Grenada by REAP for Caribbean and small-island markets.',
  operator: 'Developed by REAP (Renewable Energy Asset Performance Ltd.), Grenada.',
  nameNote: '“Tropos Systems” is a working name, subject to trademark clearance.',
};

export const PAGES = [
  {
    slug: 'index', nav: 'Home', title: 'Energy and mobility intelligence for small-island markets',
    lede: 'One platform for solar and battery assets, EV charging networks and fleets, drivers, and institutional energy-transition data. Designed for Grenada first, then the Eastern Caribbean and other small-island markets.',
    sections: [
      { h: 'One ecosystem, five products', cards: [
        { h: 'Tropos Energy', p: 'Monitoring, performance analytics, maintenance and client reporting for solar and battery assets.', link: 'energy.html' },
        { h: 'Tropos Operations', p: 'Charging network, tariff, fleet and support operations for organisations.', link: 'operations.html' },
        { h: 'Tropos Driver', p: 'Finding chargers, charging, payments and receipts for EV drivers.', link: 'driver.html' },
        { h: 'Tropos Transition', p: 'Energy-transition data, review and governed publication for institutions.', link: 'transition.html' },
        { h: 'Tropos Intelligence', p: 'Explanations of calculated results, with cost and governance controls.', link: 'intelligence.html' },
      ] },
      { h: 'Built on honest data', p: [
        'Every figure in Tropos says where it came from: measured, reported, calculated, estimated or simulated. Missing data is shown as missing, never as zero.',
        'Tropos is in pilot preparation. It has not yet been operated for customers, and no customer, partner or institution is named on this site.',
      ] },
    ],
  },
  {
    slug: 'about', nav: 'About', title: 'About Tropos Systems',
    lede: 'Tropos is developed in Grenada by REAP, a renewable energy engineering company, to serve energy and mobility needs that large off-the-shelf platforms rarely fit: small grids, mixed equipment, island logistics and institutional reporting.',
    sections: [
      { h: 'Why Tropos', p: [
        'Small-island energy systems combine utility-scale and rooftop solar, batteries, a growing number of electric vehicles and public institutions that must report on national commitments. The data sits in different vendor portals and spreadsheets.',
        'Tropos brings these together on one secure platform, with each organisation\'s data kept separate and shared only with consent.',
      ] },
      { h: 'Where it stands', items: [
        ['live', 'Core platform: organisations, roles, row-level data isolation, audit trail, invitations, background processing'],
        ['live', 'Energy, Operations, Driver (web) and Transition applications'],
        ['verify', 'Connections to inverter portals, chargers, payment providers and identity providers'],
        ['planned', 'Customer pilots, native mobile app store releases'],
      ] },
    ],
  },
  {
    slug: 'energy', nav: 'Energy', title: 'Tropos Energy',
    lede: 'Asset management for solar and battery systems: from a single rooftop to a utility-scale plant, for asset owners and for engineering and O&M companies.',
    sections: [
      { h: 'Capabilities', items: [
        ['live', 'Portfolio overview with generation, availability, alarms and status against expected yield'],
        ['live', 'Performance indicators with documented methods (specific yield, performance ratio where irradiance is measured, self-consumption, availability, losses, avoided emissions)'],
        ['live', 'Alarms, work orders with an enforced lifecycle, preventive maintenance, inspections and documents'],
        ['live', 'Client reports with sign-off, and manufacturer-independent CSV data import'],
        ['verify', 'Huawei FusionSolar and SolarEdge connections (read-only; awaiting pilot accounts)'],
        ['planned', 'Further inverter brands, forecasting and anomaly detection'],
      ] },
      { h: 'What makes it different', p: ['Planned facilities are kept distinct from operating ones, and an indicator derived from estimated or simulated inputs is labelled as such. Tropos monitors; it does not control inverters, batteries or chargers.'] },
    ],
  },
  {
    slug: 'operations', nav: 'Operations', title: 'Tropos Operations',
    lede: 'For organisations that run EV charging sites and fleets: network status, sessions, tariffs, payments, disputes, vehicles and support in one place.',
    sections: [
      { h: 'Capabilities', items: [
        ['live', 'Organisation onboarding, roles, invitations and subscriptions'],
        ['live', 'Versioned tariffs (sessions keep the tariff that priced them), receipts, refunds and disputes'],
        ['live', 'Fleet vehicles, assignments, readiness and charging costs; support cases with assignment and history'],
        ['demo', 'Chargers and charging sessions run on a simulator in the demonstration'],
        ['verify', 'OCPP chargers through CitrineOS, card payments and vehicle telematics'],
      ] },
    ],
  },
  {
    slug: 'driver', nav: 'Driver', title: 'Tropos Driver',
    lede: 'For EV drivers: find a charger, check compatibility and price, start and follow a session, and keep receipts.',
    sections: [
      { h: 'Capabilities', items: [
        ['live', 'Charger map with status freshness, connector compatibility and prices'],
        ['live', 'Charging journey with interruption handling, receipts and history; vehicles and wallet'],
        ['demo', 'Charging and payments are simulated in the demonstration'],
        ['planned', 'iOS and Android store releases (native builds prepared, not yet device-tested)'],
      ] },
    ],
  },
  {
    slug: 'transition', nav: 'Transition', title: 'Tropos Transition',
    lede: 'For ministries, regulators, statistical offices and regional institutions: energy-transition data with validation, review, approval and governed publication.',
    sections: [
      { h: 'Capabilities', items: [
        ['live', 'Data submission with validation; review, approval and publication by different people'],
        ['live', 'Energy-transition indicators with documented methods, coverage and uncertainty; NDC tracking'],
        ['live', 'Regional comparison that states when data are not comparable; licensed public data with attribution'],
        ['demo', 'Demonstration jurisdictions use synthetic data'],
        ['planned', 'Institutional pilots under formal agreement'],
      ] },
      { h: 'Safeguards', p: ['Commercial data is never shared with government without consent, an approved methodology and statistical disclosure controls. Tropos does not publish official statistics on anyone\'s behalf.'] },
    ],
  },
  {
    slug: 'intelligence', nav: 'Intelligence', title: 'Tropos Intelligence',
    lede: 'Assistance that explains the results Tropos has already calculated: citing the figures it uses, marking inferences as hypotheses, and never acting on equipment, money or official records.',
    sections: [
      { h: 'Capabilities', items: [
        ['live', 'A provider-independent gateway with budgets, alerts, an emergency switch and metadata-only usage records'],
        ['demo', 'Energy Copilot explanations, shown with a built-in test model'],
        ['verify', 'External AI providers: off until approved; no customer data is sent to them'],
        ['planned', 'Solar forecasting, anomaly detection and inspection analytics, built on engineering and statistical baselines first'],
      ] },
    ],
  },
  {
    slug: 'enterprise', nav: 'Enterprise', title: 'For companies',
    lede: 'Solar asset owners, engineering and O&M companies, charge point operators, fleets and property owners who host chargers.',
    sections: [
      { h: 'How organisations use Tropos', p: [
        'Each organisation has its own space, roles and data. Products can be combined: a property with solar and EV chargers can see generation and charging together, within its own account.',
        'Tropos can be used for your own assets or to deliver services to your clients, with client reports and controlled access.',
      ] },
    ],
  },
  {
    slug: 'institutions', nav: 'Institutions', title: 'For institutions',
    lede: 'Ministries, regulators, statistical offices, utilities and regional bodies that need reliable energy-transition information.',
    sections: [
      { h: 'Working with institutions', p: [
        'Each jurisdiction is configured with its own agencies, roles and electricity systems. Submissions, reviews and publications are recorded with who did what and when.',
        'Any pilot follows a written agreement, the institution\'s own approval and publication rules, and a data-protection review.',
      ] },
    ],
  },
  {
    slug: 'pilot', nav: 'Pilot programme', title: 'Pilot programme',
    lede: 'Tropos is preparing its first pilots. A pilot is a structured, time-limited evaluation with clear acceptance criteria.',
    sections: [
      { h: 'What a pilot involves', items: [
        ['planned', 'Energy: read-only monitoring of an authorised installation, a 14-day parallel run against the vendor portal, historical backfill and monthly reports'],
        ['planned', 'Operations: one OCPP charger in a controlled commissioning test with a payment sandbox'],
        ['planned', 'Institutions: a defined dataset under a written agreement, with review and approval by the institution'],
      ] },
      { h: 'Conditions', p: ['Pilots start only with written consent from the data owner, agreed acceptance criteria and the required approvals. Nothing is connected to live equipment or payments without an authorised test plan.'] },
    ],
  },
  {
    slug: 'contact', nav: 'Contact', title: 'Contact and demonstrations',
    lede: 'Enquiries are not open yet. Contact details and a demonstration request form will be published once privacy and delivery arrangements are approved.',
    sections: [
      { h: 'Sign in', p: ['Product sign-in links appear here when the products are available to customers.'], signin: true },
    ],
  },
  {
    // C.9.1.5: linked from the footer, not the main navigation. Accurate for this static site only; the products have
    // their own privacy notice (Driver: tropos-privacy-2026-11-draft), and counsel approves both before publication.
    slug: 'privacy', nav: 'Privacy', footer: true, title: 'Privacy',
    lede: 'This website collects no personal information through cookies, scripts or forms.',
    sections: [
      { h: 'This website', p: [
        'This website sets no cookies, runs no scripts, has no forms and contacts no other website when you read it.',
        'The organisation hosting it may keep standard server logs (such as the address that requested a page and the time) to keep the service secure. Those logs are not used to identify or profile visitors.',
      ] },
      { h: 'The Tropos products', p: [
        'The Tropos applications are separate from this website and have their own privacy notice, shown before an account is used.',
        'This statement is a draft and will be reviewed by counsel before the website is published.',
      ] },
    ],
  },
];
