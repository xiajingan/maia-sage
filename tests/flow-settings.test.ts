import { test, expect } from "vitest";
import { ref, h } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  type Flow,
  type MapStep,
  type Operation,
  type Resource,
  useActionFlow,
} from "../src/features/actions/action-flow";
import {
  changeWait,
  directions,
  settingIssues,
  timingSummary,
} from "../src/features/actions/step-settings";
import { moveDependencies } from "../src/features/actions/work-move";
import FlowMappings from "../src/features/actions/FlowMappings.vue";
import ActionFlowEditor from "../src/features/actions/ActionFlowEditor.vue";

const read: Operation = {
  id: "ocr_locate",
  name: "文字定位",
  scope: "common",
  available: true,
  risk: "read",
  retry: "read_only",
  evidence: "template",
  environments: ["wecom","windows"],
  contract: {
    revision: 2, scenario:"定位并操作已授权的应用",
    example: "文字定位",
    counterexample: "点击文字",
    lifetime: "三秒",
    entryPoints: ["ordinary", "bind", "send"],
    preconditions: ["区域可见"],
    effects: ["只读取当前窗口"],
    postconditions: ["返回是否匹配"],
    failures: ["文字识别不可用"],
    optionalOutputs: [],
    defaults: { confidence: 0.9 },
    minimumClient: "0.3.24",
    retryable: true,
  },
  inputs: {
    expect: { type: "string", required: true },
    confidence: { type: "number", required: false, minimum: 0, maximum: 1 },
  },
  inputDescriptions: { expect: "待比对文字" },
  outputs: { verified: "boolean" },
};
function inspection() {
  const flow = ref<Flow>({
    name: "检查",
    kind: "action",
    environment: "wecom",
    inputs: {
      query: { description: "查询", type: "string", required: true },
      words: { description: "文字", type: "string", required: true },
      enabled: {
        description: "启用",
        type: "boolean",
        required: false,
        default: false,
      },
    },
    steps: [
      {
        id: "verify",
        kind: "operation",
        type: read.id,
        input_mapping: {
          expect: { kind: "ref", value: "$input.query" },
          confidence: { kind: "literal", value: 0.8 },
        },
      },
      {
        id: "list",
        kind: "operation",
        type: read.id,
        input_mapping: {
          expect: { kind: "literal", value: "示例" },
        },
      },
      {
        id: "check",
        kind: "condition",
        condition: {
          logic: "and",
          clauses: [{ source: "$input.enabled", operator: "is_true" }],
          on_true: { action: "continue" },
          on_false: { action: "stop_failure" },
        },
      },
    ],
    outputs: { value: { type: "string", description: "查询" } },
    output_mapping: { value: { kind: "ref", value: "$input.query" } },
  });
  const editor = useActionFlow(
    flow,
    () => [read],
    () => [],
  );
  const first = flow.value.steps[0]!;
  const each = flow.value.steps[1]!;
  if (first.kind !== "operation" || each.kind !== "operation") throw Error();
  return { flow, editor, first, each };
}

test("动作输入贯穿操作、判断与输出，回填保留原路径且不重复列出", async () => {
  const { editor, first, flow } = inspection();
  expect(editor.issues.value).toEqual([]);
  expect(editor.consumers("$input.query")).toEqual([
    { id: "verify", field: "expect" },
    { id: "outputs", field: "value" },
  ]);
  const html = await renderToString(
    h(FlowMappings, {
      modelValue: first,
      op: read,
      resources: [],
      sources: editor.sources,
    }),
  );
  expect(html).toContain("$input.query");
  expect(html).toContain("管理动作输入");
  expect(html).not.toContain("只列出类型匹配");
  expect(html).toContain("待比对文字");
  expect(html).not.toContain("来源不可用");
  delete flow.value.inputs.enabled!.default;
  expect(editor.issues.value).toEqual([]);
  expect(
    editor.sources("check").find((s) => s.path === "$input.enabled")?.nullable,
  ).toBe(true);
  expect(editor.sources("check", "boolean")).not.toContainEqual(
    expect.objectContaining({ path: "$input.enabled" }),
  );
  const test = flow.value.steps[2]!;
  if (test.kind !== "condition") throw new Error();
  test.condition.clauses[0]!.operator = "is_not_empty";
  expect(
    editor.sources("check", "boolean", test.condition.on_true),
  ).toContainEqual(expect.objectContaining({ path: "$input.enabled" }));
  expect(
    editor.sources("check", "boolean", test.condition.on_false),
  ).not.toContainEqual(expect.objectContaining({ path: "$input.enabled" }));
});

