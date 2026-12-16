import { useQuery } from '@tanstack/react-query'
import { Bell, BookText, CreditCard, History, LayoutDashboard, LogOut, Mail, Package, Store, Tags, Users, Boxes } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, Route, Routes, useLocation } from 'react-router'
import { Empty } from '../../components/ui'
import { get } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Alert, Page } from '../../lib/types'
import { useLogout } from '../shop/ShopLayout'
import { CategoriesPage } from './CategoriesPage'
import { DashboardPage } from './DashboardPage'
import { AlertsPage, AuditPage, CustomersPage, EmailsPage, OrdersAdminPage, PaymentsPage, ProductsPage, WebhooksPage } from './lists'
import { OrderAdminPage } from './OrderAdminPage'
import { ProductEditPage } from './ProductEditPage'

const links = [
  ['', 'Dashboard', LayoutDashboard],
  ['products', 'Products', Boxes],
  ['categories', 'Categories', Tags],
  ['orders', 'Orders', Package],
  ['payments', 'Payments', CreditCard],
  ['customers', 'Customers', Users],
  ['audit', 'Audit log', History],
  ['emails', 'Emails', Mail],
  ['alerts', 'Alerts', Bell],
] as const

const look = 'flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3.5 font-semibold transition-colors'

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
    queryFn: () => get<Page<Alert>>(urls.admin.alerts, { open: true, page_size: 1 }),
    refetchInterval: 60_000,
  })
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr]">
      <aside className="bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:px-4 lg:py-6">
        <div className="flex items-center justify-between px-4 pt-4 lg:px-3.5 lg:pt-0">
          <Link to="/admin" className="display text-[1.9rem] leading-none">
            thela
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
        <nav ref={nav} className="flex gap-1 strip p-3 lg:mt-7 lg:flex-col lg:overflow-visible lg:p-0" aria-label="Admin">
          {links.map(([path, name, Icon]) => (
            <NavLink key={path} to={path ? `/admin/${path}` : '/admin'} end={path === ''} className={({ isActive }) => `${look} ${isActive ? 'bg-gold text-ink' : 'text-white/85 hover:bg-white/10'}`}>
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
          <Link to="/" className={`${look} text-white/85 hover:bg-white/10`}>
            <Store size={19} aria-hidden /> See the shop
          </Link>
          <a href="/api/docs/" className={`${look} text-white/85 hover:bg-white/10`}>
            <BookText size={19} aria-hidden /> API docs
          </a>
          <button onClick={logout} className={`${look} text-white/85 hover:bg-white/10`}>
            <LogOut size={19} aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 px-4 pb-16 pt-6 sm:px-8 lg:pt-8">
        <Outlet />
      </main>
    </div>
  )
}

export default function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/:id" element={<ProductEditPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="orders" element={<OrdersAdminPage />} />
        <Route path="orders/:id" element={<OrderAdminPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="payments/webhooks" element={<WebhooksPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="emails" element={<EmailsPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="*" element={<Empty title="This page does not exist" />} />
      </Route>
    </Routes>
  )
}
