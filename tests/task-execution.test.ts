import { afterEach, expect, test, vi } from "vitest";
import { createTaskExecutionPage } from "../src/features/tasks/task-execution-page";
import type { TaskExecutionApi } from "../src/api/mud";
afterEach(() => vi.useRealTimers());
const account = { state: "bound", accountId: "125", memberId: "member", connection: "online" } as const;
const task = { taskId: "501", executionId: "701", actionVersion: 2, actionType: "wecom.send_message", step: "open_chat", type: "fixed_test_send",
  name: "固定发送", recipient: "客户 A", recipientKind: "external", recipientRef: "customer-a", text: "正文", stage: "preparing" } as const;
const fixture = { account, currentTask: task, hostConfig: { expiresAt: Date.now()+600_000,
  corpId: "corp", agentId: "agent", nonceStr: "nonce", timestamp: 1, corpSignature: "c", agentSignature: "a" } };

// TC-SAGE-010
test("同一执行的后台轮询不撤下填入锚点，宿主复核失败后立即撤下", async () => {
  vi.useFakeTimers();
  const view = { ...fixture, currentTask: { ...task, stage: "running", step: "sidebar_draft" } } as const;
  const read = vi.fn<TaskExecutionApi["getWecomTaskExecution"]>().mockResolvedValue(view);
  let finish!: (host: "different_chat") => void;
  const inspect = vi.fn().mockResolvedValueOnce("sidebar")
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: vi.fn(),
    confirmWecomTaskStep: vi.fn() }, "context", account, { inspect, apply: vi.fn() });
  await page.refresh();
  await vi.advanceTimersByTimeAsync(4000);
  expect(inspect).toHaveBeenCalledTimes(2);
  expect(page.action.value).toBe("sidebar_draft");
  finish("different_chat");
  await vi.advanceTimersByTimeAsync(0);
  expect(page.action.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-010
test("打开会话直接使用任务锚点，不等入口探测或预签名，重复点击只调用一次", async () => {
  const inspect = vi.fn().mockRejectedValue(new Error("getContext unavailable"));
  const read = vi.fn().mockResolvedValue({ account, currentTask: task });
  const launch = vi.fn().mockResolvedValue({ launch: { ...fixture.hostConfig, recipientKind: task.recipientKind,
    recipientRef: task.recipientRef, handoffReceipt: "e".repeat(64) } });
  const apply = vi.fn(async (_launch, _signal, _step, _text, dispatch) => dispatch());
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: launch,
    confirmWecomTaskStep: vi.fn() }, "context", account, { inspect, apply });
  await page.refresh();
  expect(page.action.value).toBe("open_chat");
  await Promise.all([page.perform(), page.perform()]);
  expect(inspect).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(1);
  expect(launch).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
  page.dispose();
});

test("侧栏企微脚本仍在加载时，四秒后仍能及时读到任务结束并撤下操作", async () => {
  vi.useFakeTimers();
  const read = vi.fn<TaskExecutionApi["getWecomTaskExecution"]>().mockResolvedValueOnce({
    ...fixture, currentTask: { ...task, stage: "running", step: "sidebar_draft" },
  }).mockResolvedValue({ account, currentTask: null });
  let release!: (host: "workbench") => void;
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: vi.fn(), confirmWecomTaskStep: vi.fn() },
    "context", account, { inspect: () => new Promise(resolve => { release = resolve; }), apply: vi.fn() });
  const pending = page.refresh();
  await vi.advanceTimersByTimeAsync(4000);
  expect(page.phase.value).toBe("idle");
  release("workbench");
  await pending;
  expect(page.action.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-010
test("进入立即读取、每四秒只读；强刷替换请求、迟到的旧尝试无法恢复操作", async () => {
  vi.useFakeTimers();
  const read = vi.fn<TaskExecutionApi["getWecomTaskExecution"]>().mockResolvedValue(fixture);
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: vi.fn(), confirmWecomTaskStep: vi.fn() },
    "context", account, { inspect: async () => "workbench", apply: vi.fn() });
  await page.refresh();
  expect(page.action.value).toBe("open_chat");
  await vi.advanceTimersByTimeAsync(3999);
  expect(read).toHaveBeenCalledTimes(1);
  let release!: (value: typeof fixture) => void;
  read.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  await vi.advanceTimersByTimeAsync(1);
  await vi.advanceTimersByTimeAsync(8000);
  expect(read).toHaveBeenCalledTimes(2);
  read.mockResolvedValueOnce({ ...fixture, currentTask: { ...task, executionId: "702" } });
  const refreshed = page.refresh();
  expect(page.action.value).toBeUndefined();
  await refreshed;
  release(fixture);
  await vi.advanceTimersByTimeAsync(0);
  expect(page.task.value?.executionId).toBe("702");
  page.suspend();
  expect(page.action.value).toBeUndefined();
  await vi.advanceTimersByTimeAsync(4000);
  expect(read).toHaveBeenCalledTimes(3);
  read.mockResolvedValueOnce({ account, currentTask: null });
  await page.refresh();
  expect(page.phase.value).toBe("idle");
  page.dispose();
});

