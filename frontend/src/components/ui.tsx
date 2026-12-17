import { ChevronLeft, ChevronRight, LoaderCircle, Minus, Plus, Search, X } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { Link, type LinkProps } from 'react-router'
import { messageOf } from '../lib/api'
import { words } from '../lib/format'
import { useDelayed } from '../lib/useDelayed'
import { useToasts } from '../stores/toast'

// --- Buttons

const looks = {
  main: 'bg-brand text-white hover:bg-brand-dark',
  light: 'bg-amber text-ink hover:brightness-95',
  plain: 'border border-line bg-white text-ink hover:border-muted hover:bg-wash',
  danger: 'border border-line bg-white text-red hover:border-red hover:bg-blush',
}
const sizes = { md: 'min-h-11 px-5 text-[0.98rem]', sm: 'min-h-9 px-3.5 text-[0.9rem]' }
type Look = { look?: keyof typeof looks; size?: keyof typeof sizes }

const buttonClass = ({ look = 'main', size = 'md' }: Look, extra = '') =>
  `inline-flex items-center justify-center gap-2 rounded-lg font-semibold leading-none transition-colors disabled:opacity-50 ${looks[look]} ${sizes[size]} ${extra}`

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
  'w-full rounded-lg border bg-white px-3.5 text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20'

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
        <input id={id} aria-invalid={!!error} aria-describedby={note} className={`${control} ${border(error)} h-11 ${className}`} {...rest} />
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
        <select id={id} aria-invalid={!!error} aria-describedby={note} className={`${control} ${border(error)} h-11`} {...rest} />
      )}
    </Field>
  )
}

type SearchProps = { value: string; onChange: (text: string) => void; placeholder: string; label: string; busy?: boolean }

/** Reports the text when typing stops. Enter reports it at once. */
export function SearchBox({ value, onChange, placeholder, label, busy }: SearchProps) {
  const { text, setText, now } = useDelayed(value, onChange)
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="relative">
      <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={100}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && now()}
        className={`${control} h-11 border-line pl-10 pr-10`}
      />
      {busy && text ? (
        <LoaderCircle size={17} className="absolute right-3.5 top-3.5 animate-spin text-muted" aria-hidden />
      ) : (
        text && (
          <button
            type="button"
            aria-label="Clear the search"
            className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-md text-muted hover:bg-wash hover:text-ink"
            onClick={() => {
              setText('')
              onChange('')
              input.current?.focus()
            }}
          >
            <X size={16} />
          </button>
        )
      )}
    </div>
  )
}

type StepperProps = { value: number; max: number; onChange: (value: number) => void; disabled?: boolean; busy?: boolean; label: string }

export function Stepper({ value, max, onChange, disabled, busy, label }: StepperProps) {
  const button = 'grid size-11 place-items-center rounded-lg hover:bg-wash disabled:opacity-35'
  return (
    <div className="inline-flex items-center rounded-lg border border-line bg-white" role="group" aria-label={label}>
      <button type="button" className={button} aria-label="One less" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}>
        <Minus size={17} />
      </button>
      <span className="numbers grid min-w-8 place-items-center font-semibold" aria-live="polite" aria-busy={busy}>
        {busy ? <LoaderCircle size={17} className="animate-spin text-muted" aria-label="Saving" /> : value}
      </span>
      <button type="button" className={button} aria-label="One more" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus size={17} />
      </button>
    </div>
  )
}

/** On or off, saved at once. */
export function Switch({ on, onChange, label, busy }: { on: boolean; onChange: (on: boolean) => void; label: string; busy?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-busy={busy}
      disabled={busy}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-brand' : 'bg-muted/45'}`}
    >
      <span className={`absolute left-1 top-1 grid size-5 place-items-center rounded-full bg-white text-brand transition-transform ${on ? 'translate-x-5' : ''}`}>
        {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden />}
      </span>
    </button>
  )
}

