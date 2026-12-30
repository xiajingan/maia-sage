import { expect, test, vi, afterEach } from "vitest";
import { createExecutionApi } from "../src/api/execution-tasks";
const signal = new AbortController().signal;
const api = createExecutionApi("https://localhost");
afterEach(() => vi.unstubAllGlobals());

// TC-SAGE-016
test("多目标任务仅一次提交有序且不重复的目标和模板 ID，保留正文换行", async () => {
  const request = {
    accountId: "10",
    targetIds: ["20", "21"],
    templateId: "31",
    text: " 你好\n 祝顺利 ",
    requestId: crypto.randomUUID(),
  };
  const fetch = vi.fn(async (req: Request) => {
    expect(req.url).toBe("https://localhost/api/mint/v1/execution-tasks");
    expect(req.headers.get("Authorization")).toBe("Bearer test");
    expect(await req.json()).toEqual(request);
    return Response.json({ taskId: "55" });
  });
  vi.stubGlobal("fetch", fetch);
  await expect(api.publish("test", request, signal)).resolves.toEqual({
    taskId: "55",
  });
  const pinned = { ...request, templateVersion: 2 };
  await expect(api.publish("test", pinned, signal)).rejects.toThrow();
  for (const targetIds of [
    [],
    ["20", "20"],
    Array.from({ length: 33 }, (_, i) => String(i + 1)),
  ])
    await expect(
      api.publish("test", { ...request, targetIds }, signal),
    ).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});

// TC-SAGE-016
test("跟进任务按用户选择提交执行方式，自动填写不允许传入消息正文", async () => {
  const request = {
    accountId: "10",
    targetIds: ["20"],
    templateId: "34",
    followupMode: "automatic" as const,
    requestId: crypto.randomUUID(),
  };
  const fetch = vi.fn(async (req: Request) => {
    expect(await req.json()).toEqual(request);
    return Response.json({ taskId: "55" });
  });
  vi.stubGlobal("fetch", fetch);
  await expect(api.publish("test", request, signal)).resolves.toEqual({ taskId: "55" });
  await expect(api.publish("test", { ...request, text: "请发送" }, signal)).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});

// TC-SAGE-016
test("执行任务详情分开展示交接和发送，拒绝串任务及无效状态", async () => {
  const task = {
    taskId: "55",
    templateName: "问候",
    templateId: "8",
    accountId: "9",
    targetCount: 1,
    completedCount: 1,
    status: "completed",
    createdAt: "2026-12-23T08:00:00.000Z",
    items: [
      { targetId: "22", name: "A", status: "completed", sendStatus: "unknown" },
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(task)),
  );
  await expect(api.detail("test", "55", signal)).resolves.toEqual(task);
  await expect(api.detail("test", "56", signal)).rejects.toThrow();
  task.items[0]!.status = "failed";
  task.completedCount = 0;
  task.status = "needs_attention";
  await expect(api.detail("test", "55", signal)).resolves.toEqual(task);
  task.items[0]!.sendStatus = "completed";
  await expect(api.detail("test", "55", signal)).rejects.toThrow();
});

test("跟进详情保留执行中、失败与待核对，拒绝未知失败原因", async () => {
  const task = {
    taskId: "55", templateId: "34", templateName: "客户跟进记录", accountId: "9",
    targetCount: 3, completedCount: 0, failedCount: 1, reviewCount: 1,
    status: "needs_attention", purpose: "customer_followup", createdAt: "2026-12-30T12:25:00.000Z",
    items: [
      { targetId: "22", name: "A", status: "failed", reason: "before_steps" },
      { targetId: "23", name: "B", status: "review", reason: "unconfirmed" },
      { targetId: "24", name: "C", status: "queued" },
    ],
  };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(task)));
  await expect(api.detail("test", "55", signal)).resolves.toEqual(task);
  task.items[1] = { targetId: "23", name: "B", status: "running" };
  task.reviewCount = 0;
  task.status = "running";
  await expect(api.detail("test", "55", signal)).resolves.toEqual(task);
  task.items[0]!.reason = "arbitrary";
  await expect(api.detail("test", "55", signal)).rejects.toThrow();
});
