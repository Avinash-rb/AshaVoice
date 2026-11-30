import { useT } from '../i18n'
import { formatValue } from '../format'
import { visibleFields } from '../rules'
import type { Answers, EvidenceMap, Template, VisitContext } from '../types'

interface Props {
  template: Template
  answers: Answers
  evidence: EvidenceMap
  flash?: Set<string>
  current?: string
  ctx?: VisitContext
}

/** The form as it fills in: label, value and the words it came from. */
export default function FieldBoard({ template, answers, evidence, flash, current, ctx }: Props) {
  const { t, L, lang } = useT()
  const fields = visibleFields(template, answers, ctx)
  const filled = fields.filter((f) => answers[f.key] != null).length
  return (
    <div className="board">
      <div className="board-head">
        <span>{L(template.title)}</span>
        <span className="count">{filled}/{fields.length}</span>
      </div>
      <div className="board-progress"><div style={{ width: `${(100 * filled) / Math.max(fields.length, 1)}%` }} /></div>
      {fields.map((f) => {
        const v = answers[f.key]
        const ev = evidence[f.key]
        const cls = ['row', v != null ? 'filled' : '', flash?.has(f.key) ? 'flash' : '', current === f.key ? 'current' : ''].join(' ')
        return (
          <div key={f.key} className={cls}>
            <div className="lbl">{L(f.label)}</div>
            <div className="val">
              {formatValue(f, v, lang)}
              {ev?.check && <span className="chip warn">{t('fb.check')}</span>}
              {v != null && ev?.source && <span className={`chip src ${ev.source}`}>{t(`src.${ev.source}`)}</span>}
            </div>
            {v != null && ev?.quote && <div className="quote">“{ev.quote}”</div>}
          </div>
        )
      })}
    </div>
  )
}
