<script setup lang="ts">
import type { Operation } from "./action-flow";
defineProps<{ contract: Operation["contract"] }>();
</script>
<template>
  <dl class="op-context">
    <div>
      <dt>执行上下文</dt>
      <dd>{{ contract.preconditions.join("；") || "无需额外准备" }}</dd>
    </div>
    <div>
      <dt>执行场景</dt>
      <dd>{{ contract.scenario }}</dd>
    </div>
  </dl>
</template>
<style scoped>
.op-context {
  margin: 0;
  display: grid;
  gap: var(--space-2);
}
.op-context div {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-3);
  align-items: baseline;
}
.op-context dt {
  color: var(--color-muted);
  font-size: var(--text-small);
}
.op-context dd {
  margin: 0;
}
</style>
