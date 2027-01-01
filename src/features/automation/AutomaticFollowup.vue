<script setup lang="ts">
import type { Template } from "../../api/automation";
import TemplateFields from "./TemplateFields.vue";
import TemplateInfo from "./TemplateInfo.vue";

defineProps<{
  items: Readonly<Template["components"]>;
  input?: string;
  completion?: string;
  disabled?: boolean;
}>();
defineEmits<{ submit: [] }>();
const notes = defineModel<string>({ default: "" });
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
      v-else-if="item.id === completion && item.type === 'button' && item.action === 'invoke'"
      class="local-action primary mobile-primary"
      type="button"
      aria-label="自动提交跟进记录"
      :disabled="disabled || !input || !notes.startsWith('【自动测试】') || items.some(c => c.required && c.id !== input)"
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
      <p class="mobile-message">
        {{ item.content }}
      </p>
      <p class="mobile-label">
        {{ item.label }}
      </p>
    </slot>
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
