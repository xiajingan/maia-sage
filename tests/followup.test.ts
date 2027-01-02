import { afterEach, expect, test, vi } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import TaskExecutionPage from "../src/features/tasks/TaskExecutionPage.vue";
import { ApiFailure } from "../src/auth/session";
import type { TaskExecutionApi } from "../src/api/mud";
import { components, operations } from "./fixtures/template-catalog";
import {
  taskAvailable,
  templateIssue,
} from "../src/features/automation/definition";
import {
  followupTemplate,
  submissionButton,
  removeReferences,
  sources,
  referencesTo,
} from "../src/features/automation/followup";
import { createTaskExecutionPage } from "../src/features/tasks/task-execution-page";
import { createExecutionApi } from "../src/api/execution-tasks";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
test("发布及创建任务必须有主动作，未绑定终端时仍可由本人执行", () => {
  const template = followupTemplate("客户跟进记录");
  const asset = {
    id: "34",
    kind: "template",
    published: true,
    name: template.name,
    definition: template,
    delivery: "none",
    canManage: false,
    system: true,
    ownerUserId: null,
    hasDraft: false,
    editRevision: 1,
    sharedUserIds: [],
    modifiedAt: "2026-12-28T08:00:00.000Z",
  } as const;
  expect(taskAvailable({ ...asset, sharedUserIds: [] })).toBe(false);
  const automatic = { ...template, mainAction: { id: "35" } };
  expect(templateIssue(automatic, true, operations, components)).toBe("");
  expect(templateIssue(automatic, false, operations, components)).toContain("主动作");
  const impossible = structuredClone(automatic);
  impossible.components.find(c => c.type === "checkbox")!.required = true;
  expect(templateIssue(impossible, true, operations, components)).toContain("选填");
  expect(templateIssue({ ...automatic, mainAction: null }, false, operations, components)).toContain("主动作");
  expect(taskAvailable({ ...asset, definition: automatic, delivery: "ready", sharedUserIds: [] })).toBe(true);
  expect(taskAvailable({ ...asset, definition: automatic, sharedUserIds: [] })).toBe(true);
  expect(taskAvailable({ ...asset, hasDraft: true, sharedUserIds: [] })).toBe(false);
  expect(
    taskAvailable({
      ...asset,
      sharedUserIds: [],
      hasDraft: true,
      published: false,
    }),
  ).toBe(false);
  expect(
    taskAvailable({
      ...asset,
      sharedUserIds: [],
      definition: {
        name: "单聊",
        environment: "wecom",
        mainAction: { id: "12" },
        components: [],
      },
    }),
  ).toBe(false);
});
test("TC-SAGE-017 按 ID 引用已授权的接口，保存与提交共享同一来源和一个完成按钮", () => {
  const template = followupTemplate("客户回访");
  expect(template.bindings?.map((b) => b.operation)).toEqual([
    { id: "mint.followup.save" },
    { id: "mint.followup.submit" },
  ]);
  expect(template).not.toHaveProperty("mode");
  expect(template).not.toHaveProperty("completion");
  for (const component of template.components) expect(component).not.toHaveProperty("version");
  template.mainAction = { id: "35" };
  const check = () => templateIssue(template, true, operations, components);
  template.components.reverse();
  expect(check()).toBe("");
  expect(templateIssue(template, true, operations.slice(1),components)).toContain(
    "不可用",
  );
  expect(sources(template, "boolean", components).map((s) => s.path)).toEqual([
    "follow.checked",
  ]);
  expect(submissionButton(template)).toBe("submit");
  template.bindings![1]!.operation.id = "mint.followup.save";
  expect(submissionButton(template)).toBeUndefined();
  expect(check()).toContain("一个提交");
  template.bindings![0]!.operation.id = "mint.followup.submit";
  expect(submissionButton(template)).toBe("save");
  expect(check()).toContain("完成");
  template.focusPages![1]!.advance[0]!.componentId="save";
  expect(check()).toBe("");
  template.focusPages![1]!.advance[0]!.componentId="submit";
  template.bindings![0]!.operation.id = "mint.followup.save";
  template.bindings![1]!.operation.id = "mint.followup.submit";
  template.bindings![1]!.inputs.notes = "follow.checked";
  expect(check()).toContain("notes.value");
  template.bindings![1]!.inputs.notes = "notes.value";
  template.bindings![0]!.operation.id = "mint.followup.submit";
  expect(check()).toContain("一个提交");
  template.bindings![0]!.operation.id = "mint.followup.save";
  expect(referencesTo(template, "notes")).toEqual(["保存草稿", "提交并完成"]);
  removeReferences(template, "notes");
  expect(template.bindings?.map((b) => b.inputs.notes)).toEqual(["", ""]);
  expect(check()).toContain("输入框");
  removeReferences(template, "submit");
  expect(template.requireFilled).toBeUndefined();
  expect(submissionButton(template)).toBeUndefined();
});
test("未关联草稿可映射固定内容、组件名和不映射选填参数。自动模板仅接受真实输入和勾选状态", () => {
  const template = followupTemplate("客户跟进记录");
  template.components.push(
    { id: "text", type: "text", label: "问候", content: "下周再联系" },
    { id: "text2", type: "text", label: "通知", content: "请查收" },
  );
  const check = () => templateIssue(template, true, operations, components);
  template.focusPages![1]!.componentIds.push("text","text2");
  for (const b of template.bindings!) {
    b.inputs.notes = "text2.content";
    delete b.inputs.needsFollowUp;
  }
  expect(check()).toContain("主动作");
  for (const b of template.bindings!) b.inputs.notes = "contact.label";
  expect(check()).toContain("主动作");
  expect(referencesTo(template, "contact")).toEqual(["保存草稿","提交并完成"]);
  template.mainAction = { id: "35" };
  expect(check()).toContain("输入框");
  for (const b of template.bindings!) b.inputs.notes = "notes.value";
  expect(check()).toContain("勾选状态");
  for (const b of template.bindings!) b.inputs.needsFollowUp = "follow.checked";
  expect(check()).toBe("");
  expect(sources(template, "string", components).map(s => s.path)).toEqual(["notes.value"]);
  template.mainAction = null;
  expect(sources(template, "string", components).map(s => s.path)).toContain("contact.label");
  expect(check()).toContain("主动作");
});

