<script setup lang="ts">
import { computed } from "vue";
import type { Value } from "./action-values";

const value = defineModel<Value | undefined>({ required: true });
const text = computed({
  get: () => typeof value.value === "string" ? value.value : "",
  set: (next: string) => { value.value = next; },
});
</script>
<template>
  <textarea
    v-model="text"
    maxlength="1000"
    class="action-text-value"
  />
</template>
<style scoped>
.action-text-value {
  display: block;
  inline-size: 100%;
  min-inline-size: 0;
  resize: vertical;
  padding: var(--space-2);
  border: var(--line-thin) solid var(--color-active-line);
  border-radius: var(--radius-control);
  color: inherit;
  background: var(--color-surface);
}
</style>
