import type { Step } from "./action-flow";

export const directions = [
  {
    label: "执行前等待",
    fixed: "pre_wait_ms",
    min: "pre_wait_min_ms",
    max: "pre_wait_max_ms",
  },
  {
    label: "执行后等待",
    fixed: "post_wait_ms",
    min: "post_wait_min_ms",
    max: "post_wait_max_ms",
  },
] as const;
type Direction = (typeof directions)[number];
export const metadata = [
  { label: "步骤名称", key: "name", limit: 128 },
  { label: "步骤分组", key: "group", limit: 64 },
  { label: "步骤说明", key: "description", limit: 512 },
] as const;

export function waitMode(s: Step, d: Direction) {
  if (s[d.min] !== undefined || s[d.max] !== undefined) return "random";
  return s[d.fixed] !== undefined ? "fixed" : "none";
}
export function changeWait(s: Step, d: Direction, mode: string) {
  const previous = s[d.fixed] ?? s[d.min] ?? 0;
  delete s[d.fixed];
  delete s[d.min];
  delete s[d.max];
  if (mode === "fixed") s[d.fixed] = previous;
  if (mode === "random") s[d.min] = s[d.max] = previous;
}

function inRange(n: number | undefined, min: number, max: number) {
  return n !== undefined && Number.isInteger(n) && n >= min && n <= max;
}
export function settingIssues(s: Step, canRetry: boolean, composed = false) {
  const issues: { id: string; field: string; message: string }[] = [];
  for (const { key, label, limit } of metadata) {
    const value = s[key];
    if (
      value !== undefined &&
      (!value.trim() || value.trim() !== value || value.length > limit)
    )
      issues.push({
        id: s.id,
        field: label,
        message: "请填写 1 至 " + limit + " 个字符或留空",
      });
  }

  for (const d of directions) {
    const fixed = s[d.fixed],
      min = s[d.min],
      max = s[d.max];
    if (min !== undefined || max !== undefined) {
      if (
        fixed !== undefined ||
        !inRange(min, 0, 10000) ||
        !inRange(max, 0, 10000) ||
        min! > max!
      )
        issues.push({
          id: s.id,
          field: d.label,
          message:
            "随机等待只填写上下限，范围为 0 至 10000 毫秒，下限不能大于上限",
        });
    } else if (fixed !== undefined && !inRange(fixed, 0, 10000))
      issues.push({
        id: s.id,
        field: d.label,
        message: "请输入 0 至 10000 的整数（毫秒）",
      });
  }
  if (s.kind === "condition" || s.kind === "action_ref") return issues;
  if (s.retry_count !== undefined || s.retry_interval_ms !== undefined) {
    if (
      !canRetry ||
      !inRange(s.retry_count, composed ? 0 : 1, composed ? 10 : 3) ||
      (composed && s.retry_count === 0 && s.retry_interval_ms !== undefined) ||
      ((!composed || s.retry_interval_ms !== undefined) &&
        !inRange(s.retry_interval_ms, 100, 5000))
    )
      issues.push({
        id: s.id,
        field: "失败重试",
        message: canRetry
          ? "请输入重试次数（" +
            (composed ? "0 至 10" : "1 至 3") +
            " 次）和间隔（100 至 5000 毫秒）"
          : "此操作不允许重试，请关闭重试",
      });
  }
  return issues;
}
export function timingSummary(s: Step) {
  const items: string[] = [];
  for (const d of directions) {
    const mode = waitMode(s, d);
    if (mode === "none") continue;
    const text = mode === "fixed" ? s[d.fixed] : s[d.min] + "–" + s[d.max];
    items.push(d.label + " " + text + " ms");
  }
  if (s.fail_fast === false) items.push("失败后继续");
  if ("retry_count" in s && s.retry_count)
    items.push(
      "重试 " +
        s.retry_count +
        " 次 · 间隔 " +
        (s.retry_interval_ms ?? 1000) +
        " ms",
    );
  return items.join(" · ");
}