/** One of several choices, as a card. The whole card can be clicked. */
export function ChoiceCard({ name, checked, onChoose, title, note, side, disabled }: { name: string; checked: boolean; onChoose: () => void; title: ReactNode; note?: ReactNode; side?: ReactNode; disabled?: boolean }) {
  return (
    <label
      className={`flex items-start gap-3.5 rounded-xl border p-4 transition-colors ${
        disabled ? 'border-line bg-wash' : checked ? 'cursor-pointer border-brand bg-brand-soft/50 ring-1 ring-brand' : 'cursor-pointer border-line hover:border-muted'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChoose} disabled={disabled} className="mt-0.5 size-5 shrink-0 accent-brand" />
      <span className="min-w-0 flex-1 leading-snug">
        <span className={`block font-semibold ${disabled ? 'text-muted' : ''}`}>{title}</span>
        {note && <span className="mt-0.5 block text-[0.9rem] text-muted">{note}</span>}
      </span>
      {side && <span className="numbers font-semibold">{side}</span>}
    </label>
  )
}

export function Card({ title, action, className = '', children }: { title?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-white p-5 sm:p-6 ${className}`}>
      {title && (
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-[1.15rem]">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

// --- Status

const good = 'bg-mint text-leaf'
const wait = 'bg-cream text-umber'
const bad = 'bg-blush text-red'
const calm = 'bg-info-soft text-info'
const off = 'bg-wash text-muted'

const tones: Record<string, string> = {
  confirmed: good, paid: good, shipped: calm, delivered: good, pending_payment: wait, payment_failed: bad, expired: off, cancelled: off,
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

/** 1 … 4 5 6 … 12, with 0 for a gap. */
function pagesAround(page: number, pages: number) {
  const wanted = [1, page - 1, page, page + 1, pages].filter((number) => number >= 1 && number <= pages)
  const shown = [...new Set(wanted)].sort((a, b) => a - b)
  return shown.flatMap((number, index) => {
    const gap = number - (shown[index - 1] ?? 0)
    return gap === 1 ? [number] : gap === 2 ? [number - 1, number] : [0, number]
  })
}

type PagerProps = {
  data: { page: number; total_pages: number; count: number }
  size: number
  /** What is listed, such as "products". */
  noun: string
  onPage: (page: number) => void
  onSize?: (size: number) => void
}

/** "21 to 40 of 95 orders", the page numbers and, if wanted, how many to show. */
export function Pager({ data: { page, total_pages: pages, count: total }, size, noun, onPage, onSize }: PagerProps) {
  const step = 'grid size-9 place-items-center rounded-lg text-[0.92rem] font-medium transition-colors'
  const arrow = `${step} border border-line hover:border-muted disabled:opacity-40 disabled:hover:border-line`
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[0.92rem]">
      <p className="numbers text-muted">
        {pages > 1 && (
          <>
            <strong className="font-semibold text-ink">
              {(page - 1) * size + 1} to {Math.min(page * size, total)}
            </strong>{' '}
            of{' '}
          </>
        )}
        {total.toLocaleString('en-IN')} {total === 1 ? noun.replace(/s$/, '') : noun}
      </p>
      <div className="flex items-center gap-4">
        {onSize && (
          <label className="hidden items-center gap-2 text-muted sm:flex">
            Rows
            <select className="h-9 rounded-lg border border-line pl-3 font-medium text-ink" value={size} onChange={(event) => onSize(Number(event.target.value))}>
              {[10, 20, 50, 100].map((number) => (
                <option key={number}>{number}</option>
              ))}
            </select>
          </label>
        )}
        {pages > 1 && (
          <nav className="numbers flex items-center gap-1" aria-label="Pages">
            <button type="button" aria-label="Previous page" className={arrow} disabled={page <= 1} onClick={() => onPage(page - 1)}>
              <ChevronLeft size={17} />
            </button>
            <span className="px-2 sm:hidden">
              {page} / {pages}
            </span>
            {pagesAround(page, pages).map((number, index) =>
              number ? (
                <button
                  key={number}
                  type="button"
                  aria-label={`Page ${number}`}
                  aria-current={number === page ? 'page' : undefined}
                  className={`${step} max-sm:hidden ${number === page ? 'bg-brand text-white' : 'hover:bg-wash'}`}
                  onClick={() => onPage(number)}
                >
                  {number}
                </button>
              ) : (
                <span key={`gap-${index}`} className={`${step} text-muted max-sm:hidden`} aria-hidden>
                  …
                </span>
              ),
            )}
            <button type="button" aria-label="Next page" className={arrow} disabled={page >= pages} onClick={() => onPage(page + 1)}>
              <ChevronRight size={17} />
            </button>
          </nav>
        )}
      </div>
    </div>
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
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl p-0 text-ink"
    >
      <div className="rise p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl">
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
    <div className={`grid place-items-center bg-brand-soft text-center text-[0.8rem] text-muted ${className}`} role="img" aria-label={`${alt}: no picture`}>
      No picture
    </div>
  )
}
