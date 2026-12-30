import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const COMMIT_URL = 'https://github.com/alterfo/alterfo.github.io-src/commit/'

export function parseGitLog(raw) {
  return raw
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, date, title] = line.split('\x1f')
      if (!hash || !date || !title) return null
      if (/^Merge (branch|pull request)/i.test(title)) return null
      return { hash, date, title, url: COMMIT_URL + hash }
    })
    .filter(Boolean)
}

export function loadSiteUpdates(limit = 120) {
  const args = [
    'log',
    '-n',
    String(limit),
    '--date=short',
    '--pretty=format:%H%x1f%ad%x1f%s',
  ]
  try {
    const raw = execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
    return parseGitLog(raw)
  } catch {
    return []
  }
}

export function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

export function buildAtomFeed({ siteUrl, siteName, updates }) {
  const updated = updates[0]?.date ? `${updates[0].date}T00:00:00Z` : new Date().toISOString()
  const entries = updates.map((update) => [
    '  <entry>',
    `    <title>${escapeXml(update.title)}</title>`,
    `    <link rel="alternate" href="${escapeXml(update.url)}"/>`,
    `    <id>${escapeXml(update.url)}</id>`,
    `    <updated>${update.date}T00:00:00Z</updated>`,
    `    <summary>${escapeXml(update.title)}</summary>`,
    '  </entry>',
  ].join('\n')).join('\n')

  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="ru">',
    `  <title>Обновления — ${escapeXml(siteName)}</title>`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(siteUrl)}/updates"/>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(siteUrl)}/updates.xml"/>`,
    `  <id>${escapeXml(siteUrl)}/updates.xml</id>`,
    `  <updated>${updated}</updated>`,
    entries,
    '</feed>',
    '',
  ].join('\n')
}
