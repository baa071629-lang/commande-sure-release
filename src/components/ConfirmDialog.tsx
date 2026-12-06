import { useCallback, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Button } from './ui'

interface ConfirmOptions {
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

/**
 * Promise-based replacement for window.confirm(), styled consistently with the
 * rest of the app (native confirm() renders as a jarring browser/WebView popup).
 * Usage: const { confirm, dialog } = useConfirmDialog(); render {dialog} once,
 * then `if (!(await confirm({ title, description }))) return` at call sites.
 */
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolveRef = useRef<(value: boolean) => void>(() => {})

  const confirm = useCallback((opts: ConfirmOptions) => {
    setOptions(opts)
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
    })
  }, [])

  function close(result: boolean) {
    resolveRef.current(result)
    setOptions(null)
  }

  const dialog = (
    <Dialog.Root open={options !== null} onOpenChange={(open) => !open && close(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className="dialog-content fixed inset-x-4 top-1/2 z-50 -translate-y-1/2 rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900 sm:inset-x-auto sm:left-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2">
          <Dialog.Title className="font-semibold text-slate-900 dark:text-white">{options?.title}</Dialog.Title>
          <Dialog.Description className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{options?.description}</Dialog.Description>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => close(false)}>
              {options?.cancelLabel ?? 'Annuler'}
            </Button>
            <Button variant={options?.destructive ? 'danger' : 'primary'} className="flex-1" onClick={() => close(true)}>
              {options?.confirmLabel ?? 'Confirmer'}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )

  return { confirm, dialog }
}
