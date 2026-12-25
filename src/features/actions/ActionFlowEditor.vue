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
  publicOperations,
  outputLabel,
  optionLabel,
  typeName,
} from "./work-labels";
import vFocusTrap from "primevue/focustrap";
import Dialog from "primevue/dialog";
import ParameterDialog from "./ParameterDialog.vue";
import OperationContract from "./OperationContract.vue";
import {
  operatorNames,
  continues,
  setExit,
  sides,
  type Branch,
} from "./flow-branches";
import FlowViewport from "./FlowViewport.vue";
import FlowPath from "./FlowPath.vue";
import StepPicker from "./StepPicker.vue";

import FlowCondition from "./FlowCondition.vue";
import FieldShape from "./FieldShape.vue";

import FlowDefault from "./FlowDefault.vue";
import BranchValue from "./BranchValue.vue";
import StepSettings from "./StepSettings.vue";
import { timingSummary } from "./step-settings";
import FlowMappings from "./FlowMappings.vue";
import StatusText from "../../ui/StatusText.vue";
import {
  eventOptions,
  useActionFlow,
  type Flow,
  type Condition,
  type Action,
  type Operation,
  type Resource,
  type Step,
} from "./action-flow";
import "./action-editor.css";
const props = defineProps<{
  operations: Operation[];
  fragments?: Action[];
  dirty?: boolean;
  fragmentDisabled?: boolean;
  fragmentMessage?: string;
  resources: Resource[];
  readOnly?: boolean;
  initialNode?: string;
  preset?: boolean;
  problems?: import("../../api/automation-catalog").AutomationFailure["issues"];
}>();
const emit = defineEmits<{ fragment: [id: string] }>();
const flow = defineModel<Flow>({ required: true });
const catalog = computed(() => publicOperations(props.operations));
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
  defaults,
  successExits,
  destinations,
  fragment,
  target,

  candidates,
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
  canCopy,
  copy,
  remove,
} = useActionFlow(
  flow,
  () => catalog.value,
  () => props.resources,
  () => props.fragments ?? [],
);
const current = computed(() => row(selected.value));
const index = computed(() => current.value?.index ?? -1);
const step = computed(() => current.value?.step);
const insertion = ref<{
  position: number;
  steps?: Step[];
  branch?: Branch;
  owner?: string;
}>();
const branchSteps = computed(() =>
  picking.value === "replace"
    ? current.value?.parent && current.value.siblings
    : insertion.value?.steps,
);
function add(
  position: number,
  steps?: Step[],
  branch?: Branch,
  owner?: string,
) {
  insertion.value = { position, steps, branch, owner };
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
      : (operation(s.type)?.name ?? s.type);
const title = (s: Step) => s.name || operationName(s);
function outputDescription(s: Step, path: string) {
  if (!path.includes(".output.")) return;
  if (s.kind === "condition") return "判断结果，仅供同层后续步骤引用";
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
  const id = path.startsWith("$input.")
    ? path.split(".")[1]
    : path.slice(1).split(".")[0];
  if (!id) return "待选择来源";
  if (path.startsWith("$input.")) {
    const input = flow.value.inputs[id];
    const label = input?.label || fieldName(id);
    return "动作输入 · " + label + (label === id ? "" : "（" + id + "）");
  }
  const prior = row(id)?.step;
  return [
    row(id)?.number ?? "失效步骤",
    prior ? title(prior) : id,
    outputLabel(
      path.split(".").at(-1)!,
      prior?.kind === "operation" ? prior.type : "",
    ),
  ].join(" · ");
}
function clauseSummary(c: Condition["clauses"][number]) {
  const source = describe(c.source);
  const expected =
    typeof c.expected === "object"
      ? c.expected.kind === "ref"
        ? describe(c.expected.value)
        : JSON.stringify(c.expected.value)
      : typeof c.expected === "boolean"
        ? optionLabel("", c.expected)
        : JSON.stringify(c.expected);
  return [source, operatorNames[c.operator], expected]
    .filter(Boolean)
    .join(" ");
}
function exit(action: Branch["action"]) {
  const group = insertion.value;
  if (!group?.branch || !group.owner || props.readOnly) return;
  setExit(group.branch, action, destinations(group.owner).at(-1)?.id);
  const owner = row(group.owner)?.step;
  if (owner?.kind === "condition")
    void locateIssue({
      id: owner.id,
      field: owner.condition.on_true === group.branch ? "是" : "否",
    });
}
function removeOutput(field: string) {
  delete flow.value.outputs[field];
  delete flow.value.output_mapping?.[field];
  if (field === flow.value.lookup_output) delete flow.value.lookup_output;
  for (const { step } of rows.value)
    if (step.kind === "condition")
      for (const { key } of sides)
        delete step.condition[key].output_mapping?.[field];
}
function emptyMappingText(s: Exclude<Step, { kind: "condition" }>) {
  const op = target(s);
  if (!op) return "请核对步骤定义";
  const fields = Object.values(op.inputs);
  if (!fields.length) return "无需填写参数";
  return fields.some((f) => f.required) ? "待映射输入" : "未设置可选输入";
}
const nodes = computed(() => [
  {
    id: "inputs",
    timing: "",
    num: "开始",
    name: "输入定义",
    tag: Object.keys(flow.value.inputs).length + " 项",
    summary:
      [
        ...Object.entries(flow.value.inputs).map(
          ([k, v]) => (v.label || fieldName(k)) + " · " + typeName(v.type),
        ),
      ]
        .filter(Boolean)
        .join("、") || "暂无输入",
  },
  ...rows.value.map(({ step: s, number }) => ({
    id: s.id,
    num: number,
    name: s.group ? s.group + " / " + title(s) : title(s),
    timing: [
      s.fail_fast === false ? "可选" : "",
      s.kind === "operation" && s.event ? optionLabel("event", s.event) : "",
      timingSummary(s),
    ]
      .filter(Boolean)
      .join(" · "),
    tag:
      s.kind === "condition"
        ? "判断"
        : s.kind === "action_ref"
          ? "子动作"
          : operation(s.type)?.scope === "common"
            ? "通用"
            : "环境专属",
    summary:
      s.kind === "condition"
        ? (s.condition.logic === "or" ? "任意满足" : "全部满足") +
          " · " +
          s.condition.clauses.map(clauseSummary).join("、")
        : [
            (s.kind === "operation" || s.kind === "action_ref") &&
            s.name &&
            s.name !== operationName(s)
              ? operationName(s)
              : "",
            !Object.keys(s.input_mapping).length ? emptyMappingText(s) : "",
            ...Object.entries(s.input_mapping).map(([key, m]) =>
              m.kind === "resource"
                ? (props.resources.find(
                    (r) =>
                      r.id === m.resourceId && r.version === m.resourceVersion,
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
    num: continues(flow.value.steps) ? "✓ 成功结束" : "共用",
    name: "输出定义",
    tag: Object.keys(flow.value.outputs).length + " 项",
    summary: Object.entries(flow.value.outputs)
      .map(([key, value]) => fieldName(key) + " · " + typeName(value.type))
      .join("、") || "暂无输出",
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
const groups = computed(() => operationGroups(catalog.value, flow.value));
const currentOperation = computed(() => {
  const s = step.value;
  if (s?.kind !== "operation") return;
  const op = operation(s.type);
  const selectable = groups.value.some((group) =>
    group.items.some((item) => item.id === s.type),
  );
  return {
    id: s.type,
    value: selectable ? s.type : "",
    name: operationName(s),
    description: op?.description,
    contract: op?.contract,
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
function focusIssue(publishing = true, silent = false) {
  touched.value = true;
  publication.value = publishing;
  const issue = issues.value.find((i) => publishing || !i.incomplete);
  if (silent) return !!issue;
  if (issue?.id === "name") return true;
  if (issue) void locateIssue(issue);
  return !!issue;
}
function outputLocation(issue: { id: string; field: string }) {
  const exit = successExits.value.find(e => e.id === issue.id &&
    (e.side ? issue.field.startsWith(e.side + " · ") : Object.hasOwn(flow.value.outputs, issue.field)));
  if (!exit) return issue;
  const field = exit.side ? issue.field.slice((exit.side + " · ").length) : issue.field;
  return { id: "outputs", field: exit.name + " · " + field };
}
function selectExit(id: string, side: string) {
  const exit = successExits.value.find(e => e.id === id && e.side === side);
  if (!exit) return locateIssue({ id, field: side });
  const key = Object.keys(flow.value.outputs)[0];
  return key ? locateIssue({ id, field: side + " · " + key }) : select("outputs");
}
async function locateIssue(target: { id: string; field: string }) {
  const issue = outputLocation(target);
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
  // Resolve the first child in the actual branch before auto-binding inputs.
  const branch = insertion.value?.branch;
  const created = branch && !branch.steps;
  if (created) branch.steps = [];
  const next = insert(
    position,
    kind,
    type,
    picking.value === "replace" ? selected.value : undefined,
    branch?.steps ?? branchSteps.value,
  );
  if (!next) {
    if (created) delete branch.steps;
    return;
  }
  void select(next.id);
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
defineExpose({ focusIssue, select });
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
      :operations="catalog"
      :fragments="candidates"
      :initial-position="insertion?.position"
      :branch="insertion?.branch"
      :can-jump="!!insertion?.owner && !!destinations(insertion.owner).length"
      :branch-steps="branchSteps"
      :affected="affected"
      :preview-operation="previewOperation"
      :caption="caption"
      :initial-operation="proposed"
      :title="title"
      :replacing="picking === 'replace' ? step : undefined"
      @exit="exit"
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
      :keys="Object.keys(declarations)"
      :allow-match="flow.kind === 'sub_action'"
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
      v-if="flow.builtin === 'send'"
      class="work-stack"
      aria-label="发送核验要求"
    >
      <small>通过当前执行页面打开会话并填入正文。H5
        上报交接完成后，终端宿主核对焦点、按回车并截图检查输入区是否为空，发送状态单独记录。</small>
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
        <div>
          <h2>步骤流程</h2>
          <small v-if="!readOnly && rows.length < 64">点击连线上的加号，在当前位置插入步骤。</small>
        </div>
        <button
          v-if="!readOnly"
          type="button"
          :disabled="rows.length >= 64 || !continues(flow.steps)"
          class="primary"
          @click="add(flow.steps.length)"
        >
          添加步骤
        </button>
      </div>
      <small v-if="defaults.length">成功出口未赋值，将使用默认值 · {{ defaults.join("、") }}</small>
      <FlowViewport :selected="selected">
        <FlowPath
          v-slot="{ node }"
          :nodes="nodeMap"
          :steps="flow.steps"
          :caption="caption"
          :can-insert="!readOnly && rows.length < 64"
          @insert="add"
          @select="selectExit"
        >
          <button
            :key="node.id"
            :data-node="node.id"
            type="button"
            class="flow-node"
            :class="{
              'branch-node': row(node.id)?.parent,
              'definition-node': node.id === 'outputs' || node.id === 'inputs',
              'success-end': node.id === 'outputs' && continues(flow.steps),
              'shared-end': node.id === 'outputs' && !continues(flow.steps),
              'decision-node': node.tag === '判断',
            }"
            :title="[node.name, node.summary, node.timing].filter(Boolean).join('\n')"
            :aria-pressed="node.id === selected"
            @click="select(node.id)"
          >
            <span class="flow-number">{{ node.num }}</span>
            <strong>{{ node.name }}</strong>
            <small class="node-summary">{{ node.summary }}</small>
            <small v-if="node.timing">{{ node.timing }}</small>
            <StatusText
              :label="
                displayed.some((i) => outputLocation(i).id === node.id) ? '待修正' : node.tag
              "
              :tone="
                displayed.some((i) => outputLocation(i).id === node.id)
                  ? 'warning'
                  : node.id === selected
                    ? 'success'
                    : 'neutral'
              "
            />
          </button>
        </FlowPath>
      </FlowViewport>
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
        <small v-if="preset">打开子动作及我的草稿。发布预置子动作时，会列出随之更新的本人流程。</small>
        <small v-else>打开当前详情和我的草稿。发布子动作不会更新此处的固定版本。</small>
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
          v-for="(issue, n) in displayed.filter((i) => outputLocation(i).id === selected)"
          :key="n"
          role="alert"
          class="authoring-issue"
        >
          {{ fieldName(issue.field) }} · {{ issue.message }}
        </p>
        <p
          v-if="
            step &&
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
            <label>字段说明<input
              v-model.trim="input.description"
              maxlength="512"
              @change="!input.description && delete input.description"
            ></label>
            <FieldShape :model-value="input" />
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
          <small v-if="!successExits.length">没有可达的成功出口，当前仅能编辑字段定义。</small>
          <button
            v-if="!continues(flow.steps) && flow.output_mapping"
            type="button"
            @click="delete flow.output_mapping"
          >
            移除不可达的主流程赋值
          </button>
          <small>按字段为各成功出口赋值，只能引用该路径可用的结果。未赋值的布尔字段返回 false，其他字段返回
            null。</small>
          <label
            v-if="flow.kind === 'sub_action' || flow.lookup_output"
            class="flow-check"
          >
            <input
              type="checkbox"
              :checked="!!flow.lookup_output"
              :disabled="
                !flow.lookup_output && flow.outputs.count?.type !== 'integer'
              "
              @change="
                ($event.target as HTMLInputElement).checked
                  ? (flow.lookup_output = 'count')
                  : delete flow.lookup_output
              "
            >
            只读定位子动作 · count 为 0 时允许调用者重试
          </label>
          <fieldset
            v-for="(out, key) in flow.outputs"
            :key="key"
            :data-field="key"
          >
            <legend>{{ key }}</legend>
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
            <FieldShape
              :model-value="out"
              :allow-match="flow.kind === 'sub_action'"
            />
            <BranchValue
              v-for="path in successExits"
              :key="path.name"
              :name="path.name"
              :field="key"
              :output="out"
              :model-value="path.branch ?? flow"
              :options="sources(path.id, out.type, path.branch, true)"
              :describe="describe"
            />
            <button
              type="button"
              @click="removeOutput(key)"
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
              :disabled="rows.length >= 64 || !canCopy(step)"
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
            返回上层判断 ↗
          </a>

          <StepSettings
            :key="'settings:' + step.id"
            :model-value="step"
            :can-retry="canRetry(step)"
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
                    {{ currentOperation.name }} · 不可用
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
                    >
                      {{ item.name }} · {{ item.id }}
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
          <label
            v-if="step.kind === 'operation' && eventOptions(step, flow).length"
            data-field="event"
          >
            登录触发事件
            <select
              v-model="step.event"
              required
            >
              <option
                disabled
                :value="undefined"
              >请选择</option>
              <option
                v-for="event in eventOptions(step, flow)"
                :key="event"
                :value="event"
              >
                {{ optionLabel("event", event) }}
              </option>
            </select>
          </label>
          <h3>{{ step.kind === "condition" ? "条件判断" : "参数映射" }}</h3>
          <FlowCondition
            v-if="step.kind === 'condition'"
            :key="step.id"
            v-model="step.condition"
            :options="sources(step.id)"
            :caption="caption"
            :describe="describe"
            :destinations="
              destinations(step.id).map((s) => ({
                id: s.id,
                name: caption(s.id) + ' · ' + title(s),
              }))
            "
            @assign="selectExit(step.id, $event)"
            @add="
              (key) => {
                if (step?.kind === 'condition') {
                  const branch = step.condition[key];
                  add(
                    branch.steps?.length ?? 0,
                    branch.steps ?? [],
                    branch,
                    step.id,
                  );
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
