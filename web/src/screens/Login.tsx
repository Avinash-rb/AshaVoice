import { KeyRound, LogIn, ShieldCheck, Stethoscope, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { LangToggle } from '../components/Layout'
import { useT } from '../i18n'

export default function Login() {
  const { login } = useAuth()
  const { t } = useT()
  const [code, setCode] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [demo, setDemo] = useState<{ code: string; pin: string; name: string; village: string }[]>([])

  useEffect(() => {
    api.demoAccounts().then((d) => setDemo(d.accounts)).catch(() => {})
  }, [])

  const submit = async (c = code, p = pin) => {
    setBusy(true)
    setError('')
    try {
      await login(c, p)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-lang"><LangToggle /></div>
      <div className="login-card">
        <div className="login-brand">
          <span className="logo big"><Stethoscope size={30} /></span>
          <h1>{t('app.name')}</h1>
          <p className="muted">{t('app.tagline')}</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void submit() }}>
          <h2>{t('login.title')}</h2>
          <p className="muted small">{t('login.subtitle')}</p>
          <label className="field">
            <span>{t('login.id')}</span>
            <div className="input-ico">
              <UserRound size={18} />
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ASHA1001"
                autoComplete="username" autoCapitalize="characters" required minLength={3} />
            </div>
          </label>
          <label className="field">
            <span>{t('login.pin')}</span>
            <div className="input-ico">
              <KeyRound size={18} />
              <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} type="password"
                inputMode="numeric" autoComplete="current-password" placeholder="••••" required minLength={4} />
            </div>
          </label>
          {error && <div className="notice warn">{error}</div>}
          <button className="btn primary big" disabled={busy}><LogIn size={18} /> {t('login.submit')}</button>
        </form>

        {demo.length > 0 && (
          <div className="demo-logins">
            <div className="muted small"><b>{t('login.demo')}</b> · {t('login.demo_hint')}</div>
            {demo.map((d) => (
              <button key={d.code} className="demo-login" onClick={() => { setCode(d.code); setPin(d.pin); void submit(d.code, d.pin) }}>
                <span className="avatar sm">{d.name.slice(0, 1)}</span>
                <span><b>{d.name}</b><small>{d.code} · PIN {d.pin} · {d.village}</small></span>
              </button>
            ))}
          </div>
        )}
        <p className="privacy"><ShieldCheck size={15} /> {t('login.privacy')}</p>
      </div>
    </div>
  )
}
