import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Button, Field, PasswordInput } from './ui'

interface PromptOptions {
  title: string
  description: string
  confirmLabel?: string
}

/** Promise-based password prompt, used when restoring a backup that turns out to be encrypted. */
export function usePasswordPrompt() {
  const [options, setOptions] = useState<PromptOptions | null>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [resolver, setResolver] = useState<((password: string | null) => void) | null>(null)

  function promptPassword(opts: PromptOptions): Promise<string | null> {
    setOptions(opts)
    setValue('')
    setError(null)
    return new Promise((resolve) => {
      setResolver(() => resolve)
    })
  }

  function close(result: string | null) {
    resolver?.(result)
    setOptions(null)
  }

  /** Called by the caller if the password turned out to be wrong, to show an error without closing. */
  function showError(message: string) {
    setError(message)
  }

  const dialog = (
    <Dialog.Root open={options !== null} onOpenChange={(open) => !open && close(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className="dialog-content fixed inset-x-4 top-1/2 z-50 -translate-y-1/2 rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900 sm:inset-x-auto sm:left-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2">
          <Dialog.Title className="font-semibold text-slate-900 dark:text-white">{options?.title}</Dialog.Title>
          <Dialog.Description className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{options?.description}</Dialog.Description>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              close(value)
            }}
          >
            <Field label="Mot de passe">
              <PasswordInput value={value} onChange={(event) => setValue(event.target.value)} autoFocus required />
            </Field>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-3">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => close(null)}>
                Annuler
              </Button>
              <Button type="submit" className="flex-1">
                {options?.confirmLabel ?? 'Valider'}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )

  return { promptPassword, showError, dialog }
}
