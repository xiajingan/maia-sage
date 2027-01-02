<script setup lang="ts">
import { pageItems } from "../automation/focus-pages";
import { computed, ref, watch } from "vue";
import type { Template } from "../../api/automation";
import TemplateFields from "../automation/TemplateFields.vue";
const code = defineModel<string>({ required: true });
const props = defineProps<{
  busy: boolean;
  components?: Template["components"];
  relogin?: boolean;
  confirmed?: boolean;
  focusPages?: Template["focusPages"];
}>();
const emit = defineEmits<{ submit: [] }>();
const standalone: Template["components"] = [
  { id: "code", type: "input", label: "绑定码", required: true },
  { id: "submit", type: "button", label: "提交", action: "bind", source: "code.value" },
];
const cursor = ref(0);
const page = computed(() => props.focusPages?.[cursor.value]);
const items = computed(() => {
  const components = props.components ?? standalone;
  return page.value ? pageItems({ components }, page.value) : components;
});
const canSubmit = computed(() => !props.busy && !props.confirmed &&
  items.value.some(c => c.id === "code" && c.type === "input") &&
  items.value.some(c => c.id === "submit" && c.action === "bind" && (c.source ?? "code.value") === "code.value"));
function advance(id: string) {
  if (!props.focusPages?.[cursor.value + 1]) return;
  if (!page.value?.advance.some(t => t.componentId === id && (id !== "submit" || t.on === "success"))) return;
  cursor.value++;
}
watch(() => props.confirmed, (success) => {
  if (success) advance("submit");
}, { immediate: true });
</script>

<template>
  <form
    class="binding-code-form"
    @submit.prevent="canSubmit && emit('submit')"
  >
    <TemplateFields
      :key="cursor"
      :items="items"
      :advance="page?.advance ?? []"
      binding
      :disabled="busy && !confirmed"
      @invoke="advance"
    >
      <template #code="{ item }">
        <label
          id="binding-code-title"
          for="binding-code"
        >{{ relogin ? item.reloginLabel : item.label }}</label>
        <input
          id="binding-code"
          v-model="code"
          aria-label="绑定码"
          aria-describedby="binding-code-title"
          :placeholder="item.placeholder"
          required
          autocomplete="off"
          autocapitalize="off"
          enterkeyhint="done"
          :spellcheck="false"
          :disabled="!canSubmit"
        >
      </template>
      <template #submit="{ item }">
        <div class="binding-actions">
          <button
            type="submit"
            aria-label="提交"
            :aria-description="item.label"
            :disabled="!canSubmit"
            class="primary"
          >
            {{ item.label }}
          </button>
        </div>
      </template>
    </TemplateFields>
  </form>
</template>

<style scoped>
.binding-code-form {
  display: grid;
  gap: var(--space-3);
}
.binding-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.binding-actions button {
  white-space: normal;
  overflow-wrap: anywhere;
}
.binding-code-form > input {
  inline-size: 100%;
  min-inline-size: 0;
  min-height: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
}
</style>
