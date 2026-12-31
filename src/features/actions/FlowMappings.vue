<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import ActionTextValue from "../../ui/ActionTextValue.vue";
import StructuredValue from "../../ui/StructuredValue.vue";
import { composite, initial, shapeMatches } from "../../ui/action-values";
import { computed } from "vue";
import { controlGroups } from "../automation/template-bindings";
import FlowSourceOptions from "./FlowSourceOptions.vue";
import { compatible } from "./action-flow";
import {
  typeName,
  fieldName,
  optionLabel,
  terminalRequirement,
} from "./work-labels";

import type {
  Flow,
  MapStep,
  Target,
  Resource,
  useActionFlow,
} from "./action-flow";
const step = defineModel<MapStep>({ required: true });

const props = defineProps<{
  inputs?: Flow["inputs"];
  op: Target;
  controlLabels?: Record<string, string>;
  describe?: (value: string) => string;
  resources: Resource[];
  reusableInputs?: ReturnType<typeof useActionFlow>["reusableInputs"];
  sources: ReturnType<typeof useActionFlow>["sources"];
}>();
const emit = defineEmits<{
  select: [id: string];
}>();
function label(name: string) {
  return name === "target" ? "点击位置" : fieldName(name);
}
const notification = computed(
  () => step.value.kind !== "action_ref" && step.value.type === "send_webhook",
);
function selectFixed(name: string, event: globalThis.Event) {
  const value = (event.target as globalThis.HTMLSelectElement).value;
  if (value) step.value.input_mapping[name] = { kind: "literal", value };
  else delete step.value.input_mapping[name];
}
function setNotification(event: globalThis.Event) {
  step.value.input_mapping.notification = {
    kind: "literal",
    value: (event.target as globalThis.HTMLInputElement).value,
  };
}
const fields = computed(() =>
  notification.value
    ? []
    : Object.entries(props.op.inputs).map(([name, param]) => {
        const value = step.value.input_mapping[name];
        const available = props.resources.filter(
          (r) => r.published && r.definition.content.type === param.type,
        );
        const options = props
          .sources(step.value.id, param.type, undefined, !param.required)
          .filter((o) => !composite(param.type) || shapeMatches(o, param));
        const optional = Object.entries(props.inputs ?? {}).filter(
          ([key, input]) =>
            !input.required &&
            compatible(param.type, input.type) &&
            !options.some((o) => o.path === "$input." + key),
        );
        return {
          reusable: props.reusableInputs?.(step.value.id, param) ?? [],
          optional,
          name,
          param,
          value,
          available,
          options,
          source:
            value?.kind === "ref"
              ? options.find((o) => o.path === value.value)
              : undefined,
          resource:
            value?.kind === "resource"
              ? available.find((r) => r.id === value.resourceId)
              : undefined,
          selected:
            value?.kind === "resource"
              ? value.resourceId
              : value?.kind === "literal"
                ? "literal"
                : (value?.value ?? ""),
        };
      }),
);
function choose(name: string, event: globalThis.Event) {
  const key = (event.target as globalThis.HTMLSelectElement).value;
  const param = props.op.inputs[name]!;
  const resource = props.resources.find((r) => r.id === key);
  const map = step.value.input_mapping;
  if (key.startsWith("copy:")) {
    const entry = props
      .reusableInputs?.(step.value.id, param)
      .find((item) => item.key === key);
    if (entry) map[name] = JSON.parse(JSON.stringify(entry.mapping));
    return;
  }
  if (!key) delete map[name];
  else if (key === "literal")
    map[name] = {
      kind: "literal",
      value: composite(param.type)
        ? initial(param.type)
        : (props.op.contract?.defaults[name] ??
          param.enum?.[0] ??
          (param.type === "boolean"
            ? false
            : param.type === "string"
              ? ""
              : (param.minimum ?? 0))),
    };
  else if (resource?.published)
    map[name] = {
      kind: "resource",
      resourceId: resource.id,
    };
  else map[name] = { kind: "ref", value: key };
}
</script>
<template>
  <fieldset
    v-if="notification"
    data-field="notification"
  >
    <legend>通知代号（必填）</legend>
    <label>预先批准的通知代号
      <input
        type="text"
        maxlength="48"
        required
        :value="
          step.input_mapping.notification?.kind === 'literal'
            ? step.input_mapping.notification.value
            : ''
        "
        @input="setNotification"
      >
    </label>
    <small>使用终端管理员配置的通知代号。不能填写网址或引用变量。</small>
  </fieldset>
  <small
    v-else-if="step.kind === 'operation' && terminalRequirement(step.type)"
  >{{ terminalRequirement(step.type) }}</small>
  <button
    v-else-if="fields.length"
    type="button"
    class="text-action"
    @click="emit('select', 'inputs')"
  >
    管理动作输入 ↗
  </button>
  <p
    v-else
    class="muted"
  >
    {{
      step.kind === "action_ref"
        ? "此子动作无需传入参数。"
        : "此操作无需填写参数。"
    }}
  </p>
  <small v-if="step.kind === 'operation' && step.type === 'click'">
    普通任务可点击已获准工作环境内可复核的控件。敏感提交须另获本轮授权。
  </small>
  <small
    v-if="
      step.kind === 'operation' &&
        step.type === 'key_input' &&
        op.inputs.key?.enum?.includes('enter')
    "
  >
    回车仅用于获准的发送或绑定提交。
  </small>
  <template
    v-for="{
      name,
      param,
      optional,
      reusable,
      value,
      available,
      options,
      selected,
      source,
      resource,
    } in fields"
    :key="name"
  >
    <label
      v-if="param.enum"
      :data-field="name"
    >{{ label(name) }}
      <select
        :value="
          value?.kind === 'literal'
            ? value.value
            : (op.contract?.defaults[name] ?? '')
        "
        :disabled="!param.enum.length || (param.enum.length === 1 && value?.kind === 'literal' && value.value === param.enum[0])"
        :required="param.required"
        @change="selectFixed(name, $event)"
      >
        <option
          :disabled="param.required"
          value=""
        >
          {{ param.required ? "请选择" : "使用默认值" }}
        </option>
        <template v-if="name === 'control'">
          <optgroup
            v-for="group in controlGroups(param.enum, controlLabels ?? {})"
            :key="group.label"
            :label="group.label"
          >
            <option
              v-for="entry in group.items"
              :key="entry.value"
              :value="entry.value"
            >
              {{ entry.label }}
            </option>
          </optgroup>
        </template>
        <template v-else>
          <option
            v-for="option in param.enum"
            :key="option"
            :value="option"
          >
            {{ optionLabel(name, option) }}
          </option>
        </template>
      </select>
      <small v-if="op.inputDescriptions?.[name]">{{
        op.inputDescriptions[name]
      }}</small>
      <small v-if="!param.enum.length && name === 'control'">没有共同可用的控件，请检查关联模板和组件映射。</small>
      <small v-if="param.enum.length === 1">当前授权目录仅允许此选项。</small>
    </label>
    <details
      v-else-if="param.type === 'frame' && !param.required"
      :open="!!value"
      :data-field="name"
    >
      <summary>使用已有截图</summary>
      <label>取样画面<select
        :value="selected"
        @change="choose(name, $event)"
      >
        <option value="">实时画面（默认）</option>
        <FlowSourceOptions
          :options="options"
          :selected="value?.kind === 'ref' ? value.value : undefined"
          :describe="describe"
        /></select></label>
      <small>同一截图只匹配一次。需要重取画面时，请重试包含截图的只读定位子动作。</small>
    </details>
    <fieldset
      v-else
      :data-field="name"
    >
      <legend>
        {{ label(name) }} · {{ typeName(param.type)
        }}{{ param.required ? "（必填）" : "（可选）" }}
      </legend>
      <small v-if="label(name) !== name"><code>{{ name }}</code></small>
      <details
        v-if="composite(param.type)"
        open
      >
        <summary>Payload 结构</summary>
        <RecordList
          v-if="param.fields"
          compact
        >
          <RecordItem
            v-for="(field, key) in param.fields"
            :key="key"
          >
            <code>{{ key }}</code> · {{ typeName(field.type) }} ·
            {{ field.required ? "必填" : "可选" }}
            <small v-if="field.description">{{ field.description }}</small>
          </RecordItem>
        </RecordList>
        <small v-else-if="param.items">每一项 · {{ typeName(param.items.type) }}</small>
      </details>
      <small v-if="param.minimum !== undefined && param.maximum !== undefined">范围 {{ param.minimum }} 至 {{ param.maximum }}</small>
      <small v-if="op.contract?.defaults[name] !== undefined">
        默认值 {{ optionLabel(name, op.contract.defaults[name]) }}
      </small>
      <small v-if="op.inputDescriptions?.[name]">{{
        op.inputDescriptions[name]
      }}</small>
      <label>{{ label(name)
             }}{{
               [
                 "string",
                 "number",
                 "integer",
                 "boolean",
                 "object",
                 "array",
               ].includes(param.type)
                 ? "来源"
                 : ""
             }}
        <select
          :value="selected"
          :required="param.required"
          @change="choose(name, $event)"
        >
          <option value="">请选择</option>
          <option
            v-if="
              [
                'string',
                'integer',
                'number',
                'boolean',
                'array',
                'object',
              ].includes(param.type)
            "
            value="literal"
          >
            常量
          </option>
          <optgroup
            v-if="available.length"
            label="执行资源"
          >
            <option
              v-for="r in available"
              :key="r.id"
              :value="r.id"
            >
              {{ r.definition.name }}
            </option>
          </optgroup>
          <FlowSourceOptions
            :options="options"
            :describe="describe"
            :selected="value?.kind === 'ref' ? value.value : undefined"
          />
          <optgroup
            v-if="
              reusable.length &&
                ![
                  'image',
                  'region',
                  'match',
                  'frame',
                  'control',
                  'window',
                ].includes(param.type)
            "
            label="复用前序步骤的输入（复制映射）"
          >
            <option
              v-for="entry in reusable"
              :key="entry.key"
              :value="entry.key"
            >
              {{ entry.label }} ·
              {{
                entry.mapping.kind === "ref"
                  ? (describe?.(entry.mapping.value) ?? entry.mapping.value)
                  : entry.mapping.kind === "literal"
                    ? "常量"
                    : "资源"
              }}
            </option>
          </optgroup>
          <option
            v-for="[key, input] in optional.filter(
              ([key, i]) =>
                i.default === undefined && selected !== '$input.' + key,
            )"
            :key="key"
            disabled
            :value="'$input.' + key"
          >
            动作输入 · {{ input.label || fieldName(key) }}（可选，需设置默认值）
          </option>
          <option
            v-if="value?.kind === 'resource' && !resource"
            :value="selected"
            disabled
          >
            {{ value.resourceId }}（不可用）
          </option>
        </select>
      </label>
      <button
        v-if="optional.some(([, item]) => item.default === undefined)"
        class="text-action"
        type="button"
        @click="emit('select', 'inputs')"
      >
        前往动作输入设置默认值 ↗
      </button>
      <small v-if="param.type === 'match' && !options.length">请先添加可返回点击目标的定位步骤。</small>
      <small v-if="source?.nullable && param.required">未找到将失败。需要继续或回退时，请先判断是否找到。</small>
      <small
        v-if="['image', 'region'].includes(param.type) && !available.length"
      >请先在执行资源中发布相应资源。</small>
      <template v-if="value?.kind === 'literal'">
        <StructuredValue
          v-if="composite(param.type)"
          v-model="value.value"
          :shape="param"
          label="常量值"
        />
        <label v-else>常量值
          <select
            v-if="param.type === 'boolean'"
            v-model="value.value"
          >
            <option :value="true">是</option>
            <option :value="false">否</option>
          </select>
          <ActionTextValue
            v-else-if="
              param.type === 'string' &&
                (step.kind === 'action_ref' ||
                  (step.type === 'paste' && name === 'text'))
            "
            v-model="value.value"
            rows="3"
            :required="param.required"
          />
          <input
            v-else
            v-model="value.value"
            :type="param.type === 'string' ? 'text' : 'number'"
            :min="param.minimum"
            :max="param.maximum"
            :step="param.type === 'integer' ? 1 : 'any'"
            :required="param.required"
          >
        </label>
      </template>
      <a
        v-if="source"
        href="#flow-drawer"
        class="flow-jump"
        @click.prevent="emit('select', source.id)"
      >
        查看来源 · {{ describe?.(source.path) ?? source.id }} ↗
      </a>
      <details v-if="source">
        <summary>技术路径</summary>
        <code>{{ value?.kind === "ref" ? value.value : source.path }}</code>
      </details>
    </fieldset>
  </template>
</template>
