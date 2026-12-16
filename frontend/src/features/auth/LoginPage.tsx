import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { Button, Input } from '../../components/ui'
import { fieldErrorsOf, messageOf, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Challenge } from '../../lib/types'
import { useAuth } from '../../stores/auth'
import { AuthFrame, textLink } from './AuthFrame'
import { OtpStep } from './OtpStep'

export function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' })
  const { search } = useLocation()
  const user = useAuth((state) => state.user)
  const login = useMutation({ mutationFn: () => post<Challenge>(urls.login, form) })

  if (login.data) return <OtpStep first={login.data} email={form.email} onBack={login.reset} />
  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />
  const errors = fieldErrorsOf(login.error)
  return (
    <AuthFrame
      title="Welcome back"
      footer={
        <>
          New here?{' '}
          <Link to={`/register${search}`} className={textLink}>
            Make an account
          </Link>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          login.mutate()
        }}
      >
        <Input label="Email" type="email" autoComplete="email" required autoFocus value={form.email} error={errors.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        <Input label="Password" type="password" autoComplete="current-password" required value={form.password} error={errors.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
        {login.isError && (
          <p role="alert" className="font-medium text-red">
            {messageOf(login.error)}
          </p>
        )}
        <Button type="submit" className="w-full" busy={login.isPending}>
          Continue
        </Button>
        <p>
          <Link to="/forgot-password" className={textLink}>
            I forgot my password
          </Link>
        </p>
      </form>
    </AuthFrame>
  )
}
