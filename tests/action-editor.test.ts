import ActionFlowEditor from "../src/features/actions/ActionFlowEditor.vue";
import { expect, test } from "vitest";
import { renderToString } from "vue/server-renderer";
import { h } from "vue";
import {
  useActionFlow,
  type Flow,
  type Operation,
} from "../src/features/actions/action-flow";
import { ref } from "vue";
const base = {
  risk: "read",
  evidence: "template",
  retry: "read_only",
  environments: ["wecom","windows"],
  contract: {
    revision: 2, scenario:"定位并操作已授权的应用",
    example: "定位",
    counterexample: "不点击",
    lifetime: "三秒内",
    entryPoints: ["ordinary", "bind", "send", "exit", "exit_preview"],
    preconditions: ["可见"],
    effects: ["只读"],
    postconditions: ["已定位"],
    failures: ["窗口不可用"],
    optionalOutputs: [],
    defaults: {},
    minimumClient: "0.3.75",
    retryable: true,
  },
} satisfies Pick<
  Operation,
  "risk" | "evidence" | "retry" | "contract" | "environments"
>;
const operations: Operation[] = [
  {
    id: "select_window",
    name: "打开企业微信",
    scope: "environment",
    environment: "wecom",
    available: true,
    ...base,
    inputs: {},
    outputs: {},
  },
  {
    id: "cv_locate",
    name: "模板定位",
    scope: "common",
    available: true,
    ...base,
    inputs: {
      confidence: { type: "number", required: true, minimum: 0.8, maximum: 1 },
    },
    outputs: { found: "boolean", match: "match" },
  },
  {
    id: "click",
    name: "点击",
    scope: "common",
    available: true,
    ...base,
    risk: "input",
    inputs: {
      match: { type: "match", required: true },
      gesture: {
        type: "string",
        required: false,
        enum: ["left", "double", "right"],
      },
    },
    outputs: {},
  },
];
function sample(): Flow {
  return {
    name: "检查工作台",
    kind: "action",
    environment: "wecom",
    inputs: {
      threshold: {
        type: "number",
        required: true,
        description: "最低置信度",
        default: 0.9,
      },
    },
    steps: [
      {
        id: "open",
        kind: "operation",
        type: "select_window",
        input_mapping: {},
      },
      {
        id: "find",
        kind: "operation",
        type: "cv_locate",
        input_mapping: {
          confidence: { kind: "ref", value: "$input.threshold" },
        },
        retry_count: 2,
      },
      {
        id: "press",
        kind: "operation",
        type: "click",
        input_mapping: {
          match: { kind: "ref", value: "$find.output.match" },
        },
      },
    ],
    outputs: { clicked: { description: "已点击", type: "boolean" } },
    output_mapping: { clicked: { kind: "ref", value: "$press.successed" } },
  };
}
test("动作编辑器显示输入到输出的双向引用，重排保留映射并指出不可用来源", () => {
  const flow = ref(sample());
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  expect(editor.issues.value).toEqual([]);
  expect(editor.consumers("$input.threshold")).toEqual([
    { id: "find", field: "confidence" },
  ]);
  expect(editor.consumers("$press.successed")).toEqual([
    { id: "outputs", field: "clicked" },
  ]);
  editor.move("press", -1);
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: "press", field: "match" }),
  );
  expect(editor.sources("press", "match")).toEqual([]);
  editor.move("press", 1);
  expect(flow.value).toEqual(sample());
  expect(editor.issues.value).toEqual([]);
});
test("命名步骤只保留统一的操作选择入口，再按操作展示输入及可用输出", async () => {
  const flow = sample();
  flow.kind = "action";
  flow.builtin = "send";
  flow.steps = [
    {
      id: "active",
      kind: "operation",
      name: "确认桌面",
      type: "session_info",
      input_mapping: {},
    },
  ];
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow,
      initialNode: "active",
      resources: [],
      operations: [
        ...operations,
        {
          ...operations[1]!,
          id: "session_info",
          name: "检查会话",
          description: "核对当前桌面是否活动。",
          inputs: {},
          outputs: { active: "boolean" },
        },
        {
          ...operations[1]!,
          id: "unavailable",
          name: "不可选择",
          available: false,
        },
      ],
    }),
  );
  expect(html).toMatch(
    /当前操作[\s\S]*session_info[\s\S]*核对当前桌面是否活动。[\s\S]*参数映射/,
  );
  expect(html).not.toContain('aria-label="当前操作"');
  expect(html).toContain("Windows 会话");
  expect(html).toContain("检查会话 · 无需填写参数");
  expect(html).toContain("此操作无需填写参数。");
  expect(html).toContain("$active.output.active");
  expect(html).not.toContain("不可选择");
});
test("可视化动作以输入和输出包围有序步骤，显示默认值及实际下游", async () => {
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: sample(),
      initialNode: "inputs",
      operations,
      resources: [],
    }),
  );
  expect(html).toMatch(
    /开始[\s\S]*输入定义[\s\S]*打开企业微信[\s\S]*模板定位[\s\S]*点击[\s\S]*成功结束[\s\S]*输出定义/,
  );
  expect(html).toContain("threshold");
  expect(html).toContain("0.9");
  expect(html).toContain("最低置信度");
  expect(html).toContain("重试 2 次");
});
import FlowMappings from "../src/features/actions/FlowMappings.vue";
test("参数来源仅提供兼容输入，按资源 ID 标出已撤权项", async () => {
  const flow = ref(sample());
  const step = flow.value.steps[1]!;
  if (step.kind !== "operation") throw Error("缺循环");
  flow.value.inputs.title = { type: "string", required: true };
  step.input_mapping.resource = {
    kind: "resource",
    resourceId: "77",
  };
  const op = {
    ...operations[1]!,
    inputs: {
      ...operations[1]!.inputs,
      resource: { type: "image", required: true },
    },
  };
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  const html = await renderToString(
    h(FlowMappings, {
      modelValue: step,
      op,
      resources: [],
      sources: editor.sources,
    }),
  );
  expect(html).toContain("$input.threshold");
  expect(html).not.toContain("$input.title");
  expect(html).toContain("77（不可用）");
  expect(html).toContain("不可用");
});
const published = {
  id: "9",
  definition: sample(),
  published: true,
  editRevision: 0,
  hasDraft: false,
  modifiedAt: "2026-12-01T01:00:00Z",
};

