import { fieldName } from "./work-labels";
import { settingIssues } from "./step-settings";
import { computed, type Ref } from "vue";
import type {
  GetWorkPluginResponse,
  ListWorkOperationsResponse,
  ListWorkHistoryResponse,
} from "maia-mud-client";
export type Detail = GetWorkPluginResponse;
export type Action = Detail["actions"][number];
export type Resource = Detail["resources"][number];
export type Release = ListWorkHistoryResponse["items"][number];
export type Flow = Action["definition"];
export type Operation = ListWorkOperationsResponse["items"][number] & {
  firstOnly?: boolean;
};
export type Step = Flow["steps"][number];
export type MapStep = Exclude<Step, { kind: "condition" }>;
export type Condition = Extract<Step, { kind: "condition" }>["condition"];
export type Mapping = MapStep["input_mapping"][string];
export const scalarTypes = ["string", "integer", "number", "boolean"] as const;
export function canonicalPath(value: string) {
  return value.replace(/^\$params\./, "$input.");
}
export function compatible(expected: string, actual: string) {
  return actual === expected || (expected === "number" && actual === "integer");
}
type Parameter = Operation["inputs"][string];
function validLiteral(param: Parameter, value: unknown) {
  if (!valid(param.type, value)) return false;
  if (param.enum && !param.enum.some((item) => item === value)) return false;
  if (typeof value === "number")
    return (
      value >= (param.minimum ?? -Infinity) &&
      value <= (param.maximum ?? Infinity)
    );
  return true;
}
export type StepCompatibility = {
  match: (step: Step, operation?: Operation) => boolean;
  name: (type: string) => string;
  summary: (
    step: MapStep,
    flow: Flow,
    describe: (path: string) => string,
  ) => string;
  issue: (
    flow: Flow,
    step: MapStep,
  ) => { field: string; message: string } | undefined;
};

