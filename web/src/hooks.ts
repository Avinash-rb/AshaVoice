import { useCallback, useEffect, useState } from 'react'

/** Hash-based routing: #/visit/5/run?ask=1 */
export function useRoute() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const raw = hash.replace(/^#/, '') || '/'
  const [path, query = ''] = raw.split('?')
  return { path, params: new URLSearchParams(query) }
}

export const go = (path: string) => {
  window.location.hash = path
}

/** Load data, again on reload(), and again whenever data changes elsewhere (e.g. demo reset). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [n, setN] = useState(0)
  useEffect(() => {
    const bump = () => setN((x) => x + 1)
    window.addEventListener('data:changed', bump)
    return () => window.removeEventListener('data:changed', bump)
  }, [])
  useEffect(() => {
    let alive = true
    setError('')
    fn()
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setError(e.message || String(e)))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n])
  const reload = useCallback(() => setN((x) => x + 1), [])
  return { data, error, reload, setData }
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms)
    return () => window.clearTimeout(id)
  }, [value, ms])
  return v
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
