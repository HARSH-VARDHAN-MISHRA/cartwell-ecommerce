import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { CardsSkeleton } from '../../components/skeletons'
import { Button, Card, Dialog, Failed, Input, Switch } from '../../components/ui'
import { fieldErrorsOf, get, messageOf, patch, post, remove } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { money } from '../../lib/format'
import type { Category, CodSettings, ShippingMethod } from '../../lib/types'
import { toast } from '../../stores/toast'

/** After a change here, the prices at checkout are out of date too. */
function useSaved() {
  const client = useQueryClient()
  return (text: string) => {
    toast(text)
    client.invalidateQueries({ queryKey: ['cart', 'options'] })
    return client.invalidateQueries({ queryKey: ['admin'] })
  }
}
const complain = (error: unknown) => toast(messageOf(error), 'bad')

export function DeliveryPage() {
  const methods = useQuery({ queryKey: ['admin', 'shipping'], queryFn: ({ signal }) => get<ShippingMethod[]>(urls.admin.shippingMethods, { signal }) })
  const cod = useQuery({ queryKey: ['admin', 'cod'], queryFn: ({ signal }) => get<CodSettings>(urls.admin.codSettings, { signal }) })
  const categories = useQuery({ queryKey: ['admin', 'categories'], queryFn: ({ signal }) => get<Category[]>(urls.admin.categories, { signal }) })
  const failed = [methods, cod, categories].find(({ isError }) => isError)
  return (
    <div className="max-w-4xl">
      <h1 className="title mb-5">Delivery and cash on delivery</h1>
      {failed ? (
        <Failed error={failed.error} retry={failed.refetch} />
      ) : !methods.data || !cod.data || !categories.data ? (
        <CardsSkeleton count={3} />
      ) : (
        <div className="space-y-6">
          <Methods rows={methods.data} />
          <CashRules rules={cod.data} />
          <CashCategories rows={categories.data} />
        </div>
      )}
    </div>
  )
}

