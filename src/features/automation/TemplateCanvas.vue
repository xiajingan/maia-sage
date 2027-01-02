<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref, nextTick, useTemplateRef, onScopeDispose } from "vue";
import Dialog from "../../ui/Dialog.vue";
import ButtonBinding from "./ButtonBinding.vue";
import { referencesTo, submissionButton } from "./followup";
import { moveComponent, membership } from "./template-pages";
import type {
  Template,
  TemplateComponent,
  Operation,
} from "../../api/automation";
import { acceptsTemplate } from "./template-bindings";
import type { Action } from "../actions/action-flow";
import FocusTabs from "./FocusTabs.vue";
import { useFocusEditor } from "./use-focus-editor";
import {
  eventOptions,
  limit,
  navigationWarning,
  type FocusCatalog,
  type Trigger,
} from "./focus-pages";
import { unusedId } from "./edit-layout";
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
  operations: Operation[];
  focusEvents: NonNullable<FocusCatalog["focusEvents"]>;
  componentActions: NonNullable<FocusCatalog["componentActions"]>;
  loading: boolean;
  failed: boolean;
  canChoosePurpose: boolean;
  readOnly: boolean;
  canOpen: boolean;
}>();
const emit = defineEmits<{
  reload: [];
  open: [id: string];
  create: [source?: string];
}>();
type Kind = Template["components"][number]["type"];
const defaults = {
  info: { label: "任务名称", hook: "" },
  contact: { label: "打开会话", hook: "open_chat" },
  text: { label: "待发送正文", hook: "" },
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
  if (
    !item.field ||
    !item.label.trim() ||
    item.label === infoFields[item.field]
  )
    item.label = infoFields[value];
  item.field = value;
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
  model.value = {
    name: model.value.name,
    environment: "wecom",
    mainAction: null,
    ...(!followup.value && { purpose: "customer_followup" as const }),
    components: [],
    focusPages: [{ id: "p1", componentIds: [], advance: [] }],
  };
  selectPage(0);
}
const library = computed(() =>
  props.components.filter((c) => c.environment === model.value.environment),
);
const atLimit = computed(() => model.value.components.length >= limit);
const added = (type: Kind) =>
  (type === "contact" || props.readOnly) &&
  model.value.components.some((c) => c.type === type);
function blocked(type: Kind) {
  if (
    binding.value &&
    (type === "info" || type === "text" || defaults[type].hook)
  )
    return "需要客户任务";
  if (props.readOnly)
    return model.value.components.some((c) => c.type === type) ? "" : "只读";
  return atLimit.value && !added(type) ? "组件已满" : "";
}
const relogin = ref(false);
const {
  pages,
  page,
  index: pageNumber,
  items: visible,
  selectPage,
  reveal,
  addPage,
  movePage,
  changePage,
  advance,
  changeAdvance,
  remove: removeItems,
  recompose,
} = useFocusEditor(model, selection, () => props.readOnly);
const active = computed(() =>
  visible.value.find((c) => c.id === selection.value),
);
const events = computed(() =>
  active.value ? eventOptions(active.value, props) : [],
);
const last = computed(() => pageNumber.value === pages.value.length - 1);
const hook = computed(() =>
  active.value?.action === "fill"
    ? "sidebar_draft"
    : active.value
      ? defaults[active.value.type].hook
      : "",
);
function changeTextSource(item: Item, select: globalThis.HTMLSelectElement) {
  const source = select.value;
  select.value = item.source ?? "";
  if (props.readOnly) return;
  if (source === "task.text") {
    if (
      item.content &&
      !globalThis.confirm("更改为任务正文会清除固定文本，确定继续？")
    )
      return;
    delete item.content;
    item.source = source;
  } else delete item.source;
}
const meta = computed(() =>
  library.value.find((c) => c.type === active.value?.type),
);
const activeIndex = computed(() =>
  visible.value.findIndex((c) => c.id === selection.value),
);
const fixed = (item: Item) =>
  binding.value && (item.id === "code" || item.id === "submit");
