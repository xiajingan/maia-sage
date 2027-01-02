<script setup lang="ts">
import { ref } from "vue";
import type { Trigger } from "./focus-pages";
import TemplateInfo from "./TemplateInfo.vue";
import type { Template } from "../../api/automation";
const props = defineProps<{
  items: Readonly<Template["components"]>;
  disabled?: boolean;
  binding?: boolean;
  passive?: boolean;
  manual?: boolean;
  completion?: string;
  advance?: readonly Trigger[];
  requireFilled?: readonly string[];
}>();
const emit = defineEmits<{
  invoke: [button: string, values: Map<string, string | boolean>];
  edit: [];
}>();
const values = defineModel<Map<string, string | boolean>>({
  default: () => new Map<string, string | boolean>(),
});
const feedback = ref("");
const missing = ref<string[]>([]);
function change(id: string, value: string | boolean) {
  feedback.value = "";
  missing.value = missing.value.filter((key) => key !== id);
  values.value.set(id, value);
  emit("edit");
}
function unfilled(item: Template["components"][number]) {
  if (!item.required || (props.binding && item.id === "code")) return false;
  const value = values.value.get(item.id);
  return item.type === "input"
    ? typeof value !== "string" || !value.trim()
    : item.type === "checkbox" && value !== true;
}
function waiting(button: string) {
  return props.requireFilled?.includes(button) && props.items.some(unfilled);
}
function validate(button: string) {
  const item = props.items.find((c) => c.id === button);
  if (!item || props.disabled || waiting(button)) return;
  const advances = props.advance?.some((t) => t.componentId === button);
  const local = item.action === "reset" || item.action === "validate";
  const check =
    advances ||
    item.action === "validate" ||
    item.action === "next" ||
    item.action === "fill" ||
    button === props.completion;
  missing.value = check ? props.items.filter(unfilled).map((c) => c.id) : [];
  feedback.value = "";
  if (missing.value.length) {
    feedback.value = "请补全标记的必填项。";
    return;
  }
  if (item.action === "reset") reset();
  if (item.action === "validate") feedback.value = "本页填写已通过检查。";
  if (!local || advances) emit("invoke", button, values.value);
}
function reset() {
  for (const item of props.items) values.value.delete(item.id);
  emit("edit");
  missing.value = [];
  feedback.value = props.manual
    ? "已清空本页填写，未修改已保存的草稿。"
    : "已清空本页附加字段。";
}
</script>
<template>
  <template
    v-for="item in items"
    :key="item.id"
  >
    <slot
      v-if="item.type === 'info' && !binding"
      name="info"
      :item="item"
    >
      <TemplateInfo :item="item" />
    </slot>
    <slot
      v-else-if="item.type === 'contact'"
      name="contact"
      :invoke="() => validate(item.id)"
      :item="item"
    />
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
      v-else-if="item.type === 'button' && item.action === 'fill'"
      name="fill"
      :item="item"
      :invoke="() => validate(item.id)"
    >
      <button
        type="button"
        class="local-action primary mobile-primary"
        :disabled="disabled"
        @click="validate(item.id)"
      >
        {{ item.label }}
      </button>
    </slot>
    <slot
      v-else-if="binding && item.id === 'code' && item.type === 'input'"
      name="code"
      :item="item"
    />
    <slot
      v-else-if="binding && item.id === 'submit' && item.action === 'bind'"
      name="submit"
      :item="item"
    />
    <label
      v-else-if="item.type === 'input' || item.type === 'checkbox'"
      class="local-field"
      :class="{ check: item.type === 'checkbox' }"
    >
      <input
        v-if="item.type === 'checkbox'"
        type="checkbox"
        :disabled="disabled"
        :required="item.required"
        :checked="values.get(item.id) === true"
        :aria-invalid="missing.includes(item.id)"
        @change="change(item.id, ($event.target as HTMLInputElement).checked)"
      >
      <span>{{ item.label }}<small v-if="item.required">（必填）</small></span>
      <textarea
        v-if="manual && item.type === 'input'"
        :aria-label="passive ? '仅人工填写 · ' + item.label : undefined"
        rows="5"
        maxlength="2000"
        :placeholder="item.placeholder"
        autocomplete="off"
        :disabled="disabled"
        :required="item.required"
        :value="String(values.get(item.id) ?? '')"
        :aria-invalid="missing.includes(item.id)"
        @input="change(item.id, ($event.target as HTMLTextAreaElement).value)"
        @keydown.ctrl.enter.prevent="completion && validate(completion)"
      />
      <input
        v-else-if="item.type === 'input'"
        type="text"
        :aria-label="binding ? '附加输入 · ' + item.label : undefined"
        :placeholder="item.placeholder"
        autocomplete="off"
        :disabled="disabled"
        :required="item.required"
        :value="values.get(item.id) ?? ''"
        :aria-invalid="missing.includes(item.id)"
        @input="change(item.id, ($event.target as HTMLInputElement).value)"
        @keydown.enter.prevent
      >
      <small
        v-if="missing.includes(item.id)"
        class="invalid"
      >{{
        item.type === "input" ? "请填写" : "请勾选"
      }}</small>
    </label>
    <button
      v-else-if="
        item.type === 'button' &&
          ((manual && item.action === 'invoke') || item.action === 'next')
      "
      type="button"
      class="local-action"
      :class="{ 'primary mobile-primary': item.id === completion }"
      :disabled="disabled || waiting(item.id)"
      :aria-label="passive ? '仅人工操作 · ' + item.label : undefined"
      @click="validate(item.id)"
    >
      {{ item.label }}
    </button>
    <button
      v-else-if="
        item.type === 'button' &&
          (item.action === 'validate' || item.action === 'reset')
      "
      type="button"
      :aria-label="binding || passive ? '本地操作 · ' + item.label : undefined"
      class="local-action"
      :disabled="disabled"
      @click="validate(item.id)"
    >
      {{ item.label }}
    </button>
  </template>
  <small
    v-if="feedback"
    role="status"
    :class="{ invalid: missing.length }"
  >{{
    feedback
  }}</small>
</template>
<style scoped src="./template-fields.css"></style>
<style scoped>
.local-field input[type="checkbox"] {
  accent-color: var(--color-action);
  flex: none;
}
.invalid {
  color: var(--color-danger);
}
</style>
