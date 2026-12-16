import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { Button, Failed, Input, Loading, Picture, Select, Textarea } from '../../components/ui'
import { api, fieldErrorsOf, get, messageOf, statusOf } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { money } from '../../lib/format'
import type { Address, Cart, Order, Page } from '../../lib/types'
import { useAuth } from '../../stores/auth'
import { toast } from '../../stores/toast'
import { useCart } from './useCart'

const states = (
  'Andaman and Nicobar Islands,Andhra Pradesh,Arunachal Pradesh,Assam,Bihar,Chandigarh,Chhattisgarh,' +
  'Dadra and Nagar Haveli and Daman and Diu,Delhi,Goa,Gujarat,Haryana,Himachal Pradesh,Jammu and Kashmir,' +
  'Jharkhand,Karnataka,Kerala,Ladakh,Lakshadweep,Madhya Pradesh,Maharashtra,Manipur,Meghalaya,Mizoram,' +
  'Nagaland,Odisha,Puducherry,Punjab,Rajasthan,Sikkim,Tamil Nadu,Telangana,Tripura,Uttar Pradesh,' +
  'Uttarakhand,West Bengal'
).split(',')

export function CheckoutPage() {
  const cart = useCart()
  // The last order knows the address, so a second order needs no typing.
  const last = useQuery({ queryKey: ['orders', 'last'], queryFn: () => get<Page<Order>>(urls.orders, { page_size: 1 }) })
  if (cart.isLoading || last.isLoading) return <Loading />
  if (!cart.data) return <Failed error={cart.error} retry={cart.refetch} />
  return <CheckoutForm cart={cart.data} last={last.data?.results[0]} />
}

function CheckoutForm({ cart, last }: { cart: Cart; last?: Order }) {
  const user = useAuth((state) => state.user)!
  const client = useQueryClient()
  const navigate = useNavigate()
  // One key for this visit. A double click or a retry after a lost connection sends the same
  // key, and the API then returns the first order instead of making a second one.
  const [key] = useState(() => crypto.randomUUID())
  const [address, setAddress] = useState<Address>({
    ship_name: last?.ship_name ?? user.full_name,
    ship_phone: last?.ship_phone ?? user.mobile,
    ship_address: last?.ship_address ?? '',
    ship_city: last?.ship_city ?? '',
    ship_state: last?.ship_state ?? '',
    ship_pincode: last?.ship_pincode ?? '',
  })

  const place = useMutation({
    mutationFn: async () => {
      const body = { ...address, expected_total: cart.total }
      const { data } = await api.post<Order>(urls.orders, body, { headers: { 'Idempotency-Key': key } })
      return data
    },
    onSuccess: async (order) => {
      client.setQueryData(['orders', 'one', String(order.id)], order)
      await navigate(`/orders/${order.id}?pay=1`, { replace: true })
      client.invalidateQueries({ queryKey: ['cart'] })
      client.invalidateQueries({ queryKey: ['products'] })
      client.invalidateQueries({ queryKey: ['orders', 'last'] })
    },
    onError: (error) => {
      toast(messageOf(error), 'bad')
      // A price or the stock changed: show the new numbers before they try again.
      if (statusOf(error) === 409) client.invalidateQueries({ queryKey: ['cart'] })
    },
  })

  if (!cart.items.length && place.isIdle) return <Navigate to="/cart" replace />
  const errors = fieldErrorsOf(place.error)
  const field = (name: keyof Address) => ({
    name,
    required: true,
    value: address[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => setAddress({ ...address, [name]: event.target.value }),
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!place.isPending) place.mutate()
  }

  return (
    <form onSubmit={submit}>
      <h1 className="display mb-6 mt-2 text-[clamp(2.2rem,5vw,3.4rem)] text-blue">Checkout</h1>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12">
        <section className="grid gap-5 sm:grid-cols-2">
          <h2 className="text-2xl sm:col-span-2">Where should it go?</h2>
          <Input label="Full name" autoComplete="name" {...field('ship_name')} />
          <Input label="Mobile number" type="tel" autoComplete="tel-national" {...field('ship_phone')} />
          <div className="sm:col-span-2">
            <Textarea label="House, street and area" autoComplete="street-address" rows={3} maxLength={300} {...field('ship_address')} />
          </div>
          <Input label="City" autoComplete="address-level2" {...field('ship_city')} />
          <Input label="PIN code" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...field('ship_pincode')} />
          <Select label="State" autoComplete="address-level1" {...field('ship_state')}>
            <option value="" disabled>
              Choose a state
            </option>
            {states.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </Select>
        </section>

        <section className="rounded-2xl bg-wash p-6 lg:sticky lg:top-28">
          <h2 className="mb-4 text-2xl">Your order</h2>
          <ul className="space-y-3">
            {cart.items.map(({ product, quantity, line_total }) => (
              <li key={product.id} className="flex items-center gap-3">
                <Picture src={product.images[0]?.url} alt="" className="size-14 rounded-lg" />
                <span className="min-w-0 flex-1 leading-snug">
                  {product.name} <span className="text-muted">× {quantity}</span>
                </span>
                <span className="numbers font-semibold">{money(line_total)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-5 flex items-baseline justify-between border-t border-line pt-4 text-[1.35rem] font-semibold">
            Total <span className="numbers">{money(cart.total)}</span>
          </p>
          <Button type="submit" busy={place.isPending} className="mt-5 w-full">
            Place order and pay
          </Button>
          <p className="mt-3 text-[0.88rem] leading-snug text-muted">We keep these items for you while you pay.</p>
        </section>
      </div>
    </form>
  )
}
