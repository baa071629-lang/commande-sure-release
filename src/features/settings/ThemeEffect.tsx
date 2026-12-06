import { useEffect } from 'react'
import { useSettings } from '../../hooks/useSettings'

export function ThemeEffect() {
  const settings = useSettings()

  useEffect(() => {
    const root = document.documentElement
    function apply() {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
      const isDark = settings.theme === 'dark' || (settings.theme === 'system' && prefersDark)
      root.classList.toggle('dark', isDark)
    }
    apply()
    if (settings.theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings.theme])

  return null
}
