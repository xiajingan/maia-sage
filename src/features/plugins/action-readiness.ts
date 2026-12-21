import type { WorkApi } from "../../api/work-plugins";
import type { systemEntries } from "./action-entries";

export type ReadinessPage = Awaited<ReturnType<WorkApi["readiness"]>>;
type Reason = NonNullable<ReadinessPage["reasons"]>[number]["code"];
export const stage: Record<keyof typeof systemEntries, string> = {
  bind_login: "可启动绑定",
  bind: "扫码后自动继续",
  send: "可进入发送准备",
  exit_preview: "可发起退出预览",
  exit: "确认退出",
};

const messages: Record<Reason, string> = {
  unauthorized: "终端没有插件使用权限",
  offline: "终端离线",
  observation_missing: "缺少当前终端状态，请稍后再核对",
  not_installed: "等待终端安装此版本",
  upgrade_required: "需升级 Celt",
  busy: "终端有操作进行中，请稍后再核对",
  capability_missing: "终端缺少所需操作能力",
  already_bound: "已绑定账号，无需重复绑定",
  scan_required: "需完成本轮扫码，随后自动继续绑定",
  login_active: "请在终端列表先退出企微，退出成功后再点「绑定企微账号」",
  login_unknown: "尚未确认企微登录状态",
  login_required: "需先登录企微",
  binding_required: "需先绑定企微账号",
  verify_account: "需核实当前登录账号与绑定账号一致",
  runtime_unavailable: "企微运行环境检查未通过",
  configuration_pending: "等待终端应用当前配置",
  sidebar_unavailable: "缺少已验证的侧栏交接能力",
  preview_required: "需先发起退出预览",
  confirmation_required: "待本人确认退出",
  version_mismatch: "请核对插件与动作的生效版本",
  session_expiring: "终端会话有效期不足，请等待重新连接",
  workspace_conflict: "需先处理终端的空间归属冲突",
  access_required: "请核对终端、账号与任务的操作权限",
  wecom_unavailable: "请核对企微授权和服务配置",
};

export function combineReadiness(
  pages: ReadinessPage[],
  builtin?: keyof typeof stage,
) {
  let total = 0,
    ready = 0,
    unknown = 0;
  const counts = new Map<Reason, number>();
  for (const page of pages) {
    total += page.total;
    // A legacy page only measured capabilities and cannot confirm a stage.
    if (
      builtin &&
      page.total &&
      (!page.reasons || (builtin === "exit" && page.ready))
    ) {
      unknown += page.total;
      counts.set(
        "observation_missing",
        (counts.get("observation_missing") ?? 0) + page.total,
      );
      continue;
    }
    ready += page.ready;
    unknown += page.unknown;
    for (const { code, count } of page.reasons ?? [])
      counts.set(code, (counts.get(code) ?? 0) + count);
  }
  const waiting = Array.from(counts, ([code, count]) =>
    total === 1 ? messages[code] : messages[code] + "（" + count + " 台）",
  );
  return { total, ready, unknown, waiting };
}
