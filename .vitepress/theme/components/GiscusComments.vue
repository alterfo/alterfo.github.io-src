<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const host = ref<HTMLElement | null>(null)
let script: HTMLScriptElement | null = null

onMounted(() => {
  if (!host.value) return
  script = document.createElement('script')
  script.src = 'https://giscus.app/client.js'
  script.async = true
  script.crossOrigin = 'anonymous'
  script.dataset.repo = 'alterfo/alterfo.github.io-src'
  script.dataset.repoId = 'MDEwOlJlcG9zaXRvcnkyODU1NTgyNjk='
  script.dataset.category = 'General'
  script.dataset.categoryId = 'DIC_kwDOEQVF_c4DO5O6'
  script.dataset.mapping = 'pathname'
  script.dataset.strict = '0'
  script.dataset.reactionsEnabled = '1'
  script.dataset.emitMetadata = '0'
  script.dataset.inputPosition = 'top'
  script.dataset.theme = 'transparent_dark'
  script.dataset.lang = 'ru'
  script.dataset.loading = 'lazy'
  host.value.append(script)
})

onBeforeUnmount(() => {
  script?.remove()
  host.value?.replaceChildren()
  script = null
})
</script>

<template>
  <section class="giscus-comments" aria-labelledby="comments-title">
    <h2 id="comments-title">Комментарии</h2>
    <p class="giscus-note">
      Обсуждение ведётся в GitHub Discussions. Для комментария нужен GitHub-аккаунт.
    </p>
    <div ref="host" class="giscus-host"></div>
  </section>
</template>

<style scoped>
.giscus-comments {
  margin-top: 3rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--ds-border);
  font-family: var(--ds-font-body);
}

.giscus-comments h2 {
  margin: 0 0 0.5rem;
  border: 0;
  color: var(--ds-text-strong);
  font-family: var(--ds-font-display);
  font-size: 1.5rem;
}

.giscus-note {
  margin: 0 0 1rem;
  color: var(--ds-text-muted);
  font-size: 0.9rem;
}

.giscus-host {
  min-height: 140px;
}
</style>
