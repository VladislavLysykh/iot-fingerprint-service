import React, { Suspense, lazy, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  HashRouter,
  Routes,
  Route,
  NavLink,
  Link,
  Navigate,
} from 'react-router-dom'
import { api, useData } from './api'
import './style.css'

const Registry = lazy(() => import('./Registry'))
const Detail = lazy(() => import('./Detail'))
const Compare = lazy(() => import('./Compare'))
const History = lazy(() => import('./History'))

function Access({ onLogin, notice }) {
  const [signup, setSignup] = useState(false)
  const [error, setError] = useState(notice)
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.target))
    setBusy(true)
    try {
      if (signup) await api('/register', 'POST', body)
      onLogin(await api('/login', 'POST', body))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="access">
      <div className="intro">
        <small>КОНТУР / IOT</small>
        <h1>
          Сетевые
          <br />
          слепки
        </h1>
        <p>Сравнивайте трафик устройств по пяти признакам за одну минуту.</p>
        <div className="wave" aria-hidden="true">
          {Array.from({ length: 42 }, (_, i) => (
            <i
              key={i}
              style={{
                height:
                  12 + Math.abs(Math.sin(i / 4) * Math.cos(i / 1.6)) * 100,
              }}
            />
          ))}
        </div>
      </div>
      <form onSubmit={submit} className="panel stack">
        <h2>{signup ? 'Регистрация' : 'Вход в систему'}</h2>
        <label>
          Логин
          <input
            name="login"
            autoComplete="username"
            required
            pattern="[a-zA-Z0-9_]{3,32}"
            maxLength="32"
            placeholder="Латиница, цифры и _ от 3 знаков"
          />
        </label>
        <label>
          Пароль
          <input
            name="password"
            type="password"
            autoComplete={signup ? 'new-password' : 'current-password'}
            required
            minLength="8"
            maxLength="128"
            placeholder="От 8 символов"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>
          {signup ? 'Зарегистрироваться' : 'Войти'}
        </button>
        <button
          className="light"
          type="button"
          onClick={() => {
            setSignup(!signup)
            setError('')
          }}
        >
          {signup ? 'Уже есть аккаунт' : 'Создать аккаунт'}
        </button>
      </form>
    </main>
  )
}

function Home() {
  const { data, error, reload } = useData('/stats')
  const loading = !data && !error
  const cards = [
    ['Устройства', data?.devices, '/devices'],
    ['Эталоны', data?.prints, '/devices'],
    ['Мои сравнения', data?.checks, '/history'],
  ]

  return (
    <>
      <small>РАБОЧАЯ ОБЛАСТЬ</small>
      <h1>Обзор</h1>
      <div className="grid" aria-busy={loading} aria-live="polite">
        {cards.map(([label, count, url]) => (
          <Link key={label} to={url} className="panel stat">
            {label} ↗<strong>{count ?? (loading ? '…' : '—')}</strong>
          </Link>
        ))}
      </div>
      {error && (
        <div role="alert">
          <p>Не удалось загрузить статистику. {error}</p>
          <button className="light" onClick={reload}>Повторить</button>
        </div>
      )}
      <section className="panel hero">
        <small>ОКНО НАБЛЮДЕНИЯ / 60 СЕКУНД</small>
        <h2>Сравнение сетевых слепков</h2>
        <p>
          Создайте карточку устройства, сохраните статистику его трафика и
          сравните с ней неизвестный образец.
        </p>
        <Link className="btn" to={data?.prints ? '/compare' : '/devices'}>
          {data?.prints ? 'К идентификации' : 'Открыть реестр'} →
        </Link>
      </section>
    </>
  )
}

function App() {
  const [user, setUser] = useState()
  const [message, setMessage] = useState('')
  useEffect(() => {
    api('/me')
      .then(setUser)
      .catch((e) => {
        setUser(null)
        if (e.message !== 'Войдите в систему') setMessage(e.message)
      })
    function expired() {
      setMessage('Сессия истекла. Войдите снова.')
      setUser(null)
    }
    window.addEventListener('expired', expired)
    return () => window.removeEventListener('expired', expired)
  }, [])
  if (user === undefined) return <main>Загрузка…</main>
  if (!user)
    return (
      <Access
        notice={message}
        onLogin={(u) => {
          location.hash = '/'
          setMessage('')
          setUser(u)
        }}
      />
    )
  return (
    <>
      <header>
        <nav>
          <b>◉ Контур</b>
          <NavLink to="/">Обзор</NavLink>
          <NavLink to="/devices">Устройства</NavLink>
          <NavLink to="/compare">Идентификация</NavLink>
          <NavLink to="/history">История</NavLink>
          <span>
            {user.login}
            {user.admin ? ' · Админ' : ''}
          </span>
          <button
            className="light"
            onClick={async () => {
              try {
                await api('/logout', 'POST')
                setUser(null)
              } catch (e) {
                setMessage(e.message)
              }
            }}
          >
            Выйти
          </button>
        </nav>
      </header>
      <main>
        {message && <p role="alert">{message}</p>}
        <Suspense fallback={<p>Загрузка…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/devices" element={<Registry />} />
            <Route path="/devices/:id" element={<Detail />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/history" element={<History />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Suspense>
      </main>
    </>
  )
}
createRoot(document.getElementById('root')).render(
  <HashRouter>
    <App />
  </HashRouter>,
)
