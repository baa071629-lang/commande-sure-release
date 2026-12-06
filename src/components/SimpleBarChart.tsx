import { useState } from 'react'

/** A tiny dependency-free bar chart. Keeps the dashboard's initial bundle small on low-end devices. */
export interface BarSeriesPoint {
  label: string
  values: number[]
}

export function SimpleBarChart({
  points,
  colors,
  formatValue,
}: {
  points: BarSeriesPoint[]
  colors: string[]
  formatValue: (value: number) => string
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const max = Math.max(1, ...points.flatMap((point) => point.values))

  return (
    <div className="flex h-56 items-end gap-1.5 overflow-x-auto border-b border-slate-100 pb-1 dark:border-slate-800">
      {points.map((point, pointIndex) => {
        const isHovered = hovered === pointIndex
        return (
          <button
            key={point.label}
            type="button"
            onClick={() => setHovered(isHovered ? null : pointIndex)}
            className="flex min-w-9 flex-1 flex-col items-center gap-1.5 outline-none"
          >
            {isHovered && (
              <span className="mb-0.5 whitespace-nowrap rounded-md bg-slate-900 px-1.5 py-0.5 text-xs font-medium text-white dark:bg-slate-700">
                {point.values.map((value) => formatValue(value)).join(' · ')}
              </span>
            )}
            <div className="flex h-44 w-full items-end justify-center gap-0.5">
              {point.values.map((value, index) => (
                <div
                  key={index}
                  style={{ height: `${Math.max(3, (value / max) * 100)}%`, backgroundColor: colors[index] }}
                  className={`w-full rounded-t-md transition-opacity ${isHovered ? 'opacity-100' : 'opacity-90'}`}
                />
              ))}
            </div>
            <span className={`text-xs ${isHovered ? 'font-semibold text-slate-700 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}`}>
              {point.label.slice(5)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
