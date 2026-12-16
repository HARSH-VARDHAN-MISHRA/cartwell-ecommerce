import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { Badge, Button, ButtonLink, Empty, Failed, Loading } from '../../components/ui'
import { get, statusOf } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { day, moment, money, words } from '../../lib/format'
import type { Order } from '../../lib/types'
import { AddressBlock, CancelDialog, Items, Steps, TimeLeft } from './OrderParts'
import { Simulator } from './Simulator'
import { usePayment } from './usePayment'

export function OrderPage() {
  const { id = '' } = useParams()
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['orders', 'one', id],
    queryFn: () => get<Order>(urls.order(id)),
  })
  if (isLoading) return <Loading />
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

const headlines: Record<Order['status'], string> = {
  pending_payment: 'Almost yours',
  paid: 'Paid. We are packing it',
  shipped: 'On its way to you',
  delivered: 'Delivered',
  payment_failed: 'The payment failed',
  expired: 'This order ran out of time',
  cancelled: 'This order is cancelled',
}

function OrderView({ order, reload }: { order: Order; reload: () => void }) {
  const { pay, verify, check, save, busy, simulated, closeSimulator } = usePayment(order.id)
  const [cancelling, setCancelling] = useState(false)
  const [params, setParams] = useSearchParams()

  const payment = order.payments[0]
  const confirming = order.status === 'pending_payment' && payment?.status === 'pending'
  const canPay = !confirming && ['pending_payment', 'payment_failed', 'expired'].includes(order.status)
  const canCancel = ['pending_payment', 'payment_failed', 'paid'].includes(order.status)
  const tries = order.payments.filter(({ status }) => status !== 'created')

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
  else if (order.status === 'pending_payment') note = <TimeLeft key={order.expires_at} until={order.expires_at} onEnd={reload} />
  else if (order.status === 'payment_failed')
    note = `${payment?.error_description || 'The bank did not say why.'} The items are not reserved now, but you can pay again while there is stock.`
  else if (order.status === 'expired') note = 'It was not paid in time, so the items went back on the shelf. You can still pay while there is stock.'
  else if (order.status === 'cancelled') note = order.cancel_reason
  if (payment?.status === 'refund_pending') note = <>{note}. Your refund of {money(payment.amount)} has started.</>
  if (payment?.status === 'refunded') note = <>{note}. We refunded {money(payment.amount)}.</>

  return (
    <>
      <p className="mt-2 font-semibold text-muted">
        {order.number}, {day(order.created_at)}
      </p>
      <h1 className={`display mt-1 text-[clamp(2.4rem,6vw,4rem)] ${order.status === 'payment_failed' ? 'text-red' : 'text-blue'}`}>
        {confirming ? 'Confirming your payment' : headlines[order.status]}
      </h1>
      {note && <p className="mt-4 max-w-2xl text-[1.15rem] leading-relaxed">{note}</p>}
      {(canPay || canCancel) && (
        <div className="mt-6 flex flex-wrap gap-3">
          {canPay && (
            <Button look="gold" busy={busy} onClick={pay} className="min-w-48">
              {order.status === 'pending_payment' ? `Pay ${money(order.total)}` : 'Pay again'}
            </Button>
          )}
          {canCancel && (
            <Button look="danger" onClick={() => setCancelling(true)}>
              Cancel order
            </Button>
          )}
        </div>
      )}
      {['paid', 'shipped', 'delivered'].includes(order.status) && <Steps order={order} />}

      <div className="mt-10 grid items-start gap-10 lg:grid-cols-[1fr_22rem] lg:gap-14">
        <Items order={order} />
        <div className="space-y-8">
          <AddressBlock order={order} />
          {tries.length > 0 && (
            <section>
              <h2 className="mb-2 text-2xl">Payments</h2>
              <ul className="space-y-3">
                {tries.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <span className="numbers font-semibold">{money(row.amount)}</span>{' '}
                      <span className="text-[0.92rem] text-muted">
                        {row.method && `${row.method === 'upi' ? 'UPI' : words(row.method)}, `}
                        {moment(row.created_at)}
                      </span>
                    </span>
                    <Badge status={row.status} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {simulated && <Simulator data={simulated} onClose={closeSimulator} onPaid={verify} onOther={check} />}
      {cancelling && (
        <CancelDialog<Order> order={order} url={urls.orderAction(order.id, 'cancel')} onClose={() => setCancelling(false)} onDone={save} />
      )}
    </>
  )
}
