import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'

export function PageHeader({ title, back, action }: { title: string; back?: boolean; action?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <header className="cs-pageheader sticky top-0 z-10 flex items-center gap-2 border-b border-slate-100 bg-white/90 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
      {back && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Retour"
          className="cs-header-back -ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 transition-[background-color,transform] duration-[var(--duration-sm)] ease-[var(--ease-out)] active:scale-90 active:bg-slate-100 dark:text-slate-300 dark:active:bg-slate-800"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}
      <h1 className="flex-1 truncate text-[17px] font-semibold tracking-tight text-slate-900 dark:text-white">{title}</h1>
      {action && <span className="cs-header-action">{action}</span>}
    </header>
  )
}
