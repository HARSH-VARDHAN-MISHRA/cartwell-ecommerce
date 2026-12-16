import type { ReactNode } from 'react'

export function AuthFrame({ title, intro, children, footer }: { title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md pt-4 sm:pt-10">
      <h1 className="display text-[clamp(2.4rem,7vw,3.4rem)] text-blue">{title}</h1>
      {intro && <p className="mt-3 text-[1.1rem] leading-relaxed text-muted">{intro}</p>}
      <div className="mt-7">{children}</div>
      {footer && <p className="mt-7 border-t border-line pt-5 text-muted">{footer}</p>}
    </div>
  )
}

export const textLink = 'font-semibold text-blue underline underline-offset-4 hover:text-deep'
