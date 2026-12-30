<script setup lang="ts">
import DialogTitle from "./DialogTitle.vue";
import PrimeDialog from "primevue/dialog";
import { nextTick, onBeforeUnmount, useId } from "vue";

defineOptions({ inheritAttrs: false });
defineProps<{ header: string; focusInput?: boolean }>();
const titleId = useId();
let opener: globalThis.Element | null;
function rememberOpener() {
  opener = globalThis.document.activeElement;
}
// Conditional dialogs can unmount before PrimeVue's leave hook restores focus.
onBeforeUnmount(() => {
  const target = opener;
  if (!target) return;
  void nextTick(() => {
    if (
      target instanceof globalThis.HTMLElement &&
      target.isConnected &&
      globalThis.document.activeElement === globalThis.document.body
    )
      target.focus();
  });
});
</script>

<template>
  <PrimeDialog
    v-bind="$attrs"
    :aria-labelledby="titleId"
    @show="rememberOpener"
  >
    <template #header>
      <DialogTitle
        :id="titleId"
        class="p-dialog-title"
        :focus-input="focusInput"
      >
        {{ header }}
      </DialogTitle>
    </template>
    <slot />
    <template
      v-if="$slots.footer"
      #footer
    >
      <slot name="footer" />
    </template>
  </PrimeDialog>
</template>
