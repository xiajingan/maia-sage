<script setup lang="ts">
import { computed } from "vue";
import type {
  MapStep,
  Operation,
  Resource,
  useActionFlow,
} from "./action-flow";
const step = defineModel<MapStep>({ required: true });
const props = defineProps<{
  op: Operation;
  describe?: (value: string) => string;
  resources: Resource[];
  sources: ReturnType<typeof useActionFlow>["sources"];
}>();
const emit = defineEmits<{ select: [id: string] }>();
const labels: Record<string, string> = {
  key: "按键",
  text: "文本",
  region: "识别区域",
  resource: "图片模板",
  confidence: "最低置信度",
  match: "点击位置",
  expect: "期望文字",
};
const fields = computed(() =>
  Object.entries(props.op.inputs).map(([name, param]) => {
    const value = step.value.input_mapping[name];
    const available = props.resources.filter(
      (r) => !!r.version && r.definition.content.type === param.type,
    );
    const options = props.sources(step.value.id, param.type);
    return {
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
    .filter(([, p]) => p.type === "string")
    .map(([name]) => name),
);
function choose(name: string, event: globalThis.Event) {
  const key = (event.target as globalThis.HTMLSelectElement).value;
  const param = props.op.inputs[name]!;
  const resource = props.resources.find((r) => r.id + "/" + r.version === key);
  const map = step.value.input_mapping;
  if (!key) delete map[name];
  else if (key === "literal")
    map[name] = {
      kind: "literal",
      value:
        param.enum?.[0] ??
        (param.type === "boolean"
          ? false
          : param.type === "string"
            ? ""
            : (param.minimum ?? 0)),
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
        <option
          v-for="item in sources(step.id, 'string').filter(
            (o) => o.id === 'inputs',
          )"
          :key="item.path"
        >
          {{ item.path }}
        </option>
      </select></label>
      <small>使用包含 1 至 20 个字符串的 JSON 数组。</small>
      <label>接收参数<select
        v-model="step.loop.item_param"
        @change="delete step.input_mapping[step.loop.item_param!]"
      >
        <option
          v-for="name in elements"
          :key="name"
        >{{ name }}</option>
      </select></label>
    </template>
    <label v-else>最多循环次数<input
      v-model.number="step.loop.repeat"
      type="number"
      min="1"
      max="20"
      required
    ></label>
    <label>提前退出<select v-model="step.loop.until">
      <option :value="undefined">执行全部轮次</option>
      <option
        v-if="op.outputs.found"
        value="found"
      >命中时退出</option>
      <option
        v-if="op.outputs.verified"
        value="verified"
      >
        验证通过时退出
      </option>
    </select></label>
  </fieldset>
  <h3>输入参数</h3>
  <p
    v-if="!fields.length"
    class="muted"
  >
    执行账号与目标窗口由授权会话提供。
  </p>
  <template
    v-for="{
      name,
      param,
      value,
      available,
      options,
      selected,
      source,
      resource,
    } in fields"
    :key="name"
  >
    <fieldset
      v-if="
        step.kind !== 'loop' ||
          !('item_param' in step.loop) ||
          step.loop.item_param !== name
      "
      :data-field="name"
    >
      <legend>
        {{ labels[name] ?? name }} · {{ param.type
        }}{{ param.required ? "（必填）" : "" }}
      </legend>
      <label>{{ labels[name] ?? name }}来源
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
          <option
            v-for="r in available"
            :key="r.id + '/' + r.version"
            :value="r.id + '/' + r.version"
          >
            {{ r.definition.name }} · v{{ r.version
            }}{{ r.pendingFor ? "（待发布副本）" : "" }}
          </option>
          <option
            v-for="o in options"
            :key="o.path"
            :value="o.path"
          >
            {{ describe?.(o.path) ?? o.path }} · {{ o.type }}
          </option>
          <option
            v-if="value?.kind === 'resource' && !resource"
            :value="selected"
            disabled
          >
            {{ value.resourceId }} · v{{ value.resourceVersion }}（不可用）
          </option>
          <option
            v-if="value?.kind === 'ref' && !source"
            :value="selected"
            disabled
          >
            {{ value.value }}（不可用）
          </option>
        </select>
      </label>
      <small
        v-if="['image', 'region'].includes(param.type) && !available.length"
      >请先在插件资源中发布相应资源。</small>
      <template v-if="value?.kind === 'literal'">
        <label>常量值
          <select
            v-if="param.enum"
            v-model="value.value"
          >
            <option
              v-for="v in param.enum"
              :key="v"
            >{{ v }}</option>
          </select>
          <select
            v-else-if="param.type === 'boolean'"
            v-model="value.value"
          >
            <option :value="true">是</option>
            <option :value="false">否</option>
          </select>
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
      <button
        v-if="source"
        type="button"
        class="text-action"
        @click="emit('select', source.id)"
      >
        查看来源 · {{ describe?.(source.path) ?? source.id }} ↗
      </button>
      <details v-if="source">
        <summary>技术路径</summary>
        <code>{{ source.path }}</code>
      </details>
    </fieldset>
  </template>
</template>
