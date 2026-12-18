import type { TranslationKey, UiLanguage } from './translations'

const LOCALE_MAP: Record<UiLanguage, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
}

export function formatLocaleDate(value: string | Date, language: UiLanguage): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : ''
  }
  return new Intl.DateTimeFormat(LOCALE_MAP[language], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

export function formatLocaleDateTime(value: string | Date, language: UiLanguage): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : ''
  }
  return new Intl.DateTimeFormat(LOCALE_MAP[language], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatLocaleNumber(value: number, language: UiLanguage): string {
  return new Intl.NumberFormat(LOCALE_MAP[language]).format(value)
}

const STATUS_KEYS: Record<string, TranslationKey> = {
  submitted: 'status.submitted',
  triaged: 'status.triaged',
  in_review: 'status.in_review',
  under_review: 'status.under_review',
  in_progress: 'status.in_progress',
  pending_citizen_confirmation: 'status.pending_citizen_confirmation',
  reopened: 'status.reopened',
  resolved: 'status.resolved',
  closed: 'status.closed',
  escalated: 'status.escalated',
  rejected: 'status.rejected',
}

const PRIORITY_KEYS: Record<string, TranslationKey> = {
  low: 'priority.low',
  medium: 'priority.medium',
  high: 'priority.high',
  critical: 'priority.critical',
  urgent: 'priority.urgent',
}

const SLA_KEYS: Record<string, TranslationKey> = {
  ON_TRACK: 'sla.ON_TRACK',
  AT_RISK: 'sla.AT_RISK',
  BREACHED: 'sla.BREACHED',
  RESOLVED: 'sla.RESOLVED',
}

export function formatStatusLabel(status: string, t: (key: TranslationKey) => string): string {
  const key = STATUS_KEYS[status.toLowerCase()]
  return key ? t(key) : status
}

export function formatPriorityLabel(priority: string, t: (key: TranslationKey) => string): string {
  const key = PRIORITY_KEYS[priority.toLowerCase()]
  return key ? t(key) : priority
}

export function formatSlaStatusLabel(slaStatus: string, t: (key: TranslationKey) => string): string {
  const key = SLA_KEYS[slaStatus.toUpperCase()]
  return key ? t(key) : slaStatus
}
