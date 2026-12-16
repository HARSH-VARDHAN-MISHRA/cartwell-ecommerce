import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Badge, ButtonLink, Empty, Failed, Loading, Pager, Picture } from '../../components/ui'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { day, money } from '../../lib/format'
import type { Order, Page } from '../../lib/types'
import { useListParams } from '../../lib/useListParams'

export function OrdersPage() {
  const { query, set } = useListParams()
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['orders', 'list', query.page],
    queryFn: ({ signal }) => get<Page<Order>>(urls.orders, { params: { page_size: 10, page: query.page }, signal }),
    placeholderData: keepPreviousData,
  })
  if (isLoading) return <Loading />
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
      <ul className="divide-y divide-line border-y border-line">
        {data.results.map((order) => (
          <li key={order.id} className="relative flex flex-wrap items-center gap-x-6 gap-y-3 py-5 hover:bg-wash sm:px-3">
            <div className="flex w-28 -space-x-8">
              {order.items.slice(0, 3).map((item) => (
                <Picture key={item.id} src={item.image} alt="" className="size-16 rounded-xl border-2 border-white" />
              ))}
            </div>
            <div className="min-w-48 flex-1">
              <Link to={`/orders/${order.id}`} className="text-[1.1rem] font-semibold after:absolute after:inset-0">
                {order.items[0]?.name}
                {order.items.length > 1 && ` and ${order.items.length - 1} more`}
              </Link>
              <p className="text-[0.92rem] text-muted">
                {order.number}, {day(order.created_at)}
              </p>
            </div>
            <Badge status={order.status} />
            <span className="numbers w-24 text-right text-[1.1rem] font-semibold">{money(order.total)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-6">
        <Pager data={data} size={10} noun="orders" onPage={(page) => set('page', String(page))} />
      </div>
    </>
  )
}
