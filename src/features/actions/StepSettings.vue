<script setup lang="ts">
import { DetailGroup } from "../../ui";
import type { Step } from "./action-flow";
import { metadata, directions, changeWait, waitMode } from "./step-settings";
const step = defineModel<Step>({ required: true });
defineProps<{
  last?: boolean;
  requiredStep?: boolean;
  canRetry: boolean;
}>();
function toggleRetry(enabled: boolean) {
  const s = step.value;
  if (s.kind === "condition") return;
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
  <DetailGroup title="基础信息">
    <slot />
    <div class="step-fields">
      <label
        v-for="{ key, label, limit } in metadata.slice(1)"
        :key="key"
        :data-field="label"
      >
        {{ label }}
        <input
          v-model.trim="step[key]"
          placeholder="选填"
          :maxlength="limit"
          @input="!step[key] && delete step[key]"
        >
      </label>
    </div>
    <div class="step-policy">
      <div class="wait-fields">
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
      </div>

      <label
        v-if="!requiredStep"
        class="flow-check"
      ><input
        type="checkbox"
        :checked="step.fail_fast === false"
        @change="
          step.fail_fast = !($event.target as HTMLInputElement).checked
        "
      >可选步骤</label>
      <small v-else>必需步骤 · 失败即结束</small>
      <small v-if="last && step.fail_fast === false">可选末步失败仅记录诊断，不改变已达成的动作结果。</small>
      <small v-else-if="!requiredStep">{{
        step.fail_fast === false
          ? "最终失败后继续，后续步骤可判断这一步是否成功。"
          : "这一步最终失败时结束当前动作。"
      }}</small>

      <div
        v-if="
          step.kind !== 'condition' &&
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
        >重试</label>
        <template v-if="canRetry && step.retry_count !== undefined">
          <label>重试次数<input
            v-model.number="step.retry_count"
            type="number"
            min="0"
            max="10"
            required
            @input="
              (event) => {
                if (step && 'retry_count' in step) {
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
      <small v-if="step.kind !== 'condition' && canRetry && step.retry_count">最多执行
        {{ (step.retry_count || 0) + 1 }}
        次，含首次。</small>
    </div>
  </DetailGroup>
</template>
<style scoped>
.step-policy {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-panel);
  background: var(--color-surface-muted);
}
.wait-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: var(--space-3);
}
.wait-fields .step-fields {
  align-content: start;
}
.step-fields {
  display: grid;
  gap: var(--space-2);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  align-items: end;
}
</style>
