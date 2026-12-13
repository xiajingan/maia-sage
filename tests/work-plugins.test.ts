import { expect, test } from "vitest";
import { renderToString } from "vue/server-renderer";
import { h } from "vue";
import WorkPluginList from "../src/features/plugins/WorkPluginList.vue";

test("工作插件按身份展示，分页重复不增加行，当前发布标签来自目录", async () => {
  const plugin = {
    id: "default",
    publishedVersion: 7,
    versionLabel: "default-2026-12-13-18:00:00",
    hasDraft: true,
    canManage: true,
  };
  const html = await renderToString(
    h(WorkPluginList, { workspaceId: "1", items: [plugin, plugin] }),
  );
  expect(html.match(/<li>/g)).toHaveLength(1);
  expect(html).toContain(plugin.versionLabel);
  expect(html).toContain("有草稿");
  expect(html).toContain('href="/workspaces/1/plugins/default"');
});
import {
  useActionFlow,
  type Flow,
  type Operation,
} from "../src/features/plugins/action-flow";
import { ref } from "vue";
const operations = [
  {
    id: "open_qiwei",
    name: "打开企业微信",
    scope: "environment",
    available: true,
    version: 1,
    inputs: {},
    outputs: {},
  },
  {
    id: "cv_locate",
    name: "模板定位",
    scope: "common",
    available: true,
    version: 1,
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
    version: 1,
    inputs: { match: { type: "match", required: true } },
    outputs: {},
  },
] as Operation[];
function sample(): Flow {
  return {
    name: "检查工作台",
    environment: "wecom",
    inputs: { threshold: { type: "number", required: true, default: 0.9 } },
    steps: [
      { id: "open", kind: "operation", type: "open_qiwei", input_mapping: {} },
      {
        id: "find",
        kind: "loop",
        type: "cv_locate",
        input_mapping: {
          confidence: { kind: "ref", value: "$input.threshold" },
        },
        loop: { repeat: 3, until: "found" },
      },
      {
        id: "press",
        kind: "operation",
        type: "click",
        input_mapping: {
          match: { kind: "ref", value: "$prev.find.output.match" },
        },
      },
    ],
    outputs: { clicked: { source: "$prev.press.success", type: "boolean" } },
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
  expect(editor.consumers("$prev.press.success")).toEqual([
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
import ActionFlowEditor from "../src/features/plugins/ActionFlowEditor.vue";
test("可视化动作以输入和输出包围有序步骤，显示默认值及实际下游", async () => {
  const html = await renderToString(
    h(ActionFlowEditor, { modelValue: sample(), operations, resources: [] }),
  );
  expect(html).toMatch(
    /Action 输入[\s\S]*打开企业微信[\s\S]*模板定位[\s\S]*点击[\s\S]*Action 输出/,
  );
  expect(html).toContain("threshold");
  expect(html).toContain("0.9");
  expect(html).toContain("confidence");
  expect(html).toContain("最多 3 次");
});
test("插入判断后复制循环，跳过目标须在后续；复制不共享引用，移除不会复用步骤标识", () => {
  const flow = ref(sample());
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  const branch = editor.insert(2, "condition", "")!;
  expect(branch.kind).toBe("condition");
  if (branch.kind !== "condition") throw Error("需插入判断");
  branch.condition.clauses = [
    { source: "$prev.find.output.found", operator: "is_true" },
  ];
  branch.condition.on_false = { action: "skip", targets: ["press"] };
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: "outputs", field: "clicked" }),
  );
  flow.value.outputs.clicked!.source = "$prev.check.output.condition_met";
  expect(editor.issues.value).toEqual([]);
  const copy = editor.copy("find")!;
  expect(copy.id).not.toEqual("find");
  if (copy.kind !== "loop" || !("repeat" in copy.loop))
    throw Error("需复制循环");
  copy.loop.repeat = 5;
  expect(flow.value.steps[1]).toEqual(sample().steps[1]);
  editor.remove("press");
  expect(editor.insert(3, "operation", "click")?.id).not.toEqual("press");
  expect(editor.issues.value.some((i) => i.id === branch.id)).toBe(true);
});
import FlowMappings from "../src/features/plugins/FlowMappings.vue";
test("参数来源仅提供兼容输入，精确展示被引用的历史资源并标出已撤权项", async () => {
  const flow = ref(sample());
  const step = flow.value.steps[1]!;
  if (step.kind !== "loop") throw Error("缺循环");
  flow.value.inputs.title = { type: "string", required: true };
  step.input_mapping.resource = {
    kind: "resource",
    resourceId: "77",
    resourceVersion: 2,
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
  expect(html).toContain("77 · v2");
  expect(html).toContain("不可用");
});
import FlowCondition from "../src/features/plugins/FlowCondition.vue";
test("条件按来源类型提供布尔判断与后续跳过目标", async () => {
  const flow = ref(sample());
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  const step = editor.insert(2, "condition", "")!;
  if (step.kind !== "condition") throw Error("缺判断");
  step.condition.clauses[0]!.source = "$prev.find.output.found";
  step.condition.on_false = { action: "skip", targets: ["press"] };
  const html = await renderToString(
    h(FlowCondition, {
      modelValue: step.condition,
      options: editor.sources(step.id),
      later: [{ id: "press", name: "点击" }],
    }),
  );
  expect(html).toContain("为真");
  expect(html).not.toContain("为零");
  expect(html).toContain("点击");
});
import { effectScope, shallowReactive } from "vue";
import { vi } from "vitest";
import type { SessionState } from "../src/auth/session";
import { useWorkPlugin } from "../src/features/plugins/work-plugin";
function session() {
  return {
    state: shallowReactive<SessionState>({
      phase: "ready",
      canLogout: true,
      session: {
        rootWorkspace: { id: "1", name: "公司" },
        user: { id: "2", loginName: "operator" },
        membership: { role: "manager" },
        accessContextVersion: "1",
      },
    }),
    withAccess: async <T>(
      _signal: AbortSignal,
      load: (token: string) => Promise<T>,
    ) => load("token"),
  };
}
const published = {
  id: "9",
  definition: sample(),
  version: 2,
  editRevision: 0,
  hasDraft: false,
  modifiedAt: "2026-12-01T01:00:00Z",
};
const detail = {
  id: "default",
  canManage: true,
  hasDraft: false,
  versionLabel: "default-2026-12-01-09:00:00",
  publishedVersion: 7,
  actions: [published],
  resources: [],
};
test("反复保存沿用首条草稿修订，丢弃当前动作重读已发布，发布号不变", async () => {
  const scope = effectScope();
  const saveAction = vi
    .fn()
    .mockResolvedValueOnce({ ...published, editRevision: 1, hasDraft: true })
    .mockResolvedValueOnce({ ...published, editRevision: 2, hasDraft: true });
  const discard = vi.fn().mockResolvedValue(detail);
  const page = scope.run(() =>
    useWorkPlugin(
      session(),
      { detail: vi.fn().mockResolvedValue(detail), saveAction, discard },
      "1",
      "default",
    ),
  )!;
  await page.refresh();
  await page.submit("saveAction", published, sample());
  await page.submit("saveAction", page.result.value!.actions[0], sample());
  expect(saveAction.mock.calls[1]?.[2]).toMatchObject({
    id: "9",
    baseVersion: 7,
    editRevision: 1,
  });
  await page.submit("discard", page.result.value!.actions[0]);
  expect(discard.mock.calls[0]?.[2]).toMatchObject({
    kind: "action",
    id: "9",
    baseVersion: 7,
    editRevision: 2,
  });
  expect(page.result.value).toEqual(detail);
  scope.stop();
});
import WorkTimeline from "../src/features/plugins/WorkTimeline.vue";
test("时间线仅展示所选动作，上一版跳过其他动作，当前发布可丢弃草稿", async () => {
  const current = {
    id: "9",
    kind: "action" as const,
    name: "检查工作台",
    version: 7,
    memberVersion: 2,
    versionLabel: detail.versionLabel,
    modifiedAt: published.modifiedAt,
    publishedAt: published.modifiedAt,
  };
  const html = await renderToString(
    h(WorkTimeline, {
      member: { ...published, hasDraft: true },
      items: [
        current,
        { ...current, id: "8", name: "别的动作", version: 6 },
        {
          ...current,
          version: 5,
          memberVersion: 1,
          versionLabel: "default-2026-11-30-09:00:00",
        },
      ],
      canManage: true,
      dirty: false,
    }),
  );
  expect(html).not.toContain("别的动作");
  expect(html).toContain("还原上一版");
  expect(html).toContain("还原当前版本");
  expect(html).toContain("default-2026-11-30-09:00:00");
});
import WorkResourceEditor from "../src/features/plugins/WorkResourceEditor.vue";
test("图片模板主图、变体可预览并替换，区域使用窗口比例", async () => {
  const content = { type: "image" as const, png: "YWJj", variants: ["ZGVm"] };
  const html = await renderToString(
    h(WorkResourceEditor, { modelValue: { name: "工作台", content } }),
  );
  expect(html).toContain("data:image/png;base64,YWJj");
  expect(html).toContain("data:image/png;base64,ZGVm");
  expect(html).toContain("替换");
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
  expect(region).toContain("0.45");
  expect(region).toContain("窗口样图");
});
import { pluginRoute } from "../src/features/plugins/plugin-route";
test("插件详情以身份寻址，保留老签名版本的直接链接", () => {
  expect(pluginRoute("/workspaces/1/plugins/default")).toMatchObject({
    workspaceId: "1",
    pluginId: "default",
  });
  expect(pluginRoute("/workspaces/1/plugins/default/versions/5")?.item).toEqual(
    { id: "default", version: 5 },
  );
  expect(pluginRoute("/workspaces/1/plugin-versions")?.legacy).toBe(true);
});
import WorkOperations from "../src/features/plugins/WorkOperations.vue";
test("企业微信操作目录按通用和企微专属分组，不要求操作来源插件版本", async () => {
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
import ExecutionSteps from "../src/features/tasks/ExecutionSteps.vue";
test("执行详情按轮次呈现部分完成与未知状态，展示安全原因", async () => {
  const html = await renderToString(
    h(ExecutionSteps, {
      status: "partial",
      steps: [
        { stepId: "find", iteration: 1, durationMs: 100, status: "success" },
        {
          stepId: "find",
          iteration: 2,
          durationMs: 20,
          status: "unknown",
          reason: "FOCUS_LOST",
        },
      ],
    }),
  );
  expect(html).toContain("部分完成");
  expect(html).toContain("第 2 轮");
  expect(html).toContain("结果待核实");
  expect(html).toContain("FOCUS_LOST");
});
import {
  flowCommand,
  flowDefaults,
} from "../src/features/tasks/action-flow-task";
test("非发送动作使用独立授权账号、类型化默认值和固定插件引用", () => {
  const flow = {
    id: "12",
    version: 2,
    name: "检查工作台",
    pluginId: "default",
    pluginVersion: 8,
    environment: "wecom" as const,
    inputs: sample().inputs,
  };
  const inputs = flowDefaults(flow);
  expect(inputs).toEqual({ threshold: 0.9 });
  expect(flowCommand(flow, "7000000000000000123", "test", inputs)).toEqual({
    type: "action_flow",
    accountId: "7000000000000000123",
    requestId: "test",
    action: { id: "12", version: 2, pluginId: "default", pluginVersion: 8 },
    inputs: { threshold: 0.9 },
  });
});
test("映射排除没有默认值的可选输入和可能跳过的步骤，允许读取明确的判断结果", () => {
  const flow = ref(sample());
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  flow.value.inputs.optional = { type: "boolean", required: false };
  const step = editor.insert(2, "condition", "")!;
  if (step.kind !== "condition") throw Error("缺判断");
  step.condition.on_true = { action: "skip", targets: ["press"] };
  const paths = editor.sources("outputs", "boolean").map((x) => x.path);
  expect(paths).toContain("$prev.check.output.condition_met");
  expect(paths).not.toContain("$input.optional");
  expect(paths).not.toContain("$prev.press.success");
});
test("提交未知期间不发新命令，核对复用原命令及输入，工作空间变化后丢弃迟到结果", async () => {
  const scope = effectScope();
  const controller = session();
  let complete!: (result: typeof published) => void;
  const saveAction = vi
    .fn()
    .mockRejectedValueOnce(new Error("network"))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
  const page = scope.run(() =>
    useWorkPlugin(
      controller,
      { detail: vi.fn().mockResolvedValue(detail), saveAction },
      "1",
      "default",
    ),
  )!;
  await page.refresh();
  const flow = sample();
  await page.submit("saveAction", published, flow);
  flow.name = "变更";
  await page.submit("saveAction", published, flow);
  expect(page.unknown.value).toBe(true);
  expect(saveAction).toHaveBeenCalledTimes(1);
  const pending = page.reconcile();
  expect(saveAction.mock.calls[0]?.[2]).toEqual(saveAction.mock.calls[1]?.[2]);
  expect(saveAction.mock.calls[1]?.[2].definition.name).toBe("检查工作台");
  controller.state.session = undefined;
  complete(published);
  await pending;
  expect(page.result.value).toBeUndefined();
  expect(page.unknown.value).toBe(false);
  scope.stop();
});
test("仅查看时可以选择步骤检查参数，禁止插入和修改", async () => {
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: sample(),
      operations,
      resources: [],
      readOnly: true,
    }),
  );
  expect(html).not.toContain("插入步骤");
  expect(html).toContain("模板定位");
  expect(html).toMatch(/<fieldset[^>]*disabled/);
});
import FlowSample from "../src/features/plugins/FlowSample.vue";
test("样例演算只预览选择的映射和分支，缺失的前序值不会被视作否定", async () => {
  const flow = sample();
  flow.steps.splice(2, 0, {
    kind: "condition",
    id: "check",
    condition: {
      logic: "and",
      clauses: [{ source: "$prev.find.output.found", operator: "is_true" }],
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
test("发布历史可单独查看资源版本，核对当前版本以外的资源时不混入动作历史", async () => {
  const base = {
    version: 7,
    versionLabel: detail.versionLabel,
    modifiedAt: published.modifiedAt,
    publishedAt: published.modifiedAt,
  };
  const html = await renderToString(
    h(WorkTimeline, {
      items: [
        {
          ...base,
          id: "9",
          kind: "action",
          memberVersion: 2,
          name: "检查工作台",
        },
        {
          ...base,
          id: "6",
          kind: "resource",
          memberVersion: 1,
          version: 6,
          name: "导航区",
        },
      ],
      canManage: true,
      dirty: false,
      resourcePicker: true,
    }),
  );
  expect(html).toContain("导航区");
  expect(html).not.toContain("检查工作台");
  expect(html).toContain("选择此版本");
});
import { readPinnedResources } from "../src/features/plugins/pinned-resources";
test("资源已升级，重开动作时从下一页历史精确补回固定资源，重复引用只读一次", async () => {
  const flow = sample();
  const step = flow.steps[1]!;
  if (step.kind === "condition") throw Error("缺操作");
  step.input_mapping.resource = {
    kind: "resource",
    resourceId: "91",
    resourceVersion: 1,
  };
  flow.steps.push({ ...step, id: "again" });
  const historical = {
    id: "91",
    version: 1,
    hasDraft: false,
    editRevision: 0,
    modifiedAt: published.modifiedAt,
    definition: {
      name: "工作台原图",
      content: { type: "image" as const, png: "YWJj" },
    },
  };
  const page = {
    items: [{ version: 7, id: "91", kind: "resource", memberVersion: 2 }],
    nextCursor: "7",
  };
  const api = {
    history: vi
      .fn()
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({
        items: [{ version: 6, id: "91", kind: "resource", memberVersion: 1 }],
        nextCursor: null,
      }),
    detail: vi
      .fn()
      .mockResolvedValue({
        ...detail,
        publishedVersion: 6,
        resources: [historical],
      }),
  };
  const signal = new AbortController().signal;
  const pins = await readPinnedResources(
    api,
    "1",
    "default",
    flow,
    [{ ...historical, version: 2 }],
    "token",
    signal,
  );
  expect(pins).toEqual([historical]);
  expect(api.detail).toHaveBeenCalledTimes(1);
  expect(api.detail).toHaveBeenCalledWith("token", "1", "default", signal, 6);
  expect(step.input_mapping.resource.resourceVersion).toBe(1);
});
import { ApiFailure } from "../src/auth/session";
test("服务明确拒绝 UNAVAILABLE 后解除锁定，RESULT_UNKNOWN 保留原命令核查", async () => {
  const scope = effectScope();
  const saveAction = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiFailure(503, undefined, undefined, "UNAVAILABLE"),
    )
    .mockRejectedValueOnce(
      new ApiFailure(503, undefined, undefined, "RESULT_UNKNOWN"),
    );
  const page = scope.run(() =>
    useWorkPlugin(
      session(),
      { detail: vi.fn().mockResolvedValue(detail), saveAction },
      "1",
      "default",
    ),
  )!;
  await page.refresh();
  await page.submit("saveAction", published, sample());
  expect(page.unknown.value).toBe(false);
  expect(page.notice.value).toContain("暂不可用");
  await page.submit("saveAction", published, sample());
  expect(page.unknown.value).toBe(true);
  scope.stop();
});
