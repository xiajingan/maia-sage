import { afterEach, expect, test, vi } from "vitest";
import { createBindingPage } from "../src/features/terminals/binding-page";
import { createReloginRecovery } from "../src/features/terminals/relogin-recovery";
import { consumeReloginAuthorization, readTerminalBindingReturn, readWecomAccountEntry,
  rememberReloginAuthorization, wecomAuthorizationDestination } from "../src/features/terminals/wecom-binding-route";
import { harness } from "./fixtures/wecom";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const EXIT_RECOVERY = "终端须空闲且企微已退出，请核对终端后重试。";

// TC-SAGE-005
test("再次核验表单只从同标签页当前有效的一次性企微回跳恢复", async () => {
  vi.useFakeTimers();
  let saved: string | undefined;
  vi.stubGlobal("sessionStorage", {
    getItem: () => saved,
    setItem: (_key: string, value: string) => { saved = value; },
    removeItem: () => { saved = undefined; },
  });
  const state = "a".repeat(64);
  const destination = `https://open.weixin.qq.com/connect/oauth2/authorize?state=${state}`;
  expect(() => rememberReloginAuthorization(`${destination}&state=${state}`)).toThrow();
  rememberReloginAuthorization(destination);
  expect(consumeReloginAuthorization("b".repeat(64))).toBe(false);
  expect(consumeReloginAuthorization(state)).toBe(true);
  expect(consumeReloginAuthorization(state)).toBe(false);
  rememberReloginAuthorization(destination);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(consumeReloginAuthorization(state)).toBe(false);
});

// TC-SAGE-005
test("旧重新登录轮仅在发起工作空间和用户的标签页有效期内恢复", async () => {
  vi.useFakeTimers();
  const backing = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => backing.get(key),
    setItem: (key: string, value: string) => backing.set(key, value),
    removeItem: (key: string) => backing.delete(key),
  });
  const saved = { terminalId: "101", accountId: "25", instanceId: "20", operationId: "10", bindingVersion: 4,
    expiresAt: new Date(Date.now() + 1000).toISOString() };
  let scope = "sage.wecom-relogin.pending.1.2";
  const recovery = createReloginRecovery(() => scope);
  recovery.save(saved.terminalId, saved);
  scope = "sage.wecom-relogin.pending.3.2";
  recovery.restore();
  expect(recovery.get(saved.terminalId)).toBeUndefined();
  scope = "sage.wecom-relogin.pending.1.4";
  recovery.restore();
  expect(recovery.get(saved.terminalId)).toBeUndefined();
  scope = "sage.wecom-relogin.pending.1.2";
  recovery.restore();
  expect(recovery.get(saved.terminalId)).toEqual(saved);
  await vi.advanceTimersByTimeAsync(1000);
  expect(recovery.get(saved.terminalId)).toBeUndefined();
});

// TC-SAGE-005
test("重新登录仅在 Mud 核对原绑定账号和本轮后显示完成", async () => {
  const account = { accountId: "25", corporationId: "corp", memberId: "member", memberNamespace: "wecom.test" };
  const round = {
    operationId: "10", terminalId: "101", instanceId: "20", relogin: true,
    phase: "awaiting_member", expiresAt: new Date(Date.now() + 60_000).toISOString(),
    account: null, loginQr: null, safeReason: null,
  };
  let result: { phase: string; account: typeof account; relogin?: boolean } = {
    ...round, phase: "completed", account: { ...account, accountId: "26" },
  };
  const { api, session } = await harness(async (request) => {
    if (request.method === "POST") {
      expect(await request.json()).toEqual({ instanceId: "20", relogin: { accountId: "25", bindingVersion: 4 } });
      return Response.json(round);
    }
    return Response.json(result);
  });
  const page = createBindingPage(api, session, "101", { accountId: "25", bindingVersion: 4 });
  await page.issue("20");
  expect(page.operation.value?.phase).toBe("awaiting_member");
  await page.query();
  expect(page.operation.value?.phase).toBe("awaiting_member");
  result = { ...result, account, relogin: undefined };
  await page.query();
  expect(page.operation.value?.phase).toBe("awaiting_member");
  result = { ...result, relogin: true };
  await page.query();
  expect(page.operation.value).toMatchObject({ phase: "completed", account });
  page.dispose();
});

// TC-SAGE-005
test("旧绑定轮要求退出确认时只继续读状态", async () => {
  vi.useFakeTimers();
  const operation = {
    operationId: "10", terminalId: "101", instanceId: "20", phase: "awaiting_member",
    expiresAt: new Date(Date.now() + 90_000).toISOString(), account: null, loginQr: null, safeReason: null,
  };
  const { api, session, requests } = await harness(async (request) => {
    expect(request.url).not.toContain("exit-check");
    if (request.method === "POST") expect(await request.json()).toEqual({ instanceId: "20" });
    return Response.json({ ...operation, preparation: { stage: "awaiting_exit", confirmationRequired: true } });
  });
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  await vi.advanceTimersByTimeAsync(3000);
  expect(page.operation.value?.preparation?.stage).toBe("awaiting_exit");
  expect(requests).toHaveLength(2);
  page.dispose();
});

