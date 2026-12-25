<script setup lang="ts">
import { ref } from "vue";
import DetailDialog from "./DetailDialog.vue";
defineProps<{ name: string }>();
const expanded = ref(false);
</script>
<template>
  <button
    type="button"
    class="record-preview"
    :aria-label="'放大查看' + name"
    aria-haspopup="dialog"
    @click="expanded = true"
  >
    <slot />
  </button>
  <DetailDialog
    v-if="expanded"
    :title="name"
    @close="expanded = false"
  >
    <div class="preview-large">
      <slot />
    </div>
    <slot name="caption" />
  </DetailDialog>
</template>
<style scoped>
button.record-preview:not(.p-button),
.preview-large {
  background: var(--color-surface-muted);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
  overflow: hidden;
  display: grid;
  place-items: center;
  padding: var(--space-1);
}
button.record-preview:not(.p-button) {
  inline-size: var(--space-8);
  height: var(--space-7);
  cursor: zoom-in;
}
button.record-preview:not(.p-button):hover {
  border-color: var(--color-action);
}
.record-preview :deep(:is(img, svg)),
.preview-large :deep(:is(img, svg)) {
  inline-size: 100%;
  block-size: 100%;
  object-fit: contain;
  min-inline-size: 0;
  max-height: 60dvh;
}
.record-preview :deep(:is(img, svg)) {
  max-height: calc(var(--space-7) - var(--space-3));
}
.preview-large {
  padding: var(--space-3);
}
</style>
