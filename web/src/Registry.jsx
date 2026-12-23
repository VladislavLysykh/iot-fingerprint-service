import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, useData } from './api'

export function DeviceForm({ device, done }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.target))
    setBusy(true)
    try {
      const row = device
        ? await api('/devices/' + device.id, 'PUT', body)
        : await api('/devices', 'POST', body)
      done(row)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="row" onSubmit={submit}>
      <label>
        Название
        <input
          name="name"
          required
          maxLength="80"
          placeholder="Камера 01"
          defaultValue={device?.name}
        />
      </label>
      <label>
        Тип устройства
        <input
          name="kind"
          required
          maxLength="80"
          placeholder="IP-камера"
          defaultValue={device?.kind}
        />
      </label>
      <button disabled={busy}>
        {device ? 'Сохранить изменения' : 'Добавить устройство'}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default function Registry() {
  const [q, setQ] = useState('')
  const { data, error } = useData('/devices?q=' + encodeURIComponent(q))
  const navigate = useNavigate()
  return (
    <>
      <small>РЕЕСТР</small>
      <h1>Устройства</h1>
      <section className="panel">
        <h2>Новое устройство</h2>
        <DeviceForm done={(row) => navigate('/devices/' + row.id)} />
      </section>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          setQ(e.target.query.value)
        }}
      >
        <label>
          Поиск по названию
          <input name="query" type="search" maxLength="80" />
        </label>
        <button className="light">Найти</button>
      </form>
      {!data ? (
        <p role="status">{error || 'Загрузка…'}</p>
      ) : !data.length ? (
        <p>Устройств не найдено.</p>
      ) : (
        data.map((d) => (
          <Link className="panel line" key={d.id} to={'/devices/' + d.id}>
            <b>{d.name}</b>
            <span>{d.kind}</span>Открыть →
          </Link>
        ))
      )}
    </>
  )
}
