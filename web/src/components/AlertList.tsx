import { AlertOctagon, AlertTriangle, Ambulance, Info, Phone } from 'lucide-react'
import { useT } from '../i18n'
import type { Alert } from '../types'

const ICON = { refer: AlertOctagon, watch: AlertTriangle, advise: Info } as const

/** Danger signs: always icon + label + text, never colour alone. */
export default function AlertList({ alerts, actions = false, compact = false }: {
  alerts: Alert[]
  actions?: boolean
  compact?: boolean
}) {
  const { t, L } = useT()
  if (!alerts.length) return null
  const refer = alerts.some((a) => a.severity === 'refer')
  return (
    <div className={`alerts ${compact ? 'compact' : ''}`}>
      {alerts.map((a) => {
        const Icon = ICON[a.severity]
        return (
          <div key={a.id} className={`alert ${a.severity}`}>
            <Icon size={compact ? 16 : 20} className="ico" />
            <div>
              <span className="sev">{t(`al.${a.severity}`)}</span> {L(a.msg)}
            </div>
          </div>
        )
      })}
      {actions && refer && (
        <div className="alert-actions">
          <a className="btn danger" href="tel:108"><Ambulance size={18} /> {t('al.ambulance')}</a>
          <a className="btn ghost" href="tel:102"><Phone size={18} /> 102</a>
        </div>
      )}
    </div>
  )
}
