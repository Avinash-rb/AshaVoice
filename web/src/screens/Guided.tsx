import { CheckCircle2, ChevronLeft, Lightbulb, Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import AlertList from '../components/AlertList'
import FieldBoard from '../components/FieldBoard'
import FieldInput from '../components/FieldInput'
import MicViz from '../components/MicViz'
import { Progress } from '../components/Misc'
import { formatValue } from '../format'
import { useT, type Key } from '../i18n'
import { dangerAlerts, visibleFields } from '../rules'
import type { Answers, EvidenceMap, Field, Template, VisitContext, VisitDetail } from '../types'
import { chime } from '../voice/chime'
import {
  promptAllDone, promptGiveUp, promptNoHear, promptPrevious, promptUnclear, readBack, voiceCommand,
} from '../voice/speech'
import { listenOnce, sttErrorText, sttSupported } from '../voice/stt'
import { speak, stopSpeaking } from '../voice/tts'

type Phase = 'idle' | 'speaking' | 'retrying' | 'opening' | 'listening' | 'thinking' | 'manual' | 'error'

const PHASE: Partial<Record<Phase, Key>> = {
  speaking: 'g.asking', retrying: 'g.retrying', opening: 'g.opening', listening: 'g.listening',
  thinking: 'g.thinking', manual: 'g.manual',
}
// Per question: 1st silence -> listen again quietly; 2nd -> say sorry and ask again; 3rd -> tap.
const MAX_TRIES = 3

interface Props {
  visit: VisitDetail
  template: Template
  answers: Answers
  evidence: EvidenceMap
  ctx: VisitContext
  onUpdate: (answers: Answers, evidence: EvidenceMap) => void
  onDone: () => void
}

/** The app asks each question aloud, listens, re-asks with a hint when needed, and reads the answer back. */
export default function Guided({ visit, template, answers, evidence, ctx, onUpdate, onDone }: Props) {
  const { t, L, lang } = useT()
  const voice = sttSupported()
  const [running, setRunning] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [heard, setHeard] = useState('')
  const [hearing, setHearing] = useState(false)
  const [msg, setMsg] = useState('')
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [focusKey, setFocusKey] = useState<string | null>(null) // set when going back to an earlier question
  const [manual, setManual] = useState<unknown>(null)
  const [last, setLast] = useState<{ field: Field; value: unknown } | null>(null)
  const [readBackOn, setReadBackOn] = useState(() => localStorage.getItem('asha.readback') !== 'off')
  const runRef = useRef(0)
  const stopListenRef = useRef<() => void>(() => {})
  const tries = useRef<Record<string, number>>({})

  const visible = visibleFields(template, answers, ctx)
  const pending = visible.filter((f) => answers[f.key] == null && !skipped.has(f.key))
  const focused = focusKey ? visible.find((f) => f.key === focusKey) : undefined
  const current = focused ?? pending[0]
  const answered = visible.filter((f) => answers[f.key] != null).length
  const idx = current ? visible.findIndex((f) => f.key === current.key) : visible.length
  const previous = idx > 0 ? visible[idx - 1] : undefined

  const halt = () => {
    runRef.current++
    stopListenRef.current()
    stopSpeaking()
    setHearing(false)
  }
  useEffect(() => halt, [])

  useEffect(() => {
    setManual(null)
    setHeard('')
  }, [current?.key])

  function retry(field: Field, kind: 'nohear' | 'unclear') {
    const n = (tries.current[field.key] ?? 0) + 1
    tries.current[field.key] = n
    if (n >= MAX_TRIES) {
      setPhase('manual')
      void speak(promptGiveUp)
      return
    }
    if (kind === 'nohear' && n === 1) return void ask(field, { quiet: true }) // just listen again
    void ask(field, { prompt: kind === 'nohear' ? promptNoHear(field) : promptUnclear(field) })
  }

  async function ask(field: Field, opts: { prompt?: string; quiet?: boolean } = {}) {
    const token = ++runRef.current
    const stale = () => token !== runRef.current
    setMsg('')
    setHeard('')
    setHearing(false)
    if (!opts.quiet) {
      setPhase(opts.prompt ? 'retrying' : 'speaking')
      const isRevisit = focusKey === field.key && answers[field.key] != null
      await speak(opts.prompt ?? (isRevisit ? promptPrevious(field, answers[field.key]) : field.q.hi ?? ''), 'hi-IN')
      if (stale()) return
    }
    if (!voice) {
      setPhase('manual')
      return
    }
    setPhase('opening')
    const l = listenOnce('hi-IN', {
      onReady: () => { if (!stale()) { chime(); setPhase('listening') } },
      onSpeech: () => !stale() && setHearing(true),
      onInterim: (s) => !stale() && setHeard(s),
    })
    stopListenRef.current = l.stop
    let text = ''
    let alternatives: string[] = []
    try {
      ;({ text, alternatives } = await l.promise)
    } catch (e) {
      if (stale()) return
      setPhase('error')
      setMsg(sttErrorText((e as Error).message))
      setRunning(false)
      return
    }
    if (stale()) return
    setHearing(false)

    const cmd = voiceCommand(text)
    if (cmd === 'repeat') return void ask(field)
    if (cmd === 'skip') return skip()
    if (cmd === 'back') return goBack()
    if (!text) return retry(field, 'nohear')

    setHeard(text)
    setPhase('thinking')
    try {
      const res = await api.answer(visit.id, { field: field.key, text, alternatives })
      if (stale()) return
      if (res.value == null) {
        if (res.ai_error) setMsg(t('g.ai_wait'))
        return retry(field, 'unclear')
      }
      tries.current[field.key] = 0
      onUpdate(res.answers, res.evidence)
      setLast({ field, value: res.value })
      if (focusKey === field.key) setFocusKey(null)
      if (readBackOn) {
        setPhase('speaking')
        await speak(readBack(field, res.value))
        if (stale()) return
      }
      setPhase('idle')
    } catch (e) {
      if (stale()) return
      setPhase('error')
      setMsg((e as Error).message)
    }
  }

  // Keep a handle on the latest ask() for the auto-advance timer.
  const askRef = useRef(ask)
  askRef.current = ask

  useEffect(() => {
    if (!running || !current || phase !== 'idle') return
    const id = window.setTimeout(() => askRef.current(current), 500)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, current?.key, phase])

  useEffect(() => {
    if (running && !current) {
      setRunning(false)
      void speak(promptAllDone)
    }
  }, [running, current])

  const saveManual = async () => {
    if (!current || manual == null) return
    halt()
    setPhase('thinking')
    try {
      const res = await api.answer(visit.id, { field: current.key, value: manual })
      tries.current[current.key] = 0
      onUpdate(res.answers, res.evidence)
      setLast({ field: current, value: res.value })
      if (focusKey === current.key) setFocusKey(null)
      setPhase('idle')
    } catch (e) {
      setPhase('error')
      setMsg((e as Error).message)
    }
  }

  const repeat = () => {
    halt()
    if (current) tries.current[current.key] = 0
    setPhase('idle')
    setRunning(true)
  }
  function skip() {
    if (!current) return
    halt()
    setSkipped((s) => new Set(s).add(current.key))
    if (focusKey === current.key) setFocusKey(null)
    setPhase('idle')
  }
  function goBack(target?: Field) {
    const f = target ?? previous
    if (!f) return
    halt()
    tries.current[f.key] = 0
    setSkipped((s) => { const n = new Set(s); n.delete(f.key); return n })
    setFocusKey(f.key)
    setPhase('idle')
  }
  const pause = () => {
    halt()
    setRunning(false)
    setPhase('idle')
  }
  const toggleReadBack = (on: boolean) => {
    setReadBackOn(on)
    localStorage.setItem('asha.readback', on ? 'on' : 'off')
  }

  const alerts = dangerAlerts(template, answers, ctx)

  if (!current) {
    const lastField = visible[visible.length - 1]
    return (
      <div className="guided">
        <AlertList alerts={alerts} actions />
        <div className="done-panel card">
          <CheckCircle2 size={44} className="good-ico" />
          <h2>{t('g.all_done')}</h2>
          {skipped.size > 0 && (
            <button className="btn ghost" onClick={() => setSkipped(new Set())}>{t('g.ask_skipped', { n: skipped.size })}</button>
          )}
          <button className="btn primary big" onClick={onDone}>{t('g.review_submit')}</button>
          {lastField && <button className="btn link" onClick={() => goBack(lastField)}><ChevronLeft size={16} /> {t('g.previous')}</button>}
        </div>
        <FieldBoard template={template} answers={answers} evidence={evidence} ctx={ctx} />
      </div>
    )
  }

  const phaseKey = PHASE[phase]
  const isRevisit = focusKey === current.key && answers[current.key] != null
  return (
    <div className="guided">
      <AlertList alerts={alerts} actions />
      <div className="run-grid">
        <div className="ask-col">
          <div className="progress-row">
            <Progress done={answered} total={visible.length} />
            <span className="muted small">{t('g.answered', { a: answered, b: visible.length })}</span>
          </div>

          <div className={`question card ${phase}`}>
            <div className="q-label">
              {idx + 1}/{visible.length} · {L(current.label)}
              {current.ask_if && <span className="chip info">{t('g.followup')}</span>}
            </div>
            <div className="q-text" lang="hi">{current.q.hi}</div>
            {lang === 'en' && current.describe && <div className="muted small">{current.describe}</div>}
            {isRevisit && (
              <div className="notice">{t('g.current_answer')}: <b>{formatValue(current, answers[current.key], lang)}</b></div>
            )}
            <MicViz active={phase === 'listening'} hearing={phase === 'listening' && (hearing || Boolean(heard))}
              speaking={phase === 'speaking' || phase === 'retrying'} onClick={!running ? () => setRunning(true) : undefined} />
            {phaseKey && <div className={`phase-text ${phase}`}>{t(phaseKey)}</div>}
            {heard && <div className="heard">“{heard}”</div>}
            {msg && <div className="notice warn">{msg}</div>}
          </div>

          {last && (
            <div className="last">
              <CheckCircle2 size={18} /> {L(last.field.label)}: <b>{formatValue(last.field, last.value, lang)}</b> · {t('g.recorded')}
            </div>
          )}

          <div className="controls">
            <button className="btn ghost" onClick={() => goBack()} disabled={!previous}>
              <ChevronLeft size={18} /> {t('g.previous')}
            </button>
            {!running ? (
              <button className="btn primary big" onClick={() => { setPhase('idle'); setRunning(true) }}>
                <Play size={18} /> {answered ? t('g.resume') : t('g.start')}
              </button>
            ) : (
              <button className="btn ghost" onClick={pause}><Pause size={18} /> {t('g.pause')}</button>
            )}
            <button className="btn ghost" onClick={repeat}><RotateCcw size={18} /> {t('g.repeat')}</button>
            <button className="btn ghost" onClick={skip}><SkipForward size={18} /> {t('g.skip')}</button>
          </div>
          <div className="voice-opts">
            <label className="check small">
              <input type="checkbox" checked={readBackOn} onChange={(e) => toggleReadBack(e.target.checked)} /> {t('g.readback')}
            </label>
            <span className="muted small"><Lightbulb size={14} /> {t('g.voice_cmds')}</span>
          </div>
          <p className="muted small tip">{t('g.mic_tip')}</p>

          <div className={`manual card ${phase === 'manual' ? 'highlight' : ''}`}>
            <div className="muted small">{t('g.or_tap')}</div>
            <FieldInput field={current} value={manual ?? (isRevisit ? answers[current.key] : null)} onChange={setManual} />
            <button className="btn primary" disabled={manual == null} onClick={saveManual}>{t('save')}</button>
          </div>
          <button className="btn link" onClick={onDone}>{t('g.review_now')} →</button>
        </div>
        <FieldBoard template={template} answers={answers} evidence={evidence} ctx={ctx} current={current.key} />
      </div>
    </div>
  )
}
