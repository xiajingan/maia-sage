<script setup lang="ts">
import { setRecognitionMode } from "./recognition";
import ActionTextValue from "../../ui/ActionTextValue.vue";
import StructuredValue from "../../ui/StructuredValue.vue";
import { composite, initial, shapeMatches } from "../../ui/action-values";
import { computed } from "vue";
import FlowSourceOptions from "./FlowSourceOptions.vue";
import { canonicalPath, compatible } from "./action-flow";
import { typeName, fieldName, optionLabel, terminalRequirement } from "./work-labels";
import { registeredFields } from "./registered-options";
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
  describe?: (value: string) => string;
  resources: Resource[];
  reusableInputs?: ReturnType<typeof useActionFlow>["reusableInputs"];
  sources: ReturnType<typeof useActionFlow>["sources"];
}>();
const emit = defineEmits<{
  select: [id: string];
  registered: [step: MapStep, field: string, value: string];
}>();
const labels: Record<string, string> = {
  key: "按键",
  text: "文本",
  region: "识别区域",
  resource: "图片模板",
  confidence: "最低置信度",
  threshold: "最低置信度",
  count: "按键次数",
  interval_ms: "按键间隔（毫秒）",
  keys: "组合键",
  match: "点击位置",
  expect: "期望文字",
  expected_present: "期望存在",
};
function label(name: string) {
  return name === "threshold" && step.value.kind === "operation"
    ? "二值化阈值"
    : (labels[name] ?? fieldName(name));
}
const exits = computed(() =>
  Object.keys(props.op.outputs).filter(
    (key) => props.op.outputs[key] === "boolean",
  ),
);
function exitLabel(key: string) {
  if (key === "found") return "命中时退出";
  if (key === "verified") return "验证通过时退出";
  return fieldName(key) + " 为真时退出";
}
const notification = computed(
  () => step.value.kind !== "action_ref" && step.value.type === "send_webhook",
);
const fixed = computed(() => step.value.kind === "action_ref" ? [] : registeredFields(step.value.type));
function selectFixed(name: string, event: globalThis.Event) {
  const value = (event.target as globalThis.HTMLSelectElement).value;
  emit("registered", step.value, name, value);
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
          (r) => !!r.version && r.definition.content.type === param.type,
        );
        const options = props
          .sources(step.value.id, param.type)
          .filter((o) => !composite(param.type) || shapeMatches(o, param));
        const optional = Object.entries(props.inputs ?? {}).filter(
          ([, input]) => !input.required && compatible(param.type, input.type),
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
              ? options.find((o) => o.path === canonicalPath(value.value))
              : undefined,
          resource:
            value?.kind === "resource"
              ? available.find(
                  (r) =>
                    r.id === value.resourceId &&
                    r.version === value.resourceVersion,
                )
              : undefined,
          selected:
            value?.kind === "resource"
              ? value.resourceId + "/" + value.resourceVersion
              : value?.kind === "literal"
                ? "literal"
                : (value?.value ?? ""),
        };
      }),
);
const elements = computed(() =>
  Object.entries(props.op.inputs)
    .filter(([name, p]) => p.type === "string" && !notification.value && !fixed.value.includes(name))
    .map(([name]) => name),
);
function choose(name: string, event: globalThis.Event) {
  const key = (event.target as globalThis.HTMLSelectElement).value;
  const param = props.op.inputs[name]!;
  const resource = props.resources.find((r) => r.id + "/" + r.version === key);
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
  else if (resource?.version)
    map[name] = {
      kind: "resource",
      resourceId: resource.id,
      resourceVersion: resource.version,
    };
  else map[name] = { kind: "ref", value: key };
}
function toggleLoop(event: globalThis.Event) {
  if (step.value.kind !== "loop") return;
  const each = (event.target as globalThis.HTMLSelectElement).value === "each";
  if (each && elements.value[0]) {
    step.value.loop = { for_each: "", item_param: elements.value[0] };
    delete step.value.input_mapping[elements.value[0]];
  } else step.value.loop = { repeat: 3 };
}
</script>
<template>
  <fieldset v-if="step.kind === 'loop'">
    <legend>循环设置</legend>
    <label>循环方式<select
      :value="'repeat' in step.loop ? 'repeat' : 'each'"
      @change="toggleLoop"
    >
      <option value="repeat">按次数</option>
      <option
        v-if="elements.length"
        value="each"
      >逐项循环</option>
    </select></label>
    <template v-if="'for_each' in step.loop">
      <label>数组来源<select v-model="step.loop.for_each">
        <option value="">请选择</option>
        <FlowSourceOptions
          :options="
            sources(step.id, 'string').filter((o) => o.id === 'inputs')
          "
          :describe="describe"
          :selected="step.loop.for_each"
        /></select></label>
      <small>使用包含 1 至 20 个字符串的 JSON 数组。</small>
      <label>接收参数<select
        v-model="step.loop.item_param"
        @change="
          step.loop.item_param &&
            delete step.input_mapping[step.loop.item_param]
        "
      >
        <option :value="undefined">自行映射当前项</option>
        <option
          v-for="name in elements"
          :key="name"
          :value="name"
        >
          {{ label(name) }}
        </option>
      </select></label>
      <small v-if="!step.loop.item_param">请在下方至少一个文本参数中选择「当前循环 · 当前项」。</small>
    </template>
    <label v-else>最多循环次数<input
      v-model.number="step.loop.repeat"
      type="number"
      min="1"
      max="20"
      required
    ></label>
    <label data-field="提前退出">提前退出<select v-model="step.loop.until">
      <option
        v-if="step.loop.until && !exits.includes(step.loop.until)"
        :value="step.loop.until"
        disabled
      >
        {{ step.loop.until }} · 输出不可用
      </option>
      <option :value="undefined">执行全部轮次</option>
      <option
        v-for="key in exits"
        :key="key"
        :value="key"
      >
        {{ exitLabel(key) }}
      </option>
    </select></label>
  </fieldset>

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
  <small v-else-if="step.kind !== 'action_ref' && fixed.length">{{ terminalRequirement(step.type) }}</small>
  <small v-else-if="fields.length">只列出类型匹配的动作输入和可用的前序结果。<button
    type="button"
    class="text-action"
    @click="emit('select', 'inputs')"
  >
    管理动作输入 ↗
  </button></small>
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
  <small
    v-if="
      step.kind === 'operation' &&
        ['click', 'double_click', 'right_click'].includes(step.type)
    "
  >
    普通任务可点击已获准工作环境内可复核的控件。敏感提交须另获本轮授权。
  </small>
  <small
    v-if="
      step.kind === 'operation' &&
        step.type === 'key_input' &&
        op.inputs.key?.enum?.includes('enter')
    "
  >
    回车仅用于获准的发送或绑定提交，按键次数请留空或设为 1。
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
      v-if="fixed.includes(name)"
      :data-field="name"
    >{{ label(name) }}
      <select
        :value="value?.kind === 'literal' ? value.value : ''"
        :disabled="!param.enum?.length"
        required
        @change="selectFixed(name, $event)"
      >
        <option
          disabled
          value=""
        >请选择</option>
        <option
          v-for="option in param.enum"
          :key="option"
          :value="option"
        >{{ optionLabel(name, option) }}</option>
      </select>
      <small v-if="op.inputDescriptions?.[name]">{{ op.inputDescriptions[name] }}</small>
    </label>
    <label
      v-else-if="name === 'by' && step.kind === 'operation'"
      data-field="by"
    >识别方式
      <select
        :value="value?.kind === 'literal' ? value.value : ''"
        required
        @change="
          setRecognitionMode(step, ($event.target as HTMLSelectElement).value)
        "
      >
        <option
          disabled
          value=""
        >请选择</option>
        <option
          v-for="mode in param.enum"
          :key="mode"
          :value="mode"
        >
          {{ optionLabel(name, mode) }}
        </option>
      </select>
    </label>
    <fieldset
      v-else-if="
        step.kind !== 'loop' ||
          !('item_param' in step.loop) ||
          step.loop.item_param !== name
      "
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
        <ul v-if="param.fields">
          <li
            v-for="(field, key) in param.fields"
            :key="key"
          >
            <code>{{ key }}</code> · {{ typeName(field.type) }} · {{ field.required ? "必填" : "可选" }}
            <small v-if="field.description">{{ field.description }}</small>
          </li>
        </ul>
        <small v-else-if="param.items">每一项 · {{ typeName(param.items.type) }}</small>
      </details>
      <small v-if="param.minimum !== undefined && param.maximum !== undefined">范围 {{ param.minimum }} 至 {{ param.maximum }}</small>
      <small v-if="op.contract?.defaults[name] !== undefined">
        默认值 {{ optionLabel(name, op.contract.defaults[name]) }}
      </small>
      <small v-if="op.inputDescriptions?.[name]">{{
        op.inputDescriptions[name]
      }}</small>
      <label>{{ label(name) }}来源
        <select
          :value="selected"
          :required="param.required"
          @change="choose(name, $event)"
        >
          <option value="">请选择</option>
          <option
            v-if="!['image', 'region', 'match'].includes(param.type)"
            value="literal"
          >
            常量
          </option>
          <optgroup
            v-if="available.length"
            label="插件资源"
          >
            <option
              v-for="r in available"
              :key="r.id + '/' + r.version"
              :value="r.id + '/' + r.version"
            >
              {{ r.definition.name }} · v{{ r.version
              }}{{ r.pendingFor ? "（待发布副本）" : "" }}
            </option>
          </optgroup>
          <FlowSourceOptions
            :options="options"
            :describe="describe"
            :selected="value?.kind === 'ref' ? value.value : undefined"
          />
          <optgroup
            v-if="reusable.length"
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
                i.default === undefined &&
                canonicalPath(selected) !== '$input.' + key,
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
            {{ value.resourceId }} · v{{ value.resourceVersion }}（不可用）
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
      <small v-if="param.type === 'match' && !options.length">请先添加可返回匹配位置的定位步骤，且不要在前序条件中跳过该步骤。</small>
      <small
        v-if="['image', 'region'].includes(param.type) && !available.length"
      >请先在插件资源中发布相应资源。</small>
      <template v-if="value?.kind === 'literal'">
        <StructuredValue
          v-if="composite(param.type)"
          v-model="value.value"
          :shape="param"
          label="常量值"
        />
        <label v-else>常量值
          <select
            v-if="param.enum"
            v-model="value.value"
          >
            <option
              v-for="v in param.enum"
              :key="v"
              :value="v"
            >
              {{ optionLabel(name, v) }}
            </option>
          </select>
          <select
            v-else-if="param.type === 'boolean'"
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
        v-if="source && !source.path.startsWith('$loop.')"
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
