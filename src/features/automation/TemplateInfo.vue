<script setup lang="ts">
const examples = {
  task_name: "任务示例",
  task_status: "进行中",
  account: "陈晨",
  customer: "林晓",
};
defineProps<{
  item: { label: string; field?: keyof typeof examples };
  value?: string;
}>();
</script>

<template>
  <div class="template-info">
    <span class="info-label">{{ item.label }}</span>
    <bdi>
      <slot>{{ value ?? (item.field ? examples[item.field] : "") }}</slot>
    </bdi>
  </div>
</template>

<style scoped>
.template-info {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-3);
  padding-block: var(--space-1);
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
.info-label {
  min-inline-size: 4em;
  color: var(--color-muted);
  font-size: var(--text-small);
}
.template-info bdi {
  min-inline-size: 0;
  color: var(--color-ink);
  font-weight: var(--weight-strong);
}
</style>
