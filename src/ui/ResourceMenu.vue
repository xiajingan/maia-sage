<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from "vue";
import Menu from "primevue/menu";

const props = defineProps<{
  items: Array<{
    label: string;
    disabled?: boolean;
    danger?: boolean;
    select: (trigger: globalThis.HTMLButtonElement) => void;
  }>;
  describedby?: string;
}>();
const id = useId();
const trigger = useTemplateRef("trigger");
const menu = useTemplateRef("menu");
const expanded = ref(false);
const model = computed(() => props.items.map((item) => ({
  label: item.label,
  disabled: item.disabled,
  class: item.danger ? "resource-menu-danger" : undefined,
  command: () => {
    if (item.disabled || !trigger.value) return;
    trigger.value.focus();
    item.select(trigger.value);
  },
})));
</script>

<template>
  <button
    :id="`${id}-trigger`"
    ref="trigger"
    class="menu-trigger"
    type="button"
    aria-haspopup="menu"
    :aria-expanded="expanded"
    :aria-controls="expanded ? `${id}_list` : undefined"
    :aria-describedby="describedby"
    @click="menu?.toggle($event)"
  >
    更多
  </button>
  <Menu
    :id="id"
    ref="menu"
    :model="model"
    :aria-labelledby="`${id}-trigger`"
    :popup="true"
    :pt="{ root: { class: 'resource-menu-popup' } }"
    @show="expanded = true"
    @hide="expanded = false"
  />
</template>

<style>
.resource-menu-popup {
  min-inline-size: min(var(--p-menu-width), calc(100vw - var(--space-4)));
  max-inline-size: calc(100vw - var(--space-4));
}

.resource-menu-popup .p-menu-item-link {
  min-block-size: var(--control-height);
  overflow-wrap: anywhere;
}

.menu-trigger[aria-expanded="true"] {
  background: var(--color-soft);
  border-color: var(--color-action);
}
.resource-menu-danger .p-menu-item-label {
  color: var(--color-danger);
}


</style>
