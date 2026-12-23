import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('Невалидный файл не оставляет в форме предыдущий образец', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByText('Создать аккаунт').click()
  await page.getByLabel('Логин').fill('file_' + Date.now())
  await page.getByLabel('Пароль').fill(randomUUID())
  await page.getByText('Зарегистрироваться').click()
  await page.getByText('Идентификация', { exact: true }).click()
  const file = page.getByLabel('Импорт JSON')
  await file.setInputFiles('../examples/unknown.json')
  const incoming = page.getByLabel('Входящие пакеты')
  await expect(incoming).toHaveValue('126')
  await file.setInputFiles({
    name: 'empty.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(incoming).toHaveValue('')
})
