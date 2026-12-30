import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  SITE_URL,
  EXTRA_URLS,
  SITE_HEAD,
  THEME_COLOR,
  canonicalPath,
  canonicalFor,
  jsonLdFor,
  jsonLdScript,
  sitemapPriority,
  TOOL_CATEGORY,
  shouldPreloadLink,
} from './seo.js'
import { ALBUMS } from './theme/components/music.js'

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))

test('canonicalPath: root index collapses to /', () => {
  assert.equal(canonicalPath('index.md'), '/')
})

test('canonicalPath: nested index keeps its trailing slash', () => {
  assert.equal(canonicalPath('blog/index.md'), '/blog/')
})

test('canonicalPath: top-level page', () => {
  assert.equal(canonicalPath('idef0.md'), '/idef0')
})

test('canonicalPath: dated post', () => {
  assert.equal(canonicalPath('posts/2020-09-03-foo.md'), '/posts/2020-09-03-foo')
})

test('canonicalPath: projects page', () => {
  assert.equal(canonicalPath('projects/ar-engine.md'), '/projects/ar-engine')
})

test('canonicalFor prefixes SITE_URL', () => {
  assert.equal(canonicalFor('index.md'), SITE_URL + '/')
  assert.equal(canonicalFor('blog/index.md'), SITE_URL + '/blog/')
})

test('jsonLdFor: home → Person with top-level @context', () => {
  const ld = jsonLdFor('index.md', 'Alterfo', 'd', SITE_URL + '/')
  assert.equal(ld['@type'], 'Person')
  assert.equal(ld['@context'], 'https://schema.org')
})

test('jsonLdFor: tool page → SoftwareApplication with matching category', () => {
  const ld = jsonLdFor('piano.md', 'Piano', 'd', SITE_URL + '/piano')
  assert.equal(ld['@type'], 'SoftwareApplication')
  assert.equal(ld.applicationCategory, TOOL_CATEGORY['piano.md'])
  assert.equal(ld.author['@type'], 'Person')
  assert.equal(ld.offers.price, '0')
})

test('jsonLdFor: decision-journal is a registered tool page (SoftwareApplication)', () => {
  const ld = jsonLdFor('decision-journal.md', 'Журнал решений', 'd', SITE_URL + '/decision-journal')
  assert.equal(ld['@type'], 'SoftwareApplication')
  assert.equal(ld.applicationCategory, TOOL_CATEGORY['decision-journal.md'])
  assert.equal(sitemapPriority('decision-journal.md'), '0.8')
})

test('jsonLdFor: dated post → BlogPosting with datePublished', () => {
  const ld = jsonLdFor('posts/2021-01-15-foo.md', 'T', 'd', 'u')
  assert.equal(ld['@type'], 'BlogPosting')
  assert.equal(ld.datePublished, '2021-01-15')
  assert.equal(ld.headline, 'T')
  assert.equal(ld.description, 'd')
  assert.equal(ld.url, 'u')
  assert.equal(ld.inLanguage, 'ru-RU')
  assert.equal(ld.author['@type'], 'Person')
})

test('jsonLdFor: undated post omits datePublished (no undefined field)', () => {
  const ld = jsonLdFor('posts/foo.md', 'T', 'd', 'u')
  assert.equal(ld['@type'], 'BlogPosting')
  assert.ok(!('datePublished' in ld))
})

test('jsonLdFor: case-study / unknown page → null (no structured data)', () => {
  assert.equal(jsonLdFor('projects/ar-engine.md', 'T', 'd', 'u'), null)
  assert.equal(jsonLdFor('blog/index.md', 'T', 'd', 'u'), null)
})

test('jsonLdScript escapes <, >, & so a title cannot break out of the script element', () => {
  const out = jsonLdScript({ headline: 'A </script><b> & B' })
  assert.ok(!out.includes('<'), 'no raw <')
  assert.ok(!out.includes('>'), 'no raw >')
  assert.ok(!out.includes('&'), 'no raw &')
  assert.ok(!/<\/script>/i.test(out), 'no </script> sequence')
  // still valid JSON that round-trips to the original data
  assert.deepEqual(JSON.parse(out), { headline: 'A </script><b> & B' })
})

