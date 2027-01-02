<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref, watch, nextTick, useTemplateRef, onScopeDispose } from "vue";
import Dialog from "../../ui/Dialog.vue";
import ButtonBinding from "./ButtonBinding.vue";
import {
  followupTemplate,
  referencesTo,
  removeReferences,
  submissionButton,
} from "./followup";
import {
  moveComponent,
  membership,
} from "./template-pages";
import type {
  Template,
  TemplateComponent,
  Operation,
} from "../../api/automation";
import { acceptsTemplate } from "./template-bindings";
import type { Action } from "../actions/action-flow";
import ExecutionStatePicker from "./ExecutionStatePicker.vue";
import TemplateDevice from "./TemplateDevice.vue";
import TemplateSample from "./TemplateSample.vue";
import TemplateIcon from "./TemplateIcon.vue";
import TemplatePreview from "./TemplatePreview.vue";
import { canConfigurePhases, isBindingTemplate, setDisplayPhases, syncTemplateProjection, templateIssue } from "./definition";
import { inPhase, phaseNames, type ExecutionPhase } from "./execution-phase";
import PhaseRuleEditor from "./PhaseRuleEditor.vue";
import { effectiveRules, phaseChoices, phaseSummary as ruleSummary, phaseRuleIssue, type PhaseCatalog, type PhaseRules } from "./phase-rules";

const model = defineModel<Template>({ required: true });
const selection = defineModel<string>("selection", { required: true });
const props = defineProps<{
  components: TemplateComponent[];
  actions: Action[];
  operations: Operation[];
  phaseConditions: PhaseCatalog["phaseConditions"];
  completionReceipts: PhaseCatalog["completionReceipts"];
  loading: boolean;
  failed: boolean;
  canChoosePurpose: boolean;
  readOnly: boolean;
  canOpen: boolean;
}>();
const emit = defineEmits<{ reload: []; open: [id: string]; create: [source?: string] }>();
type Kind = Template["components"][number]["type"];
const defaults = {
  info: { label: "任务名称", hook: "" },
  contact: { label: "打开会话", hook: "open_chat" },
  text: { label: "填入聊天输入框", hook: "sidebar_draft" },
  input: { label: "备注", hook: "" },
  checkbox: { label: "我已核对以上信息", hook: "" },
  button: { label: "检查填写", hook: "" },
};
type Item = Template["components"][number];
const binding = computed(() => isBindingTemplate(model.value));
const followup = computed(() => model.value.purpose === "customer_followup");
const infoFields = {
  task_name: "任务名称",
  execution_phase: "执行阶段",
  task_status: "任务状态",
  account: "执行账号",
  customer: "当前客户",
};
function changeField(item: Item, value: NonNullable<Item["field"]>) {
  if (props.readOnly || item.type !== "info") return;
  if (!item.field || !item.label.trim() || item.label === infoFields[item.field])
    item.label = infoFields[value];
  item.field = value;
  reveal(item);
}
function switchPurpose() {
  if (!props.canChoosePurpose || props.readOnly || binding.value) return;
  if (
    (model.value.components.length || model.value.mainAction) &&
    !globalThis.confirm(
      "切换用途会替换当前页面组件和配置，保留模板名称。确定切换？",
    )
  )
    return;
  const next: Template = followup.value
    ? {
        name: model.value.name,
        environment: "wecom",
        mainAction: null,
        components: [],
      }
    : followupTemplate(model.value.name);
  syncTemplateProjection(next);
  model.value = next;
  selection.value = next.components[0]?.id ?? "";
  phase.value = "preparing";
}
const library = computed(() =>
  props.components.filter((c) => c.environment === model.value.environment),
);
const atLimit = computed(() => model.value.components.length >= 12);
const added = (type: Kind) =>
  (type === "contact" || (type === "text" && !followup.value) || props.readOnly) &&
  model.value.components.some((c) => c.type === type);