test("子动作 Payload 即使尚未映射也展开显示必填与可选字段", async () => {
  const { editor, first } = inspection();
  const html = await renderToString(
    h(FlowMappings, {
      modelValue: first,
      op: {
        ...read,
        inputs: {
          payload: {
            type: "object",
            required: true,
            fields: {
              recipient: {
                type: "string",
                description: "收件人",
                required: true,
              },
              memo: { type: "string", description: "附言", required: false },
            },
          },
        },
      },
      resources: [],
      sources: editor.sources,
    }),
  );
  expect(html).toMatch(/<details open><summary>Payload 结构/);
  expect(html).toMatch(/recipient.*必填.*收件人.*memo.*可选.*附言/);
});

test("复用仅复制有效的兼容前序输入，不能引用失效源或违反目标范围", () => {
  const { editor, flow } = inspection();
  const names = () =>
    editor.reusableInputs("check", read.inputs.expect!).map((x) => x.key);
  expect(names()).toEqual(["copy:verify:expect", "copy:list:expect"]);
  expect(
    editor.reusableInputs("check", read.inputs.confidence!).map((x) => x.key),
  ).toEqual(["copy:verify:confidence"]);
  expect(
    editor.reusableInputs("check", {
      ...read.inputs.confidence!,
      maximum: 0.7,
    }),
  ).toEqual([]);
  delete flow.value.inputs.query;
  expect(names()).toEqual(["copy:list:expect"]);
});

test("切换操作只保留同名兼容映射、通用设置和获准的重试", () => {
  const { flow, first } = inspection();
  Object.assign(first, {
    name: "检查窗口",
    pre_wait_ms: 200,
    post_wait_min_ms: 50,
    post_wait_max_ms: 90,
    retry_count: 2,
    retry_interval_ms: 300,
  });
  const next: Operation = {
    ...read,
    id: "ocr_find",
    inputs: {
      expect: read.inputs.expect!,
      confidence: { ...read.inputs.confidence!, minimum: 0.9 },
      region: { type: "region", required: true },
    },
    outputs: { found: "boolean" },
  };
  const editor = useActionFlow(
    flow,
    () => [
      read,
      next,
      {
        ...next,
        id: "write",
        retry: "never",
        inputs: { expect: { type: "boolean", required: true } },
      },
    ],
    () => [],
  );
  expect(editor.insert(0, "operation", next.id, "verify")).toEqual({
    ...first,
    type: next.id,
    input_mapping: { expect: { kind: "ref", value: "$input.query" } },
  });
  expect(editor.issues.value).toEqual([
    expect.objectContaining({
      id: "verify",
      field: "region",
      incomplete: true,
    }),
  ]);
  const write = editor.insert(0, "operation", "write", "verify");
  expect(write).toMatchObject({
    id: "verify",
    name: "检查窗口",
    pre_wait_ms: 200,
    input_mapping: {},
  });
  expect(write).not.toHaveProperty("input_mapping.expect");
  expect(write).not.toHaveProperty("retry_count");
  expect(write).not.toHaveProperty("retry_interval_ms");
});

