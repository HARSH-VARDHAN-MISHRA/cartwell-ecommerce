import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Button, Input } from '../../components/ui'
import { fieldErrorsOf, messageOf, patch, post } from '../../lib/api'
import { urls } from '../../lib/endpoints'
import type { Session, User } from '../../lib/types'
import { useAuth } from '../../stores/auth'
import { toast } from '../../stores/toast'

export function ProfilePage() {
  const { user, setUser, signIn } = useAuth()
  const [details, setDetails] = useState({ full_name: user!.full_name, mobile: user!.mobile })
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '' })

  const save = useMutation({
    mutationFn: () => patch<User>(urls.me, details),
    onSuccess: (changed) => {
      setUser(changed)
      toast('Your details are saved.')
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  const change = useMutation({
    mutationFn: () => post<Session>(urls.mePassword, passwords),
    onSuccess: (session) => {
      signIn(session)
      setPasswords({ current_password: '', new_password: '' })
      toast('Your password is changed. Other devices are signed out.')
    },
    onError: (error) => toast(messageOf(error), 'bad'),
  })
  const detailErrors = fieldErrorsOf(save.error)
  const passwordErrors = fieldErrorsOf(change.error)

  return (
    <>
      <h1 className="display mb-8 mt-2 text-[clamp(2.2rem,5vw,3.4rem)] text-blue">Your profile</h1>
      <div className="grid max-w-4xl gap-12 md:grid-cols-2">
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate()
          }}
        >
          <h2 className="text-2xl">Details</h2>
          <Input label="Full name" required autoComplete="name" value={details.full_name} error={detailErrors.full_name} onChange={(event) => setDetails({ ...details, full_name: event.target.value })} />
          <Input label="Mobile number" required type="tel" autoComplete="tel-national" value={details.mobile} error={detailErrors.mobile} onChange={(event) => setDetails({ ...details, mobile: event.target.value })} />
          <Input label="Email" value={user!.email} disabled hint="Your email is how you sign in, so it cannot be changed here." className="bg-wash text-muted" />
          <Button type="submit" busy={save.isPending}>
            Save details
          </Button>
        </form>
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            change.mutate()
          }}
        >
          <h2 className="text-2xl">Password</h2>
          <Input label="Current password" type="password" required autoComplete="current-password" value={passwords.current_password} error={passwordErrors.current_password} onChange={(event) => setPasswords({ ...passwords, current_password: event.target.value })} />
          <Input label="New password" type="password" required autoComplete="new-password" hint="This signs you out on your other devices." value={passwords.new_password} error={passwordErrors.new_password} onChange={(event) => setPasswords({ ...passwords, new_password: event.target.value })} />
          <Button type="submit" busy={change.isPending}>
            Change password
          </Button>
        </form>
      </div>
    </>
  )
}
