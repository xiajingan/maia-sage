export const active = (status: string) =>
  ["not_started", "running", "needs_attention"].includes(status);
const phases = {
  cancelled: "已取消",
  expired: "已到期",
  partial_success: "部分完成",
  not_started: "未开始",
  running: "执行中",
  completed: "已交接",
  failed: "交接失败",
  needs_attention: "需关注",
  review: "待核对",
};
export function phaseLabel(
  status: keyof typeof phases,
  followup: boolean,
  stopReason?: "expired" | "cancelled",
) {
  if (!followup) return phases[status];
  const label =
    status === "completed"
      ? "已提交"
      : status === "failed"
        ? stopReason
          ? "未完成"
          : "执行失败"
        : phases[status];
  return stopReason && label !== phases[stopReason]
    ? label + " · " + phases[stopReason]
    : label;
}
export const phaseTones = {
  cancelled: "neutral",
  expired: "neutral",
  partial_success: "warning",
  not_started: "neutral",
  running: "info",
  completed: "success",
  failed: "danger",
  needs_attention: "warning",
  review: "warning",
} as const;
