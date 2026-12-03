import { afterEach, expect, test, vi } from "vitest";
import { createBindingPage } from "../src/features/terminals/binding-page";
import { readTerminalBindingReturn, readWecomAccountEntry, wecomAuthorizationDestination } from "../src/features/terminals/wecom-binding-route";
import { harness } from "./fixtures/wecom";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const EXIT_RECOVERY = "终端须空闲且企微已退出，请核对终端后重试。";
const EXIT_CONFIRMATION = `1234567890123.${"a".repeat(64)}`;

// TC-SAGE-005
test("先创建绑定轮，再在同一轮只提交一次退出确认", async () => {
  vi.useFakeTimers();
  const operation = {
    operationId: "10", terminalId: "101", instanceId: "20", phase: "awaiting_member",
    expiresAt: new Date(Date.now() + 90_000).toISOString(), account: null, loginQr: null, safeReason: null,
  };
  const submissions: unknown[] = [];
  const { api, session } = await harness(async (request) => {
    if (request.url.endsWith("/exit-check")) {
      expect(await request.json()).toEqual({ instanceId: "20", operationId: "10" });
      return Response.json({ confirmation: EXIT_CONFIRMATION });
    }
    if (request.method === "GET") return Response.json({
      ...operation, preparation: { stage: "awaiting_exit", confirmationRequired: true },
    });
    const body = await request.json();
    submissions.push(body);
    return Response.json({
      ...operation, preparation: { stage: body.exitConfirmation ? "exiting_wecom" : "checking_login" },
    });
  });
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  expect(page.operation.value?.preparation?.stage).toBe("checking_login");
  await vi.advanceTimersByTimeAsync(3000);
  expect(page.exitInstanceId.value).toBe("20");
  expect(submissions).toEqual([{ instanceId: "20" }]);
  await page.confirmExit();
  await page.confirmExit();
  expect(submissions).toEqual([{ instanceId: "20" }, { instanceId: "20", exitConfirmation: EXIT_CONFIRMATION }]);
  expect(page.operation.value).toMatchObject({ operationId: "10", preparation: { stage: "exiting_wecom" } });
  expect(page.exitInstanceId.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-005
test("退出确认的回执丢失后查询原轮，避免再次提交退出", async () => {
  vi.useFakeTimers();
  const operation = {
    operationId: "10", terminalId: "101", instanceId: "20", phase: "awaiting_member",
    expiresAt: new Date(Date.now() + 90_000).toISOString(), account: null, loginQr: null, safeReason: null,
  };
  let confirmations = 0;
  const { api, session } = await harness(async (request) => {
    if (request.url.endsWith("/exit-check")) return Response.json({ confirmation: EXIT_CONFIRMATION });
    if (request.method === "GET") return Response.json({
      ...operation, preparation: { stage: "exiting_wecom" },
    });
    if ((await request.json()).exitConfirmation) {
      confirmations++;
      return new Response(null, { status: 503 });
    }
    return Response.json({ ...operation, preparation: { stage: "awaiting_exit", confirmationRequired: true } });
  });
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  await page.confirmExit();
  await vi.advanceTimersByTimeAsync(3000);
  expect(page.operation.value?.preparation?.stage).toBe("exiting_wecom");
  expect(page.exitInstanceId.value).toBeUndefined();
  expect(confirmations).toBe(1);
  page.dispose();
});

// TC-SAGE-005
test("只有明确确认当前企微退出后才用原企业提交，过期或取消不提交", async () => {
  vi.useFakeTimers();
  const submissions: unknown[] = [];
  const { api, session, requests } = await harness(async (request) => {
    const path = new URL(request.url).pathname;
    const body = await request.json();
    if (path.endsWith("/exit-check")) {
      expect(body).toEqual({ instanceId: "20" });
      return Response.json({ confirmation: EXIT_CONFIRMATION });
    }
    submissions.push(body);
    if (body.exitConfirmation) return Response.json({
      operationId: "10", terminalId: "101", instanceId: "20", phase: "awaiting_member",
      expiresAt: new Date(Date.now() + 50_000).toISOString(),
      account: null, loginQr: null, safeReason: null,
    });
    return Response.json({ code: "CONFLICT", recovery: EXIT_RECOVERY, message: "冲突", requestId: "exit" }, { status: 409 });
  });
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  expect(page.exitInstanceId.value).toBe("20");
  expect(submissions).toEqual([{ instanceId: "20" }]);
  page.cancelExit();
  await page.confirmExit();
  expect(requests).toHaveLength(2);
  await page.issue("20");
  await vi.advanceTimersByTimeAsync(25_000);
  await page.confirmExit();
  expect(requests).toHaveLength(4);
  expect(page.message.value).toContain("已过期");
  await page.issue("20");
  await page.confirmExit();
  expect(submissions.at(-1)).toEqual({ instanceId: "20", exitConfirmation: EXIT_CONFIRMATION });
  expect(page.operation.value?.phase).toBe("awaiting_member");
  expect(page.exitInstanceId.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-005
test("历史服务无退出预检端点仍原样显示绑定冲突", async () => {
  const { api, session, requests } = await harness((request) =>
    request.url.endsWith("/exit-check") ? new Response(null, { status: 404 }) :
      Response.json({ code: "CONFLICT", recovery: EXIT_RECOVERY, message: "冲突", requestId: "exit" }, { status: 409 }),
  );
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  expect(requests).toHaveLength(2);
  expect(page.exitInstanceId.value).toBeUndefined();
  expect(page.message.value).toBe(EXIT_RECOVERY);
  page.dispose();
});

// TC-SAGE-005
test("重扫等待终端退出后仅重试普通取码，不请求新的退出授权", async () => {
  vi.useFakeTimers();
  const round = {
    operationId: "10", terminalId: "101", instanceId: "20", phase: "awaiting_member",
    expiresAt: new Date(Date.now() + 60_000).toISOString(), account: null, loginQr: null, safeReason: null,
  };
  let attempts = 0;
  const { api, session } = await harness(async (request) => {
    expect(request.url).not.toContain("exit-check");
    if (request.url.endsWith("/cancel")) return Response.json({ ...round, phase: "cancelled" });
    expect(await request.json()).toEqual({ instanceId: "20" });
    attempts++;
    if (attempts === 1) return Response.json(round);
    if (attempts === 4) return Response.json({ ...round, operationId: "11" });
    return Response.json({ code: "CONFLICT", recovery: EXIT_RECOVERY, message: "冲突", requestId: "exit" }, { status: 409 });
  });
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  await page.rescan();
  expect(page.rescanWaiting.value).toBe(true);
  expect(page.exitInstanceId.value).toBeUndefined();
  await vi.advanceTimersByTimeAsync(6_000);
  expect(page.operation.value?.operationId).toBe("11");
  expect(page.rescanWaiting.value).toBe(false);
  expect(attempts).toBe(4);
  page.dispose();
});

// TC-SAGE-005
test("本轮已确认的终端拒绝停止等待并清除原二维码", async () => {
  vi.useFakeTimers();
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const round = {
    operationId: "10", terminalId: "101", instanceId: "20",
    phase: "awaiting_member", expiresAt, account: null, safeReason: null,
    loginQr: { imageDataUrl: "data:image/png;base64,AAAA", expiresAt },
  };
  const { api, session, requests } = await harness((request) =>
    Response.json(request.method === "POST" ? round : {
      ...round, phase: "failed", safeReason: "workbench_app_unavailable", loginQr: null,
    }),
  );
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  expect(page.qr.value).toBe(round.loginQr.imageDataUrl);
  await vi.advanceTimersByTimeAsync(3000);
  expect(page.operation.value).toMatchObject({
    phase: "failed", safeReason: "workbench_app_unavailable", account: null,
  });
  expect(page.qr.value).toBeUndefined();
  expect(page.message.value).toBe("");
  const reads = requests.length;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(requests).toHaveLength(reads);
  page.dispose();
});

// TC-SAGE-005
test("换轮后另一终端或旧轮的已绑定结果均不能更新当前显示", async () => {
  vi.useFakeTimers();
  const round = {
    operationId: "10",
    terminalId: "101",
    instanceId: "20",
    phase: "awaiting_member",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    account: null,
    loginQr: null,
    safeReason: null,
  };
  const identity = {
    accountId: "25",
    corporationId: "verified-corp",
    memberId: "verified-member",
    memberNamespace: "wecom.test",
  };
  let issuances = 0;
  let response = {
    ...round,
    terminalId: "102",
    phase: "completed",
    account: identity,
  };
  const { api, session, requests } = await harness((request) => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/cancel"))
      return Response.json({ ...round, phase: "cancelled" });
    if (request.method === "POST")
      return Response.json(
        ++issuances === 1 ? round : { ...round, operationId: "11" },
      );
    return Response.json(response);
  });
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  await page.query();
  expect(page.operation.value?.phase).toBe("awaiting_member");
  expect(page.message.value).toContain("结果待核实");

  await page.cancel();
  expect(page.operation.value?.phase).toBe("cancelled");
  await page.issue("20");
  response = { ...response, terminalId: "101" };
  await page.query();
  expect(page.operation.value).toMatchObject({
    operationId: "11",
    phase: "awaiting_member",
    account: null,
  });

  response = { ...response, operationId: "11" };
  await page.query();
  expect(page.operation.value?.account).toEqual(identity);
  const reads = requests.length;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(requests).toHaveLength(reads);
  page.dispose();
});

// TC-SAGE-005
test("离开页面时查询响应不能稍后恢复绑定结果", async () => {
  const result = {
    operationId: "10",
    terminalId: "101",
    instanceId: "20",
    phase: "awaiting_member",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    account: null,
    loginQr: null,
    safeReason: null,
  };
  let release!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const { api, session } = await harness((request) =>
    request.method === "GET" ? pending : Response.json(result),
  );
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  const lookup = page.query();
  page.dispose();
  release(
    Response.json({
      ...result,
      phase: "completed",
      account: {
        accountId: "25",
        corporationId: "verified-corp",
        memberId: "verified-member",
        memberNamespace: "wecom.test",
      },
    }),
  );
  await lookup;
  expect(page.operation.value).toBeUndefined();
});

// TC-SAGE-005
test("回跳仅接受单个有效 state 和 code，绑定请求使用页面会话", async () => {
  const state = "a".repeat(64);
  const code = "wecom-auth-code";
  const params = `state=${state}&code=${code}`;
  expect(readTerminalBindingReturn(params)).toEqual({ state, code });
  expect(readTerminalBindingReturn(`${params}&state=${state}`)).toBeUndefined();
  expect(
    readTerminalBindingReturn(`${params}&error=access_denied`),
  ).toBeUndefined();
  expect(readTerminalBindingReturn(`code=${code}`)).toBeUndefined();
  const { api, requests } = await harness(() =>
    Response.json({ phase: "completed" }),
  );
  const result = await api.completeTerminalBindingPage(
    { state, code },
    new AbortController().signal,
  );
  expect(result.phase).toBe("completed");
  expect(requests[0]?.credentials).toBe("include");
  expect(requests[0]?.headers.get("authorization")).toBeNull();
});

test("企微账号页只接受唯一回跳参数并沿用同源授权会话", async () => {
  const state = "a".repeat(64);
  const code = "wecom-auth-code";
  const context = "b".repeat(64);
  const bindingCode = "1".repeat(32);
  const authorizationUrl = "https://open.weixin.qq.com/connect/oauth2/authorize";
  const account = { state: "unbound" };
  expect(readWecomAccountEntry("")).toEqual({ kind: "entry" });
  expect(readWecomAccountEntry(`?state=${state}&code=${code}`)).toEqual({ kind: "return", authorization: { state, code } });
  expect(readWecomAccountEntry(`?state=${state}&code=${code}&code=other`)).toEqual({ kind: "return", authorization: undefined });
  expect(readWecomAccountEntry(`?state=${state}&code=${code}&error_description=denied`)).toEqual({ kind: "return", authorization: undefined });
  expect(wecomAuthorizationDestination(authorizationUrl)).toBe(authorizationUrl);
  expect(() => wecomAuthorizationDestination("https://open.weixin.qq.com.example.org/connect/oauth2/authorize")).toThrow();
  expect(() => wecomAuthorizationDestination("https://user@open.weixin.qq.com/connect/oauth2/authorize")).toThrow();

  const { api, requests } = await harness((request) => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/authorize")) return Response.json({ authorizationUrl });
    if (path.endsWith("/complete")) return Response.json({ context, account });
    if (path.endsWith("/status")) return Response.json({ account });
    return Response.json({ phase: "completed" });
  });
  const { signal } = new AbortController();
  await expect(api.startWecomAccountAuthorization(signal)).resolves.toEqual({ authorizationUrl });
  await expect(api.completeWecomAccountAuthorization({ state, code }, signal)).resolves.toEqual({ context, account });
  await expect(api.getWecomAccountStatus(context, signal)).resolves.toEqual({ account });
  await expect(api.bindWecomAccount(context, bindingCode, signal)).resolves.toEqual({ phase: "completed" });
  expect(requests.map((request) => [request.method, request.credentials, request.headers.get("authorization"), request.cache]))
    .toEqual(Array.from({ length: 4 }, () => ["POST", "include", null, "no-store"]));
  await expect(Promise.all(requests.map((request) => request.json())))
    .resolves.toEqual([{}, { state, code }, { context }, { context, bindingCode }]);
});