// TC-SAGE-017
test("信息仅按所在页显示，不改变提交按钮及可写参数", () => {
  const template = followupTemplate("回访");
  template.mainAction = { id: "35" };
  const check = () => templateIssue(template, true, operations, components);
  const before = sources(template, "string", components);
  template.components.push({ id: "info", type: "info", field: "task_name", label: "回访主题" });
  template.focusPages![2]!.componentIds.push("info");
  expect(check()).toBe("");
  expect(sources(template, "string", components)).toEqual(before);
  expect(submissionButton(template)).toBe("submit");
  template.components = template.components.filter(c => c.type !== "contact");
  template.focusPages!.shift();
  expect(check()).toContain("联系人");
});

type Read = TaskExecutionApi["getWecomTaskExecution"];
type View = Awaited<ReturnType<Read>>;
type Form = NonNullable<View["currentForm"]>;
const account = {
  state: "bound",
  accountId: "12",
  memberId: "member",
  connection: "offline",
} as const;
const config = {
  expiresAt: Date.now() + 600000,
  corpId: "test",
  agentId: "1",
  nonceStr: "nonce",
  timestamp: 1,
  corpSignature: "corp",
  agentSignature: "agent",
};
const form: Form = {
  mode: "manual",
  taskId: "100",
  executionId: "101",
  viewRevision: 1,
  recipient: "客户A",
  recipientRef: "a",
  name: "回访",
  components: followupTemplate("").components.map((item) => ({ ...item, version: 1 })),
  recordRevision: 0,
  values: {},
  enabled: true,
  csrfToken: "a".repeat(64),
  buttons: ["save", "submit"].map((button) => ({
    button,
    sources: ["notes.value", "follow.checked"],
    completes: button === "submit",
  })),
};
test("完成只取已确认回执，旧轮询不恢复 A，收到 B 直接转准备中", async () => {
  const { page, state, invoke, read } = setup();
  const currentForm: Form = {
    ...form,
    components: [
      ...form.components.map(c => c.id === "save" ? {...c, phases: ["running"] as ["running"]} : c),
      { id:"early", type:"info", version:1, label:"请选择联系人", field:"execution_phase", phases:["preparing"] },
      { id:"live", type:"info", version:1, label:"填写阶段", field:"execution_phase" },
      { id:"done", type:"info", version:1, label:"回执确认", field:"execution_phase", phases:["completed"] },
    ],
  };
  const view = { account, currentTask:null, currentForm };
  read.mockResolvedValue(view);
  await page.refresh();
  const render = () => renderToString(h(TaskExecutionPage,{page}));
  const running = await render();
  expect(running).toContain("填写阶段");
  expect(running).not.toMatch(/打开会话|请选择联系人|回执确认|客户A/);
  state.fields.value.set("notes","A 的文字");
  invoke.mockResolvedValueOnce({ recordRevision:1, receipt:"followup.submitted" });
  await state.submit("submit");
  await page.refresh();
  const done = await render();
  expect(done).toContain("回执确认");
  expect(done).not.toMatch(/填写阶段|textarea|button|打开会话|客户A|提交并完成|A 的文字/);
  read.mockResolvedValue({...view,currentForm:{...currentForm,executionId:"102",recipient:"客户B",recipientRef:"b",enabled:false,buttons:[],waitingReason:"wrong_host"}});
  await page.refresh();
  const waiting = await render();
  expect(waiting).toContain("请选择联系人");
  expect(waiting).toContain("准备中");
  expect(waiting).toMatch(/客户B.*打开会话/s);
  expect(waiting).not.toMatch(/A 的文字|填写阶段|回执确认|保存草稿|textarea|checkbox|提交并完成/);
  read.mockResolvedValue({account,currentTask:null});
  await page.refresh();
  expect(page.phase.value).toBe("idle");
  expect(state.form.value).toBeUndefined();
  page.dispose();
});
test("侧栏核对新客户期间立即展示无授权的准备中视图", async () => {
  const {page, state, read, inspect} = setup(true);
  const view = {account, currentTask:null, currentForm:form, hostConfig:config};
  read.mockResolvedValue(view);
  await page.refresh();
  state.fields.value.set("notes","客户 A 的输入");
  let release!: (host: string) => void;
  const inspection = new Promise<string>(resolve => { release = resolve; });
  inspect.mockReturnValueOnce(inspection);
  read.mockResolvedValue({...view, currentForm:{...form, executionId:"102", recipient:"客户B", recipientRef:"b",
    values:{notes:{value:"已保存的 B 内容"}}}});
  const update = page.refresh();
  await vi.waitFor(() => expect(state.form.value?.executionId).toBe("102"));
  const html = await renderToString(h(TaskExecutionPage,{page}));
  expect(html).toContain("客户B");
  expect(html).not.toMatch(/客户 A 的输入|已保存的 B 内容|textarea|checkbox|提交并完成/);
  expect(state.form.value).toMatchObject({enabled:false,buttons:[],values:{},csrfToken:""});
  expect(state.locked.value).toBe(true);
  release("sidebar");
  await update;
  expect(state.fields.value.get("notes")).toBe("已保存的 B 内容");
  page.dispose();
});
function setup(sidebar = false) {
  vi.useFakeTimers();
  const read = vi
    .fn<Read>()
    .mockResolvedValue({ account, currentTask: null, currentForm: form });
  const invoke = vi.fn<TaskExecutionApi["invokeTemplateOperation"]>();
  const inspect = vi.fn().mockResolvedValue("sidebar");
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: vi.fn(),
      confirmWecomTaskStep: vi.fn(),
      invokeTemplateOperation: invoke,
    },
    "context",
    account,
    { apply: vi.fn(), inspect, sidebar },
  );
  return { page, read, invoke, inspect, state: page.followup };
}
// TC-SAGE-010
test.each(["manual", "automatic"] as const)("短暂 503 保留 %s 的输入与当前组件，恢复后只使用最新提交凭据", async mode => {
  const { page, state, read, invoke } = setup();
  const currentForm = { ...form, mode };
  const view = { account, currentTask: null, currentForm };
  read.mockResolvedValueOnce(view).mockRejectedValueOnce(new ApiFailure(503))
    .mockResolvedValueOnce({ ...view, currentForm: {
      ...currentForm, viewRevision: 2, csrfToken: "c".repeat(64),
      components: currentForm.components.map(c => c.id === "notes" ? { ...c, label: "跟进摘要" } : c),
    } });
  await page.refresh();
  const input = "【自动测试】保留未提交文字";
  state.fields.value.set("notes", input);
  state.edit();
  await vi.advanceTimersToNextTimerAsync();
  expect(page.phase.value).toBe("form");
  expect(state.locked.value).toBe(false);
  expect(state.fields.value.get("notes")).toBe(input);
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.form.value?.components.find(c => c.id === "notes")?.label).toBe("跟进摘要");
  expect(state.fields.value.get("notes")).toBe(input);
  expect(invoke).not.toHaveBeenCalled();
  invoke.mockResolvedValue({ receipt: "followup.submitted", recordRevision: 1 });
  await state.submit("submit");
  expect(invoke).toHaveBeenCalledWith(expect.objectContaining({ viewRevision: 2 }), "c".repeat(64), expect.any(AbortSignal));
  page.dispose();
});

