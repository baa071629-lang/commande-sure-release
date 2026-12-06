import * as Toast from '@radix-ui/react-toast'
import { useToastStore } from '../store/toastStore'

export function Toaster() {
  const toasts = useToastStore((state) => state.toasts)
  const dismiss = useToastStore((state) => state.dismiss)

  return (
    <Toast.Provider swipeDirection="up" duration={4000}>
      {toasts.map((toast) => (
        <Toast.Root
          key={toast.id}
          onOpenChange={(open) => !open && dismiss(toast.id)}
          className={`toast-root rounded-xl border px-4 py-3 shadow-lg ${
            toast.variant === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
              : 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
          }`}
        >
          <Toast.Title className="text-sm font-semibold">{toast.title}</Toast.Title>
          {toast.description && <Toast.Description className="mt-0.5 text-xs opacity-80">{toast.description}</Toast.Description>}
        </Toast.Root>
      ))}
      <Toast.Viewport className="fixed inset-x-4 bottom-20 z-50 flex flex-col gap-2 outline-none" />
    </Toast.Provider>
  )
}
