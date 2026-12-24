import type { Flow } from "./action-flow";
export function upgradeBlocker(flow: Flow) {
  if (flow.kind) return;
  for (const step of flow.steps) {
    if (step.kind === "loop")
      return (
        step.id + " 是旧版循环。请先删除或更换步骤，逐客户处理应由任务拆分。"
      );
    if (
      [
        "input",
        "params",
        "prev",
        "loop",
        "runtime",
        "constructor",
        "prototype",
      ].includes(step.id)
    )
      return step.id + " 是新版保留标识，请更换此步骤。";
    if (
      step.kind === "condition" &&
      [step.condition.on_true, step.condition.on_false].some(
        (b) => b.action === "skip" || b.action === "stop_skipped",
      )
    )
      return step.id + " 使用旧版跳过规则，请先调整两侧去向。";
  }
}
export function upgradedPath(path: string) {
  if (path.startsWith("$params.")) return "$input." + path.slice(8);
  const match = path.match(/^\$prev\.([^.]+)\.(success|output\.[^.]+)$/);
  if (!match || match[2] === "output.condition_met") return path;
  return (
    "$" + match[1] + "." + (match[2] === "success" ? "successed" : match[2])
  );
}
