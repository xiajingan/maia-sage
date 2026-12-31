import type { Asset, Template } from "../../api/automation";
import type { Action, Flow, Operation } from "../actions/action-flow";
import { fragmentRefs } from "../actions/pinned-resources";
import { optionLabel } from "../actions/work-labels";
import { isBindingTemplate, published } from "./definition";

export type TemplateLink = { id: string; template: Template; draft: boolean };

export function acceptsTemplate(template: Template, action: Flow) {
  if (action.kind !== "action" || action.environment !== template.environment)
    return false;
  const followup = template.purpose === "customer_followup";
  if (
    Object.entries(action.inputs).some(
      ([key, input]) =>
        input.required &&
        !(followup && key === "notes") &&
        input.default === undefined,
    )
  )
    return false;
  if (followup) {
    const notes = action.inputs.notes;
    return (
      !action.builtin && notes?.type === "string" && notes.required === true
    );
  }
  return action.builtin === (isBindingTemplate(template) ? "bind" : "send");
}

const followupTypes = new Set([
  "read_login",
  "select_window",
  "activate_window",
  "cv_locate",
  "cv_text_locate",
  "uia_locate",
  "click",
  "type_text",
]);
// Keep incompatible steps visible for correction, but never offer them for insertion.
export function followupOperations(items: Operation[]): Operation[] {
  return items.map((op) => {
    if (!followupTypes.has(op.id)) return { ...op, available: false };
    const gesture = op.inputs.gesture;
    if (op.id !== "click" || !gesture) return op;
    const allowed = gesture.enum?.filter((value) => value === "left") ?? [];
    return {
      ...op,
      available: op.available && allowed.length > 0,
      inputs: { ...op.inputs, gesture: { ...gesture, enum: allowed } },
    };
  });
}

// Task creation reads only published definitions. Editing also needs the
// author's saved draft to wire a new template and action before publication.
export function actionBindings(items: Asset[]) {
  const occupied = new Map<string, TemplateLink>();
  const drafts = new Map<string, TemplateLink[]>();
  const parents = new Map<string, Set<string>>();
  const mainActions: Action[] = [];
  const roots = new Map<string, Flow[]>();
  for (const item of items) {
    const live = published(item);
    const draft =
      item.hasDraft && (item.canManage || item.preset)
        ? item.definition
        : undefined;
    const definition = live ?? draft;
    if (definition && "steps" in definition && definition.kind === "action")
      mainActions.push({
        id: item.id,
        published: item.published,
        hasDraft: item.hasDraft,
        editRevision: item.editRevision,
        modifiedAt: item.modifiedAt,
        definition,
      });
    for (const def of [live, draft]) {
      if (!def) continue;
      if ("components" in def && def.mainAction) {
        const id = def.mainAction.id;
        const link = { id: item.id, template: def, draft: def === draft };
        if (link.draft) drafts.set(id, [...(drafts.get(id) ?? []), link]);
        else occupied.set(id, link);
      }
      if ("steps" in def && def.kind === "action") {
        const hosts = roots.get(item.id) ?? [];
        hosts.push(def);
        roots.set(item.id, hosts);
      }
      if ("steps" in def)
        for (const { action_id } of fragmentRefs(def)) {
          const links = parents.get(action_id) ?? new Set<string>();
          links.add(item.id);
          parents.set(action_id, links);
        }
    }
  }
  for (const [id, links] of drafts)
    if (!occupied.has(id)) occupied.set(id, links[0]!);
  function context(actionId?: string) {
    const unbound: Flow[] = [];
    const links: TemplateLink[] = [];
    const visited = new Set<string>();
    const pending = actionId ? [actionId] : [];
    while (pending.length) {
      const id = pending.pop()!;
      if (visited.has(id)) continue;
      visited.add(id);
      const link = occupied.get(id);
      if (link && (!link.draft || drafts.get(id)?.length === 1))
        links.push(link);
      else unbound.push(...(roots.get(id) ?? []));
      for (const parent of parents.get(id) ?? []) pending.push(parent);
    }
    return { links, unbound };
  }
  function controls(id: string | undefined, flow: Flow) {
    const { links, unbound } = context(id);
    return controlLabels(
      flow,
      links,
      flow.kind === "sub_action" ? unbound : [],
    );
  }
  return {
    mainActions,
    occupied,
    linked: (id?: string) => context(id).links,
    controls,
  };
}

