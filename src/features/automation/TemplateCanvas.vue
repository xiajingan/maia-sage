<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref, nextTick, useTemplateRef, onScopeDispose } from "vue";
import Dialog from "../../ui/Dialog.vue";
import ButtonBinding from "./ButtonBinding.vue";
import {
  followupTemplate,
  referencesTo,
  removeReferences,
  resolveOperation,
} from "./followup";
import {
  moveComponent,
  pageComponents,
  setSidebarOrder,
} from "./template-pages";
import type {
  Template,
  TemplateComponent,
  Operation,
} from "../../api/automation";
import { acceptsTemplate, type TemplateLink } from "./template-bindings";
import type { Action } from "../actions/action-flow";
import TemplateDevice from "./TemplateDevice.vue";
import TemplateSample from "./TemplateSample.vue";
import TemplateIcon from "./TemplateIcon.vue";
import TemplatePreview from "./TemplatePreview.vue";
import { isBindingTemplate, templateIssue } from "./definition";

const model = defineModel<Template>({ required: true });
const selection = defineModel<string>("selection", { required: true });
const props = defineProps<{
  components: TemplateComponent[];
  actions: Action[];
  occupied?: Map<string, TemplateLink>;
  templateId?: string;
  operations: Operation[];
  loading: boolean;
  failed: boolean;
  canChoosePurpose: boolean;
  readOnly: boolean;
  canOpen: boolean;
}>();
const emit = defineEmits<{ reload: []; open: [id: string] }>();
type Kind = Template["components"][number]["type"];
const defaults = {
  contact: { label: "打开会话", hook: "open_chat" },
  text: { label: "填入聊天输入框", hook: "sidebar_draft" },
  input: { label: "备注", hook: "" },
  checkbox: { label: "我已核对以上信息", hook: "" },
  button: { label: "检查填写", hook: "" },
};
type Item = Template["components"][number];
const binding = computed(() => isBindingTemplate(model.value));
const followup = computed(() => model.value.purpose === "customer_followup");
const automatic = computed(
  () => followup.value && model.value.mode === "automatic",
);
function changeMode(enabled: boolean) {
  if (props.readOnly || !followup.value) return;
  model.value.mode = enabled ? "automatic" : "manual";
  model.value.mainAction = null;
}
const submitButtons = computed(() =>
  model.value.components.filter((c) => {
    const b = model.value.bindings?.find((b) => b.button === c.id);
    return (
      c.type === "button" &&
      c.action === "invoke" &&
      b &&
      resolveOperation(b, props.operations)?.eligibleForCompletion
    );
  }),
);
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
  model.value = next;
  selection.value = next.components[0]?.id ?? "";
  host.value = "工作台";
}
function complete(id: string) {
  if (props.readOnly) return;
  if (id)
    model.value.completion = { button: id, receipt: "followup.submitted" };
  else delete model.value.completion;
}
const library = computed(() =>
  props.components.filter((c) => c.environment === model.value.environment),
);
const atLimit = computed(() => model.value.components.length >= 12);
const added = (type: Kind) =>
  (type === "contact" || (type === "text" && !followup.value) || props.readOnly) &&
  model.value.components.some((c) => c.type === type);
function blocked(type: Kind) {
  if (followup.value && !sidebar.value && type !== "contact") return "请切换到侧边栏编排";
  if (binding.value && defaults[type].hook) return "需要客户任务";
  if (props.readOnly)
    return model.value.components.some((c) => c.type === type) ? "" : "只读";
  return atLimit.value && !added(type) ? "组件已满" : "";
}
const tabs = ["工作台", "侧边栏"];
const host = ref("工作台");
const relogin = ref(false);
const sidebar = computed(() => host.value === "侧边栏");
const visible = computed(() =>
  pageComponents(
    model.value.components,
    sidebar.value ? model.value.sidebarOrder : model.value.workbenchOrder,
  ),
);
const active = computed(() =>
  visible.value.find((c) => c.id === selection.value),
);
const meta = computed(() =>
  library.value.find((c) => c.type === active.value?.type),
);
const activeIndex = computed(() =>
  visible.value.findIndex((c) => c.id === selection.value),
);
const fixed = (item: Item) =>
  (binding.value && (item.id === "code" || item.id === "submit")) ||
  (followup.value && item.type === "contact" && !sidebar.value);