import WorkResourceEditor from "../src/features/actions/WorkResourceEditor.vue";
// TC-SAGE-015
test("图片模板主图、变体可预览并替换，区域使用窗口比例", async () => {
  const content = { type: "image" as const, png: "YWJj", variants: ["ZGVm"] };
  const html = await renderToString(
    h(WorkResourceEditor, { modelValue: { name: "工作台", content } }),
  );
  expect(html).toContain("data:image/png;base64,YWJj");
  expect(html).toContain("data:image/png;base64,ZGVm");
  expect(html).toContain("替换");
  expect(html).toContain("单张最多 2 MiB");
  expect(html).not.toContain("拖动框选");
  const region = await renderToString(
    h(WorkResourceEditor, {
      modelValue: {
        name: "导航区",
        content: {
          type: "region",
          x_ratio: 0.1,
          y_ratio: 0,
          w_ratio: 0.45,
          h_ratio: 1,
        },
      },
    }),
  );
  expect(region).toContain("X（%）");
  expect(region).toContain("Y（%）");
  expect(region).toContain("宽度（%）");
  expect(region).toContain("高度（%）");
  expect(region).toContain('value="45"');
  expect(region).toContain('value="100"');
  expect(region).toContain("窗口样图");
  expect(region).toContain("仅保存区域比例");
  expect(region).not.toContain("拖动框选");
  expect(region).toContain("企微预制区域");
  expect(region).toContain("会话列表");
  expect(region).not.toContain("通讯录");
  for (const id of [
    "apps_v1",
    "sidebar_tabs_v1",
    "sidebar_content_v1",
    "group_members_v1",
    "group_management_v1",
  ])
    expect(region).toContain(`value="${id}"`);
  expect(region).not.toContain("待标定");
  expect(html).not.toContain("企微预制区域");
});
import WorkOperations from "../src/features/actions/WorkOperations.vue";
// TC-SAGE-012
test("操作缺少用途说明时保留详情入口，不用操作教程填空", async () => {
  const op = operations[1]!;
  const html = await renderToString(h(WorkOperations, {
    items: [{ ...op, contract: { ...op.contract, scenario: "" } }],
  }));
  expect(html).toContain('aria-label="查看模板定位详情"');
  expect(html).toContain("—");
  expect(html).not.toContain("查看操作详情了解参数与执行要求");
});

