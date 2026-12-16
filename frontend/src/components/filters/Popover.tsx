import { useEffect, useRef, useState, type ReactNode } from 'react'

type Props = {
  button: ReactNode
  buttonClass: string
  label: string
  align?: 'left' | 'right'
  width?: string
  children: (close: () => void) => ReactNode
}

/** A button that opens a small floating box. Escape or a click anywhere else closes it. */
export function Popover({ button, buttonClass, label, align = 'left', width = 'w-64', children }: Props) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: MouseEvent) => !box.current?.contains(event.target as Node) && setOpen(false)
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      opener.current?.focus()
    }
    document.addEventListener('click', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('click', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div ref={box} className="relative shrink-0">
      <button ref={opener} type="button" aria-expanded={open} aria-label={label} className={buttonClass} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open && (
        <div className={`float rise absolute top-full z-30 mt-1.5 max-h-[26rem] overflow-y-auto p-2 ${width} ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}
