import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('Обзор доступен до ответа статистики и позволяет повторить запрос', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.getByText('Создать аккаунт').click()
  await page.getByLabel('Логин').fill('lab_' + Date.now())
  await page.getByLabel('Пароль').fill(randomUUID())
  let pending
  await page.route(
    '**/api/stats',
    (route) => {
      pending = route
    },
    { times: 1 },
  )
  await page.getByText('Зарегистрироваться').click()
  await expect(page.locator('.hero h2')).toBeVisible()
  await expect(page.locator('.stat strong').first()).toHaveText('…')
  await expect.poll(() => Boolean(pending)).toBe(true)
  await pending.fulfill({ status: 503, json: { detail: 'Ошибка' } })
  await page.getByText('Повторить').click()
  await expect(page.locator('.stat strong').first()).toHaveText('0')
  // Проверяем отсутствие горизонтальной прокрутки
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))

  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth)
  await page.getByText('Выйти').click()
  await expect(page.getByText('Вход в систему')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Вход в систему')).toBeVisible()
  await expect(page.locator('.hero')).toHaveCount(0)
})
