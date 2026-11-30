import { ArrowLeft, ChevronRight, Home, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import { Avatar, ErrorBox, Loading, Progress, RiskBadge, StatusChip } from '../components/Misc'
import RegisterModal from '../components/RegisterModal'
import { dueText, stageText, todayIso } from '../format'
import { go, useLoad } from '../hooks'
import { useT } from '../i18n'

export default function HouseholdPage({ id }: { id: number }) {
  const { t } = useT()
  const { data, error, reload } = useLoad(() => api.household(id), [id])
  const [register, setRegister] = useState(false)
  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!data) return <Loading />
  const today = todayIso()

  return (
    <div className="page">
      <a href="#/patients" className="back"><ArrowLeft size={16} /> {t('nav.patients')}</a>
      <div className="page-head">
        <div>
          <h1><Home size={22} /> {data.head_name}</h1>
          <p className="muted">{data.village}{data.phone && ` · ${data.phone}`}</p>
        </div>
        <button className="btn primary" onClick={() => setRegister(true)}><UserPlus size={18} /> {t('today.register')}</button>
      </div>

      <div className="cards">
        {data.members.map((m) => (
          <a key={m.id} className="card member-row" href={`#/patients/${m.id}`}>
            <Avatar kind={m.kind} risk={m.risk} />
            <div className="grow">
              <div className="title">{m.name} <RiskBadge risk={m.risk} /></div>
              <div className="muted small">{stageText(m, today, t)}</div>
              {m.next_visit && (
                <div className="small"><StatusChip status={m.next_visit.status} /> {m.next_visit.seq_label} · {dueText(m.next_visit.due_date, today, t)}</div>
              )}
            </div>
            <div className="p-col narrow">
              <span className="muted small">{t('patients.visits', { done: m.visits_done, total: m.visits_total })}</span>
              <Progress done={m.visits_done} total={m.visits_total} />
            </div>
            <ChevronRight size={18} className="muted" />
          </a>
        ))}
      </div>

      {register && (
        <RegisterModal householdId={id} onClose={() => setRegister(false)}
          onDone={(pid) => { setRegister(false); go(`/patients/${pid}`) }} />
      )}
    </div>
  )
}
