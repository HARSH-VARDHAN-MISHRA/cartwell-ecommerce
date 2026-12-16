import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ImagePlus, LoaderCircle, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { TwoColumnSkeleton } from '../../components/skeletons'
import { Badge, Button, Dialog, Failed, Input, Picture, Select, Textarea } from '../../components/ui'
import { api, fieldErrorsOf, get, messageOf, patch, post, remove } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { moment, words } from '../../lib/format'
import type { AdminProduct, AuditLog, Category, Page } from '../../lib/types'
import { toast } from '../../stores/toast'
import { Changes } from './lists'

export function ProductEditPage() {
  const { id = '' } = useParams()
  const isNew = id === 'new'
  const product = useQuery({ queryKey: ['admin', 'product', id], queryFn: ({ signal }) => get<AdminProduct>(urls.admin.product(id), { signal }), enabled: !isNew })
  const categories = useQuery({ queryKey: ['admin', 'categories'], queryFn: ({ signal }) => get<Category[]>(urls.admin.categories, { signal }) })
  if (product.isLoading || categories.isLoading) return <TwoColumnSkeleton form />
  if (!isNew && !product.data) return <Failed error={product.error} retry={product.refetch} />
  return (
    <>
      <Link to="/admin/products" className="mb-3 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-ink">
        <ArrowLeft size={18} /> Products
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="title">{product.data?.name ?? 'New product'}</h1>
        {product.data && <Badge status={product.data.is_active ? 'active' : 'hidden'} />}
      </div>
      {isNew && categories.data?.length === 0 && (
        <p className="mb-6 rounded-xl bg-cream p-4 font-medium text-umber">
          A product needs a category, and there is none yet.{' '}
          <Link to="/admin/categories" className="underline underline-offset-4">
            Make one first
          </Link>
        </p>
      )}
      <div className="grid items-start gap-10 xl:grid-cols-[1fr_24rem]">
        <ProductForm key={id} product={product.data} categories={categories.data ?? []} />
        {product.data && (
          <div className="space-y-9">
            <StockBox product={product.data} />
            <ImagesBox product={product.data} />
            <HistoryBox id={product.data.id} />
          </div>
        )}
      </div>
    </>
  )
}

/** After any change: the admin lists, the shop and the history are all out of date. */
function useDone() {
  const client = useQueryClient()
  return (text: string) => {
    toast(text)
    client.invalidateQueries({ queryKey: ['products'] })
    return client.invalidateQueries({ queryKey: ['admin'] })
  }
}

