<script setup lang="ts">
import { useId } from "vue";
import RecordItem from "./RecordItem.vue";
import RecordList from "./RecordList.vue";
import WorkspaceIcon from "./WorkspaceIcon.vue";
const prefix = useId();
defineProps<{
  title: string;
  items: {
    id: string;
    title: string;
    description?: string;
    detail?: string;
    disabled?: boolean;
  }[];
  icon: "flow" | "settings";
}>();
defineEmits<{ select: [id: string] }>();
</script>
<template>
  <section class="choice-list">
    <h3>
      {{ title }} <small>{{ items.length }}</small>
    </h3>
    <RecordList :aria-label="title">
      <RecordItem
        v-for="(item, index) in items"
        :key="item.id"
      >
        <button
          type="button"
          :aria-label="item.title"
          :aria-describedby="item.description || item.detail ? prefix + index : undefined"
          :disabled="item.disabled"
          @click="$emit('select', item.id)"
        >
          <span class="symbol"><WorkspaceIcon :name="icon" /></span>
          <span><strong>{{ item.title }}</strong><span :id="prefix + index"><small v-if="item.description">{{ item.description }}</small><small v-if="item.detail">{{ item.detail }}</small></span></span>
          <WorkspaceIcon name="chevron" />
        </button>
      </RecordItem>
    </RecordList>
  </section>
</template>
<style scoped>
.choice-list h3 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-body);
  color: var(--color-action);
  margin: 0 0 var(--space-2);
}
.choice-list .record-list {
  display: grid;
  gap: var(--space-2);
}
.choice-list .record-list .record-item {
  border: 0;
  padding: 0;
  min-inline-size: 0;
}
.choice-list button:not(.p-button) {
  width: 100%;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  text-align: start;
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-panel);
  color: var(--color-ink);
  overflow-wrap: anywhere;
}
.choice-list button:not(.p-button):hover:not(:disabled) {
  background: var(--color-soft);
  border-color: var(--color-active-line);
}
.choice-list button > svg {
  transform: rotate(-90deg);
  color: var(--color-action);
}
.symbol {
  display: grid;
  place-items: center;
  inline-size: var(--control-height);
  block-size: var(--control-height);
  border-radius: var(--radius-panel);
  background: var(--color-soft);
  color: var(--color-action);
}
.choice-list small {
  display: block;
  color: var(--color-muted);
  font-size: var(--text-small);
  font-weight: var(--weight-normal);
}
</style>
