import type { GetChannelAppInstanceResponse } from "maia-mud-client";

export function corporationLabel({
  instanceId,
  corporationName,
  corporationId,
}: Pick<
  GetChannelAppInstanceResponse,
  "instanceId" | "corporationName" | "corporationId"
>) {
  if (corporationName) return corporationName;
  return corporationId
    ? `企业 ${corporationId}`
    : `企业微信实例 ${instanceId}`;
}

export function hasConfirmedWecomInstallation({
  status,
  corporationId,
}: Pick<GetChannelAppInstanceResponse, "status" | "corporationId">) {
  return (
    status === "active" ||
    (status === "pending_verification" && corporationId !== undefined)
  );
}
