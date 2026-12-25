import type { Asset, Definition, Template } from "../../api/automation";
import type { Action, Resource } from "../actions/action-flow";
import type { AssetKind } from "./route";

// Stable identifiers of the signed work environment entry points.
export const bindingActions = {
  login: { id: "24", name: "准备企微登录" },
  verify: { id: "2", name: "扫码后完成绑定" },
  workbench: { id: "19", name: "打开工作台应用" },
};

export function presetPurpose(asset: Asset) {
  if (!asset.system || !("steps" in asset.definition)) return "";
  switch (asset.definition.builtin) {
    case "bind_login": return "绑定与重新登录 · 准备扫码";
    case "bind": return "扫码绑定与再次核验 · 提交绑定码";
    case "exit_preview": return "退出企微 · 身份预览";
    case "exit": return "退出企微 · 确认退出";
    case "send": return "发送消息";
  }
  return asset.id === bindingActions.workbench.id
    ? "核验与发送 · 搜索并打开应用"
    : "";
}
export function versionLabel(asset: Asset) {
  if (asset.preset)
    return asset.preset.userVersion ? "个人版 v" + asset.preset.userVersion : "系统默认";
  return asset.version ? "v" + asset.version : "未发布";
}

export function templateIssue(template: Template, compatible: boolean) {
  if (!template.name.trim()) return "请填写模板名称。";
  if (!template.mainAction) return "请选择已发布的主动作。";
  if (!compatible)
    return "当前主动作缺少所需锚点，请选择支持打开会话和填入正文的企微动作。";
  for (const [kind, label] of [
    ["contact", "联系人"],
    ["text", "文本内容"],
  ] as const) {
    const items = template.components.filter((c) => c.type === kind);
    if (items.length !== 1) return "应有一个" + label + "组件。";
    if (!items[0]!.label.trim()) return "请填写" + label + "的按钮名称。";
  }
  return "";
}
export function newDefinition(kind: AssetKind, image: boolean, environment: "wecom" | "windows" = "wecom"): Definition {
  if (kind === "template")
    return { name: "", environment: "wecom", mainAction: null, components: [] };
  if (kind === "action")
    return {
      name: "",
      environment,
      kind: "action",
      inputs: {},
      outputs: {},
      steps: [],
    };
  return {
    name: "",
    content: image
      ? { type: "image", png: "" }
      : { type: "region", x_ratio: 0, y_ratio: 0, w_ratio: 1, h_ratio: 1 },
  };
}
export function published(item: Asset) {
  return item.version
    ? (item.publishedDefinition ??
        (!item.hasDraft ? item.definition : undefined))
    : undefined;
}
export function references(items: Asset[]) {
  const actions: Action[] = [],
    resources: Resource[] = [];
  for (const item of items) {
    const definition = published(item);
    if (!definition || !item.version) continue;
    const base = {
      id: item.id,
      version: item.version,
      editRevision: item.editRevision,
      hasDraft: false,
      modifiedAt: item.modifiedAt,
    };
    if ("steps" in definition) actions.push({ ...base, definition });
    if ("content" in definition) resources.push({ ...base, definition });
  }
  return { actions, resources };
}

export function copyIssue(source: string, name: string, owned: string[]) {
  const value = name.trim();
  if (!value || value === source.trim()) return "请输入与来源不同的名称。";
  return owned.some((existing) => existing.trim() === value)
    ? "你已有同名资产，请更换名称。"
    : "";
}
