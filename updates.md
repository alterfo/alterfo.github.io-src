---
site: shared
title: Обновления
description: "Журнал изменений alterfo.ru и oleg-sidorkin.ru: новые инструменты, исправления, дизайн и тексты."
---

<script setup>
import { data as updates } from './updates.data'
import UpdateLog from './.vitepress/theme/components/UpdateLog.vue'
</script>

# Обновления

Журнал изменений двух сайтов. Он собирается из истории репозитория при каждой сборке.
Новости здесь не публикуются: только то, что реально поменялось в коде, текстах и интерфейсе.

[Atom-лента](/updates.xml) — для читалок. Ссылки на коммиты ведут в публичный репозиторий.

<UpdateLog :updates="updates" />
