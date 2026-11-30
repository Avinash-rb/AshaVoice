import type { Key, Lang } from './i18n'
import type { Field, I18n } from './types'

type T = (key: Key, vars?: Record<string, string | number>) => string

export const tr = (i: I18n | undefined, lang: Lang = 'hi'): string => i?.[lang] ?? i?.en ?? i?.hi ?? ''

export function formatValue(f: Field, v: unknown, lang: Lang = 'hi'): string {
  if (v == null) return '—'
  switch (f.type) {
    case 'yesno':
      return lang === 'hi' ? (v ? 'हाँ' : 'नहीं') : v ? 'Yes' : 'No'
    case 'choice': {
      const o = f.options?.find((o) => o.key === v)
      return o ? tr(o.label, lang) : String(v)
    }
    case 'bp': {
      const b = v as { sys: number; dia: number }
      return `${b.sys}/${b.dia}`
    }
    case 'number':
      if (f.unit === 'days') return lang === 'hi' ? `${v} दिन` : `${v} ${v === 1 ? 'day' : 'days'}`
      return f.unit ? `${v} ${f.unit}` : String(v)
    default:
      return String(v)
  }
}

export function parseDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((parseDate(toIso).getTime() - parseDate(fromIso).getTime()) / 86_400_000)
}

export const localIso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const todayIso = (): string => localIso(new Date())

/** Date part of an ISO timestamp in the viewer's time zone. */
export const dateOf = (isoTs: string): string => (isoTs.length > 10 ? localIso(new Date(isoTs)) : isoTs)

export function fmtDate(iso: string, lang: Lang = 'en', withYear = false): string {
  const d = iso.length > 10 ? new Date(iso) : parseDate(iso)
  return d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}),
  })
}

export function fmtTime(isoTs: string, lang: Lang = 'en'): string {
  return new Date(isoTs).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  })
}

export function dueText(dueIso: string, today: string, t: T): string {
  const d = daysBetween(today, dueIso)
  if (d === 0) return t('due.today')
  if (d === 1) return t('due.tomorrow')
  if (d < 0) return t('due.overdue', { n: -d })
  return t('due.in', { n: d })
}

export function stageText(p: { kind: string; dob: string | null; lmp: string | null }, today: string, t: T): string {
  if (p.kind === 'child' && p.dob) {
    const days = daysBetween(p.dob, today)
    return days < 60 ? t('age.days', { n: days }) : t('age.months', { n: Math.floor(days / 30.44) })
  }
  if (p.lmp) return t('preg.weeks', { n: Math.floor(daysBetween(p.lmp, today) / 7) })
  return t('kind.woman')
}

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export const monthLabel = (ym: string, lang: Lang) =>
  parseDate(`${ym}-01`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short' })
