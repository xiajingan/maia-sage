import { expect, test, vi, afterEach } from "vitest";
import { createExecutionApi } from "../src/api/execution-tasks";
const signal = new AbortController().signal;
const api = createExecutionApi("https://localhost");
afterEach(() => vi.unstubAllGlobals());

// TC-SAGE-016
test("多目标任务仅一次提交有序且不重复的目标和固定版本，保留正文换行", async () => {
  const request = {
    type: "execution_template" as const,
    accountId: "10",
    targetIds: ["20", "21"],
    templateId: "31",
    templateVersion: 2,
    text: " 你好\n 祝顺利 ",
    requestId: crypto.randomUUID(),
  };
  const fetch = vi.fn(async (req: Request) => {
    expect(req.url).toBe("https://localhost/api/mint/v1/fixed-tasks/publish");
    expect(req.headers.get("Authorization")).toBe("Bearer test");
    expect(await req.json()).toEqual(request);
    return Response.json({ taskId: "55" });
  });
  vi.stubGlobal("fetch", fetch);
  await expect(api.publish("test", request, signal)).resolves.toEqual({
    taskId: "55",
  });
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
test("执行任务详情分开展示交接和发送，拒绝串任务及无效状态", async () => {
  const task = {
    type: "execution_template",
    taskId: "55",
    templateName: "问候",
    templateId: "8",
    templateVersion: 2,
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
