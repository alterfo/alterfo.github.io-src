import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { buildPayload, extractSitemapUrls, findIndexNowKey, groupByHost } from './indexnow.mjs'

test('extractSitemapUrls reads decoded loc values', () => {
  const xml = '<urlset><url><loc>https://alterfo.ru/a?x=1&amp;y=2</loc></url>'
    + '<url><loc> https://alterfo.ru/b </loc></url></urlset>'
  assert.deepEqual(extractSitemapUrls(xml), ['https://alterfo.ru/a?x=1&y=2', 'https://alterfo.ru/b'])
})

test('groupByHost deduplicates and drops malformed URLs', () => {
  const groups = groupByHost([
    'https://alterfo.ru/a',
    'https://alterfo.ru/a',
    'https://oleg-sidorkin.ru/x',
    'not a url',
  ])
  assert.deepEqual([...groups.keys()], ['alterfo.ru', 'oleg-sidorkin.ru'])
  assert.equal(groups.get('alterfo.ru').length, 1)
})

test('buildPayload points the engine at the hosted key file', () => {
  const payload = buildPayload('alterfo.ru', ['https://alterfo.ru/a'], 'abc')
  assert.equal(payload.host, 'alterfo.ru')
  assert.equal(payload.keyLocation, 'https://alterfo.ru/abc.txt')
  assert.equal(payload.key, 'abc')
})

test('findIndexNowKey finds the public 32-hex verification file', () => {
  const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
  const key = findIndexNowKey(publicDir)
  assert.match(key, /^[0-9a-f]{32}$/)
})
