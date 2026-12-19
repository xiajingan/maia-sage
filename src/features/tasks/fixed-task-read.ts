import type { GetFixedTaskResponse, ListAffectedFixedTasksResponse, ListFixedTasksResponse } from "maia-mud-client";

export const manualSendMessage = "未自动完成，请本人核对会话和发送记录后在企微手动发送。";

export function requiresManualSend(task: GetFixedTaskResponse | ListFixedTasksResponse["items"][number]) {
  return task.status === "failed" && "manualSendRequired" in task && task.manualSendRequired === true &&
    (!("todo" in task) || (task.todo.status === "failed" && task.execution?.status === "failed"));
}

export const impactReason = {
  authority_denied: "执行授权已失效",
  eligibility_lost: "终端不具备执行条件",
  lease_expired: "执行租约已过期",
  session_lost: "执行期间终端连接中断",
  device_unknown: "终端无法确认执行结果",
  terminal_paused: "终端已暂停",
  terminal_revoked: "终端已解除接入",
  retry_wait: "准备执行时中断，等待自动重试",
} satisfies Record<
  ListAffectedFixedTasksResponse["items"][number]["reason"],
  string
>;

export function fixedTasksPath(workspaceId: string) {
  return `/workspaces/${workspaceId}/fixed-tasks`;
}

export function fixedTaskPath(workspaceId: string, taskId: string) {
  return `${fixedTasksPath(workspaceId)}/${taskId}`;
}
