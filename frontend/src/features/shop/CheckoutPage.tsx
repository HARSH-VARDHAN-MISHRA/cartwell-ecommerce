import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { TwoColumnSkeleton } from '../../components/skeletons'
import { Button, Card, ChoiceCard, Failed, Input, Picture, Select, Textarea } from '../../components/ui'
import { api, fieldErrorsOf, get, messageOf, statusOf } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { money } from '../../lib/format'
import type { Address, Cart, CheckoutOptions, Order, Page, PaymentMethod } from '../../lib/types'
import { useAuth } from '../../stores/auth'
import { toast } from '../../stores/toast'
import { PriceLines } from '../orders/OrderParts'
import { useCart, useCheckoutOptions } from './useCart'

const states = (
  'Andaman and Nicobar Islands,Andhra Pradesh,Arunachal Pradesh,Assam,Bihar,Chandigarh,Chhattisgarh,' +
  'Dadra and Nagar Haveli and Daman and Diu,Delhi,Goa,Gujarat,Haryana,Himachal Pradesh,Jammu and Kashmir,' +
  'Jharkhand,Karnataka,Kerala,Ladakh,Lakshadweep,Madhya Pradesh,Maharashtra,Manipur,Meghalaya,Mizoram,' +
  'Nagaland,Odisha,Puducherry,Punjab,Rajasthan,Sikkim,Tamil Nadu,Telangana,Tripura,Uttar Pradesh,' +
  'Uttarakhand,West Bengal'
).split(',')

export function CheckoutPage() {
  const cart = useCart()
  const options = useCheckoutOptions()
  // The last order knows the address, so a second order needs no typing.
  const last = useQuery({ queryKey: ['orders', 'last'], queryFn: ({ signal }) => get<Page<Order>>(urls.orders, { params: { page_size: 1 }, signal }) })
  if (cart.isLoading || options.isLoading || last.isLoading) return <TwoColumnSkeleton form />
  if (!cart.data) return <Failed error={cart.error} retry={cart.refetch} />
  if (!options.data) return <Failed error={options.error} retry={options.refetch} />
  return <CheckoutForm cart={cart.data} options={options.data} last={last.data?.results[0]} />
}

type Props = { cart: Cart; options: CheckoutOptions; last?: Order }

