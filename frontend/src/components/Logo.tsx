/** The mark: a C that is also a cart. The same drawing is in public/favicon.svg. */
export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-[1.35rem] font-bold leading-none tracking-tight">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect width="32" height="32" rx="8" fill={light ? '#ffffff' : 'var(--color-brand)'} />
        <path d="M23 10.2A8 8 0 1 0 23 18" fill="none" stroke={light ? 'var(--color-night)' : '#ffffff'} strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="12.6" cy="25.6" r="1.9" fill="var(--color-amber)" />
        <circle cx="20" cy="25.6" r="1.9" fill="var(--color-amber)" />
      </svg>
      Cartwell
    </span>
  )
}
