import type { Binding, Operation, Template } from "../../api/automation";

export function followupTemplate(name: string): Template {
  return {
    name: name.trim() || "我的客户跟进记录",
    environment: "wecom",
    mainAction: null,
    purpose: "customer_followup",
    mode: "manual",
    components: [
      {
        id: "notes",
        type: "input",
        version: 1,
        label: "跟进内容",
        required: true,
        placeholder: "记录本次沟通和下一步安排",
      },
      { id: "follow", type: "checkbox", version: 1, label: "需要后续跟进" },
      {
        id: "save",
        type: "button",
        version: 1,
        label: "保存草稿",
        action: "invoke",
      },
      {
        id: "submit",
        type: "button",
        version: 1,
        label: "提交并完成",
        action: "invoke",
      },
    ],
    bindings: [
      {
        button: "save",
        operation: { id: "mint.followup.save", version: 1 },
        inputs: { notes: "notes.value", needsFollowUp: "follow.checked" },
      },
      {
        button: "submit",
        operation: { id: "mint.followup.submit", version: 1 },
        inputs: { notes: "notes.value", needsFollowUp: "follow.checked" },
      },
    ],
    completion: { button: "submit", receipt: "followup.submitted" },
  };
}
type Input = Operation["inputs"][number] & {
  key: keyof Binding["inputs"];
  type: "string" | "boolean";
};
export type FollowupOperation = Omit<Operation, "id" | "inputs"> & {
  id: Binding["operation"]["id"];
  inputs: Input[];
};
export function allowed(operations: Operation[]) {
  return operations.filter(
    (op): op is FollowupOperation =>
      op.purpose === "customer_followup" &&
      op.modes.includes("manual") &&
      (op.id === "mint.followup.save" || op.id === "mint.followup.submit") &&
      op.inputs.length === 2 &&
      op.inputs.some((i) => i.key === "notes" && i.type === "string") &&
      op.inputs.some((i) => i.key === "needsFollowUp" && i.type === "boolean"),
  );
}
export function resolveOperation(binding: Binding, operations: Operation[]) {
  return allowed(operations).find(
    (op) =>
      op.id === binding.operation.id &&
      op.version === binding.operation.version,
  );
}
export function sources(template: Template, type: "string" | "boolean") {
  return template.components
    .filter((c) => c.type === (type === "string" ? "input" : "checkbox"))
    .map((c) => ({
      id: c.id,
      label: c.label,
      path: c.id + (type === "string" ? ".value" : ".checked"),
    }));
}
export function followupIssue(template: Template, operations: Operation[]) {
  if (template.mainAction || template.mode !== "manual")
    return "客户跟进仅允许本人填写，无需主动作。";
  const bindings = template.bindings ?? [];
  const buttons = template.components.filter(
    (item) => item.type === "button" && item.action === "invoke",
  );
  const submit: string[] = [];
  for (const item of template.components) {
    if (!item.label.trim()) return item.id + " · 请填写组件标题。";
    if (
      !["input", "checkbox", "button"].includes(item.type) ||
      item.action === "bind"
    )
      return item.id + " · 此组件不能用于客户跟进。";
  }
  if (!allowed(operations).length)
    return "暂无可用的跟进接口，请核对权限或刷新目录。";
  for (const item of buttons) {
    const matches = bindings.filter((b) => b.button === item.id);
    const binding = matches[0];
    if (!binding || matches.length !== 1)
      return item.label + " · 请选择一个业务接口。";
    const op = resolveOperation(binding, operations);
    if (!op)
      return item.label + " · 当前接口版本不可用，请核对权限或重新选择。";
    if (op.eligibleForCompletion && op.receipt === "followup.submitted")
      submit.push(item.id);
    for (const input of op.inputs) {
      const path = binding.inputs[input.key];
      const list = sources(template, input.type);
      if (!list.some((i) => i.path === path))
        return (
          item.label +
          " · " +
          input.name +
          " 需要" +
          (input.type === "string" ? "输入框的值" : "复选框的勾选状态") +
          "，请选择" +
          (list.map((i) => i.path).join("、") || "对应组件") +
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
  if (
    template.completion?.button !== submit[0] ||
    template.completion?.receipt !== "followup.submitted"
  )
    return "请选择提交并完成作为完成条件，保存仅保留草稿。";
  return "";
}
export function referencesTo(template: Template, id: string) {
  const affected =
    template.bindings?.filter(
      (b) =>
        b.button === id ||
        Object.values(b.inputs).some((path) => path.startsWith(id + ".")),
    ) ?? [];
  return affected.map(
    (b) =>
      template.components.find((c) => c.id === b.button)?.label ?? b.button,
  );
}
export function unbind(template: Template, id: string) {
  template.bindings = template.bindings?.filter((b) => b.button !== id) ?? [];
  if (template.completion?.button === id) delete template.completion;
}
export function removeReferences(template: Template, id: string) {
  unbind(template, id);
  for (const b of template.bindings ?? []) {
    if (b.inputs.notes === id + ".value") b.inputs.notes = "";
    if (b.inputs.needsFollowUp === id + ".checked") b.inputs.needsFollowUp = "";
  }
}
