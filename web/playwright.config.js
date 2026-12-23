import { existsSync } from 'node:fs'

const yandexPath =
  'C:\\Program Files\\Yandex\\YandexBrowser\\Application\\browser.exe'

const browserPath =
  process.env.CHROMIUM_PATH || (existsSync(yandexPath) ? yandexPath : undefined)

export default {
  workers: 1,
  use: {
    baseURL: 'http://localhost:5173',
    launchOptions: {
      executablePath: browserPath,
    },
  },
}
