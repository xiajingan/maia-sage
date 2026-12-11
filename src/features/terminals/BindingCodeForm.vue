<script setup lang="ts">
const code = defineModel<string>({ required: true });
defineProps<{ busy: boolean }>();
defineEmits<{ submit: [] }>();
</script>

<template>
  <form
    class="binding-code-form"
    @submit.prevent="$emit('submit')"
  >
    <label for="binding-code">绑定码</label>
    <input
      id="binding-code"
      v-model="code"
      required
      autocomplete="off"
      autocapitalize="off"
      enterkeyhint="done"
      :spellcheck="false"
      :disabled="busy"
    >
    <div class="binding-actions">
      <button
        type="submit"
        :disabled="busy"
        class="primary"
      >
        提交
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
  gap: var(--space-2);
}
.binding-code-form input {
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
