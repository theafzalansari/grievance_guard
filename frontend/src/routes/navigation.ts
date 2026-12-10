import type { LucideIcon } from 'lucide-react'
import {
  Building2,
  Clock,
  Cpu,
  FileText,
  Layers,
  LayoutDashboard,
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
    path: '/',
    label: 'Overview',
    description: 'Operational summary across multilingual citizen grievances and system health.',
    icon: LayoutDashboard,
  },
  {
    path: '/grievances',
    label: 'Grievances',
    description: 'Structured complaint queue across Marathi, Hindi, and English submissions.',
    icon: FileText,
  },
  {
    path: '/intake',
    label: 'Citizen Intake',
    description: 'Multilingual text and voice complaint submission workspace.',
    icon: MessageSquarePlus,
  },
  {
    path: '/departments',
    label: 'Departments',
    description: 'Municipal and administrative department routing directories.',
    icon: Building2,
  },
  {
    path: '/clusters',
    label: 'Incident Clusters',
    description: 'Similar historical cases and recurring locality clusters.',
    icon: Layers,
  },
  {
    path: '/sla',
    label: 'SLA Monitoring',
    description: 'Resolution window tracking and escalation thresholds.',
    icon: Clock,
  },
  {
    path: '/ai-operations',
    label: 'AI Operations',
    description: 'Classification suggestions, RAG retrieval, and policy rule evaluation.',
    icon: Cpu,
  },
  {
    path: '/audit-logs',
    label: 'Audit Logs',
    description: 'Deterministic policy decisions and officer intervention history.',
    icon: ScrollText,
  },
] as const

export const SETTINGS_NAV_ITEM: NavItem = {
  path: '/settings',
  label: 'Settings',
  description: 'Workspace preferences, language defaults, and service configuration.',
  icon: Settings,
}

export function findNavItemByPath(pathname: string): NavItem {
  const allItems = [...PRIMARY_NAV_ITEMS, SETTINGS_NAV_ITEM]
  return (
    allItems.find((item) => item.path === pathname) ?? {
      path: pathname,
      label: 'GrievanceGuard',
      description: 'Multilingual AI grievance redressal platform.',
      icon: LayoutDashboard,
    }
  )
}
