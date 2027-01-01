import { membership, pageComponents } from "./template-pages";
import { inPhase, phaseNames, type ExecutionPhase } from "./execution-phase";
import { followupIssue } from "./followup";
import type {
  Asset,
  Definition,
  Template,
  Operation,
  TemplateComponent,
} from "../../api/automation";
import type { Action, Resource } from "../actions/action-flow";
import type { AssetKind } from "./route";

// Stable identifiers of the signed work environment entry points.
export const bindingActions = {
  verify: { id: "2", name: "扫码后完成绑定" },
  workbench: { id: "19", name: "打开工作台应用" },
};

export const bindingTemplateId = "33";
export function isBindingTemplate(template: Template) {
  return template.mainAction?.id === bindingActions.verify.id;
}

export function presetPurpose(asset: Asset) {
  if (
    asset.system &&
    asset.kind === "template" &&
    asset.id === bindingTemplateId
  )
    return "首次绑定与重新核验共用的企微页面";
  if (!asset.system || !("steps" in asset.definition)) return "";
  switch (asset.definition.builtin) {
    case "bind":
      return "扫码绑定与再次核验 · 提交绑定码";
    case "exit_preview":
      return "退出企微 · 身份预览";
    case "exit":
      return "退出企微 · 确认退出";
    case "send":
      return "发送消息";
  }
  return asset.id === bindingActions.workbench.id
    ? "核验与发送 · 搜索并打开应用"
    : "";
}
export function publicationLabel(asset: Asset) {
  if (!asset.published) return "未发布";
  if (asset.preset) return asset.preset.customized ? "个人配置" : "系统默认";
  return "已发布";
}

type Item = Template["components"][number];

export function canConfigurePhases(template: Template, item: Item) {
  return !isBindingTemplate(template) && (
    item.type === "info" ||
    (template.purpose === "customer_followup" && item.type !== "contact")
  );
}

function phaseIssue(template: Template, item: Item, phases: ExecutionPhase[]) {
  if (!canConfigurePhases(template, item)) return "此组件不能设置显示阶段。";
  if (!phases.length || phases.some(key => !Object.hasOwn(phaseNames, key)))
    return "请至少选择一个有效的显示阶段。";
  if (new Set(phases).size !== phases.length) return "显示阶段不能重复。";
  if (item.type !== "info" && (phases.at(-1) !== "running" || phases.includes("completed")))
    return "跟进表单必须在执行中显示，已完成时不可显示。";
  return "";
}

export function setDisplayPhases(template: Template, item: Item, phases: ExecutionPhase[]) {
  if (phaseIssue(template, item, phases)) return;
  if (template.targetOnly?.includes(item.id))
    membership(template, "targetOnly", item.id, false);
  item.phases = phases;
}

