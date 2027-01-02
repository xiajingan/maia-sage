import { pageComponents } from "./template-pages";
import {
  layoutIssue,
  fillSources,
  pathIssue,
  limit,
  type FocusCatalog,
} from "./focus-pages";
import { followupIssue, submissionButton } from "./followup";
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

export function templateIssue(
  template: Template,
  compatible: boolean,
  operations: Operation[] = [],
  catalog: TemplateComponent[] = [],
  focusCatalog?: FocusCatalog,
) {
  if (!template.name.trim()) return "请填写模板名称。";
  if (!template.mainAction) return "发布前请选择主动作。";
  if (template.components.length > limit) return "每个模板最多添加 12 个组件。";
  if (
    new Set(template.components.map((c) => c.id)).size !==
    template.components.length
  )
    return "组件标识不能重复。";
  if (template.components.some((c) => (c.type === "info") !== !!c.field))
    return "请选择要展示的信息。";
  const binding = isBindingTemplate(template);
  if (
    binding &&
    (template.phaseRules ||
      (template.focusPages &&
        (template.focusPages.length !== 1 ||
          template.focusPages[0]?.id !== "p1" ||
          template.focusPages[0].advance.length ||
          template.workbenchOrder ||
          template.sidebarOrder ||
          template.focusPages[0].componentIds.length !== template.components.length ||
          template.components.some(
            (c, i) => c.id !== template.focusPages![0]!.componentIds[i],
          ))) ||
      template.components.some((c) => c.phases))
  )
    return "绑定和核验共用 P1，不能设置执行阶段、拆分表单或翻页。";
  if (binding && template.components.some((c) => c.type === "info"))
    return "绑定页面无法展示任务信息。";
  if (!binding) {
    const issue = layoutIssue(template, focusCatalog);
    if (issue) return issue;
    const followup = template.purpose === "customer_followup";
    if (!followup && (template.bindings || template.requireFilled))
      return "单聊模板不能使用跟进接口。";
    if (
      template.requireFilled?.some(
        (id) => !template.bindings?.some((b) => b.button === id),
      )
    )
      return "启用条件引用了不可用的接口按钮。";
    for (const item of template.components) {
      if (
        (item.type === "button") !== !!item.action ||
        (item.type !== "text" && item.content !== undefined) ||
        (item.type !== "text" &&
          item.action !== "fill" &&
          item.source !== undefined)
      )
        return item.label + " · 组件类型与配置不匹配。";
      if (!item.label.trim()) return "请填写组件标题或按钮名称。";
      if (item.type === "text") {
        if (
          item.source
            ? item.source !== "task.text" || followup || !!item.content
            : !item.content?.trim()
        )
          return item.label + " · 请核对文本来源或填写固定文本。";
      } else if (item.type === "button") {
        if (item.action === "fill") {
          if (
            !fillSources(template, item.id).some((s) => s.path === item.source)
          )
            return item.label + " · 请从本页或前页重新选择填入来源。";
        } else if (
          item.source ||
          (!["validate", "reset", "next"].includes(item.action ?? "") &&
            !(followup && item.action === "invoke"))
        )
          return item.label + " · 请选择有效的按钮操作。";
        if (
          focusCatalog &&
          !focusCatalog.componentActions?.some(
            (a) => a.componentType === "button" && a.action === item.action,
          )
        )
          return item.label + " · 按钮操作不可用，请刷新目录。";
      }
    }
    if (followup)
      return (
        followupIssue(template, operations, compatible, catalog) ||
        pathIssue(template, submissionButton(template)!)
      );
    if (!compatible)
      return "当前主动作缺少所需锚点，请选择支持打开会话和填入正文的企微动作。";
    const fills = template.components.filter((c) => c.action === "fill");
    if (fills.length !== 1) return "请配置一个填入聊天框按钮。";
    return pathIssue(template, fills[0]!.id);
  }
  for (const item of template.components) {
    if (item.type === "contact" || item.type === "text")
      return "绑定页面不能使用任务组件。";
    if (!item.label.trim()) return "请填写组件标题。";
    if (item.id === "code" || item.id === "submit") continue;
    if (item.required) return "附加字段必须为选填，避免阻塞终端核验。";
    if (
      item.type === "button" &&
      item.action !== "validate" &&
      item.action !== "reset"
    )
      return "请选择本地按钮操作。";
  }
  const sidebar = pageComponents(template.components, template.sidebarOrder);
  const workbench = pageComponents(
    template.components,
    template.workbenchOrder,
  );
  if (
    template.sidebarOrder &&
    (sidebar === template.components ||
      sidebar.length !== template.components.length)
  )
    return "请检查绑定侧边栏的组件和顺序。";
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
export function newDefinition(
  kind: AssetKind,
  image: boolean,
  environment: "wecom" | "windows" = "wecom",
): Definition {
  if (kind === "template")
    return {
      name: "",
      environment: "wecom",
      mainAction: null,
      components: [],
      focusPages: [{ id: "p1", componentIds: [], advance: [] }],
    };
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
