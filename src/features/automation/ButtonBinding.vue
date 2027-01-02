<script setup lang="ts">
import {
  fillSources,
  setAdvance,
  type FocusCatalog,
  type Page,
} from "./focus-pages";
import { computed } from "vue";
import type {
  Operation,
  Template,
  TemplateComponent,
} from "../../api/automation";
import {
  required,
  resolveOperation,
  sources,
  unbind,
  usable,
} from "./followup";
const props = defineProps<{
  template: Template;
  item: Template["components"][number];
  operations: Operation[];
  components: TemplateComponent[];
  readOnly: boolean;
  actions: NonNullable<FocusCatalog["componentActions"]>;
  page?: Page;
}>();
const emit = defineEmits<{ locate: [id: string] }>();
const binding = computed(() =>
  props.template.bindings?.find((b) => b.button === props.item.id),
);
const fixed = computed(() => props.item.action === "bind");
const operation = computed(() =>
  fixed.value
    ? props.operations.find((op) => op.purpose === "account_binding")
    : binding.value && resolveOperation(binding.value, props.operations),
);
const localActions = computed(() =>
  props.actions.filter(
    (a) =>
      a.componentType === "button" &&
      a.action !== "invoke" &&
      (a.action !== "fill" || !props.template.components.some((c) => c.action === "bind")) &&
      (props.page || a.action === "validate" || a.action === "reset"),
  ),
);
const choices = computed(() => fillSources(props.template, props.item.id));
const selected = computed(() =>
  props.item.action === "invoke" || fixed.value
    ? (operation.value?.id ?? "")
    : props.item.action,
);
const inputs = computed(() =>
  operation.value?.inputs.map((input) => {
    const path =
      input.key === "code" ? props.item.source ?? "code.value" : binding.value?.inputs[input.key];
    const options = sources(
      props.template,
      input.type,
      props.components,
      props.item.id,
    ).filter((s) => !fixed.value || s.path === "code.value");
    return {
      ...input,
      path,
      options,
      source: options.find((o) => o.path === path),
    };
  }),
);
function changeAction(select: globalThis.HTMLSelectElement) {
  const value = select.value;
  select.value = selected.value ?? "";
  if (props.readOnly || fixed.value) return;
  const item = props.item;
  const template = props.template;
  const local = localActions.value.find((a) => a.action === value);
  if (local && local.action !== "open") {
    if (
      binding.value &&
      !globalThis.confirm("切换操作将解除接口映射。确定切换？")
    )
      return;
    if (item.action === "invoke") unbind(template, item.id);
    if (
      item.label === "检查填写" ||
      localActions.value.some((a) => a.name === item.label)
    )
      item.label = local.name;
    if (local.action === "fill" && template.purpose !== "customer_followup")
      item.source = "task.text";
    else delete item.source;
    if (props.page) {
      if (local.action === "next") setAdvance(props.page, item.id, "click");
      else if (item.action === "next") setAdvance(props.page, item.id);
    }
    item.action = local.action;
    return;
  }
  const op = props.operations.find((o) => o.id === value);
  if (
    !op ||
    usable(op, template) ||
    op.id === "mud.account.bind" ||
    op === operation.value
  )
    return;
  const inputs = binding.value?.inputs ??
    template.bindings?.[0]?.inputs ?? { notes: "" };
  if (
    binding.value &&
    !globalThis.confirm("改为「" + op.name + "」？仅保留同类型的映射。")
  )
    return;
  template.bindings =
    template.bindings?.filter((b) => b.button !== item.id) ?? [];
  if (item.action === "next" && props.page) setAdvance(props.page, item.id);
  if (
    item.label === "检查填写" ||
    localActions.value.some((a) => a.name === item.label)
  )
    item.label = op.name;
  delete item.source;
  item.action = "invoke";
  template.bindings?.push({
    button: item.id,
    operation: { id: op.id },
    inputs: { ...inputs },
  });
}
function selectSource(value: string) {
  const item = props.item;
  if (
    !props.readOnly &&
    item.action === "fill" &&
    choices.value.some((c) => c.path === value)
  )
    item.source = value;
}
function map(key: string, value: string) {
  if (!binding.value || props.readOnly || fixed.value) return;
  const inputs = binding.value.inputs;
  if (key === "notes") inputs.notes = value;
  if (key === "needsFollowUp") {
    if (value) inputs.needsFollowUp = value;
    else delete inputs.needsFollowUp;
  }
}
</script>
<template>
  <label class="mapping">按钮操作
    <select
      :value="selected"
      :disabled="readOnly || fixed"
      @change="changeAction($event.target as HTMLSelectElement)"
    >
      <option
        v-if="!selected"
        value=""
        disabled
      >请选择接口</option>
      <optgroup
        v-if="!fixed"
        label="组件操作"
      >
        <option
          v-for="entry in localActions"
          :key="entry.action"
          :value="entry.action"
          :title="entry.description"
        >
          {{ entry.name }}
        </option>
      </optgroup>
      <optgroup label="表单提交接口">
        <option
          v-for="op in operations"
          :key="op.id"
          :value="op.id"
          :disabled="!!usable(op, template, item.action)"
        >
          {{ op.name
          }}{{
            usable(op, template, item.action)
              ? " · " + usable(op, template, item.action)
              : ""
          }}
        </option>
      </optgroup>
    </select>
    <small v-if="operation">{{ operation.effect }}</small>
    <small
      v-else-if="item.action === 'invoke' || fixed"
      class="warning"
    >当前接口不可用，请刷新目录。</small>
    <small v-else>{{
      localActions.find((a) => a.action === item.action)?.description
    }}</small>
  </label>
  <label
    v-if="item.action === 'fill'"
    class="mapping"
  >
    填入来源
    <select
      aria-label="填入来源"
      :disabled="readOnly"
      :value="item.source ?? ''"
      @change="selectSource(($event.target as HTMLSelectElement).value)"
    >
      <option
        value=""
        disabled
      >选择本页或前页的文本</option>
      <option
        v-if="item.source && !choices.some((s) => s.path === item.source)"
        :value="item.source"
        disabled
      >
        来源不可用，请重新选择
      </option>
      <option
        v-for="s in choices"
        :key="s.path"
        :value="s.path"
      >
        {{ s.label }}
      </option>
    </select>
  </label>
  <template v-if="operation">
    <h3>参数映射</h3>
    <div
      v-for="input in inputs"
      :key="input.key"
      class="mapping"
    >
      <label class="mapping">
        <span>{{ input.name }}
          <small>{{ input.type === "string" ? "文本" : "布尔值" }} ·
            {{ required(template, input) ? "必填" : "选填" }}</small></span>
        <select
          :value="input.path ?? ''"
          :aria-label="input.name + '来源'"
          :disabled="readOnly || fixed"
          @change="map(input.key, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">
            {{ required(template, input) ? "选择组件输出" : "不映射" }}
          </option>
          <option
            v-if="input.path && !input.source"
            :value="input.path"
            disabled
          >
            来源不可用，请重新选择
          </option>
          <option
            v-for="option in input.options"
            :key="option.path"
            :value="option.path"
            :title="option.description"
          >
            {{ option.label }} · {{ option.name
            }}{{
              template.components.some(
                (c) => c.label === option.label && c.id !== option.id,
              )
                ? "（" + option.id + "）"
                : ""
            }}
          </option>
        </select>
      </label>
      <small>{{ input.description }}</small>
      <button
        v-if="input.source"
        type="button"
        class="text-action"
        :aria-label="'定位' + input.name + '来源组件'"
        @click="emit('locate', input.source.id)"
      >
        定位来源组件
      </button>
    </div>
  </template>
</template>
<style scoped>
.mapping {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
}
.mapping > button {
  justify-self: start;
  padding: 0;
}
h3 {
  border-block-start: var(--line-thin) solid var(--color-line);
  padding-block-start: var(--space-3);
  font-size: var(--text-body);
}
</style>
