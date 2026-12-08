<script setup lang="ts">
import Button from "primevue/button";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { computed, onMounted, onScopeDispose, watch } from "vue";
import type { GetFixedTaskResponse } from "maia-mud-client";
import type { FixedTaskApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import ResourceHeading from "../../ui/ResourceHeading.vue";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { impactReason } from "./fixed-task-read";

const props = defineProps<{
  getTask: FixedTaskApi["getFixedTask"];
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  taskId: string;
  backLabel: string;
}>();
const emit = defineEmits<{ back: [] }>();
const { result, busy, failure, read } = useWorkspaceRead<GetFixedTaskResponse>(
  props.controller,
  props.workspaceId,
);

const statusLabel = {
  queued: "排队中",
  running: "执行中",
  succeeded: "已完成",
  failed: "失败",
  needs_attention: "需要处理",
  leased: "已领取",
  executing: "执行中",
  expired: "已过期",
  outcome_unknown: "结果未知",
  preparing: "准备中",
} satisfies Record<
  | GetFixedTaskResponse["status"]
  | GetFixedTaskResponse["todo"]["status"]
  | NonNullable<GetFixedTaskResponse["execution"]>["status"],
  string
>;
const taskTone = {
  queued: "info",
  running: "info",
  succeeded: "success",
  failed: "danger",
  needs_attention: "warning",
} as const satisfies Record<GetFixedTaskResponse["status"], string>;
const nextSteps = computed(() => {
  const task = result.value;
  if (!task) return [];

  const steps: string[] = [];
  if (
    task.todo.status === "outcome_unknown" ||
    task.execution?.status === "outcome_unknown"
  ) {
    steps.push("可刷新任务详情，核对同一任务的执行结果。");
  }
  if (
    task.todo.reason === "terminal_paused" ||
    task.todo.reason === "terminal_revoked"
  ) {
    steps.push("可返回终端核对设备的接入状态。");
  }
  return steps;
});
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});

function load(background = false) {
  return read(async (token, signal) => {
    const task = await props.getTask(token, props.taskId, signal);
    if (task.taskId !== props.taskId) throw new ApiFailure(0);
    return task;
  }, background);
}

let refreshTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
watch([result, busy], ([task, reading]) => {
  globalThis.clearTimeout(refreshTimer);
  if (!reading && (task?.status === "queued" || task?.status === "running"))
    refreshTimer = globalThis.setTimeout(() => void load(true), 4000);
});
onMounted(() => void load());
onScopeDispose(() => globalThis.clearTimeout(refreshTimer));
</script>

<template>
  <PageHeader
    title="任务详情"
    focus-title
  >
    <template #breadcrumb>
      <Button
        :label="backLabel"
        text
        @click="emit('back')"
      />
    </template>
    <template #actions>
      <Button
        v-if="failure !== 'denied'"
        :label="failure ? '重试读取' : '刷新任务详情'"
        severity="secondary"
        outlined
        :disabled="busy"
        @click="load()"
      />
    </template>
  </PageHeader>
  <section
    class="panel"
    aria-label="任务状态"
    :aria-busy="busy"
  >
    <div class="notice">
      <div
        v-if="busy && !result"
        role="status"
      >
        <StatusText
          label="正在读取任务详情…"
          tone="info"
        />
      </div>
      <div
        v-else-if="failure && !result"
        role="alert"
      >
        <StatusText
          :label="failure === 'denied' ? '当前无法查看此任务。' : '暂时无法读取任务详情，请重试。'"
          :tone="failure === 'denied' ? 'warning' : 'danger'"
        />
      </div>
      <template v-else-if="result">
        <ResourceHeading :title="`任务 ${result.taskId}`">
          <StatusText
            :label="statusLabel[result.status]"
            :tone="taskTone[result.status]"
          />
        </ResourceHeading>
        <section aria-label="待办">
          <h3>待办 {{ result.todo.todoId }}</h3>
          <dl class="terminal-facts">
            <div>
              <dt>待办状态</dt>
              <dd>{{ statusLabel[result.todo.status] }}</dd>
            </div>
            <div v-if="result.todo.reason">
              <dt>影响原因</dt>
              <dd>
                {{
                  result.todo.reason === "terminal_paused" &&
                    result.todo.status === "queued"
                    ? "等待终端：" + impactReason.terminal_paused
                    : impactReason[result.todo.reason]
                }}
              </dd>
            </div>
          </dl>
        </section>
        <section
          v-if="result.execution"
          aria-label="执行记录"
        >
          <h3>{{ result.todo.reason === "retry_wait" ? "上一次执行" : "执行记录" }} {{ result.execution.executionId }}</h3>
          <dl class="terminal-facts">
            <div>
              <dt>执行状态</dt>
              <dd>{{ statusLabel[result.execution.status] }}</dd>
            </div>
            <div>
              <dt>开始时间</dt>
              <dd>
                <time
                  v-if="result.execution.startedAt"
                  :datetime="result.execution.startedAt"
                >{{
                  dateFormat.format(new Date(result.execution.startedAt))
                }}</time>
                <template v-else>
                  尚未确认
                </template>
              </dd>
            </div>
          </dl>
        </section>
        <p v-else>
          暂无执行记录。
        </p>
        <section
          v-if="nextSteps.length"
          class="task-next-step"
          aria-labelledby="task-next-step-title"
        >
          <h3 id="task-next-step-title">
            下一步
          </h3>
          <p
            v-for="step in nextSteps"
            :key="step"
          >
            {{ step }}
          </p>
        </section>
      </template>
    </div>
  </section>
</template>

<style scoped>
h3 {
  margin: 0;
  font-size: var(--text-section);
  overflow-wrap: anywhere;
}
.task-next-step {
  display: grid;
  gap: var(--space-2);
  border-block-start: var(--line-thin) solid var(--color-line);
  padding-block-start: var(--space-3);
}
</style>
