import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ListToolbar } from '../../components/filters/ListToolbar'
import { useListFilters, type FilterDef, type Option } from '../../components/filters/filters'
import { TableSkeleton } from '../../components/skeletons'
import { Button, Empty, Failed, Pager } from '../../components/ui'
import { get } from '../../lib/api'
import type { Page } from '../../lib/types'
import { useWide } from '../../lib/useWide'

export type Column<T> = { name: string; right?: boolean; cell: (row: T) => ReactNode }

type Props<T> = {
  title: string
  url: string
  search: string
  /** What a row is, such as "orders". */
  noun: string
  columns: Column<T>[]
  filters?: FilterDef[]
  sorts?: Option[]
  action?: ReactNode
  empty: string
}

const none: FilterDef[] = []

/**
 * Every admin list. The title and the filters stay at the top and the pages at the bottom: only the rows
 * between them scroll. A phone gets a card for each row instead of a table.
 */
export function DataList<T extends { id: number }>({ title, url, search, noun, columns, filters: defs = none, sorts, action, empty }: Props<T>) {
  const filters = useListFilters(defs)
  const { query, set } = filters
  const size = Number(query.page_size) || 20
  const wide = useWide()
  const { data, error, isLoading, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: ['admin', 'list', url, query],
    queryFn: ({ signal }) => get<Page<T>>(url, { params: query, signal }),
    placeholderData: keepPreviousData,
  })
  const rows = data?.results ?? []

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-4 pt-5 sm:px-8">
        <div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
          <h1 className="title">{title}</h1>
          {action}
        </div>
        <ListToolbar filters={filters} search={search} busy={isFetching} sorts={sorts} />
      </div>

      {/* A new page or filter starts at the top again. */}
      <div key={JSON.stringify(query)} className={`min-h-0 flex-1 overflow-auto border-t border-line transition-opacity ${isPlaceholderData ? 'opacity-50' : ''}`}>
        {isLoading ? (
          <TableSkeleton columns={columns.length} />
        ) : !data ? (
          <div className="p-4 sm:px-8">
            <Failed error={error} retry={refetch} />
          </div>
        ) : !rows.length ? (
          <div className="p-4 sm:px-8 sm:pt-6">
            <Empty title={filters.chips.length ? 'Nothing matches these filters' : empty}>
              {!!filters.chips.length && (
                <Button look="plain" onClick={filters.clear}>
                  Clear all filters
                </Button>
              )}
            </Empty>
          </div>
        ) : wide ? (
          <Table columns={columns} rows={rows} />
        ) : (
          <Cards columns={columns} rows={rows} />
        )}
      </div>

      {!!data?.count && (
        <div className="border-t border-line bg-white px-4 py-3 sm:px-8">
          <Pager
            data={data}
            size={size}
            noun={noun}
            onPage={(page) => set('page', String(page))}
            onSize={(next) => set('page_size', String(next))}
          />
        </div>
      )}
    </div>
  )
}

type Rows<T> = { columns: Column<T>[]; rows: T[] }

function Table<T extends { id: number }>({ columns, rows }: Rows<T>) {
  return (
    <table className="w-full text-left text-[0.93rem]">
      <thead className="sticky top-0 z-10 bg-wash text-[0.85rem] text-muted">
        <tr>
          {columns.map(({ name, right }) => (
            <th key={name} scope="col" className={`whitespace-nowrap px-4 py-2.5 font-semibold first:pl-8 last:pr-8 ${right ? 'text-right' : ''}`}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((row) => (
          <tr key={row.id} className="hover:bg-wash/70">
            {columns.map(({ name, right, cell }) => (
              <td key={name} className={`px-4 py-2.5 first:pl-8 last:pr-8 ${right ? 'numbers whitespace-nowrap text-right' : ''}`}>
                {cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Cards<T extends { id: number }>({ columns: [first, ...rest], rows }: Rows<T>) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => (
        <li key={row.id} className="px-4 py-4 sm:px-8">
          {first.cell(row)}
          <dl className="mt-3 space-y-1.5 text-[0.93rem]">
            {rest.map(({ name, cell }) => {
              const value = cell(row)
              return value || value === 0 ? (
                <div key={name} className="flex items-baseline justify-between gap-6">
                  <dt className="shrink-0 text-muted">{name}</dt>
                  <dd className="min-w-0 break-words text-right">{value}</dd>
                </div>
              ) : null
            })}
          </dl>
        </li>
      ))}
    </ul>
  )
}

export function Two({ top, bottom }: { top: ReactNode; bottom: ReactNode }) {
  return (
    <div className="min-w-0 break-words leading-snug lg:min-w-40">
      <div className="font-semibold">{top}</div>
      <div className="text-[0.86rem] text-muted">{bottom}</div>
    </div>
  )
}
