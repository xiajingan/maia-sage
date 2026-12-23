import type { Detail, Operation, Flow } from "./action-flow";
import { outline } from "./flow-branches";
import { listedOperation, matchesEntry } from "./work-labels";
import { moveDependencies } from "./work-move";

export const systemEntries = {
  send: {
    entry: "授权任务",
    purpose: "发送企微消息",
    scope:
      "仅限已授权的单聊任务。新版参考动作核对目标会话、填入回执和焦点，按回车后截图检查输入区是否为空。",
  },
  bind_login: {
    entry: "系统入口",
    purpose: "准备企微登录",
    scope: "在终端发起绑定后准备登录二维码，核实本轮扫码登录再继续。",
  },
  bind: {
    entry: "系统入口",
    purpose: "扫码后完成绑定",
    scope:
      "扫码后自动接续，也用于核验已绑定账号。终端核对绑定码并提交一次，账号绑定结果由服务端单独确认。",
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

const entryOrder = Object.keys(systemEntries);
export function builtinEntries(detail: Detail) {
  const entries = detail.actions.filter((item) => !!item.definition.builtin);
  return entryOrder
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
    entries.length !== entryOrder.length ||
    new Set(entries.map((item) => item.id)).size !== entryOrder.length ||
    detail.actions.filter((item) => item.definition.builtin).length !==
      entryOrder.length
  )
    return "需要五个不同的内置动作，请重新读取插件。";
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
      if (!op?.available || !listedOperation(op) || !matchesEntry(op.contract, definition))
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
  if (
    detail.id !== "default" ||
    !detail.canManage ||
    detail.source !== "local" ||
    !detail.accessRevision ||
    detail.hasDraft ||
    detail.actions.some((a) => a.hasDraft || a.userVersion)
  )
    return false;
  const entries = builtinEntries(detail);
  const version = detail.publishedVersion;
  if (version !== null && version >= 3 && version <= 17) {
    const fragments: Record<string, number> = {
      "19": version >= 11 ? Math.min(7, version - 6) : Math.min(4, Math.max(1, version - 5)),
      "20": version >= 16 ? 4 : version >= 13 ? 3 : version >= 10 ? 2 : 1,
      "22": version >= 13 ? Math.min(4, version - 11) : 1,
      "21": version === 17 ? 3 : version >= 11 ? 2 : 1,
    };
    const expected = {
      send: ["1", Math.max(2, version - 3)], bind_login: ["24", 1], bind: ["2", version >= 6 ? Math.min(12, version - 1) : version],
      exit_preview: ["17", 2], exit: ["3", 2],
    } as const;
    return detail.actions.length === 11 &&
      entries.length === 5 &&
      entries.every((entry) => {
        const [id, memberVersion] = expected[entry.definition.builtin!];
        return entry.id === id && entry.version === memberVersion &&
          (version !== 17 || entry.definition.kind === "action");
      }) &&
      [...referenceIds].every((id) => detail.actions.some((a) =>
        a.id === id && a.definition.kind === "sub_action" && a.version === (fragments[id] ?? 1),
      ));
  }
  if (
    entries.length !== 4 ||
    entries.some((a) => a.definition.builtin === "bind_login")
  )
    return false;
  if (detail.publishedVersion === 1)
    return detail.actions.length === 4 && entries.every((a) => a.version === 1);
  return (
    detail.publishedVersion === 2 &&
    detail.actions.length === 10 &&
    entries.every((a) => a.version === 2) &&
    [...referenceIds].every((id) =>
      detail.actions.some(
        (a) =>
          a.id === id && a.definition.kind === "sub_action" && a.version === 1,
      ),
    )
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
