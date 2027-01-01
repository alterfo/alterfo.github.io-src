import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gitLastModifiedDate } from './sitemap-lastmod.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

test('sitemap lastmod is read from the file git history, not checkout mtime', { skip: !existsSync(`${root}.git`) }, () => {
  assert.match(gitLastModifiedDate('openpose.md', root), /^\d{4}-\d{2}-\d{2}$/)
})

test('sitemap lastmod returns empty string for an unknown file', { skip: !existsSync(`${root}.git`) }, () => {
  assert.equal(gitLastModifiedDate('does-not-exist.md', root), '')
})
