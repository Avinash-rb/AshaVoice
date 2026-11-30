export type I18n = { en?: string; hi?: string; mr?: string }
export type FieldType = 'yesno' | 'number' | 'choice' | 'bp' | 'date' | 'text'

export interface Option {
  key: string
  label: I18n
  synonyms?: string[]
}

export type Rule =
  | { all: Rule[] }
  | { any: Rule[] }
  | { not: Rule }
  | { field: string; op?: string; value?: unknown }

export interface Field {
  key: string
  type: FieldType
  label: I18n
  q: I18n
  describe?: string
  unit?: string
  min?: number
  max?: number
  options?: Option[]
  ask_if?: Rule
}

export type Severity = 'refer' | 'watch' | 'advise'

export interface DangerRule {
  id: string
  severity: Severity
  when: Rule
  msg: I18n
}

export interface Template {
  id: string
  version: number
  title: I18n
  subject: 'child' | 'woman'
  fields: Field[]
  danger?: DangerRule[]
  demo_transcript?: string[]
  source_note?: string
}

export type Source = 'parser' | 'ai' | 'manual' | 'seed'

export interface Evidence {
  quote?: string | null
  source?: Source | null
  check?: boolean
}

export interface Alert {
  id: string
  severity: Severity
  msg: I18n
}

export type Answers = Record<string, unknown>
export type EvidenceMap = Record<string, Evidence>

export interface Person {
  id: number
  kind: 'woman' | 'child'
  name: string
  dob: string | null
  lmp: string | null
  edd: string | null
  mother_id: number | null
  mother_name: string | null
  emergency_card: { notes?: string[]; blood_group?: string | null }
}

export interface HouseholdInfo {
  id: number
  village: string
  head_name: string
  phone: string | null
}

export type VisitStatus = 'pending' | 'in_progress' | 'done' | 'due' | 'overdue' | 'upcoming'

export interface VisitSummary {
  id: number
  template_id: string
  template_version: number
  template_title: I18n
  subject: string
  seq_label: string
  due_date: string
  done_at: string | null
  status: VisitStatus
  mode: 'guided' | 'listen' | null
  alerts: Alert[]
  origin: { visit_id: number; template_id: string; seq_label: string; alerts: Alert[] } | null
  beneficiary: Person
  household: HouseholdInfo
}

export interface VisitDetail extends VisitSummary {
  consent: boolean | null
  answers: Answers
  evidence: EvidenceMap
  extra_notes: string[]
  transcript: string
  template: Template
  context: VisitContext
  followup?: { id: number; due_date: string } | null
}

/** _ctx: the person's stage on the visit day; _prev: answers at the previous visit of the same form. */
export interface VisitContext {
  _ctx: { age_days?: number; weeks?: number }
  _prev: Answers
}

export interface Asha {
  id: number
  name: string
  village: string
  state: string
}

export interface TodayResp {
  date: string
  asha: Asha
  stats: { to_do: number; overdue: number; done_today: number; done_month: number; high_risk: number }
  high_risk: PatientSummary[]
  overdue: VisitSummary[]
  due: VisitSummary[]
  in_progress: VisitSummary[]
  upcoming: VisitSummary[]
}

export interface HouseholdListItem extends HouseholdInfo {
  members: Person[]
}

export interface HouseholdDetail extends HouseholdInfo {
  members: (PatientSummary & { visits: VisitSummary[] })[]
}

export interface AnswerResp {
  field: string
  value: unknown
  quote: string | null
  source: Source | null
  check: boolean
  ai_error: string | null
  answers: Answers
  evidence: EvidenceMap
  missing: string[]
}

export interface ChunkResp {
  filled: Record<string, { value: unknown; quote: string; check: boolean; source: Source }>
  notes: string[]
  answers: Answers
  evidence: EvidenceMap
  extra_notes: string[]
  missing: string[]
  ai_error?: string | null
}

export interface Health {
  ok: boolean
  llm: { up: boolean; model_ready: boolean; model: string }
}

export interface ClaimLine {
  code: string
  template_id: string
  title: I18n
  description: string
  beneficiary: { id: number; name: string }
  status: 'earned' | 'pending'
  rule: 'each_visit' | 'all_scheduled_done'
  detail: string
  amount: number
  progress: { done: number; total: number }
  visit_ids: number[]
}

export interface ClaimsResp {
  month: string
  asha: Asha
  lines: ClaimLine[]
  completed: CompletedVisit[]
  total_earned: number
  total_pending: number
  note: string
}

// ---------------------------------------------------------------- v1 additions
export interface User {
  id: number
  code: string
  name: string
  village: string
  state: string
  role: string
}

export interface PatientAlert extends Alert {
  visit_id: number
  seq_label: string
  date: string
}

export type Risk = 'high' | 'watch' | 'normal'

export interface PatientSummary extends Person {
  phone: string | null
  household_id: number
  household: HouseholdInfo
  visits_done: number
  visits_total: number
  last_visit: { id: number; seq_label: string; template_id: string; date: string } | null
  next_visit: { id: number; seq_label: string; template_id: string; due_date: string; status: VisitStatus } | null
  alerts: PatientAlert[]
  risk: Risk
}

export interface TrendPoint {
  visit_id: number
  label: string
  date: string
  value: number
}

export interface Trend {
  template_id: string
  field: string
  label: I18n
  unit: string | null
  series: { name: I18n; points: TrendPoint[] }[]
}

export interface PatientDetail extends PatientSummary {
  mother: { id: number; name: string } | null
  children: { id: number; name: string; dob: string | null }[]
  visits: (VisitSummary | VisitDetail)[]
  trends: Trend[]
}

export interface RecordItem extends VisitSummary {
  answered: number
  sources: Source[]
}

export interface RecordsResp {
  items: RecordItem[]
  total: number
  page: number
  size: number
}

export interface Analytics {
  date: string
  kpis: {
    done_month: number
    due_today: number
    overdue: number
    high_risk: number
    on_time_rate: number | null
    earned_month: number
    people: number
  }
  population: Partial<Record<'children' | 'pregnant' | 'mothers', number>>
  templates: Record<string, I18n>
  per_week: ({ week_start: string } & Record<string, number | string>)[]
  danger: { template_id: string; id: string; count: number; severity: Severity; label: I18n }[]
  coverage: { template_id: string; title: I18n; due: number; done: number; overdue: number }[]
  sources: Partial<Record<'parser' | 'ai' | 'manual', number>>
  modes: Partial<Record<'guided' | 'listen', number>>
  incentives: { month: string; earned: number }[]
  high_risk: PatientSummary[]
  activity: { action: string; entity: string; entity_id: number | null; at: string; details: Record<string, unknown> }[]
  demo_history: boolean
}

export interface CompletedVisit {
  visit_id: number
  beneficiary: { id: number; name: string }
  template_id: string
  title: I18n
  seq_label: string
  done_at: string
  alerts: number
  pays: 'each_visit' | 'all_scheduled_done' | null
}
