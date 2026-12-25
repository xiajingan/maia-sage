<script setup lang="ts">
import { ref, nextTick, useTemplateRef } from "vue";
import WorkspaceIcon from "./WorkspaceIcon.vue";
const props = defineProps<{
  label: string;
  fallback: string;
  limit: number;
  readOnly?: boolean;
}>();
const value = defineModel<string>({ default: "" });
const editing = ref<string>();
const field = useTemplateRef("field");
const trigger = useTemplateRef("trigger");
async function start() {
  editing.value = value.value;
  await nextTick();
  field.value?.select();
}
function keydown(event: globalThis.KeyboardEvent) {
  if (event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  finish(event.key === "Enter", true);
}
function finish(commit: boolean, focus = false) {
  if (editing.value === undefined) return;
  if (commit && !props.readOnly) value.value = editing.value.trim();
  editing.value = undefined;
  if (focus) void nextTick(() => trigger.value?.focus());
}
</script>
<template>
  <h2 class="inline-name">
    <template v-if="readOnly">
      {{ value || fallback }}
    </template>
    <input
      v-else-if="editing !== undefined"
      ref="field"
      v-model="editing"
      :maxlength="limit"
      :placeholder="fallback"
      :aria-label="label"
      @blur="finish(true)"
      @keydown="keydown"
    >
    <button
      v-else
      ref="trigger"
      type="button"
      class="text-action"
      :aria-label="'修改' + label"
      :aria-description="value || fallback"
      :title="'修改' + label"
      @click="start"
    >
      {{ value || fallback }} <WorkspaceIcon name="edit" />
    </button>
  </h2>
</template>
<style scoped>
.inline-name {
  margin: 0;
  font-size: var(--text-section);
  overflow-wrap: anywhere;
}
.inline-name button.text-action:not(.p-button) {
  font: inherit;
  color: var(--color-ink);
  text-align: start;
  max-inline-size: 100%;
  min-block-size: var(--touch-target);
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0;
  text-decoration: none;
}
.inline-name button svg {
  flex: none;
  color: var(--color-action);
  inline-size: var(--space-4);
}
.inline-name button:hover {
  color: var(--color-action-hover);
}
.inline-name input {
  inline-size: 100%;
}
</style>
