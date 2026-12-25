<script setup lang="ts">
defineProps<{ title?: string; count?: number; facts?: boolean }>();
</script>
<template>
  <section
    class="detail-group"
    :aria-label="title"
  >
    <h3 v-if="title">
      {{ title }}<small v-if="count !== undefined">{{ count }} 项</small>
    </h3>
    <dl v-if="facts">
      <slot />
    </dl>
    <slot v-else />
  </section>
</template>
<style scoped>
.detail-group {
  display: grid;
  min-inline-size: 0;
  gap: var(--space-3);
  align-content: start;
  overflow-wrap: anywhere;
}
.detail-group h3 {
  margin: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-body);
  font-weight: var(--weight-strong);
  color: var(--color-action);
}
.detail-group h3::before {
  content: "";
  inline-size: var(--line-accent);
  block-size: var(--space-4);
  background: var(--color-active-line);
  border-radius: var(--radius-control);
}
.detail-group small {
  color: var(--color-muted);
  font-size: var(--text-small);
  font-weight: var(--weight-normal);
}
.detail-group dl {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: var(--space-4);
  align-items: start;
}
.detail-group dl :deep(div) {
  min-inline-size: 0;
}
.detail-group :deep(dt),
.detail-group :deep(.muted) {
  font-size: var(--text-small);
  color: var(--color-muted);
  margin: 0;
}
.detail-group :deep(dd) {
  margin: var(--space-1) 0 0;
}
.detail-group :deep(time) {
  font-variant-numeric: tabular-nums;
}
</style>
