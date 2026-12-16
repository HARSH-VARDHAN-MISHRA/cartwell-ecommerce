import { ChevronLeft, ChevronRight, LoaderCircle, Minus, Plus, Search, X } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { Link, type LinkProps } from 'react-router'
import { messageOf } from '../lib/api'
import { words } from '../lib/format'
import { useToasts } from '../stores/toast'

// --- Buttons

const looks = {
  main: 'bg-blue text-white hover:bg-deep',
  gold: 'bg-gold text-ink hover:brightness-95',
  plain: 'border border-line bg-white text-ink hover:border-ink',
  danger: 'border border-line bg-white text-red hover:border-red hover:bg-blush',
}
const sizes = { md: 'min-h-12 px-5', sm: 'min-h-9 px-3.5 text-[0.9rem]' }
type Look = { look?: keyof typeof looks; size?: keyof typeof sizes }

const buttonClass = ({ look = 'main', size = 'md' }: Look, extra = '') =>
  `inline-flex items-center justify-center gap-2 rounded-xl font-semibold leading-none transition-colors disabled:opacity-50 ${looks[look]} ${sizes[size]} ${extra}`

export function Button({
  look,
  size,
  busy,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & Look & { busy?: boolean }) {
  return (
    <button type={type} className={buttonClass({ look, size }, className)} disabled={disabled || busy} aria-busy={busy} {...rest}>
      {busy && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

export function ButtonLink({ look, size, className, ...rest }: LinkProps & Look) {
  return <Link className={buttonClass({ look, size }, className as string)} {...rest} />
}

// --- Form fields

const control =
  'w-full rounded-xl border bg-white px-3.5 text-ink placeholder:text-muted/70 focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/25'

type FieldProps = { label: string; error?: string[]; hint?: string }

function Field({ label, error, hint, children }: FieldProps & { children: (id: string, describedBy?: string) => ReactNode }) {
  const id = useId()
  const note = error?.[0] ?? hint
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[0.9rem] font-semibold">
        {label}
      </label>
      {children(id, note ? `${id}-note` : undefined)}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-[0.85rem] leading-snug ${error ? 'font-medium text-red' : 'text-muted'}`}>
          {note}
        </p>
      )}
    </div>
  )
}

const border = (error?: string[]) => (error ? 'border-red' : 'border-line')

export function Input({ label, error, hint, className = '', ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field {...{ label, error, hint }}>
      {(id, note) => (
        <input id={id} aria-invalid={!!error} aria-describedby={note} className={`${control} ${border(error)} h-12 ${className}`} {...rest} />
      )}
    </Field>
  )
}

export function Textarea({ label, error, hint, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field {...{ label, error, hint }}>
      {(id, note) => (
        <textarea id={id} aria-invalid={!!error} aria-describedby={note} rows={4} className={`${control} ${border(error)} py-3`} {...rest} />
      )}
    </Field>
  )
}

export function Select({ label, error, hint, ...rest }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field {...{ label, error, hint }}>
      {(id, note) => (
        <select id={id} aria-invalid={!!error} aria-describedby={note} className={`${control} ${border(error)} h-12`} {...rest} />
      )}
    </Field>
  )
}

/** Waits until typing stops, so that a word is one request and not one for each letter. */
export function SearchBox({ value, onChange, placeholder, label }: { value: string; onChange: (text: string) => void; placeholder: string; label: string }) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setText(value)
  }
  useEffect(() => {
    if (text.trim() === value) return
    const timer = setTimeout(() => onChange(text.trim()), 350)
    return () => clearTimeout(timer)
  }, [text, value, onChange])
  return (
    <div className="relative">
      <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={100}
        onChange={(event) => setText(event.target.value)}
        className={`${control} h-11 border-line pl-10`}
      />
    </div>
  )
}

export function Stepper({ value, max, onChange, disabled, label }: { value: number; max: number; onChange: (value: number) => void; disabled?: boolean; label: string }) {
  const button = 'grid size-11 place-items-center rounded-lg hover:bg-wash disabled:opacity-35'
  return (
    <div className="inline-flex items-center rounded-xl border border-line bg-white" role="group" aria-label={label}>
      <button type="button" className={button} aria-label="One less" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}>
        <Minus size={17} />
      </button>
      <span className="numbers min-w-8 text-center font-semibold" aria-live="polite">
        {value}
      </span>
      <button type="button" className={button} aria-label="One more" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus size={17} />
      </button>
    </div>
  )
}

// --- Status

const good = 'bg-mint text-leaf'
const wait = 'bg-cream text-[#7a4b00]'
const bad = 'bg-blush text-red'
const calm = 'bg-sky text-deep'
const off = 'bg-wash text-muted'

const tones: Record<string, string> = {
  paid: good, shipped: calm, delivered: good, pending_payment: wait, payment_failed: bad, expired: off, cancelled: off,
  created: off, pending: wait, captured: good, failed: bad, refund_pending: wait, refunded: calm,
  queued: wait, sending: wait, sent: good, dropped: off, received: wait, processed: good,
  active: good, hidden: off, off: bad, unverified: wait, open: bad, resolved: good,
  updated: calm, deleted: bad, stock: wait,
} // prettier-ignore
const names: Record<string, string> = { pending_payment: 'Waiting for payment', captured: 'Verified', refund_pending: 'Refunding', created: 'Started', stock: 'Stock' }

export function Badge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[0.82rem] font-semibold leading-none ${tones[status] ?? off}`}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label ?? names[status] ?? words(status)}
    </span>
  )
}

// --- Page states

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-60 place-items-center text-muted" role="status">
      <span className="flex items-center gap-2.5">
        <LoaderCircle size={22} className="animate-spin" aria-hidden /> {label}
      </span>
    </div>
  )
}

