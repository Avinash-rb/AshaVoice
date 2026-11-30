import { CheckCircle2, Hourglass, IndianRupee, ListChecks, Printer, Siren } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import { Empty, ErrorBox, Loading, PageHead, Progress, StatTile } from '../components/Misc'
import { dateOf, fmtDate, rupees, todayIso } from '../format'
import { useLoad } from '../hooks'
import { useT } from '../i18n'
import type { ClaimLine } from '../types'

export default function Claims() {
  const { t, L, lang } = useT()
  const [month, setMonth] = useState(todayIso().slice(0, 7))
  const { data, error, reload } = useLoad(() => api.claims(month), [month])

  const rule = (l: { rule: string | null; progress?: { total: number } }) =>
    l.rule === 'each_visit' ? t('claims.each') : t('claims.all', { n: l.progress?.total ?? 6 })

  return (
    <div className="page wide">
      <PageHead title={t('claims.title')} sub={t('claims.sub')} actions={
        <>
          <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={t('claims.month')} />
          <button className="btn ghost" onClick={() => window.print()}><Printer size={16} /> {t('print')}</button>
        </>
      } />

      {error && <ErrorBox msg={error} retry={reload} />}
      {!data && !error && <Loading rows={6} />}
      {data && (
        <>
          <div className="tiles three">
            <StatTile icon={IndianRupee} tone="good" label={t('claims.earned')} value={rupees(data.total_earned)} />
            <StatTile icon={Hourglass} tone="warn" label={t('claims.pending')} value={rupees(data.total_pending)} />
            <StatTile icon={ListChecks} tone="brand" label={t('claims.visits')} value={data.completed.length} />
          </div>

          <section>
            <h2 className="section-title">{t('claims.lines')}</h2>
            {data.lines.length === 0 && <Empty text={t('claims.none')} />}
            <div className="cards">
              {[...data.lines].sort((a, b) => (a.status === b.status ? 0 : a.status === 'earned' ? -1 : 1)).map((l: ClaimLine, i) => (
                <div key={`${l.code}-${l.beneficiary.id}-${i}`} className={`card claim-line ${l.status}`}>
                  <div className="grow">
                    <div className="title">
                      <a href={`#/patients/${l.beneficiary.id}`}>{l.beneficiary.name}</a> · {L(l.title)}
                    </div>
                    <div className="muted small">{rule(l)} · {l.detail}</div>
                    {l.rule === 'all_scheduled_done' && (
                      <div className="claim-progress">
                        <Progress done={l.progress.done} total={l.progress.total} tone={l.status === 'earned' ? 'good' : 'warn'} />
                        <span className="small">{l.progress.done}/{l.progress.total}</span>
                      </div>
                    )}
                  </div>
                  <span className={`badge ${l.status === 'earned' ? 'good' : 'warn'}`}>
                    {l.status === 'earned' ? <CheckCircle2 size={13} /> : <Hourglass size={13} />}
                    {l.status === 'earned' ? t('claims.earned_chip') : t('claims.pending_chip')}
                  </span>
                  <span className="amount">{rupees(l.amount)}</span>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="section-title">{t('claims.completed')} <span className="count-pill">{data.completed.length}</span></h2>
            {data.completed.length === 0 ? <Empty text={t('claims.none')} /> : (
              <div className="table-wrap card">
                <table className="data">
                  <thead>
                    <tr><th>{t('records.date')}</th><th>{t('records.patient')}</th><th>{t('records.form')}</th>
                      <th>{t('claims.counts')}</th><th>{t('records.alerts')}</th><th /></tr>
                  </thead>
                  <tbody>
                    {data.completed.map((c) => (
                      <tr key={c.visit_id}>
                        <td className="nowrap">{fmtDate(dateOf(c.done_at), lang)}</td>
                        <td><a href={`#/patients/${c.beneficiary.id}`}>{c.beneficiary.name}</a></td>
                        <td>{L(c.title)} · {c.seq_label}</td>
                        <td className="small">{c.pays ? rule({ rule: c.pays }) : '—'}</td>
                        <td>{c.alerts ? <span className="chip danger"><Siren size={11} /> {c.alerts}</span> : '—'}</td>
                        <td><a className="btn ghost small" href={`#/visit/${c.visit_id}/report`}>{t('report')}</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="muted small">{data.note}</p>
        </>
      )}
    </div>
  )
}
