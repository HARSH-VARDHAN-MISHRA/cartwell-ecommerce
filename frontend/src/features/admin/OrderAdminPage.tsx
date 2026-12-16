import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Badge, Button, Failed, Loading } from '../../components/ui'
import { get, messageOf, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { moment, money, words } from '../../lib/format'
import type { AdminOrder } from '../../lib/types'
import { toast } from '../../stores/toast'
import { AddressBlock, CancelDialog, Items, Steps } from '../orders/OrderParts'

export function OrderAdminPage() {
  const { id = '' } = useParams()
  const client = useQueryClient()
  const [cancelling, setCancelling] = useState(false)
  const { data: order, error, isLoading, refetch } = useQuery({
    queryKey: ['admin', 'order', id],
    queryFn: ({ signal }) => get<AdminOrder>(urls.admin.order(id), { signal }),
  })
  const done = () => client.invalidateQueries({ queryKey: ['admin'] })
  const move = useMutation({
    mutationFn: (action: 'ship' | 'deliver') => post<AdminOrder>(urls.admin.orderAction(id, action)),
    onSuccess: (changed) => {
      toast(`${changed.number} is ${changed.status}.`)
      return done()
    },
    onError: (failure) => {
      toast(messageOf(failure), 'bad')
      refetch()
    },
  })
  if (isLoading) return <Loading />
  if (!order) return <Failed error={error} retry={refetch} />
  return (
    <>
      <Link to="/admin/orders" className="mb-3 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-ink">
        <ArrowLeft size={18} /> Orders
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="title">{order.number}</h1>
          <Badge status={order.status} />
        </div>
        <div className="flex gap-3">
          {order.status === 'paid' && (
            <Button busy={move.isPending} onClick={() => move.mutate('ship')}>
              Mark as shipped
            </Button>
          )}
          {order.status === 'shipped' && (
            <Button busy={move.isPending} onClick={() => move.mutate('deliver')}>
              Mark as delivered
            </Button>
          )}
          {['pending_payment', 'payment_failed', 'paid'].includes(order.status) && (
            <Button look="danger" onClick={() => setCancelling(true)}>
              Cancel order
            </Button>
          )}
        </div>
      </div>
      <p className="mt-1 text-muted">
        {order.customer.full_name}, {order.customer.email}, {moment(order.created_at)}
      </p>
      {order.cancel_reason && <p className="mt-3">Cancelled: {order.cancel_reason}</p>}
      {order.paid_at && order.status !== 'cancelled' && <Steps order={order} />}
      <div className="mt-8 grid items-start gap-10 xl:grid-cols-[1fr_24rem]">
        <Items order={order} />
        <div className="space-y-8">
          <section>
            <h2 className="mb-2 text-xl">Stock</h2>
            <p>{order.stock_held ? 'This order has taken its stock.' : 'The stock of this order was given back.'}</p>
          </section>
          <AddressBlock order={order} />
          <section>
            <h2 className="mb-2 text-xl">Payments</h2>
            {order.payments.length === 0 && <p className="text-muted">The customer has not started a payment.</p>}
            <ul className="space-y-4">
              {order.payments.map((payment) => (
                <li key={payment.id}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="numbers font-semibold">
                      {money(payment.amount)} <span className="font-normal text-muted">{payment.method === 'upi' ? 'UPI' : words(payment.method)}</span>
                    </span>
                    <Badge status={payment.status} />
                  </div>
                  <p className="break-all text-[0.86rem] text-muted">{payment.razorpay_payment_id ?? 'No Razorpay payment yet'}</p>
                  {payment.error_description && <p className="text-[0.9rem]">{payment.error_description}</p>}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {cancelling && <CancelDialog<AdminOrder> order={order} url={urls.admin.orderAction(id, 'cancel')} onClose={() => setCancelling(false)} onDone={done} />}
    </>
  )
}
