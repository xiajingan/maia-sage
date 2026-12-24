import type { TaskExecutionApi } from "../../api/mud";

type Handoff = Pick<TaskExecutionApi, "launchWecomTaskStep" | "confirmWecomTaskStep">;
type Task = NonNullable<Awaited<ReturnType<TaskExecutionApi["getWecomTaskExecution"]>>["currentTask"]>;
type Launch = Awaited<ReturnType<Handoff["launchWecomTaskStep"]>>["launch"];
export type AnchorId = Parameters<Handoff["launchWecomTaskStep"]>[0]["step"];
export type TaskHost = "workbench" | "sidebar" | "different_chat" | "member_unverified" | "other";
export type ApplyAnchor = (launch: Launch, signal: AbortSignal, id: AnchorId,
  text: string, dispatch: () => void) => Promise<void>;

type Anchor = {
  revision: 1;
  host: "task_page" | "sidebar";
  stage: Task["stage"];
  versions: readonly number[];
  method: "openEnterpriseChat" | "sendChatMessage";
  label: (task: Task) => string;
  guidance: (task: Task) => string;
  confirmed: string;
};

// Only trusted application code binds an anchor to a host method.
// Neither a plugin nor a DOM attribute supplies methods or URLs.
const anchors = {
  open_chat: {
    revision: 1, host: "task_page", stage: "preparing", versions: [1, 2],
    method: "openEnterpriseChat",
    label: task => `打开任务会话：${task.recipient}（执行 ${task.executionId}）`,
    guidance: task => task.recipientKind === "internal"
      ? "按成员标识打开单聊。未核实当前会话时不会自动发送。" : task.actionVersion === 2
      ? "打开任务指定的客户单聊。填入前会核对当前客户。" : "点击联系人名称打开目标单聊。",
    confirmed: "已打开任务会话。",
  },
  sidebar_draft: {
    revision: 1, host: "sidebar", stage: "running", versions: [2],
    method: "sendChatMessage",
    label: task => `填入聊天输入框（执行 ${task.executionId}）`,
    guidance: () => "点击填入时将核对当前客户。",
    confirmed: "待办已完成。请在任务详情查看发送状态。",
  },
} as const satisfies Record<AnchorId, Anchor>;

export function taskAnchor(id: unknown): Anchor | undefined {
  if (typeof id !== "string" || !Object.hasOwn(anchors, id)) return;
  return anchors[id as AnchorId];
}

export function resolveAnchor(task: Task): AnchorId | undefined {
  if ((task.type !== "fixed_test_send" && task.type !== "send_message") || task.actionType !== "wecom.send_message" || task.step === "none") return;
  if (task.recipientKind === "internal" && task.step === "sidebar_draft") return;
  const anchor = taskAnchor(task.step);
  if (anchor && task.stage === anchor.stage && anchor.versions.includes(task.actionVersion)) return task.step;
}

// One grant is bound to the original execution, step and recipient. The caller
// retires the anchor on issue. Only actual dispatch can lead to confirmation.
export async function executeTaskAnchor(api: Handoff, context: string, current: Task,
  signal: AbortSignal, apply: ApplyAnchor, issued: () => void, onDispatch: () => void) {
  const step = resolveAnchor(current);
  const anchor = taskAnchor(step);
  if (!step || !anchor) throw new Error("当前任务不能执行本次操作");
  const input = { context, taskId: current.taskId, executionId: current.executionId, recipientKind: current.recipientKind, step };
  const execution = current.viewRevision === undefined ? input :
    { ...input, viewRevision: current.viewRevision, recipientRef: current.recipientRef };
  signal.throwIfAborted();
  // Older task views may still require an explicit one-use launch.
  const launch: Launch = current.launch ?? (await api.launchWecomTaskStep(execution, signal)).launch;
  if(current.launch && launch.expiresAt<=Date.now())throw new Error("当前待办已过期");
  signal.throwIfAborted();
  issued();
  if (launch.recipientKind !== current.recipientKind || launch.recipientRef !== current.recipientRef) throw new Error("目标已变更");
  let dispatched = false;
  await apply(launch, signal, step, launch.text ?? current.text, () => {
    signal.throwIfAborted();
    if(current.launch && launch.expiresAt<=Date.now())throw new Error("当前待办已过期");
    if (dispatched) throw new Error("本次交接已调用");
    dispatched = true;
    onDispatch();
  });
  signal.throwIfAborted();
  if (!dispatched) throw new Error("未调用宿主能力");
  const callback = { ...execution, handoffReceipt: launch.handoffReceipt,
    ...(launch.invocationId && launch.attemptId && { invocationId: launch.invocationId, attemptId: launch.attemptId }) };
  try {
    await api.confirmWecomTaskStep(callback, signal);
  } catch (error) {
    // Only an idempotent receipt may be retried. Never replay the SDK operation.
    if (!launch.invocationId || signal.aborted) throw error;
    await api.confirmWecomTaskStep(callback, signal);
  }
  return anchor.confirmed;
}