// TC-SAGE-010
test("服务端切换账号或同任务换执行后，迟到的步骤许可不能操作宿主", async () => {
  const read = vi.fn<TaskExecutionApi["getWecomTaskExecution"]>().mockResolvedValue(fixture);
  const launch = { ...fixture.hostConfig, recipientKind: task.recipientKind, recipientRef: task.recipientRef, handoffReceipt: "e".repeat(64) };
  let finish!: (value: { launch: typeof launch }) => void;
  const start = vi.fn<TaskExecutionApi["launchWecomTaskStep"]>(() => new Promise(resolve => { finish = resolve; }));
  const confirm = vi.fn();
  const apply = vi.fn();
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: start, confirmWecomTaskStep: confirm },
    "old-context", account, { inspect: async () => "workbench", apply });
  await page.refresh();
  const pending = page.perform();
  await page.perform();
  expect(start).toHaveBeenCalledTimes(1);
  read.mockResolvedValueOnce({ ...fixture, currentTask: { ...task, executionId: "702" } });
  await page.refresh();
  finish({ launch });
  await pending;
  expect(page.task.value?.executionId).toBe("702");
  expect(apply).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  read.mockResolvedValueOnce({ ...fixture, account: { ...account, accountId: "126" } });
  await page.refresh();
  expect(page.phase.value).toBe("unauthorized");
  expect(page.task.value).toBeUndefined();
  expect(page.action.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-010
test.each([
  ["701", "preparing", 1], ["701", "running", 0], ["702", "preparing", 0],
] as const)("签出后慢 SDK 跨四秒：执行 %s 阶段 %s 产生 %i 次确认", async (executionId, stage, expected) => {
  vi.useFakeTimers();
  const read = vi.fn<TaskExecutionApi["getWecomTaskExecution"]>().mockResolvedValueOnce(fixture)
    .mockResolvedValue({ ...fixture, currentTask: { ...task, executionId, stage, step: "none" } });
  const launch = { ...fixture.hostConfig, recipientKind: task.recipientKind, recipientRef: task.recipientRef, handoffReceipt: "e".repeat(64) };
  const confirm = vi.fn();
  let success!: () => void;
  const page = createTaskExecutionPage({ getWecomTaskExecution: read,
    launchWecomTaskStep: async () => ({ launch }), confirmWecomTaskStep: confirm },
  "context", account, { inspect: async () => "workbench", apply: async (_launch, _signal, _step, _text, dispatch) => {
    dispatch();
    await new Promise<void>(resolve => { success = resolve; });
  } });
  await page.refresh();
  const pending = page.perform();
  await vi.advanceTimersByTimeAsync(4000);
  expect(read.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(page.action.value).toBeUndefined();
  success();
  await pending;
  expect(confirm).toHaveBeenCalledTimes(expected);
  page.dispose();
});

// TC-SAGE-010
test("任务阶段不允许该锚点时，不登记宿主能力、不领取业务凭据", async () => {
  const inspect = vi.fn().mockResolvedValue("sidebar");
  const launch = vi.fn();
  const page = createTaskExecutionPage({
    getWecomTaskExecution: vi.fn().mockResolvedValue({
      ...fixture, currentTask: { ...task, step: "sidebar_draft" },
    }), launchWecomTaskStep: launch, confirmWecomTaskStep: vi.fn(),
  }, "context", account, { inspect, apply: vi.fn() });
  await page.refresh();
  await page.perform();
  expect(page.action.value).toBeUndefined();
  expect(launch).not.toHaveBeenCalled();
  page.dispose();
  expect(inspect).not.toHaveBeenCalled();
});

// TC-SAGE-010
test("已就绪的填入锚点直接申请许可，在调用前核对实际客户", async () => {
  const read = vi.fn().mockResolvedValue({
    ...fixture, currentTask: { ...task, stage: "running", step: "sidebar_draft" },
  });
  const inspect = vi.fn().mockResolvedValue("sidebar");
  const start = vi.fn().mockResolvedValue({ launch: { ...fixture.hostConfig, recipientKind: task.recipientKind,
    recipientRef: task.recipientRef, handoffReceipt: "e".repeat(64) } });
  const apply = vi.fn(async (_l, _s, _step, _text, dispatch) => dispatch());
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: start,
    confirmWecomTaskStep: vi.fn() }, "context", account, { inspect, apply });
  await page.refresh();
  expect(page.action.value).toBe("sidebar_draft");
  await page.fillDraft();
  page.dispose();
  expect(read).toHaveBeenCalledTimes(1);
  expect(inspect).toHaveBeenCalledTimes(2);
  expect(start).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
});

