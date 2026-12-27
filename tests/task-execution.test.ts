import { afterEach, expect, test, vi } from "vitest";
import { createTaskExecutionPage } from "../src/features/tasks/task-execution-page";
import { TaskSdkFailure } from "../src/features/tasks/task-host";
import type { TaskExecutionApi } from "../src/api/mud";
afterEach(() => vi.useRealTimers());
const account = {
  state: "bound",
  accountId: "125",
  memberId: "member",
  connection: "online",
} as const;
const task = {
  taskId: "501",
  executionId: "701",
  actionVersion: 2,
  actionType: "wecom.send_message",
  step: "open_chat",
  type: "send_message",
  viewRevision: 2,
  componentId: "contact",
  buttonLabel: "打开会话",
  name: "节日问候",
  recipient: "客户 A",
  recipientKind: "external",
  recipientRef: "customer-a",
  text: "正文",
  stage: "preparing",
} as const;
const fixture = {
  account,
  currentTask: task,
  hostConfig: {
    expiresAt: Date.now() + 600_000,
    corpId: "corp",
    agentId: "agent",
    nonceStr: "nonce",
    timestamp: 1,
    corpSignature: "c",
    agentSignature: "a",
  },
};

const grant = {
  ...fixture.hostConfig,
  recipientKind: task.recipientKind,
  recipientRef: task.recipientRef,
  attemptId: "71",
  invocationId: "a".repeat(36),
  text: task.text,
  handoffReceipt: "e".repeat(64),
};
const draftTask = {
  ...task,
  stage: "running",
  step: "sidebar_draft",
  componentId: "message",
  buttonLabel: "填入聊天输入框",
} as const;

// TC-SAGE-010
test("侧栏进入、轮询和恢复只读任务，不预签名，不提前读取客户", async () => {
  vi.useFakeTimers();
  const view = { account, currentTask: draftTask } as const;
  const read = vi
    .fn<TaskExecutionApi["getWecomTaskExecution"]>()
    .mockResolvedValue(view);
  const apply = vi.fn(),
    launch = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: launch,
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply },
  );
  await page.refresh();
  expect(page.action.value).toBe("sidebar_draft");
  await vi.advanceTimersByTimeAsync(4000);
  page.suspend();
  expect(page.action.value).toBeUndefined();
  await page.refresh();
  expect(read).toHaveBeenCalledTimes(3);
  expect(read.mock.calls.every(([query]) => !query.includeHostConfig)).toBe(
    true,
  );
  expect(page.action.value).toBe("sidebar_draft");
  expect(launch).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
  page.dispose();
});

// TC-SAGE-010
test("打开会话直接使用任务锚点，不等入口探测或预签名，重复点击只调用一次", async () => {
  const read = vi.fn().mockResolvedValue({ account, currentTask: task });
  const launch = vi.fn().mockResolvedValue({ launch: grant });
  const apply = vi.fn(async (_launch, _signal, _step, _text, dispatch) =>
    dispatch(),
  );
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: launch,
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply },
  );
  await page.refresh();
  expect(page.action.value).toBe("open_chat");
  await Promise.all([page.perform(), page.perform()]);
  expect(read).toHaveBeenCalledTimes(2);
  expect(launch).toHaveBeenCalledTimes(1);
  expect(launch.mock.calls[0]?.[0]).toMatchObject({
    recipientRef: task.recipientRef,
    viewRevision: 2,
  });
  expect(apply).toHaveBeenCalledTimes(1);
  page.dispose();
});