function blocked(type: Kind) {
  if (binding.value && (type === "info" || defaults[type].hook)) return "需要客户任务";
  if (props.readOnly)
    return model.value.components.some((c) => c.type === type) ? "" : "只读";
  return atLimit.value && !added(type) ? "组件已满" : "";
}
const relogin = ref(false);
const visible = computed(() => model.value.components);
const phaseKeys = Object.keys(phaseNames) as ExecutionPhase[];
const phase = ref<ExecutionPhase>("preparing");
const editingRule = ref(false);
const choices = computed(() => phaseChoices(model.value, props));
const rules = computed(() => effectiveRules(model.value, choices.value));
function applyRules(next: PhaseRules) {
  if (props.readOnly || binding.value || phaseRuleIssue(next, choices.value)) return;
  model.value.phaseRules = next;
  editingRule.value = false;
}
function phasesFor(item: Item) {
  return phaseKeys.filter(key => inPhase(item, key));
}
function phaseSummary(item: Item) {
  return phasesFor(item).map(key => phaseNames[key]).join("、");
}
const samples = computed(() => binding.value
  ? visible.value
  : visible.value.filter(item => inPhase(item, phase.value)));
function changePhase(next: ExecutionPhase) {
  phase.value = next;
  if (!samples.value.some(item => item.id === selection.value))
    selection.value = samples.value[0]?.id ?? "";
}
function reveal(item: Item) {
  if (!binding.value && !inPhase(item, phase.value))
    phase.value = phasesFor(item)[0] ?? "running";
}
const active = computed(() =>
  visible.value.find((c) => c.id === selection.value),
);
watch(active, item => { if (item) reveal(item); }, { immediate: true });
const displayPhases = computed({
  get: () => active.value ? phasesFor(active.value) : [],
  set: (selected: ExecutionPhase[]) => {
    if (props.readOnly || !active.value) return;
    setDisplayPhases(model.value, active.value, phaseKeys.filter(key => selected.includes(key)));
    reveal(active.value);
  },
});
const meta = computed(() =>
  library.value.find((c) => c.type === active.value?.type),
);
const activeIndex = computed(() =>
  visible.value.findIndex((c) => c.id === selection.value),
);
const fixed = (item: Item) =>
  (binding.value && (item.id === "code" || item.id === "submit")) ||
  (followup.value && item.type === "contact");
