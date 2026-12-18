<script setup lang="ts">
import type { GetFixedTaskResponse } from "maia-mud-client";
import StatusText from "../../ui/StatusText.vue";
type Execution = NonNullable<GetFixedTaskResponse["execution"]>;
defineProps<{
  status?: Execution["actionStatus"];
  steps?: Execution["steps"];
}>();
const labels = {
  succeeded: "成功",
  success: "成功",
  failed: "失败",
  skipped: "跳过",
  partial: "部分完成",
  unknown: "结果待核实",
  outcome_unknown: "结果待核实",
};
function tone(status: string) {
  if (status === "success" || status === "succeeded") return "success";
  if (status === "failed") return "danger";
  return status === "skipped" ? "neutral" : "warning";
}
</script>
<template>
  <section aria-label="动作步骤">
    <h3>
      动作步骤
      <StatusText
        v-if="status"
        :label="labels[status]"
        :tone="tone(status)"
      />
    </h3>
    <p
      v-if="!steps?.length"
      class="muted"
    >
      尚未收到步骤明细。
    </p>
    <div
      v-for="(step, i) in steps"
      :key="i"
      class="execution-line"
    >
      <strong>{{ [...(step.path ?? []), step.stepId].join(" / ") }}</strong>
      <span v-if="step.conditionMet !== undefined">{{
        step.conditionMet ? "成立分支" : "不成立分支"
      }}</span>
      <span v-else-if="step.attemptCount === null">次数未知</span>
      <span v-else-if="step.attemptCount !== undefined">尝试 {{ step.attemptCount }} 次</span>
      <span v-else-if="step.attempts">尝试 {{ step.attempts }} 次</span>
      <span v-else-if="step.iteration || step.failFast === undefined">{{
        step.iteration ? "第 " + step.iteration + " 轮" : "单次"
      }}</span>
      <StatusText
        :label="labels[step.status]"
        :tone="tone(step.status)"
      />
      <small v-if="step.failFast === false">失败后继续</small>
      <span>{{
        step.durationMs == null ? "耗时未知" : step.durationMs + " 毫秒"
      }}</span>
      <small v-if="step.reason">原因 · {{ step.reason }}</small>
      <small v-if="step.detailsExpired && step.attemptCount !== 0">逐次明细已到期</small>
      <details
        v-else-if="step.attemptDetails?.length"
        class="attempts"
      >
        <summary>查看逐次明细</summary>
        <ol>
          <li
            v-for="attempt in step.attemptDetails"
            :key="attempt.attemptNo"
          >
            第 {{ attempt.attemptNo }} 次 · {{ labels[attempt.outcome] }} ·
            {{
              attempt.endOffsetMs == null
                ? "耗时未知"
                : attempt.endOffsetMs - attempt.startOffsetMs + " 毫秒"
            }}
            <span v-if="attempt.reason"> · {{ attempt.reason }}</span>
          </li>
        </ol>
      </details>
      <small v-else-if="step.attemptCount">尚未收到逐次明细</small>
    </div>
  </section>
</template>
<style scoped>
.execution-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  border-top: var(--line-thin) solid var(--color-line);
  padding-block: var(--space-3);
  overflow-wrap: anywhere;
}
.attempts {
  flex-basis: 100%;
}
.attempts summary {
  cursor: pointer;
}
.attempts ol {
  list-style: none;
  padding-inline-start: var(--space-4);
}
.execution-line strong {
  flex: 1;
}
</style>
