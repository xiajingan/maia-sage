// TC-SAGE-017
import { expect, test } from "vitest";
import { ref } from "vue";
import type { Asset, Template } from "../src/api/automation";
import { followupTemplate } from "../src/features/automation/followup";
import {
  actionBindings,
  acceptsTemplate,
  controlLabels,
  controlGroups,
} from "../src/features/automation/template-bindings";
import {
  type Flow,
  type Operation,
  useActionFlow,
} from "../src/features/actions/action-flow";

function asset(id: string, definition: Flow | Template, draft = false): Asset {
  return {
    id,
    kind: "steps" in definition ? "action" : "template",
    published: !draft,
    definition,
    name: definition.name,
    canManage: true,
    system: false,
    delivery: "none",
    ownerUserId: "1",
    sharedUserIds: [],
    editRevision: 1,
    modifiedAt: "2026-12-30T00:00:00.000Z",
    hasDraft: draft,
  };
}
const follow: Template = {
  ...followupTemplate("跟进表"),
  mainAction: { id: "35" },
};
const bind: Template = {
  environment: "wecom",
  name: "核验表",
  mainAction: { id: "2" },
  components: [
    {
      id: "code",
      type: "input",
      label: "我的绑定码",
      required: true,
      reloginLabel: "重新核验绑定码",
    },
    { id: "extra", type: "input", label: "备注" },
    { id: "submit", type: "button", action: "bind", label: "确认" },
  ],
};
function flow(child?: string): Flow {
  return {
    name: "跟进动作",
    kind: "action",
    environment: "wecom",
    inputs: { notes: { type: "string", required: true } },
    outputs: {},
    steps: child
      ? [
          {
            id: "call",
            kind: "action_ref",
            action_ref: { action_id: child },
            input_mapping: {},
          },
        ]
      : [],
  };
}
test("主动作不可重复分配，已发布模板优先，已保存的本人草稿可先联编", () => {
  const newer = { ...follow, name: "新的跟进表", mainAction: { id: "36" } };
  const directory = actionBindings([
    {
      ...asset("34", newer, true),
      published: true,
      publishedDefinition: follow,
    },
    asset("35", flow()),
    asset("36", flow(), true),
  ]);
  expect(directory.occupied.get("35")?.template.name).toBe("跟进表");
  expect(directory.occupied.get("36")?.draft).toBe(true);
  expect(
    directory.mainActions.find((item) => item.id === "36")?.published,
  ).toBe(false);
  expect(directory.linked("35")[0]?.draft).toBe(false);
  expect(directory.linked("36")[0]?.draft).toBe(true);
});
test("跟进解绑后释放原主动作，重新选择仅开放新主动作对应的页面控件", () => {
  const template = structuredClone(follow);
  const directory = () => actionBindings([
    asset("34", template),
    asset("35", flow()),
    asset("36", flow()),
  ]);
  expect(directory().controls("35", flow()).followup_submit).toBe("提交并完成");
  template.mainAction = null;
  expect(directory().occupied.has("35")).toBe(false);
  expect(directory().controls("35", flow()).followup_submit).toBeUndefined();
  expect(acceptsTemplate(template, flow())).toBe(true);
  template.mainAction = { id: "36" };
  expect([...directory().occupied.keys()]).toEqual(["36"]);
  expect(directory().controls("35", flow()).followup_notes).toBeUndefined();
  expect(directory().controls("36", flow()).followup_notes).toBe("跟进内容");
  expect(directory().controls("36", flow()).followup_submit).toBe("提交并完成");
});

test("同一子动作取各模板可定位控件交集，间接引用与草稿也生效", () => {
  const child = { ...flow(), kind: "sub_action" as const };
  const directory = actionBindings([
    asset("33", bind),
    asset("34", follow, true),
    asset("35", flow("40"), true),
    asset("40", { ...flow("41"), kind: "sub_action" }),
    asset("2", flow("41")),
    asset("41", child),
  ]);
  expect(directory.linked("41")).toHaveLength(2);
  expect(controlLabels(child, directory.linked("41"))).toEqual({});
  expect(
    controlLabels({ ...flow(), builtin: "bind" }, directory.linked("2")),
  ).toEqual({ code: "我的绑定码" });
  expect(controlLabels(flow(), directory.linked("35"))).toEqual({
    chat: "打开会话（工作台）",
    sidebar_chat: "打开会话（侧栏）",
    sidebar_app: "侧栏应用",
    followup_notes: "跟进内容",
    followup_submit: "提交并完成",
  });
});
test("跟进按完成按钮和输入映射定位，失效后无法沿用旧控件，未绑定动作看不到其他页面", () => {
  const template = structuredClone(follow);
  const field = template.components.find((c) => c.id === "notes")!;
  field.label = "联系情况";
  const labels = () =>
    controlLabels(flow(), actionBindings([asset("34", template)]).linked("35"));
  expect(labels().followup_notes).toEqual("联系情况");
  template.bindings!.find((b) => b.button === "submit")!.inputs.notes =
    "unknown.value";
  expect(labels().followup_notes).toBeUndefined();
  expect(controlLabels(flow(), [])).toEqual({ workbench_tab: "工作台标签" });
  expect(controlLabels({ ...flow(), environment: "windows" }, [])).toEqual({
    editor: "编辑器输入框",
  });
});
test("控件定位的插入、预览与失效映射校验使用同一候选范围", () => {
  const op: Operation = {
    id: "uia_locate",
    name: "控件定位",
    environments: ["wecom"],
    available: true,
    scope: "common",
    risk: "read",
    evidence: "verified_control",
    retry: "read_only",
    inputs: {
      control: {
        type: "string",
        required: true,
        enum: ["code", "chat", "followup_notes", "followup_submit", "relogin"],
      },
    },
    outputs: { found: "boolean" },
    contract: {
      revision: 2,
      scenario: "根据控件名称定位",
      preconditions: [],
      effects: [],
      postconditions: [],
      failures: [],
      minimumClient: "0.3.83",
      example: "定位绑定码",
      counterexample: "图像",
      lifetime: "一次",
      retryable: true,
      entryPoints: ["bind", "ordinary"],
      defaults: {},
      optionalOutputs: [],
    },
  };
  const model = ref<Flow>({ ...flow(), builtin: "bind" });
  const active = ref<Record<string, string>>({ code: "绑定码" });
  const editor = useActionFlow(
    model,
    () => [op],
    () => [],
    () => [],
    () => active.value,
  );
  const inserted = editor.insert(0, "operation", "uia_locate");
  expect(inserted).toMatchObject({
    input_mapping: { control: { kind: "literal", value: "code" } },
  });
  expect(editor.operation("uia_locate")?.inputs.control?.enum).toEqual([
    "code",
  ]);
  active.value = {};
  expect(editor.operation("uia_locate")?.inputs.control?.enum).toEqual([]);
  expect(editor.issues.value.some((i) => i.id === inserted!.id)).toBe(true);
});

