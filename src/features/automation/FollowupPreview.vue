<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Template } from "../../api/automation";
import AutomaticFollowup from "./AutomaticFollowup.vue";
import { inPhase, type ExecutionPhase } from "./execution-phase";
import PhaseSimulation from "./PhaseSimulation.vue";
import { sampleInputs, simulatePhase, type PhaseChoices, type PhaseRules, type SimulatedInputs } from "./phase-rules";
import TemplateDevice from "./TemplateDevice.vue";
import TemplateFields from "./TemplateFields.vue";
import TemplateInfo from "./TemplateInfo.vue";

const props = defineProps<{ template: Template; rules: PhaseRules; choices: PhaseChoices }>();
type Mode = "本人" | "失去权限" | "Celt";
const mode = ref<Mode>("本人");
const inputs = ref<SimulatedInputs>({ facts: [] });
const state = computed(() => simulatePhase(props.template, props.rules, inputs.value).phase);
const submitted = ref(0);
const run = ref(0);
const output = ref("");
const customer = computed(() => submitted.value === 0 ? "林晓" : "周宁");
const items = computed(() => props.template.components.filter(item => inPhase(item, state.value)));
const completion = computed(() => props.rules.completed.componentId);
watch(state, () => { output.value = ""; }, { flush: "sync" });
const automaticInput = computed(
  () =>
    props.template.bindings
      ?.find((b) => b.button === completion.value)
      ?.inputs.notes.split(".")[0],
);

function showState(next: ExecutionPhase, feedback = "") {
  inputs.value = sampleInputs(props.template, props.rules, next);
  output.value = feedback;
  run.value++;
}
function showMode(next: Mode) {
  mode.value = next;
  submitted.value = 0;
  showState(next === "Celt" ? "running" : "preparing");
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
  const done = binding.operation.id === "mint.followup.submit" &&
    simulatePhase(props.template, props.rules, {
      facts: [], receipt: { componentId: button, receipt: "followup.submitted" },
    }).phase === "completed";
  if (typeof value !== "string" || (done && !value.trim())) {
    output.value = "请填写跟进内容。";
    return;
  }
  if (done) {
    submitted.value++;
    showState(
      submitted.value === 2 ? "completed" : "preparing",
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
        <span v-if="mode === '本人'"> · 已提交 {{ submitted }} / 2</span>
      </h2>
      <small>仅使用示例客户。不会写入真实记录。</small>
      <PhaseSimulation
        v-if="mode === '本人' && submitted < 2"
        v-model="inputs"
        :template="template"
        :choices="choices"
        :rules="rules"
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
      <p
        v-if="output"
        role="status"
      >
        {{ output }}
      </p>
    </div>
    <p
      v-if="submitted === 2"
      role="status"
    >
      暂无执行项
    </p>
    <TemplateDevice
      v-else
      :key="run + state"
      :name="template.name"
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
      <p v-else-if="state === 'completed' && !items.length">
        已完成
      </p>
      <TemplateFields
        v-else
        :items="items"
        manual
        :completion="completion"
        :require-filled="template.requireFilled"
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
            @click="showState('running', '已进入目标会话')"
          >
            <strong>{{ customer }}</strong><span>{{ item.label }}</span>
          </button>
        </template>
        <template #text="{ item }">
          <p class="mobile-message">
            {{ item.content }}
          </p>
          <button
            type="button"
            class="mobile-target"
            @click="output = '模拟填入聊天输入框，不发送消息'"
          >
            {{ item.label }}
          </button>
          <small class="mobile-label">仅填入，不发送。</small>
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
