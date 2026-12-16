import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, Input } from '../../components/ui'
import { fieldErrorsOf, messageOf, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Challenge } from '../../lib/types'
import { toast } from '../../stores/toast'
import { AuthFrame, textLink } from './AuthFrame'
import { CodeInput, ResendButton } from './OtpStep'

export function ForgotPage() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  // Kept apart from the request, so that asking for a new code does not leave this step.
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const ask = useMutation({ mutationFn: () => post<Challenge>(urls.forgot, { email }), onSuccess: setChallenge })
  const reset = useMutation({
    mutationFn: () => post<{ message: string }>(urls.reset, { challenge: challenge?.challenge, code, password }),
    onSuccess: ({ message }) => {
      toast(message)
      navigate('/login')
    },
  })

  if (!challenge)
    return (
      <AuthFrame
        title="Forgot your password?"
        intro="Tell us your email. We send you a code, and you choose a new password."
        footer={
          <Link to="/login" className={textLink}>
            Back to sign in
          </Link>
        }
      >
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            ask.mutate()
          }}
        >
          <Input label="Email" type="email" autoComplete="email" required autoFocus value={email} error={ask.isError ? [messageOf(ask.error)] : undefined} onChange={(event) => setEmail(event.target.value)} />
          <Button type="submit" className="w-full" busy={ask.isPending}>
            Send the code
          </Button>
        </form>
      </AuthFrame>
    )

  const errors = fieldErrorsOf(reset.error)
  return (
    <AuthFrame title="Choose a new password" intro={challenge.message}>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          reset.mutate()
        }}
      >
        <CodeInput value={code} onChange={setCode} error={errors.code} />
        <Input label="New password" type="password" autoComplete="new-password" required hint="You will be signed out everywhere else." value={password} error={errors.password} onChange={(event) => setPassword(event.target.value)} />
        {reset.isError && (
          <p role="alert" className="font-medium text-red">
            {messageOf(reset.error)}
          </p>
        )}
        <Button type="submit" className="w-full" busy={reset.isPending} disabled={code.length < 6}>
          Save the new password
        </Button>
      </form>
      <p className="mt-6 text-muted">
        <ResendButton onResend={() => ask.mutateAsync()} />
      </p>
    </AuthFrame>
  )
}