test("企业微信操作目录按通用和企微专属分组，只依赖当前操作目录", async () => {
  const html = await renderToString(
    h(WorkOperations, {
      items: [
        ...operations,
        {
          ...operations[0]!,
          id: "llm_recognize",
          name: "AI 验证",
          available: false,
          reason: "MODEL_UNAVAILABLE",
        },
      ],
    }),
  );
  expect(html).toMatch(/通用[\s\S]*模板定位[\s\S]*企微专属[\s\S]*打开企业微信/);
  expect(html).toContain("暂不可用");
  expect(html).not.toContain("查看来源版本");
});
test("仅查看时可以选择步骤检查参数，禁止插入和修改", async () => {
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: sample(),
      initialNode: "find",
      operations,
      resources: [],
      readOnly: true,
    }),
  );
  expect(html).not.toContain("插入步骤");
  expect(html).toContain("模板定位");
  expect(html).toMatch(/<fieldset[^>]*disabled/);
});
import FlowSample from "../src/features/actions/FlowSample.vue";
test("样例演算只预览选择的映射和分支，缺失的前序值不会被视作否定", async () => {
  const flow = sample();
  flow.steps.splice(2, 0, {
    kind: "condition",
    id: "check",
    condition: {
      logic: "and",
      clauses: [{ source: "$find.output.found", operator: "is_true" }],
      on_true: { action: "continue" },
      on_false: { action: "stop_failure" },
    },
  });
  const html = await renderToString(h(FlowSample, { flow }));
  expect(html).toContain("find.confidence");
  expect(html).toContain("0.9");
  expect(html).toContain("等待样例值");
  expect(html).not.toContain("结束 · 失败");
});
test("TC-SAGE-017 共用一个操作表头，未接入不列出专属组，兼容发送不公开", async () => {
  const html = await renderToString(
    h(WorkOperations, {
      items: [
        operations[1]!,
        operations[1]!,
        Object.assign(
          { ...operations[0]! },
          { id: "send_text", name: "发送消息", contract: {revision: 1} },
        ),
      ],
    }),
  );
  expect(html.match(/<thead>/g)).toHaveLength(1);
  expect(html).not.toMatch(/模板定位 · v/);
  expect(html.match(/查看模板定位详情/g)).toHaveLength(1);
  expect(html).not.toContain("企微专属");
  expect(html).not.toContain("发送消息");
});
test("TC-SAGE-017 不自动插入打开企微，首个通用步骤可复制、删除及前插，空动作有错误", () => {
  const flow = ref({
    ...sample(),
    output_mapping: undefined,
    inputs: {},
    outputs: {},
    steps: [] as Flow["steps"],
  });
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  expect(editor.issues.value[0]?.field).toBe("步骤");
  const first = editor.insert(0, "operation", "cv_locate")!;
  expect(first).toMatchObject({ type: "cv_locate" });
  expect(editor.copy(first.id)).toBeDefined();
  editor.remove(first.id);
  expect(flow.value.steps).toHaveLength(1);
  expect(editor.insert(0, "operation", "select_window")).toBeDefined();
});

