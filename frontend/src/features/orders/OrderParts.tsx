import { useMutation } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Dialog, Picture, Textarea } from '../../components/ui'
import { messageOf, post } from '../../lib/api'
import { moment, money } from '../../lib/format'
import type { Order } from '../../lib/types'
import { toast } from '../../stores/toast'

// Shared by the customer's order page and the administrator's.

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

export function Steps({ order }: { order: Order }) {
  const steps = [
    ['Paid', order.paid_at],
    ['Shipped', order.shipped_at],
    ['Delivered', order.delivered_at],
  ] as const
  return (
    <ol className="mt-8 flex max-w-xl" aria-label="Progress">
      {steps.map(([name, when], index) => (
        <li key={name} className="relative flex-1">
          {index < 2 && (
            <span aria-hidden className={`absolute left-8 right-0 top-[15px] h-[3px] ${steps[index + 1][1] ? 'bg-leaf' : 'bg-line'}`} />
          )}
          <span className={`relative grid size-8 place-items-center rounded-full ${when ? 'bg-leaf text-white' : 'border-3 border-line bg-white'}`}>
            {when && <Check size={18} strokeWidth={3} />}
          </span>
          <p className={`mt-2 font-semibold ${when ? '' : 'text-muted'}`}>{name}</p>
          <p className="pr-2 text-[0.88rem] text-muted">{when ? moment(when) : 'Not yet'}</p>
        </li>
      ))}
    </ol>
  )
}

export function Items({ order }: { order: Order }) {
  return (
    <section>
      <h2 className="mb-3 text-2xl">Items</h2>
      <ul className="divide-y divide-line border-y border-line">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-center gap-4 py-4">
            <Picture src={item.image} alt="" className="size-18 rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-snug">{item.name}</p>
              <p className="numbers text-[0.92rem] text-muted">
                {item.quantity} × {money(item.price)}
              </p>
            </div>
            <p className="numbers font-semibold">{money(item.line_total)}</p>
          </li>
        ))}
      </ul>
      <p className="flex justify-between py-4 text-[1.3rem] font-semibold">
        Total <span className="numbers">{money(order.total)}</span>
      </p>
    </section>
  )
}

export function AddressBlock({ order }: { order: Order }) {
  return (
    <section>
      <h2 className="mb-2 text-2xl">Going to</h2>
      <address className="not-italic leading-relaxed">
        {order.ship_name}
        <br />
        {order.ship_address}
        <br />
        {order.ship_city}, {order.ship_state} {order.ship_pincode}
        <br />
        {order.ship_phone}
      </address>
    </section>
  )
}

type CancelProps<T> = { order: Order; url: string; onClose: () => void; onDone: (order: T) => void }

export function CancelDialog<T extends Order>({ order, url, onClose, onDone }: CancelProps<T>) {
  const [reason, setReason] = useState('')
  const cancel = useMutation({
    mutationFn: () => post<T>(url, { reason }),
    onSuccess: (changed) => {
      onDone(changed)
      toast(`${order.number} is cancelled.`)
      onClose()
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  return (
    <Dialog title={`Cancel ${order.number}?`} onClose={onClose}>
      <p className="mb-4 text-muted">
        {order.status === 'paid' ? `${money(order.total)} will be refunded.` : 'It is not paid, so there is nothing to refund.'}
      </p>
      <Textarea label="Reason (optional)" maxLength={200} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
      <div className="mt-5 flex gap-3">
        <Button look="danger" busy={cancel.isPending} onClick={() => cancel.mutate()}>
          Cancel order
        </Button>
        <Button look="plain" onClick={onClose}>
          Keep it
        </Button>
      </div>
    </Dialog>
  )
}
