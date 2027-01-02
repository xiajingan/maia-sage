<script setup lang="ts">
import { computed } from "vue";
import type { Template } from "../../api/automation";
import { phaseNames } from "./execution-phase";
import ExecutionStatePicker from "./ExecutionStatePicker.vue";
import { phaseSummary, sampleInputs, simulatePhase, type PhaseChoices, type PhaseRules, type SimulatedInputs } from "./phase-rules";
const props = defineProps<{ template: Template; rules: PhaseRules; choices: PhaseChoices }>();
const inputs = defineModel<SimulatedInputs>({ required: true });
const result = computed(() => simulatePhase(props.template, props.rules, inputs.value));
const missing = computed(() => result.value.missing.map(condition =>
  props.choices.conditions.find(c => c.value.fact === condition.fact)?.name).join("、"));
const available = computed(() => props.choices.conditions.filter(c => !c.reason));
</script>

<template>
  <div class="asset-panel simulation">
    <ExecutionStatePicker
      :model-value="result.phase"
      @update:model-value="inputs = sampleInputs(template, rules, $event)"
    />
    <div
      class="inputs"
      role="group"
      aria-label="模拟条件"
    >
      <label
        v-for="option in available"
        :key="option.value.fact"
      >
        <input
          v-model="inputs.facts"
          type="checkbox"
          :value="option.value"
        >
        {{ option.name }}
      </label>
      <label>
        <input
          v-model="inputs.receipt"
          type="checkbox"
          :true-value="rules.completed"
          :false-value="undefined"
        >
        {{ phaseSummary("completed", rules, choices) }}
      </label>
    </div>
    <small role="status">{{ phaseNames[result.phase] }} · {{
      missing ? "尚缺 " + missing : result.phase === "completed" ? "已收到模拟回执" : "已满足执行条件"
    }}</small>
    <small>切换阶段会填入示例条件。组件交互不能代替本轮授权。</small>
  </div>
</template>

<style scoped>
.simulation {
  gap: var(--space-2);
  max-inline-size: 100%;
}
.inputs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}
label {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-small);
  min-block-size: var(--touch-target);
}
input {
  accent-color: var(--color-action);
}
</style>