// TC-SAGE-005
test("已有登录时提示尚未进入待扫码状态，普通绑定不请求退出预检", async () => {
  const { api, session, requests } = await harness((request) => {
    expect(request.url).not.toContain("exit-check");
    return Response.json({ code: "CONFLICT", recovery: EXIT_RECOVERY, message: "冲突", requestId: "exit" }, { status: 409 });
  });
  const page = createBindingPage(api, session, "101");
  await page.issue("20");
  expect(requests).toHaveLength(1);
  expect(page.message.value).toContain("尚未进入待扫码状态");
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
test("核验已拒绝时只读同一申请，等待终端回执后展示部分完成", async () => {
  vi.useFakeTimers();
  const round = {
    operationId:"10", terminalId:"101", instanceId:"20", phase:"failed",
    expiresAt:new Date(Date.now()+60_000).toISOString(), account:null,
    loginQr:null, safeReason:"device_binding_rejected",
  };
  let reads = 0;
  const {api,session} = await harness((request) => {
    expect(request.method).toBe("GET");
    reads++;
    if (reads === 2) return Response.json(round);
    if (reads === 3) return new Response(null,{status:503});
    return Response.json({...round,actionResults:{
      login:"succeeded",execute:reads === 1 ? "pending_receipt" : "partial",
    }});
  });
  const page=createBindingPage(api,session,"101");
  await page.resume("20","10");
  const expected={phase:"failed",actionResults:{login:"succeeded",execute:"pending_receipt"}};
  expect(page.operation.value).toMatchObject(expected);
  await vi.advanceTimersByTimeAsync(6000);
  expect(page.operation.value).toMatchObject(expected);
  await vi.advanceTimersByTimeAsync(3000);
  expect(page.operation.value).toMatchObject({phase:"failed",actionResults:{execute:"partial"}});
  await vi.advanceTimersByTimeAsync(60_000);
  expect(reads).toBe(4);
  page.dispose();
});

// TC-SAGE-005
test.each(["expire","dispose"])("等待执行明细时在截止或关窗后停止查询 %s", async (stop) => {
  vi.useFakeTimers();
  const {api,session,requests} = await harness(() => Response.json({
    operationId:"10",terminalId:"101",instanceId:"20",phase:"failed",
    expiresAt:new Date(Date.now()+4000).toISOString(),account:null,loginQr:null,
    safeReason:"device_binding_rejected",actionResults:{execute:"pending_receipt"},
  }));
  const page = createBindingPage(api,session,"101");
  await page.resume("20","10");
  const count = requests.length;
  if (stop === "dispose") page.dispose();
  else vi.setSystemTime(Date.now()+5000);
  await vi.advanceTimersByTimeAsync(12_000);
  expect(requests).toHaveLength(count);
  if (stop === "expire") expect(page.message.value).toContain("自动核对已停止");
  page.dispose();
});

// TC-SAGE-005
test("业务已绑定仍独立等候提交动作回执，不重新发起绑定也不改写未知结果", async () => {
  vi.useFakeTimers();
  const round = {
    operationId: "10", terminalId: "101", instanceId: "20",
    phase: "completed", expiresAt: new Date(Date.now() + 60_000).toISOString(),
    account: { accountId: "25", corporationId: "corp", memberId: "member", memberNamespace: "wecom.test" },
    loginQr: null, safeReason: null,
  };
  let reads = 0;
  const { api, session } = await harness((request) => {
    expect(request.method).toBe("GET");
    return Response.json({ ...round, actionResults: {
      login: "succeeded", execute: ++reads === 1 ? "running" : "unknown",
    } });
  });
  const page = createBindingPage(api, session, "101");
  await page.resume("20", "10");
  expect(page.operation.value).toMatchObject({ phase: "completed", actionResults: { execute: "running" } });
  await vi.advanceTimersByTimeAsync(3000);
  expect(page.operation.value).toMatchObject({ phase: "completed", actionResults: { execute: "unknown" } });
  await vi.advanceTimersByTimeAsync(60000);
  expect(reads).toBe(2);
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

// TC-SAGE-005
test("获取凭据时检测到已登录，不再发出单企业绑定请求", async () => {
  const { api, session, requests } = await harness(() => Response.json({}));
  const page = createBindingPage(api, session, "101", undefined, () => "先退出企微");
  await page.issue("20");
  expect(requests).toHaveLength(0);
  expect(page.message.value).toBe("先退出企微");
  expect(page.pendingInstanceId.value).toBeUndefined();
  page.dispose();
});

// TC-SAGE-005
test("重新登录遇到退出前提冲突不得提示新绑定", async () => {
  const { api, session } = await harness(() =>
    Response.json({ code: "CONFLICT", recovery: EXIT_RECOVERY, message: "冲突", requestId: "exit" }, { status: 409 }));
  const page = createBindingPage(api, session, "101", { accountId: "25", bindingVersion: 4 });
  await page.issue("20");
  expect(page.message.value).toContain("原账号绑定保留");
  expect(page.message.value).not.toContain("绑定企微账号");
  page.dispose();
});
