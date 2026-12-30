import { followupOperations } from "../src/features/automation/template-bindings";
import { operationGroups } from "../src/features/actions/work-labels";
import { expect, test } from "vitest";
import { ref, h } from "vue";
import { renderToString } from "vue/server-renderer";
import ActionFlowEditor from "../src/features/actions/ActionFlowEditor.vue";
import {
  operators,
  useActionFlow,
  type Action,
  type Flow,
  type Operation,
  type Step,
} from "../src/features/actions/action-flow";
import { setExit, type Branch } from "../src/features/actions/flow-branches";

const locate: Operation = {
  id: "cv_locate",
  name: "图像定位",
  scope: "common",
  available: true,
  risk: "read",
  evidence: "template",
  retry: "read_only",
  environments: ["wecom", "windows"],
  contract: {
    revision: 2,
    scenario: "定位并操作已授权的应用",
    entryPoints: ["ordinary", "bind", "send"],
    preconditions: ["窗口可见"],
    effects: ["只读"],
    postconditions: ["唯一命中返回 1"],
    failures: ["截图失败"],
    optionalOutputs: ["target", "score"],
    defaults: {},
    minimumClient: "0.3.75",
    example: "图像定位",
    counterexample: "不能执行点击",
    lifetime: "3 秒",
    retryable: true,
  },
  inputs: { frame: { type: "frame", required: false } },
  outputs: {
    target: "match",
    found: "boolean",
    count: "integer",
    score: "number",
  },
};
const click: Operation = {
  ...locate,
  id: "click",
  name: "点击",
  risk: "input",
  retry: "never",
  outputs: { clicked: "boolean" },
  inputs: {
    target: { type: "match", required: true },
    gesture: {
      type: "string",
      required: false,
      enum: ["left", "right", "double"],
    },
  },
  contract: {
    ...locate.contract,
    defaults: { gesture: "left" },
    optionalOutputs: [],
    retryable: false,
  },
};
const ops: Operation[] = [
  locate,
  click,
  {
    ...locate,
    id: "screenshot",
    name: "截图",
    inputs: {},
    outputs: { frame: "frame" },
  },
  {
    ...locate,
    id: "key_input",
    name: "按键",
    inputs: {
      key: { type: "string", required: true, enum: ["enter", "left"] },
    },
    outputs: {},
  },
];
function find(id: string): Step {
  return { id, kind: "operation", type: locate.id, input_mapping: {} };
}
function gate(
  id: string,
  source: string,
  yes: Branch,
  no: Branch,
): Extract<Step, { kind: "condition" }> {
  return {
    id,
    kind: "condition",
    condition: {
      logic: "and",
      clauses: [{ source, operator: "is_true" }],
      on_true: yes,
      on_false: no,
    },
  };
}
function draft(steps: Step[], fragments: Action[] = []) {
  const flow = ref<Flow>({
    name: "定位",
    environment: "wecom",
    kind: "action",
    inputs: {},
    outputs: {},
    steps,
  });
  const editor = useActionFlow(
    flow,
    () => ops,
    () => [],
    () => fragments,
  );
  const render = (initialNode: string) =>
    renderToString(
      h(ActionFlowEditor, {
        initialNode,
        modelValue: flow.value,
        operations: ops,
        resources: [],
        fragments,
      }),
    );
  return { flow, editor, render };
}
test("双出口结束后仍展示唯一输出定义，集中配置且仅提供对应分支的来源", async () => {
  const branch = (id: string): Branch => ({
    action: "stop_success",
    steps: [find(id)],
    output_mapping: {
      count: { kind: "ref", value: "$" + id + ".output.count" },
    },
  });
  const { flow, editor, render } = draft([
    find("first"),
    gate("gate", "$first.output.found", branch("left"), branch("right")),
  ]);
  flow.value.outputs = { count: { type: "integer", description: "匹配数" } };
  expect(editor.successExits.value.map((e) => e.name)).toEqual([
    "第 2 步 · 是",
    "第 2 步 · 否",
  ]);
  expect(editor.issues.value).toEqual([]);
  const html = await render("outputs");
  expect(html.match(/data-node="outputs"/g)).toHaveLength(1);
  expect(html).toMatch(/输入定义[\s\S]*成功结束[\s\S]*成功结束[\s\S]*输出定义/);
  expect(html).not.toContain("主流程 · count");
  const [yes, no] = html
    .split('data-field="第 2 步 · 是 · count"')[1]!
    .split('data-field="第 2 步 · 否 · count"');
  expect(yes).toContain("$left.output.count");
  expect(yes).not.toContain("$right.output.count");
  expect(no).toContain("$right.output.count");
  expect(no).not.toContain("$left.output.count");
  const gateStep = flow.value.steps[1]!;
  if (gateStep.kind !== "condition") throw Error();
  gateStep.condition.on_false = { action: "stop_failure" };
  expect(editor.successExits.value.map((e) => e.name)).toEqual([
    "第 2 步 · 是",
  ]);
  expect(await render("outputs")).not.toContain("第 2 步 · 否 · count");
});
test("两侧连续编号，递归复制改写本地引用，分支外只可读取判断本身", async () => {
  const nested = gate(
    "inner",
    "$local.output.found",
    {
      action: "stop_success",
      steps: [find("last")],
      output_mapping: { count: { kind: "ref", value: "$last.output.count" } },
    },
    { action: "continue" },
  );
  const top = gate(
    "outer",
    "$first.output.found",
    { action: "continue", steps: [find("local"), nested] },
    { action: "continue", steps: [find("other")] },
  );
  const { flow, editor, render } = draft([find("first"), top, find("after")]);
  flow.value.outputs = {
    count: { type: "integer", description: "匹配数" },
    flag: { type: "boolean", description: "是否找到" },
  };
  expect(editor.rows.value.map((row) => row.number)).toEqual([
    "1",
    "2",
    "2.1",
    "2.2",
    "2.2.1",
    "2.3",
    "3",
  ]);
  const paths = (id: string) => editor.sources(id).map((x) => x.path);
  expect(paths("last")).toContain("$first.output.count");
  expect(paths("last")).toContain("$local.output.count");
  expect(paths("other")).not.toContain("$local.output.count");
  expect(paths("after")).not.toContain("$local.output.found");
  expect(paths("after")).toContain("$outer.output.condition_met");
  expect(editor.defaults.value).toEqual([
    "主流程 · count = null",
    "主流程 · flag = false",
    "第 2.2 步 · 是 · flag = false",
  ]);
  const html = await render("inner");
  expect(html).toContain("2.2.1");
  expect(html).toContain("前往输出定义与赋值");
  expect(html).not.toMatch(/汇合|采样|循环|跳过指定/);
  const copy = editor.copy("outer");
  if (copy?.kind !== "condition") throw Error();
  const [local, inner] = copy.condition.on_true.steps!;
  if (inner?.kind !== "condition") throw Error();
  expect(inner.condition.clauses[0]?.source).toBe(
    "$" + local!.id + ".output.found",
  );
  const branch = inner.condition.on_true;
  expect(branch.output_mapping?.count).toEqual({
    kind: "ref",
    value: "$" + branch.steps![0]!.id + ".output.count",
  });
  expect(editor.issues.value).toEqual([]);
  editor.move("inner", -1);
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: "inner", field: "条件 1" }),
  );
  editor.remove("local");
  const next = editor.insert(
    0,
    "operation",
    "cv_locate",
    undefined,
    editor.row("inner")!.siblings,
  );
  expect(next?.id).not.toBe("local");
  expect(nested.condition.clauses[0]?.source).toBe("$local.output.found");
});
test("分支去向保留本分支步骤，回跳只限外层之前的主线，禁用不可达追加", async () => {
  const inner = gate(
    "inner",
    "$local.output.found",
    { action: "continue", steps: [find("last")] },
    { action: "stop_failure" },
  );
  const top = gate(
    "outer",
    "$first.output.found",
    { action: "continue", steps: [find("local"), inner] },
    { action: "stop_success" },
  );
  const { editor, render, flow } = draft([find("first"), top]);
  const step = editor.row("inner")!.step;
  if (step.kind !== "condition") throw Error();
  const b = step.condition.on_true;
  expect(editor.destinations("inner").map((s) => s.id)).toEqual(["first"]);
  setExit(b, "jump", "first");
  expect(b.limit).toBe(1);
  expect(b.steps?.[0]?.id).toBe("last");
  expect(editor.insert(2, "operation", "cv_locate")).toBeUndefined();
  expect(editor.issues.value).toEqual([]);
  expect(await render("inner")).toContain("回到第 1 步");
  b.limit = 11;
  expect(editor.issues.value[0]?.message).toContain("1 至 10");
  b.limit = 1;
  b.target = "local";
  expect(editor.issues.value[0]?.message).toContain("主流程");
  b.target = "first";
  flow.value.steps.splice(1, 0, {
    kind: "operation",
    id: "write",
    type: "click",
    input_mapping: { target: { kind: "ref", value: "$first.output.target" } },
  });
  expect(editor.issues.value.some((i) => i.message.includes("不可重复"))).toBe(
    true,
  );
  setExit(b, "continue");
  expect(b.target).toBeUndefined();
  expect(b.limit).toBeUndefined();
  expect(editor.insert(3, "operation", "cv_locate")).toBeDefined();
});
test("同帧结果共存，固定截图不能重试，点击固定手势不显示来源，可空目标按路径收窄", async () => {
  const { editor, render, flow } = draft([
    { kind: "operation", id: "capture", type: "screenshot", input_mapping: {} },
    find("one"),
    find("two"),
  ]);
  const one = editor.row("one")!.step;
  if (one.kind !== "operation") throw Error();
  expect(editor.canRetry(one)).toBe(true);
  one.input_mapping.frame = { kind: "ref", value: "$capture.output.frame" };
  one.retry_count = 1;
  expect(editor.canRetry(one)).toBe(false);
  expect(editor.issues.value[0]?.message).toContain("不允许重试");
  delete one.retry_count;
  expect(await render("one")).toContain("使用已有截图");
  const press = editor.insert(3, "operation", "click")!;
  if (press.kind !== "operation") throw Error();
  expect(press.input_mapping.gesture).toEqual({
    kind: "literal",
    value: "left",
  });
  press.input_mapping.target = { kind: "ref", value: "$one.output.target" };
  expect(editor.sources(press.id, "match").map((x) => x.id)).toEqual([
    "one",
    "two",
  ]);
  const html = await render(press.id);
  expect(html).toContain("未找到将失败");
  expect(html).toContain("左键单击");
  expect(html).not.toContain("点击方式来源");
  expect(editor.sources("outputs", "match")).toHaveLength(0);
  flow.value.steps.splice(
    3,
    0,
    gate(
      "check",
      "$one.output.found",
      { action: "continue" },
      { action: "stop_failure" },
    ),
  );
  expect(await render(press.id)).not.toContain("未找到将失败");
  expect(editor.issues.value).toEqual([]);
  flow.value.builtin = "send";
  expect(editor.target(press)?.inputs.gesture?.enum).toEqual(["left"]);
  press.input_mapping.gesture = { kind: "ref", value: "$input.gesture" };
  expect(editor.issues.value[0]?.field).toBe("gesture");
});
test("只有声明匹配数的只读子动作可设置重试，整数零不会隐含重试", () => {
  const child: Action = {
    id: "52",
    published: true,
    editRevision: 0,
    hasDraft: false,
    modifiedAt: "",
    definition: {
      kind: "sub_action",
      name: "查找",
      environment: "wecom",
      steps: [find("lookup")],
      inputs: {},
      outputs: { count: { type: "integer", description: "找到的数量" } },
      output_mapping: { count: { kind: "ref", value: "$lookup.output.count" } },
    },
  };
  const { editor } = draft([], [child]);
  const call = editor.insert(0, "action_ref", "52")!;
  if (call.kind !== "action_ref") throw Error();
  call.retry_count = 3;
  call.retry_interval_ms = 800;
  expect(editor.canRetry(call)).toBe(false);
  child.definition.lookup_output = "count";
  expect(editor.canRetry(call)).toBe(true);
  expect(editor.issues.value).toEqual([]);
});
test("运算符区分数值、布尔、文本、集合与临时目标，比较值不隐式转为数字", () => {
  expect(operators("match")).toEqual(["is_empty", "is_not_empty"]);
  expect(operators("boolean")).toEqual([
    "is_true",
    "is_false",
    "equals",
    "not_equals",
  ]);
  expect(operators("string")).toContain("not_contains");
  expect(operators("array")).not.toContain("contains");
  expect(operators("integer")).toEqual([
    "is_zero",
    "equals",
    "not_equals",
    "gt",
    "gte",
    "lt",
    "lte",
  ]);
  const { editor, flow } = draft([
    find("find"),
    gate(
      "check",
      "$find.output.count",
      { action: "continue" },
      { action: "stop_failure" },
    ),
  ]);
  const step = editor.row("check")!.step;
  if (step.kind !== "condition") throw Error();
  const clause = step.condition.clauses[0]!;
  clause.operator = "gte";
  clause.expected = 0.25;
  expect(editor.issues.value).toEqual([]);
  clause.expected = "0";
  expect(editor.issues.value[0]?.field).toBe("条件 1");
  flow.value.inputs.min = {
    type: "number",
    required: true,
    description: "下限",
  };
  clause.expected = { kind: "ref", value: "$input.min" };
  expect(editor.issues.value).toEqual([]);
  clause.operator = "is_zero";
  expect(editor.issues.value[0]?.field).toBe("条件 1");
  delete clause.expected;
  expect(editor.issues.value).toEqual([]);
  expect(editor.operation("key_input")?.inputs.key?.enum).toEqual(["left"]);
});

