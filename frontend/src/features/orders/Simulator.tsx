import { useMutation } from '@tanstack/react-query'
import { Button, Dialog } from '../../components/ui'
import { messageOf, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import { money } from '../../lib/format'
import type { CheckoutData, PaymentProof } from '../../lib/types'
import { toast } from '../../stores/toast'

type Props = { data: CheckoutData; onClose: () => void; onPaid: (proof: PaymentProof) => void; onOther: () => void }

/** Stands in for the Razorpay window when the server has no Razorpay keys. */
export function Simulator({ data, onClose, onPaid, onOther }: Props) {
  const choose = useMutation({
    mutationFn: (outcome: 'success' | 'failed' | 'delayed') =>
      post<PaymentProof & { outcome: string }>(urls.simulator, { razorpay_order_id: data.razorpay_order_id, outcome }),
    onSuccess: ({ outcome, ...proof }) => {
      onClose()
      if (outcome === 'success') onPaid(proof)
      else onOther()
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  return (
    <Dialog title="Payment simulator" onClose={onClose}>
      <p className="leading-relaxed text-muted">
        This server has no Razorpay keys, so this window plays the part of Razorpay. No money is involved. Choose what
        the bank should answer for <strong className="text-ink">{money(data.amount / 100)}</strong>.
      </p>
      <div className="mt-5 grid gap-2.5">
        <Button busy={choose.isPending && choose.variables === 'success'} disabled={choose.isPending} onClick={() => choose.mutate('success')}>
          Payment succeeds
        </Button>
        <Button look="danger" busy={choose.isPending && choose.variables === 'failed'} disabled={choose.isPending} onClick={() => choose.mutate('failed')}>
          Payment fails
        </Button>
        <Button look="plain" busy={choose.isPending && choose.variables === 'delayed'} disabled={choose.isPending} onClick={() => choose.mutate('delayed')}>
          Stays pending, succeeds after 20 seconds
        </Button>
      </div>
    </Dialog>
  )
}