function Methods({ rows }: { rows: ShippingMethod[] }) {
  const saved = useSaved()
  const [editing, setEditing] = useState<ShippingMethod | 'new' | null>(null)
  const toggle = useMutation({
    mutationFn: ({ id, is_active }: ShippingMethod) => patch(urls.admin.shippingMethod(id), { is_active: !is_active }),
    onSuccess: () => saved('The delivery option is updated.'),
    onError: complain,
  })
  return (
    <Card
      title="Delivery options"
      action={
        <Button size="sm" look="plain" onClick={() => setEditing('new')}>
          <Plus size={17} aria-hidden /> Add
        </Button>
      }
    >
      {!rows.some(({ is_active }) => is_active) && <p className="mb-3 rounded-xl bg-blush p-4 font-medium text-red">No option is switched on, so nobody can check out.</p>}
      <ul className="divide-y divide-line">
        {rows.map((method) => (
          <li key={method.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3.5">
            <div className="min-w-44 flex-1">
              <p className="font-semibold">{method.name}</p>
              <p className="text-[0.92rem] text-muted">{method.estimate}</p>
            </div>
            <div className="numbers text-right">
              <p className="font-semibold">{Number(method.charge) ? money(method.charge) : 'Free'}</p>
              {method.free_above && <p className="text-[0.88rem] text-muted">free from {money(method.free_above)}</p>}
            </div>
            <div className="flex w-full items-center justify-between gap-5 sm:w-auto">
              <Switch label={`Offer ${method.name}`} on={method.is_active} busy={toggle.isPending && toggle.variables.id === method.id} onChange={() => toggle.mutate(method)} />
              <Button size="sm" look="plain" onClick={() => setEditing(method)}>
                Edit
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {editing && <MethodDialog method={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function MethodDialog({ method, onClose }: { method?: ShippingMethod; onClose: () => void }) {
  const saved = useSaved()
  const [form, setForm] = useState({ name: method?.name ?? '', estimate: method?.estimate ?? '', charge: method?.charge ?? '', free_above: method?.free_above ?? '' })
  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, free_above: form.free_above || null }
      return method ? patch(urls.admin.shippingMethod(method.id), body) : post(urls.admin.shippingMethods, body)
    },
    onSuccess: () => {
      onClose()
      return saved('The delivery option is saved.')
    },
    onError: complain,
  })
  const erase = useMutation({
    mutationFn: () => remove(urls.admin.shippingMethod(method!.id)),
    onSuccess: () => {
      onClose()
      return saved('The delivery option is deleted.')
    },
    onError: complain,
  })
  const errors = fieldErrorsOf(save.error)
  const field = (name: keyof typeof form) => ({ value: form[name], error: errors[name], onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }) })
  return (
    <Dialog title={method ? `Edit ${method.name}` : 'New delivery option'} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Input label="Name" required maxLength={60} placeholder="Express" {...field('name')} />
        <Input label="How long it takes" required maxLength={60} placeholder="1 to 2 days" {...field('estimate')} />
        <div className="grid grid-cols-2 gap-4">
          <Input label="Price (₹)" required type="number" min="0" step="0.01" {...field('charge')} />
          <Input label="Free from (₹)" type="number" min="0" step="0.01" hint="Empty: never free" {...field('free_above')} />
        </div>
        <div className="flex gap-3 pt-1">
          <Button type="submit" busy={save.isPending} disabled={erase.isPending}>
            Save
          </Button>
          {method && (
            <Button look="danger" busy={erase.isPending} disabled={save.isPending} onClick={() => erase.mutate()}>
              Delete
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  )
}

function CashRules({ rules }: { rules: CodSettings }) {
  const saved = useSaved()
  const [form, setForm] = useState({ min_amount: rules.min_amount, max_amount: rules.max_amount ?? '', fee: rules.fee })
  const save = useMutation({
    mutationFn: (body: object) => patch<CodSettings>(urls.admin.codSettings, body),
    onSuccess: () => saved('The rules for cash are saved.'),
    onError: complain,
  })
  const errors = fieldErrorsOf(save.error)
  const field = (name: keyof typeof form) => ({
    type: 'number',
    min: '0',
    step: '0.01',
    value: form[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  })
  const switching = save.isPending && 'is_enabled' in (save.variables ?? {})
  return (
    <Card title="Cash on delivery" action={<Switch label="Offer cash on delivery" on={rules.is_enabled} busy={switching} onChange={(is_enabled) => save.mutate({ is_enabled })} />}>
      {rules.is_enabled ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate({ ...form, max_amount: form.max_amount || null })
          }}
        >
          <div className="grid gap-5 sm:grid-cols-3">
            <Input label="From (₹)" required hint="Lowest value of the products" {...field('min_amount')} />
            <Input label="Up to (₹)" hint="Empty: no upper limit" {...field('max_amount')} />
            <Input label="Fee (₹)" required hint="Added to a cash order" {...field('fee')} />
          </div>
          <Button type="submit" className="mt-5" busy={save.isPending && !switching}>
            Save the rules
          </Button>
        </form>
      ) : (
        <p className="text-muted">Customers can only pay online.</p>
      )}
    </Card>
  )
}

function CashCategories({ rows }: { rows: Category[] }) {
  const saved = useSaved()
  const toggle = useMutation({
    mutationFn: ({ id, cod_allowed }: Category) => patch(urls.admin.category(id), { cod_allowed: !cod_allowed }),
    onSuccess: () => saved('The category is updated.'),
    onError: complain,
  })
  return (
    <Card title="Categories that can be paid in cash">
      <p className="text-muted">One product from a category that is off is enough to refuse cash for the whole cart.</p>
      {rows.length === 0 && <p className="mt-4">There are no categories yet.</p>}
      <ul className="mt-2 divide-y divide-line">
        {rows.map((category) => (
          <li key={category.id} className="flex items-center justify-between gap-4 py-3">
            <span className="font-semibold">{category.name}</span>
            <Switch label={`Cash for ${category.name}`} on={category.cod_allowed} busy={toggle.isPending && toggle.variables.id === category.id} onChange={() => toggle.mutate(category)} />
          </li>
        ))}
      </ul>
    </Card>
  )
}
