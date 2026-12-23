import { test, expect } from "vitest";
import { ref, h } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  type Flow,
  type MapStep,
  type Operation,
  type Resource,
  useActionFlow,
} from "../src/features/plugins/action-flow";
import {
  changeWait,
  directions,
  settingIssues,
  timingSummary,
} from "../src/features/plugins/step-settings";
import { availableResources } from "../src/features/plugins/pinned-resources";
import { moveDependencies } from "../src/features/plugins/work-move";
import FlowMappings from "../src/features/plugins/FlowMappings.vue";
import PluginActionEditor from "../src/features/plugins/PluginActionEditor.vue";
import BuiltinResourceView from "../src/features/plugins/BuiltinResourceView.vue";

const read: Operation = {
  id: "ocr_verify",
  version: 1,
  name: "文字验证",
  scope: "common",
  available: true,
  risk: "read",
  retry: "read_only",
  evidence: "template",
  contract: {
    revision: 1, entryPoints: ["ordinary", "bind", "send"],
    preconditions: ["区域可见"], effects: ["只读取当前窗口"],
    postconditions: ["返回是否匹配"], failures: ["文字识别不可用"],
    optionalOutputs: [], defaults: { confidence: 0.9 }, minimumClient: "0.3.24", retryable: true,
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
    environment: "wecom",
    inputs: {
      query: { type: "string", required: true },
      words: { type: "string", required: true },
      enabled: { type: "boolean", required: false, default: false },
    },
    steps: [
      {
        id: "verify",
        kind: "operation",
        type: read.id,
        input_mapping: {
          expect: { kind: "ref", value: "$params.query" },
          confidence: { kind: "literal", value: 0.8 },
        },
      },
      {
        id: "list",
        kind: "loop",
        type: read.id,
        loop: { for_each: "$params.words" },
        input_mapping: {
          expect: { kind: "ref", value: "$loop.item" },
          confidence: { kind: "ref", value: "$loop.index" },
        },
      },
      {
        id: "check",
        kind: "condition",
        condition: {
          logic: "and",
          clauses: [{ source: "$params.enabled", operator: "is_true" }],
          on_true: { action: "continue" },
          on_false: { action: "stop_failure" },
        },
      },
    ],
    outputs: { value: { type: "string", source: "$params.query" } },
  });
  const editor = useActionFlow(
    flow,
    () => [read],
    () => [],
  );
  const first = flow.value.steps[0]!;
  const each = flow.value.steps[1]!;
  if (first.kind !== "operation" || each.kind !== "loop") throw Error();
  return { flow, editor, first, each };
}

test("动作输入别名贯穿操作、逐项来源、判断与输出，回填保留原路径且不重复列出", async () => {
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
  expect(html).toContain("$params.query");
  expect(html).not.toContain('option value="$input.query"');
  expect(html).toContain("待比对文字");
  expect(html).not.toContain("来源不可用");
  delete flow.value.inputs.enabled!.default;
  expect(editor.issues.value.map((i) => i.field)).toEqual(["条件 1"]);
});

test("子动作 Payload 即使尚未映射也展开显示必填与可选字段", async () => {
  const { editor, first } = inspection();
  const html = await renderToString(h(FlowMappings, {
    modelValue: first,
    op: { ...read, inputs: { payload: { type: "object", required: true, fields: {
      recipient: { type: "string", description: "收件人", required: true },
      memo: { type: "string", description: "附言", required: false },
    } } } },
    resources: [],
    sources: editor.sources,
  }));
  expect(html).toMatch(/<details open><summary>Payload 结构/);
  expect(html).toMatch(/recipient.*必填.*收件人.*memo.*可选.*附言/);
});

test("循环变量只在当前循环映射可选，逐项接收参数与显式映射不能重叠", () => {
  const { editor, first, each } = inspection();
  expect(editor.sources("list", "integer")).toContainEqual(
    expect.objectContaining({ path: "$loop.index" }),
  );
  expect(editor.sources("list", "string")).toContainEqual(
    expect.objectContaining({ path: "$loop.item" }),
  );
  for (const id of ["verify", "check", "outputs"])
    expect(
      editor.sources(id, "string").some((o) => o.path.startsWith("$loop.")),
    ).toBe(false);
  each.loop = { for_each: "$input.words", item_param: "expect" };
  expect(editor.issues.value.map((i) => i.field)).toEqual(["逐项循环"]);
  delete each.input_mapping.expect;
  expect(editor.issues.value).toEqual([]);
  each.loop = { repeat: 2 };
  each.input_mapping.expect = { kind: "ref", value: "$loop.item" };
  first.input_mapping.confidence = { kind: "ref", value: "$loop.index" };
  expect(editor.issues.value.map((i) => i.field)).toEqual([
    "confidence",
    "expect",
  ]);
});

