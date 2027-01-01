export const FEEDBACK_API = 'https://d5ddkcpsmc9uets0n8s8.kocrdvxt.apigw.yandexcloud.net/lead'
export const FEEDBACK_MESSAGE_LIMIT = 800

export function buildFeedbackPayload({ name = '', email = '', topic = '', message = '' }) {
  const cleanEmail = String(email).trim().slice(0, 254)
  const cleanMessage = String(message).trim().slice(0, FEEDBACK_MESSAGE_LIMIT)
  const cleanName = String(name).trim().slice(0, 80)
  const cleanTopic = String(topic).trim().slice(0, 80)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'invalid_email' }
  }
  if (cleanMessage.length < 10) {
    return { ok: false, error: 'message_too_short' }
  }
  const head = [cleanName && `Имя: ${cleanName}`, cleanTopic && `Тема: ${cleanTopic}`]
    .filter(Boolean)
    .join('\n')
  return {
    ok: true,
    payload: {
      email: cleanEmail,
      message: (head ? `${head}\n\n` : '') + cleanMessage,
      source: 'site-feedback',
    },
  }
}
