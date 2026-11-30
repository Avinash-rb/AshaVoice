import { ArrowLeft, Ear, FileText, Home, Mic, Pencil, Phone, Play, Plus, Siren, X } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import AlertList from '../components/AlertList'
import { ChartCard, LineChart, SERIES } from '../components/Charts'
import { Avatar, ErrorBox, Loading, RiskBadge, StatusChip } from '../components/Misc'
import Modal from '../components/Modal'
import { useToast } from '../components/Toast'
import { dateOf, dueText, fmtDate, formatValue, stageText, todayIso } from '../format'
import { go, useLoad } from '../hooks'
import { useT } from '../i18n'
import type { PatientDetail, VisitDetail, VisitSummary } from '../types'

const TREND_ORDER = ['baby_weight_kg', 'bp', 'weight_kg', 'hb_g_dl', 'temperature_f', 'breaths_per_min', 'feeds_per_day']

const isDetail = (v: VisitSummary | VisitDetail): v is VisitDetail => 'answers' in v

export default function PatientProfile({ id }: { id: number }) {
  const { t, L, lang } = useT()
  const { data: p, error, reload } = useLoad(() => api.patient(id), [id])
  const [edit, setEdit] = useState(false)
  const [open, setOpen] = useState<Set<number>>(new Set())

  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!p) return <Loading rows={6} />
  const today = todayIso()
  const trends = [...p.trends]
    .sort((a, b) => TREND_ORDER.indexOf(a.field) - TREND_ORDER.indexOf(b.field))
    .slice(0, 4)
  const next = p.next_visit
  const toggle = (vid: number) => setOpen((s) => { const n = new Set(s); n.has(vid) ? n.delete(vid) : n.add(vid); return n })

  return (
    <div className="page wide profile">
      <a href="#/patients" className="back"><ArrowLeft size={16} /> {t('nav.patients')}</a>

      <section className="card profile-head">
        <Avatar kind={p.kind} risk={p.risk} />
        <div className="grow">
          <h1>{p.name} <RiskBadge risk={p.risk} /></h1>
          <p className="muted">
            {stageText(p, today, t)}
            {p.edd && ` · ${t('edd')}: ${fmtDate(p.edd, lang, true)}`}
            {p.dob && ` · ${t('reg.dob')}: ${fmtDate(p.dob, lang, true)}`}
          </p>
          <div className="meta-links">
            <a href={`#/household/${p.household.id}`}><Home size={15} /> {p.household.head_name}</a>
            {p.mother && <a href={`#/patients/${p.mother.id}`}>{t('mother')}: {p.mother.name}</a>}
            {p.children.map((c) => <a key={c.id} href={`#/patients/${c.id}`}>{t('kind.child')}: {c.name}</a>)}
            {p.phone && <a href={`tel:${p.phone}`}><Phone size={15} /> {p.phone}</a>}
          </div>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => setEdit(true)}><Pencil size={16} /> {t('edit')}</button>
          {next && (
            <button className="btn primary" onClick={() => go(next.status === 'in_progress' ? `/visit/${next.id}/run` : `/visit/${next.id}/start`)}>
              <Play size={16} /> {next.seq_label} · {dueText(next.due_date, today, t)}
            </button>
          )}
        </div>
      </section>

      <div className="profile-grid">
        <div className="col">
          <section className="card">
            <h2>{t('profile.alerts')}</h2>
            {p.alerts.length ? <AlertList alerts={p.alerts} actions /> : <p className="muted">{t('profile.no_alerts')}</p>}
          </section>

          <section>
            <h2 className="section-title">{t('profile.trends')}</h2>
            {trends.length === 0 && <p className="muted card pad">{t('profile.no_trends')}</p>}
            <div className="trend-grid">
              {trends.map((tr) => {
                const series = tr.series.map((s, i) => ({
                  name: L(s.name), color: SERIES[i],
                  points: s.points.map((pt) => ({ label: pt.label, tipLabel: `${pt.label} · ${fmtDate(pt.date, lang)}`, value: pt.value })),
                }))
                return (
                  <ChartCard key={tr.field} title={`${L(tr.label)}${tr.unit ? ` (${tr.unit})` : ''}`}
                    legend={series.map((s) => ({ name: s.name, color: s.color }))}
                    table={{
                      head: [t('records.date'), ...series.map((s) => s.name)],
                      rows: tr.series[0].points.map((pt, i) => [`${pt.label} · ${fmtDate(pt.date, lang)}`, ...tr.series.map((s) => s.points[i]?.value ?? '')]),
                    }}>
                    <LineChart series={series} unit={tr.unit ?? ''} />
                  </ChartCard>
                )
              })}
            </div>
          </section>

          <section>
            <h2 className="section-title">{t('profile.timeline')} <span className="count-pill">{p.visits.length}</span></h2>
            <div className="timeline">
              {p.visits.map((v) => (
                <div key={v.id} className={`tl-item ${v.status}`}>
                  <span className="tl-dot" />
                  <div className="tl-body card">
                    <div className="tl-top">
                      <div>
                        <b>{v.seq_label}</b> · {L(v.template_title)}
                        <div className="muted small">
                          {v.status === 'done' && v.done_at
                            ? <>{t('done.on', { date: fmtDate(dateOf(v.done_at), lang, true) })} {v.mode === 'listen' ? <Ear size={13} /> : <Mic size={13} />}</>
                            : dueText(v.due_date, today, t)}
                        </div>
                      </div>
                      <div className="tl-actions">
                        {v.alerts.length > 0 && <span className="chip danger"><Siren size={12} /> {v.alerts.length}</span>}
                        <StatusChip status={v.status} />
                        {v.status === 'done' ? (
                          <>
                            <button className="btn ghost small" onClick={() => toggle(v.id)}>{open.has(v.id) ? t('profile.hide') : t('profile.show')}</button>
                            <a className="btn ghost small" href={`#/visit/${v.id}/report`}><FileText size={14} /> {t('report')}</a>
                          </>
                        ) : (
                          <button className="btn primary small" onClick={() => go(v.status === 'in_progress' ? `/visit/${v.id}/run` : `/visit/${v.id}/start`)}>
                            {v.status === 'in_progress' ? t('continue') : t('start')}
                          </button>
                        )}
                      </div>
                    </div>
                    {open.has(v.id) && isDetail(v) && (
                      <>
                        {v.alerts.length > 0 && <AlertList alerts={v.alerts} compact />}
                        <dl className="answers">
                          {v.template.fields.filter((f) => v.answers[f.key] != null).map((f) => (
                            <div key={f.key}>
                              <dt>{L(f.label)}</dt>
                              <dd>{formatValue(f, v.answers[f.key], lang)}
                                {v.evidence[f.key]?.quote && <small>“{v.evidence[f.key]?.quote}”</small>}</dd>
                            </div>
                          ))}
                        </dl>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="col side">
          <EmergencyCard p={p} onSaved={reload} />
        </div>
      </div>

      {edit && <EditModal p={p} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload() }} />}
    </div>
  )
}

function EmergencyCard({ p, onSaved }: { p: PatientDetail; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [notes, setNotes] = useState<string[]>(p.emergency_card.notes ?? [])
  const [blood, setBlood] = useState(p.emergency_card.blood_group ?? '')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(notes) !== JSON.stringify(p.emergency_card.notes ?? []) || blood !== (p.emergency_card.blood_group ?? '')

  const save = async () => {
    setBusy(true)
    try {
      await api.updateCard(p.id, { notes, blood_group: blood || null })
      toast(t('saved'))
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card emergency-card">
      <h2><Siren size={18} /> {t('profile.emergency')}</h2>
      <label className="field inline">
        <span>{t('profile.blood_group')}</span>
        <select value={blood} onChange={(e) => setBlood(e.target.value)}>
          <option value="">—</option>
          {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      {notes.length === 0 && <p className="muted small">{t('profile.no_notes')}</p>}
      <ul className="notes">
        {notes.map((n, i) => (
          <li key={`${n}-${i}`}>{n}<button className="x" title={t('remove')} onClick={() => setNotes((xs) => xs.filter((_, j) => j !== i))}><X size={14} /></button></li>
        ))}
      </ul>
      <form className="type-in" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { setNotes((xs) => [...xs, draft.trim()]); setDraft('') } }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('profile.add_note')} maxLength={200} />
        <button className="btn ghost" type="submit"><Plus size={16} /></button>
      </form>
      {dirty && <button className="btn primary" disabled={busy} onClick={save}>{t('save')}</button>}
      <div className="tel-row">
        <a className="btn danger small" href="tel:108">108</a>
        <a className="btn ghost small" href="tel:102">102</a>
      </div>
    </section>
  )
}

function EditModal({ p, onClose, onSaved }: { p: PatientDetail; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [name, setName] = useState(p.name)
  const [phone, setPhone] = useState(p.phone ?? '')
  const [dob, setDob] = useState(p.dob ?? '')
  const [lmp, setLmp] = useState(p.lmp ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      await api.updatePatient(p.id, {
        name: name.trim(),
        phone: phone.trim() || null,
        ...(p.kind === 'child' && dob ? { dob } : {}),
        ...(p.kind === 'woman' && lmp ? { lmp } : {}),
      })
      toast(t('saved'))
      window.dispatchEvent(new Event('data:changed'))
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title={t('profile.edit')} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label className="field"><span>{t('reg.name')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></label>
        <label className="field"><span>{t('reg.phone')}</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        {p.kind === 'child' && <label className="field"><span>{t('reg.dob')}</span>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} max={todayIso()} /></label>}
        {p.kind === 'woman' && <label className="field"><span>{t('reg.lmp')}</span>
          <input type="date" value={lmp} onChange={(e) => setLmp(e.target.value)} max={todayIso()} /></label>}
        <p className="muted small">{t('profile.reschedule')}</p>
        {err && <div className="notice warn">{err}</div>}
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose}>{t('cancel')}</button>
          <button className="btn primary" disabled={busy}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  )
}
