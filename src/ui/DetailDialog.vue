<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue";
import DialogTitle from "./DialogTitle.vue";
import InfoCard from "./InfoCard.vue";
defineProps<{ title: string; eyebrow?: string }>();
defineEmits<{ close: [] }>();
const dialog = useTemplateRef("dialog");
onMounted(() => dialog.value?.showModal());
</script>
<template>
  <dialog
    ref="dialog"
    class="detail-dialog"
    :aria-label="title"
    @close="$emit('close')"
  >
    <InfoCard
      :eyebrow="eyebrow"
    >
      <template #title>
        <DialogTitle>{{ title }}</DialogTitle>
      </template>
      <template
        v-if="$slots.status"
        #status
      >
        <slot name="status" />
      </template>
      <template #actions>
        <button
          type="button"
          @click="dialog?.close()"
        >
          关闭
        </button>
      </template>
      <slot />
    </InfoCard>
  </dialog>
</template>
<style scoped>
.detail-dialog {
  width: min(var(--reading-width), calc(100% - var(--space-5)));
  max-height: 90dvh;
  padding: 0;
  color: var(--color-ink);
  background: var(--color-surface);
  border-radius: var(--radius-panel);
  border: var(--line-thin) solid var(--color-line);
  overflow: auto;
  overscroll-behavior: contain;
}
.detail-dialog::backdrop {
  background: color-mix(in srgb, var(--color-ink) 42%, transparent);
}
.detail-dialog :deep(.card-header) {
  position: sticky;
  top: 0;
  z-index: var(--z-skip);
}
@media (max-height: 30rem) {
  .detail-dialog :deep(.card-header) {
    position: static;
  }
}
</style>
