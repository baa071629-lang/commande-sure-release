import type { ReactNode } from 'react'

/** Horizontally scrollable row with a fade on the right edge, hinting that more content is scrollable. */
export function ScrollRow({ children }: { children: ReactNode }) {
  return (
    <div className="relative -mx-4">
      <div className="flex gap-2 overflow-x-auto px-4 pb-1">{children}</div>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-slate-50 to-transparent dark:from-slate-950" />
    </div>
  )
}
