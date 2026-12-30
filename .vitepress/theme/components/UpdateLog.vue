<script setup lang="ts">
interface SiteUpdate {
  hash: string
  date: string
  title: string
  url: string
}

defineProps<{ updates: SiteUpdate[] }>()

function formatDate(value: string) {
  return new Date(value + 'T12:00:00Z').toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
</script>

<template>
  <ol class="update-log">
    <li v-for="update in updates" :id="update.hash" :key="update.hash" class="update-item">
      <time class="update-date" :datetime="update.date">{{ formatDate(update.date) }}</time>
      <div class="update-body">
        <p class="update-title">{{ update.title }}</p>
        <a
          class="update-commit"
          :href="update.url"
          :aria-label="`Коммит ${update.hash.slice(0, 7)}`"
          target="_blank"
          rel="noreferrer"
        >{{ update.hash.slice(0, 7) }}</a>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.update-log {
  list-style: none;
  max-width: 760px;
  margin: 1.5rem 0 0;
  padding: 0;
}

.update-item {
  display: grid;
  grid-template-columns: 9rem minmax(0, 1fr);
  gap: 1rem;
  padding: 1rem 0;
  border-bottom: 1px solid var(--ds-border);
}

.update-date {
  color: var(--ds-text-dim);
  font-size: 0.78rem;
  line-height: 1.5;
}

.update-title {
  margin: 0 0 0.25rem;
  color: var(--ds-text);
  font-size: 1.05rem;
  line-height: 1.45;
}

.update-commit {
  color: var(--ds-text-dim);
  font-family: var(--ds-font-mono);
  font-size: 0.72rem;
  text-decoration: none;
}

.update-commit:hover {
  color: var(--ds-cyan);
}

@media (max-width: 520px) {
  .update-item {
    grid-template-columns: 1fr;
    gap: 0.25rem;
  }
}
</style>
