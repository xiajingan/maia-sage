import type { Condition, Step } from "./action-flow";

const readers = new Set([
  "session_info",
  "read_login",
  "observe",
  "read_focus",
  "verify_view",
  "read_entity",
  "inspect_region",
  "read_draft_presence",
  "read_value",
  "count_matches",
]);

function requiredWithoutWait(step: Step) {
  return (
    step.fail_fast !== false &&
    !Object.keys(step).some((k) => /^(pre|post)_wait/.test(k))
  );
}

export function sampleCandidates(steps: Step[], id: string) {
  const index = steps.findIndex((s) => s.id === id);
  const group: Step[] = [];
  for (let i = index - 1; i >= 0 && group.length < 8; i--) {
    const step = steps[i]!;
    if (
      step.kind !== "operation" ||
      !readers.has(step.type) ||
      step.retry_count ||
      !requiredWithoutWait(step)
    )
      break;
    group.unshift(step);
  }
  return group;
}

export function sampleIssue(
  steps: Step[],
  step: Extract<Step, { kind: "condition" }>,
) {
  const config = step.condition.sample;
  if (!config) return;
  const { steps: ids, limit, interval_ms, timeout_ms } = config;
  const group = sampleCandidates(steps, step.id).slice(-ids.length);
  if (
    !requiredWithoutWait(step) ||
    !ids.length ||
    group.length !== ids.length ||
    group.some((s, i) => s.id !== ids[i])
  )
    return "只能重读紧邻条件的 1 至 8 个只读步骤。读取和判断都须必需，不能另设等待或重试。";
  if (
    !step.condition.clauses.some((c) =>
      ids.some((id) => c.source.startsWith("$" + id + ".")),
    )
  )
    return "成立条件须引用本轮读取的结果。";
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 11 ||
    !Number.isInteger(interval_ms) ||
    interval_ms < 100 ||
    interval_ms > 5000 ||
    !Number.isInteger(timeout_ms) ||
    timeout_ms < 100 ||
    timeout_ms > 60000
  )
    return "请输入 1 至 11 轮、100 至 5000 毫秒间隔和 100 至 60000 毫秒总时限。";
  if (config.while && (!config.while.length || config.while.length > 16))
    return "请设置 1 至 16 个继续等待条件或关闭限制。";
}

export function allClauses(condition: Condition) {
  return [
    ...condition.clauses.map((clause, i) => ({
      clause,
      field: "条件 " + (i + 1),
    })),
    ...(condition.sample?.while ?? []).map((clause, i) => ({
      clause,
      field: "继续等待 " + (i + 1),
    })),
  ];
}
