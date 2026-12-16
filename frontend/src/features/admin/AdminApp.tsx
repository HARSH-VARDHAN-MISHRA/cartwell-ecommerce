import { useQuery } from '@tanstack/react-query'
import { Bell, BookText, CreditCard, History, LayoutDashboard, LogOut, Mail, Package, Store, Tags, Truck, Users, Boxes } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, Route, Routes, useLocation } from 'react-router'
import { Logo } from '../../components/Logo'
import { Empty } from '../../components/ui'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Alert, Page } from '../../lib/types'
import { useLogout } from '../shop/ShopLayout'
import { CategoriesPage } from './CategoriesPage'
import { DashboardPage } from './DashboardPage'
import { DeliveryPage } from './DeliveryPage'
import { AlertsPage, AuditPage, CustomersPage, EmailsPage, OrdersAdminPage, PaymentsPage, ProductsPage, WebhooksPage } from './lists'
import { OrderAdminPage } from './OrderAdminPage'
import { ProductEditPage } from './ProductEditPage'

const links = [
  ['', 'Dashboard', LayoutDashboard],
  ['products', 'Products', Boxes],
  ['categories', 'Categories', Tags],
  ['orders', 'Orders', Package],
  ['delivery', 'Delivery and COD', Truck],
  ['payments', 'Payments', CreditCard],
  ['customers', 'Customers', Users],
  ['audit', 'Audit log', History],
  ['emails', 'Emails', Mail],
  ['alerts', 'Alerts', Bell],
] as const

const look = 'flex min-h-10 shrink-0 items-center gap-3 rounded-lg px-3 text-[0.95rem] font-medium transition-colors'

/** Pages that scroll as a whole. The lists fill the screen and scroll inside. */
function Padded() {
  return (
    <div className="px-4 pb-16 pt-5 sm:px-8">
      <Outlet />
    </div>
  )
}

function AdminLayout() {
  const logout = useLogout()
  const nav = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    // On a phone the links are one long row. Bring the current one into it.
    const strip = nav.current
    const current = strip?.querySelector<HTMLElement>('[aria-current]')
    if (strip && current) strip.scrollLeft = current.offsetLeft - strip.offsetLeft - 12
  }, [pathname])
  const alerts = useQuery({
    queryKey: ['admin', 'alerts', 'open'],
    queryFn: ({ signal }) => get<Page<Alert>>(urls.admin.alerts, { params: { open: true, page_size: 1 }, signal }),
    refetchInterval: 60_000,
  })
  return (
    <div className="app-frame flex h-dvh flex-col lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="shrink-0 bg-night text-white lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto lg:px-3 lg:py-5">
        <div className="flex items-center justify-between px-4 pt-3 lg:px-3 lg:pt-0">
          <Link to="/admin" aria-label="Cartwell admin, dashboard">
            <Logo light />
          </Link>
          <div className="flex lg:hidden">
            <Link to="/" aria-label="See the shop" className="grid size-11 place-items-center">
              <Store size={20} aria-hidden />
            </Link>
            <button onClick={logout} aria-label="Sign out" className="grid size-11 place-items-center">
              <LogOut size={20} aria-hidden />
            </button>
          </div>
        </div>
        <nav ref={nav} className="flex gap-1 strip px-3 py-2 lg:mt-6 lg:flex-col lg:overflow-visible lg:p-0" aria-label="Admin">
          {links.map(([path, name, Icon]) => (
            <NavLink key={path} to={path ? `/admin/${path}` : '/admin'} end={path === ''} className={({ isActive }) => `${look} ${isActive ? 'bg-white text-night' : 'text-white/75 hover:bg-white/10 hover:text-white'}`}>
              <Icon size={19} aria-hidden /> {name}
              {path === 'alerts' && !!alerts.data?.count && (
                <span className="numbers ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-red px-1.5 text-[0.8rem] leading-none text-white">
                  {alerts.data.count}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto hidden flex-col gap-1 border-t border-white/15 pt-4 lg:flex">
          <Link to="/" className={`${look} text-white/75 hover:bg-white/10 hover:text-white`}>
            <Store size={19} aria-hidden /> See the shop
          </Link>
          <a href="/api/docs/" className={`${look} text-white/75 hover:bg-white/10 hover:text-white`}>
            <BookText size={19} aria-hidden /> API docs
          </a>
          <button onClick={logout} className={`${look} text-white/75 hover:bg-white/10 hover:text-white`}>
            <LogOut size={19} aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto lg:h-dvh">
        <Outlet />
      </main>
    </div>
  )
}

export default function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route path="products" element={<ProductsPage />} />
        <Route path="orders" element={<OrdersAdminPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="payments/webhooks" element={<WebhooksPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="emails" element={<EmailsPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route element={<Padded />}>
          <Route index element={<DashboardPage />} />
          <Route path="products/:id" element={<ProductEditPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="delivery" element={<DeliveryPage />} />
          <Route path="orders/:id" element={<OrderAdminPage />} />
          <Route path="*" element={<Empty title="This page does not exist" />} />
        </Route>
      </Route>
    </Routes>
  )
}
