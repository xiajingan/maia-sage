<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref, onScopeDispose } from "vue";
import Dialog from "primevue/dialog";
import type { Template } from "../../api/automation";
import type { Action } from "../actions/action-flow";
import TemplateDevice from "./TemplateDevice.vue";
import TemplateSample from "./TemplateSample.vue";
import TemplateIcon from "./TemplateIcon.vue";
import TemplatePreview from "./TemplatePreview.vue";
import { isBindingTemplate, templateIssue } from "./definition";

const model = defineModel<Template>({ required: true });
const selection = defineModel<string>("selection", { required: true });
const props = defineProps<{
  actions: Action[];
  readOnly: boolean;
  canOpen: boolean;
}>();
const emit = defineEmits<{ open: [id: string] }>();
type Kind = Template["components"][number]["type"];
const types = {
  contact: {
    title: "联系人",
    label: "打开会话",
    input: "执行目标 · recipient",
    hook: "open_chat@1",
    host: "工作台",
    result: "打开目标单聊后进入填入阶段",
  },
  text: {
    title: "文本内容",
    label: "填入聊天输入框",
    input: "消息正文 · message",
    hook: "sidebar_draft@1",
    host: "聊天侧栏",
    result: "确认交接后完成当前执行项，发送结果另计",
  },
  input: {
    title: "输入框",
    label: "备注",
    input: "仅保留在本页",
    host: "本页",
    hook: "",
    result: "填写内容不会随任务或绑定提交",
  },
  checkbox: {
    title: "复选框",
    label: "我已核对以上信息",
    input: "仅保留在本页",
    host: "本页",
    hook: "",
    result: "选中状态不会随任务或绑定提交",
  },
  button: {
    title: "按钮",
    label: "检查填写",
    input: "本页附加字段",
    host: "本页",
    hook: "",
    result: "仅检查或清空附加字段",
  },
};
type Item = Template["components"][number];
const binding = computed(() => isBindingTemplate(model.value));
const library = computed(() =>
  (Object.keys(types) as Kind[]).filter(
    (kind) => !binding.value || !types[kind].hook,
  ),
);
const atLimit = computed(() => model.value.components.length >= 12);
const added = (type: Kind) =>
  !!types[type].hook && model.value.components.some((c) => c.type === type);
const tabs = computed(() =>
  binding.value ? ["首次绑定", "重新核验"] : ["完整页面", "工作台", "聊天侧栏"],
);
const host = ref(tabs.value[0]!);
const active = computed(() =>
  model.value.components.find((c) => c.id === selection.value),
);
const activeIndex = computed(() =>
  model.value.components.findIndex((c) => c.id === selection.value),
);
const fixed = (item: Item) =>
  binding.value && (item.id === "code" || item.id === "submit");