test('jsonLdFor: music.md → MusicGroup with albums and sameAs', () => {
  const ld = jsonLdFor('music.md', 'Музыка', 'd', 'https://alterfo.github.io/music')
  assert.equal(ld['@type'], 'MusicGroup')
  assert.equal(ld['@context'], 'https://schema.org')
  assert.equal(ld.name, 'Alterfo')
  assert.equal(ld.url, 'https://alterfo.github.io/music')
  assert.ok(Array.isArray(ld.sameAs) && ld.sameAs.length > 0, 'sameAs contains artist link')
  assert.ok(ld.sameAs[0].includes('yandex'), 'sameAs points to Yandex Music')
  assert.equal(ld.album.length, ALBUMS.length, 'album count matches ALBUMS data source')
  assert.equal(ld.album[0]['@type'], 'MusicAlbum')
  assert.equal(ld.album[0].name, 'Impressions')
  assert.equal(ld.album[0].datePublished, '2025')
  assert.equal(ld.album[1].name, 'Механика близости')
  assert.equal(ld.album[1].datePublished, '2026')
})

test('casual-games.md is a registered tool page (GameApplication)', () => {
  assert.equal(TOOL_CATEGORY['casual-games.md'], 'GameApplication')
  assert.equal(sitemapPriority('casual-games.md'), '0.8')
  const ld = jsonLdFor('casual-games.md', 'Пазлы', 'd', SITE_URL + '/casual-games')
  assert.equal(ld['@type'], 'SoftwareApplication')
  assert.equal(ld.applicationCategory, 'GameApplication')
})

test('music.md is not in TOOL_CATEGORY — it is a content page, not SoftwareApplication', () => {
  assert.ok(!('music.md' in TOOL_CATEGORY), 'music.md must not be in TOOL_CATEGORY')
})

test('sitemapPriority: tiers per page type', () => {
  assert.equal(sitemapPriority('index.md'), '1.0')
  assert.equal(sitemapPriority('idef0.md'), '0.8')
  assert.equal(sitemapPriority('piano.md'), '0.8') // regression: was 0.6 before fix
  assert.equal(sitemapPriority('openpose.md'), '0.8') // regression: was 0.6 before fix
  assert.equal(sitemapPriority('music.md'), '0.8')
  assert.equal(sitemapPriority('projects/ar-engine.md'), '0.7')
  assert.equal(sitemapPriority('posts/2020-01-01-x.md'), '0.6')
})

test('sitemapPriority: a page merely prefixed with a tool name is not a tool', () => {
  // the old /^(idef0|planner|journal)/ regex would have matched 'journalists.md'
  assert.equal(sitemapPriority('journalists.md'), '0.6')
})

test('EXTRA_URLS: static sub-apps (/ar/) are in the sitemap URL set', () => {
  assert.ok(EXTRA_URLS.includes('/ar/'), '/ar/ present')
  // /vacuum-rogues/ is intentionally absent until the game is deployed (no 404 in sitemap)
  assert.ok(!EXTRA_URLS.includes('/vacuum-rogues/'), '/vacuum-rogues/ not advertised yet')
  // every EXTRA_URL is an absolute-path subpath with a trailing slash (served from dist/<subpath>/)
  for (const u of EXTRA_URLS) {
    assert.match(u, /^\/[\w-]+\/$/, `${u} is a /subpath/ form`)
  }
})

test('sitemap <loc> matches the page canonical for every page type (no drift)', () => {
  for (const rel of ['index.md', 'blog/index.md', 'idef0.md', 'projects/ar-engine.md', 'posts/2020-01-01-x.md']) {
    assert.equal(canonicalFor(rel), SITE_URL + canonicalPath(rel))
  }
})

