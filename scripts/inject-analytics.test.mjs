import test from 'node:test'
import assert from 'node:assert/strict'
import { injectAnalytics } from './inject-analytics.mjs'

test('injectAnalytics adds one counter.js tag and is idempotent', () => {
  const source = '<html><head><title>Game</title></head><body></body></html>'
  const once = injectAnalytics(source)
  assert.equal(once.match(/\/counter\.js/g).length, 1)
  assert.equal(injectAnalytics(once), once)
  assert.equal(injectAnalytics('<p>fragment</p>'), '<p>fragment</p>')
})
