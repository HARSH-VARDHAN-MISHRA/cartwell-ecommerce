import { LayoutDashboard, LogOut, Package, ShoppingBag, User } from 'lucide-react'
import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { Logo } from '../../components/Logo'
import { SearchBox } from '../../components/ui'
import { post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { useListParams } from '../../lib/useListParams'
import { useAuth } from '../../stores/auth'
import { useCart } from './useCart'
import { useCategories } from './useCategories'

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

const item = 'flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-[0.95rem] font-medium hover:bg-wash aria-[current]:text-brand sm:px-3'

export function ShopLayout() {
  const user = useAuth((state) => state.user)
  const cart = useCart()
  const logout = useLogout()
  const navigate = useNavigate()
  const { get, set } = useListParams()
  const searching = useIsFetching({ queryKey: ['products'] }) > 0

  const search = (text: string) => {
    if (window.location.pathname === '/') set('search', text)
    else if (text) navigate(`/?search=${encodeURIComponent(text)}`)
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded bg-brand p-3 font-semibold text-white focus:not-sr-only focus:absolute">
        Skip to the content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2.5 px-4 py-2.5 sm:px-6 md:h-17 md:flex-nowrap md:py-0">
          <Link to="/" aria-label="Cartwell, home">
            <Logo />
          </Link>
          <div className="order-last w-full md:order-none md:max-w-lg md:flex-1">
            <SearchBox value={get('search')} onChange={search} busy={searching} label="Search products" placeholder="Search products" />
          </div>
          <nav className="-mr-2 ml-auto flex items-center" aria-label="Your account">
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
                  <span className="relative">
                    <ShoppingBag size={20} />
                    {!!cart.data?.count && (
                      <span className="numbers absolute -right-2.5 -top-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-brand px-1 text-[0.7rem] font-bold leading-none text-white">
                        {cart.data.count}
                      </span>
                    )}
                  </span>
                  <span className="hidden pl-1 lg:inline">Cart</span>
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
                <NavLink to="/register" className="mx-2 flex min-h-10 items-center rounded-lg bg-brand px-4 text-[0.95rem] font-semibold text-white hover:bg-brand-dark">
                  Register
                </NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pb-20 pt-6 sm:px-6 sm:pt-8">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

function Footer() {
  const user = useAuth((state) => state.user)
  const categories = useCategories()
  const account = user ? [['/orders', 'Your orders'], ['/cart', 'Your cart'], ['/profile', 'Your profile']] : [['/login', 'Sign in'], ['/register', 'Create an account'], ['/forgot-password', 'Reset your password']]
  const help = [['/help#delivery', 'Delivery'], ['/help#payments', 'Payments'], ['/help#returns', 'Cancellations and refunds'], ['/help#contact', 'Contact us']]
  const columns = [
    { title: 'Shop', links: (categories.data ?? []).map(({ id, name }) => [`/?category=${id}`, name]) },
    { title: 'Your account', links: user?.role === 'admin' ? [['/admin', 'Admin area'], ['/profile', 'Your profile']] : account },
    { title: 'Help', links: help },
  ]
  return (
    <footer className="bg-night text-white">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-10 px-4 pb-10 pt-12 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <Logo light />
          <p className="mt-4 max-w-xs leading-relaxed text-white/70">Well-made things for the kitchen, the desk and the road. Delivered free across India.</p>
        </div>
        {columns.map(({ title, links }) => (
          <nav key={title} aria-label={title}>
            <h2 className="mb-3 text-[0.95rem]">{title}</h2>
            <ul className="space-y-1">
              {links.map(([to, name]) => (
                <li key={to}>
                  <Link to={to} className="inline-block py-1 text-[0.95rem] text-white/70 hover:text-white hover:underline hover:underline-offset-4">
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/12">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-8 gap-y-1 px-4 py-5 text-[0.88rem] text-white/60 sm:px-6">
          <p>© {new Date().getFullYear()} Cartwell</p>
          <p>Payments are processed by Razorpay</p>
        </div>
      </div>
    </footer>
  )
}
