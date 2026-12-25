<script setup lang="ts">
import WorkspaceIcon from "./WorkspaceIcon.vue";
defineProps<{
  title?: string;
  titleId?: string;
  eyebrow?: string;
  icon?: InstanceType<typeof WorkspaceIcon>["$props"]["name"];
  compact?: boolean;
}>();
</script>
<template>
  <div
    class="info-card"
    :class="{ compact }"
  >
    <header class="card-header">
      <span
        v-if="icon"
        class="card-emblem"
      ><WorkspaceIcon :name="icon" /></span>
      <div class="card-identity">
        <small v-if="eyebrow">{{ eyebrow }}</small>
        <slot name="title">
          <h2
            v-if="title"
            :id="titleId"
          >
            {{ title }}
          </h2>
        </slot>
        <slot name="subtitle" />
      </div>
      <div
        v-if="$slots.status"
        class="card-status"
      >
        <slot name="status" />
      </div>
      <div
        v-if="$slots.actions"
        class="card-actions"
      >
        <slot name="actions" />
      </div>
    </header>
    <div
      v-if="$slots.default"
      class="card-content"
    >
      <slot />
    </div>
  </div>
</template>
<style scoped>
.info-card {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
.card-header,
.card-actions,
.card-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  min-inline-size: 0;
}
.card-actions {
  margin-inline-start: auto;
}
.card-header {
  padding: var(--space-5);
  background: linear-gradient(110deg, var(--color-soft), var(--color-surface));
  border-radius: var(--radius-panel) var(--radius-panel) 0 0;
}
.card-header:only-child {
  border-end-start-radius: var(--radius-panel);
  border-end-end-radius: var(--radius-panel);
}
.card-identity {
  flex: 1 1 12rem;
  min-inline-size: 0;
}
.card-identity :deep(h2) {
  margin: 0;
  font-size: var(--text-section);
  line-height: var(--line-heading);
}
.card-identity :deep(small) {
  color: var(--color-muted);
  font-size: var(--text-small);
  font-weight: var(--weight-normal);
  margin: 0;
}
.card-emblem {
  display: grid;
  place-items: center;
  flex: none;
  inline-size: var(--space-7);
  block-size: var(--space-7);
  border-radius: var(--radius-panel);
  background: var(--color-action);
  color: var(--color-surface);
}
.card-emblem svg {
  inline-size: var(--space-5);
  block-size: var(--space-5);
}
.card-status :deep(.status-text) {
  font-size: var(--text-body);
  font-weight: var(--weight-strong);
  padding: var(--space-2) var(--space-3);
}
.card-content {
  padding: var(--space-5);
  display: grid;
  gap: var(--space-5);
}
.compact .card-header,
.compact .card-content {
  padding: 0;
  background: none;
}
.compact .card-emblem {
  color: var(--color-action);
  background: var(--color-soft);
}
.compact .card-content {
  margin-block-start: var(--space-4);
}
@media (max-width: 48rem) {
  .info-card:not(.compact) :is(.card-header, .card-content) {
    padding: var(--space-3);
  }
}
</style>
