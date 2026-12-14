<script setup lang="ts">
import StatusText from "../../ui/StatusText.vue";
import { fixedTaskPath } from "../tasks/fixed-task-read";
import type { ListWorkMembersResponse } from "maia-mud-client";
defineProps<{
  workspaceId: string;
  execution?: ListWorkMembersResponse["items"][number]["latestExecution"];
  expanded?: boolean;
}>();
const statuses: Record<string, string> = {
  submitted: "绑定码已提交，待核验",
  none: "暂无执行",
  unavailable: "读取失败",
  forbidden: "无权查看",
  succeeded: "成功",
  partial: "部分完成",
  unknown: "结果待核实",
  failed: "失败",
  running: "执行中",
  skipped: "已跳过",
};
</script>
<template>
  <div>
    <StatusText
      :label="statuses[execution?.status ?? ''] ?? '暂无法核对'"
      :tone="
        execution?.status === 'succeeded'
          ? 'success'
          : execution?.status === 'partial' || execution?.status === 'submitted'
            ? 'warning'
            : execution?.status === 'failed'
              ? 'danger'
              : 'neutral'
      "
    />
    <small v-if="execution?.version || execution?.startedAt">{{ execution.version ? "v" + execution.version : "" }}
      {{
        execution.startedAt
          ? new Date(execution.startedAt).toLocaleString("zh-CN")
          : ""
      }}</small>
    <template v-if="expanded && execution">
      <small>{{ execution.terminalId ? "终端 " + execution.terminalId : "" }}
        {{
          execution.executionId ? "执行 " + execution.executionId : ""
        }}</small>
      <a
        v-if="execution.taskId"
        :href="fixedTaskPath(workspaceId, execution.taskId)"
        target="_blank"
        rel="noopener"
      >任务 {{ execution.taskId }} · 步骤详情 ↗</a>
    </template>
  </div>
</template>
