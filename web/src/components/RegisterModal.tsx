import { Baby, HeartPulse, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { fmtDate, localIso, parseDate, todayIso } from '../format'
import { useLoad } from '../hooks'
import { useT } from '../i18n'
import Modal from './Modal'
import { useToast } from './Toast'

type Kind = 'pregnant' | 'woman' | 'child'

const daysAgo = (n: number) => localIso(new Date(Date.now() - n * 86_400_000))

export default function RegisterModal({ onClose, onDone, householdId }: {
  onClose: () => void
  onDone: (patientId: number) => void
  householdId?: number
}) {
  const { t, lang } = useT()
  const toast = useToast()
  const hh = useLoad(() => api.households(), [])
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [hid, setHid] = useState<number | ''>(householdId ?? '')
  const [head, setHead] = useState('')
  const [village, setVillage] = useState('')
  const [hphone, setHphone] = useState('')
  const [kind, setKind] = useState<Kind>('pregnant')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [lmp, setLmp] = useState('')
  const [dob, setDob] = useState('')
  const [motherId, setMotherId] = useState<number | ''>('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (hh.data && hh.data.length === 0) setMode('new')
  }, [hh.data])

  const household = hh.data?.find((h) => h.id === hid)
  const mothers = household?.members.filter((m) => m.kind === 'woman') ?? []
  const edd = lmp ? fmtDate(localIso(new Date(parseDate(lmp).getTime() + 280 * 86_400_000)), lang, true) : ''

  const submit = async () => {
    setErr('')
    setBusy(true)
    try {
      let id = hid
      if (mode === 'new') {
        const h = await api.createHousehold({ head_name: head.trim(), village: village.trim() || undefined, phone: hphone.trim() || undefined })
        id = h.id
      }
      if (!id) throw new Error(t('reg.choose'))
      const m = await api.addMember(id, {
        kind: kind === 'child' ? 'child' : 'woman',
        name: name.trim(),
        phone: phone.trim() || undefined,
        lmp: kind === 'pregnant' && lmp ? lmp : undefined,
        dob: kind === 'child' ? dob : undefined,
        mother_id: kind === 'child' && motherId ? motherId : undefined,
      })
      toast(t('reg.done', { n: m.visits_scheduled }))
      window.dispatchEvent(new Event('data:changed'))
      onDone(m.id)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  const kinds: [Kind, typeof Baby, string][] = [
    ['pregnant', HeartPulse, t('kind.pregnant')],
    ['woman', UserRound, t('kind.woman')],
    ['child', Baby, t('kind.child')],
  ]

  return (
    <Modal title={t('reg.title')} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <fieldset>
          <legend>{t('reg.household')}</legend>
          {!householdId && (
            <div className="seg">
              <button type="button" className={mode === 'existing' ? 'on' : ''} onClick={() => setMode('existing')}
                disabled={!hh.data?.length}>{t('reg.existing')}</button>
              <button type="button" className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>{t('reg.new')}</button>
            </div>
          )}
          {mode === 'existing' ? (
            <label className="field">
              <span>{t('reg.choose')}</span>
              <select value={hid} onChange={(e) => setHid(e.target.value ? Number(e.target.value) : '')} required
                disabled={Boolean(householdId)}>
                <option value="">—</option>
                {hh.data?.map((h) => (
                  <option key={h.id} value={h.id}>{h.head_name} ({h.members.map((m) => m.name).join(', ') || '—'})</option>
                ))}
              </select>
            </label>
          ) : (
            <div className="grid2">
              <label className="field"><span>{t('reg.head')}</span>
                <input value={head} onChange={(e) => setHead(e.target.value)} required minLength={2} maxLength={80} /></label>
              <label className="field"><span>{t('reg.village')} <i>({t('optional')})</i></span>
                <input value={village} onChange={(e) => setVillage(e.target.value)} maxLength={80} /></label>
              <label className="field"><span>{t('reg.phone')} <i>({t('optional')})</i></span>
                <input value={hphone} onChange={(e) => setHphone(e.target.value)} inputMode="tel" pattern="[0-9+ \-]{6,15}" /></label>
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend>{t('reg.who')}</legend>
          <div className="kind-pick">
            {kinds.map(([k, Icon, label]) => (
              <button type="button" key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
                <Icon size={22} /> {label}
              </button>
            ))}
          </div>
          <div className="grid2">
            <label className="field"><span>{t('reg.name')}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80}
                placeholder={kind === 'child' ? 'Baby of …' : ''} /></label>
            {kind !== 'child' && (
              <label className="field"><span>{t('reg.phone')} <i>({t('optional')})</i></span>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" pattern="[0-9+ \-]{6,15}" /></label>
            )}
            {kind === 'pregnant' && (
              <label className="field"><span>{t('reg.lmp')}</span>
                <input type="date" value={lmp} onChange={(e) => setLmp(e.target.value)} required min={daysAgo(300)} max={todayIso()} />
                {edd && <small className="muted">{t('reg.edd_hint', { date: edd })}</small>}
              </label>
            )}
            {kind === 'child' && (
              <>
                <label className="field"><span>{t('reg.dob')}</span>
                  <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} required min={daysAgo(5 * 365)} max={todayIso()} /></label>
                <label className="field"><span>{t('reg.mother')}</span>
                  <select value={motherId} onChange={(e) => setMotherId(e.target.value ? Number(e.target.value) : '')}>
                    <option value="">{mode === 'new' || !mothers.length ? t('reg.no_mother') : '—'}</option>
                    {mothers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </label>
              </>
            )}
          </div>
        </fieldset>

        {err && <div className="notice warn">{err}</div>}
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose}>{t('cancel')}</button>
          <button className="btn primary" disabled={busy}>{t('reg.submit')}</button>
        </div>
      </form>
    </Modal>
  )
}
