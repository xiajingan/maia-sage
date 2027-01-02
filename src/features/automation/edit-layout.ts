import type { Template } from "../../api/automation";
import { isBindingTemplate } from "./definition";
import { limit, type Item, type Page } from "./focus-pages";
import { referencesTo, removeReferences, submissionButton } from "./followup";

export function unusedId(prefix: string, items: { id: string }[]) {
  let id = prefix;
  for (let n = 2; items.some((c) => c.id === id); n++) id = prefix + n;
  return id;
}

// Called on the detached copy before the editor captures its clean baseline.
// Keep the single-chat fill anchor (the old text control) and every mapping ID.
export function prepareLayout(template: Template, recompose = false) {
  if (isBindingTemplate(template)) {
    const submit = template.components.find((c) => c.action === "bind");
    if (submit) submit.source ??= "code.value";
    if (template.focusPages) return true;
    if (!template.workbenchOrder && !template.sidebarOrder)
      template.focusPages = [
        { id: "p1", componentIds: template.components.map((c) => c.id), advance: [] },
      ];
    return true;
  }
  if (template.focusPages) return true;
  const old = template.components;
  const followup = template.purpose === "customer_followup";
  const contact = old.find((c) => c.type === "contact");
  const submit = submissionButton(template);
  const rules = template.phaseRules;
  const texts = old.filter((c) => c.type === "text");
  if (
    !recompose &&
    (template.targetOnly ||
      template.sidebarOrder ||
      old.some((c) => c.phases) ||
      (template.workbenchOrder &&
        (template.workbenchOrder.length !== 1 ||
          template.workbenchOrder[0] !== contact?.id)) ||
      (rules &&
        (rules.running.conditions.length !== 1 ||
          rules.running.conditions[0]?.fact !==
            (followup ? "form.ready" : "content.ready") ||
          rules.completed.componentId !==
            (followup ? submit : texts[0]?.id))) ||
      (old.length &&
        (!contact ||
          (followup
            ? !submit || texts.length > 0
            : texts.length !== 1 || old.length === limit))))
  )
    return false;

  const components: Item[] = [];
  for (const c of old) {
    delete c.phases;
    if (c.type !== "text" || followup) {
      components.push(c);
      continue;
    }
    if (old.length < limit && c === texts[0]) {
      components.push({
        id: unusedId("message", old),
        type: "text",
        source: "task.text",
        label: "任务正文",
      });
      components.push({
        id: c.id,
        type: "button",
        label: c.label,
        action: "fill",
        source: "task.text",
      });
    } else components.push({ ...c, source: "task.text" });
  }
  template.components = components;
  const detail = components.filter((c) => c !== contact).map((c) => c.id);
  const pages: Page[] = [];
  if (contact && detail.length)
    pages.push({
      id: "p1",
      componentIds: [contact.id],
      advance: [{ componentId: contact.id, on: "success" }],
    });
  const form: Page = {
    id: "p" + (pages.length + 1),
    componentIds: pages.length ? detail : components.map((c) => c.id),
    advance: [],
  };
  pages.push(form);
  if (followup && submit && components.length < limit && !recompose) {
    const id = unusedId("done", components);
    components.push({
      id,
      type: "info",
      field: "execution_phase",
      label: "本次跟进已提交",
    });
    form.advance.push({ componentId: submit, on: "success" });
    pages.push({ id: "p3", componentIds: [id], advance: [] });
  }
  template.focusPages = pages;
  delete template.phaseRules;
  delete template.workbenchOrder;
  delete template.sidebarOrder;
  delete template.targetOnly;
  return true;
}

export function removalImpact(template: Template, ids: string[]) {
  const impact = new Set(ids.flatMap((id) => referencesTo(template, id)));
  for (const item of template.components) {
    if (!ids.includes(item.id)) continue;
    if (
      item.type === "contact" ||
      item.action === "fill" ||
      item.id === submissionButton(template)
    )
      impact.add("主动作 · " + item.label);
    if (
      template.focusPages?.some((p) =>
        p.advance.some((a) => a.componentId === item.id),
      )
    )
      impact.add("前进 · " + item.label);
  }
  return [...impact];
}
export function removeFromLayout(template: Template, ids: string[]) {
  for (const id of ids) removeReferences(template, id);
  template.components = template.components.filter((c) => !ids.includes(c.id));
  for (const p of template.focusPages ?? []) {
    p.componentIds = p.componentIds.filter((id) => !ids.includes(id));
    p.advance = p.advance.filter((t) => !ids.includes(t.componentId));
  }
}