test("单聊按已绑定组件限定工作台与侧栏，子动作若还供未绑定动作调用则不能访问页面", () => {
  const chat: Template = {
    name: "客户单聊",
    environment: "wecom",
    mainAction: { id: "26" },
    components: [
      { id: "who", type: "contact", label: "打开客户" },
      { id: "fill", type: "text", label: "填入正文" },
      { id: "more", type: "input", label: "补充说明" },
    ],
  };
  const send = { ...flow("42"), builtin: "send" as const };
  const child = { ...flow(), kind: "sub_action" as const };
  const items = [asset("25", chat), asset("26", send), asset("42", child)];
  const single = actionBindings(items);
  expect(single.controls("42", child)).toEqual({
    chat: "打开客户（工作台）",
    sidebar_chat: "打开客户（侧栏）",
    fill: "填入正文",
    sidebar_app: "侧栏应用",
  });
  const more = actionBindings([...items, asset("54", flow("42"), true)]);
  expect(more.controls("42", child)).toEqual({});
});
test("退出子动作继承系统宿主的原生控件，绝不透出其他表单", () => {
  const child = { ...flow(), kind: "sub_action" as const };
  const d = actionBindings([
    asset("3", { ...flow("42"), builtin: "exit" }),
    asset("42", child),
    asset("34", follow),
  ]);
  expect(d.controls("42", child)).toEqual({
    sign_out_control: "退出登录按钮",
    confirm_sign_out_control: "确认退出按钮",
  });
});

test("跟进仅接受必填字符串 notes，不能依赖运行时无法提供的其他必填字段", () => {
  const action = flow();
  expect(acceptsTemplate(follow, action)).toBe(true);
  action.inputs.notes!.required = false;
  expect(acceptsTemplate(follow, action)).toBe(false);
  action.inputs.notes!.required = true;
  action.inputs.other = { required: true, type: "string" };
  expect(acceptsTemplate(follow, action)).toBe(false);
  action.inputs.other.required = false;
  expect(acceptsTemplate(follow, action)).toBe(true);
  expect(acceptsTemplate(follow, { ...action, builtin: "send" })).toBe(false);
  expect(acceptsTemplate(bind, action)).toBe(false);
  expect(
    acceptsTemplate(bind, { ...flow(), builtin: "bind", inputs: {} }),
  ).toBe(true);
});

test("共享打开会话区分模板实际页面和企微原生入口，未授权候选不回流", () => {
  const chat: Template = {
    name: "单聊", environment: "wecom", mainAction: { id: "26" },
    components: [
      { id: "who", type: "contact", label: "拜访对象" },
      { id: "text", type: "text", label: "正文" },
    ],
  };
  const child = { ...flow(), kind: "sub_action" as const };
  const labels = () => actionBindings([
    asset("25", chat), asset("26", { ...flow("42"), builtin: "send" }),
    asset("34", follow), asset("35", flow("42")), asset("42", child),
  ]).controls("42", child);
  const candidates = ["chat", "sidebar_chat", "code", "sidebar_app", "fill", "followup_notes"];
  expect(controlGroups(candidates, labels())).toEqual([
    { label: "模板控件", items: [
      { value: "chat", label: "工作台 · 联系人 · 打开会话" },
      { value: "sidebar_chat", label: "侧栏 · 联系人 · 打开会话" },
    ] },
    { label: "应用原生控件", items: [
      { value: "sidebar_app", label: "企微侧栏 · 智能待办应用入口" },
    ] },
  ]);
  chat.sidebarOrder = ["text"];
  expect(labels()).not.toHaveProperty("sidebar_chat");
  expect(labels()).toHaveProperty("chat");
  chat.workbenchOrder = [];
  expect(labels()).not.toHaveProperty("chat");
});
