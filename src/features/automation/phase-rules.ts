import type { AutomationApi, Template } from "../../api/automation";
import { usable } from "./followup";
import type { ExecutionPhase } from "./execution-phase";

export type PhaseRules = NonNullable<Template["phaseRules"]>;
type Condition = PhaseRules["running"]["conditions"][number];
type Completion = PhaseRules["completed"];
export type PhaseCatalog = Pick<
  Awaited<ReturnType<AutomationApi["operations"]>>,
  "operations" | "phaseConditions" | "completionReceipts"
>;

function readyFact(template: Template): Condition["fact"] {
  return template.purpose === "customer_followup"
    ? "form.ready"
    : "content.ready";
}

export function sameCondition(a: Condition, b: Condition) {
  return a.fact === b.fact && a.componentId === b.componentId;
}
function sameReceipt(a: Completion, b: Completion) {
  return a.receipt === b.receipt && a.componentId === b.componentId;
}

export function phaseChoices(template: Template, catalog: PhaseCatalog) {
  const purpose = template.purpose ?? "single_chat";
  const contact = template.components.find((item) => item.type === "contact");
  const conditions = (catalog.phaseConditions ?? []).map((entry) => {
    const interaction = entry.fact === "contact.opened";
    const reason =
      !entry.purposes.includes(purpose) ||
      (!interaction && entry.fact !== readyFact(template))
        ? "不适用于当前模板用途"
        : interaction && (!contact || entry.componentType !== "contact")
          ? "请先添加已登记的联系人组件"
          : "";
    const value: Condition =
      interaction && contact
        ? { fact: entry.fact, componentId: contact.id }
        : { fact: entry.fact };
    return {
      value,
      reason,
      description: entry.description,
      name:
        interaction && contact
          ? entry.name + " · " + contact.label
          : entry.name,
    };
  });
  const registrations = catalog.completionReceipts ?? [];
  const receipts = template.components.flatMap((item) => {
    if (
      purpose === "single_chat" ? item.type !== "text" : item.type !== "button"
    )
      return [];
    const binding = template.bindings?.find((b) => b.button === item.id);
    const operation = catalog.operations.find(
      (op) => op.id === binding?.operation.id,
    );
    const chat = purpose === "single_chat";
    const receipt = chat ? "chat.handoff" : "followup.submitted";
    const registration = registrations.find(
      (entry) =>
        entry.purpose === purpose &&
        entry.receipt === receipt &&
        entry.componentType === item.type &&
        entry.operationId === (chat ? "stem.sidebar_draft" : operation?.id),
    );
    let reason = "";
    if (!chat) {
      if (item.action !== "invoke" || !binding) reason = "未绑定业务接口";
      else if (!operation) reason = "当前接口不可用，请刷新目录";
      else if (
        !operation.eligibleForCompletion ||
        operation.receipt !== receipt
      )
        reason = "该接口不能完成当前项";
      else reason = usable(operation, template);
    }
    if (!registration && !reason) reason = "目录中没有匹配的完成回执";
    const value: Completion = { componentId: item.id, receipt };
    return [
      {
        value,
        reason,
        name:
          item.label +
          " · " +
          (registration?.name ?? operation?.name ?? item.id),
        description: registration?.description ?? operation?.effect,
      },
    ];
  });
  return { conditions, receipts };
}
export type PhaseChoices = ReturnType<typeof phaseChoices>;

export function effectiveRules(
  template: Template,
  choices: PhaseChoices,
): PhaseRules {
  return (
    template.phaseRules ?? {
      running: { match: "all", conditions: [{ fact: readyFact(template) }] },
      completed: choices.receipts.find((option) => !option.reason)?.value ?? {
        componentId: "",
        receipt:
          template.purpose === "customer_followup"
            ? "followup.submitted"
            : "chat.handoff",
      },
    }
  );
}

export function phaseRuleIssue(rules: PhaseRules, choices: PhaseChoices) {
  const { conditions, match } = rules.running;
  if (!conditions.length || !["all", "any"].includes(match))
    return "请至少选择一项执行中的进入条件。";
  if (
    conditions.some(
      (condition, index) =>
        conditions.findIndex((c) => sameCondition(c, condition)) !== index,
    )
  )
    return "执行中的进入条件不能重复。";
  if (
    conditions.some(
      (condition) =>
        !choices.conditions.some(
          (c) => !c.reason && sameCondition(c.value, condition),
        ),
    )
  )
    return "执行中的进入条件已失效，请重新选择系统条件或联系人。";
  if (
    !choices.receipts.some(
      (option) => !option.reason && sameReceipt(option.value, rules.completed),
    )
  )
    return "请为已完成阶段选择已绑定的可用成功回执。";
  return "";
}

export function phaseSummary(
  phase: ExecutionPhase,
  rules: PhaseRules,
  choices: PhaseChoices,
) {
  if (phase === "preparing") return "当前项尚未满足执行或完成条件";
  if (phase === "completed")
    return (
      choices.receipts.find(
        (option) =>
          !option.reason && sameReceipt(option.value, rules.completed),
      )?.name ?? "请选择可用的成功回执"
    );
  const names = rules.running.conditions.map(
    (condition) =>
      choices.conditions.find(
        (option) => !option.reason && sameCondition(option.value, condition),
      )?.name ?? "条件已失效",
  );
  return (
    names.join(rules.running.match === "all" ? " 且 " : " 或 ") ||
    "尚未选择条件"
  );
}

// Materialize legacy defaults on a valid save snapshot only. Opening a template
// or reading the catalog must never mark the user's draft as changed.
export function applyDefaultRules(template: Template, catalog: PhaseCatalog) {
  if (template.phaseRules) return;
  const choices = phaseChoices(template, catalog);
  const rules = effectiveRules(template, choices);
  if (!phaseRuleIssue(rules, choices)) template.phaseRules = rules;
}

export type SimulatedInputs = { facts: Condition[]; receipt?: Completion };
export function simulatePhase(
  template: Template,
  rules: PhaseRules,
  inputs: SimulatedInputs,
) {
  const missing: Condition[] = [];
  if (inputs.receipt && sameReceipt(inputs.receipt, rules.completed))
    return { phase: "completed" as const, missing };
  const met = (condition: Condition) =>
    inputs.facts.some((f) => sameCondition(f, condition));
  const ready = { fact: readyFact(template) };
  if (!met(ready)) missing.push(ready);
  const { match, conditions } = rules.running;
  // When the mandatory system fact is present, an "any" rule containing
  // that same fact is satisfied without an extra interaction.
  const requiresInteraction =
    match === "all" || !conditions.some((c) => sameCondition(c, ready));
  if (requiresInteraction)
    missing.push(
      ...conditions.filter((c) => !sameCondition(c, ready) && !met(c)),
    );
  const phase: ExecutionPhase = missing.length ? "preparing" : "running";
  return { phase, missing };
}

export function sampleInputs(
  template: Template,
  rules: PhaseRules,
  phase: ExecutionPhase,
): SimulatedInputs {
  if (phase === "completed") return { facts: [], receipt: rules.completed };
  if (phase === "preparing") return { facts: [] };
  const contact = template.components.find((item) => item.type === "contact");
  const facts: Condition[] = [{ fact: readyFact(template) }];
  if (contact) facts.push({ fact: "contact.opened", componentId: contact.id });
  return { facts };
}
