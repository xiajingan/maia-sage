<script setup lang="ts">
defineProps<{ title: string }>();
</script>

<template>
  <div class="resource-heading">
    <h2>{{ title }}</h2>
    <slot />
  </div>
</template>

<style scoped>
.resource-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-3);
  border-block-end: var(--line-thin) solid var(--color-line);
  padding-block-end: var(--space-3);
}
.resource-heading h2 {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
