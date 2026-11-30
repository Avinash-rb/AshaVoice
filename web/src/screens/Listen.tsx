import { CheckCircle2, Loader2, Pause, Play, Send, ShieldCheck, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api'
import AlertList from '../components/AlertList'
import FieldBoard from '../components/FieldBoard'
import MicViz from '../components/MicViz'
import { sleep } from '../hooks'
import { useT } from '../i18n'
import { dangerAlerts } from '../rules'
import type { Answers, EvidenceMap, Template, VisitDetail } from '../types'
import { Listener, sttErrorText, sttSupported } from '../voice/stt'

const CHUNK_CHARS = 220 // send when this much new text has built up...
const CHUNK_MS = 20000 // ...or after this long
const DEMO_LINE_MS = 1600

interface Props {
  visit: VisitDetail
  template: Template
  answers: Answers
  evidence: EvidenceMap
  notes: string[]
  ctx: import('../types').VisitContext
  onUpdate: (answers: Answers, evidence: EvidenceMap, notes?: string[]) => void
  onEnd: () => void
}

/** Listens to the whole conversation and sends it in pieces; the form fills in live. */
export default function Listen({ visit, template, answers, evidence, notes, ctx, onUpdate, onEnd }: Props) {
  const { t } = useT()
  const [lines, setLines] = useState<string[]>(() => (visit.transcript ? visit.transcript.split('\n').filter(Boolean) : []))
  const [interim, setInterim] = useState('')
  const [active, setActive] = useState(false)
  const [sending, setSending] = useState(false)
  const [ending, setEnding] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState<Set<string>>(new Set())
  const [typed, setTyped] = useState('')
  const [demo, setDemo] = useState(false)
  const [speechOn, setSpeechOn] = useState(false)

  const bufferRef = useRef('')
  const inflight = useRef(false)
  const lastSend = useRef(Date.now())
  const listener = useRef<Listener | null>(null)
  const demoStop = useRef(false)
  const onUpdateRef = useRef(onUpdate)
  onUpdateRef.current = onUpdate
  const scrollRef = useRef<HTMLDivElement>(null)

  /** Send what has built up. Returns false if it failed (the text is kept for the next try). */
  const send = useCallback(async (): Promise<boolean> => {
    if (inflight.current || !bufferRef.current.trim()) return true
    const chunk = bufferRef.current
    bufferRef.current = ''
    inflight.current = true
    setSending(true)
    lastSend.current = Date.now()
    try {
      const res = await api.chunk(visit.id, chunk)
      onUpdateRef.current(res.answers, res.evidence, res.extra_notes)
      const keys = Object.keys(res.filled)
      if (keys.length) {
        setFlash(new Set(keys))
        window.setTimeout(() => setFlash(new Set()), 2500)
      }
      setError(res.ai_error ? t('l.ai_busy') : '')
      return true
    } catch (e) {
      bufferRef.current = chunk + (bufferRef.current ? `\n${bufferRef.current}` : '')
      setError(e instanceof ApiError && e.status === 503 ? t('l.ai_loading') : (e as Error).message)
      return false
    } finally {
      inflight.current = false
      setSending(false)
    }
  }, [visit.id, t])

  const maybeSend = useCallback(() => {
    const len = bufferRef.current.trim().length
    if (len && (len >= CHUNK_CHARS || Date.now() - lastSend.current >= CHUNK_MS)) void send()
  }, [send])

  useEffect(() => {
    const id = window.setInterval(maybeSend, 3000)
    return () => window.clearInterval(id)
  }, [maybeSend])

  const addFinal = useCallback((text: string) => {
    setLines((l) => [...l, text])
    bufferRef.current += (bufferRef.current ? '\n' : '') + text
    maybeSend()
  }, [maybeSend])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines, interim])

  useEffect(() => () => {
    listener.current?.stop()
    demoStop.current = true
  }, [])

  const startListening = () => {
    setError('')
    const l = new Listener('hi-IN', {
      onFinal: addFinal, onInterim: setInterim, onActive: setActive, onSpeech: setSpeechOn,
      onError: (e) => setError(sttErrorText(e)),
    })
    listener.current = l
    l.start()
  }
  const stopListening = () => {
    listener.current?.stop()
    listener.current = null
  }

  const playDemo = async () => {
    demoStop.current = false
    setDemo(true)
    for (const line of template.demo_transcript ?? []) {
      if (demoStop.current) break
      addFinal(line)
      await sleep(DEMO_LINE_MS)
    }
    setDemo(false)
  }

  const end = async () => {
    demoStop.current = true
    stopListening()
    setEnding(true)
    for (let i = 0; i < 600 && (bufferRef.current.trim() || inflight.current); i++) {
      if (inflight.current) await sleep(500)
      else if (!(await send())) {
        setEnding(false)
        return // keep the text; the ASHA can press End again
      }
    }
    setEnding(false)
    onEnd()
  }

  return (
    <div className="listen">
      <div className="consent-badge"><ShieldCheck size={15} /> {t('l.consent')}</div>
      <AlertList alerts={dangerAlerts(template, answers, ctx)} actions />

      <div className="run-grid">
        <div className="transcript-col">
          <div className="card listen-card">
            <MicViz active={active} hearing={speechOn || Boolean(interim)} onClick={active ? stopListening : sttSupported() && !demo ? startListening : undefined} />
            <div className="mic-status">
              {active ? t('g.listening') : demo ? t('l.sample_on') : t('l.mic_off')}
              {sending && <span className="sending"><Loader2 size={15} className="spin" /> {t('l.ai_filling')}</span>}
            </div>
            <div className="controls center">
              {!active ? (
                <button className="btn primary" onClick={startListening} disabled={!sttSupported() || demo || ending}>
                  <Play size={18} /> {t('l.start')}
                </button>
              ) : (
                <button className="btn danger" onClick={stopListening}><Pause size={18} /> {t('l.pause')}</button>
              )}
              {template.demo_transcript && (
                <button className="btn ghost" disabled={active || ending} onClick={demo ? () => (demoStop.current = true) : playDemo}>
                  {demo ? <><Square size={16} /> {t('l.stop_sample')}</> : <><Play size={16} /> {t('l.sample')}</>}
                </button>
              )}
            </div>
          </div>

          <div className="transcript card" ref={scrollRef}>
            {lines.length === 0 && !interim && <p className="muted">{t('l.placeholder')}</p>}
            {lines.map((l, i) => <p key={i} lang="hi">{l}</p>)}
            {interim && <p className="interim" lang="hi">{interim}</p>}
          </div>

          <form className="type-in" onSubmit={(e) => {
            e.preventDefault()
            if (typed.trim()) { addFinal(typed.trim()); setTyped('') }
          }}>
            <input placeholder={t('l.type')} value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button className="btn ghost" type="submit"><Send size={16} /></button>
          </form>

          {error && <div className="notice warn">{error}</div>}
          {notes.length > 0 && (
            <div className="emergency">
              <b>{t('l.other')}</b>
              <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
          <button className="btn primary big" onClick={end} disabled={ending}>
            {ending ? <><Loader2 size={18} className="spin" /> {t('l.finishing')}</> : <><CheckCircle2 size={18} /> {t('l.end')}</>}
          </button>
        </div>
        <FieldBoard template={template} answers={answers} evidence={evidence} flash={flash} ctx={ctx} />
      </div>
    </div>
  )
}
