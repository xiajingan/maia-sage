<script setup lang="ts">
import { computed, provide } from "vue";
import { recordColumns } from "./record-columns";
import "./work-table.css";

const props = defineProps<{ columns: Record<string, string>; stacked?: boolean }>();
provide(recordColumns, computed(() => props.columns));
</script>

<template>
  <table
    class="record-table"
    :class="{ 'work-table': stacked }"
  >
    <thead>
      <tr>
        <th
          v-for="(label, key) in columns"
          :key="key"
          scope="col"
          :data-column="key"
        >
          {{ label }}
        </th>
      </tr>
    </thead>
    <slot
      v-if="$slots.groups"
      name="groups"
    />
    <tbody v-else>
      <slot />
    </tbody>
  </table>
</template>
