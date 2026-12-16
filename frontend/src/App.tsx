import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { ButtonLink, Empty, Loading, Toasts } from './components/ui'
import { ForgotPage } from './features/auth/ForgotPage'
import { LoginPage } from './features/auth/LoginPage'
import { RegisterPage } from './features/auth/RegisterPage'
import { OrderPage } from './features/orders/OrderPage'
import { OrdersPage } from './features/orders/OrdersPage'
import { ProfilePage } from './features/profile/ProfilePage'
import { CartPage } from './features/shop/CartPage'
import { CheckoutPage } from './features/shop/CheckoutPage'
import { HelpPage } from './features/shop/HelpPage'
import { HomePage } from './features/shop/HomePage'
import { ProductPage } from './features/shop/ProductPage'
import { ShopLayout } from './features/shop/ShopLayout'
import { refreshSession } from './lib/api'
import type { Role } from './lib/types'
import { useAuth, wasSignedIn } from './stores/auth'

// Shoppers never download the admin screens.
const AdminApp = lazy(() => import('./features/admin/AdminApp'))

/** Hides pages a person cannot use. The API enforces the same rule: this is only for comfort. */
function Only({ role, children }: { role?: Role; children: ReactNode }) {
  const user = useAuth((state) => state.user)
  const { pathname, search } = useLocation()
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />
  return children
}

function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1))
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

export function App() {
  const ready = useAuth((state) => state.ready)
  useEffect(() => {
    // After a reload the access token is gone. The cookie gets a new one.
    if (!wasSignedIn()) useAuth.getState().signOut()
    else refreshSession().catch(() => useAuth.setState({ ready: true }))
  }, [])
  if (!ready) return <Loading label="Opening the shop" />

  return (
    <BrowserRouter>
      <ScrollToTop />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<ShopLayout />}>
            <Route index element={<HomePage />} />
            <Route path="products/:id" element={<ProductPage />} />
            <Route path="help" element={<HelpPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="forgot-password" element={<ForgotPage />} />
            <Route path="cart" element={<Only role="customer"><CartPage /></Only>} />
            <Route path="checkout" element={<Only role="customer"><CheckoutPage /></Only>} />
            <Route path="orders" element={<Only role="customer"><OrdersPage /></Only>} />
            <Route path="orders/:id" element={<Only role="customer"><OrderPage /></Only>} />
            <Route path="profile" element={<Only><ProfilePage /></Only>} />
            <Route
              path="*"
              element={
                <Empty title="This page does not exist">
                  <ButtonLink to="/" className="mt-4">Go to the shop</ButtonLink>
                </Empty>
              }
            />
          </Route>
          <Route path="admin/*" element={<Only role="admin"><AdminApp /></Only>} />
        </Routes>
      </Suspense>
      <Toasts />
    </BrowserRouter>
  )
}
