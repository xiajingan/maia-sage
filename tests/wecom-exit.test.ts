import { afterEach, expect, test, vi } from "vitest";
import { createMudApi, type WecomExitOperation } from "../src/api/mud";
import { createWecomExitPage } from "../src/features/terminals/wecom-exit";

const evidence = { digest: "a".repeat(64), imageDataUrl: "data:image/png;base64,YQ==" };
const prepare: WecomExitOperation = {
  operationId: "110",
  terminalId: "101",
  mode: "unbind_and_exit",
  phase: "preparing",
  unbound: false,
  expiresAt: "2030-01-01T00:00:00.000Z",
};
const awaiting: WecomExitOperation = { ...prepare, phase: "awaiting_confirmation", evidence };
const intent = { mode: "unbind_and_exit", accountId: "201", bindingVersion: 3 } as const;
const signal = new AbortController().signal;

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test("请求退出、读取、确认和取消时使用管理端契约并禁止缓存", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(awaiting));
  const api = createMudApi("https://localhost");
  const input = { ...intent, requestId: "same-request" };
  await expect(api.createWecomExit("token", "101", input, signal)).resolves.toEqual(awaiting);
  await api.getWecomExit("token", "101", "110", signal);
  await api.confirmWecomExit("token", "101", "110", evidence.digest, signal);
  await api.cancelWecomExit("token", "101", "110", signal);
  const requests = fetch.mock.calls.map(([request]) => request as Request);
  const base = "/api/mud/v1/terminals/101/wecom-exit-operations";
  expect(requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ["POST", base], ["GET", `${base}/110`], ["POST", `${base}/110/confirm`], ["POST", `${base}/110/cancel`],
  ]);
  for (const request of requests) {
    expect(request.cache).toBe("no-store");
    expect(request.headers.get("Authorization")).toBe("Bearer token");
  }
  expect(await requests[0]?.json()).toEqual(input);
  expect(await requests[2]?.json()).toEqual({ evidenceDigest: evidence.digest });
  expect(await requests[3]?.json()).toEqual({});
});

test("拒绝通过截图地址加载外部内容", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({
    ...awaiting, evidence: { ...evidence, imageDataUrl: "https://other.invalid/avatar.png" },
  }));
  await expect(createMudApi("https://localhost").getWecomExit("token", "101", "110", signal))
    .rejects.toMatchObject({ status: 0 });
});

test("只确认当前截图，确认超时后查询原操作并分别更新解绑与退出结果", async () => {
  vi.useFakeTimers();
  const changed = vi.fn();
  const get = vi.fn().mockResolvedValueOnce(awaiting).mockResolvedValueOnce({ ...prepare, phase: "failed", unbound: true });
  const confirm = vi.fn().mockRejectedValue(new Error("timeout"));
  const page = createWecomExitPage({ create: vi.fn().mockResolvedValue(prepare), get, confirm, cancel: vi.fn() }, changed);
  page.open("101", "测试终端", intent);
  await vi.advanceTimersByTimeAsync(2_000);

  expect(page.active.value?.operation?.evidence).toEqual(evidence);
  await page.confirm("stale-preview");
  expect(confirm).not.toHaveBeenCalled();
  await Promise.all([page.confirm(evidence.digest), page.confirm(evidence.digest)]);
  expect(confirm).toHaveBeenCalledExactlyOnceWith("101", "110", evidence.digest, expect.any(AbortSignal));
  expect(page.active.value?.issue?.message).toContain("查询原操作");
  expect(page.active.value?.operation?.evidence).toBeUndefined();

  page.close();
  page.open("101", "测试终端");
  await vi.advanceTimersByTimeAsync(0);
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenLastCalledWith("101", "110", expect.any(AbortSignal));
  expect(page.active.value?.operation).toMatchObject({ phase: "failed", unbound: true });
  expect(changed).toHaveBeenCalledTimes(1);
  page.close();
  expect(page.has("101")).toBe(false);
});

test("发起超时后重用请求编号，关闭弹窗清除截图，重新查看仍可取消", async () => {
  vi.useFakeTimers();
  const create = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(awaiting);
  const get = vi.fn().mockResolvedValue(awaiting);
  const cancel = vi.fn().mockResolvedValue({ ...prepare, phase: "cancelled" });
  const page = createWecomExitPage({ create, get, cancel, confirm: vi.fn() }, vi.fn());
  page.open("101", "测试终端", intent);
  await vi.advanceTimersByTimeAsync(0);
  expect(page.active.value?.issue).toBeDefined();
  await page.check();
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[0]?.[1]).toEqual(create.mock.calls[1]?.[1]);
  expect(page.active.value?.operation?.evidence).toEqual(evidence);

  page.close();
  expect(page.active.value).toBeUndefined();
  page.open("101", "测试终端");
  await vi.advanceTimersByTimeAsync(0);
  await page.cancel();
  expect(cancel).toHaveBeenCalledExactlyOnceWith("101", "110", expect.any(AbortSignal));
  expect(page.active.value?.operation?.phase).toBe("cancelled");
  page.clear();
});
