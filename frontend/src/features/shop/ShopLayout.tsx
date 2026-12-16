import { LayoutDashboard, LogOut, Package, ShoppingBag, User } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { SearchBox } from '../../components/ui'
import { post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { useListParams } from '../../lib/useListParams'
import { useAuth } from '../../stores/auth'
import { useCart } from './useCart'

export function useLogout() {
  const client = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await post(urls.logout).catch(() => undefined)
    useAuth.getState().signOut()
    client.clear()
    navigate('/')
  }
}

const item = 'flex min-h-11 items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-deep sm:px-3'

export function ShopLayout() {
  const user = useAuth((state) => state.user)
  const cart = useCart()
  const logout = useLogout()
  const navigate = useNavigate()
  const { get, set } = useListParams()

  const search = (text: string) => {
    if (window.location.pathname === '/') set('search', text)
    else if (text) navigate(`/?search=${encodeURIComponent(text)}`)
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded bg-gold p-3 font-semibold focus:not-sr-only focus:absolute">
        Skip to the content
      </a>
      <header className="sticky top-0 z-30">
        <div className="bg-blue text-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 md:flex-nowrap">
            <Link to="/" className="display text-[1.9rem] leading-none" aria-label="Thela, home">
              thela
            </Link>
            <div className="order-last w-full text-ink md:order-none md:mx-auto md:max-w-md">
              <SearchBox value={get('search')} onChange={search} label="Search products" placeholder="Search mugs, lamps, bags" />
            </div>
            <nav className="ml-auto flex items-center md:ml-0" aria-label="Your account">
              {user?.role === 'admin' && (
                <NavLink to="/admin" className={item}>
                  <LayoutDashboard size={20} /> Admin
                </NavLink>
              )}
              {user?.role === 'customer' && (
                <>
                  <NavLink to="/orders" className={item} aria-label="My orders">
                    <Package size={20} /> <span className="hidden lg:inline">Orders</span>
                  </NavLink>
                  <NavLink to="/cart" className={item} aria-label={`Cart, ${cart.data?.count ?? 0} items`}>
                    <ShoppingBag size={20} /> <span className="hidden lg:inline">Cart</span>
                    {!!cart.data?.count && (
                      <span className="numbers grid h-6 min-w-6 place-items-center rounded-full bg-gold px-1.5 text-[0.82rem] font-bold leading-none text-ink">
                        {cart.data.count}
                      </span>
                    )}
                  </NavLink>
                </>
              )}
              {user ? (
                <>
                  <NavLink to="/profile" className={item} aria-label="My profile">
                    <User size={20} /> <span className="hidden lg:inline">{user.full_name.split(' ')[0]}</span>
                  </NavLink>
                  <button onClick={logout} className={item} aria-label="Sign out">
                    <LogOut size={20} />
                  </button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={item}>
                    Sign in
                  </NavLink>
                  <NavLink to="/register" className="ml-1 flex min-h-10 items-center rounded-lg bg-gold px-3.5 font-semibold text-ink hover:brightness-95">
                    Join
                  </NavLink>
                </>
              )}
            </nav>
          </div>
        </div>
        <div className="awning" aria-hidden />
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pb-20 pt-6 sm:px-6">
        <Outlet />
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-6 text-[0.9rem] text-muted sm:px-6">
          <p>Thela is a demo shop. Nothing here is really for sale.</p>
          <a href="/api/docs/" className="font-medium underline underline-offset-4 hover:text-ink">
            API documentation
          </a>
        </div>
      </footer>
    </div>
  )
}