test("侧栏轮询暂时失败时只为匹配的会话保留输入", async () => {
  const { page, read, state, inspect } = setup(true);
  read.mockResolvedValue({ account, currentTask: null, currentForm: form, hostConfig: config });
  await page.refresh();
  state.fields.value.set("notes", "仅客户 A");
  read.mockRejectedValueOnce(new ApiFailure(503));
  await page.refresh();
  expect(page.phase.value).toBe("form");
  expect(state.fields.value.get("notes")).toBe("仅客户 A");
  read.mockResolvedValueOnce({ account, currentTask: null, hostConfig: config,
    currentForm: { ...form, enabled: false, waitingReason: "wrong_host", values: {} } })
    .mockRejectedValueOnce(new ApiFailure(503));
  await page.refresh();
  expect(page.phase.value).toBe("form");
  expect(state.fields.value.get("notes")).toBe("仅客户 A");
  inspect.mockResolvedValue("different_chat");
  read.mockRejectedValueOnce(new ApiFailure(503));
  await page.refresh();
  expect(state.form.value).toBeUndefined();
  expect(state.fields.value.size).toBe(0);
  page.dispose();
});

test("持续不可用时停用旧表单，重读挂起也不延长有效时间", async () => {
  const { page, state, read, invoke } = setup();
  read.mockResolvedValueOnce({ account, currentTask: null, currentForm: { ...form, mode: "automatic" } })
    .mockRejectedValueOnce(new ApiFailure(503))
    .mockImplementation(() => new Promise(() => {}));
  await page.refresh();
  await vi.advanceTimersByTimeAsync(11999);
  expect(state.locked.value).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(page.phase.value).toBe("unavailable");
  expect(state.locked.value).toBe(true);
  expect(invoke).not.toHaveBeenCalled();
  page.dispose();
});

