import { afterEach, expect, test, vi } from "vitest";
import { createBindingPage } from "../src/features/terminals/binding-page";
import { readTerminalBindingReturn } from "../src/features/terminals/wecom-binding-route";
import { harness } from "./fixtures/wecom";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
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
