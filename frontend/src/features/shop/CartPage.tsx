import { LoaderCircle, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { TwoColumnSkeleton } from '../../components/skeletons'
import { ButtonLink, Empty, Failed, Picture, Stepper } from '../../components/ui'
import { money } from '../../lib/format'
import { PriceLines } from '../orders/OrderParts'
import { useCart, useCheckoutOptions, useSetQuantity } from './useCart'

export function CartPage() {
  const { data: cart, error, isLoading, refetch } = useCart()
  const setQuantity = useSetQuantity()
  const options = useCheckoutOptions(!!cart?.items.length)
  const saving = setQuantity.isPending ? setQuantity.variables : null

  if (isLoading) return <TwoColumnSkeleton />
  if (!cart) return <Failed error={error} retry={refetch} />
  if (!cart.items.length)
    return (
      <Empty title="Your cart is empty">
        <p>The things you add will wait for you here.</p>
        <ButtonLink to="/" className="mt-5">
          Look around
        </ButtonLink>
      </Empty>
    )

  // The cheapest way to send it. How much is missing until it is free?
  const delivery = options.data?.shipping[0]
  const missing = delivery?.free_above && Number(delivery.charge) > 0 ? Number(delivery.free_above) - Number(cart.total) : 0
  const blocked = cart.items.some((item) => item.problem)
  return (
    <>
      <h1 className="title mb-6 mt-2">Your cart</h1>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_22rem] lg:gap-12">
        <ul className="divide-y divide-line border-y border-line">
          {cart.items.map(({ product, quantity, line_total, problem }) => (
            <li key={product.id} className="flex gap-4 py-5">
              <Link to={`/products/${product.id}`} className="shrink-0">
                <Picture src={product.images[0]?.url} alt={product.name} className="size-24 rounded-xl sm:size-28" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                <div className="flex justify-between gap-4">
                  <div>
                    <Link to={`/products/${product.id}`} className="text-[1.1rem] font-semibold leading-snug hover:underline">
                      {product.name}
                    </Link>
                    <p className="numbers text-[0.92rem] text-muted">{money(product.price)} each</p>
                    {problem && <p className="mt-1 font-semibold text-red">{problem}</p>}
                  </div>
                  <p className="numbers text-[1.1rem] font-semibold">{money(line_total)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Stepper
                    label={`Quantity of ${product.name}`}
                    value={quantity}
                    max={product.stock}
                    disabled={setQuantity.isPending}
                    busy={saving?.id === product.id && saving.quantity > 0}
                    onChange={(value) => setQuantity.mutate({ id: product.id, quantity: value })}
                  />
                  <button
                    aria-label={`Remove ${product.name}`}
                    disabled={setQuantity.isPending}
                    onClick={() => setQuantity.mutate({ id: product.id, quantity: 0 })}
                    className="grid size-11 place-items-center rounded-lg text-muted hover:bg-blush hover:text-red"
                  >
                    {saving?.id === product.id && saving.quantity === 0 ? <LoaderCircle size={19} className="animate-spin" /> : <Trash2 size={19} />}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="rounded-2xl bg-wash p-6 lg:sticky lg:top-28">
          <div className={`transition-opacity ${options.isFetching ? 'opacity-50' : ''}`}>
            <PriceLines subtotal={cart.total} shipping={delivery?.charge ?? 0} total={Number(cart.total) + Number(delivery?.charge ?? 0)} />
          </div>
          {missing > 0 && (
            <p className="mt-4 rounded-xl bg-mint px-4 py-3 text-[0.93rem] leading-snug text-leaf">
              Add <strong className="numbers">{money(missing)}</strong> more for free delivery.
            </p>
          )}
          {blocked ? (
            <p className="mt-5 rounded-xl bg-blush p-4 font-medium leading-snug text-red">
              Change or remove the marked products to continue.
            </p>
          ) : (
            <ButtonLink to="/checkout" className="mt-5 w-full">
              Go to checkout
            </ButtonLink>
          )}
        </div>
      </div>
    </>
  )
}
