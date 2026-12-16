import { ArrowUpDown, Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { SearchBox } from '../ui'
import { FilterBody } from './FilterBody'
import { FilterDrawer } from './FilterDrawer'
import { Popover } from './Popover'
import { describe, emptyValues, idOf, isSet, type FilterDef, type ListFilters, type Option } from './filters'

const button = 'inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 text-[0.95rem] font-medium transition-colors'
const idle = 'border-line bg-white hover:border-muted'
const used = 'border-brand bg-brand-soft text-brand'

type Props = {
  filters: ListFilters
  /** The hint in the search box. Without it there is no search box. */
  search?: string
  busy?: boolean
  sorts?: Option[]
  /** How many filters get their own dropdown on a wide screen. The rest are in the drawer. */
  inline?: number
  children?: ReactNode
}

/**
 * The bar above a list. On a computer the first filters are dropdowns in the bar. On a phone they all
 * move into one "Filters" button that opens a sheet. What is set shows as chips below.
 */
export function ListToolbar({ filters, search, busy, sorts, inline = 3, children }: Props) {
  const [open, setOpen] = useState(false)
  const { defs, values, count, apply, set } = filters
  const more = defs.slice(inline).filter((def) => isSet(def, values)).length
  return (
    <div>
      <div className="flex items-center gap-2">
        {search && (
          <div className="min-w-0 flex-1 lg:max-w-xs">
            <SearchBox label="Search this list" placeholder={search} value={filters.search} busy={busy} onChange={(text) => set('search', text)} />
          </div>
        )}
        <div className="hidden gap-2 lg:flex">
          {defs.slice(0, inline).map((def) => (
            <FilterMenu key={idOf(def)} def={def} filters={filters} />
          ))}
        </div>
        {defs.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={count ? `Filters, ${count} set` : 'Filters'}
            className={`${button} ${count ? `${used} ${more ? '' : 'lg:border-line lg:bg-white lg:text-ink'}` : idle} ${defs.length <= inline ? 'lg:hidden' : ''}`}
          >
            <SlidersHorizontal size={17} aria-hidden />
            <span className={search ? 'hidden sm:inline lg:hidden' : 'lg:hidden'}>Filters</span>
            <span className="hidden lg:inline">All filters</span>
            {count > 0 && <span className="numbers grid size-5 place-items-center rounded-full bg-brand text-[0.75rem] font-bold text-white">{count}</span>}
          </button>
        )}
        {sorts && <SortMenu sorts={sorts} value={filters.sort} onChange={(value) => apply({ sort: value ? [value] : [] })} />}
        {children}
      </div>
      <div className="mt-3 empty:hidden">
        <FilterChips filters={filters} />
      </div>
      {open && <FilterDrawer filters={filters} onClose={() => setOpen(false)} />}
    </div>
  )
}

/** One filter as a dropdown. A choice counts at once. */
function FilterMenu({ def, filters }: { def: FilterDef; filters: ListFilters }) {
  const on = isSet(def, filters.values)
  const text = on ? describe(def, filters.values) : def.label
  return (
    <Popover
      label={on ? `${def.label}: ${text}` : def.label}
      buttonClass={`${button} ${on ? used : idle}`}
      button={
        <>
          <span className="max-w-40 truncate">{text}</span> <ChevronDown size={16} aria-hidden />
        </>
      }
    >
      {(close) => (
        <>
          <FilterBody
            def={def}
            values={filters.values}
            onChange={(changes) => {
              filters.apply(changes)
              if (def.kind === 'choice' && !def.multi) close()
            }}
          />
          {on && (
            <button
              type="button"
              className="mt-2 h-10 w-full rounded-lg border-t border-line text-[0.92rem] font-semibold text-brand hover:bg-wash"
              onClick={() => {
                filters.apply(emptyValues([def]))
                close()
              }}
            >
              Clear
            </button>
          )}
        </>
      )}
    </Popover>
  )
}

function SortMenu({ sorts, value, onChange }: { sorts: Option[]; value: string; onChange: (value: string) => void }) {
  const current = sorts.find((sort) => sort.value === value) ?? sorts[0]
  return (
    <div className="ml-auto">
      <Popover
        align="right"
        width="w-56"
        label={`Sort: ${current.label}`}
        buttonClass={`${button} ${idle}`}
        button={
          <>
            <ArrowUpDown size={17} aria-hidden /> <span className="hidden sm:inline">{current.label}</span>
          </>
        }
      >
        {(close) =>
          sorts.map((sort) => (
            <button
              key={sort.value}
              type="button"
              aria-pressed={sort === current}
              className={`flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-[0.95rem] hover:bg-wash ${sort === current ? 'font-semibold text-brand' : ''}`}
              onClick={() => {
                onChange(sort.value)
                close()
              }}
            >
              {sort.label} {sort === current && <Check size={16} aria-hidden />}
            </button>
          ))
        }
      </Popover>
    </div>
  )
}

export function FilterChips({ filters }: { filters: ListFilters }) {
  if (!filters.chips.length) return null
  return (
    <div className="strip flex items-center gap-2 pb-0.5 lg:flex-wrap">
      {filters.chips.map(({ id, label, remove }) => (
        <span key={id} className="inline-flex shrink-0 items-center rounded-full bg-brand-soft pl-3.5 text-[0.88rem] font-medium text-brand">
          {label}
          <button type="button" aria-label={`Remove ${label}`} onClick={remove} className="grid size-8 place-items-center rounded-full hover:bg-brand/10">
            <X size={14} />
          </button>
        </span>
      ))}
      <button type="button" onClick={filters.clear} className="h-8 shrink-0 px-2 text-[0.88rem] font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
        Clear all
      </button>
    </div>
  )
}
