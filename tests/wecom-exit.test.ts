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

test("发起超时后重用请求编号，关闭弹窗取消未确认操作并清除截图", async () => {
  vi.useFakeTimers();
  const create = vi.fn().mockImplementationOnce(async (_id, _input, _signal, delivery) => {
    delivery.sent();
    throw new Error("timeout");
  }).mockResolvedValueOnce(awaiting);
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
  await vi.advanceTimersByTimeAsync(0);
  expect(cancel).toHaveBeenCalledExactlyOnceWith("101", "110", expect.any(AbortSignal));
  expect(page.has("101")).toBe(false);
  expect(get).not.toHaveBeenCalled();
  page.clear();
});

test("关闭期间等在途初次发起完成，再取消原操作一次", async () => {
  vi.useFakeTimers();
  let completeCreate!: (value: WecomExitOperation) => void;
  const request = new Promise<WecomExitOperation>((resolve) => { completeCreate = resolve; });
  const cancel = vi.fn().mockResolvedValue({ ...awaiting, phase: "cancelled", evidence: undefined });
  const confirm = vi.fn();
  const page = createWecomExitPage({ create: vi.fn().mockReturnValue(request), get: vi.fn(), confirm, cancel }, vi.fn());
  page.open("101", "测试终端", intent);
  page.close();
  expect(page.active.value).toBeUndefined();
  expect(cancel).not.toHaveBeenCalled();
  completeCreate(awaiting);
  await vi.advanceTimersByTimeAsync(0);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();
  expect(page.has("101")).toBe(false);
  page.clear();
});

test("确认提交后关闭保留原操作，供结果待核实时重新查看", async () => {
  vi.useFakeTimers();
  let completeConfirm!: (value: WecomExitOperation) => void;
  const request = new Promise<WecomExitOperation>((resolve) => { completeConfirm = resolve; });
  const unknown = { ...awaiting, phase: "unknown" as const, evidence: undefined };
  const cancel = vi.fn();
  const get = vi.fn().mockResolvedValue(unknown);
  const page = createWecomExitPage({ create: vi.fn().mockResolvedValue(awaiting), get, confirm: vi.fn().mockReturnValue(request), cancel }, vi.fn());
  page.open("101", "测试终端", intent);
  await vi.advanceTimersByTimeAsync(0);
  const confirmation = page.confirm(evidence.digest);
  page.close();
  completeConfirm(unknown);
  await confirmation;
  expect(cancel).not.toHaveBeenCalled();
  expect(page.has("101")).toBe(true);
  page.open("101", "测试终端");
  await vi.advanceTimersByTimeAsync(0);
  expect(page.active.value?.operation?.phase).toBe("unknown");
  page.clear();
});

// TC-SAGE-005
test("令牌跳转前未发起请求时不写入待恢复记录，本地拒绝后不锁定仅解绑", async () => {
  vi.useFakeTimers();
  const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() };
  vi.stubGlobal("sessionStorage", storage);
  try {
    const page = createWecomExitPage({
      create: vi.fn().mockResolvedValue(undefined), get: vi.fn(), confirm: vi.fn(), cancel: vi.fn(),
    }, vi.fn(), () => "exit");
    page.open("101", "终端", intent);
    expect(storage.setItem).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(page.active.value?.rejected).toBe(true);
    expect(page.active.value?.issue?.message).toContain("未发起");
    page.close();
    expect(page.has("101")).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("发起后丢失响应，刷新不自动调用，用户查看时使用原请求号和绑定版本", async () => {
  vi.useFakeTimers();
  const saved = new Map<string,string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key:string) => saved.get(key), setItem: (key:string,value:string)=>saved.set(key,value),
    removeItem: (key:string)=>saved.delete(key),
  });
  try {
    const calls: unknown[]=[];
    const make = () => createWecomExitPage({
      create: async (_id, input, _signal, delivery) => {
        calls.push({input,recovering:delivery.recovering});
        delivery.sent();
        if (calls.length === 1)throw Error("timeout");
        return awaiting;
      }, get: vi.fn(), confirm: vi.fn(), cancel: vi.fn(),
    }, vi.fn(), () => "exit");
    const first=make();
    first.open("101", "终端", intent);
    const input=first.active.value!.input;
    await vi.advanceTimersByTimeAsync(0);
    expect(first.active.value?.issue?.message).toContain("查询原操作");
    first.clear();
    const second=make();
    second.restore();
    expect(second.has("101")).toBe(true);
    expect(calls).toHaveLength(1);
    second.open("101","终端");
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual([{input,recovering:false},{input,recovering:true}]);
    expect(second.active.value?.operationId).toBe("110");
    second.clear();
  } finally {
    vi.unstubAllGlobals();
  }
});

