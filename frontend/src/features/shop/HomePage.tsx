import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo, useRef } from 'react'
import { Link } from 'react-router'
import { FilterPanel } from '../../components/filters/FilterPanel'
import { FilterChips, ListToolbar } from '../../components/filters/ListToolbar'
import { options, useListFilters, type FilterDef } from '../../components/filters/filters'
import { Bone, ProductGridSkeleton } from '../../components/skeletons'
import { Button, Empty, Failed, Pager, Picture } from '../../components/ui'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Page, Product } from '../../lib/types'
import { ProductCard } from './ProductCard'
import { useCategories } from './useCategories'

const SIZE = 12
const FEATURED = ['DSK-201', 'HOM-301', 'CRY-401']
const sorts = options([['', 'Newest first'], ['price', 'Price: low to high'], ['-price', 'Price: high to low'], ['name', 'Name: A to Z']])
const fixed: FilterDef[] = [
  {
    kind: 'number',
    keys: ['price_min', 'price_max'],
    label: 'Price',
    presets: [
      { label: 'Under ₹300', low: '', high: '299' },
      { label: '₹300 to ₹799', low: '300', high: '799' },
      { label: '₹800 and more', low: '800', high: '' },
    ],
  },
  { kind: 'choice', key: 'in_stock', label: 'Availability', options: options([['true', 'In stock'], ['false', 'Sold out']]) },
]

function Hero({ products, onShop }: { products: Product[]; onShop: () => void }) {
  const named = FEATURED.map((sku) => products.find((product) => product.sku === sku)).filter((found) => !!found)
  const featured = named.length === 3 ? named : products.filter(({ stock }) => stock > 0).slice(0, 3)
  return (
    <section className="mb-10 grid overflow-hidden rounded-2xl bg-night text-white md:grid-cols-2">
      <div className="flex flex-col items-start justify-center p-7 sm:p-10 lg:p-14">
        <h1 className="text-[clamp(2.1rem,4.6vw,3.4rem)] leading-[1.05] tracking-[-0.032em]">Everyday things, made to last</h1>
        <p className="mt-4 max-w-sm text-[1.08rem] leading-relaxed text-white/75">Mugs, lamps, bags and pots that do one job well for years.</p>
        <Button look="light" className="mt-7" onClick={onShop}>
          Shop all products
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-1 md:grid-cols-[2fr_1fr] md:grid-rows-2">
        {featured.map((product, index) => (
          <Link key={product.id} to={`/products/${product.id}`} aria-label={product.name} className={`overflow-hidden ${index === 0 ? 'md:row-span-2' : ''}`}>
            <Picture src={product.images[0]?.url} alt={product.name} className="aspect-square size-full transition-transform duration-300 hover:scale-[1.03]" />
          </Link>
        ))}
      </div>
    </section>
  )
}

export function HomePage() {
  const categories = useCategories()
  const defs = useMemo<FilterDef[]>(
    () => [
      { kind: 'choice', key: 'category', label: 'Category', multi: true, loading: categories.isLoading, options: (categories.data ?? []).map(({ id, name }) => ({ value: String(id), label: name })) },
      ...fixed,
    ],
    [categories.data, categories.isLoading],
  )
  const filters = useListFilters(defs)
  const { query, search, values } = filters
  const list = useRef<HTMLDivElement>(null)
  const products = useQuery({
    queryKey: ['products', query],
    queryFn: ({ signal }) => get<Page<Product>>(urls.products, { params: { page_size: SIZE, ...query }, signal }),
    placeholderData: keepPreviousData,
  })

  const one = values.category.length === 1 && categories.data?.find(({ id }) => String(id) === values.category[0])
  const isFront = Object.keys(query).length === 0
  const toList = () => list.current?.scrollIntoView({ behavior: 'smooth' })
  const { data } = products

  return (
    <>
      {isFront && products.isLoading && <Bone className="mb-10 h-120 w-full animate-pulse rounded-2xl md:h-100" />}
      {isFront && !!data?.results.length && <Hero products={data.results} onShop={toList} />}
      <div ref={list} className="scroll-mt-32 gap-10 md:scroll-mt-24 lg:grid lg:grid-cols-[14rem_1fr]">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-24 -mx-2 max-h-[calc(100dvh-7rem)] overflow-y-auto px-1 pb-4 [scrollbar-width:thin]">
            <FilterPanel filters={filters} />
          </div>
        </aside>
        <div className="min-w-0">
          <div className="mb-5 flex items-center justify-between gap-4">
            {isFront ? <h2 className="title">All products</h2> : <h1 className="title">{search ? `Results for “${search}”` : one ? one.name : 'All products'}</h1>}
            <div className="hidden lg:block">
              <ListToolbar filters={{ ...filters, defs: [], chips: [] }} sorts={sorts} />
            </div>
          </div>
          <div className="mb-5 lg:hidden">
            <ListToolbar filters={filters} sorts={sorts} />
          </div>
          <div className="mb-5 hidden empty:hidden lg:block">
            <FilterChips filters={filters} />
          </div>

          {products.isError ? (
            <Failed error={products.error} retry={products.refetch} />
          ) : !data ? (
            <ProductGridSkeleton grid={grid} />
          ) : data.count ? (
            <>
              <ul className={`${grid} transition-opacity ${products.isPlaceholderData ? 'opacity-50' : ''}`}>
                {data.results.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </ul>
              <div className="mt-10 border-t border-line pt-5">
                <Pager
                  data={data}
                  size={SIZE}
                  noun="products"
                  onPage={(page) => {
                    filters.set('page', String(page))
                    toList()
                  }}
                />
              </div>
            </>
          ) : isFront ? (
            <Empty title="No products yet">
              <p>The shop is being filled. Please come back soon.</p>
            </Empty>
          ) : (
            <Empty title="Nothing matches that">
              <p>Try a shorter word, or remove a filter.</p>
              <Button className="mt-5" onClick={filters.clear}>
                Show all products
              </Button>
            </Empty>
          )}
        </div>
      </div>
    </>
  )
}

const grid = 'grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 lg:gap-x-5'
