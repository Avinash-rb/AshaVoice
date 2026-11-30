import { ChevronRight, Mic, Search, UserPlus, Users } from 'lucide-react'
import { chime } from '../voice/chime'
import { listenOnce, sttSupported } from '../voice/stt'
import { useState } from 'react'
import { api } from '../api'
import { Avatar, Empty, ErrorBox, Loading, PageHead, Progress, RiskBadge, StatusChip } from '../components/Misc'
import RegisterModal from '../components/RegisterModal'
import { dueText, fmtDate, stageText, todayIso } from '../format'
import { go, useDebounced, useLoad } from '../hooks'
import { useT, type Key } from '../i18n'

const KINDS: [string, Key][] = [['', 'all'], ['pregnant', 'kind.pregnant'], ['child', 'kind.child'], ['woman', 'kind.woman']]
const RISKS: [string, Key][] = [['', 'all'], ['high', 'risk.high'], ['watch', 'risk.watch']]

export default function Patients({ initialRisk = '' }: { initialRisk?: string }) {
  const { t, lang } = useT()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const [risk, setRisk] = useState(initialRisk)
  const [register, setRegister] = useState(false)
  const [listening, setListening] = useState(false)
  const dq = useDebounced(q)

  // Names are stored in Latin letters, so listen in Indian English: "Sunita" comes back as "Sunita".
  const voiceSearch = async () => {
    if (listening) return
    setListening(true)
    try {
      const { text } = await listenOnce('en-IN', { onReady: () => chime(), onInterim: setQ }).promise
      setQ(text.replace(/[.?!]/g, '').trim())
    } catch {
      /* mic unavailable: typing still works */
    } finally {
      setListening(false)
    }
  }
  const { data, error, reload } = useLoad(() => api.patients({ q: dq, kind, risk }), [dq, kind, risk])
  const today = todayIso()

  return (
    <div className="page wide">
      <PageHead title={t('patients.title')} sub={t('patients.sub')}
        actions={<button className="btn primary" onClick={() => setRegister(true)}><UserPlus size={18} /> {t('today.register')}</button>} />

      <div className="toolbar">
        <div className="search">
          <Search size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('patients.search')} aria-label={t('search')} />
          {sttSupported() && (
            <button className={`search-mic ${listening ? 'on' : ''}`} onClick={voiceSearch} title={t('patients.voice')} aria-label={t('patients.voice')}>
              <Mic size={18} />
            </button>
          )}
        </div>
        <div className="chips">
          {KINDS.map(([k, label]) => (
            <button key={k} className={`chip-btn ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{t(label)}</button>
          ))}
          <span className="sep" />
          {RISKS.map(([k, label]) => (
            <button key={`r${k}`} className={`chip-btn ${risk === k ? 'on' : ''} ${k}`} onClick={() => setRisk(k)}>{t(label)}</button>
          ))}
        </div>
      </div>

      {error && <ErrorBox msg={error} retry={reload} />}
      {!data && !error && <Loading rows={6} />}
      {data && data.items.length === 0 && <Empty icon={Users} text={t('patients.empty')} />}

      {data && data.items.length > 0 && (
        <div className="patient-list">
          {data.items.map((p) => (
            <a key={p.id} className="card patient-row" href={`#/patients/${p.id}`}>
              <Avatar kind={p.kind} risk={p.risk} />
              <div className="p-main">
                <div className="title">{p.name} <RiskBadge risk={p.risk} /></div>
                <div className="muted small">{stageText(p, today, t)} · {p.household.head_name}
                  {p.mother_name && ` · ${t('mother')}: ${p.mother_name}`}</div>
                {p.alerts[0] && p.risk !== 'normal' && <div className={`p-alert ${p.alerts[0].severity}`}>{(lang === 'hi' ? p.alerts[0].msg.hi : p.alerts[0].msg.en) ?? ''}</div>}
              </div>
              <div className="p-col">
                <span className="muted small">{t('patients.last')}</span>
                <span>{p.last_visit ? `${p.last_visit.seq_label} · ${fmtDate(p.last_visit.date, lang)}` : '—'}</span>
              </div>
              <div className="p-col">
                <span className="muted small">{t('patients.next')}</span>
                {p.next_visit ? (
                  <span className="next">
                    <StatusChip status={p.next_visit.status} /> {p.next_visit.seq_label} · {dueText(p.next_visit.due_date, today, t)}
                  </span>
                ) : <span className="muted">{t('patients.none_next')}</span>}
              </div>
              <div className="p-col narrow">
                <span className="muted small">{t('patients.visits', { done: p.visits_done, total: p.visits_total })}</span>
                <Progress done={p.visits_done} total={p.visits_total} />
              </div>
              <ChevronRight size={18} className="muted chev" />
            </a>
          ))}
        </div>
      )}

      {register && <RegisterModal onClose={() => setRegister(false)} onDone={(id) => { setRegister(false); go(`/patients/${id}`) }} />}
    </div>
  )
}
