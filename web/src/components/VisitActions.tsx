import { MessageCircle, Square, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth'
import { dateOf, fmtDate, formatValue, todayIso } from '../format'
import { useT } from '../i18n'
import type { VisitDetail } from '../types'
import { adviceIntro } from '../voice/speech'
import { speak, stopSpeaking } from '../voice/tts'

/** Reads the advice and referral messages aloud in Hindi, for the family to hear. */
export function SpeakAdvice({ visit }: { visit: VisitDetail }) {
  const { t } = useT()
  const [on, setOn] = useState(false)
  const run = useRef(0)
  useEffect(() => () => { run.current++; stopSpeaking() }, [])
  if (!visit.alerts.length) return null

  const start = async () => {
    const token = ++run.current
    setOn(true)
    for (const line of [adviceIntro, ...visit.alerts.map((a) => a.msg.hi ?? '')]) {
      if (token !== run.current) return
      await speak(line, 'hi-IN') // one message at a time: long utterances get cut off in Chrome
    }
    if (token === run.current) setOn(false)
  }
  const stop = () => { run.current++; stopSpeaking(); setOn(false) }

  return (
    <button className="btn ghost" onClick={on ? stop : start}>
      {on ? <Square size={16} /> : <Volume2 size={16} />} {on ? t('done.stop') : t('done.speak')}
    </button>
  )
}

/** Opens WhatsApp with a ready referral note (no WhatsApp API or key: a wa.me share link). */
export function WhatsAppReferral({ visit }: { visit: VisitDetail }) {
  const { t } = useT()
  const { user } = useAuth()
  const serious = visit.alerts.filter((a) => a.severity !== 'advise')
  if (!serious.length) return null

  const readings = visit.template.fields
    .filter((f) => (f.type === 'number' || f.type === 'bp') && visit.answers[f.key] != null)
    .map((f) => `• ${f.label.hi}: ${formatValue(f, visit.answers[f.key], 'hi')}`)
  const lines = [
    `🚨 रेफरल / Referral: ${visit.beneficiary.name}`,
    `परिवार: ${visit.household.head_name}, ${visit.household.village}`,
    `भ्रमण: ${visit.template_title.hi} · ${visit.seq_label} · ${fmtDate(dateOf(visit.done_at ?? todayIso()), 'hi', true)}`,
    '',
    'खतरे के लक्षण:',
    ...serious.map((a) => `• ${a.msg.hi}`),
    ...(readings.length ? ['', 'माप:', ...readings] : []),
    '',
    `– आशा ${user?.name ?? ''} (${user?.code ?? ''})`,
  ].filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
  const href = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`

  return (
    <a className="btn whatsapp" href={href} target="_blank" rel="noreferrer">
      <MessageCircle size={16} /> {t('done.whatsapp')}
    </a>
  )
}
