import { create } from 'zustand'

type Toast = { id: number; text: string; kind: 'good' | 'bad' }
type ToastState = { toasts: Toast[]; remove: (id: number) => void }

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  remove: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))

let nextId = 1
export function toast(text: string, kind: Toast['kind'] = 'good') {
  const id = nextId++
  useToasts.setState((state) => ({ toasts: [...state.toasts.slice(-2), { id, text, kind }] }))
  setTimeout(() => useToasts.getState().remove(id), kind === 'bad' ? 7000 : 4000)
}
