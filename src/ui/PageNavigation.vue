<script setup lang="ts">
defineProps<{ label: string; disabled?: boolean }>();
defineEmits<{ back: [] }>();
</script>
<template>
  <nav
    class="page-navigation"
    aria-label="页面导航"
  >
    <button
      type="button"
      class="text-action"
      :disabled="disabled"
      @click="$emit('back')"
    >
      <span aria-hidden="true">←</span>{{ label }}
    </button>
  </nav>
</template>
<style scoped>
.page-navigation {
  margin-block-end: var(--space-2);
}
.page-navigation button {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  padding-inline-start: 0;
}
</style>
