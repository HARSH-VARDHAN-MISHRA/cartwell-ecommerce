import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Ban, CircleX, Clock, House, LoaderCircle, PackageCheck, Truck, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { OrderSkeleton } from '../../components/skeletons'
import { Button, ButtonLink, Empty, Failed } from '../../components/ui'
import { get, statusOf } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { day, money } from '../../lib/format'
import type { Order } from '../../lib/types'
import { CancelDialog, DeliveryCard, isCod, Items, PaymentCard, Steps, TimeLeft } from './OrderParts'
import { Simulator } from './Simulator'
import { usePayment } from './usePayment'

export function OrderPage() {
  const { id = '' } = useParams()
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['orders', 'one', id],
    queryFn: ({ signal }) => get<Order>(urls.order(id), { signal }),
  })
  if (isLoading) return <OrderSkeleton />
  if (statusOf(error) === 404)
    return (
      <Empty title="We could not find this order">
        <ButtonLink to="/orders" className="mt-4">
          See your orders
        </ButtonLink>
      </Empty>
    )
  if (!data) return <Failed error={error} retry={refetch} />
  return <OrderView key={data.id} order={data} reload={refetch} />
}

const good = 'bg-mint text-leaf'
const wait = 'bg-cream text-umber'
const calm = 'bg-info-soft text-info'
const bad = 'bg-blush text-red'
const off = 'bg-wash text-muted'
/** What each status says at the top of the page. */
const looks: Record<Order['status'], [headline: string, Icon: LucideIcon, colour: string]> = {
  pending_payment: ['Waiting for your payment', Clock, wait],
  confirmed: ['Your order is confirmed', PackageCheck, good],
  paid: ['Paid. We are packing it', PackageCheck, good],
  shipped: ['On its way to you', Truck, calm],
  delivered: ['Delivered', House, good],
  payment_failed: ['The payment failed', CircleX, bad],
  expired: ['This order ran out of time', Clock, off],
  cancelled: ['This order is cancelled', Ban, off],
}

function OrderView({ order, reload }: { order: Order; reload: () => void }) {
  const { pay, verify, check, save, busy, simulated, closeSimulator } = usePayment(order.id)
  const [cancelling, setCancelling] = useState(false)
  const [params, setParams] = useSearchParams()

  const payment = order.payments[0]
  const confirming = order.status === 'pending_payment' && payment?.status === 'pending'
  const canPay = !confirming && ['pending_payment', 'payment_failed', 'expired'].includes(order.status)
  const canCancel = ['pending_payment', 'payment_failed', 'confirmed', 'paid'].includes(order.status)

  // Coming from checkout: open the payment window once, without another click.
  const opened = useRef(false)
  useEffect(() => {
    if (params.get('pay') !== '1' || opened.current) return
    opened.current = true
    setParams({}, { replace: true })
    if (order.status === 'pending_payment') pay()
  }, [params, setParams, order.status, pay])

  // While the bank decides, keep asking.
  useEffect(() => {
    if (!confirming) return
    const timer = setInterval(check, 4000)
    return () => clearInterval(timer)
  }, [confirming, check])

  let note: ReactNode = null
  if (confirming) note = 'Your bank is still confirming the payment. This page updates by itself, and you do not need to pay again.'
  else if (order.status === 'pending_payment' && order.expires_at) note = <TimeLeft key={order.expires_at} until={order.expires_at} onEnd={reload} />
  else if (order.status === 'payment_failed')
    note = `${payment?.error_description || 'The bank did not say why.'} The items are not reserved now, but you can pay again while there is stock.`
  else if (order.status === 'expired') note = 'It was not paid in time, so the items went back on the shelf. You can still pay while there is stock.'
  else if (order.status === 'cancelled') note = order.cancel_reason
  else if (order.status === 'confirmed' || (order.status === 'shipped' && isCod(order)))
    note = `Please keep ${money(order.total)} ready in cash for the courier.`
  else if (order.status === 'paid' || order.status === 'shipped')
    note = order.shipping_estimate ? `${order.shipping_name} delivery usually takes ${order.shipping_estimate}.` : null
  else if (order.status === 'delivered' && order.delivered_at) note = `It arrived on ${day(order.delivered_at)}.`
  if (payment?.status === 'refund_pending') note = <>{note}. Your refund of {money(payment.amount)} has started.</>
  if (payment?.status === 'refunded') note = <>{note}. We refunded {money(payment.amount)}.</>

  const [headline, StatusIcon, colour] = looks[order.status]
  const moving = !['payment_failed', 'expired', 'cancelled'].includes(order.status)
  return (
    <>
      <Link to="/orders" className="mb-2 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-ink">
        <ArrowLeft size={18} aria-hidden /> Your orders
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="title">Order {order.number}</h1>
          <p className="mt-1.5 text-muted">Placed on {day(order.created_at)}</p>
        </div>
        {canCancel && (
          <Button look="danger" size="sm" onClick={() => setCancelling(true)}>
            Cancel order
          </Button>
        )}
      </div>

      <section className="mb-6 overflow-hidden rounded-2xl border border-line" aria-label="Status">
        <div className="flex flex-wrap items-start gap-x-5 gap-y-4 p-5 sm:items-center sm:p-6">
          <span className={`grid size-13 shrink-0 place-items-center rounded-full ${confirming ? wait : colour}`}>
            {confirming ? <LoaderCircle size={25} className="animate-spin" aria-hidden /> : <StatusIcon size={25} aria-hidden />}
          </span>
          <div className="min-w-56 flex-1" role="status">
            <h2 className="text-[1.35rem]">{confirming ? 'Confirming your payment' : headline}</h2>
            {note && <p className="mt-1 max-w-2xl leading-relaxed text-muted">{note}</p>}
          </div>
          {canPay && (
            <Button busy={busy} onClick={pay} className="w-full sm:w-auto sm:min-w-44">
              {order.status === 'pending_payment' ? `Pay ${money(order.total)}` : 'Pay again'}
            </Button>
          )}
        </div>
        {moving && (
          <div className="border-t border-line p-5 sm:p-6">
            <Steps order={order} />
          </div>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_23rem]">
        <div className="space-y-6">
          <Items order={order} productLink={(id) => `/products/${id}`} />
          <DeliveryCard order={order} />
        </div>
        <PaymentCard order={order} />
      </div>

      {simulated && <Simulator data={simulated} onClose={closeSimulator} onPaid={verify} onOther={check} />}
      {cancelling && (
        <CancelDialog<Order> order={order} url={urls.orderAction(order.id, 'cancel')} onClose={() => setCancelling(false)} onDone={save} />
      )}
    </>
  )
}
