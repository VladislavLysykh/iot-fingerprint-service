import React, { useState } from 'react'

const fields = [
  ['incoming', 'Входящие пакеты', 0, 10000000],
  ['outgoing', 'Исходящие пакеты', 0, 10000000],
  ['size', 'Размер, байт', 1, 65535],
  ['interval', 'Интервал, мс', 0.000001, 60000],
  ['tcp', 'Доля TCP, %', 0, 100],
]

export function Values({ data }) {
  return (
    <dl>
      {fields.map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>{data[key]}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function Metrics({ initial = {}, submit, label, onEdit }) {
  const [values, setValues] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function load(e) {
    const file = e.target.files[0]
    if (!file) return
    const input = e.target
    onEdit?.()
    setBusy(true)
    try {
      if (file.size > 10000) throw Error()
      const obj = JSON.parse(await file.text())
      if (!fields.every(([k]) => Number.isFinite(obj[k]))) throw Error()
      setValues(obj)
      setError('')
    } catch {
      input.value = ''
      setValues({})
      setError('Нужен JSON до 10 КБ с пятью числовыми полями. См. examples.')
    } finally {
      setBusy(false)
    }
  }
  async function send(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const data = Object.fromEntries(fields.map(([k]) => [k, Number(values[k])]))
    try {
      await submit(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={send}>
      <p>
        Окно 60 секунд. Укажите средний размер пакета и среднее время между
        пакетами.
      </p>
      <label>
        Импорт JSON
        <input type="file" disabled={busy} accept=".json" onChange={load} />
      </label>
      <div className="metrics">
        {fields.map(([key, title, min, max], i) => (
          <label key={key}>
            {title}
            <input
              type="number"
              disabled={busy}
              step={i < 2 ? 1 : 'any'}
              min={min}
              max={max}
              required
              value={values[key] ?? ''}
              onChange={(e) => {
                onEdit?.()
                setError('')
                setValues({ ...values, [key]: e.target.value })
              }}
            />
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <div>
        <button disabled={busy}>{busy ? 'Обработка…' : label}</button>
      </div>
    </form>
  )
}
