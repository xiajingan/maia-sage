<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import FlowCondition from "./FlowCondition.vue";
import FlowMappings from "./FlowMappings.vue";
import StatusText from "../../ui/StatusText.vue";
import {
  useActionFlow,
  scalarTypes,
  type Flow,
  type Operation,
  type Resource,
  type Step,
} from "./action-flow";
import "./work-plugins.css";
const props = defineProps<{
  operations: Operation[];
  resources: Resource[];
  readOnly?: boolean;
}>();
const flow = defineModel<Flow>({ required: true });
const selected = ref("inputs");
const inspector = useTemplateRef("inspector");
const {
  sources,
  consumers,
  produced,
  operation,
  move,
  issues,
  insert,
  copy,
  remove,
} = useActionFlow(
  flow,
  () => props.operations,
  () => props.resources,
);
const index = computed(() =>
  flow.value.steps.findIndex((s) => s.id === selected.value),
);
const step = computed(() => flow.value.steps[index.value]);
const title = (s: Step) =>
  s.kind === "condition" ? "条件判断" : (operation(s.type)?.name ?? s.type);
const nodes = computed(() => [
  {
    id: "inputs",
    num: "入",
    name: "Action 输入",
    tag: "任务参数",
    summary: Object.keys(flow.value.inputs).join(" · ") || "暂无输入",
  },
  ...flow.value.steps.map((s, i) => ({
    id: s.id,
    num: String(i + 1).padStart(2, "0"),
    name: title(s),
    tag:
      s.kind === "condition"
        ? "判断"
        : s.kind === "loop"
          ? "循环"
          : operation(s.type)?.scope === "common"
            ? "通用"
            : "企微专属",
    summary:
      s.kind === "condition"
        ? s.condition.clauses
            .map((c) => c.source)
            .join(s.condition.logic === "and" ? " 且 " : " 或 ")
        : [
            s.kind === "loop"
              ? "for_each" in s.loop
                ? "逐项循环"
                : "最多 " + s.loop.repeat + " 次"
              : "",
            ...Object.values(s.input_mapping).map((m) =>
              m.kind === "resource"
                ? (props.resources.find(
                    (r) =>
                      r.id === m.resourceId && r.version === m.resourceVersion,
                  )?.definition.name ?? m.resourceId) +
                  " v" +
                  m.resourceVersion
                : String(m.value),
            ),
          ]
            .filter(Boolean)
            .join(" · ") || s.id,
  })),
  {
    id: "outputs",
    num: "出",
    name: "Action 输出",
    tag: "返回结果",
    summary: Object.keys(flow.value.outputs).join(" · ") || "暂无输出",
  },
]);
async function select(id: string) {
  selected.value = id;
  await nextTick();
  inspector.value?.focus();
}
function focusIssue() {
  const issue = issues.value[0];
  if (issue) void select(issue.id);
  return !!issue;
}
const newKey = ref("");
const type = ref("");
const nextKind = ref<Step["kind"]>("operation");
const canAdd = computed(
  () =>
    /^[a-z][a-z0-9_]{0,47}$/.test(newKey.value) &&
    !(
      newKey.value in
      (selected.value === "inputs" ? flow.value.inputs : flow.value.outputs)
    ),
);
function addParam() {
  if (!canAdd.value) return;
  if (selected.value === "inputs")
    flow.value.inputs[newKey.value] = { type: "string", required: true };
  else flow.value.outputs[newKey.value] = { type: "boolean", source: "" };
  newKey.value = "";
}
function addStep() {
  const steps = flow.value.steps;
  const next = insert(
    selected.value === "outputs" ? steps.length : Math.max(index.value + 1, 1),
    nextKind.value,
    type.value,
  );
  if (next) void select(next.id);
}
function duplicate() {
  const next = copy(selected.value);
  if (next) void select(next.id);
}
function drop() {
  const previous = flow.value.steps[index.value - 1];
  remove(selected.value);
  void select(previous?.id ?? "inputs");
}
const candidates = computed(() =>
  props.operations.filter(
    (o) =>
      o.id !== "open_qiwei" &&
      (nextKind.value !== "loop" || o.retry === "read_only"),
  ),
);
defineExpose({ focusIssue });
</script>
<template>
  <div class="flow-grid">
    <section
      class="panel notice flow-column"
      aria-label="步骤流程"
    >
      <div class="flow-bar">
        <h2>步骤流程</h2>
        <small>选择节点查看参数传递</small>
      </div>
      <div class="flow-path">
        <button
          v-for="node in nodes"
          :key="node.id"
          type="button"
          class="flow-node"
          :aria-pressed="node.id === selected"
          @click="select(node.id)"
        >
          <span>{{ node.num }}</span><span><strong>{{ node.name }}</strong><small>{{ node.summary }}</small></span>
          <StatusText
            :label="issues.some((i) => i.id === node.id) ? '待修正' : node.tag"
            :tone="
              issues.some((i) => i.id === node.id)
                ? 'warning'
                : node.id === selected
                  ? 'success'
                  : 'neutral'
            "
          />
        </button>
      </div>
      <fieldset v-if="!readOnly && flow.steps.length < 32">
        <legend>
          {{
            step
              ? "在此步骤后插入"
              : selected === "inputs"
                ? "在打开企微后插入"
                : "在末尾添加"
          }}
        </legend>
        <label>步骤类型<select
          v-model="nextKind"
          @change="type = ''"
        >
          <option value="operation">操作</option>
          <option value="condition">判断</option>
          <option value="loop">循环</option>
        </select></label>
        <label v-if="nextKind !== 'condition'">选择操作<select v-model="type">
          <option value="">请选择</option>
          <optgroup
            v-for="scope in ['common', 'environment']"
            :key="scope"
            :label="scope === 'common' ? '通用' : '企微专属'"
          >
            <option
              v-for="op in candidates.filter((o) => o.scope === scope)"
              :key="op.id"
              :value="op.id"
              :disabled="!op.available"
            >
              {{ op.name }}{{ op.available ? "" : "（暂不可用）" }}
            </option>
          </optgroup>
        </select></label>
        <button
          type="button"
          :disabled="nextKind !== 'condition' && !type"
          @click="addStep"
        >
          插入步骤
        </button>
      </fieldset>
      <small v-else-if="!readOnly">每个动作最多 32 个步骤。</small>
    </section>
    <fieldset
      ref="inspector"
      :disabled="readOnly"
      tabindex="-1"
      class="panel notice flow-column"
      aria-label="参数检查器"
    >
      <div class="flow-bar">
        <h2>{{ nodes.find((n) => n.id === selected)?.name }}</h2>
        <small>{{ step?.id }}</small>
      </div>
      <p
        v-for="issue in issues.filter((i) => i.id === selected)"
        :key="issue.field"
        role="alert"
        class="authoring-issue"
      >
        {{ issue.field }} · {{ issue.message }}
      </p>
      <template v-if="selected === 'inputs'">
        <label>动作名称<input
          v-model="flow.name"
          required
        ></label>
        <label>工作环境<select v-model="flow.environment">
          <option value="wecom">企业微信</option>
        </select></label>
        <fieldset
          v-for="(input, key) in flow.inputs"
          :key="key"
        >
          <legend>{{ key }}</legend>
          <label>显示名称<input v-model="input.label"></label>
          <label>类型<select
            v-model="input.type"
            @change="delete input.default"
          >
            <option
              v-for="scalar in scalarTypes"
              :key="scalar"
            >
              {{ scalar }}
            </option>
          </select></label>
          <label class="flow-check"><input
            v-model="input.required"
            type="checkbox"
          >必填</label>
          <label>默认值<select
            v-if="input.type === 'boolean'"
            v-model="input.default"
          >
            <option :value="undefined">不设置</option>
            <option :value="true">是</option>
            <option :value="false">否</option>
          </select>
            <input
              v-else
              :key="input.type"
              v-model="input.default"
              :type="input.type === 'string' ? 'text' : 'number'"
              :step="input.type === 'integer' ? 1 : 'any'"
              @change="input.default === '' && delete input.default"
            ></label>
          <button
            v-for="link in consumers('$input.' + key)"
            :key="link.id + link.field"
            type="button"
            class="text-action"
            @click="select(link.id)"
          >
            {{ key }} → {{ link.id }} · {{ link.field }} ↗
          </button>
          <button
            type="button"
            @click="delete flow.inputs[key]"
          >
            移除输入
          </button>
        </fieldset>
      </template>
      <template v-else-if="selected === 'outputs'">
        <fieldset
          v-for="(out, key) in flow.outputs"
          :key="key"
        >
          <legend>{{ key }}</legend>
          <label>类型<select v-model="out.type">
            <option
              v-for="scalar in scalarTypes"
              :key="scalar"
            >
              {{ scalar }}
            </option>
          </select></label>
          <label>返回来源<select v-model="out.source">
            <option value="">选择输入或步骤输出</option>
            <option
              v-for="source in sources('outputs', out.type)"
              :key="source.path"
            >
              {{ source.path }}
            </option>
          </select></label>
          <button
            type="button"
            @click="delete flow.outputs[key]"
          >
            移除输出
          </button>
        </fieldset>
      </template>
      <template v-else-if="step">
        <div
          v-if="!readOnly && index > 0"
          class="actions"
        >
          <button
            type="button"
            :disabled="index <= 1"
            @click="move(selected, -1)"
          >
            上移
          </button>
          <button
            type="button"
            :disabled="index === 0 || index === flow.steps.length - 1"
            @click="move(selected, 1)"
          >
            下移
          </button>

          <button
            type="button"
            :disabled="flow.steps.length >= 32"
            @click="duplicate"
          >
            复制步骤
          </button><button
            type="button"
            @click="drop"
          >
            删除步骤
          </button>
        </div>
        <FlowCondition
          v-if="step.kind === 'condition'"
          :key="step.id"
          v-model="step.condition"
          :options="sources(step.id)"
          :later="
            flow.steps
              .slice(index + 1)
              .map((s) => ({ id: s.id, name: title(s) }))
          "
          @select="select"
        />
        <FlowMappings
          v-else-if="operation(step.type)"
          :key="step.id"
          :model-value="step"
          :op="operation(step.type)!"
          :resources="resources"
          :sources="sources"
          @select="select"
        />
        <h3>输出与下游引用</h3>
        <div
          v-for="out in produced(step).filter((o) => consumers(o.path).length)"
          :key="out.path"
          class="flow-route"
        >
          <code>{{ out.path }} · {{ out.type }}</code>
          <button
            v-for="link in consumers(out.path)"
            :key="link.id + link.field"
            type="button"
            class="text-action"
            @click="select(link.id)"
          >
            → {{ link.id }} · {{ link.field }} ↗
          </button>
        </div>
        <details v-if="produced(step).some((o) => !consumers(o.path).length)">
          <summary>其他可用输出</summary>
          <p
            v-for="out in produced(step).filter(
              (o) => !consumers(o.path).length,
            )"
            :key="out.path"
          >
            <code>{{ out.path }} · {{ out.type }}</code>
          </p>
        </details>
      </template>
      <div
        v-if="selected === 'inputs' || selected === 'outputs'"
        class="work-stack"
      >
        <label>新字段标识<input
          v-model.trim="newKey"
          maxlength="48"
          placeholder="例如 threshold"
          @keydown.enter.prevent="addParam"
        ></label>
        <small>小写英文字母开头，可用小写字母、数字和下划线，不能重复。</small>
        <button
          type="button"
          :disabled="!canAdd"
          @click="addParam"
        >
          {{ selected === "inputs" ? "添加输入" : "添加输出" }}
        </button>
      </div>
    </fieldset>
  </div>
</template>
