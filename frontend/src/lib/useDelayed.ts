import { useEffect, useState } from 'react'

/** Text that is typed now and reported after a pause, so that a word is one request and not one for each letter. */
export function useDelayed(value: string, report: (text: string) => void, wait = 350) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    // Changed from outside, for example by "Clear all".
    setSeen(value)
    setText(value)
  }
  const now = () => text.trim() !== value && report(text.trim())
  useEffect(() => {
    if (text.trim() === value) return
    const timer = setTimeout(() => report(text.trim()), wait)
    return () => clearTimeout(timer)
  }, [text, value, report, wait])
  return { text, setText, now }
}
