<script setup lang="ts">
import { useTemplateRef } from "vue";
import vFocusTrap from "primevue/focustrap";
defineProps<{
  label: string;
  caption: string;
  narrow: boolean;
  readOnly?: boolean;
}>();
defineEmits<{ close: [] }>();
const panel = useTemplateRef("panel");
defineExpose({ panel });
</script>
<template>
  <aside
    ref="panel"
    v-focus-trap="{ disabled: !narrow, autoFocus: false }"
    :role="narrow ? 'dialog' : 'complementary'"
    :aria-modal="narrow || undefined"
    tabindex="-1"
    :aria-label="label"
    class="inspector"
    @keydown.esc.stop.prevent="$emit('close')"
  >
    <div class="inspector-top">
      <strong>{{ caption }}{{ readOnly ? " · 只读" : "" }}</strong>
      <button
        type="button"
        @click="$emit('close')"
      >
        关闭配置
      </button>
    </div>
    <slot />
  </aside>
</template>
<style scoped>
.inspector {
  position: sticky;
  inset-block-start: var(--space-3);
  max-block-size: calc(100dvh - 2 * var(--space-3));
  overflow: auto;
  overscroll-behavior: contain;
  padding-block-start: 0;
  scroll-padding-block-start: var(--header-height);
  box-shadow: var(--flow-shadow);
}
.inspector-top {
  position: sticky;
  inset-block-start: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  z-index: var(--z-skip);
  padding-block: var(--space-2);
  background: var(--color-surface);
  border-block-end: var(--line-thin) solid var(--color-line);
}
.inspector-top strong {
  font-size: var(--text-small);
  color: var(--color-muted);
}
@media (max-width: 68rem) {
  .inspector {
    position: fixed;
    inset: 0;
    max-block-size: none;
    z-index: var(--z-skip);
    border-radius: 0;
    background: var(--color-surface);
  }
}
</style>
