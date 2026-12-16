<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import {
  protectedTitles,
  protectedFlows,
  fieldName,
  typeName,
} from "./work-labels";
import Dialog from "primevue/dialog";
import ParameterDialog from "./ParameterDialog.vue";
import StepPicker from "./StepPicker.vue";
import FlowCondition from "./FlowCondition.vue";
import FlowDefault from "./FlowDefault.vue";
import FlowSourceOptions from "./FlowSourceOptions.vue";
import StepSettings from "./StepSettings.vue";
import { timingSummary } from "./step-settings";
import FlowMappings from "./FlowMappings.vue";
import StatusText from "../../ui/StatusText.vue";
import {
  canonicalPath,
  timeoutValue,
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
  stepResources?: Resource[];
  resourcePath?: (id: string) => string;
  actionId?: string;
  readOnly?: boolean;
  problems?: import("../../api/work-plugins").WorkFailure["issues"];
}>();
const flow = defineModel<Flow>({ required: true });
const protectedInfo = computed(() =>
  flow.value.builtin ? protectedFlows[flow.value.builtin] : undefined,
);
const selected = ref(
  flow.value.builtin ? (flow.value.steps[0]?.id ?? "inputs") : "inputs",
);
const inspector = useTemplateRef("inspector");
const {
  isEntryStep,
  canRetry,
  reusableInputs,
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
const operationName = (s: Step) =>
  s.kind === "condition"
    ? "条件判断"
    : isEntryStep(s)
      ? (protectedTitles[s.type] ?? s.type)
      : (operation(s.type)?.name ?? s.type);
const title = (s: Step) => s.name || operationName(s);
function outputDescription(s: Step, path: string) {
  if (s.kind === "condition" || !path.includes(".output.")) return;
  return operation(s.type)?.outputDescriptions?.[path.split(".").at(-1)!];
}
const usedResources = computed(() =>
  props.stepResources?.filter((r) =>
    r.builtinSource?.uses.some(
      (use) =>
        use.actionId === props.actionId &&
        step.value?.kind === "operation" &&
        use.stepIds.includes(step.value.type),
    ),
  ),
);
const rechecks: Record<string, string> = {
  press_enter: "当前会话与完整草稿",
  submit_account_binding_code: "绑定表单内容与提交目标",
  confirm_sign_out: "退出确认窗口与点击位置",
};
const recheck = computed({
  get: () =>
    step.value?.kind === "operation" && !!step.value.input_mapping.recheck,
  set: (value: boolean) => {
    const s = step.value;
    if (s?.kind !== "operation" || !rechecks[s.type]) return;
    if (value) s.input_mapping.recheck = { kind: "literal", value: true };
    else delete s.input_mapping.recheck;
  },
});
const timeoutInputs = computed(() =>
  Object.entries(flow.value.inputs).filter(
    ([, p]) =>
      p.type === "integer" &&
      typeof p.default === "number" &&
      p.default >= 1 &&
      p.default <= 20,
  ),
);
const wait = computed(() =>
  step.value?.kind === "operation"
    ? step.value.input_mapping.wait_seconds
    : undefined,
);

function setTimeoutSource(value: string) {
  const s = step.value;
  if (s?.kind !== "operation" || !protectedInfo.value) return;
  if (value === "literal") {
    s.input_mapping.wait_seconds = {
      kind: "literal",
      value: timeoutValue(flow.value, s) ?? 5,
    };
    return;
  }
  if (value === "share") {
    const seconds = timeoutValue(flow.value, s);
    if (
      typeof seconds !== "number" ||
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > 20
    )
      return;
    let n = 1;
    while (Object.hasOwn(flow.value.inputs, "wait_" + n)) n++;
    flow.value.inputs["wait_" + n] = {
      type: "integer",
      required: false,
      default: seconds,
      label: "核验超时 " + n,
    };
    value = "$input.wait_" + n;
  }
  s.input_mapping.wait_seconds = { kind: "ref", value };
}
function caption(id: string) {
  if (id === "inputs") return "动作输入";
  if (id === "outputs") return "动作输出";
  const i = flow.value.steps.findIndex((s) => s.id === id);
  return i < 0 ? "失效步骤" : "第 " + (i + 1) + " 步";
}
function describe(path: string) {
  const [, id] = path.split(".");
  if (!id) return "待选择来源";
  if (canonicalPath(path).startsWith("$input.")) {
    const input = flow.value.inputs[id];
    const label = input?.label || fieldName(id);
    return "动作输入 · " + label + (label === id ? "" : "（" + id + "）");
  }
  if (path.startsWith("$loop."))
    return id === "item" ? "当前循环 · 当前项" : "当前循环 · 序号（从 0 开始）";
  const prior = flow.value.steps.find((s) => s.id === id);
  return (
    caption(id) +
    " · " +
    (path.endsWith(".output.confidence")
      ? "匹配分数"
      : fieldName(path.split(".").at(-1)!)) +
    (prior ? "（" + title(prior) + "）" : "")
  );
}
function branch(action: string) {
  return (
    {
      continue: "继续",
      stop_success: "结束成功",
      stop_failure: "结束失败",
      stop_skipped: "结束跳过",
      skip: "跳过指定步骤",
    } as Record<string, string>
  )[action];
}
const nodes = computed(() => [
  {
    id: "inputs",
    timing: "",
    num: "入",
    name: "Action 输入",
    tag: "任务参数",
    summary:
      [
        protectedInfo.value?.input,
        ...Object.entries(flow.value.inputs).map(
          ([k, v]) => (v.label || fieldName(k)) + " · " + typeName(v.type),
        ),
      ]
        .filter(Boolean)
        .join("、") || "暂无输入",
  },
  ...flow.value.steps.map((s, i) => ({
    id: s.id,
    num: String(i + 1).padStart(2, "0"),
    name: s.group ? s.group + " / " + title(s) : title(s),
    timing: timingSummary(s),
    tag:
      s.kind === "operation" && isEntryStep(s)
        ? "旧版步骤"
        : s.kind === "condition"
          ? "判断"
          : s.kind === "loop"
            ? "循环"
            : operation(s.type)?.scope === "common"
              ? "通用"
              : "企微专属",
    summary:
      s.kind === "operation" && isEntryStep(s)
        ? "核验超时 " +
          (timeoutValue(flow.value, s) ?? "—") +
          " 秒" +
          (s.input_mapping.wait_seconds?.kind === "ref"
            ? " · " + describe(s.input_mapping.wait_seconds.value)
            : "")
        : s.kind === "condition"
          ? "是 → " +
            branch(s.condition.on_true.action) +
            " / 否 → " +
            branch(s.condition.on_false.action) +
            " · " +
            s.condition.clauses.map((c) => describe(c.source)).join("、")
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
                        r.id === m.resourceId &&
                        r.version === m.resourceVersion,
                    )?.definition.name ?? m.resourceId) +
                    " v" +
                    m.resourceVersion
                  : m.kind === "ref"
                    ? describe(m.value)
                    : String(m.value),
              ),
            ]
              .filter(Boolean)
              .join(" · ") ||
            (s.type === "open_qiwei" ? "核验窗口与会话" : "无需填写参数"),
  })),
  {
    id: "outputs",
    timing: "",
    num: "出",
    name: "Action 输出",
    tag: "返回结果",
    summary:
      [
        protectedInfo.value?.output,
        ...Object.keys(flow.value.outputs).map(fieldName),
      ]
        .filter(Boolean)
        .join(" · ") || "暂无输出",
  },
]);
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
      field === "steps" && detail
        ? "当前终端版本要求此处为“" +
          (protectedTitles[detail] ?? detail) +
          "”步骤，请核对发布目标。"
        : field === "inputs"
          ? "入口无法提供此输入，请核对参数类型和默认值。"
          : field === "outputs"
            ? "该输出与发布目标不兼容，请核对来源和版本。"
            : field === "type"
              ? "目标版本不支持此步骤，请核对操作与调用入口。"
              : "请核对此字段的来源、类型和范围。";
    return {
      id,
      field: field === "steps" ? "入口校验" : (detail ?? issue.field),
      message,
    };
  }),
);
const displayed = computed(() => [
  ...(touched.value ? issues.value.filter((i) => i.id !== "name") : []),
  ...reported.value,
]);
const picking = ref<"add" | "replace">();
const parameter = ref<"inputs" | "outputs">();
const declarations = computed(() =>
  selected.value === "inputs" ? flow.value.inputs : flow.value.outputs,
);
const entryStep = computed(
  () => step.value?.kind === "operation" && isEntryStep(step.value),
);
const publication = ref(false);
async function select(id: string) {
  picking.value = undefined;
  parameter.value = undefined;
  selected.value = id;
  await nextTick();
  inspector.value?.focus();
}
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
    field.scrollIntoView({ block: "nearest" });
    field
      .querySelector<globalThis.HTMLElement>(
        "select:not(:disabled),input:not(:disabled)",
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
  const original = flow.value.steps.slice();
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
    flow.value.steps = original;
    return;
  }
  touched.value = true;
  if (!offset)
    void select(
      original[original.findIndex((s) => s.id === id) - 1]?.id ?? "inputs",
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
      :title="title"
      :replacing="picking === 'replace' ? step : undefined"
      @close="picking = undefined"
      @choose="chooseStep"
    />
    <ParameterDialog
      v-if="parameter && !readOnly"
      :inputs="parameter === 'inputs'"
      :keys="Object.keys(declarations)"
      :options="sources('outputs')"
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
      class="panel notice flow-column"
      aria-label="步骤流程"
    >
      <div class="flow-bar">
        <h2>步骤流程</h2>
        <button
          v-if="!readOnly"
          type="button"
          :disabled="flow.steps.length >= 32"
          class="primary"
          @click="picking = 'add'"
        >
          添加步骤
        </button>
      </div>
      <div class="flow-path">
        <template
          v-for="(node, i) in nodes"
          :key="node.id"
        >
          <button
            :style="{ order: i * 4 }"
            type="button"
            class="flow-node"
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
          <small
            v-if="!flow.steps.length && i === 0"
            class="flow-empty"
            :style="{ order: 2 }"
          >{{
            readOnly
              ? "暂无步骤"
              : "还没有步骤。点击「添加步骤」选择第一个操作。"
          }}</small>
        </template>
      </div>
      <small v-if="!readOnly && flow.steps.length >= 32">每个动作最多 32 个步骤。</small>
    </section>
    <fieldset
      ref="inspector"
      :style="{ order: nodes.findIndex((n) => n.id === selected) * 4 + 1 }"
      :disabled="readOnly"
      tabindex="-1"
      class="panel notice flow-column"
      aria-label="参数检查器"
    >
      <div class="flow-bar">
        <h2>{{ nodes.find((n) => n.id === selected)?.name }}</h2>
        <button
          v-if="!step && !readOnly"
          type="button"
          :disabled="Object.keys(declarations).length >= 32"
          @click="parameter = selected === 'inputs' ? 'inputs' : 'outputs'"
        >
          {{ selected === "inputs" ? "添加输入" : "添加输出" }}
        </button>
        <small v-if="step">{{ caption(step.id) }} · {{ nodes[index + 1]?.tag
        }}{{ step.name ? " · " + operationName(step) : "" }}</small>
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
            !entryStep &&
            step.kind !== 'condition' &&
            operation(step.type)?.description
        "
      >
        {{ operation(step.type)?.description }}
      </p>
      <small v-if="protectedInfo && !step">{{
        selected === "inputs"
          ? "入口提供 · " + protectedInfo.input
          : "入口回执 · " + protectedInfo.output
      }}</small>
      <small v-if="!step && !Object.keys(declarations).length">{{
        selected === "inputs"
          ? "暂无自定义输入。步骤可直接使用常量或前序结果。"
          : "暂无自定义输出。执行状态会单独记录。"
      }}</small>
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
          <label>类型<select
            v-model="input.type"
            @change="delete input.default"
          >
            <option
              v-for="scalar in scalarTypes"
              :key="scalar"
              :value="scalar"
            >
              {{ typeName(scalar) }}
            </option>
          </select></label>
          <label class="flow-check"><input
            v-model="input.required"
            type="checkbox"
          >必填</label>
          <FlowDefault :model-value="input" />
          <small v-if="!input.required && input.default === undefined">此输入可选。请填写默认值或设为必填，才能在步骤和输出中引用。</small>
          <button
            v-for="link in consumers('$input.' + key)"
            :key="link.id + link.field"
            type="button"
            class="text-action"
            @click="select(link.id)"
          >
            {{ input.label || key }} → {{ caption(link.id) }} ·
            {{ fieldName(link.field) }} ↗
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
          :data-field="key"
        >
          <legend>{{ key }}</legend>
          <label>返回来源<select
            v-model="out.source"
            @change="
              out.type =
                (sources('outputs').find(
                  (s) => s.path === canonicalPath(out.source),
                )?.type as typeof out.type) ?? out.type
            "
          >
            <option value="">选择输入或步骤输出</option>
            <FlowSourceOptions
              :options="sources('outputs')"
              :describe="describe"
              :selected="out.source"
            /></select></label>
          <template v-if="out.source">
            <button
              type="button"
              class="text-action"
              @click="
                select(
                  sources('outputs').find(
                    (s) => s.path === canonicalPath(out.source),
                  )?.id ?? 'inputs',
                )
              "
            >
              查看来源 · {{ describe(out.source) }} ↗
            </button>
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
            :disabled="index === flow.steps.length - 1"
            @click="alter(1)"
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
            @click="alter()"
          >
            删除步骤
          </button>
        </div>
        <template v-if="entryStep">
          <fieldset
            v-if="wait"
            data-field="wait_seconds"
          >
            <legend>参数映射</legend>
            <label>核验超时来源
              <select
                :value="
                  wait.kind === 'ref' ? canonicalPath(wait.value) : 'literal'
                "
                @change="
                  setTimeoutSource(($event.target as HTMLSelectElement).value)
                "
              >
                <option value="literal">仅此步骤 · 固定值</option>
                <optgroup
                  v-if="timeoutInputs.length"
                  label="动作输入"
                >
                  <option
                    v-for="[key, param] in timeoutInputs"
                    :key="key"
                    :value="'$input.' + key"
                  >
                    {{ param.label || key }} · {{ key }} ·
                    {{ param.default }} 秒
                  </option>
                </optgroup>
              </select>
            </label>
            <template v-if="wait.kind === 'literal'">
              <label>核验超时（秒）<input
                v-model.number="wait.value"
                type="number"
                step="1"
                min="1"
                max="20"
                required
              ></label>
              <button
                type="button"
                :disabled="
                  Object.keys(flow.inputs).length >= 32 ||
                    typeof wait.value !== 'number' ||
                    !Number.isInteger(wait.value) ||
                    wait.value < 1 ||
                    wait.value > 20
                "
                @click="setTimeoutSource('share')"
              >
                提取为动作参数
              </button>
              <small>提取后，其他步骤可选择同一个超时参数。</small>
            </template>
            <button
              v-else-if="wait.kind === 'ref'"
              type="button"
              class="text-action"
              @click="select('inputs')"
            >
              编辑共享参数 · {{ describe(wait.value) }} ↗
            </button>
          </fieldset>
          <template v-if="step?.kind === 'operation' && rechecks[step.type]">
            <label class="flow-check"><input
              v-model="recheck"
              type="checkbox"
            >提交前再次核验</label>
            <small>再次核对{{
              rechecks[step.type]
            }}，不一致时立即停止。关闭后仍保留必需校验。</small>
          </template>
          <div
            v-if="usedResources?.length"
            class="flow-route builtin-source-links"
          >
            <strong>内置资源</strong>
            <a
              v-for="r in usedResources"
              :key="r.id"
              :href="resourcePath?.(r.id)"
              target="_blank"
              rel="noopener"
              :aria-label="r.definition.name + '（新窗口查看）'"
            >{{ r.definition.name }} ↗</a>
          </div>
          <small v-if="step">每个核验环节最多等待 1 至 20
            秒，条件满足即可继续。多次核验分别计时。需要额外停顿时，请设置执行前或执行后等待。</small>
        </template>
        <FlowCondition
          v-else-if="step.kind === 'condition'"
          :key="step.id"
          v-model="step.condition"
          :options="sources(step.id)"
          :describe="describe"
          :later="
            flow.steps
              .slice(index + 1)
              .map((s) => ({ id: s.id, name: title(s) }))
          "
          @select="select"
        />
        <FlowMappings
          v-else-if="operation(step.type)"
          :key="step.id + step.type"
          :inputs="flow.inputs"
          :model-value="step"
          :op="operation(step.type)!"
          :resources="resources"
          :sources="sources"
          :reusable-inputs="reusableInputs"
          :describe="describe"
          @select="select"
        />
        <StepSettings
          :key="'settings:' + step.id"
          :model-value="step"
          :can-retry="canRetry(step)"
          :operation-name="operationName(step)"
        />
        <h3>输出与下游引用</h3>
        <div
          v-for="out in produced(step).filter((o) => consumers(o.path).length)"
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
          <button
            v-for="link in consumers(out.path)"
            :key="link.id + link.field"
            type="button"
            class="text-action"
            @click="select(link.id)"
          >
            → {{ caption(link.id) }} · {{ fieldName(link.field) }} ↗
          </button>
        </div>
        <details v-if="produced(step).some((o) => !consumers(o.path).length)">
          <summary>其他可用输出</summary>
          <div
            v-for="out in produced(step).filter(
              (o) => !consumers(o.path).length,
            )"
            :key="out.path"
          >
            <span>{{ describe(out.path) }} · {{ typeName(out.type)
            }}<small v-if="outputDescription(step, out.path)">{{
              outputDescription(step, out.path)
            }}</small></span>
            <details>
              <summary>技术路径</summary>
              <code>{{ out.path }}</code>
            </details>
          </div>
        </details>
      </template>
    </fieldset>
  </div>
</template>
