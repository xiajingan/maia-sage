<script setup lang="ts">
import type { Template } from "../../api/automation";
import TemplateFields from "./TemplateFields.vue";
import TemplateInfo from "./TemplateInfo.vue";

const props = defineProps<{
  items: Readonly<Template["components"]>;
  input?: string;
  completion?: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  submit: [];
  invoke: [button: string, values: Map<string, string | boolean>];
}>();
const notes = defineModel<string>({ default: "" });
function invoke(id: string) {
  if (props.disabled) return;
  const values = new Map<string, string | boolean>();
  if (props.input) values.set(props.input, notes.value);
  if (
    props.items.some(
      (c) => c.required && (c.id !== props.input || !notes.value.trim()),
    )
  )
    return;
  emit("invoke", id, values);
}
</script>
<template>
  <template
    v-for="item in items"
    :key="item.id"
  >
    <label
      v-if="item.id === input && item.type === 'input'"
      class="local-field"
    >
      <span>{{ item.label }}</span>
      <input
        v-model="notes"
        aria-label="自动跟进内容"
        type="text"
        :placeholder="item.placeholder"
        maxlength="2000"
        autocomplete="off"
        :disabled="disabled"
        @keydown.enter.prevent
      >
    </label>
    <button
      v-else-if="
        item.id === completion &&
          item.type === 'button' &&
          item.action === 'invoke'
      "
      class="local-action primary mobile-primary"
      type="button"
      aria-label="自动提交跟进记录"
      :disabled="
        disabled ||
          !input ||
          !notes.startsWith('【自动测试】') ||
          items.some((c) => c.required && c.id !== input)
      "
      @click="$emit('submit')"
    >
      {{ item.label }}
    </button>
    <slot
      v-else-if="item.type === 'info'"
      name="info"
      :item="item"
    >
      <TemplateInfo :item="item" />
    </slot>
    <slot
      v-else-if="item.type === 'contact'"
      name="contact"
      :invoke="() => invoke(item.id)"
      :item="item"
    >
      <p class="mobile-label">
        {{ item.label }}
      </p>
    </slot>
    <slot
      v-else-if="item.type === 'text'"
      name="text"
      :item="item"
    >
      <p class="mobile-label">
        {{ item.label }}
      </p>
      <p class="mobile-message">
        {{ item.content }}
      </p>
    </slot>
    <slot
      v-else-if="item.action === 'fill'"
      name="fill"
      :item="item"
      :invoke="() => invoke(item.id)"
    >
      <button
        type="button"
        disabled
        class="local-action"
      >
        {{ item.label }}
      </button>
    </slot>
    <button
      v-else-if="item.action === 'next'"
      type="button"
      class="local-action"
      :disabled="disabled"
      @click="invoke(item.id)"
    >
      {{ item.label }}
    </button>
    <!-- Prefix passive controls so duplicate labels cannot impersonate Celt anchors. -->
    <TemplateFields
      v-else
      :items="[item]"
      manual
      disabled
      passive
    />
  </template>
</template>
<style scoped src="./template-fields.css"></style>