test("通用的打开应用仍按授权环境与适用入口筛选", async () => {
  const { flow, render } = draft([find("open_app")]);
  const opener = {
    ...locate,
    id: "launch_app",
    environments: ["wecom"] as ("wecom" | "windows")[],
    contract: { ...locate.contract, entryPoints: ["ordinary" as const] },
  };
  const ids = () =>
    operationGroups([opener], flow.value).flatMap((g) =>
      g.items.map((o) => o.id),
    );
  expect(ids()).toEqual(["launch_app"]);
  expect(await render("open_app")).not.toContain("登录触发事件");
  flow.value.builtin = "bind";
  expect(ids()).toEqual([]);
  delete flow.value.builtin;
  flow.value.environment = "windows";
  expect(ids()).toEqual([]);
});

// TC-SAGE-017
test("自动跟进只允许终端能执行的操作及左键单击，其他目录保持原样",()=>{
 const narrowed=followupOperations(ops);
 const {flow}=draft([]);
 expect(operationGroups(narrowed,flow.value).flatMap(g=>g.items.map(item=>item.id))).toEqual(["cv_locate","click"]);
 expect(narrowed.find(op=>op.id==="click")?.inputs.gesture?.enum).toEqual(["left"]);
 expect(click.inputs.gesture?.enum).toEqual(["left","right","double"]);
});