export function useActionFlow(
  flow: Ref<Flow>,
  operations: () => Operation[],
  resources: () => Resource[],
  compatibility?: () => StepCompatibility | undefined,
) {
  const operation = (type: string) => operations().find((op) => op.id === type);
  function move(id: string, offset: number) {
    const steps = flow.value.steps,
      i = steps.findIndex((s) => s.id === id);
    if (i < 0 || !steps[i + offset]) return;
    steps.splice(i + offset, 0, ...steps.splice(i, 1));
  }
  const ids = new Set(flow.value.steps.map((s) => s.id));
  function fresh(base: string) {
    let id = base,
      n = 1;
    while (ids.has(id)) id = base.slice(0, 40) + "_" + ++n;
    ids.add(id);
    return id;
  }
  function isLegacyStep(step: Step) {
    return (
      step.kind === "operation" &&
      (compatibility?.()?.match(step, operation(step.type)) ?? false)
    );
  }
  function insert(
    index: number,
    kind: Step["kind"],
    type: string,
    replacing?: string,
  ) {
    if (
      (!replacing && flow.value.steps.length >= 32) ||
      index < 0 ||
      index > flow.value.steps.length
    )
      return;
    const previous = replacing ? flow.value.steps[index] : undefined;
    if (replacing && previous?.id !== replacing) return;
    if (
      previous?.kind === kind &&
      (previous.kind === "condition" || previous.type === type)
    )
      return previous;
    const action = operation(type);
    if (
      kind !== "condition" &&
      (!action?.available ||
        (action.firstOnly && index !== 0) ||
        (action.scope === "environment" &&
          action.environment !== flow.value.environment) ||
        (kind === "loop" && action.retry !== "read_only"))
    )
      return;
    const id = previous?.id ?? fresh(kind === "condition" ? "check" : type);
    const step: Step =
      kind === "condition"
        ? {
            id,
            kind,
            condition: {
              logic: "and",
              clauses: [{ source: "", operator: "is_true" }],
              on_true: { action: "continue" },
              on_false: { action: "stop_failure" },
            },
          }
        : kind === "loop"
          ? { id, kind, type, input_mapping: {}, loop: { repeat: 3 } }
          : { id, kind, type, input_mapping: {} };
    if (previous) {
      for (const key of ["name", "description", "group"] as const)
        if (previous[key]) step[key] = previous[key];
      if (previous.kind !== "condition" && step.kind !== "condition") {
        for (const key of [
          "pre_wait_ms",
          "pre_wait_min_ms",
          "pre_wait_max_ms",
          "post_wait_ms",
          "post_wait_min_ms",
          "post_wait_max_ms",
        ] as const)
          if (previous[key] !== undefined) step[key] = previous[key];
      }
    }
    flow.value.steps.splice(index, previous ? 1 : 0, step);
    return step;
  }
  function copy(id: string) {
    const index = flow.value.steps.findIndex((s) => s.id === id);
    const original = flow.value.steps[index];
    if (!original || index < 0 || flow.value.steps.length >= 32) return;
    const step: Step = JSON.parse(JSON.stringify(original));
    step.id = fresh(id);
    flow.value.steps.splice(index + 1, 0, step);
    return step;
  }
  function remove(id: string) {
    const index = flow.value.steps.findIndex((s) => s.id === id);
    if (index >= 0) flow.value.steps.splice(index, 1);
  }
  const references = computed(() => {
    const rows: { id: string; field: string; source: string }[] = [];
    for (const s of flow.value.steps) {
      if (s.kind === "condition") {
        s.condition.clauses.forEach((clause, i) =>
          rows.push({
            id: s.id,
            field: "条件 " + (i + 1),
            source: clause.source,
          }),
        );
      } else {
        for (const [field, m] of Object.entries(s.input_mapping))
          if (m.kind === "ref") rows.push({ id: s.id, field, source: m.value });
        if (s.kind === "loop" && "for_each" in s.loop)
          rows.push({ id: s.id, field: "for_each", source: s.loop.for_each });
      }
    }
    for (const [field, out] of Object.entries(flow.value.outputs))
      rows.push({ id: "outputs", field, source: out.source });
    return rows;
  });
  function consumers(value: string) {
    return references.value
      .filter((r) => canonicalPath(r.source) === canonicalPath(value))
      .map(({ id, field }) => ({ id, field }));
  }
  function produced(s: Step) {
    const prefix = "$prev." + s.id + ".";
    const fields: Record<string, string> =
      s.kind === "condition"
        ? { condition_met: "boolean" }
        : (operation(s.type)?.outputs ?? {});
    return [
      { id: s.id, path: prefix + "success", type: "boolean" },
      { id: s.id, path: prefix + "status", type: "string" },
      { id: s.id, path: prefix + "duration_ms", type: "integer" },
      ...Object.entries(fields).map(([key, type]) => ({
        id: s.id,
        path: prefix + "output." + key,
        type,
      })),
      ...(s.kind === "loop"
        ? [{ id: s.id, path: prefix + "output.attempts", type: "integer" }]
        : []),
    ];
  }
  function sources(id: string, type?: string) {
    const all = Object.entries(flow.value.inputs)
      .filter(([, input]) => input.required || input.default !== undefined)
      .map(([name, input]) => ({
        id: "inputs",
        path: "$input." + name,
        type: String(input.type),
      }));
    const step = flow.value.steps.find((s) => s.id === id);
    if (step?.kind === "loop" && type) {
      all.push({ id, path: "$loop.index", type: "integer" });
      if ("for_each" in step.loop)
        all.push({ id, path: "$loop.item", type: "string" });
    }
    const skipped = new Set<string>();
    for (const step of flow.value.steps) {
      if (step.id === id) break;
      if (skipped.has(step.id)) continue;
      all.push(...produced(step));
      if (step.kind === "condition") {
        const branches = [step.condition.on_true, step.condition.on_false];
        for (const branch of branches)
          for (const target of branch.targets ?? []) skipped.add(target);
        if (
          id === "outputs" &&
          branches.some((b) => b.action === "stop_success")
        )
          break;
      }
    }
    return all.filter((s) =>
      type ? compatible(type, s.type) : s.type !== "match",
    );
  }
  function reusableInputs(id: string, param: Parameter) {
    const items: { key: string; label: string; mapping: Mapping }[] = [];
    const options = sources(id, param.type);
    for (const [i, step] of flow.value.steps.entries()) {
      if (step.id === id) break;
      if (step.kind === "condition") continue;
      const op = operation(step.type);
      if (!op?.available) continue;
      for (const [key, mapping] of Object.entries(step.input_mapping)) {
        const source = op.inputs[key];
        if (!source || !compatible(param.type, source.type)) continue;
        if (mapping.kind === "ref") {
          const path = canonicalPath(mapping.value);
          if (
            path.startsWith("$loop.") ||
            !options.some((o) => o.path === path) ||
            !sources(step.id, source.type).some((o) => o.path === path)
          )
            continue;
        }
        if (
          mapping.kind === "literal" &&
          (!validLiteral(source, mapping.value) ||
            !validLiteral(param, mapping.value))
        )
          continue;
        if (
          mapping.kind === "resource" &&
          !resources().some(
            (r) =>
              r.id === mapping.resourceId &&
              r.version === mapping.resourceVersion &&
              r.definition.content.type === param.type,
          )
        )
          continue;
        items.push({
          key: "copy:" + step.id + ":" + key,
          label:
            "第 " +
            (i + 1) +
            " 步 · " +
            (step.name || op.name) +
            " · " +
            fieldName(key),
          mapping,
        });
      }
    }
    return items;
  }
  function canRetry(step: Step) {
    return (
      !isLegacyStep(step) &&
      step.kind !== "condition" &&
      operation(step.type)?.retry === "read_only"
    );
  }
  const issues = computed(() => {
    const list: {
      id: string;
      field: string;
      message: string;
      incomplete?: boolean;
    }[] = [];
    if (!flow.value.steps.length)
      list.push({
        id: "inputs",
        field: "步骤",
        incomplete: true,
        message: "请至少选择一个操作。",
      });
    if (!flow.value.name.trim())
      list.push({
        id: "name",
        field: "动作名称",
        message: "请填写动作名称。",
      });
    for (const [field, input] of Object.entries(flow.value.inputs)) {
      if (input.default !== undefined && !valid(input.type, input.default))
        list.push({ id: "inputs", field, message: "默认值与输入类型不匹配" });
    }
    for (const s of flow.value.steps) {
      list.push(...settingIssues(s, canRetry(s)));
      if (s.kind === "condition") {
        const later = flow.value.steps
          .slice(flow.value.steps.indexOf(s) + 1)
          .map((t) => t.id);
        for (const branch of [s.condition.on_true, s.condition.on_false]) {
          if (
            branch.action === "skip" &&
            (!branch.targets?.length ||
              branch.targets.some((target) => !later.includes(target)))
          )
            list.push({
              id: s.id,
              field: "跳过步骤",
              message: "请选择有效的后续步骤",
            });
        }
        s.condition.clauses.forEach((clause, i) => {
          const source = sources(s.id).find(
            (o) => o.path === canonicalPath(clause.source),
          );
          if (
            !source ||
            !operators(source.type).includes(clause.operator) ||
            (clause.operator === "equals" &&
              (clause.expected == null || !valid(source.type, clause.expected)))
          )
            list.push({
              id: s.id,
              field: "条件 " + (i + 1),
              message: "请核对条件来源、比较方式与期望值",
            });
        });
        continue;
      }
      if (s.kind === "loop") {
        if ("for_each" in s.loop) {
          if (
            !sources(s.id, "string")
              .filter((o) => o.id === "inputs")
              .map((o) => o.path)
              .includes(canonicalPath(s.loop.for_each)) ||
            (s.loop.item_param
              ? operation(s.type)?.inputs[s.loop.item_param]?.type !==
                  "string" || !!s.input_mapping[s.loop.item_param]
              : !Object.values(s.input_mapping).some(
                  (m) => m.kind === "ref" && m.value === "$loop.item",
                ))
          )
            list.push({
              id: s.id,
              field: "逐项循环",
              message:
                "请选择字符串数组来源，并选择接收参数或将当前项映射到文本参数",
            });
        } else if (
          !Number.isInteger(s.loop.repeat) ||
          !(s.loop.repeat! >= 1 && s.loop.repeat! <= 20)
        )
          list.push({
            id: s.id,
            field: "循环次数",
            message: "请输入 1 到 20 的整数",
          });
      }
      if (isLegacyStep(s)) {
        const issue = compatibility?.()?.issue(flow.value, s);
        if (issue) list.push({ id: s.id, ...issue });
        continue;
      }
      const op = operation(s.type);
      if (!op?.available) {
        list.push({ id: s.id, field: "操作", message: "操作不可用" });
        continue;
      }
      if (op.firstOnly && s !== flow.value.steps[0])
        list.push({ id: s.id, field: "操作", message: "该操作只能放在第一步" });
      if (
        s.kind === "loop" &&
        s.loop.until &&
        op.outputs[s.loop.until] !== "boolean"
      )
        list.push({
          id: s.id,
          field: "提前退出",
          message: "请选择当前操作的布尔输出，或执行全部轮次",
        });
      for (const [field, param] of Object.entries(op.inputs)) {
        if (
          s.kind === "loop" &&
          "for_each" in s.loop &&
          s.loop.item_param === field
        )
          continue;
        const m = s.input_mapping[field];
        if (m?.kind === "literal" && !validLiteral(param, m.value))
          list.push({ id: s.id, field, message: "请核对常量类型和范围" });
        if (!m) {
          if (param.required)
            list.push({
              id: s.id,
              field,
              message: "请选择参数来源",
              incomplete: true,
            });
          continue;
        }
        if (
          m.kind === "ref" &&
          !sources(s.id, param.type).some(
            (o) => o.path === canonicalPath(m.value),
          )
        )
          list.push({
            id: s.id,
            field,
            message: "来源已失效，请选择匹配类型的输入或前序输出",
          });
        if (param.type === "match" && m.kind === "ref" && s.type === "click") {
          const origin = flow.value.steps.find(
            (item) => m.value === "$prev." + item.id + ".output.match",
          );
          // A match is observed during the last locate iteration. Include
          // intervening waits, never the locate's own pre-wait or the click's post-wait.
          const between = origin
            ? flow.value.steps.slice(
                flow.value.steps.indexOf(origin) + 1,
                flow.value.steps.indexOf(s),
              )
            : [];
          const delay = between.reduce((ms, item) => {
            if (item.kind === "condition") return ms;
            const rounds =
              item.kind === "loop" && "repeat" in item.loop
                ? (item.loop.repeat ?? 1)
                : 1;
            return (
              ms +
              rounds *
                ((item.pre_wait_ms ?? item.pre_wait_max_ms ?? 0) +
                  (item.post_wait_ms ?? item.post_wait_max_ms ?? 0))
            );
          }, 0);
          if (
            origin &&
            origin.kind !== "condition" &&
            delay +
              (origin.post_wait_ms ?? origin.post_wait_max_ms ?? 0) +
              (s.pre_wait_ms ?? s.pre_wait_max_ms ?? 0) >=
              3000
          )
            list.push({
              id: s.id,
              field,
              message:
                "匹配位置仅在 3 秒内有效，请缩短定位后的等待与点击前的等待，或重新定位。",
            });
        }
        if (
          s.kind === "loop" &&
          m.kind === "ref" &&
          m.value === "$loop.index"
        ) {
          if ((param.minimum ?? 0) > 0)
            list.push({
              id: s.id,
              field,
              message:
                "循环序号从 0 开始，低于最小值 " +
                param.minimum +
                "，请改选其他来源",
            });
          else if (
            "repeat" in s.loop &&
            param.maximum !== undefined &&
            s.loop.repeat! - 1 > param.maximum
          )
            list.push({
              id: s.id,
              field,
              message:
                "循环序号可能超过最大值 " +
                param.maximum +
                "，请减少循环次数或改选其他来源",
            });
        }
        if (
          m.kind === "resource" &&
          !resources().some(
            (r) =>
              r.id === m.resourceId &&
              r.version === m.resourceVersion &&
              r.definition.content.type === param.type,
          )
        )
          list.push({ id: s.id, field, message: "请核对资源及版本" });
      }
    }
    for (const [field, out] of Object.entries(flow.value.outputs))
      if (
        !sources("outputs", out.type).some(
          (o) => o.path === canonicalPath(out.source),
        )
      )
        list.push({ id: "outputs", field, message: "请选择有效的输出来源" });
    return list;
  });
  return {
    isLegacyStep,
    canRetry,
    reusableInputs,
    insert,
    copy,
    remove,
    sources,
    consumers,
    produced,
    operation,
    move,
    issues,
  };
}
export function operators(type?: string) {
  return type === "boolean"
    ? ["is_true", "is_false", "equals"]
    : type === "string"
      ? ["is_empty", "equals"]
      : ["is_zero", "equals"];
}
function valid(type: string, value: unknown) {
  return type === "integer"
    ? Number.isSafeInteger(value)
    : type === typeof value;
}
