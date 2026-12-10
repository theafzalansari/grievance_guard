export interface DemoKpiMetric {
  id: string
  label: string
  value: string
  caption: string
  delta: string
}

export interface DemoGrievanceRow {
  id: string
  summary: string
  language: 'Marathi' | 'Hindi' | 'English'
  channel: 'Text' | 'Voice'
  department: string
  slaRemaining: string
  routingStage: 'Auto-Routed' | 'Officer Review' | 'Policy Hold' | 'Resolved'
  submittedAt: string
}

export interface DemoActivityItem {
  id: string
  title: string
  detail: string
  timestamp: string
  category: string
}

export const DEMO_KPI_METRICS: readonly DemoKpiMetric[] = [
  {
    id: 'total-grievances',
    label: 'Total Grievances',
    value: '1,284',
    caption: 'Marathi · Hindi · English',
    delta: '+18 today (Demo)',
  },
  {
    id: 'pending-review',
    label: 'Pending Review',
    value: '94',
    caption: 'Awaiting officer intervention',
    delta: '12 escalated (Demo)',
  },
  {
    id: 'sla-at-risk',
    label: 'SLA At Risk',
    value: '19',
    caption: 'Under 6h resolution window',
    delta: 'Priority queue (Demo)',
  },
  {
    id: 'resolved',
    label: 'Resolved',
    value: '1,171',
    caption: 'Closed with audit trail',
    delta: '91.2% rate (Demo)',
  },
] as const

export const DEMO_RECENT_GRIEVANCES: readonly DemoGrievanceRow[] = [
  {
    id: 'GG-2026-0148',
    summary: 'पाणीपुरवठा खंडित — प्रभाग १२ मध्ये तीन दिवसांपासून पाणी नाही',
    language: 'Marathi',
    channel: 'Voice',
    department: 'Water Supply',
    slaRemaining: '3h 40m',
    routingStage: 'Officer Review',
    submittedAt: '14 mins ago',
  },
  {
    id: 'GG-2026-0147',
    summary: 'मुख्य सड़क पर स्ट्रीट लाइट पिछले एक सप्ताह से बंद है',
    language: 'Hindi',
    channel: 'Text',
    department: 'Urban Lighting',
    slaRemaining: '18h 15m',
    routingStage: 'Auto-Routed',
    submittedAt: '42 mins ago',
  },
  {
    id: 'GG-2026-0146',
    summary: 'Stormwater drain overflow near Sector 4 primary school',
    language: 'English',
    channel: 'Text',
    department: 'Sanitation & Drainage',
    slaRemaining: '2h 10m',
    routingStage: 'Policy Hold',
    submittedAt: '1 hr ago',
  },
  {
    id: 'GG-2026-0145',
    summary: 'रेशन कार्ड पत्ता दुरुस्ती अर्जावर अद्याप कार्यवाही नाही',
    language: 'Marathi',
    channel: 'Text',
    department: 'Civil Supplies',
    slaRemaining: '22h 00m',
    routingStage: 'Auto-Routed',
    submittedAt: '2 hrs ago',
  },
  {
    id: 'GG-2026-0144',
    summary: 'कचरा संग्रहण वाहन पिछले चार दिनों से कॉलोनी में नहीं आया',
    language: 'Hindi',
    channel: 'Voice',
    department: 'Solid Waste',
    slaRemaining: 'Closed',
    routingStage: 'Resolved',
    submittedAt: '3 hrs ago',
  },
  {
    id: 'GG-2026-0143',
    summary: 'Request for footpath repair outside district hospital gate',
    language: 'English',
    channel: 'Text',
    department: 'Public Works',
    slaRemaining: '11h 30m',
    routingStage: 'Officer Review',
    submittedAt: '5 hrs ago',
  },
] as const

export const DEMO_OPERATIONAL_ACTIVITY: readonly DemoActivityItem[] = [
  {
    id: 'act-1',
    title: 'Deterministic policy check passed',
    detail: 'GG-2026-0147 routed to Urban Lighting queue under Rule POL-104.',
    timestamp: '12 mins ago',
    category: 'Policy Engine (Demo)',
  },
  {
    id: 'act-2',
    title: 'Escalated to Nodal Officer',
    detail: 'GG-2026-0148 flagged for human review due to 72h water outage threshold.',
    timestamp: '14 mins ago',
    category: 'Human-in-the-Loop (Demo)',
  },
  {
    id: 'act-3',
    title: 'Historical precedent cluster matched',
    detail: 'GG-2026-0146 linked to 4 prior Sector 4 drainage incidents.',
    timestamp: '1 hr ago',
    category: 'Cluster Match (Demo)',
  },
  {
    id: 'act-4',
    title: 'Multilingual voice transcript normalized',
    detail: 'Marathi audio intake converted and structured for Ward 12.',
    timestamp: '2 hrs ago',
    category: 'Intake Pipeline (Demo)',
  },
] as const
