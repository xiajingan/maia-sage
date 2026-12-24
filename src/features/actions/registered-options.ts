import type { Flow, MapStep, Operation, Target } from "./action-flow";

const fields = new Map<string, string[]>([
  ["window_command", ["app_ref", "command", "event"]],
  ["window_check", ["app_ref", "state", "event"]],
  ["use_window", ["app_ref"]],
  ["verify_view", ["rule"]],
  ["count_matches", ["source", "expected"]],
  ["capture_region", ["region_ref"]],
  ["inspect_region", ["region_ref", "rule"]],
  ["read_entity", ["endpoint"]],
]);

const events = new Map([
  ["launch", ["absent", "expired"]],
  ["activate", ["background", "scan", "existing"]],
  ["close", ["expired"]],
]);

export function registeredFields(id: string): readonly string[] {
  return fields.get(id) ?? [];
}

export function hasRegisteredOptions(op: Operation) {
  return registeredFields(op.id).every((name) => {
    const param = op.inputs[name];
    return param?.required && param.type === "string" && !!param.enum?.length;
  });
}

export function registeredTarget(
  op: Operation,
  flow: Flow,
  mapping: MapStep["input_mapping"],
): Operation {
  const names = registeredFields(op.id);
  if (!names.length) return op;
  const inputs: Operation["inputs"] = {};
  if (!hasRegisteredOptions(op)) return { ...op, available: false, inputs };
  for (const name of names) inputs[name] = op.inputs[name]!;
  if (op.id === "window_command") {
    const command = mapping.command;
    const allowed =
      command?.kind === "literal" && events.get(String(command.value));
    inputs.event = {
      ...inputs.event!,
      enum: inputs.event!.enum!.filter(
        (value) => allowed && allowed.includes(value),
      ),
    };
  }
  if (op.id === "verify_view") {
    const entry = flow.builtin === "bind_login" ? "bind" : flow.builtin;
    const rules = inputs.rule!.enum!.filter((value) => {
      const requiredEntry =
        value === "current_target"
          ? "send"
          : value === "page_accepted"
            ? "bind"
            : undefined;
      return (
        requiredEntry &&
        (flow.kind === "sub_action" || entry === requiredEntry) &&
        (!op.contract || op.contract.entryPoints.includes(requiredEntry))
      );
    });
    inputs.rule = { ...inputs.rule!, enum: rules };
    if (
      mapping.rule?.kind === "literal" &&
      mapping.rule.value === "current_target"
    ) {
      if (op.inputs.theme) inputs.theme = op.inputs.theme;
      if (op.inputs.draft_region) inputs.draft_region = op.inputs.draft_region;
    }
  }
  return { ...op, inputs };
}

export function initializeRegistered(step: MapStep, op: Operation, flow: Flow) {
  for (const name of registeredFields(op.id)) {
    const options = registeredTarget(op, flow, step.input_mapping).inputs[name]
      ?.enum;
    const current = step.input_mapping[name];
    if (current?.kind === "literal" && options?.includes(String(current.value)))
      continue;
    delete step.input_mapping[name];
    if (options?.length === 1)
      step.input_mapping[name] = { kind: "literal", value: options[0]! };
  }
  if (
    op.id === "verify_view" &&
    step.input_mapping.rule?.kind === "literal" &&
    step.input_mapping.rule.value === "page_accepted"
  ) {
    delete step.input_mapping.theme;
    delete step.input_mapping.draft_region;
  }
}

export function registeredIssue(step: MapStep, target: Target) {
  if (step.kind === "action_ref") return;
  const names = registeredFields(step.type);
  if (!names.length) return;
  for (const field of Object.keys(step.input_mapping))
    if (!Object.hasOwn(target.inputs, field))
      return {
        field,
        message: "当前操作或规则不允许此参数，请更换步骤或移除该参数。",
      };
  for (const field of names) {
    const value = step.input_mapping[field];
    if (
      value &&
      (value.kind !== "literal" ||
        !target.inputs[field]?.enum?.includes(String(value.value)))
    )
      return { field, message: "请从当前可用选项中选择固定值。" };
  }
}
