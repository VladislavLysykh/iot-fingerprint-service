import React, { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, useData } from './api'
import { DeviceForm } from './Registry'
import Metrics, { Values } from './Metrics'

export default function Detail() {
  const { id } = useParams()
  const navigate = useNavigate()
  return <DeviceCard key={id} id={id} navigate={navigate} />
}

function DeviceCard({ id, navigate }) {
  const device = useData('/devices/' + id)
  const prints = useData('/prints?device_id=' + id)
  const [edit, setEdit] = useState(null)
  const [error, setError] = useState('')
  async function remove(row) {
    if (
      !confirm(
        row ? 'Удалить эталон?' : 'Удалить устройство со всеми эталонами?',
      )
    )
      return
    try {
      await api(row ? '/prints/' + row.id : '/devices/' + id, 'DELETE')
      if (row) {
        setEdit(null)
        prints.reload()
      } else navigate('/devices')
    } catch (e) {
      setError(e.message)
    }
  }
  async function save(metrics) {
    if (edit) await api('/prints/' + edit.id, 'PUT', { metrics })
    else await api('/prints', 'POST', { metrics, device_id: Number(id) })
    setEdit(null)
    prints.reload()
  }
  if (!device.data || (!prints.data && !prints.error))
    return <p role="status">{device.error || 'Загрузка…'}</p>
  return (
    <>
      <Link to="/devices">← К реестру</Link>
      <h1>{device.data.name}</h1>
      <details className="panel">
        <summary>Изменить карточку · {device.data.kind}</summary>
        <DeviceForm device={device.data} done={device.reload} />
        <button className="danger" onClick={() => remove()}>
          Удалить устройство
        </button>
      </details>
      <section className="panel">
        <h2>{edit ? 'Правка эталона № ' + edit.id : 'Новый эталон'}</h2>
        <Metrics
          key={edit ? 'edit' + edit.id : 'new' + prints.data?.length}
          initial={edit?.metrics}
          submit={save}
          label={edit ? 'Сохранить эталон' : 'Добавить эталон'}
        />
        {edit && (
          <button className="light" onClick={() => setEdit(null)}>
            Отмена
          </button>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      <h2>Сохранённые эталоны</h2>
      {!prints.data ? (
        <p>{prints.error || 'Загрузка…'}</p>
      ) : !prints.data.length ? (
        <p>Пока нет эталонов.</p>
      ) : (
        prints.data.map((row) => (
          <article className="panel" key={row.id}>
            <b>Эталон № {row.id}</b>
            <Values data={row.metrics} />
            <button
              className="light"
              onClick={() => {
                setEdit(row)
                window.scrollTo(0, 0)
              }}
            >
              Изменить
            </button>
            <button className="danger" onClick={() => remove(row)}>
              Удалить
            </button>
          </article>
        ))
      )}
    </>
  )
}
