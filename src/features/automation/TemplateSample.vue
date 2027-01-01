<script setup lang="ts">
import type { Template } from "../../api/automation";
import type { ExecutionPhase } from "./execution-phase";
import TemplateInfo from "./TemplateInfo.vue";
import TemplateIcon from "./TemplateIcon.vue";
defineProps<{
  item: Template["components"][number];
  phase?: ExecutionPhase;
  target?: string;
  active?: boolean;
  simulated?: boolean;
  relogin?: boolean;
  multiline?: boolean;
  fixedText?: boolean;
  primary?: boolean;
}>();
</script>
<template>
  <button
    type="button"
    class="sample"
    :aria-pressed="active"
    :aria-label="simulated ? item.label : undefined"
  >
    <span
      v-if="item.type === 'contact' || item.type === 'text'"
      class="sample-label"
    ><TemplateIcon :name="item.type" />{{
      item.type === "contact" ? "目标联系人" : fixedText ? "固定文本" : "待发送正文"
    }}</span>
    <TemplateInfo
      v-if="item.type === 'info'"
      :item="item"
      :phase="phase"
    />
    <template v-else-if="item.type === 'input'">
      <span>{{ relogin && item.reloginLabel ? item.reloginLabel : item.label
      }}{{ item.required && !item.reloginLabel ? "（必填）" : "" }}</span>
      <span
        class="field-preview"
        :class="{ multiline }"
      >{{
        item.placeholder
      }}</span>
    </template>
    <span
      v-else-if="item.type === 'checkbox'"
      class="checkbox-preview"
    >
      <i aria-hidden="true" />{{ item.label
      }}{{ item.required ? "（必填）" : "" }}
    </span>
    <span
      v-else-if="item.type === 'button'"
      :class="
        primary
          ? 'mobile-primary'
          : item.action === 'bind'
            ? 'mobile-primary binding-submit'
            : 'field-preview local-button'
      "
    >{{ item.label }}</span>
    <span
      v-else-if="item.type === 'contact'"
      class="mobile-target"
    >
      <strong>{{ target === "B" ? "周宁" : "林晓" }}</strong>
      <span>{{ item.label || "请设置按钮名称" }} ›</span>
    </span>
    <template v-else>
      <span class="mobile-message">{{ fixedText ? (item.content?.trim() ? item.content : "请配置固定文本") : "你好，祝你今天工作顺利！" }}</span>
      <span class="mobile-primary">{{ item.label || "请设置按钮名称" }}</span>
    </template>
  </button>
</template>
<style scoped>
button.sample:not(.p-button) {
  display: grid;
  inline-size: 100%;
  padding: var(--space-2);
  gap: var(--space-2);
  border-color: transparent;
  text-align: start;
  font-weight: var(--weight-normal);
  color: var(--color-ink);
  overflow-wrap: anywhere;
  white-space: normal;
}
button.sample[aria-pressed="true"]:not(.p-button) {
  border-color: var(--color-action);
  background: var(--color-surface);
  box-shadow: 0 0 0 var(--line-thin) var(--color-action);
}
button.sample[draggable="true"] {
  cursor: grab;
}
.sample + .sample {
  margin-block-start: var(--space-2);
}
.sample-label {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  color: var(--color-muted);
  font-size: var(--text-small);
}
.sample .mobile-target {
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: var(--space-2);
}
.mobile-target span {
  color: var(--color-surface);
  background: var(--color-action);
  padding: var(--space-1) var(--space-2);
  font-size: var(--text-small);
  border-radius: var(--radius-control);
}
.mobile-primary {
  text-align: center;
  white-space: pre-wrap;
}
.sample .binding-submit {
  justify-self: start;
  inline-size: fit-content;
  max-inline-size: 100%;
}
.field-preview,
.checkbox-preview i {
  border: var(--line-thin) solid var(--color-active-line);
  border-radius: var(--radius-control);
  background: var(--color-surface);
}
.field-preview {
  padding: var(--space-2);
  min-block-size: var(--touch-target);
  color: var(--color-muted);
}
.field-preview.multiline {
  min-block-size: calc(3 * var(--touch-target));
}
.local-button {
  color: var(--color-action);
  text-align: center;
}
.checkbox-preview {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}
.checkbox-preview i {
  inline-size: var(--space-4);
  block-size: var(--space-4);
  flex: none;
}
.mobile-message {
  margin: 0;
}
</style>
