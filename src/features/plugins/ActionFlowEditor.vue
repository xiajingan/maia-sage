<script setup lang="ts">
import {
  computed,
  nextTick,
  ref,
  useTemplateRef,
  onBeforeUnmount,
  watch,
} from "vue";
import {
  fieldName,
  operationGroups,
  outputLabel,
  optionLabel,
  typeName,
} from "./work-labels";
import vFocusTrap from "primevue/focustrap";
import Dialog from "primevue/dialog";
import ParameterDialog from "./ParameterDialog.vue";
import { outline } from "./flow-branches";
import OperationContract from "./OperationContract.vue";
import FlowPath from "./FlowPath.vue";
import StepPicker from "./StepPicker.vue";
import { sampleCandidates } from "./sampling";
import FlowCondition from "./FlowCondition.vue";
import FieldShape from "./FieldShape.vue";
import { structure } from "../../ui/action-values";
import FlowDefault from "./FlowDefault.vue";
import FlowSourceOptions from "./FlowSourceOptions.vue";
import StepSettings from "./StepSettings.vue";
import { timingSummary } from "./step-settings";
import FlowMappings from "./FlowMappings.vue";
import StatusText from "../../ui/StatusText.vue";
import {
  canonicalPath,
  type StepCompatibility,
  useActionFlow,
  type Flow,
  type Action,
  type Operation,
  type Resource,
  type Step,
} from "./action-flow";
import "./work-plugins.css";
const props = defineProps<{
  operations: Operation[];
  fragments?: Action[];
  dirty?: boolean;
  fragmentDisabled?: boolean;
  fragmentMessage?: string;
  resources: Resource[];
  compatibility?: StepCompatibility;
  readOnly?: boolean;
  initialNode?: string;
  problems?: import("../../api/work-plugins").WorkFailure["issues"];
}>();
const emit = defineEmits<{ fragment: [id: string] }>();
const flow = defineModel<Flow>({ required: true });
const narrowScreen = globalThis.matchMedia?.("(max-width: 68rem)");
const narrow = ref(!!narrowScreen?.matches);
function resize() {
  narrow.value = !!narrowScreen?.matches;
}
narrowScreen?.addEventListener("change", resize);
onBeforeUnmount(() => narrowScreen?.removeEventListener("change", resize));
const selected = ref(props.initialNode ?? "");
const canvas = useTemplateRef("canvas");
async function closeDrawer() {
  const id = selected.value;
  selected.value = "";
  await nextTick();
  const buttons =
    canvas.value?.querySelectorAll<globalThis.HTMLButtonElement>("[data-node]");
  Array.from(buttons ?? [])
    .find((button) => button.dataset.node === id)
    ?.focus();
}
const inspector = useTemplateRef("inspector");
const {
  rows,
  row,
  upgradeBlock,
  upgrade,
  fragment,
  target,
  candidates,
  isLegacyStep,
  canRetry,
  reusableInputs,
  sources,
  consumers,
  produced,
  operation,
  previewOperation,
  move,
  issues,
  insert,
  copy,
  remove,
} = useActionFlow(
  flow,
  () => props.operations,
  () => props.resources,
  () => props.compatibility,
  () => props.fragments ?? [],
);
// This is an advisory for signed legacy definitions. A fragment can provide
// either handoff, and a mapped value may be resolved only by the terminal.
const needsSendUpgrade = computed(() => {
  if (flow.value.builtin !== "send") return false;
  const pending = new Set(["open_chat", "sidebar_draft"]);
  const seen = new Set<Flow>();
  let mapped = 0;
  let start = false;
  function inspect(definition: Flow) {
    if (seen.has(definition)) return;
    seen.add(definition);
    for (const { step } of outline(definition)) {
      if (step.kind === "action_ref") {
        const child = fragment(step);
        if (child) inspect(child.definition);
      } else if (step.kind === "operation") {
        if (step.type === "start_task") start = true;
        if (step.type !== "prepare_handoff") continue;
        const anchor = step.input_mapping.anchor;
        if (anchor?.kind === "ref") mapped++;
        if (anchor?.kind === "literal") pending.delete(String(anchor.value));
      }
    }
  }
  inspect(flow.value);
  return !start || pending.size > mapped;
});
const current = computed(() => row(selected.value));
const index = computed(() => current.value?.index ?? -1);
const step = computed(() => current.value?.step);
const insertion = ref<{ position: number; steps?: Step[] }>();
const branchSteps = computed(() =>
  picking.value === "replace"
    ? current.value?.parent && current.value.siblings
    : insertion.value?.steps,
);
function add(position: number, steps?: Step[]) {
  insertion.value = { position, steps };
  picking.value = "add";
}
const affected = computed(() =>
  step.value
    ? produced(step.value).flatMap((o) =>
        consumers(o.path).map(
          (c) => caption(c.id) + " · " + fieldName(c.field),
        ),
      )
    : [],
);
const operationName = (s: Step) =>
  s.kind === "condition"
    ? "条件判断"
    : s.kind === "action_ref"
      ? (fragment(s)?.definition.name ?? "子动作不可用") +
        " · v" +
        s.action_ref.version
      : isLegacyStep(s)
        ? (props.compatibility?.name(s.type) ?? s.type)
        : (operation(s.type)?.name ?? s.type);
