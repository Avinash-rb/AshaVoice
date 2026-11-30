import { ArrowLeft, CalendarClock, CheckCircle2, FileText, IndianRupee, Mic, Plus, User, X } from 'lucide-react'
import { fmtDate } from '../format'
import { useEffect, useState } from 'react'
import { api } from '../api'
import AlertList from '../components/AlertList'
import FieldInput from '../components/FieldInput'
import { ErrorBox, Loading, OriginNote, VisitHeader } from '../components/Misc'
import { SpeakAdvice, WhatsAppReferral } from '../components/VisitActions'
import { useToast } from '../components/Toast'
import { go, useLoad } from '../hooks'
import { useT } from '../i18n'
import { dangerAlerts, visibleFields } from '../rules'
import type { Answers, EvidenceMap, VisitDetail } from '../types'

/** The ASHA checks every answer (with the words it came from), corrects anything, and submits. */
export default function Review({ id }: { id: number }) {
  const { t, L } = useT()
  const toast = useToast()
  const { data: visit, error, reload } = useLoad(() => api.visit(id), [id])
  const [answers, setAnswers] = useState<Answers>({})
  const [evidence, setEvidence] = useState<EvidenceMap>({})
  const [notes, setNotes] = useState<string[]>([])
  const [newNote, setNewNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [done, setDone] = useState<VisitDetail | null>(null)

  useEffect(() => {
    if (!visit) return
    setAnswers(visit.answers)
    setEvidence(visit.evidence)
    setNotes(visit.extra_notes)
  }, [visit])

  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!visit) return <Loading rows={6} />
  if (done || visit.status === 'done') return <Done v={done ?? visit} />

  const tpl = visit.template
  const fields = visibleFields(tpl, answers, visit.context)
  const missing = fields.filter((f) => answers[f.key] == null)
  const alerts = dangerAlerts(tpl, answers, visit.context)
  const body = () => ({ answers, evidence, extra_notes: notes })

  const change = (key: string, value: unknown) => {
    setAnswers((a) => ({ ...a, [key]: value }))
    setEvidence((e) => ({ ...e, [key]: { quote: e[key]?.quote ?? null, source: 'manual', check: false } }))
  }

  const askMissing = async () => {
    setBusy(true)
    try {
      await api.save(id, body())
      go(`/visit/${id}/run?ask=1`)
    } catch (e) {
      setMsg((e as Error).message)
      setBusy(false)
    }
  }

  const submit = async () => {
    setBusy(true)
    setMsg('')
    try {
      const v = await api.complete(id, body())
      toast(t('r.done'))
      window.dispatchEvent(new Event('data:changed'))
      setDone(v)
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page review">
      <a href={`#/visit/${id}/run`} className="back"><ArrowLeft size={16} /> {t('back')}</a>
      <VisitHeader visit={visit} />
      <OriginNote visit={visit} />
      <h2>{t('r.title')}</h2>
      <p className="muted small">{t('r.help')}</p>

      <AlertList alerts={alerts} actions />

      {missing.length > 0 && (
        <div className="notice">
          <b>{t('r.missing', { n: missing.length })}</b> {missing.map((f) => L(f.label)).join(', ')}{' '}
          <button className="btn small primary" onClick={askMissing} disabled={busy}><Mic size={14} /> {t('r.ask_now')}</button>
        </div>
      )}

      <div className="review-list">
        {fields.map((f) => {
          const ev = evidence[f.key]
          const cls = ['review-row card', answers[f.key] == null ? 'missing' : '', ev?.check ? 'check' : ''].join(' ')
          return (
            <div key={f.key} className={cls}>
              <div className="lbl">{L(f.label)}</div>
              <FieldInput field={f} value={answers[f.key] ?? null} onChange={(v) => change(f.key, v)} />
              {(ev?.quote || ev?.source) && (
                <div className="quote">
                  {ev.quote && `“${ev.quote}”`} {ev.source && <span className={`chip src ${ev.source}`}>{t(`src.${ev.source}`)}</span>}
                </div>
              )}
              {ev?.check && <div className="chip warn">{t('r.check')}</div>}
            </div>
          )
        })}
      </div>

      <h3>{t('r.other')}</h3>
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((n, i) => (
            <li key={`${n}-${i}`}>{n}
              <button className="x" title={t('remove')} onClick={() => setNotes((ns) => ns.filter((_, j) => j !== i))}><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <form className="type-in" onSubmit={(e) => {
        e.preventDefault()
        if (newNote.trim()) { setNotes((ns) => [...ns, newNote.trim()]); setNewNote('') }
      }}>
        <input value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder={t('r.note_ph')} maxLength={200} />
        <button className="btn ghost" type="submit"><Plus size={16} /> {t('add')}</button>
      </form>

      {msg && <div className="notice warn">{msg}</div>}
      <button className="btn primary big submit" disabled={busy} onClick={submit}>
        <CheckCircle2 size={18} /> {t('r.submit')}
      </button>
    </div>
  )
}

function Done({ v }: { v: VisitDetail }) {
  const { t, lang } = useT()
  return (
    <div className="page">
      <VisitHeader visit={v} />
      <div className="success"><CheckCircle2 size={22} /> {t('r.done')}</div>
      <p className="muted"><IndianRupee size={14} /> {t('r.claim_note')}</p>
      {v.followup && (
        <div className="notice warn">
          <CalendarClock size={16} /> {t('done.followup', { date: fmtDate(v.followup.due_date, lang) })}{' '}
          <a href={`#/visit/${v.followup.id}/start`}>{t('open')}</a>
        </div>
      )}
      <AlertList alerts={v.alerts} actions />
      <div className="actions">
        <SpeakAdvice visit={v} />
        <WhatsAppReferral visit={v} />
      </div>
      <div className="actions">
        <a className="btn primary" href={`#/visit/${v.id}/report`}><FileText size={16} /> {t('report')}</a>
        <a className="btn ghost" href="#/claims"><IndianRupee size={16} /> {t('nav.incentives')}</a>
        <a className="btn ghost" href={`#/patients/${v.beneficiary.id}`}><User size={16} /> {v.beneficiary.name}</a>
        <a className="btn ghost" href="#/">{t('nav.today')}</a>
      </div>
    </div>
  )
}
