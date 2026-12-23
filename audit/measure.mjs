import { chromium } from 'playwright-core'
import lighthouse from 'lighthouse'
import { randomUUID } from 'node:crypto'
import { createServer, connect } from 'node:net'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { once } from 'node:events'

// Браузер обращается к тому же адресу, который разрешён политикой Origin.
const url = 'http://localhost:5173/'
const relay = createServer(client => {
  const web = connect(80, 'web')
  web.on('error', () => client.destroy())
  client.on('error', () => web.destroy())
  client.pipe(web).pipe(client)
})
if (!process.env.LOCAL_RUN) {
  relay.listen(5173, '127.0.0.1')
  await once(relay, 'listening')
}

const output = process.env.LOCAL_RUN ? './results' : '/results'
const examples = process.env.LOCAL_RUN ? '../examples' : '/examples'
const scores = []
let context
try {
  await mkdir(output, {recursive:true})
  context = await chromium.launchPersistentContext('', {
    executablePath: process.env.AUDIT_CHROME || undefined,
    args: ['--remote-debugging-port=9222']
  })
  const post = async (path, data) => {
    const response = await context.request.post(url + 'api/' + path, {
      data, headers: {'Origin':url.slice(0,-1), 'X-Requested-With':'iot'}
    })
    if (!response.ok()) throw Error(path + ' HTTP ' + response.status())
    if (response.status() !== 204) return response.json()
  }
  const credentials = {login:'audit_' + Date.now(), password:randomUUID()}
  await post('register', credentials)
  await post('login', credentials)
  try {
    const sample = async name => JSON.parse(await readFile(examples+'/'+name+'.json', 'utf8'))
    for (const [name,kind] of [['camera','Камера'],['sensor','Датчик']]) {
      const device = await post('devices', {name,kind})
      await post('prints', {device_id:device.id, metrics:await sample(name)})
    }
    await post('checks', await sample('unknown'))
    const page = context.pages()[0] || await context.newPage()
    await page.goto(url)
    await page.locator('.hero h2').waitFor()
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.stat strong'), x => x.textContent).join(',') === '2,2,1')
    for (let i=1;i<=3;i++) {
      const {lhr, report} = await lighthouse(url,{
        port:9222, output:'html', onlyCategories:['performance'],
        disableStorageReset:true, logLevel:'error'
      })
      const rows = lhr.audits['network-requests'].details.items
      for (const path of ['me','stats']) {
        if (!rows.some(r=>r.url===url+'api/'+path && r.statusCode===200))
          throw Error('Замер отклонён. Не подтверждён ответ 200 для /api/'+path)
      }
      const score = Math.round(lhr.categories.performance.score*100)
      const lcp = lhr.audits['largest-contentful-paint'].displayValue
      scores.push(score)
      await writeFile(output+'/overview-'+i+'.html',report)
      console.log('Mobile',i,'Performance',score,'LCP',lcp)
    }
    const median = [...scores].sort((a,b)=>a-b)[1]
    console.log('Median:',median,'/ 100', median>=80?'PASS':'BELOW 80')
    await writeFile(output+'/summary.json', JSON.stringify({scores,median},null,2))
  } finally { await post('logout',{}) }
} finally {
  await context?.close()
  if (relay.listening) relay.close()
}
