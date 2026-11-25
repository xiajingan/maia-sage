import type { GetChannelAppInstanceResponse } from "maia-mud-client";
import { hasConfirmedWecomInstallation } from "./corporation-label";

const installationLabels = {
  active: { label: "已接入", tone: "success" },
  restricted: { label: "当前受限", tone: "warning" },
  pending_verification: { label: "授权范围待核对", tone: "warning" },
  disabled: { label: "已停用", tone: "neutral" },
} as const satisfies Record<
  GetChannelAppInstanceResponse["status"],
  { label: string; tone: string }
>;

export function installationStatus(
  instance: Pick<GetChannelAppInstanceResponse, "status" | "corporationId">,
) {
  return hasConfirmedWecomInstallation(instance)
    ? installationLabels.active
    : installationLabels[instance.status];
}

export const syncLabels = {
  pending: "等待同步",
  running: "正在同步",
  completed: "同步已完成",
  partial: "部分完成",
  failed: "同步失败",
  interrupted: "同步已中断",
  unavailable: "同步暂不可用",
} satisfies Record<GetChannelAppInstanceResponse["sync"], string>;
