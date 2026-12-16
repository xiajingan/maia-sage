<script setup lang="ts">
import type { Step } from "./action-flow";
import { metadata, directions, changeWait, waitMode } from "./step-settings";
const step = defineModel<Step>({ required: true });
defineProps<{
  guard?: boolean;
  composed?: boolean;
  last?: boolean;
  canRetry: boolean;
  operationName: string;
}>();
function toggleRetry(enabled: boolean) {
  const s = step.value;
  if (s.kind !== "operation" && s.kind !== "loop") return;
  if (enabled) {
    s.retry_count = 1;
    s.retry_interval_ms = 500;
  } else {
    delete s.retry_count;
    delete s.retry_interval_ms;
  }
}
</script>
<template>
  <fieldset>
    <legend>步骤信息</legend>
    <div class="step-fields">
      <label
        v-for="{ key, label, limit } in metadata"
        :key="key"
        :data-field="label"
      >
        {{ label }}
        <input
          v-model.trim="step[key]"
          :placeholder="key === 'name' ? operationName : '选填'"
          :maxlength="limit"
          @input="!step[key] && delete step[key]"
        >
      </label>
    </div>
  </fieldset>
  <fieldset v-if="composed || step.kind !== 'condition'">
    <legend>{{ canRetry ? "执行等待与重试" : "执行等待" }}</legend>
    <div
      v-for="d in directions"
      :key="d.fixed"
      class="step-fields"
      :data-field="d.label"
    >
      <label>{{ d.label }}
        <select
          :value="waitMode(step, d)"
          @change="
            changeWait(step, d, ($event.target as HTMLSelectElement).value)
          "
        >
          <option value="none">不等待</option>
          <option value="fixed">固定时长</option>
          <option value="random">随机区间</option>
        </select>
      </label>
      <label v-if="waitMode(step, d) === 'fixed'">{{ d.label }}时长（毫秒）
        <input
          v-model.number="step[d.fixed]"
          type="number"
          min="0"
          max="10000"
          required
        >
      </label>
      <template v-else-if="waitMode(step, d) === 'random'">
        <label>下限（毫秒）
          <input
            v-model.number="step[d.min]"
            :aria-label="d.label + '下限（毫秒）'"
            type="number"
            min="0"
            max="10000"
            required
          >
        </label>
        <label>上限（毫秒）
          <input
            v-model.number="step[d.max]"
            :aria-label="d.label + '上限（毫秒）'"
            type="number"
            min="0"
            max="10000"
            required
          >
        </label>
      </template>
    </div>
    <small>每段等待可设 0 至 10000 毫秒，1000 毫秒等于 1 秒。</small>
    <template v-if="composed">
      <label class="flow-check"><input
        type="checkbox"
        :disabled="guard && step.fail_fast !== false"
        :checked="step.fail_fast !== false"
        @change="step.fail_fast = ($event.target as HTMLInputElement).checked"
      >失败即结束</label>
      <small v-if="last && step.fail_fast === false">后面没有步骤，最终失败仍将成为动作结果。</small>
      <small v-else>{{
        step.fail_fast === false
          ? "最终失败后继续，后续步骤可判断这一步是否成功。"
          : "这一步最终失败时结束当前动作。"
      }}</small>
    </template>
    <small v-if="composed && step.kind === 'operation' && !canRetry">此操作未获准自动重试。执行结果不明时，请先核实。</small>
    <div
      v-if="
        (step.kind === 'operation' || step.kind === 'loop') &&
          (canRetry ||
            step.retry_count !== undefined ||
            step.retry_interval_ms !== undefined)
      "
      data-field="失败重试"
      class="step-fields"
    >
      <label class="flow-check"><input
        type="checkbox"
        :checked="
          step.retry_count !== undefined ||
            step.retry_interval_ms !== undefined
        "
        @change="toggleRetry(($event.target as HTMLInputElement).checked)"
      >失败重试</label>
      <template v-if="canRetry && step.retry_count !== undefined">
        <label>重试次数<input
          v-model.number="step.retry_count"
          type="number"
          :min="composed ? 0 : 1"
          :max="composed ? 10 : 3"
          required
          @input="
            (event) => {
              if (step && 'retry_count' in step && composed) {
                if (!(event.target as HTMLInputElement).valueAsNumber)
                  delete step.retry_interval_ms;
                else step.retry_interval_ms ??= 1000;
              }
            }
          "
        ></label>
        <label v-if="step.retry_count">重试间隔（毫秒）<input
          v-model.number="step.retry_interval_ms"
          placeholder="默认 1000"
          type="number"
          min="100"
          max="5000"
          required
        ></label>
      </template>
    </div>
    <small v-if="composed && step.kind === 'operation' && canRetry">最多执行
      {{
        (step.retry_count || 0) + 1
      }}
      次。成功或用完重试次数后才有结果，失败即结束不影响重试。</small>
  </fieldset>
</template>
<style scoped>
.step-fields {
  display: grid;
  gap: var(--space-2);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  align-items: end;
}
</style>
