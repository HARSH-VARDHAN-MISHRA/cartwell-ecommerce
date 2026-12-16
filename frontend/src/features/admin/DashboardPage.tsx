import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { DashboardSkeleton } from '../../components/skeletons'
import { Badge, Failed } from '../../components/ui'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { count, moment, money } from '../../lib/format'
import type { Dashboard } from '../../lib/types'
import { Changes } from './lists'

const shortDay = (date: string) => new Date(`${date}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

function Panel({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-line p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[1.08rem]">{title}</h2>
        {to && (
          <Link to={to} className="text-[0.92rem] font-semibold text-brand underline-offset-4 hover:underline">
            See all
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

/** One series, so one colour and no legend. Hover, or focus with the keyboard, shows a day. */
function RevenueChart({ days }: { days: Dashboard['revenue_by_day'] }) {
  const [active, setActive] = useState<number | null>(null)
  const values = days.map(({ total }) => Number(total))
  const highest = Math.max(...values)
  // Round the top of the scale up to 1, 2 or 5 times a power of ten.
  const power = 10 ** Math.floor(Math.log10(highest || 1))
  const top = [1, 2, 5, 10].map((step) => step * power).find((step) => step >= highest) ?? power
  return (
    <figure>
      <div className="relative ml-16 h-52">
        {[1, 0.5, 0].map((part) => (
          <div key={part} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${part * 100}%` }}>
            <span className="numbers absolute -left-16 w-14 -translate-y-1/2 text-right text-[0.82rem] text-muted">{money(top * part)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {days.map(({ date }, index) => (
            <button
              key={date}
              type="button"
              aria-label={`${shortDay(date)}: ${money(values[index])}`}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
              className="relative flex h-full flex-1 cursor-default items-end justify-center"
            >
              <span
                className={`w-[62%] max-w-6 rounded-t transition-colors ${active === index ? 'bg-ink' : 'bg-brand'}`}
                style={{ height: values[index] ? `max(3px, ${(values[index] / top) * 100}%)` : 0 }}
              />
              {active === index && (
                <span
                  className={`pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-ink px-3 py-2 text-left text-[0.88rem] leading-tight text-white ${index < 2 ? 'left-0' : index > days.length - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}
                  style={{ bottom: `calc(${Math.min(75, (values[index] / top) * 100)}% + 8px)` }}
                >
                  <strong className="numbers block text-[1rem]">{money(values[index])}</strong>
                  {shortDay(date)}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="ml-16 mt-2 flex text-[0.8rem] text-muted" aria-hidden>
        {days.map(({ date }, index) => (
          <span key={date} className="flex w-0 flex-1 justify-center whitespace-nowrap">
            {index % 3 === 1 && shortDay(date)}
          </span>
        ))}
      </div>
      <details className="mt-4 text-[0.92rem]">
        <summary className="cursor-pointer font-semibold text-brand">Show as a table</summary>
        <table className="numbers mt-2 w-full max-w-xs">
          <tbody>
            {days.map(({ date }, index) => (
              <tr key={date} className="border-t border-line">
                <th scope="row" className="py-1.5 text-left font-normal">{shortDay(date)}</th>
                <td className="text-right font-semibold">{money(values[index])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

function StatusList({ rows, to }: { rows: Record<string, number>; to: string }) {
  const highest = Math.max(1, ...Object.values(rows))
  return (
    <ul className="space-y-1">
      {Object.entries(rows).map(([status, total]) => (
        <li key={status}>
          <Link to={`${to}?status=${status}`} className="grid grid-cols-[9.8rem_1fr_2rem] items-center gap-2 rounded-lg py-1.5 hover:bg-wash">
            <span>
              <Badge status={status} />
            </span>
            <span className="h-2 rounded-r bg-brand" style={{ width: `${(total / highest) * 100}%` }} aria-hidden />
            <span className="numbers text-right font-semibold">{total}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

const row = 'flex items-center justify-between gap-4 py-2.5 leading-snug'

export function DashboardPage() {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: ({ signal }) => get<Dashboard>(urls.admin.dashboard, { signal }),
    refetchInterval: 30_000,
  })
  if (isLoading) return <DashboardSkeleton />
  if (!data) return <Failed error={error} retry={refetch} />

  const numbers = [
    ['Customers', data.total_customers, '/admin/customers'],
    ['Products', data.total_products, '/admin/products'],
    ['Units in stock', data.available_stock, '/admin/products?sort=stock'],
    ['Open alerts', data.open_alerts, '/admin/alerts?open=true'],
  ] as const
  return (
    <>
      <h1 className="title mb-5">Dashboard</h1>
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <section className="min-w-0 rounded-xl border border-line p-5">
          <h2 className="text-[1rem] font-semibold tracking-normal text-muted">Verified revenue, all time</h2>
          <p className="numbers mb-6 mt-1 text-[2.5rem] font-bold leading-tight tracking-tight">{money(data.revenue)}</p>
          <h3 className="mb-5 text-[1rem] font-semibold tracking-normal">Last 14 days</h3>
          <RevenueChart days={data.revenue_by_day} />
        </section>
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {numbers.map(([name, value, to]) => (
            <Link key={name} to={to} className={`flex flex-col justify-between rounded-xl p-5 transition-colors ${name === 'Open alerts' && value ? 'bg-blush hover:brightness-95' : 'bg-wash hover:bg-brand-soft'}`}>
              <span className="font-semibold text-muted">{name}</span>
              <span className="numbers mt-6 text-[2rem] font-bold leading-none tracking-tight">{count(value)}</span>
            </Link>
          ))}
        </div>

        <Panel title="Recent orders" to="/admin/orders">
          <ul className="divide-y divide-line">
            {data.recent_orders.map((order) => (
              <li key={order.id} className={row}>
                <div className="min-w-0">
                  <Link to={`/admin/orders/${order.id}`} className="font-semibold text-brand underline-offset-4 hover:underline">
                    {order.number}
                  </Link>{' '}
                  {order.customer.full_name}
                  <p className="text-[0.86rem] text-muted">{moment(order.created_at)}</p>
                </div>
                <div className="flex items-center gap-4">
                  <Badge status={order.status} />
                  <span className="numbers w-16 text-right font-semibold">{money(order.total)}</span>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Running low" to="/admin/products?low_stock=true">
          {data.low_stock.length === 0 && <p className="text-muted">Every product has enough stock.</p>}
          <ul className="divide-y divide-line">
            {data.low_stock.map((product) => (
              <li key={product.id} className={row}>
                <Link to={`/admin/products/${product.id}`} className="font-semibold underline-offset-4 hover:underline">
                  {product.name}
                </Link>
                <span className="numbers whitespace-nowrap font-semibold text-red">{product.stock ? `${product.stock} left` : 'None left'}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Orders by status">
          <StatusList rows={data.orders_by_status} to="/admin/orders" />
        </Panel>
        <Panel title="Payments by status">
          <StatusList rows={data.payments_by_status} to="/admin/payments" />
        </Panel>

        <Panel title="Recent stock changes" to="/admin/audit?action=stock">
          <ul className="divide-y divide-line">
            {data.recent_stock_logs.map((log) => (
              <li key={log.id} className={row}>
                <div className="min-w-0">
                  <span className="font-semibold">{log.product_name}</span>
                  <p className="truncate text-[0.86rem] text-muted">
                    {log.reason}, {log.actor_email}
                  </p>
                </div>
                <Changes log={log} />
              </li>
            ))}
          </ul>
        </Panel>
        <div className="min-w-0 space-y-5">
          <Panel title="New customers" to="/admin/customers">
            <ul className="divide-y divide-line">
              {data.recent_customers.map((customer) => (
                <li key={customer.id} className={row}>
                  <span className="min-w-0 truncate font-semibold">{customer.full_name}</span>
                  <span className="whitespace-nowrap text-[0.86rem] text-muted">{moment(customer.created_at)}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Recent emails" to="/admin/emails">
            {data.recent_emails.length === 0 && <p className="text-muted">No emails yet.</p>}
            <ul className="divide-y divide-line">
              {data.recent_emails.map((email) => (
                <li key={email.id} className={row}>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{email.subject}</p>
                    <p className="truncate text-[0.86rem] text-muted">{email.to}</p>
                  </div>
                  <Badge status={email.status} />
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  )
}
