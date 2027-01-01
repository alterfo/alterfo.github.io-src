<script setup lang="ts">
import { computed } from 'vue'

interface Post {
  title: string
  url: string
  date: { time: number; string: string }
  excerpt: string
}

const props = defineProps<{ posts: Post[]; heading?: string }>()

const groupedPosts = computed(() => {
  const map = new Map<number, Post[]>()
  for (const p of props.posts) {
    const year = new Date(p.date.time).getUTCFullYear()
    if (!map.has(year)) map.set(year, [])
    map.get(year)!.push(p)
  }
  return [...map.entries()].sort(([a], [b]) => b - a)
})
</script>

<template>
  <div class="blog-list">
    <h1 class="blog-heading">{{ props.heading || 'Блог' }}</h1>
    <p class="blog-subscribe">
      <a href="/updates">Журнал обновлений</a>
      <span aria-hidden="true">·</span>
      <a href="/updates.xml">Atom-лента</a>
    </p>
    <section v-for="[year, yearPosts] in groupedPosts" :key="year" class="year-section">
      <h2 class="year-header">{{ year }}</h2>
      <article v-for="post in yearPosts" :key="post.url" class="post-article">
        <a :href="post.url" class="post-link">
          <h3 class="post-title">{{ post.title }}</h3>
          <time class="post-date" :datetime="new Date(post.date.time).toISOString().slice(0, 10)">{{ post.date.string }}</time>
          <span v-if="post.excerpt" class="post-excerpt">{{ post.excerpt }}</span>
        </a>
      </article>
    </section>
  </div>
</template>

<style scoped>
.blog-list {
  max-width: 700px;
  margin: 0 auto;
  padding: 2rem 1.5rem;
}

.blog-heading {
  font-size: 1.6rem;
  font-weight: 700;
  color: var(--ds-text);
  margin-bottom: 0.75rem;
  border: none;
}

.blog-subscribe {
  display: flex;
  gap: 0.5rem;
  margin: 0 0 2.5rem;
  color: var(--ds-text-dim);
  font-size: 0.8rem;
}

.blog-subscribe a {
  color: var(--ds-text-muted);
  text-decoration-color: var(--ds-border-strong);
  text-underline-offset: 0.2em;
}

.blog-subscribe a:hover {
  color: var(--ds-text-strong);
}

.year-section {
  margin-bottom: 2rem;
}

.year-header {
  font-family: var(--ds-font-body);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--ds-text-dim);
  margin: 0 0 0.75rem;
  padding: 0 0 0.5rem 0.75rem;
  border: none;
  border-left: 2px solid var(--ds-text-dim);
}

.post-article {
  margin: 0;
}

.post-link {
  display: block;
  padding: 1rem 0;
  border-bottom: 1px solid var(--ds-border);
  text-decoration: none;
  transition: border-color 0.2s;
}

.post-link:hover {
  border-bottom-color: color-mix(in srgb, var(--ds-violet) 50%, transparent);
}

.post-link:hover .post-title {
  color: var(--ds-text-strong);
}

.post-title {
  display: block;
  font-size: 1.1rem;
  font-weight: 600;
  color: var(--ds-text);
  margin: 0 0 0.3rem;
  transition: color 0.2s;
}

.post-date {
  font-size: 0.78rem;
  color: var(--ds-text-dim);
  display: block;
  margin-bottom: 0.35rem;
}

.post-excerpt {
  display: block;
  font-size: 0.85rem;
  color: var(--ds-text-muted);
  line-height: 1.5;
  margin: 0;
}
</style>
