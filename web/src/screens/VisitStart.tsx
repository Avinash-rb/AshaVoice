import { ArrowLeft, Ear, Mic, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import MicViz from '../components/MicViz'
import { ErrorBox, Loading, OriginNote, VisitHeader } from '../components/Misc'
import { go, useLoad } from '../hooks'
import { useT } from '../i18n'
import { listenOnce, sttErrorText, sttSupported } from '../voice/stt'

const YES = new Set(['हाँ', 'हां', 'हा', 'हो', 'होय', 'जी', 'ठीक', 'ज़रूर', 'जरूर', 'बिल्कुल', 'बिलकुल',
  'haan', 'han', 'ha', 'ji', 'ho', 'hoy', 'yes', 'ok', 'okay', 'theek'])
const NO = new Set(['नहीं', 'नही', 'नाही', 'नको', 'मत', 'nahi', 'nahin', 'no', 'nako'])

/** A clear spoken "yes" with no "no" in it. Whole words only (\b doesn't work for Devanagari). */
function isClearYes(text: string): boolean {
  const words = text.toLowerCase().replace(/[,.।!?]/g, ' ').split(/\s+/).filter(Boolean)
  return words.some((w) => YES.has(w)) && !words.some((w) => NO.has(w))
}

export default function VisitStart({ id }: { id: number }) {
  const { t } = useT()
  const { data: visit, error, reload } = useLoad(() => api.visit(id), [id])
  const [consent, setConsent] = useState(false)
  const [consentText, setConsentText] = useState('')
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!visit) return <Loading />

  if (visit.status === 'done') {
    return (
      <div className="page">
        <VisitHeader visit={visit} />
        <p>{t('vs.done')}</p>
        <a className="btn primary" href={`#/visit/${visit.id}/report`}>{t('report')}</a>
      </div>
    )
  }

  const recordConsent = async () => {
    setMsg('')
    setListening(true)
    try {
      const { text, alternatives } = await listenOnce('hi-IN', { onInterim: setConsentText }).promise
      setConsentText(text)
      if ([text, ...alternatives].some((s) => s && isClearYes(s))) setConsent(true)
      else setMsg(text ? t('vs.no_yes') : t('vs.nothing'))
    } catch (e) {
      setMsg(sttErrorText((e as Error).message))
    } finally {
      setListening(false)
    }
  }

  const start = async (mode: 'guided' | 'listen') => {
    setBusy(true)
    setMsg('')
    try {
      await api.start(id, { mode, consent: mode === 'listen' ? consent : undefined, consent_text: consentText || undefined })
      go(`/visit/${id}/run`)
    } catch (e) {
      setMsg((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <a href={`#/patients/${visit.beneficiary.id}`} className="back"><ArrowLeft size={16} /> {visit.beneficiary.name}</a>
      <VisitHeader visit={visit} />
      <OriginNote visit={visit} />

      {visit.status === 'in_progress' && (
        <div className="notice">
          {t('vs.started')} <a href={`#/visit/${id}/run`}>{t('continue')}</a> · <a href={`#/visit/${id}/review`}>{t('r.title')}</a>
        </div>
      )}
      {!sttSupported() && <div className="notice warn">{sttErrorText('not-supported')}</div>}

      <div className="mode-cards">
        <div className="mode card">
          <span className="mode-ico"><Mic size={26} /></span>
          <h2>{t('vs.ask_title')}</h2>
          <p className="muted">{t('vs.ask_desc')}</p>
          <button className="btn primary big" disabled={busy} onClick={() => start('guided')}>{t('vs.ask_btn')}</button>
        </div>

        <div className="mode card">
          <span className="mode-ico"><Ear size={26} /></span>
          <h2>{t('vs.listen_title')}</h2>
          <p className="muted">{t('vs.listen_desc')}</p>
          <div className="consent">
            <p><ShieldCheck size={16} /> {t('vs.consent_q')}</p>
            <div className="consent-row">
              {listening && <MicViz active size="md" hearing={Boolean(consentText)} />}
              <button className="btn ghost" onClick={recordConsent} disabled={listening || !sttSupported()}>
                <Mic size={16} /> {listening ? t('vs.listening') : t('vs.record_consent')}
              </button>
              <label className="check">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {t('vs.agreed')}
              </label>
            </div>
            {consentText && <div className="quote">“{consentText}”</div>}
          </div>
          <button className="btn primary big" disabled={busy || !consent} onClick={() => start('listen')}>{t('vs.listen_btn')}</button>
        </div>
      </div>
      {msg && <div className="notice warn">{msg}</div>}
    </div>
  )
}