test("暂时失败后收到失权，立即清除表单，不复用上次成功结果", async () => {
  const { page, state, read } = setup();
  await page.refresh();
  state.fields.value.set("notes", "未提交");
  read.mockRejectedValueOnce(new ApiFailure(503)).mockRejectedValueOnce(new ApiFailure(403));
  await vi.advanceTimersByTimeAsync(6000);
  expect(page.phase.value).toBe("form");
  await vi.advanceTimersByTimeAsync(2000);
  expect(page.phase.value).toBe("unauthorized");
  expect(state.form.value).toBeUndefined();
  expect(state.fields.value.size).toBe(0);
  page.dispose();
});

test("工作台自动从空闲恢复到跟进模板，稳定填写时减频，切换执行项时清除旧输入", async () => {
  const { page, state, read, invoke } = setup();
  read.mockResolvedValueOnce({ account, currentTask: null })
    .mockRejectedValueOnce(new ApiFailure(503))
    .mockRejectedValueOnce(new ApiFailure(503));
  await page.refresh();
  expect(page.phase.value).toBe("idle");
  await vi.advanceTimersByTimeAsync(4000);
  expect(page.phase.value).toBe("unavailable");
  await vi.advanceTimersByTimeAsync(3999);
  expect(read).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  expect(page.phase.value).toBe("form");
  state.fields.value.set("notes", "未提交内容");
  read.mockResolvedValueOnce({ account, currentTask: null, currentForm: { ...form, mode: "automatic", executionId: "102" } });
  await vi.advanceTimersByTimeAsync(5999);
  expect(read).toHaveBeenCalledTimes(4);
  await vi.advanceTimersByTimeAsync(1);
  expect(state.form.value?.executionId).toBe("102");
  expect(state.automaticNotes.value).toBe("");
  expect(state.locked.value).toBe(false);
  read.mockResolvedValueOnce({ account, currentTask: null });
  await vi.advanceTimersByTimeAsync(2000);
  expect(page.phase.value).toBe("idle");
  expect(invoke).not.toHaveBeenCalled();
  page.dispose();
});