test("固定和随机等待切换时移除旧字段，零和上限有效，禁止区间冲突及缺失", () => {
  const { each, editor } = inspection();
  each.pre_wait_ms = 0;
  each.post_wait_ms = 10000;
  changeWait(each, directions[0], "random");
  expect(each).not.toHaveProperty("pre_wait_ms");
  expect(each.pre_wait_min_ms).toBe(0);
  expect(each.pre_wait_max_ms).toBe(0);
  expect(editor.issues.value).toEqual([]);
  each.pre_wait_ms = 200;
  expect(editor.issues.value.map((i) => i.field)).toEqual(["执行前等待"]);
  delete each.pre_wait_ms;
  delete each.pre_wait_min_ms;
  expect(editor.issues.value.map((i) => i.field)).toEqual(["执行前等待"]);
  changeWait(each, directions[0], "fixed");
  expect(each).not.toHaveProperty("pre_wait_max_ms");
  each.pre_wait_ms = 10001;
  each.post_wait_ms = 1.5;
  expect(editor.issues.value.map((i) => i.field)).toEqual([
    "执行前等待",
    "执行后等待",
  ]);
  for (const d of directions) changeWait(each, d, "none");
  expect(timingSummary(each)).toBe("");
});

test("预览分支更换先告知移除的映射、重试和失效的出口字段，不提前改草稿", () => {
  const { flow, first } = inspection();
  const gate = flow.value.steps[2]!;
  if (gate.kind !== "condition") throw Error();
  flow.value.kind = "action";
  flow.value.builtin = "send";
  flow.value.steps = [gate];
  first.input_mapping.expect = { kind: "ref", value: "$input.query" };
  first.retry_count = 1;
  first.retry_interval_ms = 100;
  delete flow.value.output_mapping;
  flow.value.outputs = {
    passed: { type: "boolean", description: "是否通过" },
  };
  gate.condition.on_true = {
    action: "stop_success",
    steps: [first],
    output_mapping: {
      passed: { kind: "ref", value: "$verify.output.verified" },
    },
  };
  const editor = useActionFlow(
    flow,
    () => [
      read,
      {
        ...read,
        id: "paste",
        retry: "never",
        inputs: { text: { type: "string", required: true } },
        outputs: { pasted: "boolean" },
      },
    ],
    () => [],
  );
  const before = JSON.stringify(flow.value);
  expect(editor.previewOperation("verify", "paste")).toEqual({
    removed: ["expect", "confidence"],
    clearsRetry: true,
    invalid: [{ id: "check", field: "是 · passed" }],
  });
  expect(JSON.stringify(flow.value)).toBe(before);
  editor.insert(
    0,
    "operation",
    "paste",
    "verify",
    gate.condition.on_true.steps,
  );
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: "check", field: "是 · passed" }),
  );
  expect(
    editor
      .sources("check", "boolean", gate.condition.on_true)
      .map((o) => o.path),
  ).toContain("$verify.output.pasted");
  expect(editor.sources("outputs", "boolean").map((o) => o.path)).not.toContain(
    "$verify.output.pasted",
  );
});

test("步骤说明不可越界，重试成对且只取决于操作本身的只读能力", () => {
  const { first, editor, flow } = inspection();
  first.retry_count = 1;
  expect(editor.issues.value).toEqual([]);
  first.retry_interval_ms = 100;
  expect(editor.issues.value).toEqual([]);
  expect(settingIssues({ ...first, retry_count: 11 }, true)).toHaveLength(1);
  expect(settingIssues({ ...first, retry_interval_ms: 99 }, true)).toHaveLength(
    1,
  );
  expect(
    settingIssues({ ...first, retry_interval_ms: 5001 }, true),
  ).toHaveLength(1);
  expect(
    settingIssues(
      {
        ...first,
        name: " ",
        group: "a".repeat(65),
        description: "b".repeat(513),
      },
      true,
    ),
  ).toHaveLength(3);
  expect(settingIssues(first, false)[0]?.field).toBe("失败重试");
  flow.value.builtin = "bind";
  expect(editor.canRetry(first)).toBe(true);
  expect(editor.canRetry({ ...first, type: "open_workbench" })).toBe(false);
});

