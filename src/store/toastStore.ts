import { create } from 'zustand'

export interface ToastMessage {
  id: string
  title: string
  description?: string
  variant: 'default' | 'error'
}

interface ToastState {
  toasts: ToastMessage[]
  show: (toast: Omit<ToastMessage, 'id'>) => void
  dismiss: (id: string) => void
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  show: (toast) => set((state) => ({ toasts: [...state.toasts, { ...toast, id: crypto.randomUUID() }] })),
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}))

/** Promise-free replacement for window.alert() — call from anywhere, no hook needed. */
export function toast(message: Omit<ToastMessage, 'id'>) {
  useToastStore.getState().show(message)
}