test("侧栏四秒后读到任务结束即撤下操作", async () => {
  vi.useFakeTimers();
  const read = vi
    .fn<TaskExecutionApi["getWecomTaskExecution"]>()
    .mockResolvedValueOnce({
      ...fixture,
      currentTask: draftTask,
    })
    .mockResolvedValue({ account, currentTask: null });
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: vi.fn(),
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply: vi.fn() },
  );
  const pending = page.refresh();
  await vi.advanceTimersByTimeAsync(4000);
  expect(page.phase.value).toBe("idle");
  await pending;
  expect(page.action.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-010
test("进入立即读取、每四秒只读；强刷替换请求、迟到的旧尝试无法恢复操作", async () => {
  vi.useFakeTimers();
  const read = vi
    .fn<TaskExecutionApi["getWecomTaskExecution"]>()
    .mockResolvedValue(fixture);
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: vi.fn(),
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply: vi.fn() },
  );
  await page.refresh();
  expect(page.action.value).toBe("open_chat");
  await vi.advanceTimersByTimeAsync(3999);
  expect(read).toHaveBeenCalledTimes(1);
  let release!: (value: typeof fixture) => void;
  read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await vi.advanceTimersByTimeAsync(1);
  await vi.advanceTimersByTimeAsync(8000);
  expect(read).toHaveBeenCalledTimes(2);
  read.mockResolvedValueOnce({
    ...fixture,
    currentTask: { ...task, executionId: "702" },
  });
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
  const read = vi
    .fn<TaskExecutionApi["getWecomTaskExecution"]>()
    .mockResolvedValue(fixture);
  const launch = grant;
  let finish!: (value: { launch: typeof launch }) => void;
  const start = vi.fn<TaskExecutionApi["launchWecomTaskStep"]>(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const confirm = vi.fn();
  const apply = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: start,
      confirmWecomTaskStep: confirm,
    },
    "old-context",
    account,
    { apply },
  );
  await page.refresh();
  const pending = page.perform();
  await page.perform();
  expect(start).toHaveBeenCalledTimes(1);
  read.mockResolvedValueOnce({
    ...fixture,
    currentTask: { ...task, executionId: "702" },
  });
  await page.refresh();
  finish({ launch });
  await pending;
  expect(page.task.value?.executionId).toBe("702");
  expect(apply).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  read.mockResolvedValueOnce({
    ...fixture,
    account: { ...account, accountId: "126" },
  });
  await page.refresh();
  expect(page.phase.value).toBe("unauthorized");
  expect(page.task.value).toBeUndefined();
  expect(page.action.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-010
test.each([
  ["701", "preparing", 1],
  ["701", "running", 0],
  ["702", "preparing", 0],
] as const)(
  "签出后慢 SDK 跨四秒：执行 %s 阶段 %s 产生 %i 次确认",
  async (executionId, stage, expected) => {
    vi.useFakeTimers();
    const read = vi
      .fn<TaskExecutionApi["getWecomTaskExecution"]>()
      .mockResolvedValueOnce(fixture)
      .mockResolvedValue({
        ...fixture,
        currentTask: { ...task, executionId, stage, step: "none" },
      });
    const launch = grant;
    const confirm = vi.fn();
    let success!: () => void;
    const page = createTaskExecutionPage(
      {
        getWecomTaskExecution: read,
        launchWecomTaskStep: async () => ({ launch }),
        confirmWecomTaskStep: confirm,
      },
      "context",
      account,
      {
        apply: async (_launch, _signal, _step, _text, dispatch) => {
          dispatch();
          await new Promise<void>((resolve) => {
            success = resolve;
          });
        },
      },
    );
    await page.refresh();
    const pending = page.perform();
    await vi.advanceTimersByTimeAsync(4000);
    expect(read).toHaveBeenCalledTimes(1);
    await page.refresh(false);
    expect(page.action.value).toBeUndefined();
    success();
    await pending;
    expect(confirm).toHaveBeenCalledTimes(expected);
    page.dispose();
  },
);

// TC-SAGE-010
test("任务阶段不允许该锚点时，不登记宿主能力、不领取业务凭据", async () => {
  const launch = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: vi.fn().mockResolvedValue({
        ...fixture,
        currentTask: { ...task, step: "sidebar_draft" },
      }),
      launchWecomTaskStep: launch,
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply: vi.fn() },
  );
  await page.refresh();
  await page.perform();
  expect(page.action.value).toBeUndefined();
  expect(launch).not.toHaveBeenCalled();
  page.dispose();
});

// TC-SAGE-010
test("已就绪的填入锚点直接申请一次许可，确认后才重读任务", async () => {
  const read = vi.fn().mockResolvedValue({
    ...fixture,
    currentTask: draftTask,
  });
  const start = vi.fn().mockResolvedValue({ launch: grant });
  const apply = vi.fn(async (_l, _s, _step, _text, dispatch) => dispatch());
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: start,
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply },
  );
  await page.refresh();
  expect(page.action.value).toBe("sidebar_draft");
  await page.fillDraft();
  page.dispose();
  expect(read).toHaveBeenCalledTimes(2);
  expect(start.mock.invocationCallOrder[0]).toBeLessThan(
    read.mock.invocationCallOrder[1]!,
  );
  expect(start).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
});

