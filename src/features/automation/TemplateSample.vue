<script setup lang="ts">
import type { Template } from "../../api/automation";
import TemplateIcon from "./TemplateIcon.vue";
defineProps<{
  item: Template["components"][number];
  target?: string;
  active?: boolean;
  simulated?: boolean;
}>();
</script>
<template>
  <button
    type="button"
    class="sample"
    :aria-pressed="active"
    :aria-label="simulated ? item.label : undefined"
  >
    <span class="sample-label"><TemplateIcon :name="item.type" />{{
      item.type === "contact" ? "目标联系人" : "待发送正文"
    }}</span>
    <span
      v-if="item.type === 'contact'"
      class="mobile-target"
    >
      <strong>{{ target === "B" ? "周宁" : "林晓" }}</strong>
      <span>{{ item.label || "请设置按钮名称" }} ›</span>
    </span>
    <template v-else>
      <span class="mobile-message">你好，祝你今天工作顺利！</span>
      <span class="mobile-primary">{{ item.label || "请设置按钮名称" }}</span>
    </template>
  </button>
</template>
<style scoped>
button.sample:not(.p-button) {
  display: grid;
  inline-size: 100%;
  padding: var(--space-2);
  gap: var(--space-2);
  border-color: transparent;
  text-align: start;
  font-weight: var(--weight-normal);
  color: var(--color-ink);
  overflow-wrap: anywhere;
  white-space: normal;
}
button.sample[aria-pressed="true"]:not(.p-button) {
  border-color: var(--color-action);
  background: var(--color-surface);
  box-shadow: 0 0 0 var(--line-thin) var(--color-action);
}
button.sample[draggable="true"] {
  cursor: grab;
}
.sample + .sample {
  margin-block-start: var(--space-2);
}
.sample-label {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  color: var(--color-muted);
  font-size: var(--text-small);
}
.sample .mobile-target {
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: var(--space-2);
}
.mobile-target span {
  color: var(--color-surface);
  background: var(--color-action);
  padding: var(--space-1) var(--space-2);
  font-size: var(--text-small);
  border-radius: var(--radius-control);
}
.mobile-primary {
  text-align: center;
  white-space: pre-wrap;
}
.mobile-message {
  margin: 0;
}
</style>
