import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui'
import { FilterBody } from './FilterBody'
import { emptyValues, idOf, isSet, type FilterDef, type ListFilters } from './filters'

/**
 * Every filter in one place: from the right on a computer, from the bottom on a phone. The names are on the left
 * and the choices on the right. Nothing happens until "Show results", and closing forgets the changes.
 */
export function FilterDrawer({ filters, onClose }: { filters: ListFilters; onClose: () => void }) {
  const { defs, values, apply } = filters
  const [draft, setDraft] = useState(values)
  const [current, setCurrent] = useState<FilterDef>(() => defs.find((def) => isSet(def, values)) ?? defs[0])
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label="Filters"
      onClose={onClose}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      className="drawer fixed inset-x-0 bottom-0 top-auto m-0 h-[78dvh] max-h-none w-full max-w-none rounded-t-2xl p-0 text-ink sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:w-[28rem] sm:rounded-none"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-line py-2.5 pl-5 pr-3">
          <h2 className="text-lg">Filters</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-lg hover:bg-wash">
            <X size={20} />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav className="w-36 shrink-0 overflow-y-auto border-r border-line bg-wash py-2" aria-label="Filter">
            {defs.map((def) => {
              const on = idOf(def) === idOf(current)
              return (
                <button
                  key={idOf(def)}
                  type="button"
                  aria-current={on}
                  onClick={() => setCurrent(def)}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 px-4 text-left text-[0.95rem] ${on ? 'bg-white font-semibold text-brand' : 'text-muted hover:text-ink'}`}
                >
                  {def.label}
                  {isSet(def, draft) && <span className="size-2 rounded-full bg-brand" aria-label="set" />}
                </button>
              )
            })}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto p-3">
            <FilterBody key={idOf(current)} def={current} values={draft} onChange={(changes) => setDraft((old) => ({ ...old, ...changes }))} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 border-t border-line p-4">
          <Button look="plain" onClick={() => setDraft(emptyValues(defs))}>
            Clear all
          </Button>
          <Button
            onClick={() => {
              apply(draft)
              onClose()
            }}
          >
            Show results
          </Button>
        </div>
      </div>
    </dialog>
  )
}
