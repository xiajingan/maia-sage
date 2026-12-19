import type { Detail, Operation } from "./action-flow";
import { outline } from "./flow-branches";
import { matchesEntry } from "./work-labels";
import { moveDependencies } from "./work-move";

export const systemEntries = {
  send: {
    entry: "授权任务",
    purpose: "发送企微消息",
    scope:
      "仅限已授权的单聊任务。提交前须核对目标会话和正文，提交后须核验新增消息。",
  },
  bind: {
    entry: "系统入口",
    purpose: "绑定企微账号",
    scope: "仅限本轮绑定授权。绑定码由终端受保护地输入，提交后须核验绑定结果。",
  },
  exit_preview: {
    entry: "系统入口",
    purpose: "退出企微确认",
    scope:
      "只采集本轮身份预览，不会退出企微。操作者确认后，才能执行同一插件版本的「确认后退出企微」。",
  },
  exit: {
    entry: "系统入口",
    purpose: "确认后退出企微",
    scope:
      "仅在操作者确认本轮身份预览后执行。重新定位退出按钮并核对原生确认框，用「检查企微登录状态」核对未登录。状态未知时不能判定退出成功。",
  },
} as const;

export function builtinEntries(detail: Detail) {
  const entries = detail.actions.filter((item) => !!item.definition.builtin);
  return Object.keys(systemEntries)
    .map((kind) => entries.find((item) => item.definition.builtin === kind))
    .filter((item) => item !== undefined);
}

// Only an initial release can be checked entirely against the reference package
// and the author's current drafts. Mud validates the exact versions again at signing.
export function inspectBuiltins(detail: Detail, operations: Operation[]) {
  const entries = builtinEntries(detail);
  const resources = new Set<string>(),
    used = new Set<string>();
  const missing = new Set<string>();
  let issue = "";
  if (
    entries.length !== 4 ||
    new Set(entries.map((item) => item.id)).size !== 4 ||
    detail.actions.filter((item) => item.definition.builtin).length !== 4
  )
    issue = "需要四个不同的内置动作，请重新读取插件。";
  for (const { definition } of entries) {
    if (!definition.steps.length)
      issue ||= "有内置动作缺少步骤，请检查对应定义。";
    for (const pin of moveDependencies(definition, detail.resources, [])) {
      resources.add(pin.key);
      if (!pin.definition)
        issue ||= "缺少动作引用的资源版本，请检查资源或重新读取插件。";
    }
    for (const { step } of outline(definition)) {
      if (step.kind === "condition") continue;
      if (step.kind === "action_ref") {
        issue ||= "首次发布前尚无已发布的片段，请检查动作引用。";
        continue;
      }
      used.add(step.type);
      const op = operations.find(
        (o) =>
          o.id === step.type &&
          (o.scope === "common" || o.environment === definition.environment),
      );
      if (!op?.available || !matchesEntry(op.contract, definition))
        missing.add(op?.name ?? step.type);
    }
  }
  if (missing.size)
    issue ||= operations.some((o) => o.environment === "wecom")
      ? "以下操作不可用或不适用于内置动作，请检查步骤：" +
        Array.from(missing).join("、")
      : "缺少企微操作。请先接入企业微信，并核对当前账号的使用权限。";
  return { entries, resources: resources.size, operations: used.size, issue };
}