// TC-SAGE-010
test("侧栏 JSSDK 已调用、确认丢失，刷新后同一次执行不再触发", async () => {
  const launch = { ...fixture.hostConfig, recipientKind: task.recipientKind, recipientRef: task.recipientRef, handoffReceipt: "e".repeat(64) };
  const start = vi.fn().mockResolvedValue({ launch });
  const confirm = vi.fn().mockRejectedValue(new Error("timeout"));
  const apply = vi.fn(async (_launch, _signal, _step, _text, dispatch) => dispatch());
  const page = createTaskExecutionPage({
    getWecomTaskExecution: vi.fn().mockResolvedValue({
      ...fixture, currentTask: { ...task, stage: "running", step: "sidebar_draft" },
    }), launchWecomTaskStep: start, confirmWecomTaskStep: confirm,
  }, "context", account, { inspect: async () => "sidebar", apply });
  await page.refresh();
  await page.fillDraft();
  expect(page.message.value).toContain("结果待核实");
  await page.refresh();
  await page.fillDraft();
  expect(page.action.value).toBeUndefined();
  expect(start).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
  expect(confirm).toHaveBeenCalledTimes(1);
  page.dispose();
});

test("发送许可的收件人类型变化，即使 ID 相同也不能继续", async () => {
  const currentTask = { ...task, type: "send_message" as const, recipientKind: "internal" as const };
  const launch = { ...fixture.hostConfig, recipientKind: "external" as const,
    recipientRef: currentTask.recipientRef, handoffReceipt: "e".repeat(64) };
  const confirm = vi.fn(), apply = vi.fn();
  const page = createTaskExecutionPage({
    getWecomTaskExecution: async () => ({ ...fixture, currentTask }),
    launchWecomTaskStep: async () => ({ launch }), confirmWecomTaskStep: confirm,
  }, "context", account, { inspect: async () => "workbench", apply });
  await page.refresh();
  expect(page.action.value).toBe("open_chat");
  await page.perform();
  expect(apply).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  page.dispose();
});

test("侧栏点击实时检查客户和许可，不能转成打开会话或重复写入", async () => {
  const read = vi.fn<TaskExecutionApi["getWecomTaskExecution"]>().mockResolvedValue(fixture);
  const inspect = vi.fn().mockResolvedValue("sidebar");
  const start = vi.fn().mockResolvedValue({ launch: { ...fixture.hostConfig, recipientKind: task.recipientKind,
    recipientRef: task.recipientRef, handoffReceipt: "e".repeat(64) } });
  const apply = vi.fn(async (_l, _s, _step, _text, dispatch) => dispatch());
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: start,
    confirmWecomTaskStep: vi.fn() }, "context", account, { inspect, apply });
  await page.refresh();
  await page.fillDraft();
  expect(page.message.value).toContain("填入许可");
  expect(inspect).not.toHaveBeenCalled();
  expect(start).not.toHaveBeenCalled();
  read.mockResolvedValue({ ...fixture, currentTask: { ...task, stage: "running", step: "sidebar_draft" } });
  inspect.mockResolvedValueOnce("different_chat");
  await page.fillDraft();
  expect(page.message.value).toContain("客户不一致");
  expect(start).not.toHaveBeenCalled();
  await Promise.all([page.fillDraft(), page.fillDraft()]);
  await page.fillDraft();
  expect(start).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
  read.mockResolvedValue({ ...fixture, account: { ...account, accountId: "126" } });
  await page.refresh();
  expect(page.phase.value).toBe("unauthorized");
  page.dispose();
});

test("侧栏从等待许可到可填入只等一秒，复用页面签名并重新核对客户", async () => {
  vi.useFakeTimers();
  const permitted = { ...task, step: "sidebar_draft", stage: "running" } as const;
  const read = vi.fn<TaskExecutionApi["getWecomTaskExecution"]>().mockResolvedValue({ account, currentTask: permitted });
  const inspect = vi.fn().mockResolvedValueOnce("sidebar").mockResolvedValueOnce("different_chat");
  const start = vi.fn();
  const page = createTaskExecutionPage({ getWecomTaskExecution: read, launchWecomTaskStep: start,
    confirmWecomTaskStep: vi.fn() }, "context", account, { inspect, apply: vi.fn() });
  await page.refresh(true, { ...fixture, currentTask: { ...task, step: "none" } });
  expect(read).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(read).toHaveBeenCalledTimes(1);
  expect(page.action.value).toBe("sidebar_draft");
  await page.fillDraft();
  expect(read.mock.calls.every(([query]) => !query.includeHostConfig)).toBe(true);
  expect(inspect).toHaveBeenCalledTimes(2);
  expect(start).not.toHaveBeenCalled();
  expect(page.message.value).toContain("不一致");
  page.dispose();
});