const missing = computed(() =>
  library.value.find(
    (c) => c.type === (phase.value === "preparing" ? "contact" : "text") && !added(c.type) && !blocked(c.type),
  ),
);
const candidates = computed(() =>
  props.actions.filter((a) => acceptsTemplate(model.value, a.definition)),
);
const source = computed(() => (main.value?.published ? main.value : candidates.value.find(a => a.published))?.id);
const main = computed(() =>
  candidates.value.find((a) => a.id === model.value.mainAction?.id),
);
const compatible = computed(() => {
  if (followup.value) return !!main.value;
  return main.value
    ? main.value.definition.builtin === "send"
    : !!model.value.mainAction;
});
const problem = computed(() => {
  if (
    model.value.mainAction &&
    !main.value &&
    props.actions.some((a) => a.id === model.value.mainAction?.id)
  )
    return "主动作与当前模板不兼容，请重新选择。";
  if (main.value && !main.value.published)
    return "请先保存模板草稿并发布关联的执行动作，再发布模板。";
  if (props.failed || (!props.loading && !library.value.length))
    return "组件和接口目录不可用，请重新读取。";
  if (props.loading) return "正在读取组件和接口…";
  return templateIssue(
    model.value,
    compatible.value,
    props.operations,
    props.components,
  ) || (binding.value ? "" : phaseRuleIssue(rules.value, choices.value));
});
const preview = ref(false);
const screen = globalThis.matchMedia?.("(max-width: 68rem)");
const narrow = ref(!!screen?.matches);
const drawer = ref(false);
function resize() {
  narrow.value = !!screen?.matches;
  drawer.value = false;
}
screen?.addEventListener("change", resize);
onScopeDispose(() => screen?.removeEventListener("change", resize));
function choose(type: Kind) {
  const current = model.value.components.find((c) => c.type === type);
  if (blocked(type)) return;
  if (current && added(type)) {
    return select(current);
  }
  if (props.readOnly || atLimit.value) return;
  let id: string = type;
  for (let i = 2; model.value.components.some((c) => c.id === id); i++)
    id = type + i;
  const item: Item = { id, type, label: defaults[type].label };
  if (type === "info") {
    if (phase.value !== "running") {
      item.field = "execution_phase";
      item.phases = [phase.value];
    } else {
      item.field = (Object.keys(infoFields) as Array<keyof typeof infoFields>)
        .find(value => !visible.value.some(part => part.field === value)) ?? "task_name";
    }
    item.label = infoFields[item.field];
  }
  if (type === "button") item.action = "validate";
  if (type === "input") item.placeholder = "请输入备注";
  const items = model.value.components;
  const index = items.length - (binding.value ? 1 : 0);
  items.splice(index, 0, item);
  syncTemplateProjection(model.value);
  select(item);
}
function select(item: Item) {
  reveal(item);
  selection.value = item.id;
  if (narrow.value) drawer.value = true;
}
const stage = useTemplateRef("stage");
async function locate(id: string) {
  selection.value = id;
  drawer.value = false;
  await nextTick();
  const target = stage.value?.querySelector<globalThis.HTMLButtonElement>(
    ".sample[aria-pressed=true]",
  );
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "nearest" });
}
function movable(index: number) {
  const item = visible.value[index];
  return !props.readOnly && !!item && (!binding.value || !fixed(item));
}
function move(id: string, to: number) {
  const items = visible.value;
  const from = items.findIndex((c) => c.id === id);
  if (!movable(from) || !movable(to) || from === to) return;
  moveComponent(model.value, from, to);
  syncTemplateProjection(model.value);
  selection.value = id;
}
function setOptionalText(key: "content" | "placeholder", value: string) {
  if (!active.value) return;
  if (value) active.value[key] = value;
  else delete active.value[key];
}
function remove() {
  if (!movable(activeIndex.value) || fixed(active.value!)) return;
  if (followup.value) {
    const refs = referencesTo(model.value, selection.value);
    if (
      refs.length &&
      !globalThis.confirm(
        "移除后将解除「" +
          refs.join("、") +
          "」的相关映射。确定移除？",
      )
    )
      return;
    removeReferences(model.value, selection.value);
  }
  const id = selection.value;
  model.value.components = visible.value.filter(c => c.id !== id);
  membership(model.value, "requireFilled", id, false);
  syncTemplateProjection(model.value);
  selection.value = samples.value[0]?.id ?? "";
  drawer.value = false;
}
defineExpose({
  problem,
  showPreview: () => {
    preview.value = true;
  },
});
</script>
<template>
  <div class="template-grid">
    <section
      class="template-summary panel asset-panel"
      aria-label="模板配置"
    >
      <h2>模板配置</h2>
      <div class="properties">
        <div
          v-if="canChoosePurpose && !binding && !readOnly"
          class="field"
        >
          模板用途
          <div class="actions segments">
            <button
              :aria-pressed="!followup"
              @click="followup && switchPurpose()"
            >
              企微单聊
            </button>
            <button
              :aria-pressed="followup"
              @click="!followup && switchPurpose()"
            >
              客户跟进记录
            </button>
          </div>
        </div>
        <div class="field main-action">
          <label for="template-action">主动作</label>
          <select
            id="template-action"
            v-model="model.mainAction"
            :disabled="readOnly || binding"
          >
            <option :value="null">
              请选择主动作
            </option>
            <option
              v-if="model.mainAction && !main"
              :value="model.mainAction"
            >
              已关联主动作（详情不可见）
            </option>
            <option
              v-for="a in candidates"
              :key="a.id"
              :value="{ id: a.id }"
            >
              {{ a.definition.name }}{{ !a.published ? "（草稿）" : ""
              }}
            </option>
          </select>
          <div
            v-if="(!binding && !readOnly) || main"
            class="actions"
          >
            <button
              v-if="!binding && !readOnly"
              class="text-action"
              @click="emit('create', source)"
            >
              ＋ 新建动作
            </button>
            <button
              v-if="main"
              class="text-action"
              :disabled="!canOpen"
              @click="emit('open', main.id)"
            >
              查看关联动作
            </button>
          </div>
        </div>
        <p
          v-if="problem && !loading"
          class="warning"
          role="status"
        >
          {{ problem }}
        </p>
      </div>
    </section>
    <aside class="component-library panel asset-panel">
      <div class="pair">
        <h2>组件库</h2>
        <button
          v-if="!loading"
          class="text-action"
          aria-label="刷新组件和接口目录"
          @click="emit('reload')"
        >
          刷新
        </button>
      </div>
      <small v-if="loading">正在加载…</small>
      <small
        v-else-if="failed"
        role="alert"
      >读取失败，请刷新目录。</small>
      <small v-else-if="atLimit">已达到 12 个组件的上限。</small>
      <small v-else>{{
        readOnly ? "当前为只读模式" : "选择组件即可添加或定位"
      }}</small>
      <RecordList
        spaced
        class="component-list"
      >
        <RecordItem
          v-for="entry in library"
          :key="entry.type"
        >
          <button
            class="component-choice"
            :aria-label="
              entry.name + (added(entry.type) ? ' · 定位' : ' · 添加')
            "
            :aria-description="blocked(entry.type) || entry.description"
            :title="entry.description"
            :aria-pressed="active?.type === entry.type"
            :disabled="!!blocked(entry.type)"
            @click="choose(entry.type)"
          >
            <span
              class="component-icon"
              :class="entry.type"
            ><TemplateIcon :name="entry.type" /></span>
            <span>
              <strong>{{ entry.name }}</strong>
              <small>{{
                blocked(entry.type) ||
                  (binding ? "通用组件" : entry.type === "info" ? "可选显示阶段" :
                    entry.type === "contact" ? phaseNames.preparing : phaseNames.running)
              }}</small>
            </span>
            <TemplateIcon
              v-if="!blocked(entry.type)"
              :name="added(entry.type) ? 'check' : 'plus'"
            />
          </button>
        </RecordItem>
      </RecordList>
      <div class="order asset-panel">
        <h2>组件顺序</h2>
        <RecordList
          spaced
          class="component-list"
          aria-label="组件顺序"
        >
          <RecordItem
            v-for="(item, index) in visible"
            :key="item.id"
          >
            <button
              class="order-button"
              :aria-pressed="active?.id === item.id"
              @click="select(item)"
            >
              <small>{{ index + 1 }}</small><TemplateIcon :name="item.type" />
              <span>
                {{ item.label || item.id }}
                <small v-if="!binding">
                  {{ phaseSummary(item) }}
                </small>
              </span>
            </button>
          </RecordItem>
        </RecordList>
      </div>
    </aside>
    <section
      ref="stage"
      class="stage panel asset-panel"
      aria-label="H5 页面布局"
    >
      <div
        v-if="binding"
        class="actions segments"
      >
        <button
          :aria-pressed="!relogin"
          @click="relogin = false"
        >
          首次绑定
        </button>
        <button
          :aria-pressed="relogin"
          @click="relogin = true"
        >
          重新核验
        </button>
      </div>
      <template v-else>
        <ExecutionStatePicker
          label="预览阶段"
          :model-value="phase"
          @update:model-value="changePhase"
        />
        <button
          type="button"
          class="rule-summary"
          aria-haspopup="dialog"
          :disabled="loading || failed"
          @click="editingRule = true"
        >
          <small aria-live="polite">
            <strong>进入条件</strong> · {{ ruleSummary(phase, rules, choices) }}
          </small>
          <span>{{ readOnly || phase === "preparing" ? "查看" : "配置" }}</span>
        </button>
        <PhaseRuleEditor
          v-if="editingRule"
          :phase="phase"
          :rules="rules"
          :choices="choices"
          :read-only="readOnly"
          @close="editingRule = false"
          @apply="applyRules"
        />
      </template>
      <TemplateDevice
        :binding="binding"
        :name="model.name"
      >
        <TemplateSample
          v-for="c in samples"
          :key="c.id"
          :item="c"
          :phase="phase"
          :multiline="followup"
          :fixed-text="followup"
          :primary="submissionButton(model) === c.id"
          :relogin="binding && relogin"
          :active="active?.id === c.id"
          :draggable="!readOnly && (!binding || !fixed(c))"
          @click="select(c)"
          @dragstart="$event.dataTransfer?.setData('text/plain', c.id)"
          @dragover.prevent
          @drop.prevent="
            !readOnly &&
              $event.dataTransfer &&
              $event.dataTransfer.getData('text/plain') !== c.id &&
              move($event.dataTransfer.getData('text/plain'), visible.indexOf(c))
          "
        />
        <button
          v-if="phase !== 'completed' && !followup && !readOnly && missing && !atLimit"
          class="empty"
          @click="choose(missing.type)"
        >
          ＋ 添加{{ missing.name }}
        </button>
        <small v-else-if="!samples.length">{{ phase === "completed" ? "已完成" : "此处尚无组件。" }}</small>
      </TemplateDevice>
    </section>
    <aside
      :class="{ panel: !narrow }"
      class="asset-panel properties-panel"
    >
      <template v-if="!active && !narrow">
        <h2>组件属性</h2>
      </template>
      <button
        v-if="narrow && active"
        @click="drawer = true"
      >
        配置{{ meta?.name ?? "组件" }}
      </button>
      <component
        :is="narrow ? Dialog : 'div'"
        v-if="active && (!narrow || drawer)"
        v-bind="
          narrow
            ? {
              visible: drawer,
              header: (meta?.name ?? '组件') + '配置',
              modal: true,
              draggable: false,
              class: 'asset-drawer',
            }
            : {}
        "
        @update:visible="drawer = false"
      >
        <div class="asset-panel settings">
          <h2
            v-if="!narrow"
            class="pair"
          >
            {{ meta?.name ?? "组件" }}配置<TemplateIcon :name="active.type" />
          </h2>
          <label
            v-if="active.type === 'info'"
            class="field"
          >
            展示字段
            <select
              :value="active.field"
              :disabled="readOnly"
              @change="changeField(active, ($event.target as HTMLSelectElement).value as keyof typeof infoFields)"
            >
              <option
                v-for="(label, field) in infoFields"
                :key="field"
                :value="field"
              >{{ label }}</option>
            </select>
          </label>
          <label class="field">{{
            active.type === "info" || active.type === "input" || active.type === "checkbox"
              ? fixed(active)
                ? "首次绑定时的标题"
                : "组件标题"
              : "按钮名称"
          }}<input
            v-model="active.label"
            :readonly="readOnly"
            maxlength="128"
          ></label>
          <div
            v-if="canConfigurePhases(model, active)"
            class="field phase-settings"
            role="group"
            aria-label="显示阶段"
          >
            显示阶段
            <div class="actions">
              <label
                v-for="(label, key) in phaseNames"
                :key="key"
              >
                <input
                  v-model="displayPhases"
                  type="checkbox"
                  :value="key"
                  :disabled="readOnly || (displayPhases.length === 1 && displayPhases[0] === key)"
                >
                {{ label }}
              </label>
            </div>
          </div>
          <small v-else-if="!binding">显示阶段 · {{ phaseSummary(active) }}</small>
          <label
            v-if="followup && active.action === 'invoke'"
            class="field"
          >
            启用条件
            <select
              :value="model.requireFilled?.includes(active.id) ? 'filled' : 'ready'"
              :disabled="readOnly"
              @change="membership(model, 'requireFilled', active.id, ($event.target as HTMLSelectElement).value === 'filled')"
            >
              <option value="ready">当前客户可填写</option>
              <option value="filled">当前客户必填项已填</option>
            </select>
          </label>
          <label
            v-if="followup && active.type === 'text'"
            class="field"
          >
            固定文本
            <textarea
              :value="active.content ?? ''"
              maxlength="1000"
              rows="4"
              :readonly="readOnly"
              placeholder="填写要放入客户聊天输入框的文字"
              @input="setOptionalText('content', ($event.target as HTMLTextAreaElement).value)"
            />
          </label>
          <label
            v-if="fixed(active) && active.type === 'input'"
            class="field"
          >重新核验时的标题<input
            v-model="active.reloginLabel"
            maxlength="128"
            :readonly="readOnly"
          ></label>
          <label
            v-if="active.type === 'input'"
            class="field"
          >输入提示<input
            :value="active.placeholder"
            :readonly="readOnly"
            maxlength="128"
            @input="
              setOptionalText('placeholder', ($event.target as HTMLInputElement).value)
            "
          ></label>
          <label v-if="active.type === 'input' || active.type === 'checkbox'">
            <input
              v-model="active.required"
              type="checkbox"
              :disabled="readOnly || binding"
            >
            必填
          </label>
          <ButtonBinding
            v-if="active.type === 'button'"
            :key="active.id"
            :item="active"
            :template="model"
            :operations="operations"
            :components="components"
            :read-only="readOnly"
            @locate="locate"
          />
          <div
            v-if="(!followup && defaults[active.type].hook) || (binding && fixed(active))"
            class="field"
          >
            锚点标识<code>{{ defaults[active.type].hook || active.id }}</code>
          </div>
          <small v-else-if="binding && active.type !== 'button'">附加字段仅供本页使用，保持选填。</small>
          <small v-else-if="followup && active.type !== 'button'">
            组件标识 · {{ active.id }}
            <template v-if="referencesTo(model, active.id).length">
              · 用于{{ referencesTo(model, active.id).join("、") }}
            </template>
          </small>
          <div
            v-if="!readOnly && (!binding || !fixed(active))"
            class="actions"
          >
            <button
              :disabled="!movable(activeIndex - 1)"
              @click="move(active.id, activeIndex - 1)"
            >
              上移
            </button>
            <button
              :disabled="!movable(activeIndex + 1)"
              @click="move(active.id, activeIndex + 1)"
            >
              下移
            </button>
            <button
              v-if="!fixed(active)"
              class="text-action remove"
              @click="remove"
            >
              移除组件
            </button>
          </div>
          <button
            v-if="narrow"
            class="primary"
            @click="drawer = false"
          >
            完成
          </button>
        </div>
      </component>
    </aside>
  </div>
  <TemplatePreview
    v-if="preview"
    :template="model"
    :choices="choices"
    :rules="rules"
    @close="preview = false"
  />