test("初始资源可按动作与步骤核对，可按 ID 引用并用于兼容替换", async () => {
  const resource: Resource = {
    id: "12",
    published: true,
    editRevision: 0,
    hasDraft: false,
    modifiedAt: "2026-12-13T00:00:00Z",
    definition: { name: "搜索按钮", content: { type: "image", png: "aQ==" } },
  };
  const step: MapStep = {
    id: "open",
    kind: "operation",
    type: "open_app_search",
    input_mapping: { wait_seconds: { kind: "literal", value: 5 } },
  };
  const flow: Flow = {
    name: "绑定",
    kind: "action",
    environment: "wecom",
    builtin: "bind",
    inputs: {},
    outputs: {},
    steps: [step],
  };
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow,
      resources: [],
      operations: [],
      initialNode: step.id,
    }),
  );
  expect(html).not.toContain("失败重试");
  const regular = { ...resource, id: "13" };
  const copied: Flow = {
    ...flow,
    builtin: undefined,
    steps: [
      {
        ...step,
        input_mapping: {
          resource: { kind: "resource", resourceId: "13" },
        },
      },
    ],
  };
  expect(moveDependencies(copied, [regular], [resource])[0]?.options).toEqual([
    resource,
  ]);
});

test("点击延迟与图像位置的有效时间一起校验", () => {
  const flow = ref<Flow>({
    name: "位置时效",
    kind: "action",
    environment: "wecom",
    inputs: {},
    outputs: {},
    steps: [
      {
        id: "find",
        kind: "operation",
        type: "cv_locate",
        input_mapping: {},
        post_wait_min_ms: 500,
        post_wait_max_ms: 2000,
      },
      {
        id: "press",
        kind: "operation",
        type: "click",
        input_mapping: {
          match: { kind: "ref", value: "$find.output.match" },
        },
        pre_wait_ms: 1000,
      },
    ],
  });
  const editor = useActionFlow(
    flow,
    (): Operation[] => [
      read,
      { ...read, id: "cv_locate", inputs: {}, outputs: { match: "match" } },
      {
        ...read,
        id: "click",
        inputs: { match: { type: "match", required: true } },
        outputs: {},
        retry: "never",
      },
    ],
    () => [],
  );
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({
      id: "press",
      message: expect.stringContaining("3 秒"),
    }),
  );
  (flow.value.steps[1] as MapStep).pre_wait_ms = 200;
  expect(editor.issues.value).toEqual([]);
  flow.value.steps.splice(1, 0, {
    id: "ocr",
    kind: "operation",
    type: "ocr_locate",
    post_wait_ms: 1000,
    input_mapping: { expect: { kind: "literal", value: "工作台" } },
  });
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({
      id: "press",
      message: expect.stringContaining("3 秒"),
    }),
  );
});

import WorkOperationDetail from "../src/features/actions/WorkOperationDetail.vue";
import {
  operationGroups,
  publicOperations,
} from "../src/features/actions/work-labels";

const handoff: Operation = {
  ...read,
  id: "read_entity",
  name: "读取业务状态",
  scope: "common",
  environments: ["wecom"],
  evidence: "verified_control",
  inputs: {
    endpoint: {
      type: "string",
      required: true,
      enum: ["stem.open_chat.v1", "stem.sidebar_draft.v1"],
    },
  },
  outputs: { confirmed: "boolean" },
  contract: {
    ...read.contract,
    entryPoints: ["send"],
    minimumClient: "0.3.69",
    defaults: {},
    preconditions: ["发送入口已授权"],
    effects: ["读取当前交接，不申请新许可"],
    postconditions: ["返回当前交接状态"],
    failures: ["会话不匹配"],
  },
};
test("按入口选择操作，片段不预判调用方，读取业务状态需要获准接口", () => {
  const flow = ref<Flow>({
    name: "动作",
    kind: "action",
    environment: "wecom",
    inputs: {},
    outputs: {},
    steps: [],
  });
  const ops = [
    handoff,
    { ...read, contract: { ...read.contract, retryable: false } },
  ];
  const editor = useActionFlow(
    flow,
    () => ops,
    () => [],
  );
  const choices = () =>
    operationGroups(ops, flow.value).flatMap((group) =>
      group.items.map((op) => op.id),
    );
  expect(choices()).toEqual(["ocr_locate"]);
  expect(editor.insert(0, "operation", handoff.id)).toBeUndefined();
  flow.value.kind = "sub_action";
  expect(choices()).toContain("read_entity");
  expect(choices()).not.toContain("start_task");
  flow.value.kind = "action";
  flow.value.builtin = "send";

  const step = editor.insert(0, "operation", handoff.id);
  expect(editor.canRetry(step!)).toBe(true);
  expect(editor.canRetry(editor.insert(1, "operation", read.id)!)).toBe(false);
  flow.value.builtin = "bind";
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: step?.id, field: "操作" }),
  );
});

