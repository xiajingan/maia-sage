<script setup lang="ts">
import { phaseNames, type ExecutionPhase } from "./execution-phase";
defineProps<{ sidebar: boolean }>();
const state = defineModel<ExecutionPhase | "idle">({ required: true });
</script>

<template>
  <label class="field">
    模拟阶段
    <select
      v-model="state"
      aria-label="模拟阶段"
    >
      <option
        v-for="(label, key) in phaseNames"
        :key="key"
        :value="key"
        :disabled="key !== 'preparing' && !sidebar"
      >
        {{ label }}
      </option>
      <option value="idle">无当前执行</option>
    </select>
  </label>
</template>

<style scoped>
.field {
  display: grid;
  min-inline-size: 0;
  gap: var(--space-1);
  color: var(--color-muted);
  font-size: var(--text-small);
}
select { width: 100%; color: var(--color-ink); }
</style>