const candidates = computed(() =>
  props.actions.filter((a) => acceptsTemplate(model.value, a.definition)),
);
const source = computed(
  () =>
    (main.value?.published
      ? main.value
      : candidates.value.find((a) => a.published)
    )?.id,
);
const main = computed(() =>
  candidates.value.find((a) => a.id === model.value.mainAction?.id),
);
const compatible = computed(() => {
  if (followup.value)
    return !!main.value || (!!model.value.mainAction && props.readOnly);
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
  if (
    props.failed ||
    (!props.loading &&
      (!library.value.length ||
        (!binding.value &&
          (!props.focusEvents.length || !props.componentActions.length))))
  )
    return "组件和接口目录不可用，请重新读取。";
  if (props.loading) return "正在读取组件和接口…";
  return templateIssue(
    model.value,
    compatible.value,
    props.operations,
    props.components,
    props,
  );
});
const warning = computed(() =>
  !binding.value && model.value.mainAction && !problem.value
    ? navigationWarning(model.value)
    : "",
);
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
  const id = unusedId(type, model.value.components);
  const item: Item = { id, type, label: defaults[type].label };
  if (type === "info") {
    item.field =
      (Object.keys(infoFields) as Array<keyof typeof infoFields>).find(
        (field) => !visible.value.some((c) => c.field === field),
      ) ?? "task_name";
    item.label = infoFields[item.field];
  }
  if (type === "text") {
    if (followup.value) item.label = "固定文案";
    else item.source = "task.text";
  }
  if (type === "button") item.action = "validate";
  if (type === "input") item.placeholder = "请输入备注";
  if (binding.value) {
    const position = model.value.components.length - 1;
    model.value.components.splice(position, 0, item);
    page.value?.componentIds.splice(position, 0, id);
  } else if (page.value) {
    model.value.components.push(item);
    page.value.componentIds.push(id);
  }
  select(item);
}
function select(item: Item) {
  reveal(item.id);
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
  if (binding.value || !page.value) moveComponent(model.value, from, to);
  if (page.value) {
    page.value.componentIds.splice(from, 1);
    page.value.componentIds.splice(to, 0, id);
  }
  selection.value = id;
}
function setOptionalText(key: "content" | "placeholder", value: string) {
  if (!active.value) return;
  if (value) active.value[key] = value;
  else delete active.value[key];
}
function remove() {
  if (!movable(activeIndex.value) || fixed(active.value!)) return;
  if (removeItems()) drawer.value = false;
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
    v-if="!binding && !pages.length"
    class="panel asset-panel"
  >
    <h2>请重新编排焦点页面</h2>
    <p>
      旧模板的阶段、来源或页面顺序无法无损转换。请核对现有组件并配置每页的前进条件。
    </p>
    <button
      v-if="!readOnly"
      @click="recompose"
    >
      重新编排
    </button>
  </section>
  <div
    v-else
    class="template-grid"
  >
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
              {{ a.definition.name }}{{ !a.published ? "（草稿）" : "" }}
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
        <p
          v-else-if="warning"
          class="warning"
          role="status"
        >
          仅可人工执行。{{ warning }}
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
                  (added(entry.type)
                    ? "定位已有组件"
                    : binding
                      ? "通用组件"
                      : "添加到 P" + (pageNumber + 1))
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
                <small
                  v-if="page?.advance.some((t) => t.componentId === item.id)"
                >
                  {{
                    page.advance.find((t) => t.componentId === item.id)?.on ===
                      "click"
                      ? "点击时"
                      : "成功时"
                  }}
                  → {{ last ? "缺少下一页" : "P" + (pageNumber + 2) }}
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
        <strong>P1</strong>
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
      <FocusTabs
        v-else
        :pages="pages"
        :index="pageNumber"
        :read-only="readOnly"
        @select="selectPage"
        @move="movePage"
        @add="addPage"
        @remove="removeItems(true)"
      />
      <TemplateDevice
        :key="page?.id"
        :binding="binding"
        :name="model.name"
      >
        <TemplateSample
          v-for="c in visible"
          :key="c.id"
          :item="c"
          :multiline="followup"
          :primary="
            submissionButton(model) === c.id ||
              (!followup && c.action === 'fill')
          "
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
        <small v-if="!visible.length">{{
          readOnly ? "此页尚无组件。" : "请从组件库添加本页的第一个组件。"
        }}</small>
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
              @change="
                changeField(
                  active,
                  ($event.target as HTMLSelectElement)
                    .value as keyof typeof infoFields,
                )
              "
            >
              <option
                v-for="(label, field) in infoFields"
                :key="field"
                :value="field"
              >
                {{ label }}
              </option>
            </select>
          </label>
          <label class="field">{{
            active.type === "text" ||
              active.type === "info" ||
              active.type === "input" ||
              active.type === "checkbox"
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
            v-if="page && pages.length > 1"
            class="field"
          >
            所在页面
            <select
              :value="page.id"
              :disabled="readOnly"
              @change="changePage(($event.target as HTMLSelectElement).value)"
            >
              <option
                v-for="(target, i) in pages"
                :key="target.id"
                :value="target.id"
              >
                P{{ i + 1 }}
              </option>
            </select>
          </label>
          <label
            v-if="!followup && active.type === 'text'"
            class="field"
          >
            文本来源
            <select
              :value="active.source ?? ''"
              :disabled="readOnly"
              @change="
                changeTextSource(active, $event.target as HTMLSelectElement)
              "
            >
              <option value="task.text">任务正文</option>
              <option value="">固定文本</option>
            </select>
          </label>
          <label
            v-if="followup && active.action === 'invoke'"
            class="field"
          >
            启用条件
            <select
              :value="
                model.requireFilled?.includes(active.id) ? 'filled' : 'ready'
              "
              :disabled="readOnly"
              @change="
                membership(
                  model,
                  'requireFilled',
                  active.id,
                  ($event.target as HTMLSelectElement).value === 'filled',
                )
              "
            >
              <option value="ready">当前客户可填写</option>
              <option value="filled">当前客户必填项已填</option>
            </select>
          </label>
          <label
            v-if="active.type === 'text' && !active.source"
            class="field"
          >
            固定文本
            <textarea
              :value="active.content ?? ''"
              maxlength="1000"
              rows="4"
              :readonly="readOnly"
              placeholder="填写要展示的文字"
              @input="
                setOptionalText(
                  'content',
                  ($event.target as HTMLTextAreaElement).value,
                )
              "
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
              setOptionalText(
                'placeholder',
                ($event.target as HTMLInputElement).value,
              )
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
            :actions="componentActions"
            :page="page"
            :components="components"
            :read-only="readOnly"
            @locate="locate"
          />
          <label
            v-if="!binding && page && (events.length || advance)"
            class="field"
          >
            前进条件
            <select
              :disabled="readOnly || (last && !advance)"
              :value="advance ?? ''"
              @change="
                changeAdvance(
                  ($event.target as HTMLSelectElement).value as
                    Trigger['on'] | '',
                )
              "
            >
              <option value="">{{ last ? "末页 · 停留" : "停留" }}</option>
              <option
                v-if="advance && !events.some((e) => e.on === advance)"
                :value="advance"
                disabled
              >
                事件不可用，请重新选择
              </option>
              <option
                v-for="e in events"
                :key="e.on"
                :value="e.on"
                :disabled="last"
                :title="e.description"
              >
                {{ e.name }} →
                {{ last ? "缺少下一页" : "P" + (pageNumber + 2) }}
              </option>
            </select>
            <small v-if="advance === 'click' && active.action !== 'next'">通过校验后立即前进。操作失败时保留新页面，可重试原操作。</small>
          </label>
          <div
            v-if="(!followup && hook) || (binding && fixed(active))"
            class="field"
          >
            锚点标识<code>{{ hook || active.id }}</code>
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
