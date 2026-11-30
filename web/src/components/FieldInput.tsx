import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import type { Field } from '../types'

interface Props {
  field: Field
  value: unknown
  onChange: (value: unknown) => void
}

/** Tap / keypad entry for one field. Used as a fallback in guided mode and for edits on review. */
export default function FieldInput({ field, value, onChange }: Props) {
  const { t, L } = useT()
  switch (field.type) {
    case 'yesno':
      return (
        <div className="seg">
          <button type="button" className={value === true ? 'on yes' : ''} onClick={() => onChange(true)}>
            {t('yes')}
          </button>
          <button type="button" className={value === false ? 'on no' : ''} onClick={() => onChange(false)}>
            {t('no')}
          </button>
        </div>
      )
    case 'choice':
      return (
        <div className="seg wrap">
          {field.options?.map((o) => (
            <button key={o.key} type="button" className={value === o.key ? 'on' : ''} onClick={() => onChange(o.key)}>
              {L(o.label)}
            </button>
          ))}
        </div>
      )
    case 'number':
      return <NumberInput field={field} value={value as number | null} onChange={onChange} />
    case 'bp':
      return <BpInput value={value as { sys: number; dia: number } | null} onChange={onChange} />
    default:
      return (
        <input
          className="text-in"
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      )
  }
}

function NumberInput({ field, value, onChange }: { field: Field; value: number | null; onChange: (v: unknown) => void }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  // Only sync from outside when the value really changed, so typing "2." isn't reset to "2".
  useEffect(() => {
    setText((t) => (t !== '' && parseFloat(t) === value ? t : value == null ? '' : String(value)))
  }, [value])
  const commit = (t: string) => {
    const n = parseFloat(t)
    if (t.trim() === '') onChange(null)
    else if (!Number.isNaN(n)) onChange(n)
  }
  return (
    <div className="num-in">
      <input
        type="number"
        inputMode="decimal"
        step="any"
        min={field.min}
        max={field.max}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          commit(e.target.value)
        }}
      />
      {field.unit && <span className="unit">{field.unit}</span>}
    </div>
  )
}

function BpInput({ value, onChange }: { value: { sys: number; dia: number } | null; onChange: (v: unknown) => void }) {
  const [sys, setSys] = useState(value ? String(value.sys) : '')
  const [dia, setDia] = useState(value ? String(value.dia) : '')
  useEffect(() => {
    setSys(value ? String(value.sys) : '')
    setDia(value ? String(value.dia) : '')
  }, [value])
  const commit = (s: string, d: string) => {
    const a = parseInt(s, 10)
    const b = parseInt(d, 10)
    if (!s && !d) onChange(null)
    else if (a > 0 && b > 0) onChange({ sys: a, dia: b })
  }
  return (
    <div className="num-in">
      <input type="number" inputMode="numeric" placeholder="120" value={sys}
        onChange={(e) => { setSys(e.target.value); commit(e.target.value, dia) }} />
      <span className="unit">/</span>
      <input type="number" inputMode="numeric" placeholder="80" value={dia}
        onChange={(e) => { setDia(e.target.value); commit(sys, e.target.value) }} />
      <span className="unit">mmHg</span>
    </div>
  )
}