import { moveDependencies } from "../src/features/actions/work-move";
test("TC-SAGE-017 移动按已用的资源 ID 去重，排除类型和适配条件冲突的目标", () => {
  const flow = sample();
  const step = flow.steps[1]!;
  if (step.kind === "condition") throw Error();
  const pin = {
    kind: "resource" as const,
    resourceId: "91",
  };
  step.input_mapping.image = step.input_mapping.image2 = pin;
  const source = {
    ...published,
    id: "91",
    definition: {
      name: "模板",
      dpi: 96,
      content: { type: "image" as const, png: "abc" },
    },
  };
  const other = {
    ...source,
    id: "92",
    definition: { ...source.definition, dpi: 144 },
  };
  const matches = moveDependencies(
    flow,
    [source],
    [other, { ...source, id: "93" }, { ...source, id: "94", hasDraft: true }],
  );
  expect(matches).toHaveLength(1);
  expect(matches[0]?.options.map((x) => x.id)).toEqual(["93"]);
});
test("TC-SAGE-017 插入位置统一在选择步骤时指定，默认显示字段名和步骤号", async () => {
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: sample(),
      operations: [
        ...operations,
        { ...operations[1]!, id: "cv_contain", name: "模板验证" },
      ],
      resources: [],
    }),
  );
  expect(html.match(/添加步骤/g)?.length).toBe(1);
  expect(html).toContain("2 · 模板定位 · 匹配位置");
  const blank = await renderToString(
    h(ActionFlowEditor, {
      modelValue: { ...sample(), steps: [] },
      operations: [
        ...operations,
        { ...operations[1]!, id: "cv_contain", name: "模板验证" },
      ],
      resources: [],
    }),
  );
  expect(blank).toContain("添加步骤");
  expect(blank).not.toContain("新字段标识");
  expect(html).not.toContain("$find.output.match");
});
test("TC-SAGE-017 系统动作中未登记的步骤只标为不可用，不解释旧包私有操作", async () => {
  for (const [builtin, id] of [
    ["bind", "submit_account_binding_code"],
    ["exit", "confirm_sign_out"],
    ["send", "press_enter"],
  ] as const) {
    const flow: Flow = {
      ...sample(),
      output_mapping: undefined,
      builtin,
      inputs: {},
      outputs: {},
      steps: [
        {
          id,
          type: id,
          kind: "operation",
          input_mapping: {
            wait_seconds: { kind: "literal", value: 5 },
            recheck: { kind: "literal", value: true },
          },
        },
      ],
    };
    const html = await renderToString(
      h(ActionFlowEditor, {
        modelValue: flow,
        initialNode: flow.steps[0]!.id,
        operations: [],
        resources: [],
      }),
    );
    expect(html).toContain("不可用");
    expect(html).not.toContain("旧版步骤");
    expect(html).toContain("更换操作");
    expect(html).not.toContain("提交前再次核验");
  }
});
test("TC-SAGE-017 操作目录决定步骤字段，页面按钮和入口身份不改变映射模型", async () => {
  const op: Operation = {
    ...operations[1]!,
    id: "check_view",
    name: "检查界面",
    retry: "read_only",
    inputs: { target: { type: "string", required: true } },
    outputs: { ready: "boolean", note: "string" },
  };
  for (const builtin of [undefined, "send", "bind", "exit"] as const) {
    const flow: Flow = {
      ...sample(),
      output_mapping: undefined,
      builtin,
      inputs: {
        button: {
          type: "string",
          required: true,
          default: "打开会话",
          description: "按钮",
        },
      },
      steps: [
        {
          id: "check",
          kind: "operation",
          type: op.id,
          input_mapping: { target: { kind: "ref", value: "$input.button" } },
          retry_count: 1,
        },
      ],
      outputs: {},
    };
    const editor = useActionFlow(
      ref(flow),
      () => [op],
      () => [],
    );
    expect(editor.issues.value.map((i) => i.field)).toEqual([]);
    expect(editor.produced(flow.steps[0]!).map((o) => o.path)).toContain(
      "$check.output.ready",
    );
    const render = () =>
      renderToString(
        h(ActionFlowEditor, {
          modelValue: flow,
          operations: [op],
          resources: [],
          initialNode: "check",
        }),
      );
    const html = await render();
    expect(html).toContain("重试 1 次");
    expect(html).not.toContain("note 为真时退出");
    expect(html).toContain("target");
    expect(html).not.toContain("核验超时");
    expect(html).not.toContain("已授权收件人");
    flow.inputs.button!.default = "保存文件";
    expect(await render()).toContain("重试 1 次");
  }
});
test("TC-SAGE-017 旧步骤名不会隐式改变普通操作的编辑和校验", async () => {
  const op: Operation = {
    ...operations[1]!,
    id: "execution_open",
    name: "检查文档",
  };
  const flow: Flow = {
    ...sample(),
    output_mapping: undefined,
    builtin: "send",
    steps: [{ id: "view", kind: "operation", type: op.id, input_mapping: {} }],
    outputs: {},
  };
  const editor = useActionFlow(
    ref(flow),
    () => [op],
    () => [],
  );
  expect(editor.issues.value.map((i) => i.field)).toContain("confidence");
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow,
      operations: [op],
      resources: [],
    }),
  );
  expect(html).toContain("检查文档");
  expect(html).not.toContain("定位目标会话");
});