</template>
<style scoped>
.template-summary {
  grid-area: summary;
}
.component-library {
  grid-area: library;
}
.stage {
  grid-area: stage;
}
.properties-panel {
  grid-area: settings;
}
.properties {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
}
.properties .actions {
  flex-wrap: wrap;
}
.properties .main-action .actions {
  justify-content: space-between;
}
.template-grid .text-action {
  padding-block: 0;
  min-block-size: 0;
}
.properties .segments button {
  min-block-size: var(--control-height);
}
.template-grid {
  display: grid;
  grid-template-areas:
    "library stage summary"
    "library stage settings";
  grid-template-rows: min-content 1fr;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1.35fr);
  gap: var(--space-3);
  align-items: start;
}
.template-grid .panel {
  margin: 0;
  padding: var(--space-4);
}
.component-list,
.component-choice,
.order {
  display: grid;
  gap: var(--space-3);
  min-inline-size: 0;
}
button.component-choice,
button.order-button {
  inline-size: 100%;
}
button.component-choice {
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: center;
  text-align: start;
  padding: var(--space-3);
  border-radius: var(--radius-panel);
  color: var(--color-ink);
}
.component-choice small,
.order-button small {
  display: block;
}
.component-icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  color: var(--color-action);
  background: var(--color-soft);
  border-radius: var(--radius-control);
}
.component-icon.text {
  color: var(--color-success);
  background: var(--color-success-bg);
}
.component-choice[aria-pressed="true"] .component-icon {
  background: var(--color-action);
  color: var(--color-surface);
}
.order {
  border-block-start: var(--line-thin) solid var(--color-line);
  padding-block-start: var(--space-4);
  margin-block-start: var(--space-2);
}
.order {
  gap: var(--space-2);
}
button.order-button {
  white-space: normal;
  overflow-wrap: anywhere;
  display: flex;
  align-items: center;
  text-align: start;
  gap: var(--space-2);
  border-color: transparent;
  color: var(--color-ink);
}
.stage {
  justify-items: center;
  background:
    radial-gradient(
        var(--color-line) var(--line-thin),
        transparent var(--line-thin)
      )
      center/var(--space-4) var(--space-4),
    var(--color-surface-muted);
  gap: var(--space-4);
}
.stage .segments {
  justify-content: center;
  background: var(--color-surface);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-panel);
  padding: var(--space-1);
  gap: 0;
}
.segments button {
  padding-inline: var(--space-3);
  border-color: transparent;
  color: var(--color-muted);
  font-size: var(--text-small);
}
.segments button[aria-pressed="true"] {
  background: var(--color-action);
  color: var(--color-surface);
}
button.rule-summary {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  text-align: start;
  white-space: normal;
  min-inline-size: 0;
  max-inline-size: 100%;
  overflow-wrap: anywhere;
}
.rule-summary span {
  flex-shrink: 0;
  font-size: var(--text-small);
  color: var(--color-action);
}
.pair {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.pair svg {
  color: var(--color-action);
}
.field {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  color: var(--color-ink);
  font-weight: var(--weight-medium);
}
.field input:not([type="checkbox"]) {
  width: 100%;
}
.phase-settings .actions {
  flex-wrap: wrap;
  gap: var(--space-2);
}
.phase-settings label {
  display: flex;
  align-items: center;
  min-block-size: var(--touch-target);
  gap: var(--space-1);
  font-size: var(--text-small);
}
.phase-settings input {
  margin: 0;
  accent-color: var(--color-action);
}
.field code,
.field small {
  display: block;
  background: var(--color-surface-muted);
  border-radius: var(--radius-control);
  padding: var(--space-2) var(--space-3);
  font-size: var(--text-small);
  color: var(--color-chrome-text);
}
.settings {
  gap: var(--space-4);
}
.settings button.remove {
  color: var(--color-danger);
}
.match {
  background: var(--color-success-bg);
  color: var(--color-success);
  border-radius: var(--radius-control);
  padding: var(--space-3);
  font-size: var(--text-small);
}
button.empty {
  border-style: dashed;
  border-color: var(--color-active-line);
  width: 100%;
  margin-block-start: var(--space-3);
}
@media (max-width: 75rem) {
  .template-grid .panel {
    padding: var(--space-3);
  }
  button.component-choice {
    padding: var(--space-2);
  }
}
@media (max-width: 68rem) {
  .template-grid {
    grid-template-areas: "summary" "library" "stage" "settings";
    grid-template-rows: auto;
    grid-template-columns: minmax(0, 1fr);
  }
  .order .component-list {
    max-block-size: 12rem;
    overflow-y: auto;
  }
  .component-list {
    grid-template-columns: 1fr 1fr;
  }
  .component-choice span small {
    font-size: var(--text-small);
  }
  .component-list {
    gap: var(--space-2);
  }
  .component-choice {
    gap: var(--space-1);
  }
  .segments button {
    padding-inline: var(--space-2);
  }
  @media (max-width: 24rem) {
    button.component-choice {
      grid-template-columns: auto minmax(0, 1fr);
      font-size: var(--text-small);
    }
    .component-choice > svg {
      display: none;
    }
  }
  :global(.asset-drawer.p-dialog) {
    inline-size: 100vw;
    block-size: 100dvh;
    max-block-size: 100dvh;
    margin: 0;
    border-radius: 0;
  }
}
</style>
