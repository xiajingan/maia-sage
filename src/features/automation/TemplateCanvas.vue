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
import { templateIssue } from "./definition";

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
};
const added = (type: Kind) =>
  model.value.components.some((c) => c.type === type);
const host = ref<"完整页面" | "工作台" | "聊天侧栏">("完整页面");
const active = computed(() =>
  model.value.components.find((c) => c.id === selection.value),
);
const visible = computed(() =>
  model.value.components.filter(
    (c) => host.value === "完整页面" || types[c.type].host === host.value,
  ),
);
const candidates = computed(() =>
  props.actions.filter(
    (a) =>
      a.definition.environment === "wecom" &&
      a.definition.kind === "action" &&
      (!a.definition.builtin || a.definition.builtin === "send"),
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
function select(type: Kind) {
  let item = model.value.components.find((c) => c.type === type);
  if (!item) {
    if (props.readOnly) return;
    item = { id: type, type, label: types[type].label, version: 1 };
    model.value.components.push(item);
  }
  selection.value = item.id;
  if (host.value !== "完整页面")
    host.value = types[type].host as "工作台" | "聊天侧栏";
  if (narrow.value) drawer.value = true;
}
function move(id: string) {
  if (
    props.readOnly ||
    model.value.components.length !== 2 ||
    !model.value.components.some((c) => c.id === id)
  )
    return;
  model.value.components.reverse();
  selection.value = id;
}
function remove() {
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
      <RecordList
        spaced
        class="component-list"
      >
        <RecordItem
          v-for="(item, type) in types"
          :key="type"
        >
          <button
            class="component-choice"
            :aria-label="item.title + (added(type) ? ' ✓ ' : ' ＋ ') + item.host"
            :aria-pressed="active?.type === type"
            :disabled="readOnly && !added(type)"
            @click="select(type)"
          >
            <span
              class="component-icon"
              :class="type"
            ><TemplateIcon :name="type" /></span>
            <span><strong>{{ item.title }}</strong><small>{{ item.host }}</small></span>
            <TemplateIcon :name="added(type) ? 'check' : 'plus'" />
            <span class="example">{{ type === "contact" ? "林晓" : "祝你今天工作顺利！"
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
              @click="select(item.type)"
            >
              <small>{{ index + 1 }}</small><TemplateIcon :name="item.type" />{{ types[item.type].title }}
            </button>
          </RecordItem>
        </RecordList>
        <h2 class="divider">
          模板输入
        </h2>
        <RecordList compact>
          <RecordItem
            v-for="item in types"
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
          v-for="tab in ['完整页面', '工作台', '聊天侧栏'] as const"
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
          :active="active?.id === c.id"
          :draggable="!readOnly"
          @click="select(c.type)"
          @dragstart="$event.dataTransfer?.setData('text/plain', c.id)"
          @dragover.prevent
          @drop.prevent="
            !readOnly &&
              $event.dataTransfer &&
              $event.dataTransfer.getData('text/plain') !== c.id &&
              move($event.dataTransfer.getData('text/plain'))
          "
        />
        <button
          v-if="
            !readOnly &&
              (!visible.length || (host === '完整页面' && visible.length < 2))
          "
          class="empty"
          @click="
            select(host === '聊天侧栏' || added('contact') ? 'text' : 'contact')
          "
        >
          ＋ 添加{{
            host === "聊天侧栏" || added("contact") ? "文本内容" : "联系人"
          }}
        </button>
        <small v-else-if="!visible.length">此处尚无组件。</small>
      </TemplateDevice>
      <small>示例数据，仅预览布局。运行时先开聊，再填入正文。</small>
    </section>
    <aside class="panel asset-panel">
      <h2 class="pair">
        主动作<TemplateIcon name="flow" />
      </h2>
      <select
        v-model="model.mainAction"
        aria-label="主动作"
        :disabled="readOnly"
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
      <small v-if="!readOnly && !candidates.length">暂无可选择的正式动作，请先发布或取得使用权。</small>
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
            数据来源<small>{{ types[active.type].input }}</small>
          </div>
          <label class="field">按钮名称<input
            v-model="active.label"
            :readonly="readOnly"
            maxlength="128"
          ></label>
          <div class="field">
            锚点标识<code>{{ types[active.type].hook }}</code>
          </div>
          <small>{{ types[active.type].host }} ·
            {{ types[active.type].result }}</small>
          <div
            v-if="!readOnly"
            class="actions"
          >
            <button
              :disabled="model.components.length !== 2"
              @click="move(active.id)"
            >
              {{ model.components[0] === active ? "下移" : "上移" }}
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
