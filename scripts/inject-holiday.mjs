import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const SNIPPET = [
  '  <link rel="stylesheet" href="/holiday/holiday.css" />',
  '  <script type="module" src="/holiday/holiday.js"></script>',
  '',
].join('\n')

export function injectHoliday(html) {
  if (html.includes('/holiday/holiday.css') && html.includes('/holiday/holiday.js')) return html
  if (!html.includes('</head>')) return html
  return html.replace('</head>', `${SNIPPET}</head>`)
}

export function injectHolidayFile(path) {
  if (!existsSync(path)) return false
  const html = readFileSync(path, 'utf8')
  const next = injectHoliday(html)
  if (next === html) return false
  writeFileSync(path, next)
  return true
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const path of process.argv.slice(2)) injectHolidayFile(path)
}
