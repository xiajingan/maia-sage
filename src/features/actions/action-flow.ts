import {
  accepts,
  composite,
  structure,
  shapeMatches,
  type Shape,
} from "../../ui/action-values";
import {
  outline,
  continues,
  returns,
  provenTrue,
  refreshBranchIds,
  sides,
  type Branch,
} from "./flow-branches";

import {
  fieldName,
  listedOperation,
  matchesEntry,
  retryable,
} from "./work-labels";

import { settingIssues } from "./step-settings";
import { computed, ref, type Ref } from "vue";
import type { ListWorkOperationsResponse } from "maia-mud-client";
import type { Asset, Definition } from "../../api/automation";
type AssetVersion = Pick<
  Asset,
  "id" | "version" | "editRevision" | "hasDraft" | "modifiedAt"
>;
export type Flow = Extract<Definition, { steps: unknown }>;
export type Action = AssetVersion & { definition: Flow };
export type Resource = AssetVersion & {
  definition: Extract<Definition, { content: unknown }>;
};
export type Operation = ListWorkOperationsResponse["items"][number];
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
export function useActionFlow(
  flow: Ref<Flow>,
  operations: () => Operation[],
  resources: () => Resource[],
  fragments: () => Action[] = () => [],
) {
  function operation(type: string) {
    const op = operations().find(
      (item) => item.id === type && listedOperation(item),
    );
    if (!op) return;
    const { kind, builtin } = flow.value;
    const controls: Record<string, string[]> = {
      bind: ["code", "relogin", "reauth", "home"],
      send: ["task", "chat", "sidebar_chat", "sidebar_app", "fill"],
      exit_preview: ["profile_control", "settings_control", "sign_out_control"],
      exit: ["sign_out_control", "confirm_sign_out_control"],
      bind_login: [],
      ordinary: [
        flow.value.environment === "windows" ? "editor" : "workbench_tab",
      ],
    };
    function select(key: string, allowed: (value: string) => boolean) {
      const field = op?.inputs[key];
      if (!field?.enum || !op) return op;
      return {
        ...op,
        inputs: {
          ...op.inputs,
          [key]: { ...field, enum: field.enum.filter(allowed) },
        },
      };
    }
    if (type === "select_window" && flow.value.environment !== "windows")
      return select("app_ref", (v) => v !== "editor");
    if (kind === "sub_action") return op;
    if (type === "uia_locate")
      return select("control", (v) =>
        controls[builtin ?? "ordinary"]!.includes(v),
      );
    if (type === "verify_value")
      return select(
        "source",
        (v) => v === (builtin === "bind" ? "binding_code" : "message"),
      );
    if (type === "click" && builtin)
      return select("gesture", (v) => v === "left");
    if (type === "key_input" && builtin !== "bind" && builtin !== "send")
      return select("key", (v) => v !== "enter");
    return op;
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
      return operation(step.type);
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
    return [...(current?.before ?? flow.value.steps), ...(branch?.steps ?? [])];
  }
  function readOnlyStep(s: Step, depth = 0): boolean {
    if (depth >= 8) return false;
    if (s.kind === "operation")
      return operation(s.type)?.risk === "read" && s.type !== "capture_region";
    if (s.kind === "action_ref")
      return (
        fragment(s)?.definition.steps.every((child) =>
          readOnlyStep(child, depth + 1),
        ) ?? false
      );
    return sides.every(
      ({ key }) =>
        s.condition[key].steps?.every((child) =>
          readOnlyStep(child, depth + 1),
        ) ?? true,
    );
  }
  function canReplay(id: string, target: string) {
    const start = flow.value.steps.findIndex((item) => item.id === target);
    const end = row(id)?.rootIndex;
    return (
      end !== undefined &&
      start >= 0 &&
      start < end &&
      flow.value.steps.slice(start, end + 1).every((item) => readOnlyStep(item))
    );
  }
  function destinations(id: string) {
    const current = row(id);
    return flow.value.steps
      .slice(0, current?.rootIndex ?? 0)
      .filter((s) => !(s.kind === "operation" && s.event));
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
  function mappingIssue(id: string, param: Parameter, m: Mapping) {
    if (param.enum && m.kind !== "literal")
      return { message: "请从当前可用选项中选择固定值。" };
    if (["image", "region"].includes(param.type) && m.kind !== "resource")
      return { message: "请选择固定版本资源" };
    if (m.kind === "literal" && !validLiteral(param, m.value))
      return { message: "请核对常量类型和范围" };
    if (
      m.kind === "ref" &&
      !sources(id, param.type, undefined, !param.required).some(
        (o) =>
          o.path === m.value &&
          (!composite(param.type) || shapeMatches(param, o)),
      )
    )
      return {
        incomplete: true,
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
  function insert(
    index: number,
    kind: Step["kind"],
    type: string,
    replacing?: string,
    steps: Step[] = flow.value.steps,
  ) {
    if (
      (!replacing && !continues(steps.slice(0, index))) ||
      (!replacing && rows.value.length >= 64) ||
      index < 0 ||
      index > steps.length
    )
      return;
    const previous = replacing ? steps[index] : undefined;
    if (replacing && previous?.id !== replacing) return;
    if (
      previous?.kind === kind &&
      (previous.kind === "condition" ||
        (previous.kind !== "action_ref" && previous.type === type))
    )
      return previous;
    const action = operation(type);
    const child = candidates.value.find((a) => a.id + ":" + a.version === type);
    if (kind === "action_ref" && !child?.version) return;
    if (
      kind !== "condition" &&
      kind !== "action_ref" &&
      (!action?.available ||
        !matchesEntry(action.contract, flow.value) ||
        (action.scope === "environment" &&
          action.environment !== flow.value.environment))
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
          : { id, kind, type, input_mapping: {} };
    if (previous) {
      if (previous.kind === "operation" && step.kind === "operation") {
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
      {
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
    if (step.kind === "operation" && action) {
      const events = eventOptions(step, flow.value);
      if (events.length === 1) step.event = events[0];
      for (const [key, input] of Object.entries(action.inputs)) {
        const options = input.enum;
        if (!options || step.input_mapping[key]) continue;
        const value =
          action.contract?.defaults[key] ??
          (options.length === 1 ? options[0] : undefined);
        if (typeof value === "string" && options.includes(value))
          step.input_mapping[key] = { kind: "literal", value };
      }
    }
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
    const draft = ref<Flow>({
      ...flow.value,
      steps: JSON.parse(JSON.stringify(flow.value.steps)),
    });
    const preview = useActionFlow(draft, operations, resources, fragments);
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
    return (
      continues([step]) &&
      rows.value.length + outline({ steps: [step] }).length <= 64
    );
  }
  function copy(id: string) {
    const steps = siblings(id);
    const index = steps.findIndex((s) => s.id === id);
    const original = steps[index];
    if (!original || !canCopy(original)) return;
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
        for (const [i, clause] of s.condition.clauses.entries()) {
          const field = "条件 " + (i + 1);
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
      }
    }
    for (const [field, m] of Object.entries(flow.value.output_mapping ?? {}))
      if (m.kind === "ref")
        rows.push({ id: "outputs", field, source: m.value });
    return rows;
  });
  function consumers(value: string) {
    return references.value
      .filter((r) => r.source === value)
      .map(({ id, field }) => ({ id, field }));
  }
  function produced(s: Step) {
    const prefix = "$" + s.id + ".";
    const fields =
      s.kind === "condition"
        ? { condition_met: "boolean" }
        : (target(s)?.outputs ?? {});
    const declared = fragment(s)?.definition.outputs;
    return [
      { id: s.id, path: prefix + "successed", type: "boolean" },
      ...Object.entries(fields).map(([key, type]) => ({
        id: s.id,
        path: prefix + "output." + key,
        ...structure(declared?.[key] ?? { type }),
        type,
      })),
    ];
  }
  function sources(
    id: string,
    type?: string,
    branch?: Branch,
    optional = false,
  ) {
    const current = row(id);
    const path = scope(id, branch);
    const guards = current?.guards.slice() ?? [];
    if (branch && current?.step.kind === "condition")
      guards.push({
        owner: current.step,
        side:
          branch === current.step.condition.on_true ? "on_true" : "on_false",
      });
    const known = provenTrue(path, guards);
    const all: (Shape & { id: string; path: string; nullable?: boolean })[] =
      [];
    for (const [name, input] of Object.entries(flow.value.inputs)) {
      const ref = "$input." + name;
      const nullable =
        !input.required && input.default === undefined && !known.has(ref);
      if (nullable && type && !optional) continue;
      all.push({
        id: "inputs",
        path: ref,
        type: String(input.type),
        ...structure(input),
        ...(nullable && { nullable: true }),
      });
    }
    function mutates(s: Step): boolean {
      if (s.kind === "condition")
        return sides.some(
          ({ key }) =>
            returns(s.condition[key]) && s.condition[key].steps?.some(mutates),
        );
      return !readOnlyStep(s);
    }
    for (const step of path) {
      if (step.kind === "operation" && step.event) continue;
      if (mutates(step))
        for (let i = all.length - 1; i >= 0; i--)
          if (["match", "frame", "control", "window"].includes(all[i]!.type))
            all.splice(i, 1);
      for (const result of produced(step)) {
        if (!result.path.includes(".output.")) {
          all.push(result);
          continue;
        }
        if (
          step.fail_fast === false &&
          !known.has("$" + step.id + ".successed")
        )
          continue;
        const key = result.path.split(".").at(-1)!;
        const nullable =
          step.kind === "operation"
            ? operation(step.type)?.contract?.optionalOutputs.includes(key)
            : step.kind === "action_ref" && result.type !== "boolean";
        const narrowed =
          known.has(result.path) ||
          (["match", "control"].includes(result.type) &&
            known.has("$" + step.id + ".output.found"));
        if (nullable && !narrowed) {
          if (!optional && type && result.type !== "match") continue;
          all.push({ ...result, nullable: true });
        } else all.push(result);
      }
    }
    return all.filter((s) => !type || compatible(type, s.type));
  }
  function reusableInputs(id: string, param: Parameter) {
    const items: { key: string; label: string; mapping: Mapping }[] = [];
    const options = sources(id, param.type, undefined, !param.required);
    for (const step of scope(id)) {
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
          const path = mapping.value;
          if (
            !options.some((o) => o.path === path) ||
            !sources(step.id, source.type, undefined, !source.required).some(
              (o) => o.path === path,
            )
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
            row(step.id)?.caption +
            " · " +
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
    if (step.kind === "action_ref")
      return fragment(step)?.definition.lookup_output === "count";
    return (
      step.kind === "operation" &&
      !step.input_mapping.frame &&
      retryable(operation(step.type))
    );
  }
  // Field declarations are shared. Each successful path owns its own mapping.
  const successExits = computed(() => {
    const result: { id: string; name: string; side?: string; branch?: Branch }[] = [];
    if (continues(flow.value.steps)) result.push({ id: "outputs", name: "主流程" });
    for (const { step, caption, reachable } of rows.value) {
      if (!reachable || step.kind !== "condition") continue;
      for (const { key, name } of sides) {
        const branch = step.condition[key];
        if (branch.action === "stop_success" && continues(branch.steps))
          result.push({ id: step.id, name: caption + " · " + name, side: name, branch });
      }
    }
    return result;
  });
  const defaults = computed(() => {
    const result: string[] = [];
    for (const { name, branch } of successExits.value) {
      const mapping = (branch ?? flow.value).output_mapping;
      for (const [key, output] of Object.entries(flow.value.outputs))
        if (!mapping?.[key])
          result.push(name + " · " + key + " = " + (output.type === "boolean" ? "false" : "null"));
    }
    return result;
  });
  const issues = computed(() => {
    const list: {
      id: string;
      field: string;
      message: string;
      incomplete?: boolean;
    }[] = [];
    function checkExit(
      id: string,
      mapping: Flow["output_mapping"],
      branch?: Branch,
      prefix = "",
    ) {
      if (flow.value.lookup_output) {
        const count = mapping?.count;
        const origin =
          count?.kind === "ref"
            ? row(count.value.slice(1).split(".")[0]!)?.step
            : undefined;
        if (!(
          (count?.kind === "literal" && count.value === 0) ||
          (count?.kind === "ref" &&
            count.value.endsWith(".output.count") &&
            origin &&
            (origin.kind === "action_ref"
              ? fragment(origin)?.definition.lookup_output === "count"
              : origin.kind === "operation" &&
                operation(origin.type)?.outputs.found === "boolean"))
        ))
          list.push({
            id,
            field: prefix + "count",
            message: "查找结果须为定位步骤的匹配数或常量 0",
            incomplete: true,
          });
      }
      for (const [field, m] of Object.entries(mapping ?? {})) {
        const out = flow.value.outputs[field];
        if (
          !out ||
          (m.kind === "literal"
            ? !accepts(out, m.value)
            : m.kind !== "ref" ||
              !sources(id, out.type, branch, true).some(
                (o) =>
                  o.path === m.value &&
                  (!composite(out.type) || shapeMatches(out, o)),
              ))
        )
          list.push({
            id,
            field: prefix + field,
            message: "请选择本出口可用的返回值",
            incomplete: true,
          });
      }
    }
    if (continues(flow.value.steps))
      checkExit("outputs", flow.value.output_mapping);
    else if (flow.value.output_mapping)
      list.push({
        id: "outputs",
        field: "主流程",
        message: "主流程出口不可达，请移除该出口赋值。",
        incomplete: true,
      });
    if (
      flow.value.kind !== "sub_action" &&
      Object.values(flow.value.outputs).some((o) => o.type === "match")
    )
      list.push({
        id: "outputs",
        field: "动作输出",
        message: "只有同步子动作可返回临时目标",
      });
    if (
      flow.value.lookup_output &&
      (flow.value.kind !== "sub_action" ||
        flow.value.outputs.count?.type !== "integer")
    )
      list.push({
        id: "outputs",
        field: "查找结果",
        message: "只读定位子动作须声明整数 count",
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
    {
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
    for (const { step: s, reachable, guards } of rows.value) {
      if (
        flow.value.lookup_output &&
        s.kind !== "condition" &&
        !readOnlyStep(s)
      )
        list.push({
          id: s.id,
          field: "查找结果",
          message: "可重试的定位子动作只允许只读步骤",
          incomplete: true,
        });
      if (!reachable)
        list.push({
          id: s.id,
          field: "步骤",
          message: "之前的分支均已结束或回跳，此步骤无法到达",
          incomplete: true,
        });
      if (guards.length >= 8 || rows.value.length > 64)
        list.push({
          id: s.id,
          field: "步骤",
          message: "最多 8 层、64 个步骤",
          incomplete: true,
        });
      list.push(...settingIssues(s, canRetry(s)));
      if (s.kind === "condition") {
        for (const { key, name } of sides) {
          const b = s.condition[key];
          if (!continues(b.steps) && b.action !== "continue")
            list.push({
              id: s.id,
              field: name,
              message: "内部判断已终止，请移除多余的分支去向",
              incomplete: true,
            });
          if (b.action === "stop_success")
            checkExit(s.id, b.output_mapping, b, name + " · ");
          if (
            b.action === "jump" &&
            (!destinations(s.id).some((d) => d.id === b.target) ||
              !Number.isInteger(b.limit) ||
              b.limit! < 1 ||
              b.limit! > 10)
          )
            list.push({
              id: s.id,
              field: name,
              message: "请选择外层判断之前的主流程步骤，回跳次数为 1 至 10 次",
              incomplete: true,
            });
          else if (
            b.action === "jump" &&
            b.target &&
            !canReplay(s.id, b.target)
          )
            list.push({
              id: s.id,
              field: name,
              message: "回跳区间包含不可重复执行的操作，请仅重试只读步骤",
              incomplete: true,
            });
        }
        const options = sources(s.id);
        for (const [i, clause] of s.condition.clauses.entries()) {
          const source = options.find((o) => o.path === clause.source);
          const v = clause.expected;
          const valid =
            source &&
            operators(source.type, source.nullable).includes(clause.operator) &&
            (binary(clause.operator)
              ? typeof v === "object" && v.kind === "ref"
                ? options.some(
                    (o) => o.path === v.value && comparable(source, o),
                  )
                : accepts(
                    numeric(source.type) ? { type: "number" } : source,
                    typeof v === "object" ? v.value : v,
                  )
              : v === undefined);
          if (!valid)
            list.push({
              id: s.id,
              field: "条件 " + (i + 1),
              message: "请核对条件来源、比较方式与期望值",
              incomplete: true,
            });
        }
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
      if (s.kind === "operation") {
        const choices = eventOptions(s, flow.value);
        if (
          (choices.length || s.event) &&
          !choices.some((item) => item === s.event)
        )
          list.push({
            id: s.id,
            field: "event",
            message: "请选择当前窗口操作允许的登录触发事件",
            incomplete: true,
          });
      }
      const op = target(s);
      if (!op?.available) {
        list.push({
          id: s.id,
          field: "操作",
          message: "操作不可用",
        });
        continue;
      }
      for (const field of Object.keys(s.input_mapping))
        if (!Object.hasOwn(op.inputs, field))
          list.push({ id: s.id, field, message: "当前操作不允许此参数" });
      if (!matchesEntry(op.contract, flow.value))
        list.push({
          id: s.id,
          field: "操作",
          message: "当前动作入口不可使用此操作，请更换操作。",
          incomplete: true,
        });
      if (s.kind !== "action_ref" && s.type === "send_webhook") {
        const code = s.input_mapping.notification;
        if (
          code?.kind !== "literal" ||
          typeof code.value !== "string" ||
          !/^[a-z][a-z0-9_-]{0,47}$/.test(code.value)
        )
          list.push({
            id: s.id,
            field: "notification",
            message:
              "请填写预先批准的通知代号。小写字母开头，限小写字母、数字、短横线和下划线，最多 48 位。",
          });
      }
      for (const [field, param] of Object.entries(op.inputs)) {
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
          s.type === "click"
        ) {
          const prior = scope(s.id);
          const origin = prior.find((item) =>
            m.value.startsWith("$" + item.id + ".output."),
          );
          // A match is observed during the last locate iteration. Include
          // intervening waits, never the locate's own pre-wait or the click's post-wait.
          const between = origin ? prior.slice(prior.indexOf(origin) + 1) : [];
          const delay = between.reduce((ms, item) => {
            return (
              ms +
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
      }
    }
    return list;
  });
  return {
    rows,
    row,
    defaults,
    successExits,
    destinations,
    candidates,
    fragment,
    target,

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
const numeric = (type: string) => type === "integer" || type === "number";
export function comparable(a: Shape, b: Shape) {
  return (numeric(a.type) && numeric(b.type)) || shapeMatches(a, b);
}
export function binary(op: string) {
  return !op.startsWith("is_");
}
export function operators(type?: string, nullable = false) {
  const empty = ["is_empty", "is_not_empty"];
  const equal = ["equals", "not_equals"];
  if (nullable && type === "boolean")
    return [...empty, "is_true", "is_false", ...equal];
  if (nullable && type && numeric(type))
    return [...empty, "is_zero", ...equal, "gt", "gte", "lt", "lte"];
  if (type === "boolean") return ["is_true", "is_false", ...equal];
  if (type === "string")
    return [...empty, ...equal, "contains", "not_contains"];
  if (composite(type ?? "")) return [...empty, ...equal];
  if (type && numeric(type))
    return ["is_zero", ...equal, "gt", "gte", "lt", "lte"];
  return empty;
}

export function eventOptions(
  s: Step,
  flow: Flow,
): NonNullable<Extract<Step, { kind: "operation" }>["event"]>[] {
  if (s.kind !== "operation" || flow.builtin !== "bind_login") return [];
  switch (s.type) {
    case "launch_app":
      return ["absent", "expired"];
    case "activate_window":
      return ["background", "scan", "existing"];
    case "close_window":
    case "read_window":
      return ["expired"];
    default:
      return [];
  }
}