const missing = computed(() =>
  library.value.find(
    (c) => defaults[c.type].hook && !added(c.type) && !blocked(c.type),
  ),
);
const candidates = computed(() =>
  props.actions.filter((a) => acceptsTemplate(model.value, a.definition)),
);
function owner(id: string) {
  const link = props.occupied?.get(id);
  return link?.id === props.templateId ? undefined : link;
}
const busyActions = computed(() => candidates.value.filter((a) => owner(a.id)));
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
  if (main.value && owner(main.value.id))
    return "该主动作已绑定其他模板，请重新选择。";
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
  );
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
    if (!props.readOnly && !visible.value.includes(current)) addExisting(current);
    return select(current);
  }
  if (props.readOnly || atLimit.value) return;
  let id: string = type;
  for (let i = 2; model.value.components.some((c) => c.id === id); i++)
    id = type + i;
  const item: Item = { id, type, label: defaults[type].label };
  if (type === "button") item.action = "validate";
  if (type === "input") item.placeholder = "请输入备注";
  const items = model.value.components;
  const index = items.length - (binding.value ? 1 : 0);
  if (!binding.value && type !== "contact") {
    if (sidebar.value) model.value.workbenchOrder ??= items.map(c => c.id);
    else model.value.sidebarOrder ??= items.map(c => c.id);
  }
  items.splice(index, 0, item);
  if (sidebar.value || binding.value || type === "contact")
    model.value.sidebarOrder?.splice(index, 0, item.id);
  if (!sidebar.value || binding.value || type === "contact")
    model.value.workbenchOrder?.splice(index, 0, item.id);
  select(item);
}
function select(item: Item) {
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
  return !props.readOnly && !!item && !fixed(item);
}
function move(id: string, to: number) {
  const items = visible.value;
  const from = items.findIndex((c) => c.id === id);
  if (!movable(from) || !movable(to) || from === to) return;
  moveComponent(model.value, sidebar.value, from, to);
  selection.value = id;
}
function setOptionalText(key: "content" | "placeholder", value: string) {
  if (!active.value) return;
  if (value) active.value[key] = value;
  else delete active.value[key];
}
const availableHere = computed(() => binding.value || followup.value || props.readOnly ? [] :
  model.value.components.filter(c => !visible.value.includes(c)));
