<script setup lang="ts">
import { computed } from "vue";
import type { Template } from "../../api/automation";
import TemplateFields from "../automation/TemplateFields.vue";
const code = defineModel<string>({ required: true });
const props = defineProps<{
  busy: boolean;
  components?: Template["components"];
  relogin?: boolean;
}>();
const field = computed(() => props.components?.[0]);
const extra = computed(() => props.components?.slice(1, -1) ?? []);
defineEmits<{ submit: [] }>();
</script>

<template>
  <form
    class="binding-code-form"
    @submit.prevent="$emit('submit')"
  >
    <label
      id="binding-code-title"
      for="binding-code"
    >{{
      (relogin ? field?.reloginLabel : field?.label) || "绑定码"
    }}</label>
    <input
      id="binding-code"
      v-model="code"
      aria-label="绑定码"
      aria-describedby="binding-code-title"
      :placeholder="field?.placeholder"
      required
      autocomplete="off"
      autocapitalize="off"
      enterkeyhint="done"
      :spellcheck="false"
      :disabled="busy"
    >
    <TemplateFields
      v-if="extra.length"
      :items="extra"
      binding
      :disabled="busy"
    />
    <div class="binding-actions">
      <button
        type="submit"
        aria-label="提交"
        :aria-description="components?.at(-1)?.label"
        :disabled="busy"
        class="primary"
      >
        {{ components?.at(-1)?.label || "提交" }}
      </button>
      <slot name="actions" />
    </div>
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
