import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Monitor, Moon, Sun, X } from 'lucide-react'

export function Dialog({title, close, children}: {title: string; close?: () => void; children: ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="modal" ref={ref} aria-label={title} onCancel={e => close ? close() : e.preventDefault()}>
    <div className="row between"><h2>{title}</h2>{close && <button className="icon" aria-label="Закрыть" onClick={close}><X/></button>}</div>
    {children}
  </dialog>
}

export function Appearance() {
  const [mode, setMode] = useState(document.documentElement.dataset.mode || 'auto')
  const [icon, hint, next] = mode === 'auto' ? [<Monitor/>, 'Системная', 'light'] as const : mode === 'light' ? [<Sun/>, 'Светлая', 'dark'] as const : [<Moon/>, 'Тёмная', 'auto'] as const
  const title = `Тема: ${hint}. Переключить`
  return <button className="icon" title={title} aria-label={title} onClick={() => {
    document.documentElement.dataset.mode = next
    setMode(next)
    try { localStorage.setItem('appearance', next) } catch { /* Only this session when storage is disabled. */ }
  }}>{icon}</button>
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось выполнить операцию'
}

export function plural(n: number, one: string, few: string, many: string) {
  const last = n % 10
  return `${n} ${n % 100 >= 11 && n % 100 <= 14 ? many : last === 1 ? one : last >= 2 && last <= 4 ? few : many}`
}