// TC-SAGE-017
test("详情仅显示上下文、场景、输入与输出，枚举值对人可读", async () => {
  const detail = (op: Operation) =>
    renderToString(h(WorkOperationDetail, { op, scope: "企业微信" }));
  const html = await detail(handoff);
  for (const note of [
    "执行上下文",
    "执行场景",
    "业务状态已确认",
    "发送入口已授权",

    "开聊回执",
    "填入回执",
    "已登记接口",
  ])
    expect(html).toContain(note);
  expect(html).not.toMatch(/成功后|失败情况|结果有效期|示例|反例|会话不匹配|返回当前交接状态|最低版本/);
  const optional = await detail({
    ...read,
    contract: { ...read.contract, optionalOutputs: ["verified"] },
  });
  expect(optional).toContain("默认值 0.9");
  expect(optional).toContain("可选输出");
});

// TC-SAGE-017
test("实体接口只接受授权目录中的常量，不能改填地址、密钥、变量或旧锚点", async () => {
  const flow = ref<Flow>({
    name: "读取回执",
    environment: "wecom",
    kind: "sub_action",
    inputs: {
      url: {
        type: "string",
        required: true,
        description: "不受信任的用户输入",
      },
    },
    outputs: {},
    steps: [],
  });
  const scoped: Operation = {
    ...handoff,
    inputs: {
      endpoint: {
        type: "string",
        required: true,
        enum: ["stem.sidebar_draft.v1"],
      },
    },
  };
  expect(publicOperations([scoped, scoped])).toEqual([scoped]);
  const editor = useActionFlow(
    flow,
    () => [scoped],
    () => [],
  );
  const step = editor.insert(0, "operation", scoped.id);
  if (step?.kind !== "operation") throw Error("未添加实体读取步骤");
  expect(step.input_mapping.endpoint).toEqual({
    kind: "literal",
    value: "stem.sidebar_draft.v1",
  });
  expect(editor.issues.value).toEqual([]);
  const html = await renderToString(
    h(FlowMappings, {
      modelValue: step,
      op: editor.target(step)!,
      resources: [],
      sources: editor.sources,
    }),
  );
  expect(html).toContain("读取填入回执");
  expect(html).toContain("不能填入地址");
  expect(html).not.toMatch(/<input|<textarea|\$input.url|stem.open_chat.v1/);
  for (const value of [
    "https://example.invalid",
    "secret",
    "stem.open_chat.v1",
  ]) {
    step.input_mapping.endpoint = { kind: "literal", value };
    expect(editor.issues.value).toContainEqual(
      expect.objectContaining({ field: "endpoint" }),
    );
  }
  step.input_mapping.endpoint = { kind: "ref", value: "$input.url" };
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ field: "endpoint" }),
  );
  step.input_mapping.endpoint = {
    kind: "literal",
    value: "stem.sidebar_draft.v1",
  };
  step.input_mapping.anchor = { kind: "literal", value: "sidebar_draft" };
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ field: "anchor" }),
  );
});