const title = (s: Step) => s.name || operationName(s);
function outputDescription(s: Step, path: string) {
  if (!path.includes(".output.")) return;
  if (s.kind === "condition")
    return s.condition.outputs?.[path.split(".").at(-1)!]?.description;
  const current = target(s);
  const name = path.split(".").at(-1)!;
  const optional = current?.contract?.optionalOutputs.includes(name);
  return [optional && "可选输出", current?.outputDescriptions?.[name]]
    .filter(Boolean)
    .join(" · ");
}
function caption(id: string) {
  if (id === "inputs") return "动作输入";
  if (id === "outputs") return "动作输出";
  return row(id)?.caption ?? "失效步骤";
}
function describe(path: string) {
  const [, id] = path
    .replace(/^\$(?!prev\.|input\.|params\.|loop\.)/, "$prev.")
    .split(".");
  if (!id) return "待选择来源";
  if (canonicalPath(path).startsWith("$input.")) {
    const input = flow.value.inputs[id];
    const label = input?.label || fieldName(id);
    return "动作输入 · " + label + (label === id ? "" : "（" + id + "）");
  }
  if (path.startsWith("$loop."))
    return id === "item" ? "当前循环 · 当前项" : "当前循环 · 序号（从 0 开始）";
  const prior = row(id)?.step;
  return (
    caption(id) +
    " · " +
    outputLabel(
      path.split(".").at(-1)!,
      prior?.kind === "operation" ? prior.type : "",
    ) +
    (prior ? "（" + title(prior) + "）" : "")
  );
}
function updateOutput(out: Flow["outputs"][string]) {
  const next = sources(
    "outputs",
    undefined,
    undefined,
    out.required === false,
  ).find((s) => s.path === canonicalPath(out.source));
  if (!next) return;
  delete out.items;
  delete out.fields;
  Object.assign(out, { type: next.type, ...structure(next) });
}
function emptyMappingText(s: Exclude<Step, { kind: "condition" }>) {
  const op = target(s);
  if (!op) return "请核对步骤定义";
  const fields = Object.values(op.inputs);
  if (!fields.length) return "无需填写参数";
  return fields.some((f) => f.required) ? "待映射输入" : "未设置可选输入";
}
const sampleGroups = computed(() => {
  const groups = new Map<string, string>();
  for (const step of flow.value.steps) {
    if (step.kind !== "condition" || !step.condition.sample) continue;
    const group = caption(step.id);
    for (const id of [...step.condition.sample.steps, step.id])
      groups.set(id, group);
  }
  return groups;
});
const nodes = computed(() => [
  {
    id: "inputs",
    timing: "",
    num: "入",
    name: "Action 输入",
    tag: flow.value.builtin
      ? "入口参数"
      : flow.value.kind === "sub_action"
        ? "调用参数"
        : "任务参数",
    summary:
      [
        ...Object.entries(flow.value.inputs).map(
          ([k, v]) => (v.label || fieldName(k)) + " · " + typeName(v.type),
        ),
      ]
        .filter(Boolean)
        .join("、") || "暂无输入",
  },
  ...rows.value.map(({ step: s, index: i, parent, side }) => ({
    id: s.id,
    num: parent
      ? (side === "on_true" ? "是" : "否") + (i + 1)
      : String(i + 1).padStart(2, "0"),
    name: s.group ? s.group + " / " + title(s) : title(s),
    timing: [
      s.fail_fast === false ? "可选" : "",
      timingSummary(s),
      s.kind === "condition" && s.condition.sample
        ? "最多 " +
          s.condition.sample.limit +
          " 轮 · 间隔 " +
          s.condition.sample.interval_ms +
          " 毫秒"
        : sampleGroups.value.has(s.id)
          ? "随" + sampleGroups.value.get(s.id) + "同轮采样"
          : "",
    ]
      .filter(Boolean)
      .join(" · "),
    tag:
      s.kind === "operation" && isLegacyStep(s)
        ? "旧版步骤"
        : s.kind === "condition"
          ? "判断"
          : s.kind === "loop"
            ? "循环"
            : s.kind === "action_ref"
              ? "子动作"
              : operation(s.type)?.scope === "common"
                ? "通用"
                : "环境专属",
    summary:
      s.kind === "operation" && isLegacyStep(s)
        ? props.compatibility?.summary(s, flow.value, describe)
        : s.kind === "condition"
          ? (s.condition.logic === "or" ? "任意满足" : "全部满足") +
            " · " +
            s.condition.clauses.map((c) => describe(c.source)).join("、")
          : [
              (s.kind === "operation" || s.kind === "action_ref") &&
              s.name &&
              s.name !== operationName(s)
                ? operationName(s)
                : "",
              !Object.keys(s.input_mapping).length && s.kind !== "loop"
                ? emptyMappingText(s)
                : "",
              s.kind === "loop"
                ? "for_each" in s.loop
                  ? "逐项循环"
                  : "最多 " + s.loop.repeat + " 次"
                : "",
              ...Object.entries(s.input_mapping).map(([key, m]) =>
                m.kind === "resource"
                  ? (props.resources.find(
                      (r) =>
                        r.id === m.resourceId &&
                        r.version === m.resourceVersion,
                    )?.definition.name ?? m.resourceId) +
                    " v" +
                    m.resourceVersion
                  : m.kind === "ref"
                    ? describe(m.value)
                    : optionLabel(key, m.value),
              ),
            ]
              .filter(Boolean)
              .join(" · "),
  })),
  {
    id: "outputs",
    timing: "",
    num: "出",
    name: "Action 输出",
    tag: "返回结果",
    summary:
      Object.keys(flow.value.outputs)
        .map(fieldName)
        .filter(Boolean)
        .join(" · ") || "暂无输出",
  },
]);
const nodeMap = computed(() => new Map(nodes.value.map((n) => [n.id, n])));
const touched = ref(!!flow.value.steps.length);
const reported = computed(() =>
  (props.problems ?? []).map((issue) => {
    const [field, detail] = issue.field.split(".");
    const id =
      issue.stepId ??
      (field === "outputs"
        ? "outputs"
        : field === "steps"
          ? (flow.value.steps.at(-1)?.id ?? "inputs")
          : "inputs");
    const message =
      field === "steps"
        ? "请核对步骤类型、顺序和参数引用。"
        : field === "inputs"
          ? "入口无法提供此输入，请核对参数类型和默认值。"
          : field === "outputs"
            ? "该输出与发布目标不兼容，请核对来源和版本。"
            : field === "type"
              ? "目标版本不支持此步骤，请核对操作与调用入口。"
              : "请核对此字段的来源、类型和范围。";
    return {
      id,
      field: field === "steps" ? "步骤校验" : (detail ?? issue.field),
      message,
    };
  }),
);
const displayed = computed(() => [
  ...(touched.value ? issues.value.filter((i) => i.id !== "name") : []),
  ...reported.value,
]);
const picking = ref<"add" | "replace">();
const proposed = ref<string>();
const groups = computed(() => operationGroups(props.operations, flow.value));
const currentOperation = computed(() => {
  const s = step.value;
  if (s?.kind !== "operation") return;
  const op = operation(s.type);
  const selectable =
    !legacyStep.value &&
    groups.value.some((group) =>
      group.items.some((item) => item.id === s.type),
    );
  return {
    id: s.type,
    value: selectable ? s.type : "",
    name: operationName(s),
    description: legacyStep.value ? undefined : op?.description,
    contract: legacyStep.value ? undefined : op?.contract,
    windows: [
      "check_session_active",
      "get_session_info",
      "session_info",
    ].includes(s.type),
  };
});
function changeOperation(event: globalThis.Event) {
  const select = event.target as globalThis.HTMLSelectElement;
  const type = select.value;
  select.value = currentOperation.value?.value ?? "";
  if (props.readOnly || !current.value || !type) return;
  const impact = previewOperation(selected.value, type);
  if (!impact) return;
  if (impact.removed.length || impact.clearsRetry || impact.invalid.length) {
    proposed.value = type;
    picking.value = "replace";
    return;
  }
  const { index, siblings } = current.value;
  if (insert(index, "operation", type, selected.value, siblings))
    touched.value = true;
}
const parameter = ref<"inputs" | "outputs">();
const declarations = computed(() =>
  selected.value === "inputs" ? flow.value.inputs : flow.value.outputs,
);
const legacyStep = computed(
  () => step.value?.kind === "operation" && isLegacyStep(step.value),
);
const publication = ref(false);
async function select(id: string) {
  picking.value = undefined;
  proposed.value = undefined;
  insertion.value = undefined;
  parameter.value = undefined;
  selected.value = id;
  await nextTick();
  inspector.value?.scrollTo(0, 0);
  inspector.value?.focus();
}
watch(reported, (issues) => {
  if (issues[0]) void locateIssue(issues[0]);
});
function focusIssue(publishing = true) {
  touched.value = true;
  publication.value = publishing;
  const issue = issues.value.find((i) => publishing || !i.incomplete);
  if (issue?.id === "name") return true;
  if (issue) void locateIssue(issue);
  return !!issue;
}
async function locateIssue(issue: { id: string; field: string }) {
  await select(issue.id);
  const panel = inspector.value;
  const field = Array.from(
    panel?.querySelectorAll<globalThis.HTMLElement>("[data-field]") ?? [],
  ).find((el) => el.dataset.field === issue.field);
  if (field) {
    field.scrollIntoView({ block: "center" });
    field
      .querySelector<globalThis.HTMLElement>(
        "select:not(:disabled),input:not(:disabled),textarea:not(:disabled),button:not(:disabled)",
      )
      ?.focus();
  }
}
async function added(key: string) {
  parameter.value = undefined;
  await nextTick();
  const field = inspector.value?.querySelector<globalThis.HTMLElement>(
    '[data-field="' + key + '"]',
  );
  field?.scrollIntoView?.({ block: "nearest" });
}
function chooseStep(position: number, kind: Step["kind"], type: string) {
  if (props.readOnly) return;
  touched.value = true;
  const next = insert(
    position,
    kind,
    type,
    picking.value === "replace" ? selected.value : undefined,
    branchSteps.value,
  );
  if (next) void select(next.id);
}
const pendingChange = ref<{
  id: string;
  offset?: number;
  affected: string[];
}>();
function alter(offset?: number, confirmed = false) {
  if (props.readOnly) return;
  pendingChange.value = undefined;
  const id = selected.value;
  const group = current.value!.siblings;
  const parent = current.value?.parent;
  const original = group.slice();
  const prior = issues.value.map((i) => JSON.stringify(i));
  if (offset) move(id, offset);
  else remove(id);
  const affected = issues.value.filter(
    (i) => !prior.includes(JSON.stringify(i)),
  );
  if (affected.length && !confirmed) {
    pendingChange.value = {
      id,
      offset,
      affected: [
        ...new Set(
          affected.map((i) => caption(i.id) + " · " + fieldName(i.field)),
        ),
      ],
    };
    group.splice(0, group.length, ...original);
    return;
  }
  touched.value = true;
  if (!offset)
    void select(
      original[original.findIndex((s) => s.id === id) - 1]?.id ??
        parent?.id ??
        "inputs",
    );
}
function duplicate() {
  const next = copy(selected.value);
  if (next) void select(next.id);
}
defineExpose({ focusIssue });
</script>
<template>
  <div class="flow-grid">
    <Dialog
      v-if="pendingChange && !readOnly && pendingChange.id === selected"
      visible
      modal
      :draggable="false"
      class="work-dialog"
      :header="pendingChange.offset ? '确认移动步骤' : '确认删除步骤'"
      @update:visible="pendingChange = undefined"
    >
      <p>以下引用将失效，发布前需要重新设置。</p>
      <ul>
        <li
          v-for="item in pendingChange.affected"
          :key="item"
        >
          {{ item }}
        </li>
      </ul>
      <template #footer>
        <button
          type="button"
          @click="pendingChange = undefined"
        >
          取消
        </button>
        <button
          type="button"
          :class="pendingChange.offset ? 'primary' : 'work-destructive'"
          @click="alter(pendingChange.offset, true)"
        >
          {{ pendingChange.offset ? "继续移动" : "继续删除" }}
        </button>
      </template>
    </Dialog>
    <StepPicker
      v-if="picking && !readOnly"
      :flow="flow"
      :operations="operations"
      :fragments="candidates"
      :initial-position="insertion?.position"
      :branch-steps="branchSteps"
      :affected="affected"
      :preview-operation="previewOperation"
      :caption="caption"
      :initial-operation="proposed"
      :title="title"
      :replacing-legacy="legacyStep"
      :replacing="picking === 'replace' ? step : undefined"
      @close="
        picking = undefined;
        proposed = undefined;
        insertion = undefined;
      "
      @choose="chooseStep"
    />
    <ParameterDialog
      v-if="parameter && !readOnly"
      :inputs="parameter === 'inputs'"
      :composed="!!flow.kind"
      :keys="Object.keys(declarations)"
      :options="sources('outputs', undefined, undefined, !!flow.kind)"
      :describe="describe"
      @close="parameter = undefined"
      @add-input="
        (key, value) => {
          flow.inputs[key] = value;
          added(key);
        }
      "
      @add-output="
        (key, value) => {
          flow.outputs[key] = value;
          added(key);
        }
      "
    />
    <section
      v-if="needsSendUpgrade"
      class="panel notice work-stack flow-errors"
      aria-label="发送步骤升级提示"
    >
      <h2>需更新发送步骤</h2>
      <p>
        此流程缺少发送许可步骤。请添加「选择待办入口」并选择「打开任务会话」，
        核对目标会话后添加「申请任务开始许可」，再添加「选择待办入口」并选择「填入聊天输入框」。检查步骤后重新发布并安装。
      </p>
      <small>缺少显式交接或开始许可。可继续编辑，系统不会自动改写原动作。</small>
    </section>
    <section
      v-if="(publication || reported.length) && displayed.length"
      class="panel notice work-stack flow-errors"
      aria-label="发布前检查"
    >
      <h2>发布前请修正以下问题</h2>
      <button
        v-for="(issue, n) in displayed"
        :key="n"
        class="text-action"
        type="button"
        @click="locateIssue(issue)"
      >
        {{ caption(issue.id) }} · {{ fieldName(issue.field) }} ·
        {{ issue.message }}
      </button>
    </section>
    <section
      ref="canvas"
      class="panel notice flow-column"
      aria-label="步骤流程"
    >
      <div class="flow-bar">
        <h2>步骤流程</h2>
        <button
          v-if="!readOnly"
          type="button"
          :disabled="rows.length >= 64"
          class="primary"
          @click="add(flow.steps.length)"
        >
          添加步骤
        </button>
      </div>
      <div
        v-if="!flow.kind && !readOnly"
        class="work-stack"
      >
        <small>旧版动作。{{
          upgradeBlock ||
            "升级会转换参数和成功结果的引用。保存并发布后，新任务才使用新版。"
        }}
        </small>
        <button
          v-if="!upgradeBlock"
          type="button"
          @click="upgrade"
        >
          升级当前草稿为新版动作
        </button>
      </div>
      <FlowPath
        v-slot="{ node }"
        :nodes="nodeMap"
        :steps="flow.steps"
        :caption="caption"
        :can-insert="!readOnly && rows.length < 64"
        @insert="add"
      >
        <button
          :key="node.id"
          :data-node="node.id"
          type="button"
          class="flow-node"
          :class="{
            'branch-node': row(node.id)?.parent,
            'sample-node': sampleGroups.has(node.id),
          }"
          :aria-pressed="node.id === selected"
          @click="select(node.id)"
        >
          <span>{{ node.num }}</span><span><strong>{{ node.name }}</strong><small>{{ node.summary }}</small><small v-if="node.timing">{{ node.timing }}</small></span>
          <StatusText
            :label="
              displayed.some((i) => i.id === node.id) ? '待修正' : node.tag
            "
            :tone="
              displayed.some((i) => i.id === node.id)
                ? 'warning'
                : node.id === selected
                  ? 'success'
                  : 'neutral'
            "
          />
        </button>
      </FlowPath>
      <small v-if="!readOnly && rows.length >= 64">每个动作最多 64 个步骤。</small>
    </section>
    <aside
      v-if="selected"
      id="flow-drawer"
      :key="String(narrow)"
      ref="inspector"
      v-focus-trap="{ disabled: !narrow, autoFocus: false }"
      :role="narrow ? 'dialog' : 'complementary'"
      :aria-modal="narrow || undefined"
      tabindex="-1"
      aria-label="节点配置"
      class="panel notice flow-column flow-drawer"
      @keydown.esc.stop.prevent="closeDrawer"
    >
      <div class="flow-bar drawer-header">
        <strong>{{ caption(selected) }} · {{ nodeMap.get(selected)?.tag
        }}{{ readOnly ? " · 只读" : "" }}</strong>
        <button
          type="button"
          @click="closeDrawer"
        >
          关闭配置
        </button>
      </div>
      <div
        v-if="step?.kind === 'action_ref'"
        class="work-stack"
        data-field="子动作"
      >
        <strong>固定引用 · {{ operationName(step) }}</strong>
        <small>打开当前详情和我的草稿。发布子动作不会更新此处的固定版本。</small>
        <button
          type="button"
          :disabled="fragmentDisabled"
          @click="emit('fragment', step.action_ref.action_id)"
        >
          {{ dirty ? "保存并打开子动作" : "打开子动作" }}
        </button>
        <small
          v-if="fragmentMessage"
          aria-live="polite"
        >{{
          fragmentMessage
        }}</small>
      </div>
      <fieldset
        :disabled="readOnly"
        aria-label="参数检查器"
        class="drawer-content"
      >
        <div
          v-if="!step"
          class="flow-bar"
        >
          <h2>{{ nodeMap.get(selected)?.name }}</h2>
          <button
            v-if="!readOnly"
            type="button"
            :disabled="Object.keys(declarations).length >= 32"
            @click="parameter = selected === 'inputs' ? 'inputs' : 'outputs'"
          >
            {{ selected === "inputs" ? "添加输入" : "添加输出" }}
          </button>
        </div>
        <p
          v-for="(issue, n) in displayed.filter((i) => i.id === selected)"
          :key="n"
          role="alert"
          class="authoring-issue"
        >
          {{ fieldName(issue.field) }} · {{ issue.message }}
        </p>
        <p
          v-if="
            step &&
              !legacyStep &&
              step.kind !== 'operation' &&
              step.kind !== 'condition' &&
              target(step)?.description
          "
        >
          {{ target(step)?.description }}
        </p>
        <small v-if="!step && !Object.keys(declarations).length">{{
          selected === "inputs"
            ? "暂无自定义输入。步骤可直接使用常量或前序结果。"
            : "暂无自定义输出。执行状态会单独记录。"
        }}</small>
        <small v-if="flow.builtin && selected === 'inputs'">系统调用时请为必填输入提供默认值。</small>
        <small v-if="selected === 'inputs' && rows.length && !readOnly">选中操作步骤，可在「当前操作」中切换操作并设置参数映射。</small>
        <template v-if="selected === 'inputs'">
          <fieldset
            v-for="(input, key) in flow.inputs"
            :key="key"
            :data-field="key"
          >
            <legend>{{ key }}</legend>
            <label>显示名称<input
              v-model.trim="input.label"
              maxlength="128"
              @change="!input.label && delete input.label"
            ></label>
            <label v-if="flow.kind">字段说明<input
              v-model.trim="input.description"
              maxlength="512"
              @change="!input.description && delete input.description"
            ></label>
            <FieldShape
              :model-value="input"
              :composed="!!flow.kind"
            />
            <label class="flow-check"><input
              v-model="input.required"
              type="checkbox"
            >必填</label>
            <FlowDefault :model-value="input" />
            <small v-if="!input.required && input.default === undefined">此输入可选。请填写默认值或设为必填，才能在步骤和输出中引用。</small>
            <a
              v-for="link in consumers('$input.' + key)"
              :key="link.id + link.field"
              href="#flow-drawer"
              class="flow-jump"
              @click.prevent="locateIssue(link)"
            >
              {{ input.label || key }} → {{ caption(link.id) }} ·
              {{ fieldName(link.field) }} ↗
            </a>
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
            :data-field="key"
          >
            <legend>{{ key }}</legend>
            <template v-if="flow.kind">
              <label>字段说明<input
                v-model.trim="out.description"
                maxlength="512"
                @change="!out.description && delete out.description"
              ></label>
              <label class="flow-check"><input
                type="checkbox"
                :checked="out.required !== false"
                @change="
                  out.required = ($event.target as HTMLInputElement).checked
                "
              >必需输出</label>
            </template>
            <label>返回来源<select
              v-model="out.source"
              @change="updateOutput(out)"
            >
              <option value="">选择输入或步骤输出</option>
              <FlowSourceOptions
                :options="
                  sources(
                    'outputs',
                    undefined,
                    undefined,
                    out.required === false,
                  )
                "
                :describe="describe"
                :selected="out.source"
              /></select></label>
            <template v-if="out.source">
              <a
                href="#flow-drawer"
                class="flow-jump"
                @click.prevent="
                  select(
                    sources(
                      'outputs',
                      undefined,
                      undefined,
                      out.required === false,
                    ).find((s) => s.path === canonicalPath(out.source))?.id ??
                      'inputs',
                  )
                "
              >
                查看来源 · {{ describe(out.source) }} ↗
              </a>
              <details>
                <summary>技术路径 · {{ typeName(out.type) }}</summary>
                <code>{{ out.source }}</code>
              </details>
            </template>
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
            v-if="!readOnly"
            class="actions"
          >
            <button
              type="button"
              title="搜索操作或更换步骤类型"
              @click="picking = 'replace'"
            >
              更换操作
            </button>
            <button
              type="button"
              :disabled="index <= 0"
              @click="alter(-1)"
            >
              上移
            </button>
            <button
              type="button"
              :disabled="index === current!.siblings.length - 1"
              @click="alter(1)"
            >
              下移
            </button>

            <button
              type="button"
              :disabled="rows.length >= 64"
              @click="duplicate"
            >
              复制步骤
            </button><button
              type="button"
              @click="alter()"
            >
              删除步骤
            </button>
          </div>
          <a
            v-if="current?.parent"
            href="#flow-drawer"
            class="flow-jump"
            @click.prevent="select(current.parent.id)"
          >
            返回条件与汇合输出 ↗
          </a>
          <small v-if="step.kind === 'loop'">旧版循环按原设置执行。批量客户请改用任务拆分，只读查询可改为操作重试。</small>
          <StepSettings
            :key="'settings:' + step.id"
            :legacy="legacyStep"
            :model-value="step"
            :can-retry="canRetry(step)"
            :composed="!!flow.kind"
            :last="!current?.parent && index === flow.steps.length - 1"
            :operation-name="operationName(step)"
            :read-only="readOnly"
          >
            <div
              v-if="currentOperation"
              class="work-stack"
              data-field="操作"
            >
              <label>当前操作
                <select
                  aria-label="当前操作"
                  :value="currentOperation.value"
                  :disabled="readOnly || !groups.length"
                  @change="changeOperation"
                >
                  <option
                    v-if="!currentOperation.value"
                    value=""
                    disabled
                  >
                    {{ currentOperation.name }} ·
                    {{ legacyStep ? "旧版步骤" : "不可用" }}
                  </option>
                  <optgroup
                    v-for="group in groups"
                    :key="group.label"
                    :label="group.label"
                  >
                    <option
                      v-for="item in group.items"
                      :key="item.id"
                      :value="item.id"
                      :disabled="
                        item.firstOnly && (!!current?.parent || index !== 0)
                      "
                    >
                      {{ item.name }} · {{ item.id
                      }}{{
                        item.firstOnly && (current?.parent || index !== 0)
                          ? "（只能放在第一步）"
                          : ""
                      }}
                    </option>
                  </optgroup>
                </select>
              </label>
              <small aria-live="polite"><code>{{ currentOperation.id }}</code><template v-if="currentOperation.description">
                · {{ currentOperation.description }}</template></small>
              <details v-if="currentOperation.contract">
                <summary>适用入口与操作影响</summary>
                <OperationContract :contract="currentOperation.contract" />
              </details>
              <small v-if="currentOperation.windows">Windows 会话仅反映桌面状态，不能证明企业微信已登录。</small>
              <small v-if="!flow.kind && !readOnly">旧版动作仅列出兼容操作。升级草稿后可选新版操作。</small>
            </div>
            <details v-if="step.kind === 'action_ref' && fragment(step)">
              <summary>查看固定版本 · {{ operationName(step) }}</summary>
              <ol>
                <li
                  v-for="s in fragment(step)!.definition.steps"
                  :key="s.id"
                >
                  {{ title(s) }}
                </li>
              </ol>
              <small>仅接收下方映射的输入。更换版本前，请核对声明差异。</small>
            </details>
          </StepSettings>
          <h3>{{ step.kind === "condition" ? "条件判断" : "参数映射" }}</h3>
          <slot
            v-if="legacyStep"
            name="legacy"
            :step="step"
            :describe="describe"
            :select="select"
          />
          <FlowCondition
            v-else-if="step.kind === 'condition'"
            :id="step.id"
            :key="step.id"
            v-model="step.condition"
            :composed="!!flow.kind"
            :sources="sources"
            :options="sources(step.id)"
            :readers="
              sampleCandidates(flow.steps, step.id).map((s) => ({
                id: s.id,
                name: caption(s.id) + ' · ' + title(s),
              }))
            "
            :describe="describe"
            :later="
              flow.steps
                .slice(index + 1)
                .map((s) => ({ id: s.id, name: title(s) }))
            "
            @add="
              (key) => {
                if (step?.kind === 'condition') {
                  const branch = step.condition[key];
                  add(branch.steps?.length ?? 0, branch.steps);
                }
              }
            "
            @select="select"
          />
          <template v-else-if="target(step)">
            <FlowMappings
              :key="
                step.id +
                  ':' +
                  (step.kind === 'action_ref' ? operationName(step) : step.type)
              "
              :inputs="flow.inputs"
              :model-value="step"
              :op="target(step)!"
              :resources="resources"
              :sources="sources"
              :reusable-inputs="reusableInputs"
              :describe="describe"
              @select="select"
            />
          </template>
          <section v-else>
            <h3>原有参数（只读）</h3>
            <p>当前目录无法解析此步骤。更换操作前请核对映射及下游引用。</p>
            <p
              v-for="(mapping, key) in step.input_mapping"
              :key="key"
            >
              {{ fieldName(key) }} ·
              <code>{{
                mapping.kind === "resource"
                  ? mapping.resourceId + " · v" + mapping.resourceVersion
                  : mapping.value
              }}</code>
            </p>
          </section>
          <h3 v-if="step.kind !== 'condition'">
            输出说明
          </h3>
          <div
            v-for="out in produced(step)"
            :key="out.path"
            class="flow-route"
          >
            <span>{{ describe(out.path) }} · {{ typeName(out.type)
            }}<small v-if="outputDescription(step, out.path)">{{
              outputDescription(step, out.path)
            }}</small></span>
            <details>
              <summary>技术路径</summary>
              <code>{{ out.path }}</code>
            </details>
            <a
              v-for="link in consumers(out.path)"
              :key="link.id + link.field"
              href="#flow-drawer"
              class="flow-jump"
              @click.prevent="locateIssue(link)"
            >
              → {{ caption(link.id) }} · {{ fieldName(link.field) }} ↗
            </a>
          </div>
        </template>
      </fieldset>
    </aside>
  </div>
</template>
