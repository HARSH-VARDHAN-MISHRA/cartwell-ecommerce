import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { get, messageOf, put, remove } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Cart, Product } from '../../lib/types'
import { useAuth } from '../../stores/auth'
import { toast } from '../../stores/toast'

export function useCart() {
  const isCustomer = useAuth((state) => state.user?.role === 'customer')
  return useQuery({ queryKey: ['cart'], queryFn: ({ signal }) => get<Cart>(urls.cart, { signal }), enabled: isCustomer })
}

/** Set a quantity. 0 removes the product. */
export function useSetQuantity() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, quantity }: { id: number; quantity: number }) =>
      quantity > 0 ? put<Cart>(urls.cartItem(id), { quantity }) : remove<Cart>(urls.cartItem(id)),
    onSuccess: (cart) => client.setQueryData(['cart'], cart),
    onError: (error) => {
      toast(messageOf(error), 'bad')
      client.invalidateQueries({ queryKey: ['cart'] })
      client.invalidateQueries({ queryKey: ['products'] })
    },
  })
}

export function useAddToCart() {
  const user = useAuth((state) => state.user)
  const cart = useCart()
  const setQuantity = useSetQuantity()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()

  const add = (product: Product, quantity = 1) => {
    if (!user) {
      toast('Sign in first, then add it to your cart.')
      return navigate(`/login?next=${encodeURIComponent(pathname + search)}`)
    }
    if (user.role === 'admin') return toast('Administrators cannot shop. Use a customer account.', 'bad')
    const already = cart.data?.items.find((item) => item.product.id === product.id)?.quantity ?? 0
    setQuantity.mutate(
      { id: product.id, quantity: already + quantity },
      { onSuccess: () => toast(`${product.name} is in your cart.`) },
    )
  }
  return { add, busy: setQuantity.isPending || cart.isLoading }
}
