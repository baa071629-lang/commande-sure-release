import { useId, useState } from 'react'
import type { ReactNode } from 'react'

/**
 * Premium SVG charts — 100 % presentation. Every number rendered here comes
 * from the caller (domain functions); these components only decide *how* the
 * values look: smooth curves, honest scales (zero-based), touch tooltips,
 * reduced-motion-safe CSS animations. No data logic lives in this file.
 */

export interface TrendPoint {
  label: string
  values: number[]
}

function smoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

export function TrendChart({
  points,
  colors,
  formatValue,
}: {
  points: TrendPoint[]
  colors: string[]
  formatValue: (value: number) => string
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  // useId() can contain ":" characters — strip them: some SVG rasterizers and older
  // WebViews fail to resolve url(#...) gradient references when the id has colons.
  const gradientId = useId().replace(/:/g, '')
  const W = 600
  const H = 210
  const padL = 6
  const padR = 6
  const padT = 14
  const padB = 24
  const max = Math.max(1, ...points.flatMap((point) => point.values))
  const x = (i: number) => (points.length < 2 ? W / 2 : padL + (i * (W - padL - padR)) / (points.length - 1))
  const y = (v: number) => padT + (1 - v / max) * (H - padT - padB)

  const series = colors.map((color, seriesIndex) => {
    const coords = points.map((point, i) => ({ x: x(i), y: y(point.values[seriesIndex] ?? 0) }))
    const line = smoothPath(coords)
    return { color, line, area: `${line} L ${x(points.length - 1).toFixed(1)} ${H - padB} L ${x(0).toFixed(1)} ${H - padB} Z` }
  })

  // Sparse x labels: first, last, and evenly spaced in between (max 5) — readable on a 360px phone.
  const labelIndexes = points.length <= 5 ? points.map((_, i) => i) : [0, 1, 2, 3, 4].map((k) => Math.round((k * (points.length - 1)) / 4))

  return (
    <div>
      {hovered !== null && points[hovered] && (
        <p className="cs-chart-tip mb-1 text-center text-xs font-medium tabular-nums text-slate-700 dark:text-slate-200">
          {points[hovered].label.slice(5)} · {points[hovered].values.map((value) => formatValue(value)).join(' · ')}
        </p>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-52 w-full" role="img" aria-hidden="true">
        <defs>
          {series.map((s, i) => (
            <linearGradient key={i} id={`${gradientId}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>
        {[0.25, 0.5, 0.75, 1].map((fraction) => (
          <line
            key={fraction}
            x1={padL}
            x2={W - padR}
            y1={padT + (1 - fraction) * (H - padT - padB)}
            y2={padT + (1 - fraction) * (H - padT - padB)}
            className="stroke-slate-200 dark:stroke-slate-800"
            strokeWidth="1"
          />
        ))}
        {points.length < 2 ? (
          <g>
            {series.map((s, i) => (
              <g key={i}>
                <circle cx={x(0)} cy={y(points[0]?.values[i] ?? 0)} r="10" fill={s.color} opacity="0.18" />
                <circle cx={x(0)} cy={y(points[0]?.values[i] ?? 0)} r="5" fill={s.color} strokeWidth="2.5" className="stroke-white dark:stroke-slate-950" />
              </g>
            ))}
          </g>
        ) : (
          series.map((s, i) => (
            <g key={i}>
              <path d={s.area} fill={`url(#${gradientId}-${i})`} />
              <path
                d={s.line}
                fill="none"
                stroke={s.color}
                strokeWidth={i === series.length - 1 ? 2.5 : 2}
                strokeLinecap="round"
                pathLength={1}
                className="chart-draw"
              />
            </g>
          ))
        )}
        {hovered !== null && points[hovered] && (
          <g>
            <line
              x1={x(hovered)}
              x2={x(hovered)}
              y1={padT}
              y2={H - padB}
              className="stroke-slate-400 dark:stroke-slate-500"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {series.map((s, i) => (
              <circle
                key={i}
                cx={x(hovered)}
                cy={y(points[hovered].values[i] ?? 0)}
                r="4"
                fill={s.color}
                strokeWidth="2"
                className="stroke-white dark:stroke-slate-950"
              />
            ))}
          </g>
        )}
      </svg>
      <div className="flex">
        {points.map((point, i) => (
          <button
            key={point.label}
            type="button"
            onClick={() => setHovered(hovered === i ? null : i)}
            className="min-w-0 flex-1 py-1 text-center outline-none"
            aria-label={point.label}
          >
            <span
              className={`cs-chart-x tabular-nums ${
                labelIndexes.includes(i)
                  ? 'font-medium text-slate-500 dark:text-slate-400'
                  : 'text-transparent select-none'
              }`}
            >
              {point.label.slice(5)}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

export interface DonutSegment {
  label: string
  value: number
  color: string
}

export function DonutChart({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: DonutSegment[]
  centerValue: string
  centerLabel: string
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const R = 54
  const C = 2 * Math.PI * R
  let offset = 0
  const visible = segments.filter((segment) => segment.value > 0)
  return (
    <div className="flex flex-col items-center gap-3">
      <svg viewBox="0 0 140 140" className="chart-pop h-36 w-36 shrink-0" role="img" aria-hidden="true">
        <circle cx="70" cy="70" r={R} fill="none" strokeWidth="16" className="stroke-slate-100 dark:stroke-slate-800" />
        {visible.map((segment) => {
          const fraction = total > 0 ? segment.value / total : 0
          const dash = `${(fraction * C).toFixed(1)} ${(C - fraction * C).toFixed(1)}`
          const rotation = (offset / total) * 360
          offset += segment.value
          return (
            <circle
              key={segment.label}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={segment.color}
              strokeWidth="16"
              strokeDasharray={dash}
              transform={`rotate(${rotation - 90} 70 70)`}
              strokeLinecap="butt"
            />
          )
        })}
        <text x="70" y="66" textAnchor="middle" fontSize="22" fontWeight="700" fill="currentColor" className="text-slate-900 dark:text-white">
          {centerValue}
        </text>
        <text x="70" y="84" textAnchor="middle" fontSize="10" fill="currentColor" className="text-slate-500 dark:text-slate-400">
          {centerLabel}
        </text>
      </svg>
      <ul className="cs-donut-legend grid w-full grid-cols-2 gap-x-4 gap-y-1.5">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2 text-xs">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: segment.color }} />
            <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{segment.label}</span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{segment.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A ranking row with a proportional meter behind the value — the bar length IS the comparison. */
export function MeterRow({
  label,
  right,
  sub,
  fraction,
  barColor = '#059669',
}: {
  label: string
  right: ReactNode
  sub?: ReactNode
  fraction: number
  barColor?: string
}) {
  const width = `${Math.max(2, Math.min(100, fraction * 100)).toFixed(1)}%`
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-slate-700 dark:text-slate-300">{label}</span>
        <span className="shrink-0 text-right">{right}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
        <div className="meter-fill h-full rounded-full" style={{ width, backgroundColor: barColor }} />
      </div>
      {sub}
    </div>
  )
}
