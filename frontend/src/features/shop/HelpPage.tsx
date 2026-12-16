import { Link } from 'react-router'
import { textLink } from '../auth/AuthFrame'

const sections = [
  ['delivery', 'Delivery', ['Delivery is free on every order, anywhere in India.', 'You can follow an order on its own page: paid, shipped and delivered each show their time.']],
  [
    'payments',
    'Payments',
    [
      'Pay by UPI, card, net banking or wallet. Razorpay handles the payment, and we never see your card number.',
      'We keep your items for 15 minutes while you pay. After that they go back on the shelf, and you can still pay if there is stock.',
      'If your bank is slow to answer, the order page waits and updates by itself. You never need to pay twice.',
    ],
  ],
  [
    'returns',
    'Cancellations and refunds',
    ['You can cancel an order yourself until it is shipped. Open it under your orders and choose Cancel order.', 'A paid order is refunded in full to the way you paid. Banks usually take 5 to 7 working days.'],
  ],
] as const

export function HelpPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="title">Help</h1>
      {sections.map(([id, title, lines]) => (
        <section key={id} id={id} className="scroll-mt-32 border-b border-line py-8">
          <h2 className="mb-3 text-xl">{title}</h2>
          {lines.map((line) => (
            <p key={line} className="mt-3 leading-relaxed text-muted">
              {line}
            </p>
          ))}
        </section>
      ))}
      <section id="contact" className="scroll-mt-32 py-8">
        <h2 className="mb-3 text-xl">Contact us</h2>
        <p className="leading-relaxed text-muted">
          Write to{' '}
          <a href="mailto:hello@cartwell.example" className={textLink}>
            hello@cartwell.example
          </a>{' '}
          with your order number, which you find under{' '}
          <Link to="/orders" className={textLink}>
            your orders
          </Link>
          .
        </p>
      </section>
    </div>
  )
}
