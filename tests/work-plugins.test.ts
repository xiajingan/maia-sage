import { setRecognitionMode } from "../src/features/plugins/recognition";
import { legacySteps } from "../src/features/plugins/legacy-action";
import ActionFlowEditor from "../src/features/plugins/ActionFlowEditor.vue";
import { expect, test } from "vitest";
import { renderToString } from "vue/server-renderer";
import { h } from "vue";
import WorkPluginList from "../src/features/plugins/WorkPluginList.vue";

test("工作插件按身份展示，分页重复不增加行，当前发布标签来自目录", async () => {
  const plugin = {
    id: "default",
    actionCount: 3,
    resourceCount: 2,
    publishedVersion: 7,
    versionLabel: "default-2026-12-13-18:00:00",
    hasDraft: true,
    canManage: true,
  };
  const html = await renderToString(
    h(WorkPluginList, { workspaceId: "1", items: [plugin, plugin] }),
  );
  expect(html.match(/<tbody>/g)).toHaveLength(1);
  expect(html).toContain(plugin.versionLabel);
  expect(html).toContain('href="/workspaces/1/plugin-actions/default"');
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
    environment: "wecom",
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
import PluginActionEditor from "../src/features/plugins/PluginActionEditor.vue";
test("命名步骤直接展示当前操作与分组选项，再按操作展示输入及可用输出", async () => {
  const flow = sample();
  flow.kind = "action";
  flow.builtin = "send";
  flow.steps = [
    {
      id: "active",
      kind: "operation",
      name: "确认桌面",
      type: "check_session_active",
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
          id: "check_session_active",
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
    /当前操作[\s\S]*<select[^>]+aria-label="当前操作"[\s\S]*通用操作[\s\S]*value="check_session_active"[\s\S]*环境专属操作[\s\S]*核对当前桌面是否活动。[\s\S]*参数映射/,
  );
  expect(html).toContain("Windows 会话");
  expect(html).toContain("检查会话 · 无需填写参数");
  expect(html).toContain("此操作无需填写参数。");
  expect(html).toContain("$active.output.active");
  expect(html).not.toContain("不可选择");
});
test("可视化动作以输入和输出包围有序步骤，显示默认值及实际下游", async () => {
  const html = await renderToString(
    h(PluginActionEditor, { modelValue: sample(), initialNode:"inputs", operations, resources: [] }),
  );
  expect(html).toMatch(
    /Action 输入[\s\S]*打开企业微信[\s\S]*模板定位[\s\S]*点击[\s\S]*Action 输出/,
  );
  expect(html).toContain("threshold");
  expect(html).toContain("0.9");
  expect(html).toContain("最低置信度");
  expect(html).toContain("最多 3 次");
});
test("企微控件在只读条件分支显示为中文，枚举值和引用名保持契约原值", async () => {
  const flow: Flow = {
    ...sample(),
    kind: "action",
    steps: [
      {
        id: "branch",
        kind: "condition",
        condition: {
          logic: "and",
          clauses: [{ source: "$input.threshold", operator: "is_zero" }],
          on_false: { action: "continue" },
          on_true: {
            action: "run",
            steps: [
              {
                id: "target",
                kind: "operation",
                type: "wecom_locate",
                name: "定位入口",
                input_mapping: {
                  control: {
                    kind: "literal",
                    value: "visible_workbench_app_result",
                  },
                },
              },
            ],
          },
        },
      },
    ],
  };
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow,
      initialNode: "target",
      resources: [],
      readOnly: true,
      operations: [
        {
          ...operations[0]!,
          name: "定位企微控件",
          id: "wecom_locate",
          inputs: {
            control: {
              type: "string",
              required: true,
              enum: [
                "profile_control",
                "visible_workbench_app_result",
                "login_window",
              ],
            },
          },
          outputs: { match: "match", found: "boolean" },
        },
      ],
    }),
  );
  expect(html).toContain("目标控件来源");
  expect(html).toContain("工作台唯一应用结果");
  expect(html).toContain("登录窗口");
  expect(html).toContain('value="visible_workbench_app_result"');
  expect(html).toMatch(/<select[^>]*aria-label="当前操作"[^>]*disabled/);
  expect(html).not.toContain("更换操作");
  expect(html).toContain("$target.output.match");
});
test("检查企微登录状态可明确要求登录或退出，与 Windows 桌面会话分开", async () => {
  const flow: Flow = {
    ...sample(),
    kind: "action",
    steps: [
      {
        id: "verify",
        kind: "operation",
        type: "wecom_login_state",
        input_mapping: {
          expected_state: { kind: "literal", value: "signed_in" },
        },
      },
    ],
  };
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow,
      initialNode: "verify",
      resources: [],
      operations: [
        {
          ...operations[0]!,
          name: "检查企微登录状态",
          id: "wecom_login_state",
          inputs: {
            expected_state: {
              type: "string",
              required: false,
              enum: ["any", "signed_in", "signed_out"],
            },
          },
          outputs: { state: "string", known: "boolean", logged_in: "boolean" },
        },
      ],
    }),
  );
  expect(html).toContain("期望登录状态来源");
  for (const label of [
    "仅读取",
    "要求已登录",
    "要求未登录",
    "是否已登录",
    "登录状态是否明确",
  ])
    expect(html).toContain(label);
  expect(html).not.toContain("Windows 会话");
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

