import { useMutation } from '@tanstack/react-query'
import { Banknote, Check, CreditCard, MapPin, Truck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, Dialog, Picture, Textarea } from '../../components/ui'
import { messageOf, post } from '../../lib/api'
import { moment, money, payWay } from '../../lib/format'
import type { Order } from '../../lib/types'
import { toast } from '../../stores/toast'

// Shared by the customer's order page and the administrator's.

export const isCod = (order: Order) => order.payment_method === 'cod'

/** Counts down, and reports once when the time is up. */
export function TimeLeft({ until, onEnd }: { until: string; onEnd: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  const left = Math.max(0, Math.ceil((new Date(until).getTime() - now) / 1000))
  const ended = left === 0
  const report = useRef(onEnd)
  useEffect(() => {
    if (ended) {
      report.current()
      return
    }
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ended])
  if (ended) return <>The time to pay is over, but you can still try.</>
  return (
    <>
      We are keeping your items for{' '}
      <strong className="numbers">
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
      </strong>{' '}
      more minutes.
    </>
  )
}

/** How far the order is. A column on a phone, a row on a wider screen. */
export function Steps({ order }: { order: Order }) {
  const steps: (readonly [string, string | null])[] = isCod(order)
    ? [['Confirmed', order.created_at], ['Shipped', order.shipped_at], ['Delivered and paid', order.delivered_at]]
    : [['Placed', order.created_at], ['Paid', order.paid_at], ['Shipped', order.shipped_at], ['Delivered', order.delivered_at]]
  const next = steps.findIndex(([, when]) => !when)
  return (
    <ol className="flex flex-col sm:flex-row" aria-label="Progress">
      {steps.map(([name, when], index) => {
        const last = index === steps.length - 1
        return (
          <li key={name} aria-current={index === next ? 'step' : undefined} className={`relative flex gap-3.5 sm:block sm:flex-1 ${last ? 'sm:flex-none sm:pr-2' : 'pb-6 sm:pb-0'}`}>
            {!last && (
              <span
                aria-hidden
                className={`absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 sm:left-8 sm:right-0 sm:top-[15px] sm:h-0.5 sm:w-auto ${steps[index + 1][1] ? 'bg-brand' : 'bg-line'}`}
              />
            )}
            <span
              className={`relative grid size-8 shrink-0 place-items-center rounded-full ${when ? 'bg-brand text-white' : index === next ? 'border-2 border-brand bg-white' : 'border-2 border-line bg-white'}`}
            >
              {when ? <Check size={17} strokeWidth={3} aria-hidden /> : index === next && <span className="size-2.5 rounded-full bg-brand" />}
            </span>
            <div className="sm:mt-2.5 sm:pr-3">
              <p className={`font-semibold leading-tight ${when || index === next ? '' : 'text-muted'}`}>{name}</p>
              <p className="mt-0.5 text-[0.87rem] text-muted">{when ? moment(when) : index === next ? 'Next' : ''}</p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** `productLink` is where a product's name leads: the shop, or the admin area. */
export function Items({ order, productLink, showSku }: { order: Order; productLink: (id: number) => string; showSku?: boolean }) {
  const units = order.items.reduce((sum, { quantity }) => sum + quantity, 0)
  return (
    <Card title="Items" action={<span className="text-[0.92rem] text-muted">{units === 1 ? '1 item' : `${units} items`}</span>}>
      <ul className="-my-4 divide-y divide-line">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-center gap-4 py-4">
            <Picture src={item.image} alt="" className="size-16 shrink-0 rounded-xl text-[0px] sm:size-20" />
            <div className="min-w-0 flex-1">
              <Link to={productLink(item.product)} className="font-semibold leading-snug underline-offset-4 hover:underline">
                {item.name}
              </Link>
              {showSku && <p className="text-[0.87rem] text-muted">{item.sku}</p>}
              <p className="numbers mt-0.5 text-[0.92rem] text-muted">
                {money(item.price)} × {item.quantity}
              </p>
            </div>
            <p className="numbers font-semibold">{money(item.line_total)}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

type Sums = { subtotal: string | number; shipping: string | number; codFee?: string | number; total: string | number; totalLabel?: string }

/** Products + delivery + fee = total. Also used at checkout. */
export function PriceLines({ subtotal, shipping, codFee, total, totalLabel = 'Total' }: Sums) {
  const line = 'flex justify-between gap-4'
  return (
    <dl className="numbers space-y-2.5">
      <div className={line}>
        <dt className="text-muted">Products</dt>
        <dd>{money(subtotal)}</dd>
      </div>
      <div className={line}>
        <dt className="text-muted">Delivery</dt>
        <dd>{Number(shipping) ? money(shipping) : <span className="font-semibold text-leaf">Free</span>}</dd>
      </div>
      {!!Number(codFee) && (
        <div className={line}>
          <dt className="text-muted">Cash on delivery fee</dt>
          <dd>{money(codFee!)}</dd>
        </div>
      )}
      <div className={`${line} items-baseline border-t border-line pt-3.5 text-[1.25rem] font-semibold`}>
        <dt>{totalLabel}</dt>
        <dd>{money(total)}</dd>
      </div>
    </dl>
  )
}

/** The price and every attempt to pay it. `showIds` adds the Razorpay ids for the administrator. */
export function PaymentCard({ order, showIds }: { order: Order; showIds?: boolean }) {
  const tries = order.payments.filter(({ status }) => showIds || status !== 'created')
  const owed = isCod(order) && ['confirmed', 'shipped'].includes(order.status)
  return (
    <Card title="Payment">
      <PriceLines subtotal={order.subtotal} shipping={order.shipping_charge} codFee={order.cod_fee} total={order.total} totalLabel={owed ? 'To pay in cash' : 'Total'} />
      <p className="mt-4 flex items-center gap-2.5 text-[0.95rem] text-muted">
        {isCod(order) ? <Banknote size={19} aria-hidden /> : <CreditCard size={19} aria-hidden />}
        {isCod(order) ? 'Cash on delivery' : 'Online payment'}
      </p>
      {tries.length > 0 && (
        <ul className="mt-4 space-y-3.5 border-t border-line pt-4">
          {tries.map((row) => (
            <li key={row.id} className="text-[0.93rem]">
              <div className="flex items-center justify-between gap-3">
                <span>
                  <span className="numbers font-semibold">{money(row.amount)}</span> <span className="text-muted">{payWay(row.method)}</span>
                </span>
                <Badge status={row.status} label={row.method === 'cod' ? 'Collected' : undefined} />
              </div>
              <p className="mt-0.5 text-[0.87rem] text-muted">{moment(row.created_at)}</p>
              {showIds && row.razorpay_payment_id && <p className="break-all text-[0.87rem] text-muted">{row.razorpay_payment_id}</p>}
              {showIds && row.error_description && <p className="mt-0.5 text-[0.9rem]">{row.error_description}</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function DeliveryCard({ order }: { order: Order }) {
  const row = 'flex gap-3'
  const icon = 'mt-0.5 shrink-0 text-muted'
  return (
    <Card title="Delivery">
      <div className="space-y-4 text-[0.97rem]">
        <div className={row}>
          <MapPin size={19} className={icon} aria-hidden />
          <address className="min-w-0 break-words not-italic leading-relaxed">
            <span className="font-semibold">{order.ship_name}</span>
            <br />
            {order.ship_address}
            <br />
            {order.ship_city}, {order.ship_state} {order.ship_pincode}
            <br />
            {order.ship_phone}
          </address>
        </div>
        {(order.shipping_name || order.tracking_number || order.courier) && (
          <div className={row}>
            <Truck size={19} className={icon} aria-hidden />
            <div className="min-w-0">
              {order.shipping_name && (
                <p>
                  <span className="font-semibold">{order.shipping_name}</span> <span className="text-muted">{order.shipping_estimate}</span>
                </p>
              )}
              {order.courier && <p className="text-muted">Sent with {order.courier}</p>}
              {order.tracking_number && (
                <p className="break-all text-muted">
                  Tracking number <span className="font-semibold text-ink">{order.tracking_number}</span>
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

type CancelProps<T> = { order: Order; url: string; onClose: () => void; onDone: (order: T) => void }

export function CancelDialog<T extends Order>({ order, url, onClose, onDone }: CancelProps<T>) {
  const [reason, setReason] = useState('')
  const cameBack = order.status === 'shipped'
  const cancel = useMutation({
    mutationFn: () => post<T>(url, { reason: reason || (cameBack ? 'Not accepted at the door' : '') }),
    onSuccess: (changed) => {
      onDone(changed)
      toast(`${order.number} is cancelled.`)
      onClose()
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  return (
    <Dialog title={cameBack ? `${order.number} came back?` : `Cancel ${order.number}?`} onClose={onClose}>
      <p className="mb-4 text-muted">
        {cameBack
          ? 'The order is cancelled and its items go back into the stock. No cash was collected.'
          : order.status === 'paid'
            ? `${money(order.total)} will be refunded.`
            : 'It is not paid, so there is nothing to refund.'}
      </p>
      <Textarea label="Reason (optional)" maxLength={200} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
      <div className="mt-5 flex gap-3">
        <Button look="danger" busy={cancel.isPending} onClick={() => cancel.mutate()}>
          {cameBack ? 'Take it back' : 'Cancel order'}
        </Button>
        <Button look="plain" onClick={onClose}>
          Keep it
        </Button>
      </div>
    </Dialog>
  )
}
