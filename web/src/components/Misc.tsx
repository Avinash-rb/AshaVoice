import { AlertTriangle, Baby, CircleCheck, CircleDot, Clock, Eye, HeartPulse, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '../i18n'
import type { Risk, VisitDetail, VisitStatus, VisitSummary } from '../types'

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeletons" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" />)}
    </div>
  )
}

export function ErrorBox({ msg, retry }: { msg: string; retry?: () => void }) {
  const { t } = useT()
  return (
    <div className="error-box">
      <AlertTriangle size={20} />
      <p>{msg}</p>
      {retry && <button className="btn ghost small" onClick={retry}>{t('retry')}</button>}
    </div>
  )
}

export function Empty({ icon: Icon = CircleCheck, text, children }: { icon?: LucideIcon; text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon size={28} />
      <p>{text}</p>
      {children}
    </div>
  )
}

export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  )
}

export function StatTile({ label, value, icon: Icon, tone = 'neutral', href, sub }: {
  label: string
  value: ReactNode
  icon: LucideIcon
  tone?: 'neutral' | 'brand' | 'warn' | 'danger' | 'good'
  href?: string
  sub?: string
}) {
  const inner = (
    <>
      <span className="tile-ico"><Icon size={20} /></span>
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {sub && <span className="tile-sub">{sub}</span>}
    </>
  )
  return href ? <a className={`tile ${tone}`} href={href}>{inner}</a> : <div className={`tile ${tone}`}>{inner}</div>
}

export function RiskBadge({ risk }: { risk: Risk }) {
  const { t } = useT()
  if (risk === 'normal') return <span className="badge good"><CircleCheck size={13} /> {t('risk.normal')}</span>
  if (risk === 'high') return <span className="badge danger"><AlertTriangle size={13} /> {t('risk.high')}</span>
  return <span className="badge warn"><Eye size={13} /> {t('risk.watch')}</span>
}

export function StatusChip({ status }: { status: VisitStatus }) {
  const { t } = useT()
  const map: Record<string, [string, LucideIcon]> = {
    done: [t('st.done'), CircleCheck], due: [t('st.due'), CircleDot], overdue: [t('st.overdue'), Clock],
    upcoming: [t('st.upcoming'), Clock], in_progress: [t('st.in_progress'), CircleDot], pending: [t('st.pending'), Clock],
  }
  const [label, Icon] = map[status] ?? [status, CircleDot]
  return <span className={`status ${status}`}><Icon size={13} /> {label}</span>
}

export function Avatar({ kind, risk }: { kind: string; risk?: Risk }) {
  const Icon = kind === 'child' ? Baby : HeartPulse
  return <span className={`avatar ${kind} ${risk ?? ''}`}><Icon size={20} /></span>
}

export function VisitHeader({ visit }: { visit: VisitSummary | VisitDetail }) {
  const { L, t } = useT()
  return (
    <div className="visit-head">
      <Avatar kind={visit.beneficiary.kind} />
      <div>
        <h1>{visit.beneficiary.name}</h1>
        <div className="muted">
          {L(visit.template_title)} · <b>{visit.seq_label}</b>
        </div>
        {visit.beneficiary.mother_name && (
          <div className="muted small">{t('mother')}: {visit.beneficiary.mother_name}</div>
        )}
      </div>
    </div>
  )
}

export function OriginNote({ visit }: { visit: VisitSummary | VisitDetail }) {
  const { t, L } = useT()
  if (!visit.origin) return null
  return (
    <div className="notice warn origin">
      <AlertTriangle size={16} />
      <span>{t('fu.because', { label: visit.origin.seq_label })} {visit.origin.alerts.map((a) => L(a.msg).split(/[:(]/)[0].trim()).join(', ')}</span>
    </div>
  )
}

export function Progress({ done, total, tone = 'brand' }: { done: number; total: number; tone?: string }) {
  return (
    <div className={`progress ${tone}`} role="progressbar" aria-valuenow={done} aria-valuemax={total}>
      <div style={{ width: `${(100 * done) / Math.max(total, 1)}%` }} />
    </div>
  )
}
