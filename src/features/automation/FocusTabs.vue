<script setup lang="ts">
import { watch, useTemplateRef } from "vue";
import { limit, type Page } from "./focus-pages";
const props = defineProps<{
  pages: Page[];
  index: number;
  readOnly: boolean;
}>();
defineEmits<{
  select: [index: number];
  move: [offset: number];
  add: [];
  remove: [];
}>();
const strip = useTemplateRef("strip");
watch(
  () => [props.index, props.pages.length],
  () => {
    strip.value
      ?.querySelector("[aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  },
  { flush: "post" },
);
</script>
<template>
  <div class="page-tools">
    <div
      class="tabs"
      role="group"
      aria-label="焦点页面"
    >
      <strong>焦点页面</strong>
      <div
        ref="strip"
        class="strip"
      >
        <button
          v-for="(p, i) in pages"
          :key="p.id"
          :aria-pressed="i === index"
          :title="p.componentIds.length + ' 个组件'"
          @click="$emit('select', i)"
        >
          P{{ i + 1 }}
        </button>
      </div>
      <button
        v-if="!readOnly"
        aria-label="新增页面"
        :disabled="pages.length >= limit"
        @click="$emit('add')"
      >
        ＋
      </button>
    </div>
    <div
      v-if="!readOnly && pages.length > 1"
      class="actions"
    >
      <button
        class="text-action"
        :disabled="index === 0"
        @click="$emit('move', -1)"
      >
        页面前移
      </button>
      <button
        class="text-action"
        :disabled="index === pages.length - 1"
        @click="$emit('move', 1)"
      >
        页面后移
      </button>
      <button
        class="text-action remove"
        @click="$emit('remove')"
      >
        删除本页
      </button>
    </div>
  </div>
</template>
<style scoped>
.page-tools {
  display: grid;
  min-inline-size: 0;
  inline-size: 100%;
  gap: var(--space-1);
}
.tabs,
.strip {
  display: flex;
  align-items: center;
  min-inline-size: 0;
  gap: var(--space-1);
}
.tabs {
  background: var(--color-surface);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-panel);
  padding: var(--space-1);
  justify-content: center;
}
.strip {
  overflow-x: auto;
  padding: var(--space-1);
}
.tabs strong {
  font-size: var(--text-small);
  flex: none;
  padding-inline: var(--space-2);
}
.tabs button {
  padding-inline: var(--space-3);
  flex: none;
  border-color: transparent;
}
.tabs button[aria-pressed="true"] {
  background: var(--color-action);
  color: var(--color-surface);
}
.actions {
  justify-content: center;
  flex-wrap: wrap;
}
.actions button {
  font-size: var(--text-small);
  min-block-size: var(--touch-target);
}
.remove {
  color: var(--color-danger);
}
</style>
