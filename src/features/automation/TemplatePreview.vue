<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref } from "vue";
import { inPhase, type ExecutionPhase } from "./execution-phase";
import PhaseSimulation from "./PhaseSimulation.vue";
import { sampleInputs, simulatePhase, type PhaseChoices, type PhaseRules, type SimulatedInputs } from "./phase-rules";
import TemplateInfo from "./TemplateInfo.vue";
import FollowupPreview from "./FollowupPreview.vue";
import TemplateDevice from "./TemplateDevice.vue";
import { isBindingTemplate } from "./definition";
import BindingCodeForm from "../terminals/BindingCodeForm.vue";
import TemplateFields from "./TemplateFields.vue";
import TemplateSample from "./TemplateSample.vue";
import Dialog from "../../ui/Dialog.vue";
import type { Template } from "../../api/automation";
const props = defineProps<{ template: Template; rules: PhaseRules; choices: PhaseChoices }>();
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
const inputs = ref<SimulatedInputs>({ facts: [] });
const state = computed(() => simulatePhase(props.template, props.rules, inputs.value).phase);
const actor = ref("本人");
const pending = ref<"report" | "timeout">();
const results = ref<string[]>([]);
const target = computed(() => (results.value.length ? "B" : "A"));
const visibleItems = computed(() => props.template.components.filter(c => inPhase(c, state.value)));
function changeState(next: ExecutionPhase) {
  inputs.value = sampleInputs(props.template, props.rules, next);
  run.value++;
}
function start(mode: string) {
  actor.value = mode;
  pending.value = undefined;
  results.value = [];
  changeState("preparing");
}
function settle(result: string) {
  results.value.push(result);
  pending.value = undefined;
  changeState("preparing");
}
function handoff(componentId: string) {
  inputs.value = { facts: [], receipt: { componentId, receipt: "chat.handoff" } };
  if (state.value !== "completed") return;
  if (actor.value === "Celt") pending.value = "report";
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
        <button @click="changeMode(bindingMode)">
          重新开始
        </button>
      </div>
      <section class="asset-panel preview">
        <TemplateDevice
          :name="template.name"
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
            :components="template.components"
            :relogin="bindingMode === '重新核验'"
            @submit="confirmed = true"
          />
        </TemplateDevice>
      </section>
    </div>
    <FollowupPreview
      v-else-if="template.purpose === 'customer_followup'"
      :template="template"
      :choices="choices"
      :rules="rules"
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
        {{ results.length + (pending === "report" ? 1 : 0) }} / 2
      </h2>
      <section
        class="asset-panel preview"
        aria-live="polite"
      >
        <strong v-if="results.length === 2">所有目标已交接</strong>
        <p v-else-if="pending === 'timeout'">
          调用超时，结果未知。请核对原调用，暂停后续操作。
        </p>
        <template v-else-if="pending === 'report'">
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
          <PhaseSimulation
            v-model="inputs"
            :template="template"
            :choices="choices"
            :rules="rules"
          />
          <small>模拟目标 {{ target }}</small>
          <TemplateDevice :name="template.name">
            <p v-if="state === 'completed' && !visibleItems.length">
              已完成
            </p>
            <TemplateFields
              v-else
              :key="run + state"
              :items="visibleItems"
            >
              <template #info="{ item }">
                <TemplateInfo
                  :phase="state"
                  :item="item"
                  :value="item.field === 'customer' ? (target === 'B' ? '周宁' : '林晓') : undefined"
                />
              </template>
              <template #contact="{ item }">
                <TemplateSample
                  :item="item"
                  :target="target"
                  simulated
                  @click="changeState('running')"
                />
              </template>
              <template #text="{ item }">
                <TemplateSample
                  :item="item"
                  :target="target"
                  simulated
                  @click="handoff(item.id)"
                />
              </template>
            </TemplateFields>
          </TemplateDevice>
          <button
            v-if="state !== 'completed'"
            @click="pending = 'timeout'"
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
