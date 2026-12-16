import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

/** Filters live in the page address, so a filtered list can be bookmarked, shared and reloaded. */
export function useListParams() {
  const [params, setParams] = useSearchParams()
  const set = useCallback(
    (name: string, value: string | string[] | null) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old)
          next.delete(name)
          for (const item of Array.isArray(value) ? value : [value]) if (item) next.append(name, item)
          if (name !== 'page') next.delete('page') // a new filter starts at page one
          return next
        },
        { replace: name === 'search' },
      ),
    [setParams],
  )
  const clear = useCallback(() => setParams({}), [setParams])

  const query: Record<string, string | string[]> = {}
  for (const name of new Set(params.keys())) {
    const values = params.getAll(name)
    query[name] = values.length > 1 ? values : values[0]
  }
  return { query, get: (name: string) => params.get(name) ?? '', getAll: (name: string) => params.getAll(name), set, clear }
}
