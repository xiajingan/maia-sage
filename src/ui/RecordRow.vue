<script setup lang="ts">
import { inject } from "vue";
import { recordColumns } from "./record-columns";
const columns = inject(recordColumns);
if (!columns) throw new Error("RecordRow 必须位于 RecordTable 内");
</script>

<template>
  <tr class="record-row">
    <component
      :is="key === 'identity' ? 'th' : 'td'"
      v-for="(label, key) in columns"
      :key="key"
      :scope="key === 'identity' ? 'row' : undefined"
      :data-key="label"
      :data-column="key"
    >
      <div
        v-if="key === 'identity' && $slots.preview"
        class="record-media"
      >
        <slot name="preview" />
        <div><slot name="identity" /></div>
      </div>
      <slot
        v-else
        :name="key"
      />
    </component>
  </tr>
</template>
<style scoped>
.record-media {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
}
</style>
