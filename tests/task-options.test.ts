import { effectScope, shallowReactive } from "vue";
import { afterEach, expect, test, vi } from "vitest";
import { createMudApi } from "../src/api/mud";
import type { SessionState } from "../src/auth/session";
import { useWorkspaceRead } from "../src/auth/workspace-read";

afterEach(() => vi.restoreAllMocks());

// TC-SAGE-016
test("切换根后取消任务读取并丢弃晚到的旧响应", async () => {
  const state = shallowReactive<SessionState>({
    phase: "ready",
    canLogout: true,
    session: {
      rootWorkspace: { id: "1", name: "第一个空间" },
      user: { id: "2", loginName: "operator" },
      membership: { role: "manager" },
      accessContextVersion: "1",
    },
  });
  const scope = effectScope();
  const task = scope.run(() =>
    useWorkspaceRead<string>(
      {
        state,
        withAccess: async (_, load) => load("session-token"),
      },
      "1",
    ),
  )!;
  let complete!: (result: string) => void;
  const late = new Promise<string>((resolve) => {
    complete = resolve;
  });
  let signal: AbortSignal | undefined;
  const pending = task.read((_, requestSignal) => {
    signal = requestSignal;
    return late;
  });
  expect(task.busy.value).toBe(true);
  state.session = {
    ...state.session!,
    rootWorkspace: { id: "3", name: "第二个空间" },
  };
  expect(signal?.aborted).toBe(true);
  complete("旧任务结果");
  await pending;
  expect(task.result.value).toBeUndefined();
  expect(task.busy.value).toBe(false);
  const readWrongRoot = vi.fn();
  await task.read(readWrongRoot);
  expect(readWrongRoot).not.toHaveBeenCalled();
  expect(task.failure.value).toBe("denied");
  scope.stop();
});

// TC-SAGE-016
test("任务账号选择只使用有权账号，游标透传且拒绝旧版账号响应", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const api = createMudApi("https://localhost").execution;
  const signal = new AbortController().signal;
  const page = {
    accounts: [{ accountId: "123", label: "业务号" }],
    nextCursor: "4",
  };
  fetch.mockResolvedValueOnce(Response.json(page));
  await expect(api.options("access", signal, "a&b")).resolves.toEqual(page);
  expect((fetch.mock.calls[0]?.[0] as Request).url).toBe(
    "https://localhost/api/mint/v1/execution-tasks/options?cursor=a%26b",
  );
  fetch.mockResolvedValueOnce(Response.json({ flowAccounts: [] }));
  await expect(api.options("access", signal)).rejects.toMatchObject({
    status: 0,
  });
});
// TC-SAGE-016
test("企微收件人搜索按本人账号发起 POST，拒绝超出契约的联系人详情", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  const query = { accountId: "125", kind: "external", q: "小周" } as const;
  const item = { targetId: "510", label: "小周", remark: "东区" };
  fetch.mockResolvedValueOnce(Response.json({ items: [item] }));
  await expect(
    api.execution.recipients("access", query, signal),
  ).resolves.toEqual({ items: [item] });
  const request = fetch.mock.calls[0]?.[0] as Request;
  expect(request.method).toBe("POST");
  expect(request.cache).toBe("no-store");
  expect(request.url).toBe(
    "https://localhost/api/mint/v1/execution-tasks/recipients",
  );
  expect(request.headers.get("authorization")).toBe("Bearer access");
  expect(await request.json()).toEqual(query);
  fetch.mockResolvedValueOnce(
    Response.json({ items: [{ ...item, rawName: "敏感字段" }] }),
  );
  await expect(
    api.execution.recipients("access", query, signal),
  ).rejects.toMatchObject({ status: 0 });
});
