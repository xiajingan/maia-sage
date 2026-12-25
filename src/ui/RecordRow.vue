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
      <slot :name="key" />
    </component>
  </tr>
</template>