test("TC-SAGE-017 替换 H5 或原生按钮的定位图，不改变点击步骤和输出映射", async () => {
  const images = ["打开会话按钮", "保存文件按钮"].map((name, index) => ({
    id: String(91 + index),
    published: true,
    hasDraft: false,
    editRevision: 0,
    modifiedAt: published.modifiedAt,
    definition: { name, content: { type: "image" as const, png: "YWJj" } },
  }));
  const catalog = operations.map((op) =>
    op.id === "cv_locate"
      ? {
          ...op,
          inputs: {
            ...op.inputs,
            resource: { type: "image" as const, required: true },
          },
        }
      : op,
  );
  const flow = ref<Flow>({ ...sample(), builtin: "send" });
  const find = flow.value.steps[1]!;
  if (find.kind !== "operation") throw Error();
  const editor = useActionFlow(
    flow,
    () => catalog,
    () => images,
  );
  const click = JSON.stringify(flow.value.steps[2]);
  for (const image of images) {
    find.input_mapping.resource = {
      kind: "resource",
      resourceId: image.id,
    };
    expect(editor.issues.value.map((i) => i.field)).toEqual([]);
    expect(editor.sources("press", "match")).toContainEqual({
      id: "find",
      path: "$find.output.match",
      type: "match",
    });
    const html = await renderToString(
      h(ActionFlowEditor, {
        modelValue: flow.value,
        operations: catalog,
        resources: images,
      }),
    );
    expect(html).toContain(image.definition.name);
    expect(html).not.toContain("旧版步骤");
    expect(JSON.stringify(flow.value.steps[2])).toBe(click);
    expect(flow.value.outputs).toEqual(sample().outputs);
  }
});

test("TC-030 三种步骤共用等待与失败策略，仅只读操作提供独立重试", async () => {
  const flow: Flow = {
    ...sample(),
    output_mapping: undefined,
    kind: "action",
    inputs: {
      threshold: { type: "number", required: true, description: "最低分" },
    },
    outputs: {},
    steps: [
      {
        id: "find",
        kind: "operation",
        type: "cv_locate",
        input_mapping: {
          confidence: { kind: "ref", value: "$input.threshold" },
        },
        pre_wait_ms: 200,
        post_wait_ms: 100,
        fail_fast: false,
        retry_count: 2,
        retry_interval_ms: 500,
      },
      {
        id: "route",
        kind: "condition",
        pre_wait_ms: 10,
        fail_fast: false,
        condition: {
          logic: "and",
          clauses: [{ source: "$find.successed", operator: "is_true" }],
          on_true: { action: "continue" },
          on_false: { action: "stop_failure" },
        },
      },
    ],
  };
  const ops = operations.map((op) => ({ ...op, retry: "read_only" as const }));
  const editor = useActionFlow(
    ref(flow),
    () => ops,
    () => [],
  );
  expect(editor.issues.value).toEqual([]);

  for (const step of flow.steps) {
    const html = await renderToString(
      h(ActionFlowEditor, {
        modelValue: flow,
        operations: ops,
        resources: [],
        initialNode: step.id,
      }),
    );
    expect(html).toContain("可选步骤");
    expect(html).toContain("执行前等待");
    if (step.kind === "operation") expect(html).toContain("最多执行 3 次");
    else {
      expect(html).not.toContain("重试次数");
      expect(html).toContain("末步失败仅记录诊断");
    }
  }
});

