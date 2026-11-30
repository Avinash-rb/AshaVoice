import { Mic, MicOff } from 'lucide-react'
import { useT } from '../i18n'

interface Props {
  active: boolean // the mic is listening
  hearing?: boolean // the browser detected speech / recognised words
  speaking?: boolean // the app itself is talking
  size?: 'md' | 'lg'
  onClick?: () => void
}

const BARS = 9

/**
 * Animated microphone. Driven by the recogniser's own events (speech detected, words heard)
 * instead of opening the mic a second time, which can interfere with recognition on some
 * Windows audio drivers.
 */
export default function MicViz({ active, hearing = false, speaking = false, size = 'lg', onClick }: Props) {
  const { t } = useT()
  const state = speaking ? 'speaking' : active ? (hearing ? 'hearing' : 'on') : 'off'
  const lvl = state === 'hearing' ? 0.75 : state === 'on' ? 0.3 : 0

  return (
    <div className={`micviz ${size} ${state} sim`} aria-live="polite">
      <button type="button" className="mic-core" onClick={onClick} aria-label={active ? 'Microphone on' : 'Microphone off'}
        style={{ ['--lvl' as string]: lvl.toFixed(2) }}>
        <span className="ring r1" />
        <span className="ring r2" />
        <span className="ring r3" />
        <span className="mic-btn">{active || speaking ? <Mic size={size === 'lg' ? 34 : 22} /> : <MicOff size={size === 'lg' ? 30 : 20} />}</span>
      </button>
      <div className="mic-bars" aria-hidden>
        {Array.from({ length: BARS }, (_, i) => {
          const centre = 1 - Math.abs(i - (BARS - 1) / 2) / ((BARS - 1) / 2)
          const h = active ? 6 + 30 * lvl * (0.45 + 0.55 * centre) : 4
          return <span key={i} style={{ height: `${h}px`, animationDelay: `${i * 90}ms` }} />
        })}
      </div>
      {state === 'on' && <div className="mic-label speak">{t('mic.speak')}</div>}
      {state === 'hearing' && <div className="mic-label">{t('mic.hearing')}</div>}
    </div>
  )
}
