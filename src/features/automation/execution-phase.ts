import type { Template } from "../../api/automation";

export const phaseNames = { preparing: "准备中", running: "执行中", completed: "已完成" } as const;
export type ExecutionPhase = keyof typeof phaseNames;

// Read-only entry conditions describe the existing execution contract.
// Components consume the resulting phase without querying the host or chat again.
export function phaseRule(phase: ExecutionPhase, followup: boolean): string {
  switch (phase) {
    case "preparing":
      return followup ? "已有当前执行，尚未取得本轮表单填写权限。" : "已有当前执行，尚未取得本轮填入内容。";
    case "running":
      return followup ? "目标会话核对通过，服务端已授权填写。保存草稿仍在本阶段。" : "目标会话核对通过，服务端已提供本轮正文。";
    case "completed":
      return (followup ? "正式提交成功" : "正文填入成功") + "，等待下一项。下一项就绪后立即切换。";
  }
}

export function inPhase(item: Template["components"][number], phase: ExecutionPhase) {
  if (item.type === "contact") return phase === "preparing";
  if (item.type === "info" && item.phases) return item.phases.includes(phase);
  return phase === "running";
}