function pageControls(template: Template) {
  const labels: Record<string, string> = {};
  const onPage = (order?: string[]) =>
    template.components.filter(item => !order || order.includes(item.id));
  const workbench = onPage(template.workbenchOrder);
  const sidebar = onPage(template.sidebarOrder);
  if (isBindingTemplate(template)) {
    const code = workbench.find(c => c.id === "code" && c.type === "input" && c.required);
    if (code) labels.code = code.label;
    return labels;
  }
  if (template.purpose === "customer_followup") {
    const submit = template.bindings?.find(b => b.operation.id === "mint.followup.submit");
    if (!template.mainAction || !submit) return labels;
    const button = sidebar.find(
      c => c.id === submit.button && c.type === "button" && c.action === "invoke",
    );
    if (!button) return labels;
    labels.followup_submit = button.label;
    const input = sidebar.find(c => c.type === "input" && c.id + ".value" === submit.inputs.notes);
    if (input) labels.followup_notes = input.label;
  } else {
    const text = sidebar.find(c => c.type === "text");
    if (text) labels.fill = text.label;
  }
  const contact = workbench.find(c => c.type === "contact");
  const sideContact = sidebar.find(c => c.type === "contact");
  if (contact) labels.chat = contact.label + "（工作台）";
  if (sideContact) labels.sidebar_chat = sideContact.label + "（侧栏）";
  if (template.purpose !== "customer_followup" || sideContact)
    labels.sidebar_app = optionLabel("control", "sidebar_app");
  return labels;
}
export function controlLabels(
  flow: Flow,
  links: TemplateLink[],
  unbound: Flow[] = [],
): Record<string, string> {
  if (links.length || unbound.length) {
    const [first, ...others] = [
      ...links.map((link) => pageControls(link.template)),
      ...unbound.map((host) => nativeControls(host)),
    ];
    return Object.fromEntries(
      Object.entries(first!)
        .filter(([key]) => others.every((page) => Object.hasOwn(page, key)))
        .map(([key, label]) => [
          key,
          others.every((page) => page[key] === label)
            ? label
            : optionLabel("control", key),
        ]),
    );
  }
  return nativeControls(flow);
}
function nativeControls(flow: Flow) {
  const native =
    flow.environment === "windows"
      ? ["editor"]
      : flow.builtin === "exit"
        ? ["sign_out_control", "confirm_sign_out_control"]
        : flow.builtin === "exit_preview"
          ? ["profile_control", "settings_control", "sign_out_control"]
          : flow.builtin
            ? []
            : ["workbench_tab"];
  return Object.fromEntries(
    native.map((id) => [id, optionLabel("control", id)]),
  );
}

// Group only controls that survived the host and shared-caller intersection.
const pageByControl = new Map([
  ["code", "工作台"], ["chat", "工作台"], ["sidebar_chat", "侧栏"],
  ["followup_notes", "侧栏"], ["followup_submit", "侧栏"], ["fill", "侧栏"],
]);
export function controlGroups(options: readonly string[], labels: Record<string, string>) {
  const template = [];
  const native = [];
  for (const value of options) {
    if (!Object.hasOwn(labels, value)) continue;
    const page = pageByControl.get(value);
    if (!page) {
      native.push({ value, label: value === "sidebar_app" ? "企微侧栏 · 智能待办应用入口" : labels[value]! });
      continue;
    }
    const component = value === "chat" || value === "sidebar_chat"
      ? (labels[value] === optionLabel("control", value)
          ? "联系人 · 打开会话" : labels[value]!.replace(/（(?:工作台|侧栏)）$/u, ""))
      : labels[value]!;
    template.push({ value, label: page + " · " + component });
  }
  return [
    { label: "模板控件", items: template },
    { label: "应用原生控件", items: native },
  ].filter(group => group.items.length);
}