function addExisting(item: Item) {
  if (props.readOnly || visible.value.includes(item)) return;
  const key = sidebar.value ? "sidebarOrder" : "workbenchOrder";
  model.value[key]?.push(item.id);
  select(item);
}
function remove() {
  if (!movable(activeIndex.value)) return;
  const other = pageComponents(model.value.components,
    sidebar.value ? model.value.workbenchOrder : model.value.sidebarOrder);
  if (!binding.value && other.some(c => c.id === selection.value)) {
    const key = sidebar.value ? "sidebarOrder" : "workbenchOrder";
    model.value[key] = visible.value.filter(c => c.id !== selection.value).map(c => c.id);
    selection.value = visible.value[0]?.id ?? "";
    drawer.value = false;
    return;
  }
  if (followup.value) {
    const refs = referencesTo(model.value, selection.value);
    if (
      refs.length &&
      !globalThis.confirm(
        "移除后将解除「" +
          refs.join("、") +
          "」的相关映射或完成条件。确定移除？",
      )
    )
      return;
    removeReferences(model.value, selection.value);
  }
  const items = pageComponents(
    model.value.components,
    model.value.sidebarOrder,
  );
  const keep = (c: Item) => c.id !== selection.value;
  model.value.components = model.value.components.filter(keep);
  setSidebarOrder(model.value, items.filter(keep));
  if (model.value.workbenchOrder)
    model.value.workbenchOrder = model.value.workbenchOrder.filter(id => id !== selection.value);
  selection.value = visible.value[0]?.id ?? "";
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
  <section
    class="template-summary panel asset-panel"
    aria-label="模板配置"
  >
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
      <div
        v-if="followup"
        class="field"
      >
        执行方式
        <label>
          <input
            type="checkbox"
            :checked="automatic"
            :disabled="readOnly"
            @change="changeMode(($event.target as HTMLInputElement).checked)"
          >
          允许自动填写
        </label>
      </div>
      <div
        v-if="!followup || automatic"
        class="field main-action"
      >
        <div class="pair">
          <label for="template-action">主动作</label>
          <button
            v-if="main"
            class="text-action"
            :disabled="!canOpen"
            @click="emit('open', main.id)"
          >
            查看关联动作
          </button>
        </div>
        <select
          id="template-action"
          v-model="model.mainAction"
          :disabled="readOnly || binding"
        >
          <option :value="null">
            选择主动作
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
            :disabled="!!owner(a.id)"
          >
            {{ a.definition.name }}{{ !a.published ? "（草稿）" : ""
            }}{{
              owner(a.id)
                ? " · 已绑定「" + owner(a.id)?.template.name + "」"
                : ""
            }}
          </option>
        </select>
      </div>
      <label
        v-if="followup"
        class="field"
      >完成条件
        <select
          :value="model.completion?.button ?? ''"
          :disabled="readOnly"
          @change="complete(($event.target as HTMLSelectElement).value)"
        >
          <option value="">选择提交按钮</option>
          <option
            v-for="item in submitButtons"
            :key="item.id"
            :value="item.id"
          >
            {{ item.label }} · 提交成功
          </option>
        </select>
      </label>
      <p
        :class="problem ? 'warning' : 'match'"
        role="status"
      >
        {{
          problem ||
            (followup
              ? "映射与完成条件已匹配"
              : binding
                ? "绑定表单已匹配"
                : "两个锚点已匹配")
        }}
      </p>
    </div>
    <small v-if="followup">
      {{
        automatic
          ? "已关联终端的账号可由 Celt 在目标会话侧栏填写并提交。"
          : "仅本人填写，无需主动作。"
      }}
      保存草稿保留当前客户，正式提交成功后进入下一位。
    </small>
    <small v-else-if="!readOnly && !binding && !candidates.length">暂无兼容主动作，请先保存动作草稿或另存同类模板。</small>
    <small v-else-if="!readOnly && !binding && busyActions.length">主动作只能绑定一个模板。若需复用，请将原模板另存为自己的副本。</small>
  </section>
  <div class="template-grid">
    <aside class="panel asset-panel">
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
        readOnly ? "当前为只读模式" : "企业微信 · 两端共用组件"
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
                  (entry.type === "contact"
                    ? "打开客户会话"
                    : entry.type === "text"
                      ? "填入聊天输入框"
                      : "通用组件")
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
        <h2>{{ host }}顺序</h2>
        <small v-if="!readOnly">拖动组件或在属性中调整</small>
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
              <small>{{ index + 1 }}</small><TemplateIcon :name="item.type" />{{ item.label || item.id }}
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
      <div class="actions segments">
        <button
          v-for="tab in tabs"
          :key="tab"
          :aria-pressed="host === tab"
          @click="host = tab; selection = visible[0]?.id ?? ''"
        >
          {{ tab }}
        </button>
      </div>
      <div class="stage-hint">
        <small>{{
          followup ? (sidebar ? "在客户会话内填写并提交" : "点击联系人，进入客户会话") :
          (binding ? "两端使用同一份绑定表单" : "在当前页面添加、移除和排序")
        }}</small>
        <button
          v-if="sidebar && binding && model.sidebarOrder && !readOnly"
          class="text-action"
          @click="delete model.sidebarOrder"
        >
          恢复跟随工作台
        </button>
        <button
          v-for="item in availableHere"
          :key="item.id"
          class="text-action"
          @click="addExisting(item)"
        >
          + 复用{{ item.label }}
        </button>
      </div>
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
      <TemplateDevice
        :binding="binding"
        :name="model.name"
        :host="host"
      >
        <p v-if="followup">
          当前客户 · 林晓
        </p>
        <TemplateSample
          v-for="c in visible"
          :key="c.id"
          :item="c"
          :multiline="followup"
          :fixed-text="followup"
          :primary="model.completion?.button === c.id"
          :relogin="binding && relogin"
          :active="active?.id === c.id"
          :draggable="!readOnly && !fixed(c)"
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
          v-if="!followup && !readOnly && missing && !atLimit"
          class="empty"
          @click="choose(missing.type)"
        >
          ＋ 添加{{ missing.name }}
        </button>
        <small v-else-if="!visible.length">此处尚无组件。</small>
      </TemplateDevice>
      <small v-if="binding">首次绑定与重新核验共用此页。绑定码固定在首位，提交按钮固定在末位。</small>
      <small v-else-if="followup">本人可在工作台和匹配客户的聊天侧栏填写。自动填写仅在工作台进行。</small>
      <small v-else>示例数据，仅预览布局。运行时先开聊，再填入正文。</small>
    </section>
    <aside
      :class="{ panel: !narrow }"
      class="asset-panel properties-panel"
    >
      <template v-if="!active && !narrow">
        <h2>组件属性</h2>
        <small>从组件库添加或在页面中选择一个组件。</small>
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
          <small v-if="meta && !fixed(active) && active.type !== 'button'">{{ meta.description }}</small>
          <label class="field">{{
            active.type === "input" || active.type === "checkbox"
              ? fixed(active)
                ? "首次绑定时的标题"
                : "组件标题"
              : "按钮名称"
          }}<input
            v-model="active.label"
            :readonly="readOnly"
            maxlength="128"
          ></label>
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
            v-if="(!followup && defaults[active.type].hook) || fixed(active)"
            class="field"
          >
            锚点标识<code>{{ defaults[active.type].hook || active.id }}</code>
          </div>
          <small v-if="fixed(active)">本轮绑定码由当前会话核验。</small>
          <small v-else-if="binding && active.type !== 'button'">附加字段仅供本页使用，保持选填。</small>
          <small v-else-if="followup && active.type !== 'button'">
            组件标识 · {{ active.id }}
            <template v-if="referencesTo(model, active.id).length">
              · 用于{{ referencesTo(model, active.id).join("、") }}
            </template>
          </small>
          <div
            v-if="!readOnly && !fixed(active)"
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
    @close="preview = false"
  />
</template>
<style scoped>
.template-summary {
  padding: var(--space-3) var(--space-4);
}
.properties {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
  align-items: end;
}
.properties .field {
  flex: 1 1 auto;
}
.properties .main-action {
  flex: 2 1 15rem;
  max-inline-size: min(100%, var(--reading-width));
}
.properties .text-action,
.properties .segments button,
.template-grid .text-action {
  padding-block: 0;
  min-block-size: 0;
}
.properties .segments button {
  min-block-size: var(--control-height);
}
.properties .pair {
  flex-wrap: wrap;
}
.properties .field > label {
  display: flex;
  align-items: center;
  min-block-size: var(--control-height);
  gap: var(--space-2);
}
.properties .field input[type="checkbox"] {
  width: auto;
}
.properties .warning {
  flex: 1 1 13rem;
}
.stage-hint {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.template-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1.28fr);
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
.component-choice small {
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
.stage > small {
  background: var(--color-surface-muted);
  text-align: center;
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
.field input {
  width: 100%;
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
    grid-template-columns: minmax(0, 1fr);
  }
  .properties > * {
    max-inline-size: 100%;
    flex-basis: 100%;
  }
  .order {
    display: none;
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