test('SITE_HEAD: declares an SVG favicon, a PNG fallback, an apple-touch-icon and theme-color', () => {
  const find = (tag, attrMatch) => SITE_HEAD.find(([t, a]) => t === tag && Object.entries(attrMatch).every(([k, v]) => a[k] === v))

  const svgIcon = find('link', { rel: 'icon', type: 'image/svg+xml' })
  assert.ok(svgIcon, 'SVG favicon link present')
  assert.equal(svgIcon[1].href, '/home-wheel.svg')

  const pngIcon = find('link', { rel: 'icon', type: 'image/png' })
  assert.ok(pngIcon, 'PNG favicon fallback present')
  assert.equal(pngIcon[1].href, '/favicon.png')

  const appleIcon = find('link', { rel: 'apple-touch-icon' })
  assert.ok(appleIcon, 'apple-touch-icon present')
  assert.equal(appleIcon[1].href, '/apple-touch-icon.png')
  assert.equal(appleIcon[1].sizes, '180x180')

  const themeColor = find('meta', { name: 'theme-color' })
  assert.ok(themeColor, 'theme-color meta present')
  assert.equal(themeColor[1].content, THEME_COLOR)

  const updatesFeed = find('link', { rel: 'alternate', type: 'application/atom+xml' })
  assert.ok(updatesFeed, 'Atom feed link present')
  assert.equal(updatesFeed[1].href, `${SITE_URL}/updates.xml`)
})

test('THEME_COLOR is a valid #rrggbb hex (mirrors --ds-void in vars.css)', () => {
  assert.match(THEME_COLOR, /^#[0-9a-f]{6}$/)
})

test('shouldPreloadLink: a lazy app-root chunk stays eager only on its own page', () => {
  assert.equal(shouldPreloadLink('assets/chunks/Journal.B6-X7JVB.js', 'journal.md'), true)
  assert.equal(shouldPreloadLink('assets/chunks/Journal.B6-X7JVB.js', 'index.md'), false)
  assert.equal(shouldPreloadLink('assets/chunks/Journal.B6-X7JVB.js', 'piano.md'), false)
})

test('shouldPreloadLink: WebGPUParticles has no dedicated page, never eager', () => {
  assert.equal(shouldPreloadLink('assets/chunks/WebGPUParticles.DOdB0UkM.js', 'index.md'), false)
  assert.equal(shouldPreloadLink('assets/chunks/WebGPUParticles.DOdB0UkM.js', 'journal.md'), false)
})

test('shouldPreloadLink: non-lazy-chunk links (vendor/runtime/page chunks) stay eager everywhere', () => {
  assert.equal(shouldPreloadLink('assets/chunks/runtime-core.esm-bundler.BcSW7cUG.js', 'index.md'), true)
  assert.equal(shouldPreloadLink('assets/index.md.D5ONd-4T.lean.js', 'index.md'), true)
})

test('shouldPreloadLink: each tool app root chunk stays eager only on its own page', () => {
  const cases = [
    ['IDEF0Editor', 'idef0.md'],
    ['OpenPoseEditor', 'openpose.md'],
    ['PlannerEditor', 'planner.md'],
    ['DecisionJournal', 'decision-journal.md'],
    ['FinanceApp', 'finance.md'],
    ['CasualGames', 'casual-games.md'],
  ]
  for (const [chunk, page] of cases) {
    assert.equal(shouldPreloadLink(`assets/chunks/${chunk}.hash.js`, page), true, `${chunk} eager on ${page}`)
    assert.equal(shouldPreloadLink(`assets/chunks/${chunk}.hash.js`, 'index.md'), false, `${chunk} demoted on index.md`)
  }
})

test('SITE_HEAD local asset hrefs resolve to files actually vendored under public/', () => {
  for (const [tag, attrs] of SITE_HEAD) {
    if (tag !== 'link' || !attrs.href || attrs.rel === 'alternate') continue
    assert.ok(!/^https?:\/\//.test(attrs.href), `${attrs.href} must be a local path, not a remote URL`)
    assert.ok(existsSync(publicDir + attrs.href.replace(/^\//, '')), `${attrs.href} must exist under public/`)
  }
})
