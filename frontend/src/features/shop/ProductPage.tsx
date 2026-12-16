import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, ButtonLink, Empty, Failed, Picture, Stepper } from '../../components/ui'
import { ProductSkeleton } from '../../components/skeletons'
import { get, statusOf } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { money } from '../../lib/format'
import type { Product } from '../../lib/types'
import { useAddToCart, useCart } from './useCart'

export function ProductPage() {
  const { id = '' } = useParams()
  const [quantity, setQuantity] = useState(1)
  const [shown, setShown] = useState(0)
  const { add, busy } = useAddToCart()
  const cart = useCart()
  const { data: product, error, isLoading, refetch } = useQuery({
    queryKey: ['products', 'one', id],
    queryFn: ({ signal }) => get<Product>(urls.product(id), { signal }),
  })

  if (isLoading) return <ProductSkeleton />
  if (statusOf(error) === 404)
    return (
      <Empty title="This product is not sold any more">
        <ButtonLink to="/" className="mt-4">
          See what is
        </ButtonLink>
      </Empty>
    )
  if (!product) return <Failed error={error} retry={refetch} />

  const inCart = cart.data?.items.find((item) => item.product.id === product.id)?.quantity ?? 0
  const left = product.stock - inCart
  return (
    <>
      <Link to={`/?category=${product.category.id}`} className="mb-5 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-ink">
        <ArrowLeft size={18} /> {product.category.name}
      </Link>
      <div className="grid gap-8 md:grid-cols-2 md:gap-14">
        <div>
          <Picture src={product.images[shown]?.url} alt={product.name} className="aspect-square w-full rounded-2xl" />
          {product.images.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-3">
              {product.images.map((image, index) => (
                <button key={image.id} aria-label={`Picture ${index + 1}`} aria-pressed={index === shown} onClick={() => setShown(index)} className={`overflow-hidden rounded-xl border-3 ${index === shown ? 'border-brand' : 'border-transparent'}`}>
                  <Picture src={image.url} alt="" className="size-18" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="md:pt-4">
          <h1 className="title">{product.name}</h1>
          <p className="numbers mt-4 text-[1.7rem] font-semibold">{money(product.price)}</p>
          <p className="mt-6 max-w-prose whitespace-pre-line text-[1.1rem] leading-relaxed">{product.description}</p>

          <div className="mt-8 border-t border-line pt-6">
            {product.stock === 0 ? (
              <p className="font-semibold text-red">Sold out. Please look again in a few days.</p>
            ) : (
              <>
                <p className={`mb-4 font-semibold ${product.stock <= 5 ? 'text-red' : 'text-leaf'}`}>
                  {product.stock <= 5 ? `Only ${product.stock} left` : 'In stock'}
                  {inCart > 0 && <span className="font-medium text-muted">, {inCart} in your cart</span>}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Stepper label="Quantity" value={Math.min(quantity, Math.max(1, left))} max={Math.max(1, left)} onChange={setQuantity} />
                  <Button look="main" busy={busy} disabled={left <= 0} className="min-w-52 flex-1 sm:flex-none" onClick={() => add(product, Math.min(quantity, left))}>
                    {left <= 0 ? 'All of them are in your cart' : 'Add to cart'}
                  </Button>
                </div>
              </>
            )}
          </div>
          <p className="mt-8 text-[0.9rem] text-muted">SKU {product.sku}</p>
        </div>
      </div>
    </>
  )
}