function ProductForm({ product, categories }: { product?: AdminProduct; categories: Category[] }) {
  const navigate = useNavigate()
  const done = useDone()
  const [deleting, setDeleting] = useState(false)
  const [form, setForm] = useState({
    name: product?.name ?? '',
    sku: product?.sku ?? '',
    description: product?.description ?? '',
    category: String(product?.category.id ?? ''),
    price: product?.price ?? '',
    stock: '0',
    low_stock_at: String(product?.low_stock_at ?? 5),
    is_active: product?.is_active ?? true,
  })
  const save = useMutation({
    mutationFn: () => {
      const { stock, ...details } = form
      return product ? patch<AdminProduct>(urls.admin.product(product.id), details) : post<AdminProduct>(urls.admin.products, { ...details, stock })
    },
    onSuccess: async (saved) => {
      await done(product ? 'The product is saved.' : 'The product is created. You can add pictures now.')
      if (!product) navigate(`/admin/products/${saved.id}`, { replace: true })
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  const erase = useMutation({
    mutationFn: () => remove(urls.admin.product(product!.id)),
    onSuccess: async () => {
      navigate('/admin/products', { replace: true })
      await done('The product is deleted.')
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  const errors = fieldErrorsOf(save.error)
  const field = (name: Exclude<keyof typeof form, 'is_active'>) => ({
    value: form[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  })
  return (
    <>
      <form
        className="grid gap-5 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <div className="sm:col-span-2">
          <Input label="Name" required maxLength={160} {...field('name')} />
        </div>
        <Input label="SKU" required maxLength={40} hint="Must be unique. Saved in capital letters." {...field('sku')} />
        <Select label="Category" required {...field('category')}>
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <div className="sm:col-span-2">
          <Textarea label="Description" rows={5} {...field('description')} />
        </div>
        <Input label="Price in rupees" required type="number" min="1" step="0.01" {...field('price')} />
        {!product && <Input label="First stock" required type="number" min="0" step="1" {...field('stock')} />}
        <Input label="Warn me when stock falls to" required type="number" min="0" step="1" {...field('low_stock_at')} />
        <label className="flex min-h-12 items-center gap-3 self-end font-semibold">
          <input type="checkbox" className="size-5 accent-brand" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} />
          Show in the shop
        </label>
        <div className="flex gap-3 sm:col-span-2">
          <Button type="submit" busy={save.isPending}>
            {product ? 'Save changes' : 'Create product'}
          </Button>
          {product && (
            <Button look="danger" onClick={() => setDeleting(true)}>
              Delete
            </Button>
          )}
        </div>
      </form>
      {deleting && (
        <Dialog title={`Delete ${product!.name}?`} onClose={() => setDeleting(false)}>
          <p className="text-muted">It leaves the shop and this list. Old orders and the audit log keep it, and its SKU cannot be used again.</p>
          <div className="mt-5 flex gap-3">
            <Button look="danger" busy={erase.isPending} onClick={() => erase.mutate()}>
              Delete product
            </Button>
            <Button look="plain" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}

function StockBox({ product }: { product: AdminProduct }) {
  const done = useDone()
  const [change, setChange] = useState('')
  const [reason, setReason] = useState('')
  const save = useMutation({
    mutationFn: () => post<AdminProduct>(urls.admin.stock(product.id), { change, reason }),
    onSuccess: ({ stock }) => {
      setChange('')
      setReason('')
      return done(`The stock is now ${stock}.`)
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  const errors = fieldErrorsOf(save.error)
  const after = product.stock + (Number(change) || 0)
  return (
    <form
      className="rounded-2xl bg-wash p-5"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <h2 className="text-[1.3rem]">Stock</h2>
      <p className={`numbers mb-4 mt-1 text-[2.2rem] font-bold ${product.stock <= product.low_stock_at ? 'text-red' : ''}`}>
        {product.stock}
        {Number(change) !== 0 && <span className="text-muted"> → {after}</span>}
      </p>
      <div className="space-y-4">
        <Input label="Add or take away" required type="number" step="1" placeholder="20 or -3" value={change} error={errors.change} onChange={(event) => setChange(event.target.value)} />
        <Input label="Reason" required maxLength={200} placeholder="New delivery" value={reason} error={errors.reason} onChange={(event) => setReason(event.target.value)} />
        <Button type="submit" busy={save.isPending} disabled={after < 0}>
          Change stock
        </Button>
      </div>
    </form>
  )
}

function ImagesBox({ product }: { product: AdminProduct }) {
  const done = useDone()
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData()
      body.append('image', file)
      await api.post(urls.admin.images(product.id), body)
    },
    onSuccess: () => done('The picture is added.'),
    onError: (error) => toast(fieldErrorsOf(error).image?.[0] ?? messageOf(error), 'bad'),
  })
  const erase = useMutation({
    mutationFn: (image: number) => remove(urls.admin.image(product.id, image)),
    onSuccess: () => done('The picture is removed.'),
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  return (
    <section>
      <h2 className="mb-3 text-[1.3rem]">Pictures</h2>
      <div className="grid grid-cols-3 gap-3">
        {product.images.map((image, index) => (
          <div key={image.id} className="relative">
            <Picture src={image.url} alt={`Picture ${index + 1}`} className="aspect-square w-full rounded-xl" />
            <button
              type="button"
              aria-label={`Remove picture ${index + 1}`}
              disabled={erase.isPending}
              onClick={() => erase.mutate(image.id)}
              className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-lg bg-white text-red hover:bg-blush"
            >
              {erase.isPending && erase.variables === image.id ? <LoaderCircle size={17} className="animate-spin" /> : <Trash2 size={17} />}
            </button>
          </div>
        ))}
        {product.images.length < 8 && (
          <label className="relative grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-center text-[0.88rem] font-semibold text-muted focus-within:border-brand hover:border-brand hover:text-brand">
            <span className="grid place-items-center gap-1">
              {upload.isPending ? <LoaderCircle size={22} className="animate-spin" aria-hidden /> : <ImagePlus size={22} aria-hidden />}
              {upload.isPending ? 'Uploading' : 'Add a picture'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={upload.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) upload.mutate(file)
              }}
            />
          </label>
        )}
      </div>
      <p className="mt-2 text-[0.86rem] text-muted">JPG, PNG or WebP, up to 5 MB.</p>
    </section>
  )
}

function HistoryBox({ id }: { id: number }) {
  const { data } = useQuery({ queryKey: ['admin', 'history', id], queryFn: ({ signal }) => get<Page<AuditLog>>(urls.admin.audit, { params: { product: id, page_size: 8 }, signal }) })
  return (
    <section>
      <h2 className="mb-2 text-[1.3rem]">History</h2>
      <ol className="divide-y divide-line">
        {data?.results.map((log) => (
          <li key={log.id} className="py-3 text-[0.93rem] leading-snug">
            <div className="mb-1 flex items-center justify-between gap-3">
              <Badge status={log.action} label={words(log.action)} />
              <span className="text-[0.86rem] text-muted">{moment(log.created_at)}</span>
            </div>
            <Changes log={log} />
            <p className="break-words text-muted">
              {log.reason && `${log.reason}, `}
              {log.actor_email}
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