import {
  entryDependencies,
  inspectBuiltins,
} from "../src/features/plugins/action-entries";
const initialPlugin = {
  id: "default",
  canManage: true,
  source: "local" as const,
  actionCount: 4,
  resourceCount: 0,
  hasDraft: false,
  versionLabel: null,
  publishedVersion: null,
  accessRevision: "5",
  actions: (["send", "bind_login", "bind", "exit_preview", "exit"] as const).map(
    (builtin, index) => ({
      ...published,
      id: String(index + 1),
      version: null,
      editRevision: 3,
      definition: { ...sample(), kind: "action" as const, builtin },
    }),
  ),
  resources: [],
};
test("五个内置动作可直接整包确认，携带当前草稿和授权范围修订，发布后重新读取", async () => {
  const scope = effectScope();
  const plugin = structuredClone(initialPlugin);
  plugin.actions[1]!.hasDraft = true;
  const publish = vi
    .fn()
    .mockResolvedValue({ versionLabel: "default-v1", version: 1 });
  const page = scope.run(() =>
    useWorkPlugin(
      session(),
      {
        detail: vi
          .fn()
          .mockResolvedValueOnce(plugin)
          .mockResolvedValueOnce({ ...plugin, publishedVersion: 1 }),
        publish,
      },
      "1",
      "default",
    ),
  )!;
  await page.refresh();
  expect(inspectBuiltins(page.result.value!, operations).issue).toBe("");
  await page.submit("publish");
  expect(publish).toHaveBeenCalledTimes(1);
  expect(publish.mock.calls[0]![2]).toMatchObject({
    workspaceId: "1",
    accessRevision: "5",
    id: "1",
    kind: "action",
    editRevision: 0,
    baseVersion: null,
    entryRevisions: plugin.actions.map((a) => ({
      id: a.id,
      editRevision: a.hasDraft ? 3 : 0,
    })),
  });
  expect(page.result.value?.publishedVersion).toBe(1);
  await page.submit("publish");
  expect(publish).toHaveBeenCalledTimes(1);
  scope.stop();
});
test("首发按固定版本核对六个参考片段并携带我的草稿修订", async () => {
  const plugin: import("../src/features/plugins/action-flow").Detail =
    structuredClone(initialPlugin);
  const fragments = Array.from({ length: 6 }, (_, i) => ({
    ...published,
    id: String(18 + i),
    version: null,
    hasDraft: i === 3,
    editRevision: 7,
    definition: { ...sample(), kind: "sub_action" as const },
  }));
  plugin.actions.push(...fragments);
  plugin.actions[0]!.definition.steps = fragments.map(({ id }) => ({
    id: "call_" + id,
    kind: "action_ref",
    action_ref: { action_id: id, version: 1 },
    input_mapping: {},
  }));
  const publish = vi.fn().mockResolvedValue({ versionLabel: "v1", version: 1 });
  const scope = effectScope();
  const page = scope.run(() =>
    useWorkPlugin(
      session(),
      { detail: vi.fn().mockResolvedValue(plugin), publish },
      "1",
      "default",
    ),
  )!;
  await page.refresh();
  expect(inspectBuiltins(plugin, operations).issue).toBe("");
  await page.submit("publish");
  expect(publish.mock.calls[0]![2].entryRevisions).toEqual(
    plugin.actions.map((a) => ({ id: a.id, editRevision: a.hasDraft ? 7 : 0 })),
  );
  plugin.actions.pop();
  expect(inspectBuiltins(plugin, operations).issue).toContain("片段");
  scope.stop();
});
test("校验内置动作身份、操作权限和真实资源版本，目录缺失时不误报就绪", () => {
  const plugin = structuredClone(initialPlugin);
  expect(inspectBuiltins(plugin, operations.slice(1)).issue).toContain("企微");
  expect(
    inspectBuiltins(
      plugin,
      operations.map((op) => ({ ...op, available: false })),
    ).issue,
  ).toContain("操作");
  const step = plugin.actions[0]!.definition.steps[1]!;
  if (step.kind !== "condition")
    step.input_mapping.resource = {
      kind: "resource",
      resourceId: "123",
      resourceVersion: 1,
    };
  expect(inspectBuiltins(plugin, operations).issue).toContain("资源");
  plugin.actions.pop();
  expect(inspectBuiltins(plugin, operations).issue).toContain("五个");
});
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
  expect(region).toContain("X（%）");
  expect(region).toContain("Y（%）");
  expect(region).toContain("宽度（%）");
  expect(region).toContain("高度（%）");
  expect(region).toContain('value="45"');
  expect(region).toContain('value="100"');
  expect(region).toContain("窗口样图");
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
    h(PluginActionEditor, {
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
    detail: vi.fn().mockResolvedValue({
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
// TC-SAGE-017
test("工作插件的三个子项、筛选及编辑地址独立，不占用已有插件名", () => {
  for (const area of ["actions", "resources", "operations"])
    expect(pluginRoute("/workspaces/1/plugin-" + area)).toMatchObject({
      workspaceId: "1",
      section: area,
    });
  expect(pluginRoute("/workspaces/1/plugin-resources/default")).toMatchObject({
    filter: "default",
  });
  expect(
    pluginRoute("/workspaces/1/plugin-actions/service/9007199254740999"),
  ).toMatchObject({ pluginId: "service", member: "9007199254740999" });
  expect(pluginRoute("/workspaces/1/plugins/actions")?.pluginId).toBe(
    "actions",
  );
  expect(
    pluginRoute("/workspaces/1/plugin-operations/default/2"),
  ).toBeUndefined();
  expect(
    pluginRoute("/workspaces/1/plugin-operations/instances/21"),
  ).toMatchObject({ section: "operations", instanceId: "21" });
});
test("TC-SAGE-017 共用一个操作表头，未接入不列出专属组，兼容发送不公开", async () => {
  const html = await renderToString(
    h(WorkOperations, {
      items: [
        operations[1]!,
        operations[1]!,
        { ...operations[0]!, id: "send_text", name: "发送消息" },
      ],
    }),
  );
  expect(html.match(/<thead>/g)).toHaveLength(1);
  expect(html.match(/模板定位 · v1/g)).toHaveLength(1);
  expect(html.match(/查看模板定位详情/g)).toHaveLength(1);
  expect(html).not.toContain("企微专属");
  expect(html).not.toContain("发送消息");
});
import WorkMembers from "../src/features/plugins/WorkMembers.vue";
test("TC-SAGE-017 列表区分内置入口与实际声明参数、动作版、插件版和实际执行版", async () => {
  const item = {
    ...published,
    pluginId: "default",
    name: "发送企微消息",
    builtin: "send" as const,
    publishedVersion: 5,
    versionLabel: "default-v5",
    canManage: false,
    latestExecution: { status: "partial", version: 1 },
  };
  const html = await renderToString(
    h(WorkMembers, { workspaceId: "1", section: "actions", items: [item] }),
  );
  expect(html).not.toContain("收件人");
  expect(html).toContain("授权任务");
  expect(html).toContain("部分完成");
  expect(html).toContain("v5");
  expect(html).toContain("v2");
  expect(html).toContain("v1");
  expect(html).not.toContain("编辑");
});
test("TC-SAGE-017 不自动插入打开企微，首个通用步骤可复制、删除及前插，空动作有错误", () => {
  const flow = ref({
    ...sample(),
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
  expect(editor.insert(0, "operation", "open_qiwei")).toBeDefined();
});

test("TC-SAGE-017 移动保留两个插件基线、源资源固定版与目标选择，结果未知按原命令核对", async () => {
  const scope = effectScope();
  const saveAction = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ ...published, hasDraft: true });
  const page = scope.run(() =>
    useWorkPlugin(
      session(),
      { detail: vi.fn().mockResolvedValue(detail), saveAction },
      "1",
      "default",
    ),
  )!;
  await page.refresh();
  const move = {
    pluginId: "service",
    baseVersion: 3,
    resources: [
      {
        resourceId: "11",
        resourceVersion: 2,
        targetId: "12",
        targetVersion: 1,
      },
    ],
  };
  await page.submit("saveAction", published, sample(), undefined, move);
  move.resources.length = 0;
  await page.reconcile();
  expect(saveAction.mock.calls[1]?.[2]).toMatchObject({
    baseVersion: 7,
    move: {
      pluginId: "service",
      baseVersion: 3,
      resources: [
        {
          resourceId: "11",
          resourceVersion: 2,
          targetId: "12",
          targetVersion: 1,
        },
      ],
    },
  });
  expect(saveAction.mock.calls[0]?.[2].commandId).toEqual(
    saveAction.mock.calls[1]?.[2].commandId,
  );
  scope.stop();
});
import { moveDependencies } from "../src/features/plugins/work-move";
test("TC-SAGE-017 移动按已用的固定资源去重，排除类型和适配条件冲突的目标", () => {
  const flow = sample();
  const step = flow.steps[1]!;
  if (step.kind === "condition") throw Error();
  const pin = {
    kind: "resource" as const,
    resourceId: "91",
    resourceVersion: 2,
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
    [other, { ...source, id: "93" }, { ...source, id: "94", pendingFor: "9" }],
  );
  expect(matches).toHaveLength(1);
  expect(matches[0]?.options.map((x) => x.id)).toEqual(["93"]);
});
test("旧内置步骤只读回显，升级后可显式替换同名操作，保留原始草稿", async () => {
  const original: Flow = {
    ...sample(),
    builtin: "send",
    inputs: {
      seconds: {
        type: "integer",
        required: false,
        default: 5,
        label: "核验时长",
      },
    },
    outputs: {},
    steps: [
      {
        id: "old",
        type: "open_qiwei",
        kind: "operation",
        input_mapping: {
          wait_seconds: { kind: "ref", value: "$params.seconds" },
        },
      },
    ],
  };
  const flow = ref(structuredClone(original));
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
    () => legacySteps,
  );
  const html = await renderToString(
    h(PluginActionEditor, {
      modelValue: flow.value,
      initialNode: "old",
      operations,
      resources: [],
    }),
  );
  expect(html).toContain("旧版步骤");
  expect(html).toContain("更换操作");
  expect(html).not.toContain("提取为动作参数");
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: "inputs", field: "动作格式" }),
  );
  expect(editor.upgrade()).toBe(true);
  expect(flow.value.inputs.seconds?.description).toBe("核验时长");
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: "old", field: "操作" }),
  );
  expect(editor.insert(0, "operation", "open_qiwei", "old")).toMatchObject({
    id: "old",
    input_mapping: {},
  });
  expect(flow.value.steps[0]).toEqual({
    id: "old",
    kind: "operation",
    type: "open_qiwei",
    input_mapping: {},
  });
  expect(editor.issues.value).toEqual([]);
  expect(original.steps[0]).toHaveProperty(
    "input_mapping.wait_seconds.value",
    "$params.seconds",
  );
});

