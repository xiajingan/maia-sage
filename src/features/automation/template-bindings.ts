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
  const references = new Map<string, TemplateLink[]>();
  const roots = new Map<string, Flow>();
  const parents = new Map<string, Set<string>>();
  const mainActions: Action[] = [];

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
        const links = references.get(id) ?? [];
        if (!links.some(row => row.id === item.id)) links.push(link);
        references.set(id, links);
      }
      if ("steps" in def && def.kind === "action" && !roots.has(item.id)) roots.set(item.id, def);
      if ("steps" in def)
        for (const { action_id } of fragmentRefs(def)) {
          const links = parents.get(action_id) ?? new Set<string>();
          links.add(item.id);
          parents.set(action_id, links);
        }
    }
  }
  function context(actionId?: string) {
    const links: TemplateLink[] = [];
    const visited = new Set<string>();
    const pending = actionId ? [actionId] : [];
    while (pending.length) {
      const id = pending.pop()!;
      if (visited.has(id)) continue;
      visited.add(id);
      links.push(...(references.get(id) ?? []));
      for (const parent of parents.get(id) ?? []) pending.push(parent);
    }
    const hosts = Array.from(visited).map(id => roots.get(id)).filter((x): x is Flow => !!x);
    return { links, hosts };
  }
  function controls(id: string | undefined, flow: Flow) {
    const { hosts } = context(id);
    const first = hosts[0];
    if (flow.kind === "sub_action" && first?.builtin && hosts.every(h => h.builtin === first.builtin) &&
        ["exit", "exit_preview", "bind"].includes(first.builtin)) return controlLabels(first);
    return controlLabels(flow);
  }
  return { mainActions, linked: (id?: string) => context(id).links, controls };
}

// Semantic roles are stable across templates and user-edited captions.
export function controlLabels(flow: Flow): Record<string, string> {
  const native = nativeControls(flow);
  if (flow.environment !== "wecom" || flow.builtin === "exit" || flow.builtin === "exit_preview") return native;
  if (flow.builtin === "bind") return { ...native, code: "输入框 · 绑定码" };
  return { ...native, chat: "联系人 · 打开会话", sidebar_chat: "联系人 · 打开会话",
    fill: "按钮 · 填入聊天框", followup_notes: "输入框 · 跟进内容",
    followup_submit: "按钮 · 正式提交", sidebar_app: "企微侧栏 · 智能待办应用入口" };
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
    template.push({ value, label: page + " · " + labels[value]! });
  }
  return [
    { label: "模板控件", items: template },
    { label: "应用原生控件", items: native },
  ].filter(group => group.items.length);
}