test("任务与最新模板不兼容时清除表单并提示重建，普通冲突仍保留工作台输入", async () => {
  const { page, state, read } = setup();
  await page.refresh();
  state.fields.value.set("notes", "未保存的记录");
  read.mockRejectedValueOnce(new ApiFailure(409, "request", undefined, "CONFLICT"));
  await page.refresh();
  expect(page.phase.value).toBe("unavailable");
  expect(page.message.value).not.toContain("重新创建");
  expect(state.fields.value.get("notes")).toBe("未保存的记录");
  read.mockRejectedValueOnce(new ApiFailure(409, "request", undefined, "INCOMPATIBLE"));
  await page.refresh();
  expect(page.phase.value).toBe("unavailable");
  expect(page.message.value).toContain("按最新模板重新创建任务");
  expect(state.form.value).toBeUndefined();
  expect(state.fields.value.size).toBe(0);
  await page.refresh();
  expect(page.phase.value).toBe("form");
  expect(page.message.value).toBe("");
  page.dispose();
});

// TC-SAGE-016
test("自动跟进在匹配侧栏提交示例内容，不能暂存、接管或沿用手工输入", async () => {
  const currentForm = { ...form, mode: "automatic" as const };
  const response = { account, currentTask: null, currentForm, hostConfig: config };
  const { page, read, invoke, state } = setup(true);
  await page.refresh();
  state.fields.value.set("notes", "手动记录");
  read.mockResolvedValue(response);
  await page.refresh();
  expect(state.fields.value.size).toBe(0);
  const html = await renderToString(h(TaskExecutionPage, { page }));
  expect(html).toContain('aria-label="自动跟进执行 101"');
  expect(html).not.toMatch(/打开会话|open_chat|客户A/);
  expect(state.navigation.value).toBe(false);
  state.fields.value.set("notes", "普通备注");
  await state.submit("submit");
  state.fields.value.set("notes", "【自动测试】模拟记录");
  await state.submit("save");
  expect(invoke).not.toHaveBeenCalled();
  invoke.mockResolvedValue({ receipt: "followup.submitted", recordRevision: 1 });
  await state.submit("submit");
  expect(invoke).toHaveBeenCalledTimes(1);
  const completed = await renderToString(h(TaskExecutionPage, { page }));
  expect(completed).not.toMatch(/article|客户A|已提交|模拟记录|button|input/);
  expect(invoke.mock.calls[0]![0].values).toEqual({
    notes: { value: "【自动测试】模拟记录" }, follow: { checked: false },
  });
  const sidebar = setup(true);
  sidebar.inspect.mockResolvedValue("different_chat");
  sidebar.read.mockResolvedValue({ ...response, hostConfig: config });
  await sidebar.page.refresh();
  expect(sidebar.state.locked.value).toBe(true);
  expect(sidebar.inspect).toHaveBeenCalled();
  expect(sidebar.state.navigation.value).toBe(true);
  expect(invoke.mock.calls[0]![0].sidebarRecipient).toBe("a");
});

