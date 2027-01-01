<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref } from "vue";
import { inPhase, type ExecutionPhase } from "./execution-phase";
import ExecutionStatePicker from "./ExecutionStatePicker.vue";
import TemplateInfo from "./TemplateInfo.vue";
import FollowupPreview from "./FollowupPreview.vue";
import TemplateDevice from "./TemplateDevice.vue";
import { pageComponents } from "./template-pages";
import { isBindingTemplate } from "./definition";
import BindingCodeForm from "../terminals/BindingCodeForm.vue";
import TemplateFields from "./TemplateFields.vue";
import TemplateSample from "./TemplateSample.vue";
import Dialog from "../../ui/Dialog.vue";
import type { Template } from "../../api/automation";
const props = defineProps<{ template: Template }>();
defineEmits<{ close: [] }>();
const binding = computed(() => isBindingTemplate(props.template));
const bindingMode = ref("首次绑定");
const code = ref("");
const confirmed = ref(false);
const run = ref(0);
function changeMode(value: string) {
  bindingMode.value = value;
  run.value++;
  code.value = "";
  confirmed.value = false;
}
const scenario = ref("工作台");
const sidebar = computed(() =>
  pageComponents(props.template.components, props.template.sidebarOrder),
);
const workbench = computed(() =>
  pageComponents(props.template.components, props.template.workbenchOrder),
);
const state = ref<ExecutionPhase | "idle">("preparing");
const actor = ref("本人");
const phase = ref<"contact" | "text" | "report" | "timeout">("contact");
const results = ref<string[]>([]);
const previewHost = computed(() => phase.value === "contact" ? "工作台" : "侧边栏");
const canFill = computed(() => phase.value === "text" && state.value === "running");
const target = computed(() => (results.value.length ? "B" : "A"));
const visibleItems = computed(() => {
  const value = state.value;
  if (value === "idle") return [];
  const hostItems = phase.value === "text" ? sidebar.value : workbench.value;
  return hostItems.filter(c => inPhase(c, value) && (c.type !== "text" || value === "running"));
});
function changeState(next: typeof state.value) {
  state.value = next;
  run.value++;
}
function start(mode: string) {
  run.value++;
  actor.value = mode;
  state.value = "preparing";
  phase.value = "contact";
  results.value = [];
}
function settle(result: string) {
  results.value.push(result);
  state.value = "preparing";
  phase.value = "contact";
}
function advance() {
  if (!canFill.value) {
    phase.value = "text";
    changeState("running");
  }
  else if (actor.value === "Celt") phase.value = "report";
  else settle("未知");
}
</script>
<template>
  <Dialog
    visible
    modal
    header="模拟预览"
    class="asset-dialog"
    :draggable="false"
    @update:visible="$emit('close')"
  >
    <div
      v-if="binding"
      class="asset-panel"
    >
      <small>仅模拟填写和提交，请使用示例数据。不会发起真实绑定。</small>
      <div class="actions">
        <button
          v-for="label in ['首次绑定', '重新核验']"
          :key="label"
          :aria-pressed="bindingMode === label"
          @click="changeMode(label)"
        >
          {{ label }}
        </button>
        <button
          v-for="label in ['工作台', '侧边栏']"
          :key="label"
          :aria-pressed="scenario === label"
          @click="
            scenario = label;
            changeMode(bindingMode);
          "
        >
          {{ label }}
        </button>
        <button @click="changeMode(bindingMode)">
          重新开始
        </button>
      </div>
      <section class="asset-panel preview">
        <TemplateDevice
          :name="template.name"
          :host="scenario"
          binding
        >
          <p
            v-if="confirmed"
            role="status"
          >
            模拟提交完成，未发起真实绑定。
          </p>
          <BindingCodeForm
            v-else
            :key="run"
            v-model="code"
            :busy="false"
            :components="scenario === '工作台' ? workbench : sidebar"
            :relogin="bindingMode === '重新核验'"
            @submit="confirmed = true"
          />
        </TemplateDevice>
      </section>
    </div>
    <FollowupPreview
      v-else-if="template.purpose === 'customer_followup'"
      :template="template"
      :workbench="workbench"
      :sidebar="sidebar"
    />
    <div
      v-else
      class="asset-panel"
    >
      <small>仅模拟两个目标的页面切换，不访问客户或发送消息。</small>
      <div class="actions">
        <button
          v-for="mode in template.mainAction ? ['本人', 'Celt'] : ['本人']"
          :key="mode"
          :aria-pressed="actor === mode"
          @click="start(mode)"
        >
          {{ mode }}
        </button><button @click="start(actor)">
          重新开始
        </button>
      </div>
      <h2>
        {{ template.name }} · 已交接
        {{ results.length + (phase === "report" ? 1 : 0) }} / 2
      </h2>
      <section
        class="asset-panel preview"
        aria-live="polite"
      >
        <strong v-if="results.length === 2">所有目标已交接</strong>
        <p v-else-if="phase === 'timeout'">
          调用超时，结果未知。请核对原调用，暂停后续操作。
        </p>
        <template v-else-if="phase === 'report'">
          <p>模拟目标 {{ target }} 已交接，等待 Celt 回报。</p>
          <div class="actions">
            <button
              v-for="value in ['已发出', '未发出', '未知']"
              :key="value"
              @click="settle(value)"
            >
              {{ value === "未知" ? "无发送回报" : value }}
            </button>
          </div>
        </template>
        <template v-else>
          <ExecutionStatePicker
            :model-value="state"
            :sidebar="phase === 'text'"
            @update:model-value="changeState"
          />
          <small v-if="state !== 'idle'">{{ previewHost }} · 模拟目标 {{ target }}</small>
          <TemplateDevice
            :name="template.name"
            :host="previewHost"
          >
            <p v-if="state === 'idle'">
              暂无执行项
            </p>
            <p v-else-if="state === 'completed' && !visibleItems.length">
              已完成
            </p>
            <TemplateFields
              v-else
              :key="run + target + phase"
              :items="visibleItems"
              :disabled="phase === 'text' && !canFill"
            >
              <template #info="{ item }">
                <TemplateInfo
                  :phase="state"
                  :item="item"
                  :value="item.field === 'customer' ? (target === 'B' ? '周宁' : '林晓') : undefined"
                />
              </template>
              <template #contact="{ item }">
                <p
                  v-if="canFill"
                  class="mobile-target"
                >
                  <strong>{{ target === "B" ? "周宁" : "林晓" }}</strong>
                </p>
                <TemplateSample
                  v-else
                  :item="item"
                  :target="target"
                  simulated
                  @click="advance"
                />
              </template>
              <template #text="{ item }">
                <TemplateSample
                  v-if="canFill"
                  :item="item"
                  :target="target"
                  simulated
                  @click="advance"
                />
                <p
                  v-else
                  class="mobile-label"
                >
                  进入目标客户的侧栏后可填入。
                </p>
              </template>
            </TemplateFields>
          </TemplateDevice>
          <button
            v-if="state !== 'idle' && state !== 'completed'"
            @click="phase = 'timeout'"
          >
            模拟超时
          </button>
        </template>
      </section>
      <RecordList
        v-if="results.length"
        compact
        aria-label="模拟结果"
      >
        <RecordItem
          v-for="(result, i) in results"
          :key="i"
        >
          模拟目标 {{ i ? "B" : "A" }} · 已交接 · 发送{{ result }}
        </RecordItem>
      </RecordList>
    </div>
  </Dialog>
</template>
<style scoped>
.preview {
  justify-items: center;
}
</style>
