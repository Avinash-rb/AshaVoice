import { ClipboardList, Ear, FileText, Mic, Search, Siren } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import { Empty, ErrorBox, Loading, PageHead } from '../components/Misc'
import { dateOf, fmtDate } from '../format'
import { useDebounced, useLoad } from '../hooks'
import { useT } from '../i18n'

export default function Records() {
  const { t, L, lang } = useT()
  const [q, setQ] = useState('')
  const [template, setTemplate] = useState('')
  const [month, setMonth] = useState('')
  const [alerts, setAlerts] = useState(false)
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const templates = useLoad(() => api.templates(), [])
  const { data, error, reload } = useLoad(() => api.records({ q: dq, template, month, alerts, page }), [dq, template, month, alerts, page])
  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1) }

  return (
    <div className="page wide">
      <PageHead title={t('records.title')} sub={t('records.sub')} />
      <div className="toolbar">
        <div className="search">
          <Search size={18} />
          <input value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder={t('patients.search')} />
        </div>
        <select value={template} onChange={(e) => reset(setTemplate)(e.target.value)}>
          <option value="">{t('records.form_all')}</option>
          {templates.data?.map((tp) => <option key={tp.id} value={tp.id}>{L(tp.title)}</option>)}
        </select>
        <input type="month" value={month} onChange={(e) => reset(setMonth)(e.target.value)} aria-label={t('claims.month')} />
        <label className="check small">
          <input type="checkbox" checked={alerts} onChange={(e) => reset(setAlerts)(e.target.checked)} /> {t('records.alerts_only')}
        </label>
      </div>

      {error && <ErrorBox msg={error} retry={reload} />}
      {!data && !error && <Loading rows={8} />}
      {data && data.items.length === 0 && <Empty icon={ClipboardList} text={t('records.empty')} />}
      {data && data.items.length > 0 && (
        <>
          <p className="muted small">{t('records.count', { n: data.total })}</p>
          <div className="table-wrap card">
            <table className="data records">
              <thead>
                <tr>
                  <th>{t('records.date')}</th>
                  <th>{t('records.patient')}</th>
                  <th>{t('records.form')}</th>
                  <th>{t('records.alerts')}</th>
                  <th>{t('records.captured')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((v) => (
                  <tr key={v.id}>
                    <td className="nowrap">{v.done_at ? fmtDate(dateOf(v.done_at), lang, true) : '—'}</td>
                    <td><a href={`#/patients/${v.beneficiary.id}`}><b>{v.beneficiary.name}</b></a>
                      <div className="muted small">{v.household.head_name}</div></td>
                    <td>{L(v.template_title)}<div className="muted small">{v.seq_label}</div></td>
                    <td>{v.alerts.length ? (
                      <div className="alert-chips">
                        {v.alerts.slice(0, 2).map((a) => (
                          <span key={a.id} className={`chip ${a.severity === 'refer' ? 'danger' : a.severity === 'watch' ? 'warn' : 'info'}`}>
                            {a.severity === 'refer' && <Siren size={11} />} {L(a.msg).split(/[:(]/)[0]}
                          </span>
                        ))}
                        {v.alerts.length > 2 && <span className="chip">+{v.alerts.length - 2}</span>}
                      </div>
                    ) : <span className="muted">—</span>}</td>
                    <td className="nowrap">
                      {v.mode === 'listen' ? <Ear size={15} /> : <Mic size={15} />}{' '}
                      {v.sources.filter((s) => s !== 'seed').map((s) => <span key={s} className={`chip src ${s}`}>{t(`src.${s}`)}</span>)}
                      {v.sources.includes('seed') && <span className="chip src seed">{t('src.seed')}</span>}
                    </td>
                    <td><a className="btn ghost small" href={`#/visit/${v.id}/report`}><FileText size={14} /> {t('report')}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="pager">
              <button className="btn ghost small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t('records.prev')}</button>
              <span>{page} / {pages}</span>
              <button className="btn ghost small" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{t('records.next')}</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
