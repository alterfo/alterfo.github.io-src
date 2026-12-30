import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { flakeCount, isHolidaySeason, parseColor } from '../../../public/holiday/holiday.js'
import { injectHoliday } from '../../../scripts/inject-holiday.mjs'
import { SITE_HEAD } from '../../seo.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')

test('holiday layer runs from 15 December through 15 January only', () => {
  assert.equal(isHolidaySeason(new Date(2026, 11, 14, 23, 59)), false)
  assert.equal(isHolidaySeason(new Date(2026, 11, 15, 0, 0)), true)
  assert.equal(isHolidaySeason(new Date(2026, 11, 31, 12, 0)), true)
  assert.equal(isHolidaySeason(new Date(2027, 0, 1, 0, 0)), true)
  assert.equal(isHolidaySeason(new Date(2027, 0, 15, 23, 59)), true)
  assert.equal(isHolidaySeason(new Date(2027, 0, 16, 0, 0)), false)
  assert.equal(isHolidaySeason(new Date(2027, 6, 4, 12, 0)), false)
})

test('snow count stays within the small-screen and desktop bounds', () => {
  assert.equal(flakeCount(0, 800), 0)
  assert.equal(flakeCount(390, 844), 14)
  assert.equal(flakeCount(1440, 900), 54)
  assert.equal(flakeCount(5120, 2880), 64)
})

test('parseColor reads the design-system hex and computed rgb forms', () => {
  assert.deepEqual(parseColor('#eef3f8'), { r: 238, g: 243, b: 248 })
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255 })
  assert.deepEqual(parseColor('rgb(238, 243, 248)'), { r: 238, g: 243, b: 248 })
  assert.equal(parseColor('not-a-color'), null)
})

test('holiday token fallbacks duplicate the design-system values', () => {
  const vars = read('.vitepress/theme/styles/vars.css')
  const holiday = read('public/holiday/holiday.css')
  for (const name of ['gold', 'ice', 'pine', 'berry', 'snow']) {
    const token = vars.match(new RegExp(`--ds-holiday-${name}:\\s*(#[0-9a-f]{6})`, 'i'))
    assert.ok(token, `--ds-holiday-${name} exists in vars.css`)
    assert.ok(holiday.includes(`--ds-holiday-${name}, ${token[1]})`), `${name} fallback matches vars.css`)
  }
})

test('both VitePress sites load the shared holiday layer', () => {
  const head = JSON.stringify(SITE_HEAD)
  assert.ok(head.includes('/holiday/holiday.css'))
  assert.ok(head.includes('/holiday/holiday.js'))
  const js = read('public/holiday/holiday.js')
  assert.ok(js.includes('prefers-reduced-motion: reduce'))
  assert.ok(js.includes('visibilitychange'))
  const css = read('public/holiday/holiday.css')
  assert.ok(css.includes('prefers-reduced-motion: reduce'))
  assert.ok(css.includes('forced-colors: active'))
})

test('standalone sub-apps include the same holiday assets', () => {
  for (const path of ['ar-engine/web/index.html', 'public/audit/index.html']) {
    const html = read(path)
    assert.ok(html.includes('/holiday/holiday.css'), `${path} loads holiday.css`)
    assert.ok(html.includes('/holiday/holiday.js'), `${path} loads holiday.js`)
  }
})

test('post-build injection is idempotent and needs a head element', () => {
  const source = '<html><head><title>Game</title></head><body></body></html>'
  const once = injectHoliday(source)
  assert.equal(once.match(/holiday\/holiday\.js/g).length, 1)
  assert.equal(injectHoliday(once), once)
  assert.equal(injectHoliday('<p>fragment</p>'), '<p>fragment</p>')
})
