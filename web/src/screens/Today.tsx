import { AlertTriangle, CalendarCheck, CheckCircle2, ChevronRight, Clock, Play, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import { Avatar, Empty, ErrorBox, Loading, RiskBadge, StatTile } from '../components/Misc'
import RegisterModal from '../components/RegisterModal'
import { dueText, fmtDate, stageText } from '../format'
import { go, useLoad } from '../hooks'
import { useT, type Key } from '../i18n'
import type { VisitSummary } from '../types'

export default function Today() {
  const { t, L, lang } = useT()
  const { data, error, reload } = useLoad(() => api.today(), [])
  const [register, setRegister] = useState(false)

  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!data) return <Loading rows={5} />

  const sections: [Key, VisitSummary[]][] = [
    ['today.in_progress', data.in_progress],
    ['today.overdue', data.overdue],
    ['today.due', data.due],
    ['today.upcoming', data.upcoming],
  ]
  const first = data.asha.name.split(' ')[0]

  return (
    <div className="page">
      <div className="hello">
        <div>
          <h1>{t('today.hello', { name: first })}</h1>
          <p className="muted">{data.asha.village} · {fmtDate(data.date, lang, true)}</p>
        </div>
        <button className="btn primary" onClick={() => setRegister(true)}><UserPlus size={18} /> {t('today.register')}</button>
      </div>

      <div className="tiles">
        <StatTile icon={CalendarCheck} tone="brand" label={t('today.todo')} value={data.stats.to_do} />
        <StatTile icon={Clock} tone={data.stats.overdue ? 'warn' : 'neutral'} label={t('today.overdue')} value={data.stats.overdue} />
        <StatTile icon={AlertTriangle} tone={data.stats.high_risk ? 'danger' : 'neutral'} label={t('today.high_risk')}
          value={data.stats.high_risk} href="#/patients?risk=high" />
        <StatTile icon={CheckCircle2} tone="good" label={t('today.done_month')} value={data.stats.done_month} href="#/analytics" />
      </div>

      {data.high_risk.length > 0 && (
        <section className="card risk-panel">
          <h2><AlertTriangle size={18} /> {t('today.risk_title')}</h2>
          {data.high_risk.map((p) => (
            <a key={p.id} className="risk-row" href={`#/patients/${p.id}`}>
              <Avatar kind={p.kind} risk={p.risk} />
              <div className="grow">
                <b>{p.name}</b>
                <div className="muted small">{L(p.alerts[0]?.msg)}</div>
              </div>
              <RiskBadge risk={p.risk} />
              <ChevronRight size={18} className="muted" />
            </a>
          ))}
        </section>
      )}

      {sections.every(([, list]) => list.length === 0) && <Empty text={t('today.empty')} />}

      {sections.map(([key, list]) => list.length > 0 && (
        <section key={key}>
          <h2 className="section-title">{t(key)} <span className="count-pill">{list.length}</span></h2>
          <div className="cards">
            {list.map((v) => {
              const cont = v.status === 'in_progress'
              return (
                <div key={v.id} className={`card visit-card ${v.status}`}>
                  <a className="card-main" href={`#/patients/${v.beneficiary.id}`}>
                    <Avatar kind={v.beneficiary.kind} />
                    <div>
                      <div className="title">{v.beneficiary.name}</div>
                      <div className="muted small">
                        {L(v.template_title)} · {v.seq_label} · {stageText(v.beneficiary, data.date, t)}
                      </div>
                      <div className={`due-text ${v.status}`}>{dueText(v.due_date, data.date, t)}</div>
                      {v.origin && <div className="origin-line">{t('fu.because', { label: v.origin.seq_label })} {v.origin.alerts.map((a) => L(a.msg).split(/[:(]/)[0].trim()).join(', ')}</div>}
                    </div>
                  </a>
                  <button className="btn primary" onClick={() => go(cont ? `/visit/${v.id}/run` : `/visit/${v.id}/start`)}>
                    <Play size={16} /> {cont ? t('continue') : t('start')}
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      ))}

      {register && <RegisterModal onClose={() => setRegister(false)} onDone={(id) => { setRegister(false); go(`/patients/${id}`) }} />}
    </div>
  )
}
