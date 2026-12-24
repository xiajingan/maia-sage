import { allClauses, sampleIssue } from "./sampling";
import {
  recognitionTarget,
  recognitionIssue,
  setRecognitionMode,
} from "./recognition";
import {
  accepts,
  composite,
  structure,
  shapeMatches,
  type Shape,
} from "../../ui/action-values";
import {
  outline,
  provenTrue,
  refreshBranchIds,
  sides,
  type Branch,
} from "./flow-branches";
import { upgradeBlocker, upgradedPath } from "./flow-upgrade";
import { fieldName, listedOperation, matchesEntry, retiredOperation, retryable } from "./work-labels";
import { initializeRegistered, registeredFields, registeredIssue, registeredTarget } from "./registered-options";
import { settingIssues } from "./step-settings";
import { computed, shallowRef, type Ref } from "vue";
import type { ListWorkOperationsResponse } from "maia-mud-client";
import type { Asset, Definition } from "../../api/automation";
type AssetVersion = Pick<Asset, "id" | "version" | "editRevision" | "hasDraft" | "modifiedAt">;
export type Flow = Extract<Definition, {steps: unknown}>;
export type Action = AssetVersion & {definition: Flow};
export type Resource = AssetVersion & {definition: Extract<Definition, {content:unknown}>};
export type Operation = ListWorkOperationsResponse["items"][number] & {
  firstOnly?: boolean;
};
export type Target = {
  inputs: Record<string, Parameter>;
  contract?: Operation["contract"];
} & Pick<
  Operation,
  | "outputs"
  | "name"
  | "inputDescriptions"
  | "outputDescriptions"
  | "description"
  | "available"
  | "firstOnly"
