import { useState } from 'react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, LabelHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { ChevronDown, Eye, EyeOff, Info } from 'lucide-react'
import { cn } from '../lib/utils'
import { formatMoney } from '../domain/money'

export function Field({ label, children, htmlFor, ...rest }: { label: string; children: ReactNode; htmlFor?: string } & LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1.5" {...rest}>
      <span className="cs-field-label text-[13px] font-medium tracking-wide text-slate-500 dark:text-slate-400">{label}</span>
      {children}
    </label>
  )
}

const fieldClasses =
  'cs-field h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[15px] text-slate-900 shadow-sm outline-none transition-[border-color,box-shadow,transform] duration-[var(--duration-sm)] ease-[ease] placeholder:text-slate-400 dark:text-slate-100 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-900 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:ring-emerald-500/15'

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(fieldClasses, className)} />
}

/** A password field with a visibility toggle — typing a backup/export password blind invites typos that only surface later, when it's too late to fix. */
export function PasswordInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className={cn(fieldClasses, 'pr-11', className)} />
      {/* A tap target must be at least ~44px — the icon itself is only 16px, so the button's own
          hit area is widened to span the input's full height instead of just hugging the icon. */}
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 dark:text-slate-400"
        aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  )
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(fieldClasses, 'min-h-24 py-2', className)} />
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        fieldClasses,
        'cursor-pointer appearance-none bg-slate-50 bg-[url(\'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%2364748b" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>\')] bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9 font-medium active:scale-[0.99] dark:bg-slate-800/60',
        className,
      )}
    />
  )
}

const buttonVariants = cva(
  'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-[background-color,box-shadow,transform] duration-[var(--duration-sm)] ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100',
  {
    variants: {
      variant: {
        primary: 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/25 active:bg-emerald-700 active:shadow-none',
        secondary: 'bg-slate-100 text-slate-900 active:bg-slate-200 dark:bg-slate-800 dark:text-white dark:active:bg-slate-700',
        danger: 'bg-red-600 text-white shadow-sm shadow-red-600/20 active:bg-red-700 active:shadow-none',
        ghost: 'bg-transparent text-slate-600 active:bg-slate-100 dark:text-slate-300 dark:active:bg-slate-800',
      },
    },
    defaultVariants: { variant: 'primary' },
  },
)

export function Button({ variant, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  const variantClass =
    variant === 'danger'
      ? 'cs-btn-danger'
      : variant === 'secondary'
        ? 'cs-btn-secondary'
        : variant === 'ghost'
          ? 'cs-btn-ghost'
          : 'cs-btn-primary'
  return <button {...rest} className={cn(buttonVariants({ variant }), 'cs-btn', variantClass, className)} />
}

const cardVariants = cva('rounded-2xl', {
  variants: {
    variant: {
      default: 'border border-slate-100 bg-white p-4 shadow-sm shadow-slate-900/[0.03] dark:border-slate-800/80 dark:bg-slate-900',
      flat: 'bg-slate-50/80 p-4 dark:bg-slate-900/40',
    },
  },
  defaultVariants: { variant: 'default' },
})

export function Card({ children, className, variant }: { children: ReactNode; className?: string } & VariantProps<typeof cardVariants>) {
  return <div className={cn(cardVariants({ variant }), 'cs-card', className)}>{children}</div>
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200 p-10 text-center dark:border-slate-700">
      <p className="font-semibold text-slate-800 dark:text-slate-100">{title}</p>
      <p className="max-w-xs text-sm text-slate-500 dark:text-slate-400">{description}</p>
      {action}
    </div>
  )
}

const badgeVariants = cva('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold', {
  variants: {
    tone: {
      slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
      amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
      green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
      red: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
      purple: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
    },
  },
  defaultVariants: { tone: 'slate' },
})

export function Badge({ children, tone, className }: { children: ReactNode; className?: string } & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)}>{children}</span>
}

const amountVariants = cva('inline-flex items-baseline gap-1 font-semibold tabular-nums', {
  variants: {
    size: {
      sm: 'text-sm',
      md: 'text-base',
      lg: 'text-xl',
      xl: 'text-[28px] tracking-tight',
    },
    tone: {
      default: 'text-slate-900 dark:text-white',
      muted: 'text-slate-500 dark:text-slate-400',
      positive: 'text-emerald-600 dark:text-emerald-400',
      negative: 'text-red-600 dark:text-red-400',
    },
  },
  defaultVariants: { size: 'md', tone: 'default' },
})

/**
 * Formats a money amount with the number and currency label styled distinctly — the number
 * carries the visual weight, the currency label stays small and de-emphasized — per the app's
 * financial-typography rules. Delegates all formatting/rounding to `formatMoney` so presentation
 * never diverges from the figures used elsewhere (statements, backups, exports).
 */
/** A collapsible, native-`<details>`-based section — used for content that's useful but not the
 * first thing a user needs (a profitability breakdown, a status history). Zero JS state, free
 * keyboard/accessibility support. */
export function Disclosure({ title, children, defaultOpen }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details
      open={defaultOpen}
      className="cs-disclosure group rounded-2xl border border-slate-100 bg-white p-4 shadow-sm shadow-slate-900/[0.03] dark:border-slate-800/80 dark:bg-slate-900"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-slate-900 marker:content-none dark:text-white">
        {title}
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-[var(--duration-sm)] ease-[var(--ease-in-out)] group-open:rotate-180" />
      </summary>
      <div className="mt-3 flex flex-col gap-2">{children}</div>
    </details>
  )
}

/**
 * A short visible line plus an optional small "i" toggle for the longer explanation — replaces a
 * permanently-visible paragraph with something scannable by default. The short text is always
 * shown; the detail only appears on demand.
 */
export function InfoHint({ short, detail }: { short: string; detail: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={cn('cs-hint flex flex-col gap-1')}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="cs-hint-toggle flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"
      >
        {short}
        <Info className="h-3 w-3 shrink-0" />
      </button>
      {open && <p className="text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
    </div>
  )
}

export function Amount({
  amount,
  currencyCode,
  size,
  tone,
  className,
}: { amount: number; currencyCode: string; className?: string } & VariantProps<typeof amountVariants>) {
  const formatted = formatMoney(amount, currencyCode)
  const splitAt = formatted.lastIndexOf(' ')
  const [number, label] = splitAt === -1 ? [formatted, ''] : [formatted.slice(0, splitAt), formatted.slice(splitAt + 1)]
  return (
    <span className={cn(amountVariants({ size, tone }), 'cs-amount', className)}>
      {number}
      {label && (
        <>
          {' '}
          <span className="text-[0.65em] font-medium opacity-70">{label}</span>
        </>
      )}
    </span>
  )
}
