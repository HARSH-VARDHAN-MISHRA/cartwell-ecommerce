const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export function money(value: string | number) {
  const amount = Number(value)
  return (Number.isInteger(amount) ? whole : rupees).format(amount)
}
export const count = (value: number) => value.toLocaleString('en-IN')
export const day = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
export const moment = (value: string) =>
  new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const methods: Record<string, string> = { upi: 'UPI', cod: 'Cash', netbanking: 'Net banking' }
/** How a payment was made, in words. */
export const payWay = (method: string) => methods[method] ?? words(method)
/** payment_failed -> Payment failed */
export function words(value: string) {
  const text = value.replaceAll('_', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
