import { produce } from 'immer'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Change, Pack } from './model'
import { references } from './packs'

export type Draft = { pack: Pack; originals: string[] }
export type Summary = { key: string; name: string; time: number; rounds: number; questions: number }
const stores = ['recent', 'docs', 'media']
let opening: Promise<IDBDatabase> | undefined
function database() {
  if (opening) return opening
  const {promise, resolve, reject} = Promise.withResolvers<IDBDatabase>()
  const request = indexedDB.open('siq-editor', 1)
  request.onupgradeneeded = () => stores.forEach(name => request.result.createObjectStore(name))
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => { opening = undefined; reject(request.error) }
  return opening = promise
}

async function transaction<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => () => T) {
  const db = await database()
  const {promise, resolve, reject} = Promise.withResolvers<void>()
  const tx = db.transaction(stores, mode)
  tx.onabort = () => reject(tx.error)
  tx.oncomplete = () => resolve()
  let result: () => T
  try {
    result = run(tx)
  } catch (error) {
    tx.onabort = null
    tx.abort()
    throw error
  }
  await promise
  return result()
}

export const recent = () => transaction('readonly', tx => {
  const request = tx.objectStore('recent').getAll()
  return () => (request.result as Summary[]).sort((a, b) => b.time - a.time)
})
export const load = (key: string) => transaction('readonly', tx => {
  const doc = tx.objectStore('docs').get(key)
  const media = tx.objectStore('media').get(key)
  return (): Draft => {
    if (!doc.result || !media.result) throw new Error('Черновик больше не доступен')
    const { originals, ...pack } = doc.result
    return {pack: {...pack, files: media.result}, originals}
  }
})
export const remove = (key: string) => transaction('readwrite', tx => {
  stores.forEach(name => tx.objectStore(name).delete(key))
  return () => undefined
})
function save(pack: Pack, originals: string[], mediaChanged: boolean) {
  const {files, ...doc} = pack
  const summary: Summary = {
    key: pack.key, name: pack.name, time: Date.now(), rounds: pack.rounds.length,
    questions: pack.rounds.reduce((sum, r) => r.themes.reduce((n,t) => n + t.questions.length, sum), 0),
  }
  return transaction('readwrite', tx => {
    tx.objectStore('recent').put(summary, pack.key)
    tx.objectStore('docs').put({...doc, originals}, pack.key)
    if (mediaChanged) tx.objectStore('media').put(files, pack.key)
    return () => undefined
  })
}

type History = { past: Pack[]; pack: Pack; future: Pack[]; group?: string; time: number }
type Action = 'undo' | 'redo' | { edit: Parameters<Change>[0]; group?: string; time: number }

function update(history: History, action: Action, originals: Set<string>): History {
  const { past, pack, future } = history
  if (action === 'undo') return past.length ? { past: past.slice(0,-1), pack: past.at(-1)!, future: [pack, ...future], time: 0 } : history
  if (action === 'redo') return future.length ? { past: [...past, pack], pack: future[0], future: future.slice(1), time: 0 } : history
  let next = produce(pack, draft => { action.edit(draft) })
  if (next === pack) return history
  if (next.rounds !== pack.rounds && Object.keys(next.files).length > originals.size) {
    const used = references(next)
    next = produce(next, draft => {
      for (const path of Object.keys(next.files)) if (!used.has(path) && !originals.has(path)) delete draft.files[path]
    })
  }
  const group = action.group && action.group === history.group && action.time - history.time < 900
  return {pack: next, past: group ? past : [...past.slice(-79), pack], future: [], group: action.group, time: action.time}
}

export function useDraft(initial: Draft) {
  const [originals] = useState(() => new Set(initial.originals))
  const [history, dispatch] = useReducer((h: History, a: Action) => update(h, a, originals), { past: [], pack: initial.pack, future: [], time: 0 })
  const change: Change = useCallback((edit, group) => dispatch({ edit, group, time: Date.now() }), [])
  const {pack} = history
  const saved = useRef<Pack | null>(null)
  const current = useRef<Promise<boolean> | null>(null)
  const [state, setState] = useState<'saving'|'saved'|'error'>('saving')
  const flush = useCallback(async () => {
    if (current.current) await current.current
    if (saved.current === pack) { setState('saved'); return true }
    const task = save(pack, initial.originals, saved.current?.files !== pack.files)
      .then(() => { saved.current = pack; setState('saved'); return true })
      .catch(() => { setState('error'); return false })
    current.current = task
    return task
  }, [pack, initial])
  useEffect(() => {
    setState('saving')
    const timer = setTimeout(flush, 280)
    const onHide = () => { if (document.hidden) void flush() }
    const onUnload = (event: BeforeUnloadEvent) => {
      if (saved.current !== pack) { event.preventDefault(); event.returnValue = true }
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [pack, flush])
  return {pack, change, flush, state, dispatch, undo: !!history.past.length, redo: !!history.future.length}
}