// TC-SAGE-010
test("填入成功后只确认本次 Mint 回执，确认前不显示完成，成功后刷新和连点不重复填入", async () => {
  const launch = grant;
  const currentTask = draftTask;
  const read = vi
    .fn<TaskExecutionApi["getWecomTaskExecution"]>()
    .mockResolvedValue({ account, currentTask });
  let acknowledge!: (result: { confirmed: true }) => void;
  const confirm = vi.fn<TaskExecutionApi["confirmWecomTaskStep"]>(
    () =>
      new Promise((resolve) => {
        acknowledge = resolve;
      }),
  );
  const apply = vi.fn(async (_launch, _signal, _step, _text, dispatch) =>
    dispatch(),
  );
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: async () => ({ launch }),
      confirmWecomTaskStep: confirm,
    },
    "context",
    account,
    { apply },
  );
  await page.refresh();
  const first = page.fillDraft();
  await page.fillDraft();
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  expect(confirm).toHaveBeenCalledWith(
    {
      context: "context",
      executionId: "701",
      taskId: "501",
      recipientKind: "external",
      step: "sidebar_draft",
      handoffReceipt: launch.handoffReceipt,
      viewRevision: 2,
      recipientRef: task.recipientRef,
      attemptId: grant.attemptId,
      invocationId: grant.invocationId,
    },
    expect.any(AbortSignal),
  );
  expect(page.message.value).not.toContain("待办已完成");
  acknowledge({ confirmed: true });
  await first;
  expect(page.message.value).toContain("待办已完成");
  expect(page.message.value).not.toMatch(/已发送|发送成功|已送达/);
  page.suspend();
  read.mockResolvedValueOnce({
    account,
    currentTask: { ...currentTask, step: "none" },
  });
  await page.refresh();
  await page.fillDraft();
  expect(page.message.value).toContain("待办已完成");
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
  read.mockResolvedValueOnce({
    account,
    currentTask: { ...currentTask, executionId: "702" },
  });
  await page.refresh();
  expect(page.message.value).toBe("");
  expect(page.action.value).toBe("sidebar_draft");
  page.dispose();
});

// TC-SAGE-010
test("侧栏 JSSDK 已调用、确认丢失，刷新后同一次执行不再触发", async () => {
  const launch = grant;
  const start = vi.fn().mockResolvedValue({ launch });
  const confirm = vi.fn().mockRejectedValue(new Error("timeout"));
  const apply = vi.fn(async (_launch, _signal, _step, _text, dispatch) =>
    dispatch(),
  );
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: vi.fn().mockResolvedValue({
        ...fixture,
        currentTask: draftTask,
      }),
      launchWecomTaskStep: start,
      confirmWecomTaskStep: confirm,
    },
    "context",
    account,
    { apply },
  );
  await page.refresh();
  await page.fillDraft();
  expect(page.message.value).toContain("结果待核实");
  expect(page.message.value).not.toContain("待办已完成");
  await page.refresh();
  await page.fillDraft();
  expect(page.action.value).toBeUndefined();
  expect(start).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(confirm.mock.calls[0]?.[0]).toEqual(confirm.mock.calls[1]?.[0]);
  page.dispose();
});

test("发送许可的收件人类型变化，即使 ID 相同也不能继续", async () => {
  const currentTask = {
    ...task,
    type: "send_message" as const,
    recipientKind: "internal" as const,
  };
  const launch = grant;
  const confirm = vi.fn(),
    apply = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: async () => ({ ...fixture, currentTask }),
      launchWecomTaskStep: async () => ({ launch }),
      confirmWecomTaskStep: confirm,
    },
    "context",
    account,
    { apply },
  );
  await page.refresh();
  expect(page.action.value).toBe("open_chat");
  await page.perform();
  expect(apply).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  page.dispose();
});

