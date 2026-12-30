<template>
  <section class="idef0-landing">
    <div class="idef0-landing-inner">
      <p class="idef0-kicker">Стандарт FIPS 183</p>
      <h2>IDEF0-редактор онлайн</h2>
      <p class="idef0-lede">
        Редактор строит функциональные диаграммы по FIPS 183 прямо в браузере.
        Без установки, регистрации и отправки схемы в облако.
      </p>

      <ul class="idef0-features">
        <li>
          <strong>Блоки и стрелки.</strong>
          Функция, вход, управление, выход и механизм. Стрелки входят с правильной стороны,
          их можно связать с другим блоком.
        </li>
        <li>
          <strong>Декомпозиция.</strong>
          «⊕ Decompose» раскрывает функцию в дочернюю диаграмму с собственной нумерацией
          и навигацией.
        </li>
        <li>
          <strong>Проверка ICOM.</strong>
          Редактор сверяет диаграмму с FIPS 183 и подсвечивает нарушения.
        </li>
        <li>
          <strong>Экспорт.</strong>
          SVG, PNG с двойным разрешением и JSON. Проект хранится в IndexedDB браузера.
        </li>
      </ul>

      <p class="idef0-steps">
        Начните с блока A0. Нажмите «＋ Function», переименуйте блок двойным кликом
        и протяните стрелку от его стороны. «⊕ Decompose» раскроет функцию на следующем уровне.
      </p>

      <a class="idef0-more" href="/projects/idef0-editor">Как устроен редактор</a>
    </div>
  </section>
</template>

<style scoped>
.idef0-landing {
  padding: clamp(2.5rem, 6vw, 5rem) 1.5rem clamp(3rem, 7vw, 5.5rem);
  background: var(--ds-void);
  color: var(--ds-text);
  font-family: var(--ds-font-body);
}

.idef0-landing-inner {
  max-width: 820px;
  margin: 0 auto;
}

.idef0-kicker {
  margin: 0 0 0.75rem;
  color: var(--ds-text-dim);
  font-family: var(--ds-font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.idef0-landing h2 {
  margin: 0 0 0.9rem;
  border: 0;
  color: var(--ds-text-strong);
  font-family: var(--ds-font-display);
  font-size: clamp(1.9rem, 4vw, 2.6rem);
  line-height: 1.15;
}

.idef0-lede,
.idef0-steps {
  max-width: 68ch;
  margin: 0;
  color: var(--ds-text-muted);
  font-size: 1rem;
  line-height: 1.65;
}

.idef0-features {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem 2rem;
  margin: 2rem 0;
  padding: 0;
  list-style: none;
}

.idef0-features li {
  padding-top: 0.8rem;
  border-top: 1px solid var(--ds-border);
  color: var(--ds-text-muted);
  font-size: 0.92rem;
  line-height: 1.55;
}

.idef0-features strong {
  color: var(--ds-text);
}

.idef0-more {
  display: inline-block;
  margin-top: 1.4rem;
  border-bottom: 1px dotted var(--ds-border-strong);
  color: var(--ds-text);
  font-size: 0.9rem;
  text-decoration: none;
}

.idef0-more:hover {
  border-color: var(--ds-cyan);
  color: var(--ds-text-strong);
}

@media (max-width: 720px) {
  .idef0-features {
    grid-template-columns: 1fr;
  }
}
</style>