import type { Action } from "../src/features/actions/action-flow";
const fragment: Action = {
  id: "601",
  published: true,
  hasDraft: false,
  editRevision: 0,
  modifiedAt: "",
  definition: {
    kind: "sub_action",
    environment: "wecom",
    name: "检查入口",
    steps: [
      { id: "inside", type: "cv_locate", kind: "operation", input_mapping: {} },
    ],
    inputs: {
      threshold: {
        type: "number",
        required: true,
        description: "本次定位最低匹配分数",
      },
    },
    output_mapping: { score: { kind: "ref", value: "$inside.output.score" } },
    outputs: {
      score: {
        type: "number",

        description: "入口匹配分数",
      },
    },
  },
};
test("TC-SAGE-017 按 ID 引用子动作，按调用隔离输出，缺失时标出错误", async () => {
  const flow = ref<Flow>({
    ...sample(),
    output_mapping: undefined,
    kind: "action",
    inputs: {
      threshold: {
        type: "number",
        required: true,
        description: "最低匹配分数",
      },
    },
    steps: [],
    outputs: {},
  });
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
    () => [fragment],
  );
  const first = editor.insert(0, "action_ref", "601");
  if (first?.kind !== "action_ref") throw Error("未添加子动作");
  expect(first.action_ref).toEqual({ action_id: "601" });
  expect(first.input_mapping.threshold).toEqual({
    kind: "ref",
    value: "$input.threshold",
  });
  const second = editor.copy(first.id)!;
  expect(editor.sources("outputs").map((s) => s.path)).toEqual([
    "$input.threshold",
    "$" + first.id + ".successed",
    "$" + first.id + ".output.score",
    "$" + second.id + ".successed",
    "$" + second.id + ".output.score",
  ]);
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow.value,
      operations,
      resources: [],
      fragments: [fragment],
      initialNode: first.id,
    }),
  );
  expect(html).toContain("检查入口");
  expect(html).toContain("本次定位最低匹配分数");
  expect(html).toContain("入口匹配分数");
  expect(html).toContain("可选步骤");
  expect(html).not.toContain("重试次数");
  expect(editor.issues.value).toEqual([]);
  expect(html).not.toMatch(/版本| · v/);
  first.action_ref.action_id = "602";
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: first.id, field: "子动作" }),
  );
});

test("条件分支仅可引用本侧前序和主线前序，每个出口单独赋值，复制保留本地引用", async () => {
  const flow = ref<Flow>({
    kind: "action",
    name: "检查备注",
    environment: "wecom",
    inputs: {
      note: { type: "string", description: "客户备注", required: true },
    },
    steps: [
      {
        id: "gate",
        kind: "condition",
        condition: {
          logic: "and",
          clauses: [
            { source: "$input.note", operator: "contains", expected: "VIP" },
          ],

          on_true: {
            action: "continue",
            steps: [
              {
                kind: "action_ref",
                id: "ask",
                action_ref: { action_id: "601" },
                input_mapping: { threshold: { kind: "literal", value: 0.9 } },
              },
            ],
            output_mapping: { ok: { kind: "ref", value: "$ask.successed" } },
          },
          on_false: { action: "continue" },
        },
      },
    ],
    outputs: {
      ok: {
        type: "boolean",

        description: "已找到入口",
      },
    },
  });
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
    () => [fragment],
  );
  const node = flow.value.steps[0]!;
  if (node.kind !== "condition") throw Error();
  node.condition.on_true.action = "stop_success";
  expect(editor.defaults.value).toEqual(["主流程 · ok = false"]);
  flow.value.output_mapping = { ok: { kind: "ref", value: "$ask.successed" } };
  expect(editor.issues.value).toHaveLength(1);
  flow.value.output_mapping.ok = { kind: "literal", value: false };
  expect(editor.issues.value).toEqual([]);
  expect(editor.sources("outputs").map((s) => s.path)).not.toContain(
    "$ask.successed",
  );
  const second = editor.copy(node.id);
  if (second?.kind !== "condition") throw Error();
  expect(second.condition.on_true.steps?.[0]?.id).not.toBe("ask");
  expect(editor.issues.value).toEqual([]);
  expect(editor.consumers("$ask.successed")).toEqual([
    { id: "gate", field: "是 · ok" },
  ]);
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow.value,
      operations,
      resources: [],
      fragments: [fragment],
      initialNode: node.id,
    }),
  );
  expect(html).toContain("前往输出定义与赋值");
  expect(html).toContain("添加是分支步骤");
  expect(html).toContain("包含");
  expect(html).not.toContain("跳过指定步骤");
});

