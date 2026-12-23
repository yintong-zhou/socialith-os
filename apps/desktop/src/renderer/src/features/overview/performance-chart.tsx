import { curveLinear } from 'd3-shape'
import { Info, Table2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Grid } from '@/components/charts/grid'
import { Line, LineChart } from '@/components/charts/line-chart'
import { ChartTooltip } from '@/components/charts/tooltip'
import { XAxis } from '@/components/charts/x-axis'
import { YAxis } from '@/components/charts/y-axis'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { intlLocale, useI18n } from '@/i18n'
import { fade } from '@/lib/motion'
import { samplePerformance } from '@/sample-data'

/** Marks a section of the Overview whose figures are still synthetic. */
export function SampleBadge() {
  const { m } = useI18n()
  return <Badge><Info aria-hidden />{m.overview.sampleData}</Badge>
}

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

  const data = samplePerformance.map((week) => {
    const date = new Date(`${week.weekStart}T00:00`)
    return { date, week: weekFormat.format(date), reach: week.reachK, engagement: week.engagementRate }
  })

  return (
    <Card className={className}>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-card-title">{c.title}</h2>
          <SampleBadge />
        </div>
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

      <AnimatePresence mode="wait" initial={false}>
        {asTable ? (
          <motion.div key="table" {...fade} className="mt-5 overflow-x-auto">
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
          </motion.div>
        ) : (
          <motion.figure key="chart" {...fade} className="mt-5">
            <div className="flex justify-between text-caption text-text-muted">
              <span>{c.reachAxis}</span>
              <span>{c.engagementAxis}</span>
            </div>
            <div className="mt-2 h-72">
              <LineChart
                data={data}
                aspectRatio=""
                className="h-full"
                margin={{ top: 12, right: 40, bottom: 32, left: 40 }}
                yDomains={{ left: [0, 40], right: [3, 6] }}
              >
                <Grid horizontal numTicksRows={4} />
                <Line
                  dataKey="reach"
                  yAxisId="left"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  curve={curveLinear}
                  fadeEdges={false}
                  showMarkers
                  markers={{ radius: 4, strokeWidth: 0, inactiveBlur: 0, enterBlur: 0 }}
                />
                <Line
                  dataKey="engagement"
                  yAxisId="right"
                  stroke="var(--success)"
                  strokeWidth={2}
                  curve={curveLinear}
                  fadeEdges={false}
                  showMarkers
                  markers={{ shape: 'square', radius: 4, strokeWidth: 0, inactiveBlur: 0, enterBlur: 0 }}
                />
                <YAxis yAxisId="left" numTicks={4} formatValue={(value) => `${value}K`} />
                <YAxis yAxisId="right" orientation="right" numTicks={3} formatValue={(value) => `${value}%`} />
                {/* No date pill (its date format is en-US only), so labels must stay visible while hovering. */}
                <XAxis labels={data.map((row) => row.week)} numTicks={{ base: 3, sm: data.length }} hoverEffect="none" labelClassName="relative top-1.5" />
                <ChartTooltip
                  showDatePill={false}
                  showDots={false}
                  content={({ index }) => {
                    const row = data[index]
                    if (!row) return null
                    return (
                      <div className="px-3 py-2 text-caption">
                        <p className="text-text-secondary">
                          {c.week} {row.week}
                        </p>
                        <p className="flex items-center justify-between gap-4 text-text">
                          <span className="inline-flex items-center gap-2">
                            <span aria-hidden className="size-2 rounded-full bg-primary" />
                            {c.reach}
                          </span>
                          <span className="font-medium tabular-nums">{reachFormat.format(row.reach)}K</span>
                        </p>
                        <p className="flex items-center justify-between gap-4 text-text">
                          <span className="inline-flex items-center gap-2">
                            <span aria-hidden className="size-2 rounded-[2px] bg-success" />
                            {c.engagementRate}
                          </span>
                          <span className="font-medium tabular-nums">{rateFormat.format(row.engagement)}%</span>
                        </p>
                      </div>
                    )
                  }}
                />
              </LineChart>
            </div>
          </motion.figure>
        )}
      </AnimatePresence>

      <p className="mt-4 text-caption text-text-muted">{c.caption}</p>
    </Card>
  )
}
