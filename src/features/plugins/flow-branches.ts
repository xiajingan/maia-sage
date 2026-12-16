import type { Condition, Flow, Step, Mapping } from "./action-flow";
export const sides = [
  { key: "on_true", name: "成立" },
  { key: "on_false", name: "不成立" },
] as const;
export type Side = (typeof sides)[number]["key"];
export type Branch = Condition[Side];
export function outline(flow: Flow) {
  const rows: {
    step: Step;
    siblings: Step[];
    index: number;
    caption: string;
    parent?: Step;
    side?: Side;
  }[] = [];
  for (const [index, step] of flow.steps.entries()) {
    const caption = "第 " + (index + 1) + " 步";
    rows.push({ step, index, caption, siblings: flow.steps });
    if (step.kind !== "condition") continue;
    for (const { key, name } of sides) {
      const siblings = step.condition[key].steps ?? [];
      siblings.forEach((inner, i) =>
        rows.push({
          step: inner,
          index: i,
          caption: caption + " · " + name + " " + (i + 1),
          siblings,
          parent: step,
          side: key,
        }),
      );
    }
  }
  return rows;
}
export function refreshBranchIds(
  condition: Condition,
  fresh: (base: string) => string,
) {
  for (const { key } of sides) {
    const branch = condition[key];
    const ids = new Map<string, string>();
    function update(mapping: Mapping) {
      if (mapping.kind !== "ref") return;
      const [first, ...path] = mapping.value.split(".");
      const id = ids.get(first!.slice(1));
      if (id) mapping.value = ["$" + id, ...path].join(".");
    }
    for (const item of branch.steps ?? []) {
      Object.values(item.input_mapping).forEach(update);
      const next = fresh(item.id);
      ids.set(item.id, next);
      item.id = next;
    }
    Object.values(branch.output_mapping ?? {}).forEach(update);
  }
}

// Only a branch with a known truth value can make a nullable result usable.
export function provenTrue(path: Step[], owner?: Step, side?: Side) {
  const facts = new Set<string>();
  const returns = (branch: Branch) =>
    branch.action === "continue" || branch.action === "run";
  function record(c: Condition, yes: boolean) {
    if (c.clauses.length > 1 && (c.logic === "and") !== yes) return;
    for (const clause of c.clauses) {
      const expected =
        clause.operator === "is_true"
          ? true
          : clause.operator === "is_false"
            ? false
            : clause.operator === "equals"
              ? clause.expected
              : undefined;
      if (expected === yes) facts.add(clause.source);
    }
  }
  for (const step of path)
    if (step.kind === "condition") {
      const c = step.condition;
      if (returns(c.on_true) !== returns(c.on_false))
        record(c, returns(c.on_true));
    }
  if (owner?.kind === "condition" && side)
    record(owner.condition, side === "on_true");
  return facts;
}
