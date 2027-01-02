import type { Template } from "../../api/automation";

export const phaseNames = { preparing: "准备中", running: "执行中", completed: "已完成" } as const;
export type ExecutionPhase = keyof typeof phaseNames;

export function inPhase(item: Template["components"][number], phase: ExecutionPhase) {
  if (item.type === "contact") return phase === "preparing";
  if (item.type === "info" && item.phases) return item.phases.includes(phase);
  return phase === "running";
}