// TC-SAGE-014
test("动作画布直接提供添加和按位置插入的入口", async () => {
  const html = await renderToString(h(ActionFlowEditor, {
    modelValue: {
      name: "检查窗口", kind: "action", environment: "wecom",
      inputs: {}, outputs: {}, steps: [],
    },
    resources: [],
    operations: [read],
  }));
  expect(html).toContain("添加步骤");
  expect(html).toContain('aria-label="在第 1 步插入"');
  expect(html).not.toContain("点击连线上的加号");
});

// TC-SAGE-017
test("发送无需编排开始许可，仍显示回执、会话和提交核验要求", async () => {
  const draft: Flow = {
    name: "发送",
    environment: "wecom",
    kind: "action",
    builtin: "send",
    inputs: {},
    outputs: {},
    steps: [],
  };
  const view = () =>
    renderToString(
      h(ActionFlowEditor, {
        modelValue: draft,
        resources: [],
        operations: [handoff],
      }),
    );
  const missing = await view();
  expect(missing).not.toContain("申请任务开始许可");
  expect(missing).toContain("宿主");
  expect(missing).toContain("截图检查输入区是否为空");
  expect(missing).not.toMatch(/核验新增消息|统计同文|核对草稿/);
  expect(missing).not.toContain("选择待办入口");
  expect(draft.steps).toEqual([]);
  const checkOpened = (id: string): Flow["steps"][number] => ({
    id: id + "_confirmed",
    kind: "condition",
    condition: {
      logic: "and",
      clauses: [{ source: "$" + id + ".output.confirmed", operator: "is_true" }],
      on_true: { action: "continue" },
      on_false: { action: "stop_failure" },
    },
  });
  draft.steps.push(
    {
      id: "chat",
      kind: "operation",
      type: "read_entity",
      input_mapping: {
        endpoint: { kind: "literal", value: "stem.open_chat.v1" },
      },
    },
    checkOpened("chat"),
    {
      id: "draft",
      kind: "operation",
      type: "read_entity",
      input_mapping: {
        endpoint: { kind: "literal", value: "stem.sidebar_draft.v1" },
      },
    },
    checkOpened("draft"),
  );
  const original = structuredClone(draft);
  const editor = useActionFlow(
    ref(draft),
    () => [handoff],
    () => [],
  );
  expect(editor.issues.value).toEqual([]);
  expect(await view()).not.toContain("需更新发送步骤");
  expect(draft).toEqual(original);
});

// TC-SAGE-017
test("通用粘贴保留多行常量与动作输入，焦点要求取自执行上下文", async () => {
  const op: Operation = {
    ...read,
    id: "paste",
    name: "粘贴",
    risk: "input",
    retry: "never",
    evidence: "focused_control",
    inputs: { text: { type: "string", required: true } },
    outputs: { multiline: "boolean" },
    contract: { ...read.contract, preconditions:["当前输入控件已获焦点"], retryable: false, defaults: {} },
  };
  const detail = (operation: Operation) =>
    renderToString(h(WorkOperationDetail, { op: operation, scope: "通用" }));
  expect(await detail(op)).toContain("当前输入控件已获焦点");
  const text = "第一行\n 第二行 ";
  const flow = ref<Flow>({
    name: "输入备注",
    kind: "action",
    environment: "wecom",
    inputs: {
      note: {
        type: "string",
        description: "多行备注",
        required: true,
        default: text,
      },
    },
    outputs: {},
    steps: [],
  });
  const editor = useActionFlow(
    flow,
    () => [op],
    () => [],
  );
  const step = editor.insert(0, "operation", op.id);
  if (step?.kind !== "operation") throw Error("缺少粘贴步骤");
  step.input_mapping.text = { kind: "literal", value: text };
  const html = await renderToString(
    h(FlowMappings, {
      modelValue: step,
      op,
      resources: [],
      sources: editor.sources,
    }),
  );
  expect(html).toContain("<textarea");
  expect(html).toContain(text);
  expect(editor.issues.value).toEqual([]);
  step.input_mapping.text = { kind: "ref", value: "$input.note" };
  expect(editor.issues.value).toEqual([]);
});
