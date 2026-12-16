import { useSyncExternalStore } from 'react'

const wide = window.matchMedia('(width >= 64rem)') // the same size as lg: in the styles

/** True on a computer, false on a phone or a small tablet. */
export const useWide = () =>
  useSyncExternalStore(
    (changed) => {
      wide.addEventListener('change', changed)
      return () => wide.removeEventListener('change', changed)
    },
    () => wide.matches,
  )
