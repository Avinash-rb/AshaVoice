import { BarChart3, CalendarCheck, ClipboardList, IndianRupee, LogOut, RotateCcw, Stethoscope, Users } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useT, type Key } from '../i18n'
import type { Health } from '../types'
import { useToast } from './Toast'

const NAV: { path: string; key: Key; icon: typeof Users; match: RegExp }[] = [
  { path: '/', key: 'nav.today', icon: CalendarCheck, match: /^\/($|visit|household)/ },
  { path: '/patients', key: 'nav.patients', icon: Users, match: /^\/patients/ },
  { path: '/records', key: 'nav.records', icon: ClipboardList, match: /^\/records/ },
  { path: '/analytics', key: 'nav.analytics', icon: BarChart3, match: /^\/analytics/ },
  { path: '/claims', key: 'nav.incentives', icon: IndianRupee, match: /^\/claims/ },
]

export function LangToggle() {
  const { lang, setLang } = useT()
  return (
    <div className="lang" role="group" aria-label="Language">
      <button className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')} lang="hi">हिं</button>
      <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')} lang="en">EN</button>
    </div>
  )
}

function AiStatus() {
  const { t } = useT()
  const [health, setHealth] = useState<Health | null>(null)
  const [down, setDown] = useState(false)
  useEffect(() => {
    let alive = true
    const poll = () =>
      api.health()
        .then((h) => { if (alive) { setHealth(h); setDown(false) } })
        .catch(() => alive && setDown(true))
    poll()
    const id = window.setInterval(poll, 15000)
    return () => { alive = false; window.clearInterval(id) }
  }, [])
  let s = { cls: 'amber', text: t('ai.loading') }
  if (down) s = { cls: 'red', text: t('server.offline') }
  else if (health?.llm.model_ready) s = { cls: 'green', text: t('ai.ready') }
  else if (health && !health.llm.up) s = { cls: 'red', text: t('ai.offline') }
  else if (health) s = { cls: 'amber', text: t('ai.downloading') }
  return <span className={`pill ${s.cls}`} title={health?.llm.model}>{s.text}</span>
}

function UserMenu() {
  const { user, logout } = useAuth()
  const { t } = useT()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  if (!user) return null
  const reset = async () => {
    setOpen(false)
    if (!window.confirm(t('reset_confirm'))) return
    await api.reset()
    toast(t('reset_done'))
    window.location.hash = '/'
    window.dispatchEvent(new Event('data:changed'))
  }
  return (
    <div className="usermenu" ref={ref}>
      <button className="avatar-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="avatar sm">{user.name.slice(0, 1)}</span>
        <span className="who"><b>{user.name}</b><small>{user.code} · {user.village}</small></span>
      </button>
      {open && (
        <div className="menu">
          <button onClick={reset}><RotateCcw size={16} /> {t('reset_demo')}</button>
          <button onClick={() => void logout()}><LogOut size={16} /> {t('logout')}</button>
        </div>
      )}
    </div>
  )
}

export default function Layout({ path, children }: { path: string; children: ReactNode }) {
  const { t } = useT()
  return (
    <div className="shell">
      <aside className="sidebar">
        <a href="#/" className="brand">
          <span className="logo"><Stethoscope size={20} /></span>
          <span>{t('app.name')}<small>{t('app.tagline')}</small></span>
        </a>
        <nav>
          {NAV.map((n) => (
            <a key={n.path} href={`#${n.path}`} className={n.match.test(path) ? 'on' : ''}>
              <n.icon size={19} /> {t(n.key)}
            </a>
          ))}
        </nav>
        <div className="sidebar-foot"><UserMenu /></div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <a href="#/" className="brand mobile-only">
            <span className="logo"><Stethoscope size={18} /></span>
            <span>{t('app.name')}</span>
          </a>
          <div className="topbar-right">
            <AiStatus />
            <LangToggle />
            <div className="mobile-only"><UserMenu /></div>
          </div>
        </header>
        <main>{children}</main>
      </div>

      <nav className="bottomnav">
        {NAV.map((n) => (
          <a key={n.path} href={`#${n.path}`} className={n.match.test(path) ? 'on' : ''}>
            <n.icon size={20} />
            <span>{t(n.key)}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}
