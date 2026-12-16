import { useMemo } from 'react'
import { day, money } from '../../lib/format'
import { useListParams } from '../../lib/useListParams'

// A list describes each filter once. The side panel, the dropdowns, the drawer and the chips all read that description.

export type Option = { value: string; label: string }
export type Preset = { label: string; low: string; high: string }

type ChoiceFilter = {
  kind: 'choice'
  /** The name in the page address, which is also the name the API expects. */
  key: string
  label: string
  options: Option[]
  /** The options are still on their way. */
  loading?: boolean
  /** Tick several, instead of picking one. */
  multi?: boolean
  /** Has a chip when it is set by a link, but cannot be chosen here. */
  hidden?: boolean
}
type RangeFilter = {
  kind: 'number' | 'date'
  /** The names of the lowest and the highest value. */
  keys: [string, string]
  label: string
  presets?: Preset[]
  hidden?: boolean
}
export type FilterDef = ChoiceFilter | RangeFilter

/** Every value by its name in the address. An empty list means "not set". */
export type Values = Record<string, string[]>

export const options = (pairs: readonly (readonly [string, string])[]): Option[] => pairs.map(([value, label]) => ({ value, label }))
export const keysOf = (def: FilterDef) => (def.kind === 'choice' ? [def.key] : def.keys)
export const idOf = (def: FilterDef) => keysOf(def)[0]
export const isSet = (def: FilterDef, values: Values) => keysOf(def).some((key) => values[key]?.length)
export const emptyValues = (defs: FilterDef[]): Values => Object.fromEntries(defs.flatMap(keysOf).map((key) => [key, []]))

/** How a filter reads on its chip: "Kitchen, Desk" or "₹300 to ₹799". */
export function describe(def: FilterDef, values: Values) {
  if (def.kind === 'choice')
    return values[def.key].map((value) => def.options.find((option) => option.value === value)?.label ?? `#${value}`).join(', ')
  const show = def.kind === 'date' ? day : money
  const [low, high] = def.keys.map((key) => values[key]?.[0])
  if (low && high) return `${show(low)} to ${show(high)}`
  return low ? `from ${show(low)}` : `up to ${show(high)}`
}

/** The filters of a list. They live in the page address, so Back, reload and a shared link keep them. */
export function useListFilters(defs: FilterDef[]) {
  const params = useListParams()
  const { getAll, apply, set } = params
  const values = Object.fromEntries(defs.flatMap(keysOf).map((key) => [key, getAll(key)]))
  const visible = useMemo(() => defs.filter((def) => !def.hidden), [defs])
  const search = params.get('search')
  const chips = [
    ...(search ? [{ id: 'search', label: `“${search}”`, remove: () => set('search', null) }] : []),
    ...defs
      .filter((def) => isSet(def, values))
      .map((def) => ({ id: idOf(def), label: `${def.label}: ${describe(def, values)}`, remove: () => apply(emptyValues([def])) })),
  ]
  return {
    defs: visible,
    values,
    chips,
    count: visible.filter((def) => isSet(def, values)).length,
    apply,
    set,
    search,
    sort: params.get('sort'),
    /** What to send to the API. */
    query: params.query,
    clear: () => apply({ ...emptyValues(defs), search: [] }),
  }
}
export type ListFilters = ReturnType<typeof useListFilters>
