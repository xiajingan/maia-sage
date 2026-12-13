<script setup lang="ts">
import { computed, onMounted } from "vue";
import type { FixedTaskApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { fixedTaskPath } from "../tasks/fixed-task-read";
const props = defineProps<{
  session: ReturnType<typeof createSessionController>;
  getTask?: FixedTaskApi["getFixedTask"];
  list: FixedTaskApi["listFixedTasks"];
  workspaceId: string;
  actionId: string;
}>();
const { read, busy, result, failure } = useWorkspaceRead<
  Awaited<ReturnType<FixedTaskApi["listFixedTasks"]>>
>(props.session, props.workspaceId);
const labels = {
  queued: "排队中",
  running: "执行中",
  succeeded: "已完成",
  failed: "失败",
  needs_attention: "需要处理",
};
const latest = useWorkspaceRead<
  Awaited<ReturnType<FixedTaskApi["getFixedTask"]>>
>(props.session, props.workspaceId);
const execution = computed(() => latest.result.value?.execution);
const outcomes = {
  succeeded: "成功",
  failed: "失败",
  skipped: "跳过",
  partial: "部分完成",
  unknown: "结果待核实",
};
const running = {
  preparing: "准备中",
  running: "执行中",
  succeeded: "未回报动作结果",
  failed: "未回报动作结果",
  outcome_unknown: "结果待核实",
};
async function load(cursor?: string) {
  if (!cursor) latest.clear();
  await read(async (token, signal) => {
    const page = await props.list(
      token,
      { actionId: props.actionId, cursor },
      signal,
    );
    if (page.items.some((item) => item.publishedAction?.id !== props.actionId))
      throw new Error();
    return {
      ...page,
      items: [...(cursor ? (result.value?.items ?? []) : []), ...page.items],
    };
  }, !!cursor);
  if (cursor || failure.value) return;
  const task = result.value?.items[0],
    get = props.getTask;
  if (!task || !get) return;
  await latest.read(async (token, signal) => {
    const detail = await get(token, task.taskId, signal);
    if (
      detail.taskId !== task.taskId ||
      detail.publishedAction?.id !== props.actionId ||
      detail.publishedAction.version !== task.publishedAction?.version
    )
      throw new Error();
    return detail;
  });
}
onMounted(() => load());
</script>
<template>
  <div class="work-stack">
    <p
      v-if="busy"
      role="status"
    >
      正在读取执行记录…
    </p>
    <p
      v-if="failure"
      role="alert"
    >
      {{ failure === "denied" ? "无权查看执行记录。" : "无法读取执行记录。" }}
    </p>
    <p v-if="result && !result.items.length">
      暂无可见执行记录。
    </p>
    <div
      v-for="(task, index) in result?.items"
      :key="task.taskId"
      class="flow-route"
    >
      <div>
        <strong>{{ index ? "" : "最近任务 · " }}{{ labels[task.status] }}</strong>
        <p>{{ task.name }} · v{{ task.publishedAction?.version }}</p>
        <small>终端 {{ task.terminalId }} · {{ task.publishedAction?.pluginId }} v{{
          task.publishedAction?.pluginVersion
        }}
          · 创建于 {{ new Date(task.createdAt).toLocaleString("zh-CN") }}</small>
        <template v-if="!index && getTask">
          <small
            v-if="latest.busy.value"
            role="status"
          >正在读取动作结果…</small>
          <small v-else-if="latest.failure.value">无法查看此任务的动作结果。</small>
          <template v-else-if="execution">
            <p>
              动作结果 ·
              {{
                execution.actionStatus
                  ? outcomes[execution.actionStatus]
                  : running[execution.status]
              }}
            </p>
            <small>{{
              execution.startedAt
                ? "执行于 " +
                  new Date(execution.startedAt).toLocaleString("zh-CN")
                : "执行时间待确认"
            }}</small>
          </template>
          <small v-else>暂无执行记录。</small>
        </template>
      </div>
      <a
        class="action-link"
        :href="fixedTaskPath(workspaceId, task.taskId)"
        target="_blank"
        rel="noopener"
      >任务 {{ task.taskId }} · 步骤详情 ↗</a>
    </div>
    <div class="actions">
      <button
        :disabled="busy"
        @click="load()"
      >
        刷新记录
      </button>
      <button
        v-if="result?.nextCursor"
        :disabled="busy"
        @click="load(result.nextCursor)"
      >
        更早记录
      </button>
    </div>
  </div>
</template>
