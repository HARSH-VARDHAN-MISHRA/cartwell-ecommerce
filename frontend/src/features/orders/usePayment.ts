import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { messageOf, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { CheckoutData, Order, PaymentProof } from '../../lib/types'
import { useAuth } from '../../stores/auth'
import { toast } from '../../stores/toast'

type RazorpayWindow = { open: () => void; close: () => void; on: (event: string, handler: () => void) => void }
declare global {
  interface Window {
    Razorpay?: new (options: object) => RazorpayWindow
  }
}

let loading: Promise<boolean> | null = null
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true)
  loading ??= new Promise<boolean>((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(true)
    script.onerror = () => {
      loading = null // so that the next click tries again
      script.remove()
      resolve(false)
    }
    document.head.append(script)
  })
  return loading
}

/** Opens the payment window, and then asks our API what really happened. */
export function usePayment(orderId: number) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [simulated, setSimulated] = useState<CheckoutData | null>(null)

  const save = useCallback(
    (order: Order) => {
      client.setQueryData(['orders', 'one', String(order.id)], order)
      client.invalidateQueries({ queryKey: ['orders', 'list'] })
      client.invalidateQueries({ queryKey: ['products'] })
    },
    [client],
  )

  /** The window closed, or the payment failed, or the webhook is late: ask the API to look. */
  const check = useCallback(async () => {
    try {
      save(await post<Order>(urls.orderAction(orderId, 'refresh-payment')))
    } catch {
      // The page keeps its last known state, and the server finishes the payment by itself.
    }
  }, [orderId, save])

  const verify = useCallback(
    async (proof: PaymentProof) => {
      setBusy(true)
      try {
        const order = await post<Order>(urls.orderAction(orderId, 'verify'), proof)
        save(order)
        if (order.status === 'paid') toast('Payment received. Thank you!')
      } catch (error) {
        toast(messageOf(error), 'bad')
        await check()
      } finally {
        setBusy(false)
      }
    },
    [orderId, save, check],
  )

  const pay = useCallback(async () => {
    setBusy(true)
    try {
      const data = await post<CheckoutData>(urls.orderAction(orderId, 'pay'))
      client.invalidateQueries({ queryKey: ['orders', 'one', String(orderId)] })
      if (data.simulator) return setSimulated(data)
      if (!(await loadRazorpay()) || !window.Razorpay)
        return toast('The payment window did not open. Turn off any blocker for this page and try again.', 'bad')

      const user = useAuth.getState().user
      const razorpay = new window.Razorpay({
        key: data.key_id,
        order_id: data.razorpay_order_id,
        amount: data.amount,
        currency: data.currency,
        name: 'Cartwell',
        prefill: { name: user?.full_name, email: user?.email, contact: user?.mobile },
        theme: { color: '#0b6150' },
        timeout: data.seconds_left,
        // One Razorpay order is one try. "Pay again" starts a new one, with the stock checked again.
        retry: { enabled: false },
        handler: verify,
        modal: { ondismiss: check },
      })
      razorpay.on('payment.failed', () => {
        razorpay.close()
        check()
      })
      razorpay.open()
    } catch (error) {
      toast(messageOf(error), 'bad')
      client.invalidateQueries({ queryKey: ['orders', 'one', String(orderId)] })
    } finally {
      setBusy(false)
    }
  }, [orderId, client, verify, check])

  return { pay, verify, check, save, busy, simulated, closeSimulator: () => setSimulated(null) }
}
