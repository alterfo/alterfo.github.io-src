import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')

test('Giscus comments use the site repository, General category and pathname mapping', () => {
  const comments = read('.vitepress/theme/components/GiscusComments.vue')
  assert.ok(comments.includes("'alterfo/alterfo.github.io-src'"))
  assert.ok(comments.includes("'MDEwOlJlcG9zaXRvcnkyODU1NTgyNjk='"))
  assert.ok(comments.includes("'General'"))
  assert.ok(comments.includes("'DIC_kwDOEQVF_c4DO5O6'"))
  assert.ok(comments.includes("'pathname'"))
  assert.ok(comments.includes("'ru'"))
  assert.ok(comments.includes('giscus.app/client.js'))
})

test('article layout mounts comments with a fresh key on each page', () => {
  const layout = read('.vitepress/theme/Layout.vue')
  assert.ok(layout.includes('#doc-footer-before'))
  assert.ok(layout.includes('<GiscusComments v-if="isArticle" :key="page.relativePath" />'))
  assert.match(layout, /relativePath\.startsWith\('posts\/'\)/)
})
