import type { Detail, Operation, Flow } from "./action-flow";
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

// These six reserved IDs are the only draft references that Mud resolves in
// the same first-release candidate. Never project unrelated drafts as pins.
const referenceIds = new Set(["18", "19", "20", "21", "22", "23"]);
export function isReferencePiece(detail: Detail, id: string) {
  return detail.id === "default" && referenceIds.has(id);
}
export function referencePieces(detail: Detail) {
  return detail.id === "default" && detail.publishedVersion === null
    ? detail.actions.filter(
        (a) =>
          isReferencePiece(detail, a.id) &&
          !a.definition.builtin &&
          a.definition.kind === "sub_action" &&
          a.version === null,
      )
    : [];
}
export function releaseMembers(detail: Detail) {
  return [...builtinEntries(detail), ...referencePieces(detail)];
}
export function initialPins(detail: Detail) {
  return referencePieces(detail).map((a) => ({
    ...a,
    version: 1,
    hasDraft: false,
  }));
}

export function initialReleaseIssue(detail: Detail) {
  const entries = builtinEntries(detail);
  const pieces = referencePieces(detail);
  if (
    entries.length !== 4 ||
    new Set(entries.map((item) => item.id)).size !== 4 ||
    detail.actions.filter((item) => item.definition.builtin).length !== 4
  )
    return "需要四个不同的内置动作，请重新读取插件。";
  if (
    pieces.length &&
    (pieces.length !== referenceIds.size ||
      new Set(pieces.map((a) => a.id)).size !== referenceIds.size)
  )
    return "请重新读取完整的六个参考片段。";
  return "";
}

// Only an initial release can be checked entirely against the reference package
// and the author's current drafts. Mud validates the exact versions again at signing.
export function inspectBuiltins(detail: Detail, operations: Operation[]) {
  const entries = builtinEntries(detail);
  const pieces = referencePieces(detail);
  const resources = new Set<string>(),
    used = new Set<string>();
  const missing = new Set<string>();
  let issue = initialReleaseIssue(detail);
  for (const { definition } of [...entries, ...pieces]) {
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
        if (
          step.action_ref.version !== 1 ||
          !pieces.some(
            (a) =>
              a.id === step.action_ref.action_id &&
              a.definition.environment === definition.environment,
          )
        )
          issue ||= "请引用同包首发的参考片段 v1。";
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
  return {
    entries,
    pieces,
    resources: resources.size,
    operations: used.size,
    issue,
  };
}

export function canUpgradeReferences(detail: Detail) {
  return (
    detail.id === "default" &&
    detail.canManage &&
    detail.source === "local" &&
    detail.publishedVersion === 1 &&
    !!detail.accessRevision &&
    !detail.hasDraft &&
    detail.actions.length === 4 &&
    builtinEntries(detail).length === 4 &&
    detail.actions.every((a) => !a.hasDraft && a.version === 1)
  );
}

// Keep move planning local to one action. Only the overview follows pinned calls.
export function entryDependencies(detail: Detail, entry: Flow) {
  const pins = new Map<string, ReturnType<typeof moveDependencies>[number]>();
  const seen = new Set<string>();
  let complete = true;
  function collect(flow: Flow) {
    for (const pin of moveDependencies(flow, detail.resources, []))
      pins.set(pin.key, pin);
    for (const { step } of outline(flow)) {
      if (step.kind !== "action_ref") continue;
      const { action_id: id, version } = step.action_ref;
      const key = id + "/" + version;
      if (seen.has(key)) continue;
      seen.add(key);
      const piece = detail.actions.find(
        (a) =>
          a.id === id &&
          a.definition.kind === "sub_action" &&
          ((a.version === version && !a.hasDraft) ||
            (detail.publishedVersion === null &&
              a.version === null &&
              isReferencePiece(detail, id) &&
              version === 1)),
      );
      if (piece) collect(piece.definition);
      else complete = false;
    }
  }
  collect(entry);
  return { complete, pins: Array.from(pins.values()) };
}
