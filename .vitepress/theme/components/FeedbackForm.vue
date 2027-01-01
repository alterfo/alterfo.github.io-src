<script setup lang="ts">
import { ref } from 'vue'
import { FEEDBACK_API, FEEDBACK_MESSAGE_LIMIT, buildFeedbackPayload } from './feedback.js'

const name = ref('')
const email = ref('')
const topic = ref('')
const message = ref('')
const website = ref('')
const state = ref<'idle' | 'sending' | 'success' | 'error'>('idle')
const error = ref('')

async function submit() {
  if (website.value) {
    state.value = 'success'
    return
  }
  const built = buildFeedbackPayload({
    name: name.value,
    email: email.value,
    topic: topic.value,
    message: message.value,
  })
  if (!built.ok) {
    error.value = built.error === 'invalid_email'
      ? 'Укажите корректный email.'
      : 'Напишите сообщение хотя бы из 10 символов.'
    state.value = 'error'
    return
  }
  state.value = 'sending'
  error.value = ''
  try {
    const response = await fetch(FEEDBACK_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(built.payload),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    state.value = 'success'
    if (typeof window.__counterTrack === 'function') window.__counterTrack('/funnel/feedback/sent')
  } catch {
    error.value = 'Не удалось отправить. Попробуйте ещё раз или напишите на почту.'
    state.value = 'error'
  }
}

function reset() {
  name.value = ''
  email.value = ''
  topic.value = ''
  message.value = ''
  website.value = ''
  error.value = ''
  state.value = 'idle'
}
</script>

<template>
  <div class="feedback" data-feedback>
    <div v-if="state === 'success'" class="feedback-success" role="status">
      <p>Спасибо. Сообщение отправлено.</p>
      <button type="button" class="feedback-reset" @click="reset">Написать ещё</button>
    </div>

    <form v-else class="feedback-form" novalidate @submit.prevent="submit">
      <div class="feedback-row">
        <label class="feedback-field">
          <span>Имя</span>
          <input v-model="name" type="text" name="name" maxlength="80" autocomplete="name">
        </label>
        <label class="feedback-field">
          <span>Email</span>
          <input
            v-model="email"
            type="email"
            name="email"
            maxlength="254"
            autocomplete="email"
            required
          >
        </label>
      </div>

      <label class="feedback-field">
        <span>Тема</span>
        <input v-model="topic" type="text" name="topic" maxlength="80">
      </label>

      <label class="feedback-field">
        <span>Сообщение</span>
        <textarea
          v-model="message"
          name="message"
          rows="6"
          :maxlength="FEEDBACK_MESSAGE_LIMIT"
          required
        ></textarea>
        <span class="feedback-count">{{ message.length }} / {{ FEEDBACK_MESSAGE_LIMIT }}</span>
      </label>

      <label class="feedback-honeypot" aria-hidden="true">
        Сайт
        <input v-model="website" type="text" tabindex="-1" autocomplete="off">
      </label>

      <div class="feedback-actions">
        <button type="submit" class="feedback-submit" :disabled="state === 'sending'">
          {{ state === 'sending' ? 'Отправляю…' : 'Отправить' }}
        </button>
        <p class="feedback-note">Email нужен только для ответа.</p>
      </div>

      <p v-if="state === 'error'" class="feedback-error" role="alert">{{ error }}</p>
    </form>
  </div>
</template>

<style scoped>
.feedback {
  max-width: 760px;
  margin: 1.5rem 0 2rem;
  padding: clamp(1rem, 3vw, 1.75rem);
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-lg);
  background: var(--ds-surface);
  font-family: var(--ds-font-body);
}

.feedback-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 1rem;
}

.feedback-field {
  display: block;
  color: var(--ds-text);
  font-size: 0.86rem;
}

.feedback-field > span:first-child {
  display: block;
  margin-bottom: 0.35rem;
}

.feedback-field input,
.feedback-field textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
  margin-bottom: 0.9rem;
  padding: 0.62rem 0.75rem;
  border: 1px solid var(--ds-border-strong);
  border-radius: var(--ds-radius);
  background: var(--ds-void);
  color: var(--ds-text);
  font: inherit;
}

.feedback-field input:focus-visible,
.feedback-field textarea:focus-visible,
.feedback-submit:focus-visible,
.feedback-reset:focus-visible {
  outline: 2px solid var(--ds-cyan);
  outline-offset: 2px;
}

.feedback-field textarea {
  resize: vertical;
  min-height: 8.5rem;
}

.feedback-count {
  display: block;
  margin: -0.65rem 0 0.8rem;
  color: var(--ds-text-dim);
  font-size: 0.72rem;
  text-align: right;
}

.feedback-actions {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
}

.feedback-submit,
.feedback-reset {
  padding: 0.65rem 1rem;
  border: 0;
  border-radius: var(--ds-radius);
  background: var(--ds-cyan);
  color: var(--ds-void);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.feedback-submit:hover:not(:disabled),
.feedback-reset:hover {
  filter: brightness(1.12);
}

.feedback-submit:disabled {
  cursor: wait;
  opacity: 0.65;
}

.feedback-note {
  margin: 0;
  color: var(--ds-text-dim);
  font-size: 0.8rem;
}

.feedback-error {
  margin: 0.75rem 0 0;
  color: var(--ds-danger);
  font-size: 0.86rem;
}

.feedback-success p {
  margin: 0 0 1rem;
  color: var(--ds-text);
}

.feedback-honeypot {
  position: absolute;
  left: -100vw;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

@media (max-width: 560px) {
  .feedback-row {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
