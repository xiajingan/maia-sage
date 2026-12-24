<script setup lang="ts">
import { computed, ref, onScopeDispose } from "vue";
import Dialog from "primevue/dialog";
import type { Template } from "../../api/automation";
import type { Action } from "../plugins/action-flow";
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
      a.definition.environment === "wecom" && a.definition.kind === "action",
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
      <div class="component-list">
        <button
          v-for="(item, type) in types"
          :key="type"
          class="component-choice"
          :aria-pressed="active?.type === type"
          :disabled="readOnly && !model.components.some((c) => c.type === type)"
          @click="select(type)"
        >
          <strong>{{ item.title }}</strong><span>{{
            model.components.some((c) => c.type === type) ? "✓" : "＋"
          }}</span>
          <small>{{ item.host }}</small>
        </button>
      </div>
      <div class="order asset-panel">
        <h2>页面顺序</h2>
        <small>拖动画布卡片或用配置面板调整</small>
        <button
          v-for="(item, index) in model.components"
          :key="item.id"
          class="text-action"
          @click="select(item.type)"
        >
          {{ index + 1 }} · {{ types[item.type].title }}
        </button>
        <h2>模板输入</h2>
        <small
          v-for="item in types"
          :key="item.hook"
        >{{ item.input }}</small>
      </div>
    </aside>
    <section
      class="stage panel asset-panel"
      aria-label="H5 页面布局"
    >
      <div class="actions">
        <button
          v-for="tab in ['完整页面', '工作台', '聊天侧栏'] as const"
          :key="tab"
          :aria-pressed="host === tab"
          @click="host = tab"
        >
          {{ tab }}
        </button>
      </div>
      <div class="device panel asset-panel">
        <div class="pair">
          <strong>当前执行</strong><small>布局预览</small>
        </div>
        <strong>{{ model.name || "未命名模板" }}</strong>
        <button
          v-for="c in visible"
          :key="c.id"
          class="component-card"
          :draggable="!readOnly"
          :aria-pressed="active?.id === c.id"
          @click="select(c.type)"
          @dragstart="$event.dataTransfer?.setData('text/plain', c.id)"
          @dragover.prevent
          @drop.prevent="
            !readOnly &&
              $event.dataTransfer &&
              $event.dataTransfer.getData('text/plain') !== c.id &&
              move($event.dataTransfer.getData('text/plain'))
          "
        >
          <span class="pair"><strong>{{ types[c.type].title }}</strong><small>{{
            c.type === "text" ? "填入阶段" : "开聊阶段"
          }}</small></span>
          <span>{{
            c.type === "text" ? "任务中的消息正文" : "当前目标的客户名称"
          }}</span>
          <span class="sample">{{ c.label || "请设置按钮名称" }}</span>
        </button>
        <button
          v-if="!readOnly && !visible.length"
          class="empty"
          @click="select(host === '聊天侧栏' ? 'text' : 'contact')"
        >
          ＋ 添加组件
        </button>
        <small v-else-if="!visible.length">此处尚无组件。</small>
      </div>
      <small>布局顺序不改变开聊和填入的执行顺序。此处不会打开真实会话。</small>
    </section>
    <aside class="panel asset-panel">
      <h2>主动作</h2>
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
        :class="{ warning: problem }"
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
        <div class="asset-panel">
          <h2 v-if="!narrow">
            {{ types[active.type].title }}配置
          </h2>
          <div>
            数据来源<br><small>{{ types[active.type].input }}</small>
          </div>
          <label>按钮名称<input
            v-model="active.label"
            :readonly="readOnly"
            maxlength="128"
          ></label>
          <div>
            锚点标识<br><code>{{ types[active.type].hook }}</code>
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
              class="text-action"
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
.component-card,
.component-choice {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  text-align: start;
}
.component-card {
  background: var(--color-surface);
  padding: var(--space-4);
  gap: var(--space-4);
  white-space: normal;
  overflow-wrap: anywhere;
}
.component-card[draggable="true"] {
  cursor: grab;
}
.component-choice {
  grid-template-columns: 1fr auto;
  gap: var(--space-1);
}
.component-choice small {
  grid-column: 1/-1;
}
.stage {
  background: var(--color-surface-muted);
  justify-items: center;
}
.stage .actions {
  justify-content: center;
  gap: var(--space-1);
}
.stage .actions button {
  padding-inline: var(--space-2);
}
.device {
  width: min(100%, calc(var(--reading-width) * 0.62));
  background: var(--color-page);
  min-block-size: calc(var(--space-8) * 6);
}
.pair {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.sample {
  background: var(--color-action);
  color: var(--color-surface);
  padding: var(--space-2);
  border-radius: var(--radius-control);
  text-align: center;
}
.empty {
  border-style: dashed;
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
  .device {
    min-block-size: auto;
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
