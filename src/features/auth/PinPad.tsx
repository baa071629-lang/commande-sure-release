import { useEffect } from 'react'

interface PinPadProps {
  value: string
  onChange: (value: string) => void
  length?: number
  error?: string | null
  disabled?: boolean
}

export function PinPad({ value, onChange, length = 4, error, disabled = false }: PinPadProps) {
  useEffect(() => {
    if (disabled) return
    function handleKey(event: KeyboardEvent) {
      if (/^\d$/.test(event.key)) {
        onChange((value + event.key).slice(0, length))
      } else if (event.key === 'Backspace') {
        onChange(value.slice(0, -1))
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [value, onChange, length, disabled])

  function press(digit: string) {
    if (!disabled && value.length < length) onChange(value + digit)
  }

  function backspace() {
    if (!disabled) onChange(value.slice(0, -1))
  }

  return (
    <div className={`flex flex-col items-center gap-6 ${disabled ? 'opacity-40' : ''}`}>
      <div className="flex gap-3" aria-label="Code PIN saisi">
        {Array.from({ length }).map((_, index) => (
          <span
            key={index}
            className={`h-4 w-4 rounded-full border-2 ${
              index < value.length ? 'border-slate-900 bg-slate-900 dark:border-white dark:bg-white' : 'border-slate-300 dark:border-slate-600'
            }`}
          />
        ))}
      </div>
      {error && <p className="text-sm font-medium text-red-600">{error}</p>}
      <div className="grid grid-cols-3 gap-4">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => press(digit)}
            className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-semibold text-slate-900 transition active:scale-95 active:bg-slate-200 dark:text-white dark:active:bg-slate-700"
          >
            {digit}
          </button>
        ))}
        <div />
        <button
          type="button"
          disabled={disabled}
          onClick={() => press('0')}
          className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-semibold text-slate-900 transition active:scale-95 active:bg-slate-200 dark:text-white dark:active:bg-slate-700"
        >
          0
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={backspace}
          aria-label="Effacer"
          className="flex h-16 w-16 items-center justify-center rounded-full text-xl text-slate-500 transition active:scale-95 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-700"
        >
          ⌫
        </button>
      </div>
    </div>
  )
}
