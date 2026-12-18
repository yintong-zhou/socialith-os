import { Table2 } from 'lucide-react'
import { useState } from 'react'
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { intlLocale, useI18n } from '@/i18n'
import { samplePerformance } from '@/sample-data'

const axisTick = { fill: 'var(--text-muted)', fontSize: 12 }

// Brand guide §4.2 / §10: series 1 --primary with circles, series 2 --success with squares.
// Two labeled scales are an explicit brand-guide choice (sample 04: "label both with units").
export function PerformanceChart({ className }: { className?: string }) {
  const { m, locale } = useI18n()
  const [asTable, setAsTable] = useState(false)
  const lang = intlLocale[locale]
  const weekFormat = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' })
  // Fixed precision per series so table columns align: reach 1 decimal, rate 2 decimals.
  const reachFormat = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const rateFormat = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const c = m.overview.chart

  const data = samplePerformance.map((week) => ({
    week: weekFormat.format(new Date(`${week.weekStart}T00:00`)),
    reach: week.reachK,
    engagement: week.engagementRate
  }))

  return (
    <Card className={className}>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <h2 className="text-card-title">{c.title}</h2>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-label text-text-secondary">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full bg-primary" />
            {c.reach}
          </span>
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-[2px] bg-success" />
            {c.engagementRate}
          </span>
          <button
            type="button"
            aria-pressed={asTable}
            onClick={() => setAsTable((value) => !value)}
            className="inline-flex items-center gap-2 rounded-input text-primary hover:text-primary-hover [&_svg]:size-4"
          >
            <Table2 aria-hidden />
            {asTable ? c.viewAsChart : c.viewAsTable}
          </button>
        </div>
      </div>

      {asTable ? (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{c.caption}</caption>
            <thead className="text-caption text-text-muted">
              <tr className="h-10 border-b">
                <th scope="col" className="font-normal">{c.week}</th>
                <th scope="col" className="text-right font-normal">{c.reachAxis}</th>
                <th scope="col" className="text-right font-normal">{c.engagementAxis}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.week} className="h-10 border-b last:border-0">
                  <th scope="row" className="font-normal text-text-secondary">{row.week}</th>
                  <td className="text-right">{reachFormat.format(row.reach)}</td>
                  <td className="text-right">{rateFormat.format(row.engagement)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <figure className="mt-5">
          <div className="flex justify-between text-caption text-text-muted">
            <span>{c.reachAxis}</span>
            <span>{c.engagementAxis}</span>
          </div>
          <div className="mt-2 h-72">
            <LineChart
              data={data}
              responsive
              accessibilityLayer
              style={{ width: '100%', height: '100%' }}
              margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="week" tick={axisTick} tickLine={false} axisLine={false} tickMargin={12} />
              <YAxis
                yAxisId="reach"
                domain={[0, 40]}
                ticks={[0, 10, 20, 30, 40]}
                tickFormatter={(value: number) => `${value}K`}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <YAxis
                yAxisId="engagement"
                orientation="right"
                domain={[3, 6]}
                ticks={[3, 4, 5, 6]}
                tickFormatter={(value: number) => `${value}%`}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <Tooltip
                cursor={{ stroke: 'var(--border-control)', strokeDasharray: '4 4' }}
                isAnimationActive={false}
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <div className="rounded-input border bg-surface-raised px-3 py-2 text-caption shadow-(--shadow-overlay)">
                      <p className="text-text-secondary">
                        {c.week} {label}
                      </p>
                      {payload.map((item) => (
                        <p key={String(item.dataKey)} className="flex items-center justify-between gap-4 text-text">
                          <span className="inline-flex items-center gap-2">
                            <span
                              aria-hidden
                              className={
                                item.dataKey === 'reach' ? 'size-2 rounded-full bg-primary' : 'size-2 rounded-[2px] bg-success'
                              }
                            />
                            {item.dataKey === 'reach' ? c.reach : c.engagementRate}
                          </span>
                          <span className="font-medium tabular-nums">
                            {item.dataKey === 'reach'
                              ? `${reachFormat.format(Number(item.value))}K`
                              : `${rateFormat.format(Number(item.value))}%`}
                          </span>
                        </p>
                      ))}
                    </div>
                  ) : null
                }
              />
              <Line
                yAxisId="reach"
                dataKey="reach"
                name={c.reach}
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ r: 4, fill: 'var(--primary)', strokeWidth: 0 }}
                activeDot={{ r: 6, fill: 'var(--primary)', stroke: 'var(--surface)', strokeWidth: 2 }}
                isAnimationActive={false}
              />
              <Line
                yAxisId="engagement"
                dataKey="engagement"
                name={c.engagementRate}
                stroke="var(--success)"
                strokeWidth={2}
                dot={{ symbol: 'square', r: 4, fill: 'var(--success)', strokeWidth: 0 }}
                activeDot={{ symbol: 'square', r: 6, fill: 'var(--success)', stroke: 'var(--surface)', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </div>
        </figure>
      )}

      <p className="mt-4 text-caption text-text-muted">{c.caption}</p>
    </Card>
  )
}