>;
export type Step = Flow["steps"][number];
export type MapStep = Exclude<Step, { kind: "condition" }>;
export type Condition = Extract<Step, { kind: "condition" }>["condition"];
export type Mapping = MapStep["input_mapping"][string];
export type OperationImpact = {
  removed: string[];
  clearsRetry: boolean;
  invalid: { id: string; field: string }[];
};
export const scalarTypes = ["string", "integer", "number", "boolean"] as const;
export function canonicalPath(value: string) {
  return value.replace(/^\$params\./, "$input.");
}
export function compatible(expected: string, actual: string) {
  return actual === expected || (expected === "number" && actual === "integer");
}
type Parameter = Operation["inputs"][string] & Shape;
function validLiteral(param: Parameter, value: unknown) {
  if (!accepts(param, value)) return false;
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
  fragments: () => Action[] = () => [],
) {
  function operation(type: string) {
    const op = operations().find((item) => item.id === type && listedOperation(item));
    if (!op) return;
    const key = op.inputs.key;
    if (flow.value.kind && type !== "key_input") return op;
    // Match the signed legacy schema until the user upgrades this definition.
    const inputs = { ...op.inputs };
    delete inputs.expected_present;
    if (type === "key_input") {
      const { kind, builtin } = flow.value;
      if (
        key?.enum &&
        kind !== "sub_action" &&
        builtin !== "bind" &&
        builtin !== "send"
      )
        inputs.key = { ...key, enum: key.enum.filter((v) => v !== "enter") };
      if (kind) return { ...op, inputs };
      delete inputs.count;
      delete inputs.interval_ms;
    }
    const outputs = ["open_qiwei", "click", "key_input", "paste"].includes(type)
      ? {}
      : op.outputs;
    return { ...op, inputs, outputs };
  }
  const candidates = computed(() =>
    fragments().filter(
      (a) =>
        a.version &&
        !a.hasDraft &&
        !a.definition.builtin &&
        a.definition.kind === "sub_action" &&
        a.definition.environment === flow.value.environment,
    ),
  );
  function fragment(step: Step) {
    if (step.kind !== "action_ref") return;
    return candidates.value.find(
      (a) =>
        a.id === step.action_ref.action_id &&
        a.version === step.action_ref.version,
    );
  }
  function target(step: MapStep): Target | undefined {
    if (step.kind !== "action_ref") {
      const op = operation(step.type);
      const by = step.input_mapping.by;
      return (
        op &&
        registeredTarget(
          recognitionTarget(op, by?.kind === "literal" ? String(by.value) : ""),
          flow.value,
          step.input_mapping,
        )
      );
    }
    const child = fragment(step)?.definition;
    if (!child) return;
    return {
      name: child.name,
      available: true,
      description: child.description,
      inputs: Object.fromEntries(
        Object.entries(child.inputs).map(([key, val]) => [
          key,
          { ...val, required: val.required && val.default === undefined },
        ]),
      ),
      outputs: Object.fromEntries(
        Object.entries(child.outputs).map(([key, val]) => [key, val.type]),
      ),
      inputDescriptions: Object.fromEntries(
        Object.entries(child.inputs).map(([key, val]) => [
          key,
          [
            val.description,
            val.default !== undefined ? "默认值 " + val.default : "",
          ]
            .filter(Boolean)
            .join(" · "),
        ]),
      ),
      outputDescriptions: Object.fromEntries(
        Object.entries(child.outputs).map(([key, val]) => [
          key,
          [val.description, val.required === false ? "可选" : "必需"].join(
            " · ",
          ),
        ]),
      ),
    };
  }
  const rows = computed(() => outline(flow.value));
  const row = (id: string) => rows.value.find((r) => r.step.id === id);
  const siblings = (id: string) => row(id)?.siblings ?? flow.value.steps;
  function scope(id: string, branch?: Branch) {
    const current = row(id);
    const end = current?.parent ?? current?.step;
    const root = end
      ? flow.value.steps.slice(0, flow.value.steps.indexOf(end))
      : flow.value.steps;
    return [
      ...root,
      ...(branch?.steps ??
        (current?.parent ? current.siblings.slice(0, current.index) : [])),
    ];
  }
  function move(id: string, offset: number) {
    const steps = siblings(id),
      i = steps.findIndex((s) => s.id === id);
    if (i < 0 || !steps[i + offset]) return;
    steps.splice(i + offset, 0, ...steps.splice(i, 1));
  }
  const ids = new Set([
    ...rows.value.map((r) => r.step.id),
    "input",
    "inputs",
    "outputs",
    "prev",
    "params",
    "loop",
    "runtime",
    "constructor",
    "prototype",
  ]);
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
  function mappingIssue(id: string, param: Parameter, m: Mapping) {
    if (m.kind === "literal" && !validLiteral(param, m.value))
      return { message: "请核对常量类型和范围" };
    if (
      m.kind === "ref" &&
      !sources(id, param.type).some(
        (o) =>
          o.path === canonicalPath(m.value) &&
          (!composite(param.type) || shapeMatches(param, o)),
      )
    )
      return {
        incomplete: !!flow.value.kind,
        message: "来源已失效，请选择匹配类型的输入或前序输出",
      };
    if (
      m.kind === "resource" &&
      !resources().some(
        (r) =>
          r.id === m.resourceId &&
          r.version === m.resourceVersion &&
          r.definition.content.type === param.type,
      )
    )
      return { message: "请核对资源及版本" };
  }
  function selectRegistered(step: MapStep, field: string, value: string) {
    if (step.kind === "action_ref" || !registeredFields(step.type).includes(field)) return;
    const op = operation(step.type);
    if (!op || !target(step)?.inputs[field]?.enum?.includes(value)) return;
    step.input_mapping[field] = { kind: "literal", value };
    initializeRegistered(step, op, flow.value);
  }
  function insert(
    index: number,
    kind: Step["kind"],
    type: string,
    replacing?: string,
    steps: Step[] = flow.value.steps,
  ) {
    if (steps !== flow.value.steps && (kind === "condition" || kind === "loop"))
      return;
    if (
      (kind === "loop" && flow.value.kind) ||
      (!replacing && rows.value.length >= 64) ||
      index < 0 ||
      index > steps.length
    )
      return;
    const previous = replacing ? steps[index] : undefined;
    if (replacing && previous?.id !== replacing) return;
    if (
      previous?.kind === kind &&
      !isLegacyStep(previous) &&
      (previous.kind === "condition" ||
        (previous.kind !== "action_ref" && previous.type === type))
    )
      return previous;
    const action = operation(type);
    const child = candidates.value.find((a) => a.id + ":" + a.version === type);
    if (kind === "action_ref" && (!flow.value.kind || !child?.version)) return;
    if (
      kind !== "condition" &&
      kind !== "action_ref" &&
      (!action?.available ||
        !matchesEntry(action.contract, flow.value) ||
        (action.firstOnly && (steps !== flow.value.steps || index !== 0)) ||
        (action.scope === "environment" &&
          action.environment !== flow.value.environment) ||
        (kind === "loop" && !retryable(action)))
    )
      return;
    const id =
      previous?.id ??
      fresh(
        kind === "condition" ? "check" : kind === "action_ref" ? "call" : type,
      );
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
        : kind === "action_ref"
          ? {
              id,
              kind,
              action_ref: { action_id: child!.id, version: child!.version! },
              input_mapping: {},
            }
          : kind === "loop"
            ? { id, kind, type, input_mapping: {}, loop: { repeat: 3 } }
            : { id, kind, type, input_mapping: {} };
    if (previous) {
      if (
        previous.kind === "operation" &&
        step.kind === "operation" &&
        !isLegacyStep(previous)
      ) {
        const before = operation(previous.type);
        for (const [field, mapping] of Object.entries(previous.input_mapping)) {
          const source = before?.inputs[field];
          const next = action?.inputs[field];
          if (
            source &&
            next &&
            compatible(next.type, source.type) &&
            !mappingIssue(id, next, mapping)
          )
            step.input_mapping[field] = mapping;
        }
        if (canRetry(step)) {
          if (previous.retry_count !== undefined)
            step.retry_count = previous.retry_count;
          if (previous.retry_interval_ms !== undefined)
            step.retry_interval_ms = previous.retry_interval_ms;
        }
      }
      for (const key of ["name", "description", "group"] as const)
        if (previous[key]) step[key] = previous[key];
      if (
        flow.value.kind ||
        (previous.kind !== "condition" && step.kind !== "condition")
      ) {
        for (const key of [
          "fail_fast",
          "pre_wait_ms",
          "pre_wait_min_ms",
          "pre_wait_max_ms",
          "post_wait_ms",
          "post_wait_min_ms",
          "post_wait_max_ms",
        ] as const)
          if (previous[key] !== undefined)
            Object.assign(step, { [key]: previous[key] });
      }
    }
    if (step.kind === "operation" && action?.inputs.by?.enum) {
      const by = step.input_mapping.by;
      const options = action.inputs.by.enum;
      setRecognitionMode(
        step,
        by?.kind === "literal" && options.includes(String(by.value))
          ? String(by.value)
          : options[0]!,
      );
    }
    if (step.kind === "operation" && action)
      initializeRegistered(step, action, flow.value);
    steps.splice(index, previous ? 1 : 0, step);
    if (step.kind === "action_ref" && child) {
      for (const [name, param] of Object.entries(child.definition.inputs)) {
        if (!param.required || param.default !== undefined) continue;
        const choices = sources(id, param.type).filter(
          (o) => !composite(param.type) || shapeMatches(param, o),
        );
        if (choices.length === 1)
          step.input_mapping[name] = { kind: "ref", value: choices[0]!.path };
      }
    }
    return steps[index];
  }
  function previewOperation(
    id: string,
    type: string,
  ): OperationImpact | undefined {
    const old = row(id)?.step;
    if (old?.kind !== "operation") return;
    // Validate the proposed graph without touching the editor's dirty state.
    const draft = shallowRef<Flow>({
      ...flow.value,
      steps: JSON.parse(JSON.stringify(flow.value.steps)),
    });
    const preview = useActionFlow(
      draft,
      operations,
      resources,
      compatibility,
      fragments,
    );
    const location = preview.row(id)!;
    const next = preview.insert(
      location.index,
      "operation",
      type,
      id,
      location.siblings,
    );
    if (next?.kind !== "operation") return;
    const invalid = preview.issues.value.filter(
      (issue) =>
        issue.id !== id &&
        !issues.value.some(
          (i) =>
            i.id === issue.id &&
            i.field === issue.field &&
            i.message === issue.message,
        ),
    );
    return {
      removed: Object.keys(old.input_mapping).filter(
        (key) => !Object.hasOwn(next.input_mapping, key),
      ),
      clearsRetry:
        (old.retry_count !== undefined ||
          old.retry_interval_ms !== undefined) &&
        next.retry_count === undefined &&
        next.retry_interval_ms === undefined,
      invalid: invalid.map(({ id, field }) => ({ id, field })),
    };
  }
  function canCopy(step: Step): boolean {
    if (step.kind === "condition")
      return sides.every(({ key }) => step.condition[key].steps?.every(canCopy) ?? true);
    return step.kind === "action_ref" || !retiredOperation(step.type);
  }
  function copy(id: string) {
    const steps = siblings(id);
    const index = steps.findIndex((s) => s.id === id);
    const original = steps[index];
    if (!original || index < 0 || rows.value.length >= 64 || !canCopy(original)) return;
    if (
      original.kind === "condition" &&
      rows.value.length +
        1 +
        sides.reduce(
          (n, { key }) => n + (original.condition[key].steps?.length ?? 0),
          0,
        ) >
        64
    )
      return;
    const step: Step = JSON.parse(JSON.stringify(original));
    step.id = fresh(id);
    if (step.kind === "condition") refreshBranchIds(step.condition, fresh);
    steps.splice(index + 1, 0, step);
    return steps[index + 1];
  }
  function remove(id: string) {
    const steps = siblings(id);
    const index = steps.findIndex((s) => s.id === id);
    if (index >= 0) steps.splice(index, 1);
  }
  const references = computed(() => {
    const rows: { id: string; field: string; source: string }[] = [];
    for (const { step: s } of outline(flow.value)) {
      if (s.kind === "condition") {
        for (const { key, name } of sides) {
          for (const [field, m] of Object.entries(
            s.condition[key].output_mapping ?? {},
          ))
            if (m.kind === "ref")
              rows.push({
                id: s.id,
                field: name + " · " + field,
                source: m.value,
              });
        }
        for (const { clause, field } of allClauses(s.condition)) {
          rows.push({ id: s.id, field, source: clause.source });
          if (
            typeof clause.expected === "object" &&
            clause.expected.kind === "ref"
          )
            rows.push({
              id: s.id,
              field: field.replace("条件", "期望值"),
              source: clause.expected.value,
            });
        }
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
  const upgradeBlock = computed(() => {
    if (flow.value.kind) return undefined;
    const blocker = upgradeBlocker(flow.value);
    if (blocker) return blocker;
    const old = references.value.find(
      (r) =>
        r.source.startsWith("$prev.") && upgradedPath(r.source) === r.source,
    );
    if (old)
      return (
        old.id + " 引用了旧版结果 " + old.source + "，请先改成新版可用的来源。"
      );
    return undefined;
  });
  function upgrade() {
    const current = flow.value;
    if (current.kind || upgradeBlock.value) return false;
    for (const step of current.steps) {
      if (step.kind === "condition") {
        for (const c of step.condition.clauses)
          c.source = upgradedPath(c.source);
      } else
        for (const m of Object.values(step.input_mapping))
          if (m.kind === "ref") m.value = upgradedPath(m.value);
    }
    for (const o of Object.values(current.outputs))
      o.source = upgradedPath(o.source);
    for (const input of Object.values(current.inputs))
      if (!input.description && input.label) input.description = input.label;
    current.kind = "action";
    return true;
  }
  function consumers(value: string) {
    return references.value
      .filter((r) => canonicalPath(r.source) === canonicalPath(value))
      .map(({ id, field }) => ({ id, field }));
  }
  function produced(s: Step) {
    const prefix = (flow.value.kind ? "$" : "$prev.") + s.id + ".";
    const fields: Record<string, string> =
      s.kind === "condition"
        ? flow.value.kind
          ? Object.fromEntries(
              Object.entries(s.condition.outputs ?? {}).map(([k, v]) => [
                k,
                v.type,
              ]),
            )
          : { condition_met: "boolean" }
        : (target(s)?.outputs ?? {});
    const declared =
      s.kind === "condition"
        ? s.condition.outputs
        : fragment(s)?.definition.outputs;
    return [
      ...(flow.value.kind
        ? [{ id: s.id, path: prefix + "successed", type: "boolean" }]
        : [
            { id: s.id, path: prefix + "success", type: "boolean" },
            { id: s.id, path: prefix + "status", type: "string" },
            { id: s.id, path: prefix + "duration_ms", type: "integer" },
          ]),
      ...Object.entries(fields).map(([key, type]) => ({
        id: s.id,
        path: prefix + "output." + key,
        ...structure(declared?.[key] ?? { type }),
        type,
      })),
      ...(s.kind === "loop"
        ? [{ id: s.id, path: prefix + "output.attempts", type: "integer" }]
        : []),
    ];
  }
  function sources(
    id: string,
    type?: string,
    branch?: Branch,
    optional = false,
  ) {
    const all: (Shape & { id: string; path: string })[] = Object.entries(
      flow.value.inputs,
    )
      .filter(
        ([, input]) =>
          optional || input.required || input.default !== undefined,
      )
      .map(([name, input]) => ({
        id: "inputs",
        path: "$input." + name,
        type: String(input.type),
        ...structure(input),
      }));
    const step = flow.value.steps.find((s) => s.id === id);
    if (step?.kind === "loop" && type) {
      all.push({ id, path: "$loop.index", type: "integer" });
      if ("for_each" in step.loop)
        all.push({ id, path: "$loop.item", type: "string" });
    }
    const skipped = new Set<string>();
    const path = scope(id, branch);
    const current = row(id);
    const owner = branch ? current?.step : current?.parent;
    const side =
      branch && owner?.kind === "condition"
        ? owner.condition.on_true === branch
          ? "on_true"
          : "on_false"
        : current?.side;
    const known = provenTrue(path, owner, side);
    function consumesTarget(step: Step): boolean {
      if (step.kind === "condition")
        return [step.condition.on_true, step.condition.on_false].some(
          (b) => b.action === "run" && b.steps?.some(consumesTarget),
        );
      return step.kind === "action_ref" || Boolean(step.input_mapping.match) ||
        Object.values(target(step)?.outputs ?? {}).includes("match");
    }
    for (const step of path) {
      if (skipped.has(step.id)) continue;
      if (flow.value.kind && type === "match" && consumesTarget(step))
        for (let i = all.length - 1; i >= 0; i--)
          if (all[i]?.type === "match") all.splice(i, 1);
      const outputs =
        step.kind === "condition"
          ? step.condition.outputs
          : fragment(step)?.definition.outputs;
      for (const result of produced(step)) {
        if (flow.value.kind && !optional && result.path.includes(".output.")) {
          if (
            step.fail_fast === false &&
            !known.has("$" + step.id + ".successed")
          )
            continue;
          if (outputs?.[result.path.split(".").at(-1)!]?.required === false)
            continue;
          if (step.kind === "operation") {
            const optional = operation(step.type)?.contract?.optionalOutputs;
            const conditional = optional
              ? optional.includes(result.path.split(".").at(-1)!)
              : ["cv_contain", "cv_text_contain"].includes(step.type) &&
                result.type === "match";
            if (
              conditional &&
              !(
                result.type === "match" &&
                known.has("$" + step.id + ".output.found")
              )
            )
              continue;
          }
        }
        all.push(result);
      }
      if (step.kind === "condition") {
        const branches = [step.condition.on_true, step.condition.on_false];
        for (const branch of branches)
          for (const target of branch.targets ?? []) skipped.add(target);
        if (
          id === "outputs" &&
          !optional &&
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
    for (const [i, step] of scope(id).entries()) {
      if (step.kind === "condition") continue;
      const op = target(step);
      if (!op?.available) continue;
      for (const [key, mapping] of Object.entries(step.input_mapping)) {
        const source = op.inputs[key];
        if (
          !source ||
          !compatible(param.type, source.type) ||
          (composite(param.type) && !shapeMatches(source, param))
        )
          continue;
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
      (step.kind === "operation" || step.kind === "loop") &&
      retryable(operation(step.type))
    );
  }
  const issues = computed(() => {
    const list: {
      id: string;
      field: string;
      message: string;
      incomplete?: boolean;
    }[] = [];
    if (flow.value.builtin && !flow.value.kind)
      list.push({
        id: "inputs",
        field: "动作格式",
        message: "请先升级为新版动作，再保存系统入口。",
      });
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
    if (flow.value.kind) {
      for (const id of ["inputs", "outputs"] as const) {
        for (const [field, param] of Object.entries(flow.value[id]))
          if (!param.description?.trim())
            list.push({
              id,
              field,
              message: "发布前请补充字段说明。",
              incomplete: true,
            });
      }
    }
    for (const [field, input] of Object.entries(flow.value.inputs)) {
      if (input.default !== undefined && !accepts(input, input.default))
        list.push({ id: "inputs", field, message: "默认值与输入类型不匹配" });
    }
    for (const { step: s } of outline(flow.value)) {
      list.push(...settingIssues(s, canRetry(s), !!flow.value.kind));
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
        const c = s.condition;
        for (const [field, out] of Object.entries(c.outputs ?? {}))
          if (!out.description?.trim())
            list.push({
              id: s.id,
              field,
              message: "发布前请补充汇合输出说明。",
              incomplete: true,
            });
        for (const { key, name } of sides) {
          const b = c[key];
          if (b.action === "run" && !b.steps?.length)
            list.push({
              id: s.id,
              field: name,
              message: "请添加分支步骤，或改为继续。",
              incomplete: true,
            });
          if (!["continue", "run"].includes(b.action)) continue;
          for (const [field, out] of Object.entries(c.outputs ?? {})) {
            const m = b.output_mapping?.[field];
            if (!m && out.required === false) continue;
            if (
              !m ||
              !(m.kind === "literal"
                ? accepts(out, m.value)
                : m.kind === "ref" &&
                  sources(s.id, out.type, b, out.required === false).some(
                    (o) =>
                      o.path === m.value &&
                      (!composite(out.type) || shapeMatches(out, o)),
                  ))
            )
              list.push({
                id: s.id,
                field: name + " · " + field,
                message: "请选择此分支可用的汇合值。",
                incomplete: true,
              });
          }
        }
        const problem = sampleIssue(flow.value.steps, s);
        if (problem) list.push({ id: s.id, field: "采样", message: problem });
        allClauses(s.condition).forEach(({ clause, field }) => {
          const source = sources(s.id).find(
            (o) => o.path === canonicalPath(clause.source),
          );
          if (
            !source ||
            !operators(source.type).includes(clause.operator) ||
            (["equals", "contains"].includes(clause.operator) &&
              (typeof clause.expected === "object"
                ? clause.expected.kind === "ref"
                  ? !sources(s.id, source.type).some(
                      (o) =>
                        typeof clause.expected === "object" &&
                        o.path === clause.expected.value &&
                        shapeMatches(source, o),
                    )
                  : !accepts(source, clause.expected.value)
                : !accepts(source, clause.expected)))
          )
            list.push({
              id: s.id,
              field,
              incomplete: !!flow.value.kind,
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
      if (s.kind === "action_ref" && !fragment(s)) {
        list.push({
          id: s.id,
          field: "子动作",
          message: "固定版本不可用，请检查使用权限、环境与版本。",
        });
        continue;
      }
      const op = target(s);
      if (!op?.available) {
        list.push({
          id: s.id,
          field: "操作",
          message: s.kind === "operation" && s.type === "prepare_handoff"
            ? "派发任务时已准备入口。请核对原映射和下游引用，删除此旧步骤后再保存。"
            : "操作不可用",
        });
        continue;
      }
      const fixedIssue = registeredIssue(s, op);
      if (fixedIssue) list.push({ id: s.id, ...fixedIssue });
      if (!matchesEntry(op.contract, flow.value))
        list.push({
          id: s.id,
          field: "操作",
          message: "当前动作入口不可使用此操作，请更换操作。",
          incomplete: true,
        });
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
      if (s.kind !== "action_ref" && s.type === "send_webhook") {
        const code = s.input_mapping.notification;
        if (
          code?.kind !== "literal" ||
          typeof code.value !== "string" ||
          !/^[a-z][a-z0-9_-]{0,47}$/.test(code.value) ||
          (s.kind === "loop" &&
            "item_param" in s.loop &&
            s.loop.item_param === "notification")
        )
          list.push({
            id: s.id,
            field: "notification",
            message:
              "请填写预先批准的通知代号。小写字母开头，限小写字母、数字、短横线和下划线，最多 48 位。",
          });
      }
      if (s.kind === "operation" && op.inputs.by) {
        const issue = recognitionIssue(s);
        if (issue) list.push({ id: s.id, ...issue });
      }
      const { key, count } = s.input_mapping;
      if (
        s.kind === "operation" &&
        s.type === "key_input" &&
        key?.kind === "literal" &&
        key.value === "enter" &&
        count &&
        (count.kind !== "literal" || count.value !== 1)
      )
        list.push({
          id: s.id,
          field: "count",
          message: "回车提交只允许一次，请留空或设为常量 1。",
        });
      for (const [field, param] of Object.entries(op.inputs)) {
        if (field === fixedIssue?.field) continue;
        if (
          s.kind === "loop" &&
          "for_each" in s.loop &&
          s.loop.item_param === field
        )
          continue;
        if (
          s.kind !== "action_ref" &&
          s.type === "send_webhook" &&
          field === "notification"
        )
          continue;
        const m = s.input_mapping[field];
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
        const problem = mappingIssue(s.id, param, m);
        if (problem) list.push({ id: s.id, field, ...problem });
        if (
          param.type === "match" &&
          m.kind === "ref" &&
          s.kind === "operation" &&
          ["click", "double_click", "right_click"].includes(s.type)
        ) {
          const prior = scope(s.id);
          const origin = prior.find(
            (item) =>
              m.value ===
              (flow.value.kind ? "$" : "$prev.") + item.id + ".output.match",
          );
          // A match is observed during the last locate iteration. Include
          // intervening waits, never the locate's own pre-wait or the click's post-wait.
          const between = origin ? prior.slice(prior.indexOf(origin) + 1) : [];
          const delay = between.reduce((ms, item) => {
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
      }
    }
    for (const [field, out] of Object.entries(flow.value.outputs))
      if (
        !sources("outputs", out.type, undefined, out.required === false).some(
          (o) =>
            o.path === canonicalPath(out.source) &&
            (!composite(out.type) || shapeMatches(out, o)),
        )
      )
        list.push({
          id: "outputs",
          field,
          incomplete: !!flow.value.kind,
          message: "请选择有效的输出来源",
        });
    return list;
  });
  return {
    rows,
    row,
    upgradeBlock,
    upgrade,
    candidates,
    fragment,
    target,
    selectRegistered,
    isLegacyStep,
    canRetry,
    reusableInputs,
    previewOperation,
    insert,
    canCopy,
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
    : composite(type ?? "")
      ? ["is_empty", "equals"]
      : type === "string"
        ? ["is_empty", "equals", "contains"]
        : ["is_zero", "equals"];
}
