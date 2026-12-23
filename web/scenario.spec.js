import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('Регистрация, эталон, сравнение и отчёт', async ({ page }) => {
  await page.goto('/')
  const click = (text) => page.getByText(text, { exact: true }).click()
  await click('Создать аккаунт')
  await page.getByLabel('Логин').fill('test_' + Date.now())
  await page.getByLabel('Пароль').fill(randomUUID())
  await click('Зарегистрироваться')
  await click('Устройства')
  await page.getByLabel('Название').fill('Камера 01')
  await page.getByLabel('Тип устройства').fill('Камера')
  await click('Добавить устройство')
  await page.getByLabel('Импорт JSON').setInputFiles('../examples/camera.json')
  await expect(page.getByLabel('Входящие пакеты')).toHaveValue('120')
  await click('Добавить эталон')
  await expect(page.getByText(/Эталон №/)).toBeVisible()
  await click('Идентификация')

  await expect(
    page.getByRole('heading', {
      name: 'Неизвестный образец',
      exact: true,
    }),
  ).toBeVisible()

  await page.getByLabel('Импорт JSON').setInputFiles('../examples/unknown.json')

  await expect(page.getByLabel('Входящие пакеты')).toHaveValue('126')
  await click('Сравнить с эталонами')
  await expect(page.locator('.result b')).toContainText('Камера 01')
  await expect(page.locator('.result strong')).toHaveText('96.78%')
  await page.getByLabel('Входящие пакеты').fill('140')
  await expect(page.locator('.result')).toHaveCount(0)
  await click('История')
  await expect(page.locator('article')).toBeVisible()
  await expect(async () => {
    await click('Обновить')
    await expect(page.locator('article')).toContainText(
      'Единственный кандидат — Камера 01',
      { timeout: 1000 },
    )
  }).toPass({ timeout: 8000 })
  await click('Выйти')
  await expect(page.getByText('Вход в систему')).toBeVisible()
})