const visible = computed(() =>
  model.value.components.filter(
    (c) =>
      !types[c.type].hook ||
      host.value === "完整页面" ||
      types[c.type].host === host.value,
  ),
);
const missing = computed(() =>
  (["contact", "text"] as const).find(
    (kind) =>
      !added(kind) &&
      (host.value === "完整页面" || host.value === types[kind].host),
  ),
);
const candidates = computed(() =>
  props.actions.filter(
    (a) =>
      a.definition.environment === "wecom" &&
      a.definition.kind === "action" &&
      (binding.value
        ? a.definition.builtin === "bind"
        : !a.definition.builtin || a.definition.builtin === "send"),
  ),
);
const main = computed(() =>
  candidates.value.find(
    (a) =>
      a.id === model.value.mainAction?.id &&
      a.version === model.value.mainAction.version,
  ),
);
const problem = computed(() =>
  templateIssue(
    model.value,
    main.value
      ? main.value.definition.builtin === "send"
      : !!model.value.mainAction,
  ),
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
  if (current && (types[type].hook || props.readOnly)) return select(current);
  if (props.readOnly || atLimit.value) return;
  let id: string = type;
  for (let i = 2; model.value.components.some((c) => c.id === id); i++)
    id = type + i;
  const item: Item = { id, type, label: types[type].label, version: 1 };
  if (type === "button") item.action = "validate";
  if (type === "input") item.placeholder = "请输入备注";
  const items = model.value.components;
  items.splice(items.length - (binding.value ? 1 : 0), 0, item);
  select(item);
}
function select(item: Item) {
  selection.value = item.id;
  if (host.value !== "完整页面" && types[item.type].hook)
    host.value = types[item.type].host;
  if (narrow.value) drawer.value = true;
}
function movable(index: number) {
  const item = model.value.components[index];
  return !props.readOnly && !!item && !fixed(item);
}
function move(id: string, to: number) {
  const items = model.value.components;
  const from = items.findIndex((c) => c.id === id);
  if (!movable(from) || !movable(to) || from === to) return;
  items.splice(to, 0, items.splice(from, 1)[0]!);
  selection.value = id;
}
function setPlaceholder(value: string) {
  if (!active.value) return;
  if (value) active.value.placeholder = value;
  else delete active.value.placeholder;
}
function remove() {
  if (!movable(activeIndex.value)) return;
  model.value.components = model.value.components.filter(
    (c) => c.id !== selection.value,
  );
  selection.value = model.value.components[0]?.id ?? "";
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
    <aside class="panel asset-panel">
      <h2>组件库</h2>
      <small>{{ readOnly ? "当前为只读模式" : "点击添加或定位组件" }}</small>
      <small v-if="atLimit">已达到每页 12 个组件的上限。</small>
      <RecordList
        spaced
        class="component-list"
      >
        <RecordItem
          v-for="type in library"
          :key="type"
        >
          <button
            class="component-choice"
            :aria-label="
              types[type].title +
                (added(type) ? ' ✓ ' : ' ＋ ') +
                types[type].host
            "
            :aria-pressed="active?.type === type"
            :disabled="
              readOnly
                ? !model.components.some((c) => c.type === type)
                : atLimit && !added(type)
            "
            @click="choose(type)"
          >
            <span
              class="component-icon"
              :class="type"
            ><TemplateIcon :name="type" /></span>
            <span><strong>{{ types[type].title }}</strong><small>{{ types[type].host }}</small></span>
            <TemplateIcon :name="added(type) ? 'check' : 'plus'" />
            <span
              v-if="types[type].hook"
              class="example"
            >{{ type === "contact" ? "林晓" : "祝你今天工作顺利！"
            }}<span v-if="type === 'contact'">打开会话 ›</span></span>
          </button>
        </RecordItem>
      </RecordList>
      <div class="order asset-panel">
        <h2>页面顺序</h2>
        <small>{{ readOnly ? "只读" : "拖动画布卡片或在右侧调整" }}</small>
        <RecordList
          spaced
          class="component-list"
          aria-label="组件顺序"
        >
          <RecordItem
            v-for="(item, index) in model.components"
            :key="item.id"
          >
            <button
              class="order-button"
              :aria-pressed="active?.id === item.id"
              @click="select(item)"
            >
              <small>{{ index + 1 }}</small><TemplateIcon :name="item.type" />{{
                types[item.type].hook ? types[item.type].title : item.label
              }}
            </button>
          </RecordItem>
        </RecordList>
        <h2 class="divider">
          模板输入
        </h2>
        <small v-if="binding">本轮绑定码 · 企微授权会话</small>
        <RecordList
          v-else
          compact
        >
          <RecordItem
            v-for="item in [types.contact, types.text]"
            :key="item.hook"
          >
            {{ item.input }}
          </RecordItem>
        </RecordList>
      </div>
    </aside>
    <section
      class="stage panel asset-panel"
      aria-label="H5 页面布局"
    >
      <div class="actions segments">
        <button
          v-for="tab in tabs"
          :key="tab"
          :aria-pressed="host === tab"
          @click="host = tab"
        >
          {{ tab }}
        </button>
      </div>
      <TemplateDevice
        :name="model.name"
        :host="host"
      >
        <TemplateSample
          v-for="c in visible"
          :key="c.id"
          :item="c"
          :relogin="binding && host === '重新核验'"
          :active="active?.id === c.id"
          :draggable="!readOnly && !fixed(c)"
          @click="select(c)"
          @dragstart="$event.dataTransfer?.setData('text/plain', c.id)"
          @dragover.prevent
          @drop.prevent="
            !readOnly &&
              $event.dataTransfer &&
              $event.dataTransfer.getData('text/plain') !== c.id &&
              move(
                $event.dataTransfer.getData('text/plain'),
                model.components.indexOf(c),
              )
          "
        />
        <button
          v-if="!readOnly && missing && !atLimit"
          class="empty"
          @click="choose(missing)"
        >
          ＋ 添加{{ types[missing].title }}
        </button>
        <small v-else-if="!visible.length">此处尚无组件。</small>
      </TemplateDevice>
      <small v-if="binding">首次绑定与重新核验共用此页。绑定码固定在首位，提交按钮固定在末位。</small>
      <small v-else>示例数据，仅预览布局。运行时先开聊，再填入正文。</small>
    </section>
    <aside class="panel asset-panel">
      <h2 class="pair">
        主动作<TemplateIcon name="flow" />
      </h2>
      <select
        v-model="model.mainAction"
        aria-label="主动作"
        :disabled="readOnly || binding"
      >
        <option :value="null">
          选择已发布的主动作
        </option>
        <option
          v-if="model.mainAction && !main"
          :value="model.mainAction"
        >
          已固定主动作 · v{{ model.mainAction.version }}
        </option>
        <option
          v-for="a in candidates"
          :key="a.id"
          :value="{ id: a.id, version: a.version }"
        >
          {{ a.definition.name }} · v{{ a.version }}
        </option>
      </select>
      <small v-if="!readOnly && !binding && !candidates.length">暂无可选择的正式动作，请先发布或取得使用权。</small>
      <p
        :class="problem ? 'warning' : 'match'"
        role="status"
      >
        {{
          problem ||
            (main ? "2 个锚点均已匹配" : "已固定主动作版本，发布时复核锚点")
        }}
      </p>
      <button
        v-if="main"
        class="text-action"
        :disabled="!canOpen"
        @click="emit('open', main.id)"
      >
        查看关联动作
      </button>
      <button
        v-if="narrow && active"
        @click="drawer = true"
      >
        配置{{ types[active.type].title }}
      </button>
      <component
        :is="narrow ? Dialog : 'div'"
        v-if="active && (!narrow || drawer)"
        v-bind="
          narrow
            ? {
              visible: drawer,
              header: types[active.type].title + '配置',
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
            class="pair divider"
          >
            {{ types[active.type].title }}配置<TemplateIcon
              :name="active.type"
            />
          </h2>
          <div class="field">
            数据来源<small>{{
              fixed(active) ? "本轮企微绑定" : types[active.type].input
            }}</small>
          </div>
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
              setPlaceholder(($event.target as HTMLInputElement).value)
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
          <label
            v-if="active.type === 'button' && !fixed(active)"
            class="field"
          >按钮操作
            <select
              v-model="active.action"
              :disabled="readOnly"
            >
              <option value="validate">检查必填项</option>
              <option value="reset">清空附加字段</option>
            </select>
          </label>
          <div
            v-if="types[active.type].hook || fixed(active)"
            class="field"
          >
            锚点标识<code>{{ types[active.type].hook || active.id }}</code>
          </div>
          <small v-if="fixed(active)">由终端填写并提交，保留“绑定码”和“提交”识别标识。</small>
          <small v-else-if="binding && active.type !== 'button'">附加字段只在本页使用，保持选填以便终端自动提交。</small>
          <small v-else>{{ types[active.type].host }} ·
            {{ types[active.type].result }}</small>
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
.template-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1.28fr);
  gap: var(--space-3);
  align-items: stretch;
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
.example {
  display: flex;
  justify-content: space-between;
  gap: var(--space-1);
  flex-wrap: wrap;
  grid-column: 1/-1;
  background: var(--color-surface-muted);
  border-radius: var(--radius-control);
  padding: var(--space-2);
  color: var(--color-muted);
  font-size: var(--text-small);
  line-height: var(--line-heading);
}
.example span {
  color: var(--color-action);
}
.component-choice[aria-pressed="true"] .example {
  background: var(--color-surface);
}
.divider,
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
  .order {
    display: none;
  }
  .component-list {
    grid-template-columns: 1fr 1fr;
  }
  .component-choice .example {
    display: none;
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
