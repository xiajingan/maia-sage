import type { GetFixedTaskResponse, ListAffectedFixedTasksResponse, ListFixedTasksResponse } from "maia-mud-client";

export const manualSendMessage = "未自动完成，请本人核对会话和发送记录后在企微手动发送。";

export function sendStatus(task: GetFixedTaskResponse) {
  if ("sendStatus" in task) {
    const status = task.sendStatus;
    if (status === "sent" || status === "not_sent" || status === "unknown") return status;
  }
  // Only the default send action can be recognized in a legacy detail response.
  if (task.publishedAction?.id !== "1") return;
  const run = task.execution;
  if (run?.status === "succeeded") return "sent";
  if (run?.status === "failed" && run.actionStatus === "failed") return "not_sent";
  return "unknown";
}

export function canRetryTask(task: GetFixedTaskResponse) {
  const status = sendStatus(task);
  return !!task.canRetry && !requiresManualSend(task) && task.todo.status !== "succeeded" &&
    (status === undefined || status === "not_sent");
}

export function requiresManualSend(task: GetFixedTaskResponse | ListFixedTasksResponse["items"][number]) {
  if ("todo" in task) {
    const status = sendStatus(task);
    if (status === "sent" || status === "unknown") return false;
  }
  return task.status === "failed" && task.manualSendRequired === true &&
    (!("todo" in task) || (task.todo.status === "failed" && task.execution?.status === "failed"));
}

const blockedSubmission = new Map([
  ["draft_present", "聊天输入框仍为空"],
  ["before_ready", "发送前的会话、草稿或同文检查未通过"],
  ["draft_matches", "未能确认草稿与任务正文一致"],
  ["baseline_clear", "检测到已发出的同文消息"],
]);

function submissionCheck(run: NonNullable<GetFixedTaskResponse["execution"]>) {
  const steps = run.steps ?? [];
  if (steps.some(s => s.stepId === "enter" || s.status === "unknown" || s.status === "partial")) return;
  const check = steps.find(s =>
    s.path?.length === 1 && /^submit(?::[1-9]\d*)?$/.test(s.path[0] ?? "") &&
    s.status === "failed" && s.reason === "CONDITION_FAILED" && s.conditionMet === false &&
    s.failFast !== false && blockedSubmission.has(s.stepId));
  if (!check) return;
  // Earlier releases combined three checks into before_ready. Only the split
  // plan can attribute a failure of that condition to the conversation.
  const split = steps.some(s =>
    s.path?.length === 1 && s.path[0] === check.path?.[0] && s.stepId === "draft_present" &&
    s.status === "success" && s.conditionMet === true);
  if (check.stepId === "before_ready" && split) return "未能确认当前会话仍为目标会话";
  return blockedSubmission.get(check.stepId);
}

export function sendResultHint(task: GetFixedTaskResponse) {
  const run = task.execution;
  const status = sendStatus(task);
  if (!status || requiresManualSend(task)) return;
  const message = run && task.publishedAction?.id === "1" && submissionCheck(run);
  if (status === "unknown" && (task.todo.status === "succeeded" || task.todo.status === "outcome_unknown" ||
      run?.status === "outcome_unknown" || task.status === "failed"))
    return (message ? message + "。" : "") + "请先在企微核对发送记录，确认前请勿重复发送。";
  if (status === "sent" && task.status === "succeeded" && task.todo.status === "succeeded" && run?.status === "succeeded" &&
      run.actionStatus === "succeeded") return "已确认消息发送成功。";
  if (status === "not_sent" && message && task.status === "failed" && task.todo.status === "failed" && run?.status === "failed" &&
      run.actionStatus === "failed")
    return message + "。本次动作未提交消息，请先核对企微中的草稿和发送记录。";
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
