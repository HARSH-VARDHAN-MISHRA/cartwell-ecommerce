import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Button, Empty, Failed, Loading, Pager, SearchBox } from '../../components/ui'
import { get } from '../../lib/api'
import { count } from '../../lib/format'
import type { Page } from '../../lib/types'
import { useListParams } from '../../lib/useListParams'

export type Column<T> = { name: string; right?: boolean; cell: (row: T) => ReactNode }
export type Filter =
  | { name: string; label: string; options: readonly (readonly [string, string])[] }
  | { name: string; label: string; type: 'date' | 'number' }

type Props<T> = {
  title: string
  url: string
  search: string
  columns: Column<T>[]
  filters?: Filter[]
  action?: ReactNode
  empty: string
}

const control = 'h-11 rounded-xl border border-line bg-white px-3'

/** Every admin list: filters in the address, search, a table and pages. */
export function DataList<T extends { id: number }>({ title, url, search, columns, filters = [], action, empty }: Props<T>) {
  const { query, get: param, set, clear } = useListParams()
  const { data, error, isLoading, isPlaceholderData, refetch } = useQuery({
    queryKey: ['admin', 'list', url, query],
    queryFn: () => get<Page<T>>(url, query),
    placeholderData: keepPreviousData,
  })
  const filtered = Object.keys(query).some((name) => name !== 'page')

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[2.1rem]">
          {title} {data && <span className="numbers text-[1.3rem] font-medium text-muted">{count(data.count)}</span>}
        </h1>
        {action}
      </div>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72">
          <SearchBox label={`Search ${title.toLowerCase()}`} placeholder={search} value={param('search')} onChange={(text) => set('search', text)} />
        </div>
        {filters.map((filter) =>
          'options' in filter ? (
            <select key={filter.name} aria-label={filter.label} className={control} value={param(filter.name)} onChange={(event) => set(filter.name, event.target.value)}>
              <option value="">{filter.label}</option>
              {filter.options.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <label key={filter.name} className="flex items-center gap-2 text-[0.92rem] text-muted">
              {filter.label}
              <input
                type={filter.type}
                min={filter.type === 'number' ? 0 : undefined}
                value={param(filter.name)}
                onChange={(event) => set(filter.name, event.target.value)}
                className={`${control} text-ink ${filter.type === 'number' ? 'w-24' : ''}`}
              />
            </label>
          ),
        )}
        {filtered && (
          <Button look="plain" size="sm" className="min-h-11" onClick={clear}>
            Clear
          </Button>
        )}
      </div>

      {isLoading ? (
        <Loading />
      ) : !data ? (
        <Failed error={error} retry={refetch} />
      ) : data.results.length === 0 ? (
        <Empty title={filtered ? 'Nothing matches these filters' : empty} />
      ) : (
        <>
          <div className={`overflow-x-auto rounded-2xl border border-line ${isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="w-full text-left text-[0.95rem]">
              <thead className="bg-wash text-[0.86rem] text-muted">
                <tr>
                  {columns.map(({ name, right }) => (
                    <th key={name} scope="col" className={`whitespace-nowrap px-4 py-3 font-semibold ${right ? 'text-right' : ''}`}>
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.results.map((row) => (
                  <tr key={row.id} className="align-middle hover:bg-wash/60">
                    {columns.map(({ name, right, cell }) => (
                      <td key={name} className={`px-4 py-3 ${right ? 'numbers whitespace-nowrap text-right' : ''}`}>
                        {cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} pages={data.total_pages} onChange={(page) => set('page', page)} />
        </>
      )}
    </>
  )
}

export function Two({ top, bottom }: { top: ReactNode; bottom: ReactNode }) {
  return (
    <div className="min-w-40 leading-snug">
      <div className="font-semibold">{top}</div>
      <div className="text-[0.86rem] text-muted">{bottom}</div>
    </div>
  )
}
