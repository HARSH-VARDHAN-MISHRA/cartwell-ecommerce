import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Button, Empty, Failed, Pager, Picture } from '../../components/ui'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Category, Page, Product } from '../../lib/types'
import { useListParams } from '../../lib/useListParams'
import { ProductCard } from './ProductCard'

const sorts = [
  ['', 'Newest first'],
  ['price', 'Price: low to high'],
  ['-price', 'Price: high to low'],
  ['name', 'Name: A to Z'],
]
const prices = [
  ['', '', 'Any price'],
  ['', '299', 'Under ₹300'],
  ['300', '799', '₹300 to ₹799'],
  ['800', '', '₹800 and more'],
]
const FEATURED = ['CRY-403', 'KIT-104', 'DSK-201']

function Hero({ products }: { products: Product[] }) {
  const named = FEATURED.map((sku) => products.find((product) => product.sku === sku)).filter((found) => !!found)
  const featured = named.length === 3 ? named : products.slice(0, 3)
  return (
    <section className="mb-12 grid items-center gap-8 pt-4 md:grid-cols-[1.05fr_1fr] md:gap-12">
      <div>
        <h1 className="display text-[clamp(3rem,8vw,5.6rem)] text-blue">Good things, off the cart.</h1>
        <p className="mt-5 max-w-md text-[1.2rem] leading-relaxed text-muted">
          Mugs, lamps, bags and pots that do one job well and last for years.
        </p>
      </div>
      <div className="grid grid-cols-3 grid-rows-2 gap-3">
        {featured.map((product, index) => (
          <Link
            key={product.id}
            to={`/products/${product.id}`}
            aria-label={product.name}
            className={`overflow-hidden rounded-2xl ${index === 0 ? 'col-span-2 row-span-2' : ''}`}
          >
            <Picture src={product.images[0]?.url} alt={product.name} className="aspect-square size-full transition-transform duration-300 hover:scale-105" />
          </Link>
        ))}
      </div>
    </section>
  )
}

export function HomePage() {
  const { query, get: param, set, clear } = useListParams()
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => get<Category[]>(urls.categories) })
  const products = useQuery({
    queryKey: ['products', query],
    queryFn: () => get<Page<Product>>(urls.products, { page_size: 16, ...query }),
    placeholderData: keepPreviousData,
  })

  const category = categories.data?.find(({ id }) => String(id) === param('category'))
  const isFront = Object.keys(query).length === 0
  const pill = (active: boolean) =>
    `min-h-11 whitespace-nowrap rounded-full px-4.5 font-semibold transition-colors ${active ? 'bg-ink text-white' : 'bg-wash hover:bg-sky'}`
  const priceIndex = prices.findIndex(([low, high]) => low === param('price_min') && high === param('price_max'))

  return (
    <>
      {isFront && !!products.data?.results.length && <Hero products={products.data.results} />}
      {!isFront && (
        <h1 className="display mb-6 mt-2 text-[clamp(2.2rem,5vw,3.4rem)] text-blue">
          {param('search') ? `“${param('search')}”` : (category?.name ?? 'All products')}
        </h1>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="-mx-4 flex max-w-[100vw] gap-2 strip px-4 py-1 sm:mx-0 sm:px-0" role="group" aria-label="Category">
          <button className={pill(!category)} aria-pressed={!category} onClick={() => set('category', null)}>
            Everything
          </button>
          {categories.data?.map(({ id, name }) => (
            <button key={id} className={pill(category?.id === id)} aria-pressed={category?.id === id} onClick={() => set('category', String(id))}>
              {name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.95rem]">
          <label className="flex min-h-11 items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="size-4.5 accent-blue"
              checked={param('in_stock') === 'true'}
              onChange={(event) => set('in_stock', event.target.checked ? 'true' : null)}
            />
            In stock only
          </label>
          <select
            aria-label="Price"
            className="h-11 rounded-xl border border-line bg-white px-3 font-medium"
            value={Math.max(0, priceIndex)}
            onChange={(event) => {
              const [low, high] = prices[Number(event.target.value)]
              set('price_min', low)
              set('price_max', high)
            }}
          >
            {prices.map(([, , label], index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="Sort by" className="h-11 rounded-xl border border-line bg-white px-3 font-medium" value={param('sort')} onChange={(event) => set('sort', event.target.value)}>
            {sorts.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {products.isError ? (
        <Failed error={products.error} retry={products.refetch} />
      ) : products.isLoading ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4" role="status" aria-label="Loading products">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="aspect-square animate-pulse rounded-2xl bg-wash" />
          ))}
        </div>
      ) : products.data?.count ? (
        <>
          <ul className={`grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 ${products.isPlaceholderData ? 'opacity-60' : ''}`}>
            {products.data.results.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ul>
          <Pager page={products.data.page} pages={products.data.total_pages} onChange={(page) => set('page', page)} />
        </>
      ) : (
        <Empty title="Nothing matches that">
          <p>Try a shorter word, or remove a filter.</p>
          <Button className="mt-5" onClick={clear}>
            Show everything
          </Button>
        </Empty>
      )}
    </>
  )
}
