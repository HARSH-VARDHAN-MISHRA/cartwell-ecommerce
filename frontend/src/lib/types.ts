export type Role = 'admin' | 'customer'
export type User = { id: number; full_name: string; email: string; mobile: string; role: Role }
export type Purpose = 'register' | 'login' | 'reset'
export type Challenge = { challenge: string; purpose: Purpose; message: string }
export type Session = { access: string; user: User }

export type Page<T> = { count: number; page: number; total_pages: number; results: T[] }

export type Category = { id: number; name: string; slug: string; is_active: boolean; cod_allowed: boolean; product_count: number }
export type ProductImage = { id: number; url: string; position: number }
export type Product = {
  id: number
  name: string
  sku: string
  description: string
  category: Pick<Category, 'id' | 'name' | 'slug'>
  price: string
  stock: number
  images: ProductImage[]
}
export type AdminProduct = Product & {
  low_stock_at: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export type CartItem = { product: Product; quantity: number; line_total: string; problem: string | null }
export type Cart = { items: CartItem[]; total: string; count: number }

export type OrderStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'paid'
  | 'shipped'
  | 'delivered'
  | 'payment_failed'
  | 'expired'
  | 'cancelled'
export type PaymentStatus = 'created' | 'pending' | 'captured' | 'failed' | 'refund_pending' | 'refunded'

export type Address = {
  ship_name: string
  ship_phone: string
  ship_address: string
  ship_city: string
  ship_state: string
  ship_pincode: string
}
export type OrderItem = {
  id: number
  product: number
  name: string
  sku: string
  price: string
  quantity: number
  line_total: string
  image: string | null
}
export type OrderPayment = {
  id: number
  amount: string
  status: PaymentStatus
  method: string
  error_description: string
  razorpay_payment_id: string | null
  created_at: string
}
export type PaymentMethod = 'online' | 'cod'
export type Order = Address & {
  id: number
  number: string
  status: OrderStatus
  payment_method: PaymentMethod
  subtotal: string
  shipping_charge: string
  cod_fee: string
  total: string
  /** Empty for cash on delivery, which has no time limit. */
  expires_at: string | null
  shipping_name: string
  shipping_estimate: string
  courier: string
  tracking_number: string
  cancel_reason: string
  items: OrderItem[]
  payments: OrderPayment[]
  created_at: string
  paid_at: string | null
  shipped_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
}
export type AdminOrder = Order & {
  customer: { id: number; full_name: string; email: string }
  stock_held: boolean
}

export type ShippingMethod = { id: number; name: string; estimate: string; charge: string; free_above: string | null; is_active: boolean }
export type CodSettings = { is_enabled: boolean; min_amount: string; max_amount: string | null; fee: string }
export type CheckoutOptions = {
  subtotal: string
  shipping: Omit<ShippingMethod, 'is_active'>[]
  cod: { available: boolean; problem: string | null; fee: string }
}

export type CheckoutData = {
  key_id: string
  razorpay_order_id: string
  amount: number
  currency: string
  seconds_left: number
  simulator: boolean
}
export type PaymentProof = {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

export type Payment = {
  id: number
  order: number
  order_number: string
  customer_email: string
  amount: string
  status: PaymentStatus
  method: string
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
  error_description: string
  refund_id: string
  created_at: string
}
export type WebhookEvent = {
  id: number
  event_id: string
  event_type: string
  status: string
  error: string
  deliveries: number
  created_at: string
}
export type Customer = {
  id: number
  full_name: string
  email: string
  mobile: string
  is_active: boolean
  email_verified_at: string | null
  order_count: number
  total_spent: string
  created_at: string
}
export type AuditLog = {
  id: number
  product: number
  sku: string
  product_name: string
  action: 'created' | 'updated' | 'deleted' | 'stock'
  changes: Record<string, { old: string | number | null; new: string | number | null }>
  stock_before: number
  stock_after: number
  reason: string
  order: number | null
  actor_email: string
  created_at: string
}
export type EmailLog = {
  id: number
  kind: string
  to: string
  subject: string
  body: string
  status: string
  attempts: number
  last_error: string
  order: number | null
  sent_at: string | null
  created_at: string
}
export type Alert = {
  id: number
  kind: string
  message: string
  product: number | null
  order: number | null
  resolved_at: string | null
  resolved_by: string | null
  created_at: string
}
export type Dashboard = {
  total_customers: number
  total_products: number
  available_stock: number
  open_alerts: number
  revenue: string
  revenue_by_day: { date: string; total: string }[]
  orders_by_status: Record<OrderStatus, number>
  payments_by_status: Record<PaymentStatus, number>
  recent_customers: Customer[]
  recent_orders: Pick<AdminOrder, 'id' | 'number' | 'status' | 'total' | 'customer' | 'created_at'>[]
  low_stock: Pick<AdminProduct, 'id' | 'name' | 'sku' | 'stock' | 'low_stock_at'>[]
  recent_stock_logs: AuditLog[]
  recent_emails: EmailLog[]
}
