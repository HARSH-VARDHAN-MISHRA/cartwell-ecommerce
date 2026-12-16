import { useQuery } from '@tanstack/react-query'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Category } from '../../lib/types'

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: ({ signal }) => get<Category[]>(urls.categories, { signal }), staleTime: 5 * 60_000 })
