import type { AutomationApi, Template } from "../../api/automation";

export type FocusCatalog = Pick<
  Awaited<ReturnType<AutomationApi["operations"]>>,
  "focusEvents" | "componentActions"
>;
export type Page = NonNullable<Template["focusPages"]>[number];
export type Item = Template["components"][number];
export type Trigger = Page["advance"][number];
export const limit = 12;

export function pageIndex(template: Template, id: string) {
  return (
    template.focusPages?.findIndex((page) => page.componentIds.includes(id)) ??
    -1
  );
}
export function pageItems(template: Pick<Template, "components">, page: Page) {
  return page.componentIds.flatMap(
    (id) => template.components.find((c) => c.id === id) ?? [],
  );
}
export function availableAt(
  template: Template,
  source: string,
  target: string,
) {
  if (!template.focusPages) return true;
  const from = pageIndex(template, source);
  return from >= 0 && from <= pageIndex(template, target);
}
export function fillSources(template: Template, button: string) {
  const followup = template.purpose === "customer_followup";
  const sources = followup ? [] : [{ path: "task.text", label: "任务正文" }];
  for (const item of template.components) {
    if (item.type !== "text" || !availableAt(template, item.id, button))
      continue;
    if (followup ? !!item.content?.trim() : item.source === "task.text")
      sources.push({
        path: item.id + ".content",
        label:
          "P" +
          (pageIndex(template, item.id) + 1) +
          " · " +
          item.label +
          "（" +
          item.id +
          "）",
      });
  }
  return sources;
}
export function eventOptions(item: Item, catalog: FocusCatalog) {
  const action = item.type === "contact" ? "open" : item.action;
  if (item.action === "bind")
    return catalog.focusEvents?.filter((e) => e.on === "success") ?? [];
  const entry = catalog.componentActions?.find(
    (a) => a.componentType === item.type && a.action === action,
  );
  return catalog.focusEvents?.filter((e) => entry?.events.includes(e.on)) ?? [];
}
export function setAdvance(page: Page, id: string, on?: Trigger["on"]) {
  page.advance = page.advance.filter((t) => t.componentId !== id);
  if (on) page.advance.push({ componentId: id, on });
}
export function layoutIssue(template: Template, catalog?: FocusCatalog) {
  const pages = template.focusPages;
  if (!pages?.length) return "旧模板需要重新编排焦点页面。";
  if (pages.length > limit) return "最多可添加 12 页。";
  if (
    template.phaseRules ||
    template.targetOnly ||
    template.sidebarOrder ||
    template.workbenchOrder ||
    template.components.some((c) => c.phases)
  )
    return "焦点页面不能混用旧阶段或宿主顺序。";
  const ids = new Set<string>();
  const placed = new Set<string>();
  for (const [index, page] of pages.entries()) {
    const prefix = "P" + (index + 1) + " · ";
    const last = index === pages.length - 1;
    if (
      ["constructor", "prototype"].includes(page.id) ||
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(page.id) ||
      ids.has(page.id)
    )
      return prefix + "页面标识无效或重复。";
    ids.add(page.id);
    if (!page.componentIds.length) return prefix + "请添加组件或删除空页。";
    const items = pageItems(template, page);
    if (items.length !== page.componentIds.length)
      return prefix + "引用了不存在的组件。";
    for (const item of items) {
      if (placed.has(item.id))
        return prefix + item.label + " 重复放置，每个组件只能属于一页。";
      placed.add(item.id);
    }
    if (last && page.advance.length)
      return prefix + "末页不能前进，请改为停留。";
    if (!last && !page.advance.length)
      return prefix + "请为至少一个组件设置前进条件。";
    const triggers = new Set<string>();
    for (const { componentId, on } of page.advance) {
      const item = items.find((c) => c.id === componentId);
      if (!item) return prefix + "前进条件必须引用本页组件。";
      if (triggers.has(componentId))
        return prefix + item.label + " 重复设置前进条件。";
      triggers.add(componentId);
      if (item.action === "next" && on !== "click")
        return prefix + "下一页按钮只支持点击时前进。";
      if (
        (item.type !== "button" && item.type !== "contact") ||
        !["click", "success"].includes(on) ||
        (catalog && !eventOptions(item, catalog).some((e) => e.on === on))
      )
        return prefix + item.label + " 不支持该前进条件。";
    }
    if (items.some((c) => c.action === "next" && !triggers.has(c.id)))
      return prefix + "下一页按钮需配置点击时前进。";
  }
  if (placed.size !== template.components.length)
    return "每个组件都需要放在一个焦点页面。";
  return "";
}

export function pathIssue(template: Template, completion: string) {
  const contact = template.components.find((c) => c.type === "contact");
  if (
    !contact ||
    template.components.filter((c) => c.type === "contact").length !== 1
  )
    return "需且仅需一个目标联系人。";
  const start = pageIndex(template, contact.id);
  const end = pageIndex(template, completion);
  if (start > end) return "联系人需要与业务按钮同页或位于其前页。";
  if (
    template.purpose !== "customer_followup" &&
    start < end &&
    template.focusPages?.[start]?.advance.some(
      (t) => t.componentId !== contact.id,
    )
  )
    return "单聊必须先打开会话，联系人所在页只能由联系人前进。";
  if (
    template.focusPages?.[end]?.advance.some(
      (t) => t.componentId !== completion,
    )
  )
    return "完成操作所在页只能由正式提交或单聊填入按钮前进。";
  if (template.purpose === "customer_followup") {
    const source = template.bindings
      ?.find((b) => b.button === completion)
      ?.inputs.notes.split(".")[0];
    if (source && template.components.find(c=>c.id===source)?.type==="input" && pageIndex(template, source) < end) {
      if (!template.components.find((c) => c.id === source)?.required)
        return "后页提交需要跟进内容，请将前页输入框设为必填。";
      const entry = template.focusPages?.[pageIndex(template, source)];
      if (
        entry?.advance.some(
          (t) =>
            template.components.find((c) => c.id === t.componentId)?.action ===
            "reset",
        )
      )
        return "跟进内容不可清空后前进，请更改本页重置按钮的前进条件。";
    }
  }
  return "";
}

export function navigationWarning(template: Template) {
  const start = template.focusPages?.[0];
  if (!start) return "";
  const contact = template.components.find((c) => c.type === "contact");
  const submit = template.bindings?.find(
    (b) => b.operation.id === "mint.followup.submit",
  );
  const finish =
    submit?.button ?? template.components.find((c) => c.action === "fill")?.id;
  if (!contact || !start.componentIds.includes(contact.id))
    return "主动作无法找到首页联系人。请将联系人移至 P1。";
  const target = start.advance.some((t) => t.componentId === contact.id)
    ? template.focusPages?.[1]
    : start;
  if (!finish || !target?.componentIds.includes(finish))
    return "主动作缺少导航步骤，请让首页联系人直接到达业务按钮所在页。";
  if (
    submit &&
    Object.values(submit.inputs).some(
      (ref) => !target.componentIds.includes(ref.split(".")[0]!),
    )
  )
    return "主动作需要跟进内容和复选框与提交按钮在同一页。";
  return "";
}
