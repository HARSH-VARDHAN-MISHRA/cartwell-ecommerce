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

export function RegisterPage() {
  const [form, setForm] = useState({ full_name: '', email: '', mobile: '', password: '' })
  const { search } = useLocation()
  const user = useAuth((state) => state.user)
  const register = useMutation({ mutationFn: () => post<Challenge>(urls.register, form) })

  if (register.data) return <OtpStep first={register.data} email={form.email} onBack={register.reset} />
  if (user) return <Navigate to="/" replace />
  const errors = fieldErrorsOf(register.error)
  const field = (name: keyof typeof form) => ({
    required: true,
    value: form[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  })
  return (
    <AuthFrame
      title="Make an account"
      footer={
        <>
          Already have one?{' '}
          <Link to={`/login${search}`} className={textLink}>
            Sign in
          </Link>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          register.mutate()
        }}
      >
        <Input label="Full name" autoComplete="name" autoFocus {...field('full_name')} />
        <Input label="Email" type="email" autoComplete="email" hint="We send a code here to confirm it." {...field('email')} />
        <Input label="Mobile number" type="tel" autoComplete="tel-national" hint="10 digits, for delivery calls." {...field('mobile')} />
        <Input label="Password" type="password" autoComplete="new-password" hint="At least 8 characters, and not a common one." {...field('password')} />
        {register.isError && (
          <p role="alert" className="font-medium text-red">
            {messageOf(register.error)}
          </p>
        )}
        <Button type="submit" className="w-full" busy={register.isPending}>
          Make my account
        </Button>
      </form>
    </AuthFrame>
  )
}
