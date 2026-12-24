<script setup lang="ts">
import ExecutionSteps from "./ExecutionSteps.vue"
import Button from "primevue/button";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import type { GetFixedTaskResponse } from "maia-mud-client";
import type { FixedTaskApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { canRetryTask, impactReason, manualSendMessage, requiresManualSend, sendResultHint, sendStatus } from "./fixed-task-read";

const props = defineProps<{
  getTask: FixedTaskApi["getFixedTask"];
  retryTask?: FixedTaskApi["retryFixedTask"];
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  taskId: string;
  objectName?: string;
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
const manualSend = computed(() => !!result.value && requiresManualSend(result.value));
const sending = computed(() => result.value && sendStatus(result.value));
const sendLabels = { sent: "已发出", not_sent: "未发出", unknown: "未知" } as const;
const retryAllowed = computed(() => !!result.value && canRetryTask(result.value));
const nextSteps = computed(() => {
  const task = result.value;
  if (!task) return [];

  const steps: string[] = [];
  const hint = sendResultHint(task);
  if (hint) steps.push(hint);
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

const retrying=useWorkspaceRead<Awaited<ReturnType<FixedTaskApi["retryFixedTask"]>>>(props.controller,props.workspaceId);
const confirming=ref<string>();
watch(result,()=>{confirming.value=undefined;retrying.clear()});
async function retry(){
  const task=result.value;
  const send=props.retryTask;
  if(!send||!task?.execution||!retryAllowed.value||task.execution.executionId!==confirming.value||busy.value||retrying.busy.value)return;
  const body={taskId:props.taskId,executionId:task.execution.executionId};
  confirming.value=undefined;
  await retrying.read((token,signal)=>send(token,body,signal));
  if(retrying.result.value?.taskId===props.taskId)await load();
}
function load(background = false) {
  return read(async (token, signal) => {
    const task = await props.getTask(token, props.taskId, signal);
    if (task.taskId !== props.taskId) throw new ApiFailure(0);
    return task;
  }, background);
}

const feedback = ref("");
async function refreshTask() {
  if (busy.value) return;
  feedback.value = "正在读取任务详情…";
  await load(true);
  const task = result.value;
  if (!task || failure.value) {
    feedback.value = "";
    return;
  }
  feedback.value = task.todo.status === "outcome_unknown" || task.execution?.status === "outcome_unknown"
    ? "已刷新，执行结果仍待核实。" : "已刷新任务详情。";
}

let refreshTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
watch([result, busy], ([task, reading]) => {
  globalThis.clearTimeout(refreshTimer);
  if (!reading && !failure.value && (task?.status === "queued" || task?.status === "running"))
    refreshTimer = globalThis.setTimeout(() => void load(true), 4000);
});
onMounted(() => void load());
onScopeDispose(() => globalThis.clearTimeout(refreshTimer));
</script>

<template>
  <PageHeader
    :title="result ? objectName || `任务 ${taskId}` : '任务详情'"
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
        :disabled="busy || retrying.busy.value"
        @click="refreshTask"
      />
    </template>
  </PageHeader>
  <section
    class="panel"
    aria-label="任务状态"
    :aria-busy="busy"
  >
    <div
      v-if="retryAllowed && retryTask && result?.execution && !failure"
      class="actions"
    >
      <p
        v-if="retrying.failure.value"
        role="alert"
      >
        无法确认重试结果，请先刷新任务详情，核对最新执行。
      </p>
      <template v-else-if="confirming">
        <p>再次执行当前失败的待办。系统将核对权限，缺少原版执行资产时等待自动同步。</p>
        <Button
          label="确认重试"
          :disabled="busy"
          @click="retry"
        />
        <Button
          label="取消"
          @click="confirming=undefined"
        />
      </template>
      <Button
        v-else
        label="按原版本重试"
        :disabled="busy||retrying.busy.value"
        @click="confirming=result.execution.executionId"
      />
    </div>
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
        <section
          class="result-summary"
          :class="{ attention: result.status === 'needs_attention' || result.status === 'failed' }"
          aria-label="任务结果"
        >
          <h2>
            <StatusText
              v-if="manualSend"
              label="需要本人处理"
              tone="warning"
            />
            <StatusText
              v-else-if="sending && result.todo.status === 'succeeded'"
              label="待办已完成"
              tone="success"
            />
            <StatusText
              v-else
              :label="result.todo.status === 'outcome_unknown' || result.execution?.status === 'outcome_unknown' ? statusLabel[result.status] + ' · 结果未知' : statusLabel[result.status]"
              :tone="taskTone[result.status]"
            />
          </h2>
          <dl
            v-if="sending"
            class="terminal-facts"
          >
            <div>
              <dt>发送状态</dt>
              <dd>
                <StatusText
                  :label="sendLabels[sending]"
                  :tone="sending === 'sent' ? 'success' : 'warning'"
                />
              </dd>
            </div>
          </dl>
          <p v-if="manualSend">
            {{ manualSendMessage }}
          </p>
          <p v-else-if="result.todo.reason">
            {{ result.todo.reason === 'terminal_paused' && result.todo.status === 'queued' ? '等待终端：' : '' }}{{ impactReason[result.todo.reason] }}
          </p>
          <p
            v-for="step in nextSteps"
            :key="step"
          >
            {{ step }}
          </p>
          <span
            v-if="objectName"
            class="muted"
          >任务 {{ result.taskId }}</span>
          <p
            v-if="feedback"
            role="status"
          >
            {{ feedback }}
          </p>
        </section>
        <p
          v-if="failure"
          class="notice warning"
          role="alert"
        >
          刷新失败，当前显示上次读取的结果。
        </p>
        <section aria-label="待办">
          <h3>待办 {{ result.todo.todoId }}</h3>
          <dl class="terminal-facts">
            <div>
              <dt>待办状态</dt>
              <dd>{{ statusLabel[result.todo.status] }}</dd>
            </div>
            <div v-if="result.publishedAction">
              <dt>发布动作版本</dt>
              <dd>Action {{ result.publishedAction.id }} · v{{ result.publishedAction.version }}</dd>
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
          <ExecutionSteps
            v-if="result.execution.steps||result.execution.actionStatus"
            :status="result.execution.actionStatus"
            :steps="result.execution.steps"
          />
        </section>
        <p v-else>
          暂无执行记录。
        </p>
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
</style>
