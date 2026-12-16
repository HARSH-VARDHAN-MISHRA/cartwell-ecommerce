import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import { Picture } from '../../components/ui'
import { money } from '../../lib/format'
import type { Product } from '../../lib/types'
import { useAddToCart } from './useCart'

export function ProductCard({ product }: { product: Product }) {
  const { add, busy } = useAddToCart()
  const { id, name, price, stock, images } = product
  return (
    <li className="group relative">
      <div className="relative overflow-hidden rounded-2xl">
        <Picture
          src={images[0]?.url}
          alt=""
          className={`aspect-square w-full transition-transform duration-300 group-hover:scale-[1.04] ${stock ? '' : 'opacity-45 grayscale'}`}
        />
        {stock === 0 && <span className="absolute left-3 top-3 rounded-full bg-ink px-3 py-1.5 text-[0.82rem] font-semibold leading-none text-white">Sold out</span>}
        {stock > 0 && stock <= 5 && (
          <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1.5 text-[0.82rem] font-semibold leading-none text-red">Only {stock} left</span>
        )}
      </div>
      <div className="mt-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[1.05rem] font-semibold leading-snug tracking-normal">
            {/* The whole card is the link, except for the button below. */}
            <Link to={`/products/${id}`} className="after:absolute after:inset-0 after:rounded-2xl">
              {name}
            </Link>
          </h2>
          <p className="numbers mt-0.5 text-muted">{money(price)}</p>
        </div>
        {stock > 0 && (
          <button
            onClick={() => add(product)}
            disabled={busy}
            aria-label={`Add ${name} to the cart`}
            className="relative z-10 grid size-11 shrink-0 place-items-center rounded-full bg-gold transition-transform hover:scale-110 active:scale-95 disabled:opacity-60"
          >
            <Plus size={21} strokeWidth={2.5} />
          </button>
        )}
      </div>
    </li>
  )
}
