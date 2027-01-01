import test from 'node:test'
import assert from 'node:assert/strict'
import { parseEventStream, sumCounts, summarizeCounter } from './counter-report.mjs'

test('parseEventStream reads data lines and skips malformed JSON', () => {
  const events = parseEventStream('data: {"type":"archive","payload":{}}\n\ndata: nope\n\ndata: {"type":"dump","payload":{}}\n')
  assert.deepEqual(events.map((event) => event.type), ['archive', 'dump'])
})

test('sumCounts handles empty and numeric maps', () => {
  assert.equal(sumCounts(undefined), 0)
  assert.equal(sumCounts({ a: 2, b: '3' }), 5)
})

test('summarizeCounter groups day, yesterday, seven-day traffic and funnel events', () => {
  const events = [
    { type: 'archive', payload: { '-7:-2': { 'alterfo.ru': { page: { '/': 5, '/piano': 3 } } } } },
    {
      type: 'dump',
      payload: {
        sites: {
          'alterfo.ru': {
            visits: {
              day: { page: { '/': 2, '/funnel/audit/offer': 1 }, ref: { 'news.ycombinator.com': 3 } },
              yesterday: {
                page: { '/piano': 4, '/funnel/audit/lead': 2, '/funnel/feedback/sent': 1 },
                ref: { 'away.vk.ru': 1 },
              },
            },
          },
          'oleg-sidorkin.ru:5215': { visits: { day: { page: { '/': 999 } } } },
        },
      },
    },
  ]
  const rows = summarizeCounter(events)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].site, 'alterfo.ru')
  assert.equal(rows[0].today.pageviews, 3)
  assert.deepEqual(rows[0].today.funnel, { '/funnel/audit/offer': 1 })
  assert.deepEqual(rows[0].today.topPages[0], ['/', 2])
  assert.deepEqual(rows[0].today.referrers, { 'news.ycombinator.com': 3 })
  assert.equal(rows[0].yesterday.pageviews, 7)
  assert.deepEqual(rows[0].yesterday.topPages[0], ['/piano', 4])
  assert.deepEqual(rows[0].yesterday.referrers, { 'away.vk.ru': 1 })
  assert.deepEqual(rows[0].yesterday.funnel, { '/funnel/audit/lead': 2, '/funnel/feedback/sent': 1 })
  assert.equal(rows[0].sevenDayPageviews, 15)
})
