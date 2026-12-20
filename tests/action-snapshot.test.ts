import { effectScope, shallowReactive } from "vue";
import { afterEach, expect, test, vi } from "vitest";
import type { SessionState } from "../src/auth/session";
import type { WorkApi } from "../src/api/work-plugins";
import { useActionCheck } from "../src/features/plugins/action-check";

const entries = (["send", "bind", "exit_preview", "exit"] as const).map(
  (kind, i) => ({ kind, actionId: String(i + 1), actionVersion: 2 }),
);
function page(nextCursor: string | null = null, lifetime = 15_000) {
  const counts = {
    total: 1,
    ready: 0,
    unknown: 1,
    reasons: [{ code: "login_unknown" as const, count: 1 }],
  };
  return {
    ...counts,
    nextCursor,
    builtins: entries.map((entry) => ({ ...entry, ...counts })),
    snapshot: {
      checkedAt: "2026-12-20T09:00:00Z",
      observedAt: null,
      validUntil: new Date(
        Date.parse("2026-12-20T09:00:00Z") + lifetime,
      ).toISOString(),
      mainWindow: 0,
      loginWindow: 0,
      unconfirmed: 1,
      conflict: 1,
      missing: 0,
      verified: 0,
    },
  };
}
function setup(readiness: WorkApi["readiness"]) {
  const state = shallowReactive<SessionState>({
    phase: "ready",
    canLogout: true,
    session: {
      rootWorkspace: { id: "1", name: "空间" },
      user: { id: "2", loginName: "operator" },
      membership: { role: "manager" },
      accessContextVersion: "1",
    },
  });
  const scope = effectScope();
  const input = shallowReactive({
    pluginId: "default",
    pluginVersion: 2,
    entries,
    all: true,
  });
  const check = scope.run(() =>
    useActionCheck(
      { state, withAccess: async (_, load) => load("token") },
      "1",
      () => ({ ...input, api: { readiness } }),
    ),
  )!;
  return { check, state, input, scope };
}
afterEach(() => {
  vi.useRealTimers();
});

// TC-SAGE-017
test("四个入口共读每页一次，按最早到期页扣除请求耗时，过期清空所有结果", async () => {
  vi.useFakeTimers();
  const load = vi.fn<WorkApi["readiness"]>(
    async (_token, _id, { cursor, includeBuiltins }) => {
      expect(includeBuiltins).toBe("1");
      vi.advanceTimersByTime(400);
      return cursor ? page() : page("9", 1000);
    },
  );
  const { check, scope } = setup(load);
  await check.refresh();
  expect(load).toHaveBeenCalledTimes(2);
  expect(check.result.value?.snapshot?.conflict).toBe(2);
  for (const e of entries)
    expect(check.result.value?.actions.get(e.actionId)?.unknown).toBe(2);
  vi.advanceTimersByTime(199);
  expect(check.expired.value).toBe(false);
  vi.advanceTimersByTime(1);
  expect(check.expired.value).toBe(true);
  expect(check.result.value).toBeUndefined();
  scope.stop();
});
// TC-SAGE-017
test.each([
  "legacy",
  "duplicate",
  "wrongVersion",
  "wrongTotal",
  "missingRow",
  "badTime",
])("拒绝混用旧版或不完整的整包核对 %s", async (kind) => {
  const load = vi
    .fn<WorkApi["readiness"]>()
    .mockResolvedValueOnce(page())
    .mockImplementationOnce(async () => {
      const next = page();
      if (kind === "legacy")
        return { ready: 1, unknown: 0, total: 1, nextCursor: null };
      if (kind === "duplicate") next.builtins.push(next.builtins[0]!);
      if (kind === "wrongVersion") next.builtins[0]!.actionVersion++;
      if (kind === "wrongTotal") next.builtins[0]!.total++;
      if (kind === "missingRow") next.builtins.pop();
      if (kind === "badTime") next.snapshot.checkedAt = "bad";
      return next;
    });
  const { check, scope } = setup(load);
  await check.refresh();
  expect(check.result.value).toBeDefined();
  await check.refresh();
  expect(check.result.value).toBeUndefined();
  expect(check.failure.value).toBe("unavailable");
  scope.stop();
});

test("跨页失败、重复游标都不回填上一次就绪结果", async () => {
  const load = vi
    .fn<WorkApi["readiness"]>()
    .mockResolvedValueOnce(page())
    .mockResolvedValueOnce(page("12"))
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValue(page("12"));
  const { check, scope } = setup(load);
  await check.refresh();
  expect(check.result.value).toBeDefined();
  await check.refresh();
  expect(check.result.value).toBeUndefined();
  await check.refresh();
  expect(check.failure.value).toBe("unavailable");
  expect(load).toHaveBeenCalledTimes(5);
  scope.stop();
});

test.each(["release", "session"])(
  "切换 %s 取消加载，迟到数据不得恢复",
  async (change) => {
    let finish!: (value: ReturnType<typeof page>) => void;
    const deferred = new Promise<ReturnType<typeof page>>((resolve) => {
      finish = resolve;
    });
    const load = vi.fn<WorkApi["readiness"]>().mockReturnValue(deferred);
    const { check, state, input, scope } = setup(load);
    const request = check.refresh();
    if (change === "release") input.pluginVersion = 3;
    else state.session = undefined;
    expect(load.mock.calls[0]![3].aborted).toBe(true);
    finish(page("2"));
    await request;
    expect(load).toHaveBeenCalledTimes(1);
    expect(check.result.value).toBeUndefined();
    scope.stop();
  },
);
test("单项核对内置动作在返回前过期则不显示就绪", async () => {
  vi.useFakeTimers();
  const load = vi.fn<WorkApi["readiness"]>().mockImplementation(async () => {
    vi.advanceTimersByTime(2000);
    return page(null, 1000);
  });
  const { check, input, scope } = setup(load);
  input.all = false;
  input.entries = [entries[0]!];
  await check.refresh();
  expect(load.mock.calls[0]![2].includeBuiltins).toBeUndefined();
  expect(check.result.value).toBeUndefined();
  expect(check.expired.value).toBe(true);
  scope.stop();
});

test("一个请求重试期间旧结果过期，不会清空新结果", async () => {
  vi.useFakeTimers();
  const load = vi
    .fn<WorkApi["readiness"]>()
    .mockResolvedValueOnce(page(null, 2000))
    .mockResolvedValueOnce(page(null, 6000));
  const { check, scope } = setup(load);
  await check.refresh();
  await check.refresh();
  vi.advanceTimersByTime(3000);
  expect(check.result.value?.actions.size).toBe(4);
  expect(check.expired.value).toBe(false);
  scope.stop();
});

test("恢复休眠页面时即使计时器被限速也要重新核对", async () => {
  vi.useFakeTimers();
  const document = new EventTarget();
  vi.stubGlobal("document", document);
  const { check, scope } = setup(async () => page());
  try {
    await check.refresh();
    vi.setSystemTime(Date.now() + 46_000);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(check.result.value).toBeUndefined();
    expect(check.expired.value).toBe(true);
  } finally {
    scope.stop();
    vi.unstubAllGlobals();
  }
});
