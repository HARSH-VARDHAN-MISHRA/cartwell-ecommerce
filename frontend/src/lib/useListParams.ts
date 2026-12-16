import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

/** The page address as the state of a list: search, filters, sort and page. */
export function useListParams() {
  const [params, setParams] = useSearchParams()

  /** Change several values at once. An empty list removes a value. */
  const apply = useCallback(
    (changes: Record<string, string[]>, replace = false) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old)
          if (!('page' in changes)) next.delete('page') // a new filter starts at page one
          for (const [name, values] of Object.entries(changes)) {
            next.delete(name)
            for (const value of values) if (value) next.append(name, value)
          }
          return next
        },
        { replace },
      ),
    [setParams],
  )
  // Typing a word should be one step for the Back button, so the search replaces.
  const set = useCallback((name: string, value: string | null) => apply({ [name]: value ? [value] : [] }, name === 'search'), [apply])

  const query: Record<string, string | string[]> = {}
  for (const name of new Set(params.keys())) {
    const values = params.getAll(name)
    query[name] = values.length > 1 ? values : values[0]
  }
  return { query, get: (name: string) => params.get(name) ?? '', getAll: (name: string) => params.getAll(name), set, apply }
}
