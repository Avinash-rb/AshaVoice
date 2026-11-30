import { ArrowLeft, CheckCircle2, Mic } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { ErrorBox, Loading, OriginNote, VisitHeader } from '../components/Misc'
import { go, useLoad } from '../hooks'
import { useT } from '../i18n'
import { missingFields, visibleFields } from '../rules'
import type { Answers, EvidenceMap } from '../types'
import Guided from './Guided'
import Listen from './Listen'

export default function VisitRun({ id, askOnly }: { id: number; askOnly: boolean }) {
  const { t, L } = useT()
  const { data: visit, error, reload } = useLoad(() => api.visit(id), [id])
  const [answers, setAnswers] = useState<Answers>({})
  const [evidence, setEvidence] = useState<EvidenceMap>({})
  const [notes, setNotes] = useState<string[]>([])
  const [mode, setMode] = useState<'guided' | 'listen' | null>(null)
  const [ended, setEnded] = useState(false)

  useEffect(() => {
    if (!visit) return
    setAnswers(visit.answers)
    setEvidence(visit.evidence)
    setNotes(visit.extra_notes)
    setMode(askOnly ? 'guided' : visit.mode ?? 'guided')
  }, [visit, askOnly])

  const update = useCallback((a: Answers, e: EvidenceMap, n?: string[]) => {
    setAnswers(a)
    setEvidence(e)
    if (n) setNotes(n)
  }, [])

  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!visit || !mode) return <Loading rows={4} />
  if (visit.status === 'done') {
    return (
      <div className="page">
        <VisitHeader visit={visit} />
        <p>{t('vs.done')}</p>
        <a className="btn primary" href={`#/visit/${visit.id}/report`}>{t('report')}</a>
      </div>
    )
  }

  const tpl = visit.template
  const toReview = () => go(`/visit/${id}/review`)
  const ctx = visit.context
  const missing = missingFields(tpl, answers, ctx)
  const total = visibleFields(tpl, answers, ctx).length

  return (
    <div className="page wide">
      <a href={`#/patients/${visit.beneficiary.id}`} className="back"><ArrowLeft size={16} /> {visit.beneficiary.name}</a>
      <VisitHeader visit={visit} />
      <OriginNote visit={visit} />

      {/* Kept mounted (just hidden) after "End", so "Continue listening" keeps the transcript. */}
      {mode === 'listen' && (
        <div hidden={ended}>
          <Listen visit={visit} template={tpl} answers={answers} evidence={evidence} notes={notes} ctx={ctx}
            onUpdate={update} onEnd={() => setEnded(true)} />
        </div>
      )}

      {mode === 'listen' && ended && (
        <div className="done-panel card">
          <CheckCircle2 size={40} className="good-ico" />
          <h2>{t('l.ended')}</h2>
          <p>{t('l.filled', { n: total - missing.length, total })}</p>
          {missing.length > 0 ? (
            <>
              <p><b>{t('l.left', { n: missing.length })}</b> {missing.map((f) => L(f.label)).join(', ')}</p>
              <button className="btn primary big" onClick={() => setMode('guided')}><Mic size={18} /> {t('l.ask_now')}</button>
              <button className="btn ghost" onClick={toReview}>{t('l.skip_review')}</button>
            </>
          ) : (
            <button className="btn primary big" onClick={toReview}>{t('g.review_submit')}</button>
          )}
          <button className="btn link" onClick={() => setEnded(false)}>← {t('l.continue')}</button>
        </div>
      )}

      {mode === 'guided' && (
        <Guided visit={visit} template={tpl} answers={answers} evidence={evidence} ctx={ctx} onUpdate={update} onDone={toReview} />
      )}
    </div>
  )
}
