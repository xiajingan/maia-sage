import { effectScope, shallowReactive } from "vue";
import { expect, test, vi } from "vitest";
import { ApiFailure, type SessionState } from "../src/auth/session";
import { usePluginCatalog } from "../src/features/plugins/plugin-catalog";

function session(role: "manager" | "member" = "manager") {
  const state = shallowReactive<SessionState>({
    phase: "ready",
    canLogout: true,
    session: {
      rootWorkspace: { id: "1", name: "华东公司" },
      user: { id: "2", loginName: "operator" },
      membership: { role },
      accessContextVersion: "1",
    },
  });
  return {
    state,
    withAccess: async <T>(
      _signal: AbortSignal,
      load: (token: string) => Promise<T>,
    ) => load("session-token"),
  };
}

// TC-SAGE-011
test("目录读取失败可以重试，目录空与权限不足分别显示，切换根后丢弃旧读取", async () => {
  const controller = session();
  const list = vi
    .fn()
    .mockRejectedValueOnce(new ApiFailure(503))
    .mockResolvedValueOnce({ items: [] });
  const scope = effectScope();
  const page = scope.run(() =>
    usePluginCatalog(controller, { listPlugins: list }, "1"),
  )!;
  await page.refresh();
  expect(page.failure.value).toBe("unavailable");
  await page.refresh();
  expect(page.result.value?.items).toEqual([]);
  expect(page.canRegister.value).toBe(true);

  let complete!: (result: { items: [] }) => void;
  list.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const pending = page.refresh();
  const signal = list.mock.calls.at(-1)?.[2] as AbortSignal;
  controller.state.session = {
    ...controller.state.session!,
    rootWorkspace: { id: "3", name: "华南公司" },
  };
  expect(signal.aborted).toBe(true);
  complete({ items: [] });
  await pending;
  expect(page.result.value).toBeUndefined();
  expect(page.canRegister.value).toBe(false);

  await page.refresh();
  expect(page.failure.value).toBe("denied");
  expect(list).toHaveBeenCalledTimes(3);
  scope.stop();
});

const catalogItem = {
  id: "wecom-group-management",
  version: 2,
  minCeltVersion: "1.12.0",
  state: "registered",
  digest: "4".repeat(64),
  source: "signed",
  canManage: true,
  operations: [
    {
      id: "publish-group-announcement",
      version: 1,
      name: "发布企微群公告",
      description: "更新当前工作群的群公告。",
      application: "wecom",
      implementation: "wecom.publish-group-announcement",
      inputSchema: {},
      outputSchema: {},
    },
  ],
  actions: [],
  resources: [],
} as const;

// TC-SAGE-011
test("启用结果未知时重新读取版本状态，挂起的命令不会再次提交", async () => {
  const controller = session();
  const listPlugins = vi
    .fn()
    .mockResolvedValueOnce({ items: [catalogItem] })
    .mockResolvedValueOnce({ items: [{ ...catalogItem, state: "enabled" }] });
  let fail!: (reason: unknown) => void;
  const enablePluginVersion = vi.fn(
    () =>
      new Promise<never>((_, reject) => {
        fail = reject;
      }),
  );
  const scope = effectScope();
  const page = scope.run(() =>
    usePluginCatalog(controller, { listPlugins, enablePluginVersion }, "1"),
  )!;
  await page.refresh();
  const item = page.result.value!.items[0]!;
  const first = page.enable(item);
  await page.enable(item);
  fail(new ApiFailure(503));
  await expect(first).resolves.toMatchObject({ state: "enabled" });
  expect(enablePluginVersion).toHaveBeenCalledTimes(1);
  expect(page.message.value).toBe("");
  expect(page.result.value?.items[0]?.state).toBe("enabled");
  scope.stop();
});

// TC-SAGE-011
test("仅有使用权的成员可读目录，无法从状态入口提交写入", async () => {
  const scope = effectScope();
  const listPlugins = vi.fn().mockResolvedValue({ items: [catalogItem] });
  const enablePluginVersion = vi.fn();
  const registerPlugin = vi.fn();
  const page = scope.run(() =>
    usePluginCatalog(
      session("member"),
      { listPlugins, registerPlugin, enablePluginVersion },
      "1",
    ),
  )!;
  await page.refresh();
  expect(page.result.value?.items[0]?.id).toBe(catalogItem.id);
  expect(page.canRegister.value).toBe(false);
  await page.enable(page.result.value!.items[0]!);
  await page.register('{"manifest":"e30=","signature":"fixture","files":{}}');
  expect(registerPlugin).not.toHaveBeenCalled();
  expect(enablePluginVersion).not.toHaveBeenCalled();
  scope.stop();
});
