<template>
  <section class="openpose-landing">
    <div class="openpose-landing-inner">
      <p class="openpose-kicker">ControlNet / Stable Diffusion</p>
      <h2>OpenPose-редактор онлайн</h2>
      <p class="openpose-lede">
        Загрузите фото: редактор найдёт позу и покажет скелет. Точки можно поправить мышью
        и выгрузить PNG или OpenPose JSON. Фото не уходит на сервер.
      </p>

      <ul class="openpose-features">
        <li>
          <strong>Поза по фото.</strong>
          MediaPipe BlazePose находит до двух скелетов. Точки с низкой уверенностью
          остаются контуром.
        </li>
        <li>
          <strong>Ручная правка.</strong>
          Точки-суставы двигаются мышью. Кнопки «＋/− Человек» добавляют и убирают скелет.
        </li>
        <li>
          <strong>Экспорт для ControlNet.</strong>
          PNG на чёрном фоне и OpenPose JSON v1.3; координаты нормализованы в 0–1.
        </li>
        <li>
          <strong>Локальный расчёт.</strong>
          Модель MediaPipe WASM работает в браузере, фотографии остаются на устройстве.
        </li>
      </ul>

      <p class="openpose-steps">
        Перетащите фото в окно или нажмите «＋ Загрузить изображения». Поза определится сама.
        Поправьте точки, затем скачайте «⤓ PNG» или «⤓ JSON».
      </p>

      <a
        class="openpose-more"
        href="https://github.com/alterfo/alterfo.github.io-src/tree/master/.vitepress/theme/components/OpenPose"
        target="_blank"
        rel="noreferrer"
      >Исходники редактора</a>
    </div>
  </section>
</template>

<style scoped>
.openpose-landing {
  padding: clamp(2.5rem, 6vw, 5rem) 1.5rem clamp(3rem, 7vw, 5.5rem);
  background: var(--ds-void);
  color: var(--ds-text);
  font-family: var(--ds-font-body);
}

.openpose-landing-inner {
  max-width: 820px;
  margin: 0 auto;
}

.openpose-kicker {
  margin: 0 0 0.75rem;
  color: var(--ds-text-dim);
  font-family: var(--ds-font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.openpose-landing h2 {
  margin: 0 0 0.9rem;
  border: 0;
  color: var(--ds-text-strong);
  font-family: var(--ds-font-display);
  font-size: clamp(1.9rem, 4vw, 2.6rem);
  line-height: 1.15;
}

.openpose-lede,
.openpose-steps {
  max-width: 68ch;
  margin: 0;
  color: var(--ds-text-muted);
  font-size: 1rem;
  line-height: 1.65;
}

.openpose-features {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem 2rem;
  margin: 2rem 0;
  padding: 0;
  list-style: none;
}

.openpose-features li {
  padding-top: 0.8rem;
  border-top: 1px solid var(--ds-border);
  color: var(--ds-text-muted);
  font-size: 0.92rem;
  line-height: 1.55;
}

.openpose-features strong {
  color: var(--ds-text);
}

.openpose-more {
  display: inline-block;
  margin-top: 1.4rem;
  border-bottom: 1px dotted var(--ds-border-strong);
  color: var(--ds-text);
  font-size: 0.9rem;
  text-decoration: none;
}

.openpose-more:hover {
  border-color: var(--ds-cyan);
  color: var(--ds-text-strong);
}

@media (max-width: 720px) {
  .openpose-features {
    grid-template-columns: 1fr;
  }
}
</style>
