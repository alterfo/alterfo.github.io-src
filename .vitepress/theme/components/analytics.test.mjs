import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SITE_HEAD } from '../../seo.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')

test('SITE_HEAD loads the counter loader', () => {
  const script = SITE_HEAD.find(([tag, attrs]) => tag === 'script' && attrs.src === '/counter.js')
  assert.ok(script)
})

test('counter loader only runs on production hosts and carries the public UUID', () => {
  const loader = read('public/counter.js')
  assert.match(loader, /location\.hostname/)
  assert.ok(loader.includes("'alterfo.ru'"))
  assert.ok(loader.includes("'oleg-sidorkin.ru'"))
  assert.ok(!loader.includes("'localhost'"))
  assert.ok(loader.includes("'b292b0a3-43f3-49c9-90ba-db813d31d8e2'"))
  assert.ok(loader.includes("'https://cdn.counter.dev/script.js'"))
})

test('counter loader skips automated browsers such as the post-deploy smoke test', () => {
  const loader = read('public/counter.js')
  assert.ok(loader.includes('navigator.webdriver'))
  assert.ok(loader.includes("includes('HeadlessChrome')"))
})

test('static sub-apps load the counter loader directly', () => {
  for (const path of ['ar-engine/web/index.html', 'public/audit/index.html']) {
    assert.ok(read(path).includes('/counter.js'), path)
  }
})

test('audit funnel emits offer, cta and lead events through the typed loader', () => {
  const loader = read('public/counter.js')
  const audit = read('public/audit/app.js')
  assert.ok(loader.includes('window.__counterTrack'))
  assert.ok(loader.includes('/funnel/'))
  for (const step of ['offer', 'cta', 'lead']) {
    assert.ok(audit.includes(`trackFunnel('${step}')`), step)
  }
  assert.match(audit, /var bookBtn = document\.getElementById\('bookBtn'\);\s*\n\s*if \(bookBtn\)/)
})
