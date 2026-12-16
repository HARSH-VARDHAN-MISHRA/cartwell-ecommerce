import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { OrderListSkeleton } from '../../components/skeletons'
import { Badge, ButtonLink, Empty, Failed, Pager, Picture } from '../../components/ui'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { day, money } from '../../lib/format'
import type { Order, Page } from '../../lib/types'
import { useListParams } from '../../lib/useListParams'
import { isCod } from './OrderParts'

export function OrdersPage() {
  const { query, set } = useListParams()
  const { data, error, isLoading, isPlaceholderData, refetch } = useQuery({
    queryKey: ['orders', 'list', query.page],
    queryFn: ({ signal }) => get<Page<Order>>(urls.orders, { params: { page_size: 10, page: query.page }, signal }),
    placeholderData: keepPreviousData,
  })
  if (isLoading) return <OrderListSkeleton />
  if (!data) return <Failed error={error} retry={refetch} />
  if (!data.count)
    return (
      <Empty title="No orders yet">
        <p>When you buy something, you can follow it here.</p>
        <ButtonLink to="/" className="mt-5">
          Go to the shop
        </ButtonLink>
      </Empty>
    )
  return (
    <>
      <h1 className="title mb-6 mt-2">Your orders</h1>
      <ul className={`space-y-4 transition-opacity ${isPlaceholderData ? 'opacity-50' : ''}`}>
        {data.results.map((order) => (
          <li key={order.id} className="relative rounded-2xl border border-line transition-colors hover:border-muted">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-3.5">
              <p className="text-[0.95rem]">
                <span className="font-semibold">{order.number}</span> <span className="ml-2 text-muted">{day(order.created_at)}</span>
              </p>
              <Badge status={order.status} />
            </div>
            <div className="flex items-center gap-4 px-5 py-4">
              <div className="flex shrink-0 -space-x-7">
                {order.items.slice(0, 3).map((item) => (
                  <Picture key={item.id} src={item.image} alt="" className="size-16 rounded-xl border-2 border-white text-[0px]" />
                ))}
              </div>
              <div className="min-w-0 flex-1">
                <Link to={`/orders/${order.id}`} className="font-semibold leading-snug after:absolute after:inset-0 after:rounded-2xl">
                  {order.items[0]?.name}
                  {order.items.length > 1 && ` and ${order.items.length - 1} more`}
                </Link>
                <p className="numbers mt-0.5 text-[0.95rem] text-muted">
                  {money(order.total)}, {isCod(order) ? 'cash on delivery' : 'online payment'}
                </p>
              </div>
              <ChevronRight size={20} className="shrink-0 text-muted" aria-hidden />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-6">
        <Pager data={data} size={10} noun="orders" onPage={(page) => set('page', String(page))} />
      </div>
    </>
  )
}
