<script setup lang="ts">
import { computed, ref } from "vue";
import type { Template } from "../../api/automation";
import AutomaticFollowup from "./AutomaticFollowup.vue";
import { inPhase, type ExecutionPhase } from "./execution-phase";
import ExecutionStatePicker from "./ExecutionStatePicker.vue";
import TemplateDevice from "./TemplateDevice.vue";
import TemplateFields from "./TemplateFields.vue";
import TemplateInfo from "./TemplateInfo.vue";
import { submissionButton } from "./followup";

const props = defineProps<{
  template: Template;
  sidebar: Template["components"];
  workbench: Template["components"];
}>();
const hosts = ["工作台", "侧边栏"] as const;
type Host = (typeof hosts)[number];
type Mode = "本人" | "失去权限" | "Celt";
type ExecutionState = ExecutionPhase | "idle";
const host = ref<Host>("工作台");
const mode = ref<Mode>("本人");
const state = ref<ExecutionState>("preparing");
const submitted = ref(0);
const run = ref(0);
const output = ref("");
const customer = computed(() => submitted.value === 0 ? "林晓" : "周宁");
const locked = computed(() => host.value === "侧边栏" && state.value === "preparing");
const items = computed(() => {
  const phase = state.value;
  if (phase === "idle") return [];
  const parts = host.value === "工作台" ? props.workbench : props.sidebar;
  return parts.filter(item => inPhase(item, phase, props.template.targetOnly));
});
const completion = computed(() => submissionButton(props.template));
const automaticInput = computed(
  () =>
    props.template.bindings
      ?.find((b) => b.button === completion.value)
      ?.inputs.notes.split(".")[0],
);

function showState(next: ExecutionState, feedback = "") {
  if (submitted.value === 2 && next !== "idle") submitted.value = 0;
  state.value = next;
  output.value = feedback;
  run.value++;
}
function showHost(next: Host) {
  mode.value = "本人";
  host.value = next;
  showState(next === "工作台" ? "preparing" : "running");
}
function showMode(next: Mode) {
  mode.value = next;
  if (next === "Celt") host.value = "侧边栏";
  submitted.value = 0;
  showState(host.value === "工作台" ? "preparing" : "running");
}
function openContact() {
  host.value = "侧边栏";
  showState("running", "已进入目标会话");
}
function simulate(button: string, values: Map<string, string | boolean>) {
  const binding = props.template.bindings?.find((b) => b.button === button);
  if (!binding || state.value !== "running") return;
  const [id, key] = binding.inputs.notes.split(".");
  const item = props.template.components.find((c) => c.id === id);
  const value =
    key === "label"
      ? item?.label
      : key === "content"
        ? item?.content
        : (values.get(id!) ?? "");
  const done = completion.value === button;
  if (typeof value !== "string" || (done && !value.trim())) {
    output.value = "请填写跟进内容。";
    return;
  }
  if (done) {
    submitted.value++;
    showState(
      submitted.value === 2 ? "idle" : "preparing",
      "模拟提交成功 · followup.submitted",
    );
    return;
  }
  const checked =
    !!binding.inputs.needsFollowUp &&
    values.get(binding.inputs.needsFollowUp.split(".")[0]!) === true;
  output.value =
    "模拟保存成功 · followup.saved · " +
    (value || "空白草稿") +
    " · 需要后续跟进 " +
    checked;
}
</script>

<template>
  <section class="asset-panel followup-preview">
    <div class="asset-panel">
      <h2>
        {{ template.name }}
        <span v-if="mode === '本人' && (state !== 'idle' || submitted === 2)"> · 已提交 {{ submitted }} / 2</span>
      </h2>
      <small>仅使用示例客户。不会写入真实记录。</small>
      <div
        class="actions"
        role="group"
        aria-label="预览入口"
      >
        <button
          v-for="name in hosts"
          :key="name"
          type="button"
          :aria-pressed="mode === '本人' && host === name"
          @click="showHost(name)"
        >
          {{ name }}
        </button>
      </div>
      <ExecutionStatePicker
        v-if="mode === '本人'"
        :sidebar="host === '侧边栏'"
        :model-value="state"
        @update:model-value="showState"
      />
      <div class="actions">
        <button
          type="button"
          :aria-pressed="mode === '失去权限'"
          @click="showMode('失去权限')"
        >
          失去权限
        </button>
        <button
          v-if="template.mainAction"
          type="button"
          :aria-pressed="mode === 'Celt'"
          @click="showMode('Celt')"
        >
          Celt
        </button>
      </div>
      <button
        type="button"
        @click="showMode('本人')"
      >
        重新开始
      </button>
      <p role="status">
        {{ output }}
      </p>
    </div>
    <TemplateDevice
      :key="run"
      :name="template.name"
      :host="host"
    >
      <p v-if="mode === '失去权限'">
        请重新验证账号权限。
      </p>
      <AutomaticFollowup
        v-else-if="mode === 'Celt' && template.mainAction"
        model-value="【自动测试】示例跟进"
        :items="items"
        :input="automaticInput"
        :completion="completion"
        disabled
      >
        <template #info="{ item }">
          <TemplateInfo
            :item="item"
            phase="running"
          />
        </template>
      </AutomaticFollowup>
      <p v-else-if="state === 'idle'">
        暂无执行项
      </p>
      <p v-else-if="state === 'completed' && !items.length">
        已完成
      </p>
      <TemplateFields
        v-else
        :items="items"
        manual
        :completion="completion"
        :require-filled="template.requireFilled"
        :disabled="locked"
        @edit="output = ''"
        @invoke="simulate"
      >
        <template #info="{ item }">
          <TemplateInfo
            :phase="state"
            :item="item"
            :value="item.field === 'customer' ? customer : undefined"
          />
        </template>
        <template #contact="{ item }">
          <button
            type="button"
            class="mobile-target"
            :disabled="host === '侧边栏' && !locked"
            @click="openContact"
          >
            <strong>{{ customer }}</strong><span>{{ item.label }}</span>
          </button>
        </template>
        <template #text="{ item }">
          <p
            v-if="!locked"
            class="mobile-message"
          >
            {{ item.content }}
          </p>
          <button
            type="button"
            class="mobile-target"
            :disabled="host !== '侧边栏' || locked"
            @click="output = '模拟填入聊天输入框，不发送消息'"
          >
            {{ item.label }}
          </button>
          <small class="mobile-label">{{
            !locked && host === "侧边栏"
              ? "仅填入，不发送。"
              : "请到目标客户侧边栏填入。"
          }}</small>
        </template>
      </TemplateFields>
    </TemplateDevice>
  </section>
</template>

<style scoped>
.followup-preview {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  gap: var(--space-5);
}
.followup-preview .actions {
  gap: var(--space-2);
}
.actions button {
  flex: 1;
  min-inline-size: max-content;
}
@media (max-width: 40rem) {
  .followup-preview {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
  }
  .followup-preview > .asset-panel {
    width: 100%;
  }
}
</style>