export function templateIssue(
  template: Template,
  compatible: boolean,
  operations: Operation[] = [],
  catalog: TemplateComponent[] = [],
) {
  if (!template.name.trim()) return "请填写模板名称。";
  if (!template.mainAction) return "发布前请选择主动作。";
  if (template.components.length > 12) return "每页最多添加 12 个组件。";
  if (
    new Set(template.components.map((c) => c.id)).size !==
    template.components.length
  )
    return "组件标识不能重复。";
  if (template.components.some(c => (c.type === "info") !== !!c.field)) return "请选择要展示的信息。";
  for (const item of template.components) {
    if (!item.phases) continue;
    if (template.targetOnly?.includes(item.id))
      return "显示阶段与原会话匹配条件冲突，请重新选择显示阶段。";
    const issue = phaseIssue(template, item, item.phases);
    if (issue) return issue;
  }
  const sidebar = pageComponents(template.components, template.sidebarOrder);
  const workbench = pageComponents(template.components, template.workbenchOrder);
  if (template.sidebarOrder && (sidebar === template.components || !sidebar.length))
    return "请检查侧边栏的组件和顺序。";
  if (template.workbenchOrder && (workbench === template.components || !workbench.length))
    return "请检查工作台的组件和顺序。";
  if (new Set([...workbench, ...sidebar]).size !== template.components.length)
    return "请将每个组件放入工作台或侧边栏。";
  if (workbench.some(item => item.type === "info" && !sidebar.includes(item) &&
      !inPhase(item, "preparing", template.targetOnly)))
    return "仅在工作台展示的信息，请勾选准备中。";
  if (template.purpose === "customer_followup") {
    if (!workbench.some(c => c.type === "contact") || workbench.some(c => c.type !== "info" && c.type !== "contact") ||
        template.components.filter(c => c.type === "contact").length !== 1 ||
        template.components.some(c => c.type !== "info" && !sidebar.includes(c)))
      return "工作台需保留联系人，表单请放在侧边栏。";
    return followupIssue(template, operations, compatible, catalog);
  }
  if (isBindingTemplate(template) && template.components.some(c => c.type !== "info" && !sidebar.includes(c)))
    return "绑定侧边栏应保留表单组件。";
  const binding = isBindingTemplate(template);
  if (binding && template.components.some(c => c.type === "info")) return "绑定页面无法展示任务信息。";
  for (const item of template.components) {
    if (item.type === "contact" || item.type === "text") {
      if (binding) return "绑定页面不能使用任务组件。";
      continue;
    }
    if (!item.label.trim()) return "请填写组件标题。";
    if (binding && (item.id === "code" || item.id === "submit")) continue;
    if (binding && item.required)
      return "附加字段必须为选填，避免阻塞终端核验。";
    if (
      item.type === "button" &&
      item.action !== "validate" &&
      item.action !== "reset"
    )
      return "请选择本地按钮操作。";
  }
  if (binding) {
    const first = template.components[0],
      last = template.components.at(-1);
    if (
      workbench[0]?.id !== "code" ||
      workbench.at(-1)?.id !== "submit" ||
      sidebar[0]?.id !== "code" ||
      sidebar.at(-1)?.id !== "submit" ||
      first?.id !== "code" ||
      first.type !== "input" ||
      !first.required ||
      last?.id !== "submit" ||
      last.type !== "button" ||
      last.action !== "bind"
    )
      return "请保留首位绑定码和末位提交按钮。";
    return first.reloginLabel?.trim() ? "" : "请填写重新核验时的标题。";
  }
  if (template.mainAction && !compatible)
    return "当前主动作缺少所需锚点，请选择支持打开会话和填入正文的企微动作。";
  for (const [kind, label] of [
    ["contact", "联系人"],
    ["text", "文本内容"],
  ] as const) {
    const items = template.components.filter((c) => c.type === kind);
    if (items.length !== 1) return "应有一个" + label + "组件。";
    if (!items[0]!.label.trim()) return "请填写" + label + "的按钮名称。";
  }
  if (!workbench.some(c => c.type === "contact") || !sidebar.some(c => c.type === "contact") ||
      !sidebar.some(c => c.type === "text"))
    return "工作台需保留联系人，侧边栏需保留联系人和文本内容。";
  return "";
}
export function newDefinition(
  kind: AssetKind,
  image: boolean,
  environment: "wecom" | "windows" = "wecom",
): Definition {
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
  return item.published
    ? (item.publishedDefinition ??
        (!item.hasDraft ? item.definition : undefined))
    : undefined;
}
export function taskAvailable(asset: Asset) {
  const template = published(asset);
  if (
    !template ||
    !("components" in template) ||
    asset.id === bindingTemplateId ||
    isBindingTemplate(template)
  )
    return false;
  if (!template.mainAction) return false;
  return template.purpose === "customer_followup" || asset.delivery === "ready";
}
export function references(items: Asset[]) {
  const actions: Action[] = [],
    resources: Resource[] = [];
  for (const item of items) {
    const definition = published(item);
    if (!definition || !item.published) continue;
    const base = {
      id: item.id,
      published: item.published,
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
