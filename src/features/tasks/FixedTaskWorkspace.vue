<script setup lang="ts">
import { useWorkspaceRead } from "../../auth/workspace-read";
import { onMounted, useTemplateRef } from "vue";
import type { GetFixedTaskResponse } from "maia-mud-client";
import type { FixedTaskApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { impactReason } from "./fixed-task-read";

const props = defineProps<{
  getTask: FixedTaskApi["getFixedTask"];
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  taskId: string;
}>();
const emit = defineEmits<{ back: [] }>();
const heading = useTemplateRef("heading");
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
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});

function load() {
  return read(async (token, signal) => {
    const task = await props.getTask(token, props.taskId, signal);
    if (task.taskId !== props.taskId) throw new ApiFailure(0);
    return task;
  });
}

onMounted(() => {
  heading.value?.focus();
  void load();
});
</script>

<template>
  <section class="intro">
    <h1
      ref="heading"
      tabindex="-1"
    >
      任务详情
    </h1>
    <button @click="emit('back')">
      返回终端
    </button>
  </section>
  <section
    class="panel"
    aria-label="任务状态"
  >
    <div class="notice">
      <p
        v-if="busy"
        role="status"
      >
        正在读取任务详情…
      </p>
      <p
        v-else-if="failure"
        role="alert"
      >
        {{
          failure === "denied"
            ? "当前无法查看此任务。"
            : "暂时无法读取任务详情，请重试。"
        }}
      </p>
      <template v-else-if="result">
        <div class="terminal-title">
          <h2>任务 {{ result.taskId }}</h2>
          <span class="pill">{{ statusLabel[result.status] }}</span>
        </div>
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
                  result.todo.reason === "terminal_paused" && result.todo.status === "queued"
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
          <h3>执行记录 {{ result.execution.executionId }}</h3>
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
      </template>
      <div v-if="failure !== 'denied'">
        <button
          :disabled="busy"
          @click="load()"
        >
          {{ failure ? "重试读取" : "刷新任务详情" }}
        </button>
      </div>
    </div>
  </section>
</template>
