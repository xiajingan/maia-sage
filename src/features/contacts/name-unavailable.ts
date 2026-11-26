import { ApiFailure } from "../../auth/session";
import type { NameRenderStatus } from "./wecom-sdk";

export const nameSessionGuidance =
  "请从企业微信管理端打开智能待办应用的业务设置，或在企业微信客户端内打开应用。";

export function nameConfigFailure(error: unknown): string {
  if (error instanceof ApiFailure) {
    if (error.recovery) return error.recovery;
    if ([403, 404].includes(error.status))
      return "当前账号或通讯录授权范围不允许展示此姓名。";
    if (error.status === 429) return "企微通讯录请求过多，请稍后重试。";
  }
  return "暂时无法取得企微通讯录的页面配置。";
}

export function nameRenderFailure(status?: NameRenderStatus): string | undefined {
  switch (status?.stage) {
    case "browser_session_unavailable":
      return "当前浏览器的企微姓名展示会话未通过核验。";
    case "reload_required":
      return "企微通讯录组件需要刷新页面后恢复。";
    case "timeout":
      return "等待企微通讯录组件响应超时。";
    case "invalid":
      return "企微通讯录配置与当前页面不匹配。";
    case "expired":
      return "当前姓名展示配置已过期。";
    case "error":
      if (status.failedAt === "load") return "企微通讯录组件未能加载。";
      if (status.failedAt === "config" || status.failedAt === "agentConfig")
        return "企微通讯录组件未能验证当前应用配置。";
      if (status.failedAt === "checkSession")
        return "企微通讯录组件会话未通过核验。";
      return "企微通讯录组件未能展示姓名。";
  }
}

export function nameElementFailure(reason: "unavailable" | "timeout"): string {
  return reason === "timeout" ? "等待企微通讯录名称响应超时" : "企微通讯录未提供姓名";
}
