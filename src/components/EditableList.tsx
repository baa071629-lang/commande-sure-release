import { useState } from 'react'
import { Button, Input } from './ui'

export function EditableList({
  items,
  onChange,
  placeholder,
}: {
  items: string[]
  onChange: (items: string[]) => void
  placeholder: string
}) {
  const [draft, setDraft] = useState('')

  function add() {
    const trimmed = draft.trim()
    if (!trimmed || items.includes(trimmed)) return
    onChange([...items, trimmed])
    setDraft('')
  }

  function remove(item: string) {
    onChange(items.filter((existing) => existing !== item))
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <span
            key={item}
            className="flex items-center gap-1.5 rounded-full bg-slate-100 py-1.5 pl-3 pr-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {item}
            <button
              type="button"
              onClick={() => remove(item)}
              aria-label={`Supprimer ${item}`}
              className="flex h-5 w-5 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 active:bg-slate-200 dark:active:bg-slate-700"
            >
              ×
            </button>
          </span>
        ))}
        {items.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">Aucun élément pour l'instant.</p>}
      </div>
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={placeholder}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              add()
            }
          }}
        />
        <Button type="button" variant="secondary" onClick={add}>
          Ajouter
        </Button>
      </div>
    </div>
  )
}
