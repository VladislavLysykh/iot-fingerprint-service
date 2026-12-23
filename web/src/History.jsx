import React from 'react'
import { useData } from './api'
import { Results } from './Compare'
import { Values } from './Metrics'

export default function History() {
  const { data, error, reload } = useData('/checks')
  return (
    <>
      <small>ПОСЛЕДНИЕ 30 ЗАПРОСОВ</small>
      <h1>История</h1>
      <button className="light" onClick={reload}>
        Обновить
      </button>
      {!data ? (
        <p>{error || 'Загрузка…'}</p>
      ) : !data.length ? (
        <p>Сравнений пока нет.</p>
      ) : (
        data.map((row) => (
          <article key={row.id} className="panel">
            <small>
              № {row.id} / {new Date(row.created).toLocaleString('ru-RU')}
            </small>
            <h2>{row.summary || 'Отчёт формируется. Обновите список.'}</h2>
            <details>
              <summary>Образец и рейтинг</summary>
              <Values data={row.sample} />
              <Results rows={row.results} />
            </details>
          </article>
        ))
      )}
    </>
  )
}