export function Failed({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="rounded-2xl bg-blush p-8 text-center" role="alert">
      <p className="mx-auto max-w-md font-medium text-red">{messageOf(error)}</p>
      {retry && (
        <Button look="plain" size="sm" className="mt-4" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-wash px-6 py-14 text-center">
      <h2 className="text-xl">{title}</h2>
      {children && <div className="mx-auto mt-2 max-w-md text-muted">{children}</div>}
    </div>
  )
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (page: string) => void }) {
  if (pages <= 1) return null
  return (
    <nav className="mt-8 flex items-center justify-center gap-4" aria-label="Pages">
      <Button look="plain" size="sm" disabled={page <= 1} onClick={() => onChange(String(page - 1))}>
        <ChevronLeft size={17} /> Back
      </Button>
      <span className="numbers text-[0.95rem] text-muted">
        Page {page} of {pages}
      </span>
      <Button look="plain" size="sm" disabled={page >= pages} onClick={() => onChange(String(page + 1))}>
        Next <ChevronRight size={17} />
      </Button>
    </nav>
  )
}

// --- Dialog. The native element brings focus handling, Escape and the backdrop with it.

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      className="w-[calc(100%-2rem)] max-w-md rounded-2xl p-0 text-ink"
    >
      <div className="rise p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-2xl">
            {title}
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 -mt-1.5 grid size-10 place-items-center rounded-lg hover:bg-wash">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Toasts() {
  const { toasts, remove } = useToasts()
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2" role="status" aria-live="polite">
      {toasts.map(({ id, text, kind }) => (
        <button
          key={id}
          onClick={() => remove(id)}
          className={`rise pointer-events-auto max-w-md rounded-xl px-5 py-3.5 text-left font-medium leading-snug text-white shadow-lg ${kind === 'bad' ? 'bg-red' : 'bg-ink'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

/** A product picture, with a calm stand-in when there is none. */
export function Picture({ src, alt, className = '' }: { src?: string | null; alt: string; className?: string }) {
  return src ? (
    <img src={src} alt={alt} loading="lazy" className={`bg-wash object-cover ${className}`} />
  ) : (
    <div className={`grid place-items-center bg-sky text-center text-[0.8rem] text-muted ${className}`} role="img" aria-label={`${alt}: no picture`}>
      No picture
    </div>
  )
}
