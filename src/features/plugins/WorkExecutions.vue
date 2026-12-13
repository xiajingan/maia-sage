<script setup lang="ts">
import { onMounted } from "vue";
import type { FixedTaskApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { fixedTaskPath } from "../tasks/fixed-task-read";
const props = defineProps<{
  session: ReturnType<typeof createSessionController>;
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
function load(cursor?: string) {
  return read(async (token, signal) => {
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
        <strong>{{ index ? "" : "最近执行 · " }}{{ labels[task.status] }}</strong>
        <p>{{ task.name }} · v{{ task.publishedAction?.version }}</p>
        <small>终端 {{ task.terminalId }} · {{ task.publishedAction?.pluginId }} v{{
          task.publishedAction?.pluginVersion
        }}
          · {{ new Date(task.createdAt).toLocaleString("zh-CN") }}</small>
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
