import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function readCounterEnv(path = join(homedir(), '.config', 'mira', 'counter.env')) {
  return Object.fromEntries(
    readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const index = line.indexOf('=')
        return [line.slice(0, index), line.slice(index + 1)]
      }),
  )
}

export function parseEventStream(text) {
  return text
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => {
      try {
        return JSON.parse(line.slice(6))
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

export function sumCounts(counts) {
  return Object.values(counts || {}).reduce((total, count) => total + Number(count || 0), 0)
}

export function summarizeCounter(events) {
  const dump = events.filter((event) => event.type === 'dump').at(-1)?.payload
  const archive = events.filter((event) => event.type === 'archive').at(-1)?.payload?.['-7:-2'] || {}
  const rows = []
  for (const [site, data] of Object.entries(dump?.sites || {})) {
    if (site.includes(':')) continue
    const today = data.visits?.day || {}
    const yesterday = data.visits?.yesterday || {}
    const week = sumCounts(archive[site]?.page) + sumCounts(yesterday.page)
    const funnel = (counts) => Object.fromEntries(
      Object.entries(counts || {}).filter(([path]) => path.startsWith('/funnel/audit/')),
    )
    const topPages = (counts) => Object.entries(counts || {}).sort((a, b) => b[1] - a[1]).slice(0, 8)
    rows.push({
      site,
      today: {
        pageviews: sumCounts(today.page),
        topPages: topPages(today.page),
        referrers: today.ref || {},
        funnel: funnel(today.page),
      },
      yesterday: {
        pageviews: sumCounts(yesterday.page),
        topPages: topPages(yesterday.page),
        referrers: yesterday.ref || {},
        funnel: funnel(yesterday.page),
      },
      sevenDayPageviews: week,
    })
  }
  return rows
}

async function readDump(env) {
  const login = await fetch('https://counter.dev/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ user: env.COUNTER_USER, password: env.COUNTER_PASSWORD }),
  })
  if (!login.ok) throw new Error(`counter.dev login: ${login.status}`)
  const cookie = (login.headers.getSetCookie?.() || []).map((part) => part.split(';')[0]).join('; ')
  const response = await fetch('https://counter.dev/dump?utcoffset=3', { headers: { Cookie: cookie } })
  if (!response.ok) throw new Error(`counter.dev dump: ${response.status}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  while (text.length < 500000) {
    const { value, done } = await reader.read()
    if (done) break
    text += decoder.decode(value, { stream: true })
    const dumpLine = text.split('\n').find((line) => line.startsWith('data: ') && line.includes('"type":"dump"'))
    if (dumpLine?.trimEnd().endsWith('}')) break
  }
  await reader.cancel()
  return parseEventStream(text)
}

async function main() {
  const json = process.argv.includes('--json')
  const rows = summarizeCounter(await readDump(readCounterEnv()))
  if (json) {
    console.log(JSON.stringify(rows, null, 2))
    return
  }
  for (const row of rows) {
    console.log(`${row.site}: вчера ${row.yesterday.pageviews}, сегодня ${row.today.pageviews}, 7 дней ${row.sevenDayPageviews}`)
    console.log(`  сегодня: ${row.today.topPages.map(([page, count]) => `${page} ${count}`).join(', ') || 'нет'}`)
    console.log(`  источники сегодня: ${JSON.stringify(row.today.referrers)}`)
    console.log(`  топ: ${row.yesterday.topPages.map(([page, count]) => `${page} ${count}`).join(', ') || 'нет'}`)
    console.log(`  источники: ${JSON.stringify(row.yesterday.referrers)}`)
    console.log(`  воронка: ${JSON.stringify(row.yesterday.funnel)}`)
  }
}

if (process.argv[1]?.endsWith('counter-report.mjs')) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
