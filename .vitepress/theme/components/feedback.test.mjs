import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFeedbackPayload, FEEDBACK_MESSAGE_LIMIT } from './feedback.js'

test('feedback rejects an invalid email and a short message', () => {
  assert.equal(buildFeedbackPayload({ email: 'nope', message: 'long enough message' }).error, 'invalid_email')
  assert.equal(buildFeedbackPayload({ email: 'a@b.co', message: 'short' }).error, 'message_too_short')
})

test('feedback builds the lead payload with name, topic and source', () => {
  const result = buildFeedbackPayload({
    name: 'Иван',
    email: 'ivan@example.com',
    topic: 'Ошибка',
    message: 'Кнопка не нажимается на телефоне.',
  })
  assert.equal(result.ok, true)
  assert.equal(result.payload.email, 'ivan@example.com')
  assert.equal(result.payload.source, 'site-feedback')
  assert.match(result.payload.message, /^Имя: Иван\nТема: Ошибка\n\n/)
  assert.match(result.payload.message, /Кнопка не нажимается/)
})

test('feedback caps the message at the visible limit', () => {
  const result = buildFeedbackPayload({ email: 'a@b.co', message: 'x'.repeat(FEEDBACK_MESSAGE_LIMIT + 100) })
  assert.equal(result.ok, true)
  assert.equal(result.payload.message.length, FEEDBACK_MESSAGE_LIMIT)
})
