<script setup lang="ts">
defineProps<{ selected?: boolean }>();
</script>

<template>
  <div
    class="resource-row"
    :data-selected="selected || undefined"
  >
    <div class="resource-identity">
      <slot name="identity" />
    </div>
    <div class="resource-status">
      <slot name="status" />
    </div>
    <div
      v-if="$slots.metadata"
      class="resource-metadata"
    >
      <slot name="metadata" />
    </div>
    <div class="resource-actions">
      <slot name="actions" />
    </div>
  </div>
</template>
