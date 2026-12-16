import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { OrderSkeleton } from '../../components/skeletons'
import { Badge, Button, Card, Dialog, Failed, Input } from '../../components/ui'
import { get, messageOf, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { moment, money, payWay } from '../../lib/format'
import type { AdminOrder } from '../../lib/types'
import { toast } from '../../stores/toast'
import { CancelDialog, DeliveryCard, isCod, Items, PaymentCard, Steps } from '../orders/OrderParts'

type Happening = { when: string | null; title: string; note?: string }

/** Everything that happened to the order, newest first, read from the times it carries. */
function historyOf(order: AdminOrder) {
  const paid = order.payments.find(({ status }) => ['captured', 'refund_pending', 'refunded'].includes(status))
  const all: Happening[] = [
    { when: order.created_at, title: 'Order placed', note: `${isCod(order) ? 'Cash on delivery' : 'Online payment'}, ${money(order.total)}` },
    ...order.payments
      .filter(({ status }) => status === 'failed')
      .map(({ created_at, error_description }) => ({ when: created_at, title: 'Payment failed', note: error_description })),
    { when: order.paid_at, title: isCod(order) ? 'Cash collected' : 'Payment verified', note: isCod(order) ? undefined : paid && payWay(paid.method) },
    { when: order.shipped_at, title: 'Shipped', note: [order.courier, order.tracking_number].filter(Boolean).join(', ') },
    { when: order.delivered_at, title: 'Delivered' },
    { when: order.cancelled_at, title: 'Cancelled', note: order.cancel_reason },
  ]
  return all.filter(({ when }) => when).reverse().sort((a, b) => Date.parse(b.when!) - Date.parse(a.when!))
}

export function OrderAdminPage() {
  const { id = '' } = useParams()
  const client = useQueryClient()
  const [open, setOpen] = useState<'cancel' | 'ship' | null>(null)
  const { data: order, error, isLoading, refetch } = useQuery({
    queryKey: ['admin', 'order', id],
    queryFn: ({ signal }) => get<AdminOrder>(urls.admin.order(id), { signal }),
  })
  const done = () => client.invalidateQueries({ queryKey: ['admin'] })
  const move = useMutation({
    mutationFn: ({ action, body }: { action: 'ship' | 'deliver'; body?: object }) => post<AdminOrder>(urls.admin.orderAction(id, action), body),
    onSuccess: (changed) => {
      setOpen(null)
      toast(`${changed.number} is ${changed.status}.`)
      return done()
    },
    onError: (failure) => {
      toast(messageOf(failure), 'bad')
      refetch()
    },
  })
  if (isLoading) return <OrderSkeleton />
  if (!order) return <Failed error={error} retry={refetch} />

  const cod = isCod(order)
  const canCancel = ['pending_payment', 'payment_failed', 'confirmed', 'paid'].includes(order.status)
  const onTheWay = order.status === 'shipped'
  const moving = !['payment_failed', 'expired', 'cancelled'].includes(order.status)
  const history = historyOf(order)
  return (
    <div className="max-w-6xl">
      <Link to="/admin/orders" className="mb-2 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-ink">
        <ArrowLeft size={18} aria-hidden /> Orders
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3.5">
            <h1 className="title">{order.number}</h1>
            <Badge status={order.status} />
          </div>
          <p className="mt-1.5 text-muted">
            {moment(order.created_at)}, {cod ? 'cash on delivery' : 'online payment'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {(canCancel || (onTheWay && cod)) && (
            <Button look="danger" onClick={() => setOpen('cancel')}>
              {onTheWay ? 'Parcel came back' : 'Cancel order'}
            </Button>
          )}
          {['paid', 'confirmed'].includes(order.status) && <Button onClick={() => setOpen('ship')}>Mark as shipped</Button>}
          {onTheWay && (
            <Button busy={move.isPending} onClick={() => move.mutate({ action: 'deliver' })}>
              {cod ? `Delivered, ${money(order.total)} collected` : 'Mark as delivered'}
            </Button>
          )}
        </div>
      </div>

      {moving && (
        <Card className="mb-6">
          <Steps order={order} />
        </Card>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_23rem]">
        <div className="space-y-6">
          <Items order={order} productLink={(product) => `/admin/products/${product}`} showSku />
          <Card title="History">
            <ol>
              {history.map(({ when, title, note }, index) => (
                <li key={`${title}${when}`} className="relative flex gap-4 pb-5 last:pb-0">
                  {index < history.length - 1 && <span aria-hidden className="absolute left-[5px] top-4 h-full w-0.5 bg-line" />}
                  <span aria-hidden className={`relative mt-1.5 size-3 shrink-0 rounded-full ${index === 0 ? 'bg-brand' : 'bg-line'}`} />
                  <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4">
                    <p className="font-semibold">{title}</p>
                    <p className="text-[0.9rem] text-muted">{moment(when!)}</p>
                    {note && <p className="w-full break-words text-[0.93rem] text-muted">{note}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Customer">
            <p className="font-semibold">{order.customer.full_name}</p>
            <a href={`mailto:${order.customer.email}`} className="block break-all text-muted underline-offset-4 hover:underline">
              {order.customer.email}
            </a>
            <Link to={`/admin/orders?customer=${order.customer.id}`} className="mt-3 inline-block font-semibold text-brand underline-offset-4 hover:underline">
              All orders of this customer
            </Link>
          </Card>
          <PaymentCard order={order} showIds />
          <DeliveryCard order={order} />
          <p className="px-1 text-[0.92rem] text-muted">{order.stock_held ? 'The items are taken from the stock.' : 'The items were given back to the stock.'}</p>
        </div>
      </div>

      {open === 'ship' && <ShipDialog number={order.number} busy={move.isPending} onClose={() => setOpen(null)} onShip={(body) => move.mutate({ action: 'ship', body })} />}
      {open === 'cancel' && <CancelDialog<AdminOrder> order={order} url={urls.admin.orderAction(id, 'cancel')} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  )
}

type ShipProps = { number: string; busy: boolean; onClose: () => void; onShip: (body: { courier: string; tracking_number: string }) => void }

function ShipDialog({ number, busy, onClose, onShip }: ShipProps) {
  const [form, setForm] = useState({ courier: '', tracking_number: '' })
  return (
    <Dialog title={`Ship ${number}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          onShip(form)
        }}
      >
        <p className="text-muted">The customer gets an email. Both fields are optional.</p>
        <Input label="Courier" maxLength={60} placeholder="Delhivery" value={form.courier} onChange={(event) => setForm({ ...form, courier: event.target.value })} />
        <Input label="Tracking number" maxLength={60} value={form.tracking_number} onChange={(event) => setForm({ ...form, tracking_number: event.target.value })} />
        <div className="flex gap-3 pt-1">
          <Button type="submit" busy={busy}>
            Mark as shipped
          </Button>
          <Button look="plain" onClick={onClose}>
            Not yet
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