test("TC-SAGE-017 插入位置统一在选择步骤时指定，默认显示字段名和步骤号", async () => {
  const html = await renderToString(
    h(PluginActionEditor, {
      modelValue: sample(),
      operations: [
        ...operations,
        { ...operations[1]!, id: "cv_contain", name: "模板验证" },
      ],
      resources: [],
    }),
  );
  expect(html.match(/添加步骤/g)?.length).toBe(1);
  expect(html).toContain("第 2 步 · 匹配位置");
  const blank = await renderToString(
    h(PluginActionEditor, {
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
  expect(html).not.toContain("$prev.find.output.match");
});
test("TC-SAGE-017 旧版专有步骤仅显示原参数并提示迁移", async () => {
  for (const [builtin, id] of [
    ["bind", "submit_account_binding_code"],
    ["exit", "confirm_sign_out"],
    ["send", "press_enter"],
  ] as const) {
    const flow: Flow = {
      ...sample(),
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
      h(PluginActionEditor, {
        modelValue: flow,
        initialNode: flow.steps[0]!.id,
        operations: [],
        resources: [],
      }),
    );
    expect(html).toContain("旧版步骤");
    expect(html).toContain("更换操作");
    expect(html).not.toContain("提交前再次核验");
  }
});
test("TC-SAGE-017 移动时间线按成员版排序，区分来源与目标的插件版", async () => {
  const base = {
    name: "检查工作台",
    id: "9",
    kind: "action" as const,
    modifiedAt: published.modifiedAt,
    publishedAt: published.modifiedAt,
  };
  const html = await renderToString(
    h(WorkTimeline, {
      items: [
        {
          ...base,
          version: 1,
          versionLabel: "ops-首次发布",
          memberVersion: 3,
          sourcePluginId: "default",
          sourceVersion: 12,
        },
        {
          ...base,
          version: 11,
          versionLabel: "default-较早",
          memberVersion: 2,
        },
      ],
      member: { ...published, version: 3 },
      dirty: false,
      canManage: true,
    }),
  );
  expect(html.indexOf("ops-首次发布")).toBeLessThan(
    html.indexOf("default-较早"),
  );
  expect(html).toContain("从 default v12 移入");
});
import LatestExecution from "../src/features/plugins/LatestExecution.vue";
test("TC-SAGE-017 绑定码提交仍待核验，系统调用无普通任务链接", async () => {
  const html = await renderToString(
    h(LatestExecution, {
      execution: {
        status: "submitted",
        version: 2,
        startedAt: published.modifiedAt,
        terminalId: "25",
      },
      workspaceId: "1",
      expanded: true,
    }),
  );
  expect(html).toContain("绑定码已提交，待核验");
  expect(html).toContain("终端 25");
  expect(html).not.toContain("fixed-tasks");
  expect(html).not.toContain("成功");
});
import { availableResources } from "../src/features/plugins/pinned-resources";
test("TC-SAGE-017 未发布动作移动后的待发布副本只对该草稿可见", () => {
  const image = {
    id: "31",
    version: 1,
    editRevision: 0,
    modifiedAt: published.modifiedAt,
    hasDraft: true,
    pendingFor: "9",
    definition: {
      name: "工作台",
      content: { type: "image" as const, png: "abc" },
    },
  };
  expect(availableResources([image], [], "9")).toEqual([image]);
  expect(availableResources([image], [], "11")).toEqual([]);
  expect(availableResources([image], undefined, "9")).toEqual([image]);
  expect(availableResources([image], undefined, undefined)).toEqual([]);
});
test("TC-SAGE-017 区分内置 v5 实际运行分支和初始版本", async () => {
  const row = {
    ...published,
    name: "发送企微消息",
    pluginId: "default",
    canManage: true,
    publishedVersion: 5,
    versionLabel: "内置 v5",
    builtin: "send" as const,
    baseline: {
      pluginVersion: 5 as const,
      manifestDigest: "a".repeat(64),
      branches: [1, 2].map((version) => ({
        version,
        file: "source-" + version,
        digest: "b".repeat(64),
      })),
      template: true,
    },
  };
  const html = await renderToString(
    h(WorkMembers, { workspaceId: "1", section: "actions", items: [row] }),
  );
  expect(html).toContain("v1 / v2");
  expect(html).toContain("初始版本");
});
test("TC-SAGE-017 复制资源升级后精确取回随动作发布的 v1，跳过无关快照", async () => {
  const flow = sample();
  const step = flow.steps[1]!;
  if (step.kind === "condition") throw new Error();
  step.input_mapping.resource = {
    kind: "resource",
    resourceId: "776",
    resourceVersion: 1,
  };
  const copy = {
    id: "776",
    version: 1,
    editRevision: 0,
    modifiedAt: published.modifiedAt,
    hasDraft: false,
    definition: {
      name: "工作台",
      content: { type: "image" as const, png: "abc" },
    },
  };
  const api = {
    history: vi.fn().mockResolvedValue({
      items: [
        { kind: "resource", id: "776", memberVersion: 2, version: 5 },
        {
          kind: "action",
          id: "320",
          memberVersion: 1,
          version: 4,
          resources: [{ id: "778", version: 1 }],
        },
        {
          kind: "action",
          id: "9",
          memberVersion: 2,
          version: 3,
          resources: [{ id: "776", version: 1 }],
        },
      ],
      nextCursor: null,
    }),
    detail: vi.fn().mockResolvedValue({
      ...detail,
      id: "ops",
      publishedVersion: 3,
      resources: [copy],
    }),
  };
  const signal = new AbortController().signal;
  const fixed = await readPinnedResources(
    api,
    "1",
    "ops",
    flow,
    [{ ...copy, version: 2 }],
    "token",
    signal,
  );
  expect(fixed).toEqual([copy]);
  expect(api.detail).toHaveBeenCalledTimes(1);
  expect(api.detail).toHaveBeenCalledWith("token", "1", "ops", signal, 3);
});

test("TC-SAGE-017 资源副本的首次发布来自动作，后续快照去重且不沿用动作迁移信息", async () => {
  const member = {
    ...published,
    id: "91",
    version: 2,
    definition: {
      name: "新版模板",
      content: { type: "image" as const, png: "ab" },
    },
  };
  const carried = {
    id: "101",
    kind: "action" as const,
    name: "移动的动作",
    version: 1,
    memberVersion: 4,
    versionLabel: "ops-首次复制",
    modifiedAt: published.modifiedAt,
    publishedAt: published.modifiedAt,
    sourcePluginId: "default",
    sourceVersion: 17,
    resources: [
      { id: "91", version: 1 },
      { id: "92", version: 1 },
    ],
  };
  const current = {
    id: "91",
    kind: "resource" as const,
    name: "新版模板",
    version: 3,
    memberVersion: 2,
    versionLabel: "ops-直接发布",
    modifiedAt: published.modifiedAt,
    publishedAt: published.modifiedAt,
    resources: [{ id: "91", version: 2 }],
  };
  const items = [
    current,
    { ...carried, version: 2, versionLabel: "ops-重复快照" },
    carried,
  ];
  const html = await renderToString(
    h(WorkTimeline, { member, items, dirty: false, canManage: true }),
  );
  expect(html).toContain("ops-首次复制");
  expect(html).not.toContain("ops-重复快照");
  expect(html).not.toContain("default");
  expect(html.match(/查看内容/g)).toHaveLength(2);
  expect(html).toContain("还原到草稿");
  const picker = await renderToString(
    h(WorkTimeline, {
      items,
      dirty: false,
      resourcePicker: true,
      canManage: true,
    }),
  );
  expect(picker.match(/选择此版本/g)).toHaveLength(3);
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
      builtin,
      inputs: {
        button: { type: "string", required: true, default: "打开会话" },
      },
      steps: [
        {
          id: "check",
          kind: "loop",
          type: op.id,
          input_mapping: { target: { kind: "ref", value: "$input.button" } },
          loop: { repeat: 2, until: "ready" },
        },
      ],
      outputs: {},
    };
    const editor = useActionFlow(
      ref(flow),
      () => [op],
      () => [],
    );
    expect(editor.issues.value.map((i) => i.field)).toEqual(
      builtin ? ["动作格式"] : [],
    );
    expect(editor.produced(flow.steps[0]!).map((o) => o.path)).toContain(
      "$prev.check.output.ready",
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
    expect(html).toContain("ready 为真时退出");
    expect(html).not.toContain("note 为真时退出");
    expect(html).toContain("target");
    expect(html).not.toContain("核验超时");
    expect(html).not.toContain("已授权收件人");
    flow.inputs.button!.default = "保存文件";
    expect(await render()).toContain("ready 为真时退出");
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
    h(PluginActionEditor, {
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
    version: 1,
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
  if (find.kind !== "loop") throw Error();
  const editor = useActionFlow(
    flow,
    () => catalog,
    () => images,
    () => legacySteps,
  );
  const click = JSON.stringify(flow.value.steps[2]);
  for (const image of images) {
    find.input_mapping.resource = {
      kind: "resource",
      resourceId: image.id,
      resourceVersion: image.version,
    };
    expect(editor.issues.value.map((i) => i.field)).toEqual(["动作格式"]);
    expect(editor.sources("press", "match")).toContainEqual({
      id: "find",
      path: "$prev.find.output.match",
      type: "match",
    });
    const html = await renderToString(
      h(PluginActionEditor, {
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
  find.loop.until = "match";
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({
      id: "find",
      field: "提前退出",
    }),
  );
});

test("执行记录按调用路径区分同名步骤并单列尝试数、实际分支", async () => {
  const html = await renderToString(
    h(ExecutionSteps, {
      steps: [
        {
          stepId: "find",
          path: ["route", "check"],
          attempts: 3,
          iteration: 0,
          durationMs: 800,
          status: "failed",
          failFast: false,
        },
        {
          stepId: "route",
          conditionMet: false,
          iteration: 0,
          durationMs: 910,
          status: "success",
          failFast: true,
        },
      ],
    }),
  );
  expect(html).toContain("route / check / find");
  expect(html).toContain("尝试 3 次");
  expect(html).toContain("不成立分支");
  expect(html).toContain("失败后继续");
});

test("TC-030 三种步骤共用等待与失败策略，仅只读操作提供独立重试", async () => {
  const flow: Flow = {
    ...sample(),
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
  expect(editor.insert(0, "loop", "cv_locate")).toBeUndefined();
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

import type { Action } from "../src/features/plugins/action-flow";
const fragment: Action = {
  id: "601",
  version: 3,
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
    outputs: {
      score: {
        type: "number",
        source: "$inside.output.confidence",
        description: "入口匹配分数",
      },
    },
  },
};
test("固定子动作版本并只暴露声明，按调用隔离，缺失的版本不会换成最新版", async () => {
  const flow = ref<Flow>({
    ...sample(),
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
    undefined,
    () => [fragment],
  );
  const first = editor.insert(0, "action_ref", "601:3");
  if (first?.kind !== "action_ref") throw Error("未添加子动作");
  expect(first.action_ref).toEqual({ action_id: "601", version: 3 });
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
  first.action_ref.version = 2;
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ id: first.id, field: "子动作" }),
  );
});

test("条件分支仅可引用本侧前序和主线前序，汇合输出覆盖所有返回路径，复制保留本地引用", async () => {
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
          outputs: { found: { type: "boolean", description: "入口可用" } },
          on_true: {
            action: "run",
            steps: [
              {
                kind: "action_ref",
                id: "ask",
                action_ref: { action_id: "601", version: 3 },
                input_mapping: { threshold: { kind: "literal", value: 0.9 } },
              },
            ],
            output_mapping: { found: { kind: "ref", value: "$ask.successed" } },
          },
          on_false: { action: "continue" },
        },
      },
    ],
    outputs: {
      ok: {
        type: "boolean",
        source: "$gate.output.found",
        description: "已找到入口",
      },
    },
  });
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
    undefined,
    () => [fragment],
  );
  const node = flow.value.steps[0]!;
  if (node.kind !== "condition") throw Error();
  expect(editor.issues.value).toEqual([
    expect.objectContaining({ id: "gate", field: "不成立 · found" }),
  ]);
  node.condition.on_false.output_mapping = {
    found: { kind: "ref", value: "$ask.successed" },
  };
  expect(editor.issues.value).toHaveLength(1);
  node.condition.on_false.output_mapping.found = {
    kind: "literal",
    value: false,
  };
  expect(editor.issues.value).toEqual([]);
  expect(editor.sources("outputs").map((s) => s.path)).not.toContain(
    "$ask.successed",
  );
  const second = editor.copy(node.id);
  if (second?.kind !== "condition") throw Error();
  expect(second.condition.on_true.steps?.[0]?.id).not.toBe("ask");
  expect(editor.issues.value).toEqual([]);
  expect(editor.consumers("$ask.successed")).toEqual([
    { id: "gate", field: "成立 · found" },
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
  expect(html).toContain("添加汇合输出");
  expect(html).toContain("添加成立分支步骤");
  expect(html).toContain("包含");
  expect(html).not.toContain("跳过指定步骤");
});

import { readPinnedFragments } from "../src/features/plugins/pinned-resources";
test("读取历史片段按插件版本固定，条件分支也收集，忽略同名和未发布草稿", async () => {
  const flow: Flow = {
    ...sample(),
    kind: "action",
    steps: [
      {
        id: "gate",
        kind: "condition",
        condition: {
          logic: "and",
          clauses: [],
          on_true: {
            action: "run",
            steps: [
              {
                id: "check",
                kind: "action_ref",
                action_ref: { action_id: "601", version: 3 },
                input_mapping: {},
              },
            ],
          },
          on_false: { action: "continue" },
        },
      },
    ],
  };
  const result = await readPinnedFragments(
    {
      async history() {
        return {
          items: [
            {
              id: "601",
              name: "检查入口",
              kind: "action",
              version: 9,
              memberVersion: 3,
              modifiedAt: "",
              publishedAt: "",
              versionLabel: "",
            },
          ],
          nextCursor: null,
        };
      },
      async detail(_token, _workspace, _plugin, _signal, version) {
        expect(version).toBe(9);
        return {
          id: "default",
          publishedVersion: 9,
          versionLabel: null,
          hasDraft: false,
          canManage: true,
          actionCount: 1,
          resourceCount: 0,
          actions: [fragment],
          resources: [],
        };
      },
    },
    "1",
    "default",
    flow,
    [{ ...fragment, version: 4 }],
    "token",
    new AbortController().signal,
  );
  expect(result).toEqual([fragment]);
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
      { id: "open", kind: "operation", type: "open_qiwei", input_mapping: {} },
    ],
    outputs: {
      copy: { type: "string", required: false, source: "$input.note" },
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

test("数组与对象按声明传给子动作及任务，默认值编辑互不串用", async () => {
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
        action_ref: { action_id: "601", version: 3 },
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
    undefined,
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
  const task = {
    id: "1",
    version: 1,
    pluginVersion: 1,
    pluginId: "default",
    name: "筛选",
    environment: "wecom" as const,
    inputs,
  };
  const values = flowDefaults(task);
  if (!Array.isArray(values.tags)) throw Error();
  values.tags.push("普通");
  expect(flowDefaults(task).tags).toEqual(["VIP"]);
  expect(flowCommand(task, "2", "3", values).inputs.customer).toEqual({
    active: false,
  });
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
            action: "run",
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
  expect(editor.sources("next", "match").map((o) => o.path)).toEqual([
    "$find.output.match",
  ]);
  if (gate.kind !== "condition") throw Error();
  const press = gate.condition.on_true.steps![0]!;
  if (press.kind !== "operation") throw Error();
  press.input_mapping.match = { kind: "ref", value: "$find.output.match" };
  expect(editor.sources("press","match").map(o=>o.path)).toEqual(["$find.output.match"]);
  expect(editor.sources("next","match")).toEqual([]);
});

test("仅显式升级旧定义，遇到循环或旧状态保持原样并指出迁移步骤", () => {
  const flow = ref(sample());
  const editor = useActionFlow(
    flow,
    () => operations,
    () => [],
  );
  expect(editor.upgradeBlock.value).toContain("find");
  expect(editor.upgrade()).toBe(false);
  expect(flow.value).toEqual(sample());
  flow.value.steps[1] = {
    kind: "operation",
    id: "find",
    type: "cv_locate",
    input_mapping: { confidence: { kind: "ref", value: "$params.threshold" } },
  };
  expect(editor.upgrade()).toBe(true);
  expect(flow.value.kind).toBe("action");
  expect(flow.value.steps[1]).toMatchObject({
    input_mapping: { confidence: { value: "$input.threshold" } },
  });
  expect(flow.value.steps[2]).toMatchObject({
    input_mapping: { match: { value: "$find.output.match" } },
  });
  expect(flow.value.outputs.clicked?.source).toBe("$press.successed");
});

test.each(["send", "bind", "exit"] as const)(
  "系统入口 %s 按普通动作映射、排序、复制、替换与删除，旧步骤标识无特权",
  async (builtin) => {
    const flow = ref<Flow>({
      name: "检查窗口",
      environment: "wecom",
      kind: "action",
      builtin,
      inputs: {
        threshold: {
          type: "number",
          required: true,
          default: 0.9,
          description: "最低置信度",
        },
      },
      outputs: {
        found: {
          type: "boolean",
          source: "$verify_foreground.successed",
          description: "已找到窗口",
        },
      },
      steps: [
        {
          id: "verify_foreground",
          kind: "operation",
          type: "cv_locate",
          fail_fast: false,
          input_mapping: {
            confidence: { kind: "ref", value: "$input.threshold" },
          },
        },
        {
          id: "verify_" + builtin + "_session",
          kind: "operation",
          type: "open_qiwei",
          fail_fast: false,
          input_mapping: {},
        },
      ],
    });
    const ops = [
      ...operations,
      { ...operations[0]!, id: "check_session_active", retry: "read_only" },
    ];
    const editor = useActionFlow(
      flow,
      () => ops,
      () => [],
      () => legacySteps,
    );
    expect(editor.issues.value).toEqual([]);
    const check = editor.insert(0, "operation", "check_session_active")!;
    expect(check.id).toBe("check_session_active");
    check.fail_fast = false;
    expect(editor.canRetry(check)).toBe(true);
    editor.move(check.id, 1);
    const copy = editor.copy(check.id)!;
    editor.remove(check.id);
    expect(editor.insert(1, "condition", "condition", copy.id)?.kind).toBe(
      "condition",
    );
    editor.remove(copy.id);
    expect(editor.issues.value).toEqual([]);
    const html = await renderToString(
      h(PluginActionEditor, {
        modelValue: flow.value,
        initialNode: "inputs",
        operations: ops,
        resources: [],
      }),
    );
    expect(html).toContain("添加输入");
    expect(html).not.toContain("入口提供");
    expect(html).not.toContain("只能放在第一步");
  },
);
test("旧动作不展示只有新版操作能产生的字段，升级定义后可用", () => {
  const flow = ref(sample());
  const registry = [
    { ...operations[0]!, outputs: { activated: "boolean" } },
    {
      ...operations[0]!,
      id: "key_input",
      inputs: {
        key: { type: "string", required: true },
        count: { type: "integer", required: false },
        interval_ms: { type: "integer", required: false },
      },
      outputs: { count: "integer" },
    },
  ] as Operation[];
  const editor = useActionFlow(
    flow,
    () => registry,
    () => [],
  );
  const paths = () => editor.produced(flow.value.steps[0]!).map((o) => o.path);
  expect(paths()).not.toContain("$prev.open.output.activated");
  expect(Object.keys(editor.operation("key_input")!.inputs)).toEqual(["key"]);
  expect(editor.operation("key_input")!.outputs).toEqual({});
  flow.value.kind = "action";
  expect(paths()).toContain("$open.output.activated");
  expect(editor.operation("key_input")!.inputs.count).toBeDefined();
});

import { operationGroups } from "../src/features/plugins/work-labels";
test("TC-SAGE-017 旧动作不提供新版定位，普通动作可定位点击，Enter 仅供授权提交", () => {
  const ops = [
    ...operations,
    { ...operations[1]!, id: "uia_locate" },
    {
      ...operations[1]!,
      id: "key_input",
      inputs: {
        key: { type: "string", required: true, enum: ["left", "enter"] },
        count: { type: "integer", required: false, minimum: 1, maximum: 10 },
      },
    },
  ] as Operation[];
  const flow = ref(sample());
  const editor = useActionFlow(
    flow,
    () => ops,
    () => [],
  );
  const ids = () =>
    operationGroups(ops, flow.value).flatMap((g) => g.items.map((o) => o.id));
  const keys = () => editor.operation("key_input")!.inputs.key!.enum;
  expect(ids()).not.toContain("uia_locate");
  expect(keys()).toEqual(["left"]);
  flow.value = {
    ...flow.value,
    kind: "action",
    inputs: {},
    outputs: {},
    steps: [],
  };
  expect(ids()).toEqual(expect.arrayContaining(["uia_locate", "click"]));
  expect(keys()).toEqual(["left"]);
  flow.value.builtin = "bind";
  expect(keys()).toContain("enter");
  flow.value.builtin = "send";
  expect(keys()).toContain("enter");
  const step = editor.insert(0, "operation", "key_input");
  if (step?.kind !== "operation") throw Error("按键步骤缺失");
  step.input_mapping = {
    key: { kind: "literal", value: "enter" },
    count: { kind: "literal", value: 2 },
  };
  expect(editor.issues.value).toContainEqual(
    expect.objectContaining({ field: "count" }),
  );
  step.input_mapping.count = { kind: "literal", value: 1 };
  expect(editor.issues.value).toEqual([]);
});

test("TC-SAGE-017 按控件属性定位显示名称、角色与窗口范围，允许映射动作输入", async () => {
  const flow = ref<Flow>({
    ...sample(),
    kind: "action",
    steps: [],
    outputs: {},
    inputs: {
      target: { type: "string", required: true, description: "目标名称" },
    },
  });
  const locate: Operation = {
    ...operations[1]!,
    id: "uia_locate",
    inputs: {
      role: { type: "string", required: true },
      name: { type: "string", required: true },
      scope: {
        type: "string",
        required: false,
        enum: ["workbench", "sidebar"],
      },
      name_match: {
        type: "string",
        required: false,
        enum: ["exact", "prefix"],
      },
    },
  };
  const editor = useActionFlow(
    flow,
    () => [locate, ...operations],
    () => [],
  );
  const step = editor.insert(0, "operation", "uia_locate");
  if (step?.kind !== "operation") throw Error("缺少定位步骤");
  step.input_mapping = {
    name: { kind: "ref", value: "$input.target" },
    role: { kind: "literal", value: "Button" },
    scope: { kind: "literal", value: "sidebar" },
    name_match: { kind: "literal", value: "prefix" },
  };
  const html = await renderToString(
    h(FlowMappings, {
      modelValue: step,
      op: locate,
      resources: [],
      sources: editor.sources,
    }),
  );
  for (const value of [
    "控件角色来源",
    "控件名称来源",
    "$input.target",
    "窗口范围来源",
    "侧边栏",
    "前缀匹配",
  ])
    expect(html).toContain(value);
  const press = editor.insert(1, "operation", "click")!;
  expect(editor.sources(press.id, "match").map((item) => item.path)).toEqual([
    "$uia_locate.output.match",
  ]);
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
        { ...operations[1]!, id: "send_webhook", name: "发送 Webhook 通知" },
      ],
    }),
  );
  expect(html).toContain("预先批准");
  expect(html).toContain("接入企业微信");
});

test.each(["double_click", "right_click"])(
  "%s 引用定位结果时遵循三秒有效期",
  (type) => {
    const flow = ref<Flow>({ ...sample(), kind: "action" });
    const step = flow.value.steps[2]!;
    if (step.kind !== "operation") throw Error();
    step.type = type;
    step.input_mapping.match = { kind: "ref", value: "$find.output.match" };
    step.pre_wait_ms = 3000;
    const editor = useActionFlow(
      flow,
      () => [...operations, { ...operations[2]!, id: type }],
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
  for (let i = 0; i < 65; i++) editor.insert(i, "operation", "open_qiwei");
  expect(flow.value.steps).toHaveLength(64);
});

test("按识别方式选择定位字段，切换时清除无效映射并检查组合限制", () => {
  const flow = ref<Flow>({
    ...sample(),
    kind: "action",
    steps: [],
    inputs: {},
    outputs: {},
  });
  const op: Operation = {
    ...operations[1]!,
    id: "locate",
    inputs: {
      by: {
        type: "string",
        enum: ["image", "text_image", "control"],
        required: true,
      },
      resource: { type: "image", required: false },
      region: { type: "region", required: false },
      confidence: { type: "number", required: false },
      blur: { type: "integer", required: false },
      name: { type: "string", required: false },
      role: { type: "string", required: false },
    },
  };
  const editor = useActionFlow(
    flow,
    () => [op],
    () => [],
  );
  const step = editor.insert(0, "operation", "locate")!;
  if (step.kind !== "operation") throw Error();
  expect(step.input_mapping.by).toEqual({ kind: "literal", value: "image" });
  expect(editor.issues.value.map((i) => i.field).sort()).toEqual([
    "confidence",
    "region",
    "resource",
  ]);
  expect(editor.target(step)?.inputs).not.toHaveProperty("blur");
  setRecognitionMode(step, "text_image");
  step.input_mapping.blur = { kind: "literal", value: 2 };
  expect(editor.issues.value.some((i) => i.field === "blur")).toBe(true);
  setRecognitionMode(step, "control");
  expect(step.input_mapping).toEqual({
    by: { kind: "literal", value: "control" },
  });
  expect(editor.issues.value.map((i) => i.field).sort()).toEqual([
    "name",
    "role",
  ]);
});

test("条件仅重读紧邻的必需只读步骤，检查间隔、继续等待来源与重试冲突", async () => {
  const flow = ref<Flow>({
    kind: "action",
    name: "等待",
    environment: "wecom",
    inputs: {},
    outputs: {},
    steps: [
      { id: "first", kind: "operation", type: "read_login", input_mapping: {} },
      { id: "press", kind: "operation", type: "click", input_mapping: {} },
      { id: "last", kind: "operation", type: "read_login", input_mapping: {} },
      {
        id: "gate",
        kind: "condition",
        condition: {
          logic: "and",
          clauses: [{ source: "$last.output.logged_in", operator: "is_true" }],
          on_true: { action: "continue" },
          on_false: { action: "stop_failure" },
          sample: {
            steps: ["last"],
            limit: 3,
            interval_ms: 300,
            timeout_ms: 2000,
            while: [
              { source: "$first.output.logged_in", operator: "is_false" },
            ],
          },
        },
      },
    ],
  });
  const ops: Operation[] = [
    {
      ...operations[0]!,
      id: "read_login",
      outputs: { logged_in: "boolean" },
      retry: "read_only",
    },
    { ...operations[2]!, inputs: {} },
  ];
  const editor = useActionFlow(
    flow,
    () => ops,
    () => [],
  );
  expect(editor.issues.value).toEqual([]);
  expect(editor.consumers("$first.output.logged_in")).toEqual([
    { id: "gate", field: "继续等待 1" },
  ]);
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow.value,
      operations: ops,
      resources: [],
      initialNode: "gate",
    }),
  );
  expect(html).toContain("等待条件成立");
  expect(html).toContain("最大采样轮数");
  expect(html.match(/sample-node/g)).toHaveLength(2);
  const gate = flow.value.steps[3]!;
  if (gate.kind !== "condition") throw Error();
  const config = gate.condition.sample!;
  config.interval_ms = 99;
  expect(editor.issues.value[0]?.field).toBe("采样");
  config.interval_ms = 300;
  config.steps = ["first", "press", "last"];
  expect(editor.issues.value[0]?.field).toBe("采样");
  config.steps = ["last"];
  config.while![0]!.source = "$missing.output.value";
  expect(editor.issues.value[0]?.field).toBe("继续等待 1");
  delete config.while;
  Object.assign(flow.value.steps[2]!, { retry_count: 1 });
  expect(editor.issues.value.some((i) => i.field === "采样")).toBe(true);
});