// TC-SAGE-005
test("独立退出成功后跨页等待新观测，旧状态和未知都不能解锁绑定", async () => {
  vi.useFakeTimers();
  let saved: string | undefined;
  vi.stubGlobal("sessionStorage", {
    getItem: () => saved,
    setItem: (_key: string, value: string) => { saved = value; },
    removeItem: () => { saved = undefined; },
  });
  const create = vi.fn().mockResolvedValue({ ...awaiting, mode: "exit" });
  const confirm = vi.fn().mockResolvedValue({ ...prepare, mode: "exit", phase: "completed" });
  const page = createWecomExitPage({ create, confirm, get: vi.fn(), cancel: vi.fn() }, vi.fn(), () => "test");
  page.open("101", "测试终端", { mode: "exit" });
  await vi.advanceTimersByTimeAsync(0);
  await page.confirm(evidence.digest);
  page.close();
  expect(page.has("101")).toBe(false);
  expect(page.waiting("101")).toBe(true);
  expect(saved).not.toMatch(/image|digest/);
  page.clear();
  page.restore();
  const old = new Date().toISOString();
  await vi.advanceTimersByTimeAsync(5000);
  page.observe("101", { state: "signed_out", observedAt: old });
  page.observe("101", { state: "unknown", observedAt: new Date().toISOString() });
  expect(page.waiting("101")).toBe(true);
  page.observe("101", { state: "signed_out", observedAt: new Date().toISOString() });
  expect(page.waiting("101")).toBe(false);
  expect(saved).toBeUndefined();
  vi.unstubAllGlobals();
});

// TC-SAGE-005
test("独立退出预览到期即清除截图，不再发出确认或进入成功等待", async () => {
  vi.useFakeTimers();
  const expired = { ...awaiting, mode: "exit", expiresAt: new Date(Date.now() + 500).toISOString() };
  const confirm = vi.fn();
  const get = vi.fn().mockResolvedValue({ ...expired, phase: "failed", reason: "CONFIRMATION_EXPIRED" });
  const page = createWecomExitPage({ create: vi.fn().mockResolvedValue(expired), confirm, get, cancel: vi.fn() }, vi.fn());
  page.open("101", "终端", { mode: "exit" });
  await vi.advanceTimersByTimeAsync(0);
  expect(page.active.value?.operation?.evidence).toEqual(evidence);
  await vi.advanceTimersByTimeAsync(500);
  await page.confirm(evidence.digest);
  expect(confirm).not.toHaveBeenCalled();
  expect(page.active.value?.operation?.evidence).toBeUndefined();
  expect(page.active.value?.operation?.reason).toBe("CONFIRMATION_EXPIRED");
  page.close();
  expect(page.waiting("101")).toBe(false);
});

// TC-SAGE-005
test("确认已发出后关闭，迟到的独立退出完成结果仍须等新的企微观测", async () => {
  vi.useFakeTimers();
  const cancel = vi.fn();
  const create = vi.fn().mockResolvedValue({ ...awaiting, mode: "exit" });
  const confirm = vi.fn().mockResolvedValue({ ...prepare, mode: "exit", phase: "completed" });
  const page = createWecomExitPage({ create, confirm, get: vi.fn(), cancel }, vi.fn());
  page.open("101", "终端", { mode: "exit" });
  await vi.advanceTimersByTimeAsync(0);
  const done = page.confirm(evidence.digest);
  page.close();
  await done;
  expect(page.active.value).toBeUndefined();
  expect(page.waiting("101")).toBe(true);
  page.open("101", "终端", { mode: "exit" });
  expect(create).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_000);
  page.observe("101", { state: "signed_in", observedAt: new Date().toISOString() });
  expect(page.waiting("101")).toBe(false);
  page.clear();
});

// TC-SAGE-005
test("独立退出请求丢失只查原操作，明确未知须本人知晓后等新观测", async () => {
  vi.useFakeTimers();
  const create = vi.fn().mockResolvedValue({ ...awaiting, mode: "exit" });
  const confirm = vi.fn().mockRejectedValue(new Error("timeout"));
  const get = vi.fn().mockResolvedValue({ ...prepare, mode: "exit", phase: "unknown" });
  const cancel = vi.fn();
  const page = createWecomExitPage({ create, get, confirm, cancel }, vi.fn());
  page.open("101", "终端", { mode: "exit" });
  await vi.advanceTimersByTimeAsync(0);
  await page.confirm(evidence.digest);
  page.close(true);
  expect(page.has("101")).toBe(true);
  page.open("101", "终端");
  await vi.advanceTimersByTimeAsync(6000);
  expect(get).toHaveBeenCalledTimes(1);
  page.close();
  expect(page.has("101")).toBe(true);
  page.open("101", "终端");
  await vi.advanceTimersByTimeAsync(0);
  page.close(true);
  expect(page.has("101")).toBe(false);
  expect(page.waitingUnknown("101")).toBe(true);
  const old = new Date().toISOString();
  await vi.advanceTimersByTimeAsync(1000);
  page.observe("101", { state: "signed_out", observedAt: old });
  expect(page.waiting("101")).toBe(true);
  page.observe("101", { state: "signed_out", observedAt: new Date().toISOString() });
  expect(page.waiting("101")).toBe(false);
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
  page.clear();
});