function CheckoutForm({ cart, options, last }: Props) {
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
  const [methodId, setMethodId] = useState<number>()
  const [wanted, setWanted] = useState<PaymentMethod>('online')

  const { cod } = options
  const method = options.shipping.find(({ id }) => id === methodId) ?? options.shipping[0]
  const payWith = cod.available ? wanted : 'online'
  const fee = payWith === 'cod' ? cod.fee : 0
  const total = (Number(options.subtotal) + Number(method?.charge ?? 0) + Number(fee)).toFixed(2)

  // Six digits are enough to find the city and the state.
  const lookup = useMutation({ mutationFn: (pin: string) => get<{ city: string; state: string }>(urls.pincode(pin)) })
  const setPincode = (pin: string) => {
    setAddress({ ...address, ship_pincode: pin })
    lookup.reset()
    if (!/^[1-9]\d{5}$/.test(pin)) return
    lookup.mutate(pin, {
      onSuccess: ({ city, state }) =>
        // An answer for a number that was changed meanwhile is ignored.
        setAddress((now) => (now.ship_pincode === pin ? { ...now, ship_city: city, ship_state: states.includes(state) ? state : now.ship_state } : now)),
    })
  }

  const place = useMutation({
    mutationFn: async () => {
      const body = { ...address, shipping_method: method?.id, payment_method: payWith, expected_total: total }
      const { data } = await api.post<Order>(urls.orders, body, { headers: { 'Idempotency-Key': key } })
      return data
    },
    onSuccess: async (order) => {
      client.setQueryData(['orders', 'one', String(order.id)], order)
      if (order.payment_method === 'cod') toast('Your order is placed. Thank you!')
      await navigate(`/orders/${order.id}${order.payment_method === 'cod' ? '' : '?pay=1'}`, { replace: true })
      client.invalidateQueries({ queryKey: ['cart'] })
      client.invalidateQueries({ queryKey: ['products'] })
      client.invalidateQueries({ queryKey: ['orders', 'list'] })
      client.invalidateQueries({ queryKey: ['orders', 'last'] })
    },
    onError: (error) => {
      toast(messageOf(error), 'bad')
      // A price, the stock or a rule changed: show the new numbers before they try again.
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
  const found = lookup.data && lookup.variables === address.ship_pincode
  const pinHint = lookup.isPending ? 'Looking up the city and state' : lookup.isError ? messageOf(lookup.error) : found ? `${lookup.data.city}, ${lookup.data.state}` : 'We fill in the city and state for you.'

  return (
    <form onSubmit={submit}>
      <h1 className="title mb-6 mt-2">Checkout</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          <Card title="Delivery address">
            <div className="grid gap-5 sm:grid-cols-2">
              <Input label="Full name" autoComplete="name" {...field('ship_name')} />
              <Input label="Mobile number" type="tel" autoComplete="tel-national" {...field('ship_phone')} />
              <div className="sm:col-span-2">
                <Textarea label="House, street and area" autoComplete="street-address" rows={2} maxLength={300} {...field('ship_address')} />
              </div>
              <div className="sm:col-span-2 sm:max-w-[calc(50%-0.625rem)]">
                <Input
                  label="PIN code"
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="postal-code"
                  hint={pinHint}
                  {...field('ship_pincode')}
                  onChange={(event) => setPincode(event.target.value.replace(/\D/g, ''))}
                />
              </div>
              <Input label="City" autoComplete="address-level2" {...field('ship_city')} />
              <Select label="State" autoComplete="address-level1" {...field('ship_state')}>
                <option value="" disabled>
                  Choose a state
                </option>
                {states.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </Select>
            </div>
          </Card>

          <Card title="Delivery speed">
            {options.shipping.length === 0 && <p className="text-muted">We cannot deliver right now. Please come back later.</p>}
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Delivery speed">
              {options.shipping.map((row) => (
                <ChoiceCard
                  key={row.id}
                  name="delivery"
                  checked={row.id === method?.id}
                  onChoose={() => setMethodId(row.id)}
                  title={row.name}
                  note={
                    <>
                      {row.estimate}
                      {row.free_above && Number(row.charge) > 0 && <span className="block">Free from {money(row.free_above)} of products</span>}
                    </>
                  }
                  side={Number(row.charge) ? money(row.charge) : <span className="text-leaf">Free</span>}
                />
              ))}
            </div>
          </Card>

          <Card title="Payment">
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment">
              <ChoiceCard name="payment" checked={payWith === 'online'} onChoose={() => setWanted('online')} title="Pay online" note="UPI, card, net banking or wallet" />
              <ChoiceCard
                name="payment"
                checked={payWith === 'cod'}
                onChoose={() => setWanted('cod')}
                disabled={!cod.available}
                title="Cash on delivery"
                note={cod.problem?.replace(/Rs /g, '₹') ?? 'Pay the courier when it arrives'}
                side={cod.available && Number(cod.fee) ? `+ ${money(cod.fee)}` : undefined}
              />
            </div>
          </Card>
        </div>

        <Card title="Your order" className="lg:sticky lg:top-24">
          <ul className="mb-5 space-y-3.5 border-b border-line pb-5">
            {cart.items.map(({ product, quantity, line_total }) => (
              <li key={product.id} className="flex items-center gap-3">
                <Picture src={product.images[0]?.url} alt="" className="size-14 rounded-lg text-[0px]" />
                <span className="min-w-0 flex-1 leading-snug">
                  {product.name} <span className="text-muted">× {quantity}</span>
                </span>
                <span className="numbers font-semibold">{money(line_total)}</span>
              </li>
            ))}
          </ul>
          <PriceLines subtotal={options.subtotal} shipping={method?.charge ?? 0} codFee={fee} total={total} />
          <Button type="submit" busy={place.isPending} disabled={!method} className="mt-5 w-full">
            {payWith === 'cod' ? 'Place order' : `Pay ${money(total)}`}
          </Button>
          <p className="mt-3 text-[0.88rem] leading-snug text-muted">
            {payWith === 'cod' ? `You pay ${money(total)} in cash when it arrives.` : 'We keep these items for you while you pay.'}
          </p>
        </Card>
      </div>
    </form>
  )
}
