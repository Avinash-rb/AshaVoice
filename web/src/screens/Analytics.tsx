import { AlertOctagon, AlertTriangle, Clock, IndianRupee, Info, Timer, Users } from 'lucide-react'
import { api } from '../api'
import { ChartCard, ColumnChart, HBarChart, Meter, SegmentedBar, SERIES } from '../components/Charts'
import { Avatar, ErrorBox, Loading, PageHead, RiskBadge, StatTile } from '../components/Misc'
import { fmtDate, fmtTime, monthLabel, rupees } from '../format'
import { useLoad } from '../hooks'
import { useT, type Key } from '../i18n'

const ORDER = ['hbnc_visit', 'anc_visit']

export default function AnalyticsPage() {
  const { t, L, lang } = useT()
  const { data: a, error, reload } = useLoad(() => api.analytics(), [])
  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!a) return <Loading rows={8} />

  const tids = [...ORDER.filter((x) => x in a.templates), ...Object.keys(a.templates).filter((x) => !ORDER.includes(x))]
  const series = tids.map((tid, i) => ({ key: tid, name: L(a.templates[tid]), color: SERIES[i] }))
  const weekly = a.per_week.map((w) => ({
    label: fmtDate(w.week_start, lang),
    tipLabel: t('an.week_of', { date: fmtDate(w.week_start, lang) }),
    values: Object.fromEntries(tids.map((tid) => [tid, Number(w[tid] ?? 0)])),
  }))
  const srcParts = [
    { name: t('src.parser'), value: a.sources.parser ?? 0, color: SERIES[0] },
    { name: t('src.ai'), value: a.sources.ai ?? 0, color: SERIES[1] },
    { name: t('src.manual'), value: a.sources.manual ?? 0, color: SERIES[2] },
  ]
  const srcTotal = srcParts.reduce((s, p) => s + p.value, 0)
  const k = a.kpis

  return (
    <div className="page wide analytics">
      <PageHead title={t('an.title')} sub={t('an.sub')} />
      {a.demo_history && <div className="notice"><Info size={16} /> {t('an.demo_note')}</div>}

      <div className="kpi-row">
        <div className="card hero">
          <span className="tile-label">{t('an.done_month')}</span>
          <span className="hero-value">{k.done_month}</span>
          <span className="muted small">{t('an.people')}: {k.people}</span>
        </div>
        <div className="tiles">
          <StatTile icon={Timer} tone="good" label={t('an.on_time')} value={k.on_time_rate == null ? '—' : `${k.on_time_rate}%`} />
          <StatTile icon={Clock} tone={k.overdue ? 'warn' : 'neutral'} label={t('an.overdue')} value={k.overdue} />
          <StatTile icon={AlertTriangle} tone={k.high_risk ? 'danger' : 'neutral'} label={t('an.high_risk')} value={k.high_risk}
            href="#/patients?risk=high" />
          <StatTile icon={IndianRupee} tone="brand" label={t('an.earned')} value={rupees(k.earned_month)} href="#/claims" />
        </div>
      </div>

      <div className="chart-grid">
        <ChartCard title={t('an.per_week')} sub={t('an.per_week_sub')} legend={series}
          table={{ head: [t('records.date'), ...series.map((s) => s.name), t('an.total')],
            rows: weekly.map((w) => [w.tipLabel, ...tids.map((tid) => w.values[tid]), tids.reduce((s, tid) => s + w.values[tid], 0)]) }}>
          <ColumnChart data={weekly} series={series} />
        </ChartCard>

        <ChartCard title={t('an.coverage')} sub={t('an.coverage_sub')}
          table={{ head: [t('records.form'), t('st.done'), t('st.pending'), '%'],
            rows: a.coverage.map((c) => [L(c.title), c.done, c.due, c.due ? `${Math.round((100 * c.done) / c.due)}%` : '—']) }}>
          <div className="meters">
            {[...a.coverage].sort((x, y) => tids.indexOf(x.template_id) - tids.indexOf(y.template_id)).map((c) => (
              <Meter key={c.template_id} value={c.done} max={c.due} label={L(c.title)}
                detail={`${c.done} ${t('of')} ${c.due} ${t('an.visits')} · ${t('an.overdue')}: ${c.overdue}`} />
            ))}
          </div>
        </ChartCard>

        <ChartCard title={t('an.danger')} sub={t('an.danger_sub')}
          table={{ head: [t('records.alerts'), t('records.form'), t('an.total')],
            rows: a.danger.map((d) => [`${t(`al.${d.severity}`)}: ${L(d.label)}`, L(a.templates[d.template_id]), d.count]) }}
          empty={a.danger.length ? undefined : <p className="muted">{t('an.danger_empty')}</p>}>
          <HBarChart data={a.danger.map((d) => ({
            label: L(d.label),
            value: d.count,
            icon: d.severity === 'refer'
              ? <AlertOctagon size={14} className="sev-ico refer" aria-label={t('al.refer')} />
              : <AlertTriangle size={14} className="sev-ico watch" aria-label={t('al.watch')} />,
          }))} />
        </ChartCard>

        <ChartCard title={t('an.sources')} sub={t('an.sources_sub')}
          table={{ head: [t('records.captured'), t('an.total'), '%'],
            rows: srcParts.map((p) => [p.name, p.value, srcTotal ? `${Math.round((100 * p.value) / srcTotal)}%` : '—']) }}
          empty={srcTotal ? undefined : <p className="muted">{t('an.sources_empty')}</p>}>
          <SegmentedBar parts={srcParts} />
        </ChartCard>

        <ChartCard title={t('an.incentives')} sub={t('an.incentives_sub')}
          table={{ head: [t('claims.month'), t('an.total')], rows: a.incentives.map((i) => [monthLabel(i.month, lang), rupees(i.earned)]) }}>
          <ColumnChart labelLast format={(v) => (v >= 1000 ? `₹${(v / 1000).toFixed(1)}K` : `₹${v}`)}
            series={[{ key: 'earned', name: t('an.earned'), color: SERIES[0] }]}
            data={a.incentives.map((i) => ({ label: monthLabel(i.month, lang), values: { earned: i.earned } }))} />
        </ChartCard>

        <section className="card">
          <h3>{t('an.risk_list')}</h3>
          {a.high_risk.length === 0 && <p className="muted">—</p>}
          {a.high_risk.map((p) => (
            <a key={p.id} className="risk-row" href={`#/patients/${p.id}`}>
              <Avatar kind={p.kind} risk={p.risk} />
              <div className="grow"><b>{p.name}</b><div className="muted small">{L(p.alerts[0]?.msg)}</div></div>
              <RiskBadge risk={p.risk} />
            </a>
          ))}
        </section>

        <section className="card">
          <h3>{t('an.activity')}</h3>
          <ul className="activity">
            {a.activity.map((x, i) => (
              <li key={i}><span className="dot" /> {t(`act.${x.action}` as Key)}
                <span className="muted small">{fmtTime(x.at, lang)}</span></li>
            ))}
          </ul>
          <p className="muted small"><Users size={13} /> {t('an.people')}: {k.people}</p>
        </section>
      </div>
    </div>
  )
}
