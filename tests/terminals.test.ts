import { afterEach, expect, test, vi } from "vitest";
import { createMudApi } from "../src/api/mud";
import { ApiFailure, createSessionController, TerminalInstallerExpired } from "../src/auth/session";
import { createTerminalPage } from "../src/features/terminals/terminal-page";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function installerResponse(size = 28, lifetime = 600_000) {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    start(current) { controller = current; },
    cancel,
  });
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(size),
      "Maia-Enrollment-Expires": new Date(Date.now() + lifetime).toISOString(),
    },
  }));
  return { controller, cancel };
}

// TC-SAGE-002
test("生成客户端发送空 JSON 和 Bearer，拒绝不符合契约的响应", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      new Response("invalid archive", { headers: { "Content-Type": "application/zip" } }),
    );
  await expect(
    createMudApi("https://localhost").downloadTerminalInstaller(
      "access",
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  const request = fetch.mock.calls[0]?.[0] as Request;
  expect(new URL(request.url).pathname).toBe(
    "/api/mud/v1/terminal-installers",
  );
  expect(request.method).toBe("POST");
  expect(request.headers.get("authorization")).toBe("Bearer access");
  expect(await request.json()).toEqual({});
});

// TC-SAGE-002
test("专属 ZIP 持续传输时上报进度，超过两分钟仍可保存完整内容", async () => {
  vi.useFakeTimers();
  const { controller } = installerResponse();
  const progress = vi.fn();
  const result = createMudApi("https://localhost").downloadTerminalInstaller(
    "access", new AbortController().signal, progress,
  );
  await vi.advanceTimersByTimeAsync(0);
  expect(progress).toHaveBeenLastCalledWith(0);
  for (let index = 0; index < 14; index++) {
    await vi.advanceTimersByTimeAsync(10_000);
    controller.enqueue(new Uint8Array([index, index]));
    await vi.advanceTimersByTimeAsync(0);
  }
  controller.close();
  const { archive } = await result;
  expect(archive.size).toBe(28);
  expect(new Uint8Array(await archive.arrayBuffer())).toEqual(
    new Uint8Array(Array.from({ length: 28 }, (_, index) => Math.floor(index / 2))),
  );
  expect(progress).toHaveBeenLastCalledWith(100);
  expect(vi.getTimerCount()).toBe(0);
});

// TC-SAGE-002
test("专属 ZIP 停止传输时中止本次读取", async () => {
  vi.useFakeTimers();
  const { controller, cancel } = installerResponse();
  const progress = vi.fn();
  const result = expect(createMudApi("https://localhost").downloadTerminalInstaller(
    "access", new AbortController().signal, progress,
  )).rejects.toBeInstanceOf(ApiFailure);
  await vi.advanceTimersByTimeAsync(15_000);
  controller.enqueue(new Uint8Array(14));
  await vi.advanceTimersByTimeAsync(19_000);
  expect(progress).toHaveBeenLastCalledWith(50);
  expect(cancel).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_000);
  await result;
  expect(cancel).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

// TC-SAGE-002
test.each([27, 29])("拒绝实际体积为 %i 字节的不完整或超长专属 ZIP", async (bytes) => {
  const { controller } = installerResponse();
  controller.enqueue(new Uint8Array(bytes));
  controller.close();
  await expect(createMudApi("https://localhost").downloadTerminalInstaller(
    "access", new AbortController().signal,
  )).rejects.toBeInstanceOf(ApiFailure);
});

// TC-SAGE-002
test.each([200, 206])("拒绝 HTTP %i 中声明的专属 ZIP 部分响应", async (status) => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array(28), {
    status,
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": "28",
      "Content-Range": "bytes 0-27/56",
      "Maia-Enrollment-Expires": new Date(Date.now() + 60_000).toISOString(),
    },
  }));
  await expect(createMudApi("https://localhost").downloadTerminalInstaller(
    "access", new AbortController().signal,
  )).rejects.toBeInstanceOf(ApiFailure);
});