test("动作声明的说明和可选性可读写，缺失说明仅阻止发布", async () => {
  const flow = ref<Flow>({
    name: "检查备注",
    kind: "sub_action",
    environment: "wecom",
    inputs: {
      note: { type: "string", required: false, description: "客户备注" },
    },
    steps: [
      {
        id: "open",
        kind: "operation",
        type: "select_window",
        input_mapping: {},
      },
    ],
    outputs: {
      copy: { type: "string", required: false },
    },
  });
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  expect(editor.issues.value).toEqual([
    expect.objectContaining({ id: "outputs", field: "copy", incomplete: true }),
  ]);
  flow.value.outputs.copy!.description = "返回原备注";
  expect(editor.issues.value).toEqual([]);
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow.value,
      operations,
      resources: [],
      initialNode: "outputs",
    }),
  );
  expect(html).toContain("返回原备注");
  expect(html).toContain("必需输出");
  expect(html).not.toContain("来源不可用");
});

test("数组与对象按声明传给子动作，检查默认值类型", async () => {
  const inputs: Flow["inputs"] = {
    tags: {
      type: "array",
      items: { type: "string" },
      description: "标签",
      required: true,
      default: ["VIP"],
    },
    customer: {
      type: "object",
      fields: {
        active: { type: "boolean", description: "已启用", required: true },
      },
      required: true,
      default: { active: false },
      description: "客户属性",
    },
  };
  const flow = ref<Flow>({
    kind: "action",
    name: "筛选",
    environment: "wecom",
    inputs,
    steps: [
      {
        id: "check",
        kind: "action_ref",
        action_ref: { action_id: "601" },
        input_mapping: {
          tags: { kind: "literal", value: ["VIP"] },
          customer: { kind: "ref", value: "$input.customer" },
        },
      },
    ],
    outputs: {},
  });
  const child = {
    ...fragment,
    definition: {
      ...fragment.definition,
      inputs: JSON.parse(JSON.stringify(inputs)),
    },
  };
  const editor = useActionFlow(
    flow,
    () => [],
    () => [],
    () => [child],
  );
  expect(editor.issues.value).toEqual([]);
  const html = await renderToString(
    h(ActionFlowEditor, {
      initialNode: "inputs",
      modelValue: flow.value,
      operations: [],
      resources: [],
      fragments: [child],
    }),
  );
  expect(html).toContain("数组元素类型");
  expect(html).toContain("已启用");
  flow.value.inputs.customer!.default = { extra: 20 };
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: "inputs", field: "customer" }),
  );
});

test("关闭失败即结束只在证明定位成功的路径提供匹配框", () => {
  const flow = ref<Flow>({
    name: "定位",
    kind: "action",
    environment: "wecom",
    inputs: {},
    steps: [
      {
        id: "find",
        kind: "operation",
        type: "cv_locate",
        input_mapping: {},
        fail_fast: false,
      },
      {
        id: "gate",
        kind: "condition",
        condition: {
          logic: "and",
          clauses: [{ source: "$find.successed", operator: "is_true" }],
          on_true: {
            action: "continue",
            steps: [
              {
                id: "press",
                kind: "operation",
                type: "click",
                input_mapping: {},
              },
            ],
          },
          on_false: { action: "continue" },
        },
      },
      { id: "next", kind: "operation", type: "click", input_mapping: {} },
    ],
    outputs: {},
  });
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  expect(editor.sources("gate", "match")).toEqual([]);
  expect(editor.sources("press", "match").map((o) => o.path)).toEqual([
    "$find.output.match",
  ]);
  expect(editor.sources("next", "match")).toEqual([]);
  const gate = flow.value.steps[1]!;
  if (gate.kind === "condition")
    gate.condition.on_false.action = "stop_failure";
  expect(editor.sources("next", "match")).toEqual([]);
  if (gate.kind !== "condition") throw Error();
  const press = gate.condition.on_true.steps![0]!;
  if (press.kind !== "operation") throw Error();
  press.input_mapping.match = { kind: "ref", value: "$find.output.match" };
  expect(editor.sources("press", "match").map((o) => o.path)).toEqual([
    "$find.output.match",
  ]);
  expect(editor.sources("next", "match")).toEqual([]);
});

