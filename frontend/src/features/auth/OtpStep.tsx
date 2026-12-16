import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button, Input } from '../../components/ui'
import { messageOf, post, waitOf } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Challenge, Session } from '../../lib/types'
import { useAuth } from '../../stores/auth'
import { toast } from '../../stores/toast'
import { AuthFrame, textLink } from './AuthFrame'

/** Counts the seconds until another code may be requested. */
export function ResendButton({ onResend }: { onResend: () => Promise<unknown> }) {
  const [wait, setWait] = useState(60)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])
  if (wait > 0) return <span className="numbers">You can ask for a new code in {wait} seconds.</span>
  return (
    <button
      type="button"
      className={textLink}
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await onResend()
          toast('We sent a new code. The old one no longer works.')
          setWait(60)
        } catch (error) {
          toast(messageOf(error), 'bad')
          setWait(waitOf(error) ?? 0)
        } finally {
          setBusy(false)
        }
      }}
    >
      Send a new code
    </button>
  )
}

export function CodeInput({ value, onChange, error }: { value: string; onChange: (code: string) => void; error?: string[] }) {
  return (
    <Input
      label="6 digit code"
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      required
      error={error}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
      className="numbers h-15 text-center text-[1.7rem] font-bold tracking-[0.4em]"
    />
  )
}

/** The second step, for a new account and for every sign-in. */
export function OtpStep({ first, email, onBack }: { first: Challenge; email: string; onBack: () => void }) {
  const [challenge, setChallenge] = useState(first)
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  const client = useQueryClient()
  const [params] = useSearchParams()
  const isNew = challenge.purpose === 'register'

  const verify = useMutation({
    mutationFn: (digits: string) => post<Session>(isNew ? urls.registerVerify : urls.loginVerify, { challenge: challenge.challenge, code: digits }),
    onSuccess: (session) => {
      client.clear()
      useAuth.getState().signIn(session)
      toast(isNew ? `Welcome to Cartwell, ${session.user.full_name.split(' ')[0]}.` : 'You are signed in.')
      // Only a path inside this site. "//evil.example" would leave it.
      const next = params.get('next') ?? ''
      const safe = /^\/(?![/\\])/.test(next) ? next : null
      navigate(safe ?? (session.user.role === 'admin' ? '/admin' : '/'), { replace: true })
    },
    onError: () => setCode(''),
  })

  return (
    <AuthFrame title="Check your email" intro={<>We sent a code to <strong className="text-ink">{email}</strong>. It works for 5 minutes.</>}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          verify.mutate(code)
        }}
      >
        <CodeInput
          value={code}
          error={verify.isError ? [messageOf(verify.error)] : undefined}
          onChange={(digits) => {
            setCode(digits)
            if (digits.length === 6 && !verify.isPending) verify.mutate(digits)
          }}
        />
        <Button type="submit" className="mt-5 w-full" busy={verify.isPending} disabled={code.length < 6}>
          {isNew ? 'Activate my account' : 'Sign in'}
        </Button>
      </form>
      <div className="mt-6 space-y-2 text-muted">
        <p>
          <ResendButton onResend={async () => setChallenge(await post<Challenge>(urls.resend, { challenge: challenge.challenge }))} />
        </p>
        <button type="button" className={textLink} onClick={onBack}>
          Use a different email
        </button>
      </div>
    </AuthFrame>
  )
}