// TC-SAGE-002
test("专属 ZIP 在传输中到期时取消下载", async () => {
  vi.useFakeTimers();
  const { controller, cancel } = installerResponse(28, 500);
  controller.enqueue(new Uint8Array(14));
  const result = expect(createMudApi("https://localhost").downloadTerminalInstaller(
    "access", new AbortController().signal,
  )).rejects.toBeInstanceOf(TerminalInstallerExpired);
  await vi.advanceTimersByTimeAsync(500);
  await result;
  expect(cancel).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

// TC-SAGE-002
test("关闭专属 ZIP 下载时主动取消读取", async () => {
  const { controller, cancel } = installerResponse();
  const request = new AbortController();
  const result = expect(createMudApi("https://localhost").downloadTerminalInstaller(
    "access", request.signal, () => request.abort(),
  )).rejects.toHaveProperty("name", "AbortError");
  controller.enqueue(new Uint8Array(14));
  await result;
  expect(cancel).toHaveBeenCalledOnce();
});

// TC-SAGE-002
test("晚到的旧下载进度不会污染新请求", () => {
  const callbacks: Array<((percent: number) => void) | undefined> = [];
  const page = createTerminalPage({
    downloadTerminalInstaller: async (_signal, update) => {
      callbacks.push(update);
      return new Promise(() => undefined);
    },
    listTerminals: async () => ({ items: [], nextCursor: null }),
  });
  void page.issue();
  callbacks[0]?.(50);
  expect(page.installerProgress.value).toBe(50);
  page.closeInstaller();
  expect(page.installerProgress.value).toBeUndefined();
  void page.issue();
  callbacks[0]?.(90);
  expect(page.installerProgress.value).toBeUndefined();
  callbacks[1]?.(20);
  expect(page.installerProgress.value).toBe(20);
  page.dispose();
});

// TC-SAGE-002
test("关闭、过期和离开清除专属 ZIP 下载状态，迟到的下载不能恢复显示", async () => {
  vi.useFakeTimers();
  const result = {
    archive: new Blob(["sample"], { type: "application/zip" }),
    expiresAt: new Date(Date.now() + 1000).toISOString(),
  };
  let finish!: (value: typeof result) => void;
  const issue = vi.fn(
    () =>
      new Promise<typeof result>((resolve) => {
        finish = resolve;
      }),
  );
  const page = createTerminalPage({
    downloadTerminalInstaller: issue,
    listTerminals: async () => ({ items: [], nextCursor: null }),
  });
  const late = page.issue();
  await page.issue();
  expect(issue).toHaveBeenCalledTimes(1);
  page.closeInstaller();
  finish(result);
  await late;
  expect(page.installerExpiresAt.value).toBeUndefined();
  const open = page.issue();
  finish(result);
  await expect(open).resolves.toBe(result.archive);
  expect(page.installerExpiresAt.value).toEqual(result.expiresAt);
  await vi.advanceTimersByTimeAsync(1000);
  expect(page.installerExpiresAt.value).toBeUndefined();
  expect(page.installerExpired.value).toBe(true);
  const leaving = page.issue();
  page.dispose();
  finish({ ...result, expiresAt: new Date(Date.now() + 1000).toISOString() });
  await leaving;
  expect(page.installerExpiresAt.value).toBeUndefined();
});

// TC-SAGE-002
test("轮询达到上限后停止，页面离开时丢弃旧列表", async () => {
  vi.useFakeTimers();
  const list = vi.fn(async () => ({ items: [], nextCursor: null }));
  const page = createTerminalPage({
    listTerminals: list,
    downloadTerminalInstaller: async () => undefined,
  });
  await page.refresh();
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledTimes(61);
  expect(vi.getTimerCount()).toBe(0);

  let finish!: (value: { items: []; nextCursor: null }) => void;
  const leaving = createTerminalPage({
    listTerminals: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    downloadTerminalInstaller: async () => undefined,
  });
  const pending = leaving.refresh();
  leaving.dispose();
  finish({ items: [], nextCursor: null });
  await pending;
  expect(leaving.result.value).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

// TC-SAGE-008
test("绑定完成时丢弃在途的旧终端列表并立即重新读取", async () => {
  type List = NonNullable<Awaited<ReturnType<ReturnType<typeof createSessionController>["listTerminals"]>>>;
  const terminal = {
    terminalId: "101", hostname: "前台电脑", connection: "online" as const,
    lastSeenAt: null, celtVersion: null, windowsVersion: null,
    capabilities: [], minimumCeltVersion: null, eligible: false,
  };
  let finish!: (result: List) => void;
  const oldList = new Promise<List>((resolve) => { finish = resolve; });
  const fresh: List = {
    items: [{ ...terminal, binding: { state: "bound", channel: "wecom", accountId: "125" } }],
    nextCursor: null,
  };
  const listTerminals = vi.fn<() => Promise<List>>()
    .mockReturnValueOnce(oldList)
    .mockResolvedValueOnce(fresh);
  const page = createTerminalPage({
    listTerminals,
    downloadTerminalInstaller: async () => undefined,
  });
  try {
    const first = page.refresh();
    page.refreshAfterChange();
    finish({ items: [{ ...terminal, binding: { state: "unbound" } }], nextCursor: null });
    await first;
    expect(listTerminals).toHaveBeenCalledTimes(2);
    expect(page.result.value).toEqual(fresh);
  } finally {
    page.dispose();
  }
});

// TC-SAGE-005
test("解绑冲突仅使用原终端对账，并在原绑定存在时提示等待", async () => {
  const input = { accountId: "125", bindingVersion: 5 };
  const terminal = {
    terminalId: "101", hostname: "前台电脑", connection: "online" as const,
    lastSeenAt: null, celtVersion: null, windowsVersion: null, minimumCeltVersion: null,
    capabilities: [], eligible: false, binding: { state: "bound", channel: "wecom", ...input } as const,
  };
  const page = createTerminalPage({
    listTerminals: async () => ({ items: [terminal], nextCursor: null }),
    downloadTerminalInstaller: async () => undefined,
  }, undefined, {
    get: vi.fn().mockResolvedValueOnce(terminal).mockResolvedValueOnce({ ...terminal, terminalId: "102" }),
    submit: async () => { throw new ApiFailure(409, "binding-conflict", undefined, "CONFLICT"); },
  });
  try {
    await page.refresh();
    await page.unbindAccount("101", input);
    expect(page.bindingNotices.get("101")).toEqual({
      message: "解绑暂未完成。请等待终端上的任务或其他操作结束后再试。", requestId: "binding-conflict",
    });
    await page.unbindAccount("101", input);
    expect(page.result.value?.items).toEqual([terminal]);
    expect(page.bindingNotices.get("101")).toMatchObject({ unverified: true });
    expect(page.canUnbind("101", input)).toBe(false);
  } finally {
    page.dispose();
  }
});

// TC-SAGE-002
test("下载重启已暂停的查询，直到登记期限后仍可看到刚接入的终端", async () => {
  vi.useFakeTimers();
  const terminal = {
    terminalId: "101",
    hostname: "前台电脑",
    connection: "online" as const,
    lastSeenAt: "2026-11-05T08:00:00.000Z",
    celtVersion: "0.2.0",
    windowsVersion: "Windows 11",
    capabilities: ["wecom.send_message"],
    minimumCeltVersion: "0.2.0",
    eligible: true,
  };
  let items: (typeof terminal)[] = [];
  const list = vi.fn(async () => ({ items, nextCursor: null }));
  const page = createTerminalPage({
    listTerminals: list,
    downloadTerminalInstaller: async () => ({
      archive: new Blob(["sample"], { type: "application/zip" }),
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    }),
  });
  await page.refresh("existing-page");
  await vi.runAllTimersAsync();
  expect(list).toHaveBeenCalledTimes(61);
  await page.issue();
  page.closeInstaller();
  await vi.advanceTimersByTimeAsync(605_000);
  items = [terminal];
  await vi.advanceTimersByTimeAsync(3_000);
  expect(page.result.value?.items).toEqual([terminal]);
  expect(page.cursor.value).toBe("existing-page");
  await vi.runAllTimersAsync();
  expect(page.pollingPaused.value).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

// TC-SAGE-002
test("旧会话终端请求的拒绝不会撤销新会话", async () => {
  let reject!: (error: unknown) => void;
  const api = createMudApi("https://localhost");
  const controller = createSessionController({
    oidc: {
      signIn: async () => {},
      callback: async (subject) => ({
        subject,
        expiresAt: Date.now() + 300_000,
        accessToken: subject,
        idToken: "id",
      }),
      clear: () => {},
    },
    api: {
      ...api,
      session: async (id) => ({
        rootWorkspace: { id, name: "个人工作空间" },
        user: { id, loginName: id },
        membership: { role: "manager" },
        accessContextVersion: "1",
      }),
      members: async () => ({ items: [], nextCursor: null }),
      listTerminals: () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    },
  });
  await controller.callback("1");
  const pending = controller.listTerminals(
    undefined,
    new AbortController().signal,
  );
  await controller.callback("2");
  reject(new ApiFailure(403));
  await expect(pending).resolves.toBeUndefined();
  expect(controller.state.session?.user.id).toBe("2");
});
