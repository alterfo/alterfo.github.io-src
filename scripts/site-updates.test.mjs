import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAtomFeed, escapeXml, loadSiteUpdates, parseGitLog } from './site-updates.mjs'

test('parseGitLog keeps commit fields and drops merge commits', () => {
  const raw = [
    'aaaa\x1f2026-12-30\x1ffeat: add updates feed',
    'bbbb\x1f2026-12-29\x1fMerge branch "main"',
    'broken line',
  ].join('\n')
  const updates = parseGitLog(raw)
  assert.equal(updates.length, 1)
  assert.equal(updates[0].hash, 'aaaa')
  assert.equal(updates[0].date, '2026-12-30')
  assert.equal(updates[0].title, 'feat: add updates feed')
  assert.match(updates[0].url, /\/commit\/aaaa$/)
})

test('escapeXml handles all XML-sensitive characters', () => {
  assert.equal(escapeXml('<a href="x">Tom & Jerry\'s</a>'), '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&apos;s&lt;/a&gt;')
})

test('buildAtomFeed includes self link, entries and escaped titles', () => {
  const feed = buildAtomFeed({
    siteUrl: 'https://example.test',
    siteName: 'Example',
    updates: [
      { hash: 'abc', date: '2026-12-30', title: 'A & B', url: 'https://github.com/x/y/commit/abc' },
    ],
  })
  assert.match(feed, /<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/)
  assert.match(feed, /<link rel="self" type="application\/atom\+xml" href="https:\/\/example\.test\/updates\.xml"\/>/)
  assert.match(feed, /<title>A &amp; B<\/title>/)
  assert.match(feed, /<updated>2026-12-30T00:00:00Z<\/updated>/)
  assert.match(feed, /https:\/\/github\.com\/x\/y\/commit\/abc/)
})

test('loadSiteUpdates reads the repository log', () => {
  const updates = loadSiteUpdates(3)
  assert.ok(updates.length > 0)
  assert.ok(updates.length <= 3)
  assert.ok(updates.every((entry) => /^[0-9a-f]{40}$/.test(entry.hash)))
  assert.ok(updates.every((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date)))
})
