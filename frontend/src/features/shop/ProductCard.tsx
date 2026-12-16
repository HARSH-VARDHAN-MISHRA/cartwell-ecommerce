import { LoaderCircle, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { Picture } from '../../components/ui'
import { money } from '../../lib/format'
import type { Product } from '../../lib/types'
import { useAddToCart } from './useCart'

const tag = 'absolute left-2.5 top-2.5 rounded-md px-2.5 py-1.5 text-[0.8rem] font-semibold leading-none'

export function ProductCard({ product }: { product: Product }) {
  const { add, adding, busy } = useAddToCart()
  const { id, name, price, stock, images, category } = product
  return (
    <li className="group relative">
      <div className="relative overflow-hidden rounded-xl">
        <Picture
          src={images[0]?.url}
          alt=""
          className={`aspect-square w-full transition-transform duration-300 group-hover:scale-[1.03] ${stock ? '' : 'opacity-45 grayscale'}`}
        />
        {stock === 0 && <span className={`${tag} bg-ink text-white`}>Sold out</span>}
        {stock > 0 && stock <= 5 && <span className={`${tag} bg-white text-red`}>Only {stock} left</span>}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[0.85rem] text-muted">{category.name}</p>
          <h3 className="mt-0.5 text-[1rem] font-semibold leading-snug tracking-normal">
            {/* The whole card is the link, except for the button below. */}
            <Link to={`/products/${id}`} className="after:absolute after:inset-0 after:rounded-xl">
              {name}
            </Link>
          </h3>
          <p className="numbers mt-1 font-semibold">{money(price)}</p>
        </div>
        {stock > 0 && (
          <button
            onClick={() => add(product)}
            disabled={busy}
            aria-busy={adding}
            aria-label={`Add ${name} to the cart`}
            className="relative z-10 grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-white text-brand transition-colors hover:border-brand hover:bg-brand hover:text-white disabled:opacity-60"
          >
            {adding ? <LoaderCircle size={19} className="animate-spin" /> : <Plus size={20} strokeWidth={2.25} />}
          </button>
        )}
      </div>
    </li>
  )
}
