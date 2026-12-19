import type { LucideIcon } from 'lucide-react'
import {
  Building2,
  Clock,
  Cpu,
  FileText,
  Layers,
  LayoutDashboard,
  MapPin,
  MessageSquarePlus,
  ScrollText,
  Settings,
} from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  description: string
  icon: LucideIcon
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  {
    path: '/app/overview',
    label: 'Overview',
    description: 'Operational summary across multilingual citizen grievances and routing queues.',
    icon: LayoutDashboard,
  },
  {
    path: '/app/grievances',
    label: 'Grievances',
    description: 'Structured complaint queue across Marathi, Hindi, and English submissions.',
    icon: FileText,
  },
  {
    path: '/app/intake',
    label: 'Citizen Intake',
    description: 'Multilingual text and voice complaint submission workspace.',
    icon: MessageSquarePlus,
  },
  {
    path: '/app/departments',
    label: 'Departments',
    description: 'Municipal and administrative department routing directories.',
    icon: Building2,
  },
  {
    path: '/app/clusters',
    label: 'Incident Clusters',
    description: 'Similar historical cases and recurring locality clusters.',
    icon: Layers,
  },
  {
    path: '/app/sla',
    label: 'SLA Monitoring',
    description: 'Resolution window tracking and escalation thresholds.',
    icon: Clock,
  },
  {
    path: '/app/ai-operations',
    label: 'AI Operations',
    description: 'Classification suggestions, RAG retrieval, and policy rule evaluation.',
    icon: Cpu,
  },
  {
    path: '/app/audit-logs',
    label: 'Audit Logs',
    description: 'Deterministic policy decisions and officer intervention history.',
    icon: ScrollText,
  },
  {
    path: '/app/gis',
    label: 'GIS / Incident Map',
    description: 'Geographic grievance monitoring and hotspot intelligence (coming soon).',
    icon: MapPin,
  },
] as const

export const SETTINGS_NAV_ITEM: NavItem = {
  path: '/app/settings',
  label: 'Settings',
  description: 'Workspace preferences, language defaults, and backend service health.',
  icon: Settings,
}

export function findNavItemByPath(pathname: string): NavItem {
  const allItems = [...PRIMARY_NAV_ITEMS, SETTINGS_NAV_ITEM]
  return (
    allItems.find((item) => item.path === pathname) ?? {
      path: pathname,
      label: 'Officer Workspace',
      description: 'Multilingual AI civic grievance redressal platform.',
      icon: LayoutDashboard,
    }
  )
}