test("侧栏领取后发现错人不确认，刷新及连点不能再领取，换执行才可继续", async () => {
  const read = vi
    .fn<TaskExecutionApi["getWecomTaskExecution"]>()
    .mockResolvedValue(fixture);
  const start = vi.fn().mockResolvedValue({ launch: grant });
  const apply = vi
    .fn(async (_l, _s, _step, _text, dispatch) => dispatch())
    .mockRejectedValueOnce(new TaskSdkFailure("当前单聊与任务客户不一致。"));
  const confirm = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: start,
      confirmWecomTaskStep: confirm,
    },
    "context",
    account,
    { apply },
  );
  await page.refresh();
  await page.fillDraft();
  expect(page.message.value).toContain("填入许可");
  expect(start).not.toHaveBeenCalled();
  const currentTask = draftTask;
  read.mockResolvedValue({ account, currentTask });
  await page.refresh();
  await page.fillDraft();
  expect(page.message.value).toContain("客户不一致");
  read.mockResolvedValueOnce({
    account,
    currentTask: { ...currentTask, step: "none" },
  });
  await page.refresh(false);
  expect(page.message.value).toContain("客户不一致");
  expect(page.action.value).toBeUndefined();
  await page.refresh();
  expect(page.action.value).toBeUndefined();
  await page.fillDraft();
  expect(start).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();
  read.mockResolvedValue({
    account,
    currentTask: { ...currentTask, executionId: "702" },
  });
  await page.refresh();
  await Promise.all([page.fillDraft(), page.fillDraft()]);
  await page.fillDraft();
  expect(start).toHaveBeenCalledTimes(2);
  expect(confirm).toHaveBeenCalledTimes(1);
  read.mockResolvedValue({
    ...fixture,
    account: { ...account, accountId: "126" },
  });
  await page.refresh();
  expect(page.phase.value).toBe("unauthorized");
  page.dispose();
});

test("侧栏从等待许可到可填入只等一秒，无需页面预签名", async () => {
  vi.useFakeTimers();
  const permitted = {
    ...task,
    step: "sidebar_draft",
    stage: "running",
  } as const;
  const read = vi
    .fn<TaskExecutionApi["getWecomTaskExecution"]>()
    .mockResolvedValue({ account, currentTask: permitted });
  const start = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: start,
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply: vi.fn() },
  );
  await page.refresh(true, { account, currentTask: { ...task, step: "none" } });
  expect(read).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(read).toHaveBeenCalledTimes(1);
  expect(page.action.value).toBe("sidebar_draft");
  expect(read.mock.calls.every(([query]) => !query.includeHostConfig)).toBe(
    true,
  );
  expect(start).not.toHaveBeenCalled();
  page.dispose();
});

test("模板侧栏核对后才能取得正文，A 确认后只显示 B，不自动打开", async () => {
  const a = { ...draftTask, step: "none", viewRevision: 3, text: "" } as const;
  const b = {
    ...task,
    recipient: "客户 B",
    executionId: "702",
    recipientRef: "customer-b",
    viewRevision: 4,
  };
  const read = vi
    .fn()
    .mockResolvedValueOnce({ ...fixture, currentTask: a })
    .mockResolvedValueOnce({
      account,
      currentTask: { ...a, step: "sidebar_draft", text: "正文" },
    })
    .mockResolvedValue({ account, currentTask: b });
  const launch = vi.fn().mockResolvedValue({ launch: grant });
  const apply = vi.fn(async (_launch, _signal, _step, _text, dispatch) =>
    dispatch(),
  );
  const confirm = vi.fn().mockResolvedValue({ confirmed: true });
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: launch,
      confirmWecomTaskStep: confirm,
    },
    "context",
    account,
    { apply, inspect: async () => "sidebar" },
  );
  await page.refresh();
  expect(read.mock.calls[1]?.[0].sidebarRecipient).toBe("customer-a");
  await page.fillDraft();
  expect(launch.mock.calls[0]?.[0].viewRevision).toBe(3);
  expect(confirm.mock.calls[0]?.[0]).toMatchObject({
    attemptId: "71",
    invocationId: grant.invocationId,
  });
  expect(page.task.value?.recipient).toBe("客户 B");
  expect(page.action.value).toBe("open_chat");
  expect(apply).toHaveBeenCalledTimes(1);
  page.dispose();
});

// TC-SAGE-010
test("领取后许可过期或正文已换，不能调用宿主或确认", async () => {
  for (const change of [
    { expiresAt: 1 },
    { text: "其他正文" },
    { text: undefined },
  ]) {
    const confirm = vi.fn(),
      apply = vi.fn();
    const page = createTaskExecutionPage(
      {
        getWecomTaskExecution: async () => ({
          account,
          currentTask: draftTask,
        }),
        launchWecomTaskStep: async () => ({ launch: { ...grant, ...change } }),
        confirmWecomTaskStep: confirm,
      },
      "context",
      account,
      { apply },
    );
    await page.refresh();
    await page.fillDraft();
    expect(apply).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    page.dispose();
  }
});