test("下架的历史定位步骤仍可检查原始常量、引用和资源版本", async () => {
  const flow: Flow = {
    ...sample(),
    kind: "action",
    steps: [
      {
        id: "legacy",
        kind: "operation",
        type: "cv_text_locate",
        input_mapping: {
          resource: { kind: "resource", resourceId: "92", resourceVersion: 5 },
          confidence: { kind: "ref", value: "$input.threshold" },
          threshold: { kind: "literal", value: 123 },
        },
      },
    ],
  };
  const html = await renderToString(
    h(ActionFlowEditor, {
      modelValue: flow,
      operations: [],
      resources: [],
      initialNode: "legacy",
      readOnly: true,
    }),
  );
  expect(html).toContain("原有参数（只读）");
  expect(html).toContain("$input.threshold");
  expect(html).toContain("92 · v5");
  expect(html).toContain("123");
});

test("多个可用来源不擅自绑定片段参数", () => {
  const flow = ref<Flow>({
    ...sample(),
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
    undefined,
    () => [fragment],
  );
  const first = editor.insert(0, "action_ref", "601:3");
  if (first?.kind !== "action_ref") throw Error();
  expect(first.input_mapping).toEqual({});
  expect(editor.issues.value[0]?.field).toBe("threshold");
});

test("定位详情按当前方式说明参数，默认图片不出现控件属性", async () => {
  const { default: WorkOperationDetail } =
    await import("../src/features/plugins/WorkOperationDetail.vue");
  const op: Operation = {
    ...operations[1]!,
    id: "locate",
    inputs: {
      by: { type: "string", required: true, enum: ["image", "control"] },
      resource: { type: "image", required: false },
      role: { type: "string", required: false },
    },
  };
  const html = await renderToString(
    h(WorkOperationDetail, { op, scope: "通用" }),
  );
  expect(html).toContain("预览识别方式");
  expect(html).toContain("图片模板");
  expect(html).not.toContain("控件角色");
});

test("仅显式升级未改动的旧整包时确认四个已发布入口", async () => {
  const scope = effectScope();
  const plugin = {
    ...initialPlugin,
    publishedVersion: 1,
    actions: initialPlugin.actions.filter(a => a.definition.builtin !== "bind_login").map((a) => ({
      ...a,
      version: 1,
      editRevision: 0,
    })),
  };
  const publish = vi
    .fn()
    .mockResolvedValue({ versionLabel: "default-v2", version: 2 });
  const page = scope.run(() =>
    useWorkPlugin(
      session(),
      { detail: vi.fn().mockResolvedValue(plugin), publish },
      "1",
      "default",
    ),
  )!;
  await page.refresh();
  await page.submit("publish");
  expect(publish).not.toHaveBeenCalled();
  await page.submit("upgrade");
  expect(publish).toHaveBeenCalledTimes(1);
  expect(publish.mock.calls[0]![2]).toMatchObject({
    baseVersion: 1,
    accessRevision: "5",
    id: "1",
    entryRevisions: plugin.actions.map(({ id }) => ({ id, editRevision: 0 })),
  });
  page.result.value!.hasDraft = true;
  await page.submit("upgrade");
  expect(publish).toHaveBeenCalledTimes(1);
  scope.stop();
});

test.each([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])("v%i 升级对应内置动作，保留扫码动作、其他动作和片段并拒绝覆盖改动", async (version) => {
  const scope = effectScope();
  const plugin: import("../src/features/plugins/action-flow").Detail = structuredClone(initialPlugin);
  plugin.publishedVersion = version;
  plugin.actions = plugin.actions.map((item, index) => ({
    ...item, id: ["1", "24", "2", "17", "3"][index]!,
    version: [Math.max(2, version - 3), 1, version >= 6 ? version - 1 : version, 2, 2][index]!, editRevision: 0,
  }));
  for (let id = 18; id <= 23; id++) plugin.actions.push({
    ...published, id: String(id), version: id === 19 ? (version >= 11 ? version - 6 : Math.min(4, Math.max(1,version - 5))) : (id === 20 && version >= 10) || (id === 21 && version >= 11) ? 2 : 1, editRevision: 0, hasDraft: false,
    definition: { ...sample(), kind: "sub_action" },
  });
  const publish = vi.fn().mockResolvedValue({ versionLabel: "default-v" + (version + 1), version: version + 1 });
  const page = scope.run(() => useWorkPlugin(session(), {
    detail: vi.fn().mockResolvedValue(plugin), publish,
  }, "1", "default"))!;
  await page.refresh();
  await page.submit("upgrade");
  expect(publish).toHaveBeenCalledTimes(1);
  expect(publish.mock.calls[0]![2]).toMatchObject({
    baseVersion: version, id: version >= 5 ? "1" : "2", editRevision: 0,
    entryRevisions: plugin.actions.map(({ id }) => ({ id, editRevision: 0 })),
  });
  const login = page.result.value!.actions[1]!;
  login.hasDraft = true;
  await page.submit("upgrade");
  login.hasDraft = false;
  login.version = 2;
  await page.submit("upgrade");
  expect(publish).toHaveBeenCalledTimes(1);
  scope.stop();
});

test("已有四个动作和六个片段的 v2 升级时只从绑定发起，确认全部现有版本", async () => {
  const scope = effectScope();
  const plugin: import("../src/features/plugins/action-flow").Detail = structuredClone(initialPlugin);
  plugin.publishedVersion = 2;
  plugin.actions = plugin.actions.filter(a => a.definition.builtin !== "bind_login").map((item, index) => ({
    ...item, id: ["1","2","17","3"][index]!, version: 2, editRevision: 0,
  }));
  for (let id = 18; id <= 23; id++) plugin.actions.push({
    ...published, id: String(id), version: 1, editRevision: 0, hasDraft: false,
    definition: { ...sample(), kind: "sub_action" },
  });
  const publish = vi.fn().mockResolvedValue({ versionLabel: "default-v3", version: 3 });
  const page = scope.run(() => useWorkPlugin(session(), {
    detail: vi.fn().mockResolvedValue(plugin), publish,
  }, "1", "default"))!;
  await page.refresh();
  await page.submit("upgrade");
  expect(publish).toHaveBeenCalledTimes(1);
  expect(publish.mock.calls[0]![2]).toMatchObject({
    baseVersion: 2, id: "2", editRevision: 0,
    entryRevisions: plugin.actions.map(({id}) => ({ id, editRevision: 0 })),
  });
  page.result.value!.actions[5]!.hasDraft = true;
  await page.submit("upgrade");
  expect(publish).toHaveBeenCalledTimes(1);
  scope.stop();
});

test("入口按所引用的片段版本合并资源，草稿和其他版本不可代替", () => {
  const plugin: import("../src/features/plugins/action-flow").Detail =
    structuredClone(initialPlugin);
  plugin.publishedVersion = 2;
  const entry = plugin.actions[0]!.definition;
  entry.steps = ["one", "two"].map((id) => ({
    kind: "action_ref",
    id,
    action_ref: { action_id: "19", version: 1 },
    input_mapping: {},
  }));
  const piece = {
    ...published,
    id: "19",
    version: 1,
    definition: { ...sample(), kind: "sub_action" as const },
  };
  piece.definition.steps = [
    {
      id: "find",
      kind: "operation",
      type: "locate",
      input_mapping: {
        resource: { kind: "resource", resourceId: "4", resourceVersion: 2 },
      },
    },
  ];
  plugin.actions.push(piece);
  expect(entryDependencies(plugin, entry)).toMatchObject({
    complete: true,
    pins: [{ key: "4/2" }],
  });
  piece.hasDraft = true;
  expect(entryDependencies(plugin, entry)).toEqual({
    complete: false,
    pins: [],
  });
  piece.hasDraft = false;
  piece.version = 2;
  expect(entryDependencies(plugin, entry)).toEqual({
    complete: false,
    pins: [],
  });
});

test("候选定位只展示所选模式的字段，检测重名和缺失值", () => {
  const flow=ref<Flow>({...sample(),kind:"action",steps:[],inputs:{},outputs:{}});
  const op: Operation = {
    ...operations[1]!, id: "locate_any",
    inputs:{
      by:{type:"string",required:true,enum:["control","image"]},
      name:{type:"string",required:true},name2:{type:"string",required:true},
      role:{type:"string",required:false},role2:{type:"string",required:false},
      scope:{type:"string",required:false},
      resource2:{type:"image",required:false},
      crop_left2:{type:"integer",required:false},crop_right2:{type:"integer",required:false},
    },
  };
  const editor=useActionFlow(flow,()=>[op],()=>[]);
  const step=editor.insert(0,"operation","locate_any")!;
  if(step.kind!=="operation") throw Error();
  setRecognitionMode(step,"control");
  expect(editor.target(step)?.inputs.role2?.required).toBe(true);
  expect(editor.target(step)?.inputs.resource2).toBeUndefined();
  step.input_mapping.name={kind:"literal",value:"验证"};
  step.input_mapping.name2={kind:"literal",value:"验证"};
  expect(editor.issues.value.some(i=>i.field==="name2")).toBe(true);
  step.input_mapping.role={kind:"literal",value:"Button"};
  step.input_mapping.name2={kind:"literal",value:"重新认证"};
  setRecognitionMode(step,"image");
  expect(step.input_mapping.role).toBeUndefined();
  expect(editor.target(step)?.inputs.resource2?.required).toBe(true);
  step.input_mapping.crop_left2={kind:"literal",value:20};
  expect(editor.issues.value.some(i=>i.field==="crop_left2")).toBe(true);
});
