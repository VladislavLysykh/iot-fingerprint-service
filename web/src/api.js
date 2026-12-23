import { useEffect, useState } from 'react'

export async function api(path, method = 'GET', body) {
  let res
  try {
    res = await fetch('/api' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'iot',
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw Error('Нет соединения с сервером. Проверьте сеть.')
  }
  if (res.status === 401 && !['/login', '/me'].includes(path)) {
    window.dispatchEvent(new Event('expired'))
  }
  if (res.status === 204) return
  const data = await res.json().catch(() => null)
  if (res.status === 422) {
    if (path === '/register' || path === '/login')
      throw Error(
        'Логин — 3–32 латинские буквы, цифры или _. Пароль — 8–128 символов.',
      )
    if (path.startsWith('/devices'))
      throw Error(
        'Проверьте название и тип устройства. Пустые значения недопустимы.',
      )
    throw Error('Проверьте диапазоны показателей. Нужно хотя бы два пакета.')
  }
  if (!res.ok || !data)
    throw Error(data?.detail || 'Сервис временно недоступен')
  return data
}

export function useData(path) {
  const [state, set] = useState({})
  const [version, bump] = useState(0)
  useEffect(() => {
    let active = true
    set({})
    api(path)
      .then((data) => active && set({ data }))
      .catch((e) => active && set({ error: e.message }))
    return () => {
      active = false
    }
  }, [path, version])
  return { ...state, reload: () => bump((v) => v + 1) }
}