test("序号从 0 开始，检查首轮和已知轮数的上界", () => {
  const { flow } = inspection();
  const issues = (minimum: number, maximum: number) =>
    useActionFlow(
      flow,
      () => [
        {
          ...read,
          inputs: {
            ...read.inputs,
            confidence: { type: "number", required: false, minimum, maximum },
          },
        },
      ],
      () => [],
    ).issues.value;
  expect(issues(0.8, 1)[0]?.message).toContain("从 0 开始");
  const loop = flow.value.steps[1]!;
  if (loop.kind !== "loop") throw Error();
  loop.loop = { repeat: 3 };
  loop.input_mapping.expect = { kind: "ref", value: "$input.query" };
  expect(issues(0, 1)[0]?.message).toContain("超过最大值");
  expect(issues(0, 2)).toEqual([]);
});

test("复用仅复制有效的兼容前序输入，不能跨循环、引用失效源或违反目标范围", () => {
  const { editor, flow } = inspection();
  const names = () =>
    editor.reusableInputs("check", read.inputs.expect!).map((x) => x.key);
  expect(names()).toEqual(["copy:verify:expect"]);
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
  expect(names()).toEqual([]);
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
    input_mapping: { expect: { kind: "ref", value: "$params.query" } },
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

test("预览分支更换先告知移除的映射、重试和失效的汇合字段，不提前改草稿", () => {
  const { flow, first } = inspection();
  const gate = flow.value.steps[2]!;
  if (gate.kind !== "condition") throw Error();
  flow.value.kind = "action";
  flow.value.builtin = "send";
  flow.value.steps = [gate];
  first.input_mapping.expect = { kind: "ref", value: "$input.query" };
  first.retry_count = 1;
  first.retry_interval_ms = 100;
  gate.condition.outputs = {
    passed: { type: "boolean", description: "是否通过" },
  };
  gate.condition.on_true = {
    action: "run",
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
    invalid: [{ id: "check", field: "成立 · passed" }],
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
    expect.objectContaining({ id: "check", field: "成立 · passed" }),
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
  expect(editor.issues.value.map((i) => i.field)).toEqual(["失败重试"]);
  first.retry_interval_ms = 100;
  expect(editor.issues.value).toEqual([]);
  expect(settingIssues({ ...first, retry_count: 4 }, true)).toHaveLength(1);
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

test("初始资源可按动作与步骤核对，可固定引用并用于兼容替换", async () => {
  const source = {
    file: "images/search.png",
    uses: [{ actionId: "100", stepIds: ["open_app_search"] }],
  };
  const resource: Resource = {
    id: "12",
    version: 1,
    editRevision: 0,
    hasDraft: false,
    modifiedAt: "2026-12-13T00:00:00Z",
    definition: { name: "搜索按钮", content: { type: "image", png: "aQ==" } },
    builtinSource: source,
  };
  const step: MapStep = {
    id: "open",
    kind: "operation",
    type: "open_app_search",
    input_mapping: { wait_seconds: { kind: "literal", value: 5 } },
  };
  const flow: Flow = {
    name: "绑定",
    environment: "wecom",
    builtin: "bind",
    inputs: {},
    outputs: {},
    steps: [step],
  };
  const html = await renderToString(
    h(PluginActionEditor, {
      modelValue: flow,
      resources: [],
      operations: [],
      initialNode: step.id,
      stepResources: [resource],
      actionId: "100",
      resourcePath: (id) => "/resources/" + id,
    }),
  );
  expect(html).toContain('href="/resources/12"');
  expect(html).toContain("搜索按钮");
  expect(html).not.toContain("失败重试");
  const detail = await renderToString(
    h(BuiltinResourceView, {
      workspaceId: "1",
      pluginId: "default",
      actions: [],
      source,
      definition: resource.definition,
    }),
  );
  expect(detail).toContain("搜索按钮 主图");
  expect(detail).toContain("images/search.png");
  expect(availableResources([resource], [resource])).toEqual([resource]);
  const regular = { ...resource, id: "13", builtinSource: undefined };
  const copied: Flow = {
    ...flow,
    builtin: undefined,
    steps: [
      {
        ...step,
        input_mapping: {
          resource: { kind: "resource", resourceId: "13", resourceVersion: 1 },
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
          match: { kind: "ref", value: "$prev.find.output.match" },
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
    type: "ocr_verify",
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

import WorkOperationDetail from "../src/features/plugins/WorkOperationDetail.vue";
import { operationGroups, publicOperations } from "../src/features/plugins/work-labels";

const handoff: Operation = {
  ...read, id: "read_handoff", name: "读取交接状态", scope: "environment", environment: "wecom",
  evidence: "verified_control",
  inputs: { anchor: { type: "string", required: true, enum: ["open_chat", "sidebar_draft"] } },
  outputs: { opened: "boolean" },
  contract: {
    ...read.contract, entryPoints: ["send"], minimumClient: "0.3.44", defaults: {},
    preconditions: ["发送入口已授权"], effects: ["读取当前交接，不申请新许可"],
    postconditions: ["返回当前交接状态"], failures: ["会话不匹配"],
  },
};
const start: Operation = {
  ...handoff, id: "start_task", name: "申请任务开始许可", risk: "authorization", retry: "never",
  inputs: {}, outputs: { started: "boolean" },
  contract: {
    ...handoff.contract, minimumClient: "0.3.31", retryable: false,
    effects: ["向服务端申请一次任务开始许可"], postconditions: ["已获开始许可"],
  },
};

// TC-SAGE-017
test("旧目录中的交接准备不再可选，原步骤和锚点保留供人工修订", async () => {
  const old: Operation = {
    ...start, id: "prepare_handoff", name: "选择待办入口",
    inputs: handoff.inputs, outputs: { prepared: "boolean" },
  };
  const operations = [old, handoff, start];
  expect(publicOperations(operations).map(o => o.id)).toEqual(["read_handoff", "start_task"]);
  const draft: Flow = {
    name: "填入草稿", environment: "wecom", kind: "sub_action", inputs: {}, outputs: {},
    steps: [{ id: "offer_draft", kind: "operation", type: old.id,
      input_mapping: { anchor: { kind: "literal", value: "sidebar_draft" } } }],
  };
  const original = structuredClone(draft);
  const editor = useActionFlow(ref(draft), () => operations, () => []);
  expect(operationGroups(operations, draft).flatMap(g => g.items)).not.toContain(old);
  expect(editor.insert(0, "operation", old.id)).toBeUndefined();
  expect(editor.copy("offer_draft")).toBeUndefined();
  const html = await renderToString(h(PluginActionEditor, {
    modelValue: draft, resources: [], operations, initialNode: "offer_draft",
  }));
  expect(html).toContain("offer_draft");
  expect(html).toContain("prepare_handoff");
  expect(html).toContain("填入聊天输入框（单聊侧边栏）");
  expect(html).toContain("原有参数（只读）");
  expect(html).toContain("派发任务时已准备入口");
  expect(draft).toEqual(original);
});

// TC-SAGE-017
test("按入口选择操作，片段不预判调用方，授权步骤不可重试", () => {
  const flow = ref<Flow>({ name: "动作", kind: "action", environment: "wecom", inputs:{}, outputs:{}, steps:[] });
  const ops = [handoff, start, { ...read, contract: { ...read.contract, retryable: false } }];
  const editor = useActionFlow(flow, () => ops, () => []);
  const choices = () => operationGroups(ops, flow.value).flatMap(group => group.items.map(op => op.id));
  expect(choices()).toEqual(["ocr_verify"]);
  expect(editor.insert(0, "operation", handoff.id)).toBeUndefined();
  flow.value.kind = "sub_action";
  expect(choices()).toContain("read_handoff");
  expect(choices()).toContain("start_task");
  flow.value.kind = "action";
  flow.value.builtin = "send";
  const step = editor.insert(0, "operation", start.id);
  expect(editor.canRetry(step!)).toBe(false);
  expect(editor.canRetry(editor.insert(1,"operation",read.id)!)).toBe(false);
  flow.value.builtin = "bind";
  expect(editor.issues.value).toContainEqual(expect.objectContaining({ id: step?.id, field:"操作" }));
});

// TC-SAGE-017
test("详情展示入口、默认值、可选输出和交接影响，枚举值对人可读", async () => {
  const detail = (op: Operation) => renderToString(h(WorkOperationDetail, { op, scope:"企业微信" }));
  const html = await detail(handoff);
  for (const note of ["发送企微消息", "读取当前交接，不申请新许可", "发送入口已授权", "返回当前交接状态", "会话不匹配",
    "0.3.44", "打开任务会话（工作台或单聊侧边栏）", "填入聊天输入框"]) expect(html).toContain(note);
  const optional = await detail({ ...read, contract: { ...read.contract, optionalOutputs: ["verified"] } });
  expect(optional).toContain("默认值 0.9");
  expect(optional).toContain("可选输出");
});

// TC-SAGE-017
test("发送只在缺少开始许可时提示升级，读取两次交接无需另行准备", async () => {
  const draft: Flow = { name: "发送", environment: "wecom", kind: "action", builtin: "send", inputs: {}, outputs: {}, steps: [] };
  const view = () => renderToString(h(PluginActionEditor, { modelValue:draft, resources:[], operations:[handoff, start] }));
  const missing = await view();
  expect(missing).toContain("申请任务开始许可");
  expect(missing).not.toContain("选择待办入口");
  expect(draft.steps).toEqual([]);
  const checkOpened = (id: string): Flow["steps"][number] => ({
    id: id + "_opened",
    kind: "condition",
    condition: {
      logic: "and",
      clauses: [{ source: "$" + id + ".output.opened", operator: "is_true" }],
      on_true: { action: "continue" },
      on_false: { action: "stop_failure" },
    },
  });
  draft.steps.push(
    {id:"chat", kind:"operation", type:"read_handoff", input_mapping:{anchor:{ kind:"literal", value:"open_chat" }}},
    checkOpened("chat"),
    {id:"start", kind:"operation", type:"start_task", input_mapping:{}},
    {id:"draft", kind:"operation", type:"read_handoff", input_mapping:{anchor:{ kind:"literal", value:"sidebar_draft" }}},
    checkOpened("draft"),
  );
  const original = structuredClone(draft);
  const editor = useActionFlow(ref(draft), () => [handoff, start], () => []);
  expect(editor.issues.value).toEqual([]);
  expect(await view()).not.toContain("需更新发送步骤");
  expect(draft).toEqual(original);
});

// TC-SAGE-017
test("通用粘贴保留多行常量与动作输入，焦点核验区分新旧契约", async () => {
  const op: Operation = {
    ...read, id: "paste", name: "粘贴", risk: "input", retry: "never", evidence: "focused_control",
    inputs: { text: { type: "string", required: true } }, outputs: { multiline: "boolean" },
    contract: { ...read.contract, retryable: false, defaults: {} },
  };
  const detail = (operation: Operation) => renderToString(h(WorkOperationDetail, { op: operation, scope: "通用" }));
  expect(await detail(op)).toContain("核验依据 · 当前输入控件焦点");
  expect(await detail({ ...op, evidence: "search_focus" })).toContain("核验依据 · 搜索框焦点");
  const text = "第一行\n 第二行 ";
  const flow = ref<Flow>({
    name: "输入备注", kind: "action", environment: "wecom", inputs: {
      note: { type: "string", description: "多行备注", required: true, default: text },
    }, outputs: {}, steps: [],
  });
  const editor = useActionFlow(flow, () => [op], () => []);
  const step = editor.insert(0, "operation", op.id);
  if (step?.kind !== "operation") throw Error("缺少粘贴步骤");
  step.input_mapping.text = { kind: "literal", value: text };
  const html = await renderToString(h(FlowMappings, {
    modelValue: step, op, resources: [], sources: editor.sources,
  }));
  expect(html).toContain("<textarea");
  expect(html).toContain(text);
  expect(editor.issues.value).toEqual([]);
  step.input_mapping.text = { kind: "ref", value: "$input.note" };
  expect(editor.issues.value).toEqual([]);
});
