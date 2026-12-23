import React, { useState } from 'react'
import { api } from './api'
import Metrics from './Metrics'

export function Results({ rows }) {
  return (
    <>
      {rows.length > 1 && rows[0].score === rows[1].score && (
        <p>
          Одинаковое сходство у нескольких устройств. Однозначного лидера нет.
        </p>
      )}
      {rows.map((row) => (
        <div className="result" key={row.device_id}>
          <b>
            {row.name} · № {row.device_id}
          </b>
          <progress max="100" value={row.score} aria-label={row.name} />
          <strong>{row.score}%</strong>
        </div>
      ))}
      <p>
        Сходство описывает близость признаков. Высокий балл не доказывает
        тождество устройств.
      </p>
    </>
  )
}

export default function Compare() {
  const [check, setCheck] = useState(null)
  async function compare(data) {
    setCheck(null)
    setCheck(await api('/checks', 'POST', data))
  }
  return (
    <>
      <small>СРАВНЕНИЕ / 60 СЕКУНД</small>
      <h1>Идентификация</h1>
      <section className="panel">
        <h2>Неизвестный образец</h2>
        <Metrics
          onEdit={() => setCheck(null)}
          submit={compare}
          label="Сравнить с эталонами"
        />
      </section>
      <div aria-live="polite">
        {check && (
          <section className="panel">
            <h2>Рейтинг кандидатов</h2>
            <Results rows={check.results} />
          </section>
        )}
      </div>
    </>
  )
}