test("Webhook 仅接收终端预先批准的通知代号，不接受网址或动作参数", async () => {
  const op: Operation = {
    ...operations[1]!,
    name: "发送 Webhook 通知",
    id: "send_webhook",
    inputs: { notification: { type: "string", required: true } },
    outputs: { sent: "boolean" },
  };
  const flow = ref<Flow>({
    name: "通知",
    kind: "action",
    environment: "windows",
    inputs: { code: { type: "string", required: true } },
    steps: [
      {
        kind: "operation",
        type: op.id,
        id: "notify",
        input_mapping: {
          notification: { kind: "literal", value: "https://example.com" },
        },
      },
    ],
    outputs: {},
  });
  const editor = useActionFlow(
    flow,
    () => [op],
    () => [],
  );
  const step = flow.value.steps[0]!;
  if (step.kind !== "operation") throw Error();
  expect(
    editor.issues.value.some((issue) => issue.field === "notification"),
  ).toBe(true);
  step.input_mapping.notification = { kind: "ref", value: "$input.code" };
  expect(
    editor.issues.value.some((issue) => issue.field === "notification"),
  ).toBe(true);
  const html = await renderToString(
    h(FlowMappings, {
      modelValue: step,
      op,
      resources: [],
      sources: editor.sources,
    }),
  );
  expect(html).toContain("预先批准的通知代号");
  expect(html).not.toContain("$input.code");
  expect(html).not.toContain("<select");
  step.input_mapping.notification = { kind: "literal", value: "report-done_1" };
  expect(
    editor.issues.value.filter((issue) => issue.field === "notification"),
  ).toEqual([]);
});
test("操作目录区分终端配置和可选操作，未接入企微提示权限条件", async () => {
  const html = await renderToString(
    h(WorkOperations, {
      items: [
        { ...operations[1]!, id: "send_webhook", environments:["windows"], name: "发送 Webhook 通知" },
      ],
    }),
  );
  expect(html).toContain("预先批准");
  expect(html).toContain("接入企业微信");
});

test.each(["left", "double", "right"])(
  "%s 引用定位结果时遵循三秒有效期",
  (type) => {
    const flow = ref<Flow>({ ...sample(), kind: "action" });
    const step = flow.value.steps[2]!;
    if (step.kind !== "operation") throw Error();
    step.input_mapping.gesture = { kind: "literal", value: type };
    step.input_mapping.match = { kind: "ref", value: "$find.output.match" };
    step.pre_wait_ms = 3000;
    const editor = useActionFlow(
      flow,
      () => operations,
      () => [],
    );
    expect(editor.issues.value.some((i) => i.message.includes("3 秒"))).toBe(
      true,
    );
    step.pre_wait_ms = 100;
    expect(editor.issues.value.some((i) => i.message.includes("3 秒"))).toBe(
      false,
    );
  },
);

test("编排允许第 64 步并阻止第 65 步", () => {
  const flow = ref<Flow>({ ...sample(), kind: "action", steps: [] });
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  for (let i = 0; i < 65; i++) editor.insert(i, "operation", "select_window");
  expect(flow.value.steps).toHaveLength(64);
});

test("多个可用来源不擅自绑定片段参数", () => {
  const flow = ref<Flow>({
    ...sample(),
    output_mapping: undefined,
    kind: "action",
    steps: [],
    outputs: {},
    inputs: {
      threshold: { type: "number", required: true, description: "分数" },
      alternative: {
        type: "number",
        required: true,
        description: "另一个分数",
      },
    },
  });
  const editor = useActionFlow(
    flow,
    () => [],
    () => [],
    () => [fragment],
  );
  const first = editor.insert(0, "action_ref", "601");
  if (first?.kind !== "action_ref") throw Error();
  expect(first.input_mapping).toEqual({});
  expect(editor.issues.value[0]?.field).toBe("threshold");
});
