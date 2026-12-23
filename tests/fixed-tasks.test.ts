import { effectScope, shallowReactive } from "vue";
import { afterEach, expect, test, vi } from "vitest";
import { createMudApi } from "../src/api/mud";
import type { SessionState } from "../src/auth/session";
import { useWorkspaceRead } from "../src/auth/workspace-read";

afterEach(() => vi.restoreAllMocks());

// TC-SAGE-006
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

// TC-SAGE-006
test("生成客户端按当前账号范围读授权记录并拒绝原始任务字段", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const response = {
    items: [{ taskId: null, todoId: "601", reason: "session_lost" }],
    total: 1,
    nextTodoId: null,
  };
  fetch.mockResolvedValueOnce(Response.json(response));
  fetch.mockResolvedValueOnce(
    Response.json({
      taskId: "501",
      status: "needs_attention",
      todo: {
        todoId: "601",
        status: "outcome_unknown",
        reason: "session_lost",
      },
      execution: null,
      rawProviderResponse: "not-a-display-value",
    }),
  );
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  const body = {
    scope: { type: "account", accountId: "201" },
    afterTodoId: "600",
  } as const;
  await expect(
    api.listAffectedFixedTasks("access", body, signal),
  ).resolves.toEqual(response);
  const list = fetch.mock.calls[0]?.[0] as Request;
  expect(new URL(list.url).pathname).toBe("/api/mint/v1/fixed-tasks/affected");
  expect(list.method).toBe("POST");
  expect(list.headers.get("authorization")).toBe("Bearer access");
  expect(await list.json()).toEqual(body);
  await expect(api.getFixedTask("access", "501", signal)).rejects.toMatchObject(
    { status: 0 },
  );
  const detail = fetch.mock.calls[1]?.[0] as Request;
  expect(new URL(detail.url).pathname).toBe("/api/mint/v1/fixed-tasks/501");
  expect(detail.method).toBe("GET");
  expect(detail.cache).toBe("no-store");
});

test("任务详情兼容 Mint 返回的发送状态，仍拒绝非法枚举和无关字段", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  const detail = {
    taskId: "501", status: "succeeded", todo: { todoId: "601", status: "succeeded", reason: null },
    publishedAction: { id: "1", version: 15 }, execution: null,
  };
  for (const extra of [{ sendStatus: "sent" }, { sendStatus: "not_sent" }, { sendStatus: "unknown" }, {}]) {
    const payload = { ...detail, ...extra };
    fetch.mockResolvedValueOnce(Response.json(payload));
    await expect(api.getFixedTask("access", "501", signal)).resolves.toEqual(payload);
  }
  for (const extra of [{ sendStatus: "delivered" }, { sendStatus: null }, { sendStatus: "sent", privateBody: "redacted" }]) {
    fetch.mockResolvedValueOnce(Response.json({ ...detail, ...extra }));
    await expect(api.getFixedTask("access", "501", signal)).rejects.toMatchObject({status: 0});
  }
});

test("任务查询显式读取跨页计数，0 与计数缺失分别处理", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  const response = { items: [], totalCount: 0, needsAttentionCount: 2 };
  fetch.mockResolvedValueOnce(Response.json(response));
  await expect(api.listFixedTasks("access", { q: "客户%_", accountId: "222", status: "failed" }, signal)).resolves.toEqual(response);
  const request = fetch.mock.calls[0]?.[0] as Request;
  expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
    includeCounts: "true", q: "客户%_", accountId: "222", status: "failed",
  });
  for (const counts of [{}, { totalCount: 0 }, { totalCount: -1, needsAttentionCount: 0 }]) {
    fetch.mockResolvedValueOnce(Response.json({ items: [], ...counts }));
    await expect(api.listFixedTasks("access", {}, signal)).rejects.toMatchObject({ status: 0 });
  }
});

test("企微收件人搜索按本人账号发起 POST，拒绝超出契约的联系人详情", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  const query = { accountId: "125", kind: "external", q: "小周" } as const;
  const item = { targetId: "510", label: "小周", remark: "东区" };
  fetch.mockResolvedValueOnce(Response.json({ items: [item] }));
  await expect(api.searchWecomRecipients("access", query, signal)).resolves.toEqual({ items: [item] });
  const request = fetch.mock.calls[0]?.[0] as Request;
  expect(request.method).toBe("POST");
  expect(request.cache).toBe("no-store");
  expect(request.url).toBe("https://localhost/api/mint/v1/fixed-tasks/recipients");
  expect(request.headers.get("authorization")).toBe("Bearer access");
  expect(await request.json()).toEqual(query);
  fetch.mockResolvedValueOnce(Response.json({ items: [{ ...item, rawName: "敏感字段" }] }));
  await expect(api.searchWecomRecipients("access", query, signal)).rejects.toMatchObject({ status: 0 });
});