test("核对 A 的侧栏期间执行切换到 B，拒绝直接套用 A 的核对结果", async () => {
  vi.useFakeTimers();
  const b = {
    ...draftTask,
    executionId: "702",
    recipientRef: "customer-b",
    recipient: "客户 B",
    text: "仅 B 可见",
  };
  const read = vi
    .fn()
    .mockResolvedValueOnce({
      ...fixture,
      currentTask: { ...draftTask, step: "none", text: "" },
    })
    .mockResolvedValueOnce({ account, currentTask: b })
    .mockResolvedValue({
      account,
      currentTask: { ...b, step: "none", text: "" },
    });
  const launch = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: launch,
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { inspect: async () => "sidebar", apply: vi.fn() },
  );
  await page.refresh();
  expect(page.action.value).toBeUndefined();
  expect(page.task.value).toBeUndefined();
  await page.fillDraft();
  expect(launch).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(4000);
  expect(page.task.value?.executionId).toBe("702");
  expect(page.task.value?.text).toBe("");
  page.dispose();
});

test("同一执行换视图版本后，迟到的旧许可不能操作宿主", async () => {
  let finish!: (value: { launch: typeof grant }) => void;
  const launch = vi.fn<TaskExecutionApi["launchWecomTaskStep"]>(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const apply = vi.fn(),
    confirm = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: vi
        .fn()
        .mockResolvedValue({
          ...fixture,
          currentTask: { ...task, viewRevision: 3 },
        }),
      launchWecomTaskStep: launch,
      confirmWecomTaskStep: confirm,
    },
    "context",
    account,
    { apply },
  );
  await page.refresh(true, fixture);
  const pending = page.perform();
  await page.refresh(false);
  finish({ launch: grant });
  await pending;
  expect(apply).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  expect(page.task.value?.viewRevision).toBe(3);
  page.dispose();
});

test("打开会话切到后台再切回，成功回执后立即重读，迟到刷新不覆盖新任务", async () => {
  let done!: () => void;
  const apply = vi.fn(async (_launch, _signal, _step, _text, dispatch) => {
    dispatch();
    await new Promise<void>((resolve) => {
      done = resolve;
    });
  });
  let finish!: (view: typeof fixture) => void;
  const read = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue({
      account,
      currentTask: { ...task, executionId: "702", viewRevision: 3 },
    });
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: vi.fn().mockResolvedValue({ launch: grant }),
      confirmWecomTaskStep: vi.fn().mockResolvedValue({ confirmed: true }),
    },
    "context",
    account,
    { apply },
  );
  await page.refresh(true, fixture);
  const pending = page.perform();
  await vi.waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
  page.suspend();
  const visible = page.refresh();
  done();
  await pending;
  finish(fixture);
  await visible;
  expect(read).toHaveBeenCalledTimes(2);
  expect(page.task.value?.executionId).toBe("702");
  expect(apply).toHaveBeenCalledTimes(1);
  page.dispose();
});

test("宿主指向其他客户时即使收到有正文的快照也撤下填入入口", async () => {
  const launch = vi.fn();
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: vi
        .fn()
        .mockResolvedValue({ ...fixture, currentTask: draftTask }),
      launchWecomTaskStep: launch,
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply: vi.fn(), inspect: async () => "different_chat" },
  );
  await page.refresh();
  expect(page.action.value).toBeUndefined();
  expect(page.task.value?.text).toBe("");
  expect(page.task.value?.waitingReason).toBe("wrong_host");
  await page.fillDraft();
  expect(launch).not.toHaveBeenCalled();
  page.dispose();
});

test("同一执行切到填入阶段，核对宿主期间保留模板且撤下正文和许可", async () => {
  let release!: (value: "different_chat") => void;
  const inspect = vi.fn(
    () => new Promise<"different_chat">((resolve) => { release = resolve; }),
  );
  const read = vi.fn().mockResolvedValue({ ...fixture, currentTask: draftTask });
  const page = createTaskExecutionPage(
    {
      getWecomTaskExecution: read,
      launchWecomTaskStep: vi.fn(),
      confirmWecomTaskStep: vi.fn(),
    },
    "context",
    account,
    { apply: vi.fn(), inspect },
  );
  await page.refresh(true, fixture);
  const transition = page.resume();
  await vi.waitFor(() => expect(inspect).toHaveBeenCalledOnce());
  await page.resume();
  expect(read).toHaveBeenCalledOnce();
  expect(page.task.value?.executionId).toBe(task.executionId);
  expect(page.task.value?.text).toBe("");
  expect(page.action.value).toBeUndefined();
  release("different_chat");
  await transition;
  expect(page.task.value?.waitingReason).toBe("wrong_host");
  page.dispose();
});
