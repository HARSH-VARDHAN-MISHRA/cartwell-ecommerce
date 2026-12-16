import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { CardsSkeleton } from '../../components/skeletons'
import { Badge, Button, Empty, Failed, Input } from '../../components/ui'
import { fieldErrorsOf, get, messageOf, patch, post, remove } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Category } from '../../lib/types'
import { toast } from '../../stores/toast'

export function CategoriesPage() {
  const client = useQueryClient()
  const [name, setName] = useState('')
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['admin', 'categories'], queryFn: ({ signal }) => get<Category[]>(urls.admin.categories, { signal }) })
  const done = () => {
    client.invalidateQueries({ queryKey: ['categories'] })
    client.invalidateQueries({ queryKey: ['products'] })
    return client.invalidateQueries({ queryKey: ['admin'] })
  }
  const add = useMutation({
    mutationFn: () => post<Category>(urls.admin.categories, { name }),
    onSuccess: () => {
      setName('')
      toast('The category is added.')
      return done()
    },
  })
  const change = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: Partial<Category> | null }) => {
      await (body ? patch(urls.admin.category(id), body) : remove(urls.admin.category(id)))
      return body ? 'The category is updated.' : 'The category is deleted.'
    },
    onSuccess: (text) => {
      toast(text)
      return done()
    },
    onError: (failure) => toast(messageOf(failure), 'bad'),
  })

  return (
    <div className="max-w-3xl">
      <h1 className="mb-5 title">Categories</h1>
      <form
        className="mb-7 flex items-start gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          add.mutate()
        }}
      >
        <div className="flex-1">
          <Input
            label="New category"
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={add.isError ? (fieldErrorsOf(add.error).name ?? [messageOf(add.error)]) : undefined}
          />
        </div>
        <Button type="submit" busy={add.isPending} className="mt-[1.85rem]">
          Add
        </Button>
      </form>
      {isLoading ? (
        <CardsSkeleton count={1} />
      ) : !data ? (
        <Failed error={error} retry={refetch} />
      ) : data.length === 0 ? (
        <Empty title="No categories yet" />
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {data.map((category) => (
            <li key={category.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
              <div className="min-w-36 flex-1">
                <p className="font-semibold">{category.name}</p>
                <Link to={`/admin/products?category=${category.id}`} className="text-[0.88rem] text-muted underline-offset-4 hover:underline">
                  {category.product_count} {category.product_count === 1 ? 'product' : 'products'}
                </Link>
              </div>
              <Badge status={category.is_active ? 'active' : 'hidden'} />
              <Button size="sm" look="plain" busy={change.isPending && change.variables.id === category.id && !!change.variables.body} disabled={change.isPending} onClick={() => change.mutate({ id: category.id, body: { is_active: !category.is_active } })}>
                {category.is_active ? 'Hide' : 'Show'}
              </Button>
              <Button size="sm" look="danger" busy={change.isPending && change.variables.id === category.id && !change.variables.body} disabled={change.isPending} onClick={() => change.mutate({ id: category.id, body: null })}>
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
