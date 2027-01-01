import type { Template } from "../../api/automation";

export const phaseNames = { preparing: "准备中", running: "执行中", completed: "已完成" } as const;
export type ExecutionPhase = keyof typeof phaseNames;

export function inPhase(
  item: Template["components"][number],
  phase: ExecutionPhase,
  targetOnly?: readonly string[],
) {
  // Completion never carries over an input, action, draft or customer message.
  if (phase === "completed" && item.type !== "info") return false;
  if (item.phases) return item.phases.includes(phase);
  if (item.field === "execution_phase" || targetOnly?.includes(item.id))
    return phase === "running";
  return phase !== "completed";
}
