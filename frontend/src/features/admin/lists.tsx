import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, NavLink } from 'react-router'
import { Badge, Button, ButtonLink, Dialog, Picture } from '../../components/ui'
import { get, messageOf, patch, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { moment, money, payWay, words } from '../../lib/format'
import type { AdminOrder, AdminProduct, Alert, AuditLog, Category, Customer, EmailLog, Payment, WebhookEvent } from '../../lib/types'
import { toast } from '../../stores/toast'
import { options, type FilterDef } from '../../components/filters/filters'
import { DataList, Two } from './DataList'

const link = 'font-semibold text-brand underline-offset-4 hover:underline'
const choices = (...values: string[]) => values.map((value) => [value, words(value)] as const)
const pick = (key: string, label: string, ...pairs: (readonly [string, string])[]): FilterDef => ({ kind: 'choice', key, label, options: options(pairs) })
const tick = (key: string, label: string, ...pairs: (readonly [string, string])[]): FilterDef => ({ ...pick(key, label, ...pairs), multi: true } as FilterDef)
const dates: FilterDef = { kind: 'date', keys: ['created_from', 'created_to'], label: 'Date' }

// The filters stand outside the pages, so that they are the same objects at every render.
const orderFilters = [
  tick('status', 'Status', ['pending_payment', 'Waiting for payment'], ...choices('confirmed', 'paid', 'shipped', 'delivered', 'payment_failed', 'expired', 'cancelled')),
  pick('payment_method', 'Payment', ['online', 'Online'], ['cod', 'Cash on delivery']),
  dates,
  { ...pick('customer', 'Customer'), hidden: true },
]
const paymentFilters = [
  tick('status', 'Status', ['created', 'Started'], ['pending', 'Pending'], ['captured', 'Verified'], ['failed', 'Failed'], ['refund_pending', 'Refunding'], ['refunded', 'Refunded']),
  dates,
]
const webhookFilters = [tick('status', 'Status', ...choices('received', 'processed', 'failed')), dates]
const customerFilters = [
  pick('is_active', 'Account', ['true', 'Switched on'], ['false', 'Switched off']),
  pick('verified', 'Email', ['true', 'Confirmed'], ['false', 'Not confirmed']),
  dates,
]
const auditFilters = [tick('action', 'Change', ...choices('created', 'updated', 'deleted', 'stock')), dates]
const emailFilters = [tick('status', 'Status', ...choices('queued', 'sending', 'sent', 'failed', 'dropped')), dates]
const alertFilters = [
  pick('open', 'State', ['true', 'Open'], ['false', 'Resolved']),
  tick('kind', 'Kind', ...choices('low_stock', 'email_failed', 'payment_mismatch', 'late_payment', 'refund_failed', 'webhook_failed')),
]
const productSorts = options([['', 'Newest first'], ['name', 'Name'], ['stock', 'Least stock'], ['-stock', 'Most stock'], ['price', 'Cheapest'], ['-price', 'Most expensive']])

/** A small action in a row: do it, say so, and load the admin data again. */
function useRowAction<T>(action: (row: T) => Promise<unknown>, done: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: action,
    onSuccess: () => {
      toast(done)
      return client.invalidateQueries({ queryKey: ['admin'] })
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
}

export function ProductsPage() {
  const categories = useQuery({ queryKey: ['admin', 'categories'], queryFn: ({ signal }) => get<Category[]>(urls.admin.categories, { signal }) })
  const filters = useMemo(
    () => [
      tick('category', 'Category', ...(categories.data ?? []).map(({ id, name }) => [String(id), name] as const)),
      pick('low_stock', 'Stock', ['true', 'Low or none'], ['false', 'Enough']),
      pick('is_active', 'Status', ['true', 'Active'], ['false', 'Hidden']),
      { kind: 'number', keys: ['price_min', 'price_max'], label: 'Price' } as FilterDef,
      pick('has_image', 'Picture', ['true', 'With a picture'], ['false', 'Without a picture']),
    ],
    [categories.data],
  )
  return (
    <DataList<AdminProduct>
      title="Products"
      noun="products"
      url={urls.admin.products}
      search="Name, SKU or category"
      empty="No products yet"
      action={
        <ButtonLink to="/admin/products/new">
          <Plus size={18} /> New product
        </ButtonLink>
      }
      filters={filters}
      sorts={productSorts}
      columns={[
        {
          name: 'Product',
          cell: ({ id, name, sku, images }) => (
            <Link to={`/admin/products/${id}`} className="flex items-center gap-3 hover:underline">
              <Picture src={images[0]?.url} alt="" className="size-12 shrink-0 rounded-lg text-[0px]" />
              <Two top={name} bottom={sku} />
            </Link>
          ),
        },
        { name: 'Category', cell: ({ category }) => category.name },
        { name: 'Price', right: true, cell: ({ price }) => money(price) },
        {
          name: 'Stock',
          right: true,
          cell: ({ stock, low_stock_at }) => (
            <span className={stock <= low_stock_at ? 'font-semibold text-red' : ''}>{stock === 0 ? 'None' : stock <= low_stock_at ? `${stock}, low` : stock}</span>
          ),
        },
        { name: 'Status', cell: ({ is_active }) => <Badge status={is_active ? 'active' : 'hidden'} /> },
      ]}
    />
  )
}

export function OrdersAdminPage() {
  return (
    <DataList<AdminOrder>
      title="Orders"
      noun="orders"
      url={urls.admin.orders}
      search="Number, name, email or phone"
      empty="No orders yet"
      filters={orderFilters}
      columns={[
        { name: 'Order', cell: (order) => <Two top={<Link className={link} to={`/admin/orders/${order.id}`}>{order.number}</Link>} bottom={moment(order.created_at)} /> },
        { name: 'Customer', cell: ({ customer }) => <Two top={customer.full_name} bottom={customer.email} /> },
        { name: 'Items', right: true, cell: ({ items }) => items.reduce((sum, { quantity }) => sum + quantity, 0) },
        { name: 'Total', right: true, cell: ({ total }) => money(total) },
        { name: 'Payment', cell: ({ payment_method }) => (payment_method === 'cod' ? 'Cash on delivery' : 'Online') },
        { name: 'Status', cell: ({ status }) => <Badge status={status} /> },
      ]}
    />
  )
}

function PaymentTabs() {
  const tab = ({ isActive }: { isActive: boolean }) => `flex min-h-9 items-center rounded-md px-4 text-[0.95rem] font-semibold ${isActive ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'}`
  return (
    <nav className="flex gap-1 rounded-lg bg-wash p-1" aria-label="Payments">
      <NavLink to="/admin/payments" end className={tab}>
        Payments
      </NavLink>
      <NavLink to="/admin/payments/webhooks" className={tab}>
        Webhooks
      </NavLink>
    </nav>
  )
}

export function PaymentsPage() {
  return (
    <DataList<Payment>
      title="Payments"
      noun="payments"
      url={urls.admin.payments}
      search="Order, email or Razorpay id"
      empty="No payments yet"
      action={<PaymentTabs />}
      filters={paymentFilters}
      columns={[
        { name: 'Order', cell: (payment) => <Two top={<Link className={link} to={`/admin/orders/${payment.order}`}>{payment.order_number}</Link>} bottom={payment.customer_email} /> },
        { name: 'Amount', right: true, cell: ({ amount }) => money(amount) },
        { name: 'Status', cell: ({ status }) => <Badge status={status} /> },
        { name: 'Method', cell: ({ method }) => payWay(method) },
        { name: 'Razorpay payment', cell: ({ razorpay_payment_id, error_description }) => <Two top={razorpay_payment_id ?? 'None'} bottom={error_description} /> },
        { name: 'Started', cell: ({ created_at }) => <span className="whitespace-nowrap">{moment(created_at)}</span> },
      ]}
    />
  )
}

export function WebhooksPage() {
  return (
    <DataList<WebhookEvent>
      title="Webhooks"
      noun="events"
      url={urls.admin.webhooks}
      search="Event id or type"
      empty="Razorpay has not sent anything yet"
      action={<PaymentTabs />}
      filters={webhookFilters}
      columns={[
        { name: 'Event', cell: ({ event_type, event_id }) => <Two top={event_type} bottom={event_id} /> },
        { name: 'Deliveries', right: true, cell: ({ deliveries }) => deliveries },
        { name: 'Status', cell: ({ status }) => <Badge status={status} /> },
        { name: 'Note', cell: ({ error }) => error },
        { name: 'First received', cell: ({ created_at }) => <span className="whitespace-nowrap">{moment(created_at)}</span> },
      ]}
    />
  )
}

export function CustomersPage() {
  const change = useRowAction(({ id, is_active }: Customer) => patch(urls.admin.customer(id), { is_active: !is_active }), 'The customer is updated.')
  return (
    <DataList<Customer>
      title="Customers"
      noun="customers"
      url={urls.admin.customers}
      search="Name, email or mobile"
      empty="No customers yet"
      filters={customerFilters}
      columns={[
        { name: 'Customer', cell: ({ full_name, email }) => <Two top={full_name} bottom={email} /> },
        { name: 'Mobile', cell: ({ mobile }) => <span className="numbers">{mobile}</span> },
        { name: 'Orders', right: true, cell: ({ id, order_count }) => (order_count ? <Link className={link} to={`/admin/orders?customer=${id}`}>{order_count}</Link> : 0) },
        { name: 'Spent', right: true, cell: ({ total_spent }) => money(total_spent) },
        { name: 'Joined', cell: ({ created_at }) => <span className="whitespace-nowrap">{moment(created_at)}</span> },
        { name: 'Status', cell: ({ is_active, email_verified_at }) => <Badge status={!email_verified_at ? 'unverified' : is_active ? 'active' : 'off'} label={email_verified_at && !is_active ? 'Switched off' : undefined} /> },
        {
          name: 'Action',
          cell: (customer) =>
            customer.email_verified_at && (
              <Button size="sm" look={customer.is_active ? 'danger' : 'plain'} className="whitespace-nowrap" busy={change.isPending && change.variables.id === customer.id} disabled={change.isPending} onClick={() => change.mutate(customer)}>
                {customer.is_active ? 'Switch off' : 'Switch on'}
              </Button>
            ),
        },
      ]}
    />
  )
}

export function Changes({ log }: { log: AuditLog }) {
  if (log.action === 'stock') {
    const change = log.stock_after - log.stock_before
    return (
      <span className="numbers whitespace-nowrap">
        {log.stock_before} → {log.stock_after} <strong className={change < 0 ? 'text-red' : 'text-leaf'}>({change > 0 && '+'}{change})</strong>
      </span>
    )
  }
  if (log.action !== 'updated') return null
  return (
    <ul className="max-w-md">
      {Object.entries(log.changes).map(([field, { old, new: now }]) => (
        <li key={field} className="line-clamp-2 break-words">
          <span className="text-muted">{words(field)}:</span> {String(old ?? 'none')} → {String(now ?? 'none')}
        </li>
      ))}
    </ul>
  )
}

export function AuditPage() {
  return (
    <DataList<AuditLog>
      title="Audit log"
      noun="changes"
      url={urls.admin.audit}
      search="SKU, product, person or reason"
      empty="Nothing has changed yet"
      filters={auditFilters}
      columns={[
        { name: 'When', cell: ({ created_at }) => <span className="whitespace-nowrap">{moment(created_at)}</span> },
        { name: 'Product', cell: (log) => <Two top={<Link className={link} to={`/admin/products/${log.product}`}>{log.product_name}</Link>} bottom={log.sku} /> },
        { name: 'Action', cell: ({ action }) => <Badge status={action} label={words(action)} /> },
        { name: 'Change', cell: (log) => <Changes log={log} /> },
        { name: 'Reason', cell: ({ reason }) => reason },
        { name: 'By', cell: ({ actor_email }) => actor_email },
      ]}
    />
  )
}

export function EmailsPage() {
  const [open, setOpen] = useState<EmailLog | null>(null)
  const retry = useRowAction(({ id }: EmailLog) => post(urls.admin.emailRetry(id)), 'The email is in the queue again.')
  return (
    <>
      <DataList<EmailLog>
        title="Emails"
        noun="emails"
        url={urls.admin.emails}
        search="Address or subject"
        empty="No emails yet"
        filters={emailFilters}
        columns={[
          { name: 'Email', cell: (email) => <Two top={<button className={`text-left ${link}`} onClick={() => setOpen(email)}>{email.subject}</button>} bottom={email.to} /> },
          { name: 'Status', cell: ({ status }) => <Badge status={status} /> },
          { name: 'Tries', right: true, cell: ({ attempts }) => attempts },
          { name: 'Last error', cell: ({ last_error }) => <span className="line-clamp-2 max-w-xs break-words text-[0.88rem]">{last_error}</span> },
          { name: 'Created', cell: ({ created_at }) => <span className="whitespace-nowrap">{moment(created_at)}</span> },
          { name: 'Action', cell: (email) => email.status === 'failed' && !email.kind.endsWith('_otp') && <Button size="sm" look="plain" busy={retry.isPending && retry.variables.id === email.id} disabled={retry.isPending} onClick={() => retry.mutate(email)}>Send again</Button> },
        ]}
      />
      {open && (
        <Dialog title={open.subject} onClose={() => setOpen(null)}>
          <p className="mb-4 text-muted">To {open.to}</p>
          <p className="whitespace-pre-wrap break-words leading-relaxed">{open.body || 'This email had a code in it, so its text was removed after sending.'}</p>
        </Dialog>
      )}
    </>
  )
}

export function AlertsPage() {
  const resolve = useRowAction(({ id }: Alert) => post(urls.admin.alertResolve(id)), 'The alert is resolved.')
  return (
    <DataList<Alert>
      title="Alerts"
      noun="alerts"
      url={urls.admin.alerts}
      search="Message"
      empty="No alerts. Everything is fine"
      filters={alertFilters}
      columns={[
        {
          name: 'Alert',
          cell: ({ kind, message, product, order }) => {
            const to = order ? `/admin/orders/${order}` : product ? `/admin/products/${product}` : null
            return <Two top={to ? <Link className={link} to={to}>{message}</Link> : message} bottom={words(kind)} />
          },
        },
        { name: 'Raised', cell: ({ created_at }) => <span className="whitespace-nowrap">{moment(created_at)}</span> },
        { name: 'Status', cell: ({ resolved_at }) => <Badge status={resolved_at ? 'resolved' : 'open'} /> },
        { name: 'Resolved by', cell: ({ resolved_at, resolved_by }) => resolved_at && (resolved_by ?? 'By itself') },
        { name: 'Action', cell: (alert) => !alert.resolved_at && <Button size="sm" look="plain" busy={resolve.isPending && resolve.variables.id === alert.id} disabled={resolve.isPending} onClick={() => resolve.mutate(alert)}>Resolve</Button> },
      ]}
    />
  )
}
