import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ENDPOINT = 'https://api.indexnow.org/indexnow'

export function extractSitemapUrls(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) =>
    match[1].replaceAll('&amp;', '&').trim(),
  )
}

export function groupByHost(urls) {
  const groups = new Map()
  for (const url of new Set(urls)) {
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      continue
    }
    if (!groups.has(parsed.host)) groups.set(parsed.host, [])
    groups.get(parsed.host).push(url)
  }
  return groups
}

export function buildPayload(host, urls, key) {
  return {
    host,
    key,
    keyLocation: `https://${host}/${key}.txt`,
    urlList: urls,
  }
}

export function findIndexNowKey(publicDir = 'public') {
  const file = readdirSync(publicDir).find((name) => /^[0-9a-f]{32}\.txt$/.test(name))
  if (!file) throw new Error(`No IndexNow key file in ${publicDir}`)
  return file.slice(0, -4)
}

async function submit(payload) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) throw new Error(`IndexNow ${payload.host}: HTTP ${response.status}`)
  console.log(`IndexNow ${payload.host}: ${payload.urlList.length} URL, HTTP ${response.status}`)
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const sitemaps = args.filter((arg) => !arg.startsWith('--'))
  const paths = sitemaps.length
    ? sitemaps
    : ['.vitepress/dist/sitemap.xml', '.vitepress/dist-pro/sitemap.xml']
  const key = findIndexNowKey()
  let sent = 0

  for (const path of paths) {
    if (!existsSync(path)) {
      console.log(`skip missing ${path}`)
      continue
    }
    const groups = groupByHost(extractSitemapUrls(readFileSync(path, 'utf8')))
    for (const [host, urls] of groups) {
      const payload = buildPayload(host, urls, key)
      if (dryRun) console.log(`dry-run ${host}: ${urls.length} URL`)
      else await submit(payload)
      sent += 1
    }
  }

  if (!dryRun && sent === 0) throw new Error('IndexNow: no sitemap URLs found')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
