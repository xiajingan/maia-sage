<script setup lang="ts">
import { phaseNames, type ExecutionPhase } from "./execution-phase";
defineProps<{ label?: string }>();
const state = defineModel<ExecutionPhase>({ required: true });
</script>

<template>
  <div
    class="actions phase-picker"
    role="group"
    :aria-label="label ?? '模拟阶段'"
  >
    <button
      v-for="(name, key) in phaseNames"
      :key="key"
      type="button"
      :aria-pressed="state === key"
      @click="state = key"
    >
      {{ name }}
    </button>
  </div>
</template>

<style scoped>
.phase-picker {
  justify-content: center;
  background: var(--color-surface);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-panel);
  padding: var(--space-1);
  gap: 0;
}
.phase-picker button {
  padding-inline: var(--space-2);
  border-color: transparent;
  color: var(--color-muted);
  font-size: var(--text-small);
}
.phase-picker button[aria-pressed="true"] {
  background: var(--color-action);
  color: var(--color-surface);
}
</style>
