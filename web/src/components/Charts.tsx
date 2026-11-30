// Small SVG charts. Specs (dataviz method): bars <= 24px with a 4px rounded data end and a square
// baseline; 2px surface gap between stacked segments; 2px lines; >= 8px markers with a surface ring;
// hairline solid gridlines; text in text inks (never the series colour); a legend for 2+ series;
// hover tooltips on every mark; a table view for every chart.
import { BarChart3, Table2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '../i18n'

export const SERIES = ['#257de0', '#f47230', '#00b894'] // validated: CVD-safe adjacent, needs table relief
const GRID = '#e7e7e7'
const AXIS = '#c2c2c2'

function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(600)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.floor(e.contentRect.width))))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return step * p
}

function ticks(max: number, count = 4): number[] {
  const step = niceMax(max / count)
  const out = []
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100)
  return out
}

/** Rectangle with rounded top corners only (data end up, square baseline). */
const roundTop = (x: number, y: number, w: number, h: number, r: number) => {
  const rr = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}
const roundRight = (x: number, y: number, w: number, h: number, r: number) => {
  const rr = Math.min(r, w, h / 2)
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`
}

interface Tip { x: number; y: number; content: ReactNode }

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null
  return <div className="chart-tip" style={{ left: tip.x, top: tip.y }}>{tip.content}</div>
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.name}><i style={{ background: i.color }} /> {i.name}</span>
      ))}
    </div>
  )
}

/** Card with a title and a Chart / Table switch (the table is the accessible view). */
export function ChartCard({ title, sub, table, legend, children, empty }: {
  title: string
  sub?: string
  table: { head: string[]; rows: (string | number)[][] }
  legend?: { name: string; color: string }[]
  children: ReactNode
  empty?: ReactNode
}) {
  const { t } = useT()
  const [asTable, setAsTable] = useState(false)
  return (
    <section className="card chart-card">
      <div className="chart-head">
        <div>
          <h3>{title}</h3>
          {sub && <p className="muted small">{sub}</p>}
        </div>
        {!empty && (
          <button className="btn ghost small" onClick={() => setAsTable((v) => !v)}>
            {asTable ? <BarChart3 size={15} /> : <Table2 size={15} />} {asTable ? t('an.chart') : t('an.table')}
          </button>
        )}
      </div>
      {empty ?? (
        <>
          {legend && legend.length > 1 && !asTable && <Legend items={legend} />}
          {asTable ? (
            <div className="table-wrap">
              <table className="data">
                <thead><tr>{table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {table.rows.map((r, i) => (
                    <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === 'number' ? 'num' : ''}>{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : children}
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- columns (optionally stacked)
export function ColumnChart({ data, series, height = 220, format = (v) => String(v), labelLast = false }: {
  data: { label: string; tipLabel?: string; values: Record<string, number> }[]
  series: { key: string; name: string; color: string }[]
  height?: number
  format?: (v: number) => string
  labelLast?: boolean
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<Tip | null>(null)
  const pad = { l: 36, r: 8, t: 18, b: 26 }
  const totals = data.map((d) => series.reduce((s, x) => s + (d.values[x.key] ?? 0), 0))
  const max = niceMax(Math.max(1, ...totals))
  const iw = width - pad.l - pad.r
  const ih = height - pad.t - pad.b
  const band = iw / Math.max(data.length, 1)
  const bw = Math.min(24, band * 0.6)
  const y = (v: number) => pad.t + ih - (v / max) * ih

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
      <svg width={width} height={height} role="img">
        {ticks(max).map((tv) => (
          <g key={tv}>
            <line x1={pad.l} x2={width - pad.r} y1={y(tv)} y2={y(tv)} stroke={tv === 0 ? AXIS : GRID} strokeWidth={1} />
            <text x={pad.l - 6} y={y(tv) + 4} textAnchor="end" className="tick">{format(tv)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.l + band * i + band / 2
          let acc = 0
          const segs = series.filter((s) => (d.values[s.key] ?? 0) > 0)
          return (
            <g key={d.label}>
              {segs.map((s, k) => {
                const v = d.values[s.key]
                const top = y(acc + v)
                const h = y(acc) - top - (k > 0 ? 2 : 0) // 2px surface gap between segments
                acc += v
                const isTop = k === segs.length - 1
                return isTop
                  ? <path key={s.key} d={roundTop(cx - bw / 2, top, bw, Math.max(h, 1), 4)} fill={s.color} />
                  : <rect key={s.key} x={cx - bw / 2} y={top} width={bw} height={Math.max(h, 1)} fill={s.color} />
              })}
              {labelLast && i === data.length - 1 && totals[i] > 0 && (
                <text x={cx} y={y(totals[i]) - 6} textAnchor="middle" className="val-label">{format(totals[i])}</text>
              )}
              <text x={cx} y={height - 8} textAnchor="middle" className="tick">{d.label}</text>
              <rect x={cx - band / 2} y={pad.t} width={band} height={ih} fill="transparent"
                onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                  setTip({
                    x: e.clientX - box.left + 12, y: e.clientY - box.top - 10,
                    content: (
                      <>
                        <b>{d.tipLabel ?? d.label}</b>
                        {series.map((s) => (
                          <div key={s.key}><i style={{ background: s.color }} /> {s.name}: {format(d.values[s.key] ?? 0)}</div>
                        ))}
                      </>
                    ),
                  })
                }} />
            </g>
          )
        })}
      </svg>
      <Tooltip tip={tip} />
    </div>
  )
}

// ---------------------------------------------------------------- horizontal bars
export function HBarChart({ data, color = SERIES[0], format = (v) => String(v) }: {
  data: { label: string; value: number; icon?: ReactNode }[]
  color?: string
  format?: (v: number) => string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<{ i: number } | null>(null)
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="hbars" ref={ref}>
      {data.map((d, i) => {
        // label + 8px gap + bar + 44px for the value: exactly the measured width (no feedback growth)
        const labelW = Math.min(220, width * 0.45)
        const barMax = Math.max(40, width - labelW - 8 - 44)
        const w = Math.max(4, (d.value / max) * barMax)
        return (
          <div key={d.label} className="hbar-row" title={`${d.label}: ${format(d.value)}`}
            onMouseEnter={() => setTip({ i })} onMouseLeave={() => setTip(null)}>
            <span className="hbar-label" style={{ width: labelW }}>{d.icon}{d.label}</span>
            <svg width={barMax + 44} height={22}>
              <path d={roundRight(0, 3, w, 16, 4)} fill={color} opacity={tip && tip.i !== i ? 0.55 : 1} />
              <text x={w + 6} y={15} className="val-label">{format(d.value)}</text>
            </svg>
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- lines
export function LineChart({ series, height = 180, unit = '' }: {
  series: { name: string; color: string; points: { label: string; tipLabel?: string; value: number }[] }[]
  height?: number
  unit?: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = { l: 40, r: 52, t: 14, b: 26 }
  const all = series.flatMap((s) => s.points.map((p) => p.value))
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  const span = hi - lo || Math.max(1, hi * 0.1)
  const min = lo - span * 0.25
  const max = hi + span * 0.25
  const n = Math.max(...series.map((s) => s.points.length))
  const iw = width - pad.l - pad.r
  const ih = height - pad.t - pad.b
  const x = (i: number) => pad.l + (n === 1 ? iw / 2 : (iw * i) / (n - 1))
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min)) * ih
  const gridVals = [min + (max - min) * 0.2, min + (max - min) * 0.5, min + (max - min) * 0.8]
  const fmt = (v: number) => (Math.abs(v) >= 20 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString())
  const labels = series[0]?.points ?? []

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img"
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = e.clientX - box.left
          const i = Math.round(((px - pad.l) / Math.max(iw, 1)) * (n - 1))
          setHover(Math.max(0, Math.min(n - 1, i)))
        }}>
        {gridVals.map((g) => (
          <g key={g}>
            <line x1={pad.l} x2={width - pad.r} y1={y(g)} y2={y(g)} stroke={GRID} />
            <text x={pad.l - 6} y={y(g) + 4} textAnchor="end" className="tick">{fmt(g)}</text>
          </g>
        ))}
        {labels.map((p, i) => <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="tick">{p.label}</text>)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke={AXIS} />}
        {series.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
              points={s.points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} />
            {s.points.map((p, i) => (
              <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 5.5 : 4} fill={s.color} stroke="#fff" strokeWidth={2} />
            ))}
            {s.points.length > 0 && (
              <text x={x(s.points.length - 1) + 9} y={y(s.points[s.points.length - 1].value) + 4} className="val-label">
                {fmt(s.points[s.points.length - 1].value)}
              </text>
            )}
          </g>
        ))}
      </svg>
      {hover !== null && labels[hover] && (
        <div className="chart-tip" style={{ left: Math.min(x(hover) + 10, width - 150), top: 4 }}>
          <b>{labels[hover].tipLabel ?? labels[hover].label}</b>
          {series.map((s) => s.points[hover] && (
            <div key={s.name}><i style={{ background: s.color }} /> {s.name}: {s.points[hover].value} {unit}</div>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- meter & segmented bar
export function Meter({ value, max, label, detail }: { value: number; max: number; label: string; detail: string }) {
  const pct = max ? Math.round((100 * value) / max) : 0
  return (
    <div className="meter">
      <div className="meter-top"><span>{label}</span><b>{pct}%</b></div>
      <div className="meter-track" title={detail}><div style={{ width: `${pct}%` }} /></div>
      <div className="muted small">{detail}</div>
    </div>
  )
}

export function SegmentedBar({ parts }: { parts: { name: string; value: number; color: string }[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<number | null>(null)
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  const shown = parts.filter((p) => p.value > 0)
  return (
    <div ref={ref} className="segbar-wrap">
      <div className="segbar" role="img"
        aria-label={shown.map((p) => `${p.name} ${Math.round((100 * p.value) / total)}%`).join(', ')}>
        {shown.map((p, i) => {
          const share = Math.round((100 * p.value) / total)
          const px = (p.value / total) * width
          return (
            <div key={p.name} style={{ flex: p.value, background: p.color }} onMouseEnter={() => setTip(i)}
              onMouseLeave={() => setTip(null)} className={tip === i ? 'on' : ''}>
              {px > 44 && <span>{share}%</span>}
              {tip === i && <div className="chart-tip seg-tip"><b>{p.name}</b><div>{p.value} · {share}%</div></div>}
            </div>
          )
        })}
      </div>
      <Legend items={parts.map((p) => ({ name: p.name, color: p.color }))} />
    </div>
  )
}