test("同项轮询保留本地内容，仅提交声明的值，重复点击互斥，提交后清除页面", async () => {
  const { page, state, read, invoke } = setup();
  await page.refresh();
  state.fields.value.set("notes", "  ");
  await state.submit("submit");
  expect(invoke).not.toHaveBeenCalled();
  state.fields.value.set("notes", "明天回访");
  state.fields.value.set("local", "本机");
  state.edit();
  await page.refresh();
  expect(state.fields.value.get("notes")).toBe("明天回访");
  const values = { notes: { value: "明天回访" }, follow: { checked: false } };
  read.mockResolvedValue({
    account,
    currentTask: null,
    currentForm: { ...form, recordRevision: 1, values },
  });
  invoke.mockResolvedValueOnce({
    recordRevision: 1,
    receipt: "followup.saved",
  });
  await Promise.all([state.submit("save"), state.submit("submit")]);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(invoke.mock.calls[0]![0]).toEqual({
    requestId: expect.any(String),
    executionId: "101",
    viewRevision: 1,
    recordRevision: 0,
    buttonId: "save",
    context: "context",
    values,
  });
  expect(invoke.mock.calls[0]![1]).toBe(form.csrfToken);
  expect(state.form.value?.executionId).toBe("101");
  read.mockResolvedValue({
    account,
    currentTask: null,
    currentForm: {
      ...form,
      recipient: "客户B",
      recipientRef: "b",
      executionId: "102",
    },
  });
  invoke.mockResolvedValueOnce({
    recordRevision: 2,
    receipt: "followup.submitted",
  });
  await state.submit("submit");
  expect(state.form.value?.executionId).toBe("102");
  expect(state.fields.value.size).toBe(0);
  page.dispose();
});
test("允许空白草稿并保留 false，正式提交仍需填写", async () => {
  const { page, state, invoke } = setup();
  await page.refresh();
  invoke.mockResolvedValueOnce({
    receipt: "followup.saved",
    recordRevision: 1,
  });
  await state.submit("save");
  expect(invoke.mock.calls[0]?.[0].values).toEqual({
    notes: { value: "" },
    follow: { checked: false },
  });
  await state.submit("submit");
  expect(invoke).toHaveBeenCalledTimes(1);
  page.dispose();
});
test("同项核对中暂时隐藏表单，恢复后以原视图和防伪头核对", async () => {
  const { page, state, read, invoke } = setup();
  await page.refresh();
  state.fields.value.set("notes", "明天回访");
  state.edit();
  read.mockResolvedValue({
    account,
    currentTask: null,
    currentForm: { ...form, enabled: false, waitingReason: "pending" },
  });
  invoke.mockRejectedValueOnce(new ApiFailure(503));
  await state.submit("save");
  expect(state.paused.value).toBe(true);
  expect(state.pending.value).toBeDefined();
  read.mockResolvedValue({
    account,
    currentTask: null,
    currentForm: { ...form, viewRevision: 4, csrfToken: "b".repeat(64) },
  });
  await page.refresh();
  expect(state.fields.value.get("notes")).toBe("明天回访");
  invoke.mockResolvedValueOnce({
    receipt: "followup.saved",
    recordRevision: 1,
  });
  await state.submit("save", true);
  expect(invoke.mock.calls[1]![0]).toEqual(invoke.mock.calls[0]![0]);
  expect(invoke.mock.calls[1]![1]).toEqual(invoke.mock.calls[0]![1]);
  page.dispose();
});
test("另一端先保存，冲突先核对，失权立即清除", async () => {
  const { page, state, read, invoke } = setup();
  await page.refresh();
  state.fields.value.set("notes", "本地");
  state.edit();
  read.mockResolvedValue({
    account,
    currentTask: null,
    currentForm: {
      ...form,
      recordRevision: 1,
      values: { notes: { value: "已保存" } },
    },
  });
  invoke.mockRejectedValueOnce(new ApiFailure(409));
  await state.submit("save");
  expect(state.conflict.value).toBe(true);
  expect(state.fields.value.get("notes")).toBe("本地");
  await state.submit("submit");
  expect(invoke).toHaveBeenCalledTimes(1);
  state.resolve(false);
  expect(state.fields.value.get("notes")).toBe("已保存");
  invoke.mockRejectedValueOnce(new ApiFailure(403));
  await state.submit("submit");
  expect(page.phase.value).toBe("unauthorized");
  expect(state.fields.value.size).toBe(0);
  expect(state.form.value).toBeUndefined();
});
test("写入结果未知不自动重发，显式核对只能使用原请求", async () => {
  const { page, state, invoke } = setup();
  await page.refresh();
  state.fields.value.set("notes", "明天回访");
  invoke
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ receipt: "followup.saved", recordRevision: 1 });
  await state.submit("save");
  await page.refresh();
  await state.submit("submit");
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(state.locked.value).toBe(true);
  await state.submit("save", true);
  expect(invoke.mock.calls[1]![0]).toEqual(invoke.mock.calls[0]![0]);
  page.dispose();
});
test("侧栏只在核实同一客户后取值，点击前再核实一次", async () => {
  const { page, state, inspect, read, invoke } = setup(true);
  const view = {
    account,
    currentTask: null,
    currentForm: { ...form, enabled: false },
    hostConfig: config,
  };
  inspect.mockResolvedValueOnce("different_chat");
  read.mockResolvedValue(view);
  await page.refresh();
  expect(read).toHaveBeenCalledTimes(1);
  expect(state.locked.value).toBe(true);
  read.mockResolvedValueOnce(view).mockResolvedValueOnce({
    ...view,
    currentForm: { ...form, values: { notes: { value: "草稿" } } },
  });
  await page.refresh();
  expect(read.mock.calls.at(-1)?.[0].sidebarRecipient).toBe("a");
  expect(state.fields.value.get("notes")).toBe("草稿");
  inspect.mockResolvedValue("different_chat");
  await state.submit("save");
  expect(invoke).not.toHaveBeenCalled();
  expect(state.fields.value.size).toBe(0);
  page.dispose();
});
test("取消或切换执行项后，迟到保存不能覆盖下一项", async () => {
  const { page, state, invoke, read } = setup();
  await page.refresh();
  state.fields.value.set("notes", "旧值");
  let resolve!: (
    value: Awaited<ReturnType<TaskExecutionApi["invokeTemplateOperation"]>>,
  ) => void;
  const promise = new Promise<
    Awaited<ReturnType<TaskExecutionApi["invokeTemplateOperation"]>>
  >((r) => (resolve = r));
  const reply = { promise, resolve };
  invoke.mockReturnValue(reply.promise);
  const delayed = state.submit("save");
  read.mockResolvedValue({
    account,
    currentTask: null,
    currentForm: { ...form, executionId: "222" },
  });
  await page.refresh();
  state.fields.value.set("notes", "新值");
  reply.resolve({ receipt: "followup.saved", recordRevision: 2 });
  await delayed;
  expect(state.fields.value.get("notes")).toBe("新值");
  page.dispose();
});
test("创建跟进无正文，查询正式结果，取消携带预览人数及并发校验值", async () => {
  const api = createExecutionApi("https://localhost");
  const signal = new AbortController().signal;
  const expiresAt = Date.now() + 60_000;
  const data = {
    requestId: crypto.randomUUID(),
    templateId: "34",
    accountId: "12",
    targetIds: ["101", "102"],
    expiresAt,
  };
  const result = {
    taskId: "200",
    templateName: "客户回访",
    templateId: "34",
    accountId: "12",
    purpose: "customer_followup",
    status: "partial_success",
    stopReason: "expired",
    targetCount: 2,
    completedCount: 1,
    createdAt: new Date().toISOString(),
    expiresAt,
    items: [
      {
        targetId: "101",
        name: "客户A",
        status: "completed",
        followup: {
          notes: "已确认",
          needsFollowUp: false,
          submittedAt: Date.now(),
        },
      },
      { targetId: "102", name: "客户B", status: "expired" },
    ],
  };
  const preview = { draftCount: 1, revision: 2 };
  const fetch = vi.fn(async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/cancellation")) return Response.json(preview);
    if (path.endsWith("/cancel")) {
      expect(await req.json()).toEqual(preview);
      return Response.json({ status: "cancelled" });
    }
    if (path.endsWith("/200")) return Response.json(result);
    expect(await req.json()).toEqual(data);
    return Response.json({ taskId: "200" });
  });
  vi.stubGlobal("fetch", fetch);
  await api.publish("auth", data, signal);
  expect(await api.detail("auth", "200", signal)).toEqual(result);
  const impact = await api.previewCancellation("auth", "200", signal);
  expect(await api.cancel("auth", "200", impact, signal)).toEqual({
    status: "cancelled",
  });
});
