import type { Condition, Flow, Step, Mapping } from "./action-flow";
export const sides = [
  { key: "on_true", name: "是" },
  { key: "on_false", name: "否" },
] as const;
export type Side = (typeof sides)[number]["key"];
export type Branch = Condition[Side];
type Guard = { owner: Extract<Step, { kind: "condition" }>; side: Side };
type Row = {
  step: Step;
  siblings: Step[];
  index: number;
  number: string;
  caption: string;
  parent?: Step;
  side?: Side;
  before: Step[];
  guards: Guard[];
  rootIndex: number;
  reachable: boolean;
};
export function continues(steps: Step[] = []): boolean {
  return steps.every(
    (s) =>
      s.kind !== "condition" ||
      sides.some(({ key }) => returns(s.condition[key])),
  );
}
export function returns(branch: Branch): boolean {
  return branch.action === "continue" && continues(branch.steps);
}

// Each row carries its lexical prefix. No completed branch contributes locals
// to its sibling or its parent, even if it is the sole surviving path.
export function outline(flow: Pick<Flow, "steps">) {
  const rows: Row[] = [];
  function visit(siblings: Step[], outer?: Row, side?: Side, offset = 0) {
    const before = outer?.before.slice() ?? [];
    const guards = outer?.guards.slice() ?? [];
    if (outer?.step.kind === "condition" && side)
      guards.push({ owner: outer.step, side });
    let reachable = outer?.reachable ?? true;
    for (const [index, step] of siblings.entries()) {
      const number = (outer ? outer.number + "." : "") + (offset + index + 1);
      const row: Row = {
        step,
        index,
        siblings,
        number,
        caption: "第 " + number + " 步",
        before: before.slice(),
        guards,
        parent: outer?.step,
        side,
        rootIndex: outer?.rootIndex ?? index,
        reachable,
      };
      rows.push(row);
      if (step.kind === "condition") {
        const { on_true, on_false } = step.condition;
        visit(on_true.steps ?? [], row, "on_true");
        visit(
          on_false.steps ?? [],
          row,
          "on_false",
          on_true.steps?.length ?? 0,
        );
        reachable &&= returns(on_true) || returns(on_false);
      }
      before.push(step);
    }
  }
  visit(flow.steps);
  return rows;
}

export function refreshBranchIds(
  condition: Condition,
  fresh: (base: string) => string,
) {
  function visit(c: Condition, outer: Map<string, string>) {
    const rename = (path: string) =>
      path.replace(/^\$([^.]+)\./, (all, k: string) =>
        outer.has(k) ? "$" + outer.get(k) + "." : all,
      );
    for (const clause of c.clauses) {
      clause.source = rename(clause.source);
      if (typeof clause.expected === "object" && clause.expected.kind === "ref")
        clause.expected.value = rename(clause.expected.value);
    }
    for (const { key } of sides) {
      const branch = c[key];
      const ids = new Map(outer);
      function update(m: Mapping) {
        if (m.kind === "ref")
          m.value = m.value.replace(/^\$([^.]+)\./, (all, k: string) =>
            ids.has(k) ? "$" + ids.get(k) + "." : all,
          );
      }
      for (const s of branch.steps ?? []) {
        if (s.kind === "condition") visit(s.condition, ids);
        else Object.values(s.input_mapping).forEach(update);
        const id = fresh(s.id);
        ids.set(s.id, id);
        s.id = id;
      }
      Object.values(branch.output_mapping ?? {}).forEach(update);
    }
  }
  visit(condition, new Map());
}

export function provenTrue(path: Step[], guards: Guard[]) {
  const facts = new Set<string>();
  function record(c: Condition, yes: boolean) {
    if (c.clauses.length > 1 && (c.logic === "and") !== yes) return;
    for (const clause of c.clauses) {
      const v =
        typeof clause.expected === "object"
          ? clause.expected.kind === "literal"
            ? clause.expected.value
            : undefined
          : clause.expected;
      const op = clause.operator;
      if (
        clause.source.startsWith("$input.") &&
        op !== "is_empty" &&
        op !== "is_not_empty"
      )
        continue;
      if (
        (op === "is_true" && yes) ||
        (op === "is_false" && !yes) ||
        (op === "equals" && v === yes) ||
        (op === "not_equals" && v === !yes) ||
        (op === "is_not_empty" && yes) ||
        (op === "is_empty" && !yes)
      )
        facts.add(clause.source);
      if (
        clause.source.endsWith(".output.count") &&
        ((op === "is_zero" && !yes) ||
          (yes && ((op === "gt" && v === 0) || (op === "equals" && v === 1))))
      )
        facts.add(clause.source.slice(0, -5) + "found");
    }
  }
  for (const step of path)
    if (step.kind === "condition") {
      const c = step.condition;
      if (returns(c.on_true) !== returns(c.on_false))
        record(c, returns(c.on_true));
    }
  for (const { owner, side } of guards)
    record(owner.condition, side === "on_true");
  return facts;
}
export function setExit(
  branch: Branch,
  action: Branch["action"],
  target?: string,
) {
  if (branch.action === action) return;
  branch.action = action;
  delete branch.output_mapping;
  delete branch.target;
  delete branch.limit;
  if (action === "jump") {
    branch.target = target;
    branch.limit = 1;
  }
}

export const operatorNames: Record<
  Condition["clauses"][number]["operator"],
  string
> = {
  is_true: "为真",
  is_false: "为假",
  is_empty: "为空",
  is_not_empty: "不为空",
  is_zero: "为零",
  equals: "等于",
  not_equals: "不等于",
  contains: "包含",
  not_contains: "不包含",
  gt: "大于",
  gte: "大于等于",
  lt: "小于",
  lte: "小于等于",
};
