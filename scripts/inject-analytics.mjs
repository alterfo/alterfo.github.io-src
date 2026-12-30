import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const SNIPPET = '  <script defer src="/counter.js"></script>\n'

export function injectAnalytics(html) {
  if (html.includes('/counter.js')) return html
  if (!html.includes('</head>')) return html
  return html.replace('</head>', `${SNIPPET}</head>`)
}

export function injectAnalyticsFile(path) {
  if (!existsSync(path)) return false
  const html = readFileSync(path, 'utf8')
  const next = injectAnalytics(html)
  if (next === html) return false
  writeFileSync(path, next)
  return true
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const path of process.argv.slice(2)) injectAnalyticsFile(path)
}
