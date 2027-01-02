import { availableAt } from "./focus-pages";
import type {
  Binding,
  Operation,
  Template,
  TemplateComponent,
} from "../../api/automation";

export function followupTemplate(name: string): Template {
  return {
    name: name.trim() || "我的客户跟进记录",
    environment: "wecom",
    mainAction: null,
    purpose: "customer_followup",
    focusPages: [
      {
        id: "p1",
        componentIds: ["contact"],
        advance: [{ componentId: "contact", on: "success" }],
      },
      {
        id: "p2",
        componentIds: ["notes", "follow", "save", "submit"],
        advance: [{ componentId: "submit", on: "success" }],
      },
      { id: "p3", componentIds: ["done"], advance: [] },
    ],
    requireFilled: ["submit"],
    components: [
      { id: "contact", type: "contact", label: "打开会话" },
      {
        id: "notes",
        type: "input",
        label: "跟进内容",
        required: true,
        placeholder: "记录本次沟通和下一步安排",
      },
      { id: "follow", type: "checkbox", label: "需要后续跟进" },
      {
        id: "save",
        type: "button",
        label: "保存草稿",
        action: "invoke",
      },
      {
        id: "submit",
        type: "button",
        label: "提交并完成",
        action: "invoke",
      },
      {
        id: "done",
        type: "info",
        field: "execution_phase",
        label: "本次跟进已提交",
      },
    ],
    bindings: [
      {
        button: "save",
        operation: { id: "mint.followup.save" },
        inputs: { notes: "notes.value", needsFollowUp: "follow.checked" },
      },
      {
        button: "submit",
        operation: { id: "mint.followup.submit" },
        inputs: { notes: "notes.value", needsFollowUp: "follow.checked" },
      },
    ],
  };
}
type Input = Operation["inputs"][number];

export function usable(op: Operation, template: Template, action?: string) {
  if (op.purpose === "account_binding")
    return action === "bind" ? "" : "仅限账号绑定的提交按钮";
  if (op.purpose !== template.purpose) return "需要客户跟进任务";
  if (!op.modes.includes("manual")) return "不支持本人填写";
  if (
    !!template.mainAction &&
    op.eligibleForCompletion &&
    !op.modes.includes("automatic")
  )
    return "不支持自动提交";
  return "";
}

export function resolveOperation(binding: Binding, operations: Operation[]) {
  return operations.find((op) => op.id === binding.operation.id);
}

export function sources(
  template: Template,
  type: string,
  catalog: TemplateComponent[],
  button?: string,
) {
  return template.components
    .flatMap((c) => {
      if (button && !availableAt(template, c.id, button)) return [];
      const meta = catalog.find(
        (entry) =>
          entry.type === c.type && entry.environment === template.environment,
      );
      return (meta?.outputs ?? [])
        .filter(
          (output) =>
            output.type === type &&
            (output.key !== "content" || !!c.content?.trim()) &&
            (!template.mainAction ||
              output.key === "value" ||
              output.key === "checked"),
        )
        .map((output) => ({
          id: c.id,
          label: c.label,
          name: output.name,
          description: output.description,
          path: c.id + "." + output.key,
        }));
    })
    .sort(
      (a, b) =>
        Number(a.path.endsWith(".label")) - Number(b.path.endsWith(".label")),
    );
}

export function required(template: Template, input: Input) {
  return input.required || !!template.mainAction;
}

export function followupIssue(
  template: Template,
  operations: Operation[],
  compatible: boolean,
  catalog: TemplateComponent[],
) {
  if (template.mainAction && !compatible)
    return "请选择支持填写跟进内容的企微主动作。";
  const bindings = template.bindings ?? [];
  const buttons = template.components.filter(
    (item) => item.type === "button" && item.action === "invoke",
  );
  const submit: string[] = [];
  for (const item of template.components) {
    if (!item.label.trim()) return item.id + " · 请填写组件标题。";
    if (item.type === "text" && !item.content?.trim())
      return item.label + " · 请填写固定文本。";
    if (item.action === "bind") return "绑定按钮仅限账号绑定模板。";
  }
  if (!operations.some((op) => !usable(op, template)))
    return "暂无可用的跟进接口，请核对权限或刷新目录。";
  for (const item of buttons) {
    const matches = bindings.filter((b) => b.button === item.id);
    const binding = matches[0];
    if (!binding || matches.length !== 1)
      return item.label + " · 请选择一个业务接口。";
    const op = resolveOperation(binding, operations);
    if (!op || usable(op, template))
      return item.label + " · 当前接口不可用，请核对权限或重新选择。";
    if (op.eligibleForCompletion && op.receipt === "followup.submitted")
      submit.push(item.id);
    for (const input of op.inputs) {
      if (input.key === "code") return "绑定码仅用于账号绑定。";
      const path = binding.inputs[input.key];
      const list = sources(template, input.type, catalog, item.id);
      if (
        (path || required(template, input)) &&
        !list.some((i) => i.path === path)
      )
        return (
          item.label +
          " · " +
          input.name +
          " 需要" +
          (input.type === "string"
            ? template.mainAction
              ? "输入框的值"
              : "输入框的值或组件内容"
            : "复选框的勾选状态") +
          (list.length
            ? "，可选 " +
              list
                .slice(0, 3)
                .map((i) => i.path)
                .join("、")
            : "") +
          "。"
        );
      if (path !== bindings[0]?.inputs[input.key])
        return (
          item.label + " · " + input.name + " 的取值来源应与其他跟进按钮相同。"
        );
    }
  }
  if (bindings.length !== buttons.length)
    return "存在未关联按钮的接口，请重新选择。";
  if (submit.length !== 1) return "需且仅需一个提交并完成按钮。";
  const inputs = bindings.find((b) => b.button === submit[0])?.inputs;
  const notes = inputs?.notes;
  if (
    template.mainAction &&
    template.components.some((c) => c.required && c.id + ".value" !== notes)
  )
    return "当前主动作只能填写跟进内容，请将其他字段设为选填。";
  return "";
}
export function submissionButton(template: Template) {
  return template.bindings?.find(
    (b) => b.operation.id === "mint.followup.submit",
  )?.button;
}
export function referencesTo(template: Template, id: string) {
  const affected =
    template.bindings?.filter(
      (b) =>
        b.button === id ||
        Object.values(b.inputs).some((path) => path.startsWith(id + ".")),
    ) ?? [];
  return template.components
    .filter((c) => c.source === id + ".content")
    .map((c) => c.label)
    .concat(
      affected.map(
        (b) =>
          template.components.find((c) => c.id === b.button)?.label ?? b.button,
      ),
    );
}
export function unbind(template: Template, id: string) {
  if (template.requireFilled) {
    template.requireFilled = template.requireFilled.filter((key) => key !== id);
    if (!template.requireFilled.length) delete template.requireFilled;
  }
  if (template.bindings)
    template.bindings = template.bindings.filter((b) => b.button !== id);
}
export function removeReferences(template: Template, id: string) {
  unbind(template, id);
  for (const c of template.components)
    if (c.source === id + ".content") delete c.source;
  for (const b of template.bindings ?? []) {
    if (b.inputs.notes.startsWith(id + ".")) b.inputs.notes = "";
    if (b.inputs.needsFollowUp === id + ".checked")
      delete b.inputs.needsFollowUp;
  }
}
