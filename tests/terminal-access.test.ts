import { afterEach, expect, test, vi } from "vitest";
import { createMudApi } from "../src/api/mud";

afterEach(() => vi.restoreAllMocks());

// TC-SAGE-007
test("按发布契约读取当前接入详情并提交有版本的解除确认", async () => {
  const access = { state: "revoked", version: 2, allowedActions: [] };
  const terminal = {
    terminalId: "101",
    hostname: "前台电脑",
    connection: "offline",
    lastSeenAt: null,
    celtVersion: null,
    windowsVersion: null,
    minimumCeltVersion: null,
    capabilities: [],
    eligible: false,
    access,
  };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json(access))
    .mockImplementationOnce(async () => Response.json(terminal));
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  await expect(api.getTerminal("access", "101", signal)).resolves.toEqual(terminal);
  const confirmed = {
    action: "revoke",
    expectedVersion: 1,
    confirmed: true,
    reason: "电脑丢失",
  } as const;
  await expect(api.changeTerminalAccess("access", "101", confirmed, signal)).resolves.toEqual(access);

  const [read, change] = fetch.mock.calls.map(([request]) => request as Request);
  expect(new URL(read!.url).pathname).toBe("/api/mud/v1/terminals/101");
  expect(read!.headers.get("x-maia-terminal-access")).toBe("1");
  expect(new URL(change!.url).pathname).toBe("/api/mud/v1/terminals/101/access");
  expect(change!.headers.get("Authorization")).toBe("Bearer access");
  expect(await change!.json()).toEqual(confirmed);
});

// TC-SAGE-007
test("拒绝非目标终端详情或没有接入版本的命令响应", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
    .mockImplementationOnce(async () => Response.json({
      terminalId: "102",
      hostname: "另一台电脑",
      connection: "unknown",
      lastSeenAt: null,
      celtVersion: null,
      windowsVersion: null,
      minimumCeltVersion: null,
      capabilities: [],
      eligible: false,
    }))
    .mockImplementationOnce(async () => Response.json({
      state: "paused", allowedActions: ["resume", "revoke"],
    }));
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  await expect(api.getTerminal("access", "101", signal)).rejects.toMatchObject({ status: 0 });
  await expect(api.changeTerminalAccess("access", "101", { action: "pause", expectedVersion: 1 }, signal))
    .rejects.toMatchObject({ status: 0 });
  expect(fetch).toHaveBeenCalledTimes(2);
});

// TC-SAGE-007
test("仅从符合契约的 503 响应读取明确未执行的错误码", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockImplementationOnce(async () => Response.json(
      { code: "UNAVAILABLE", requestId: "isolation-unavailable" },
      { status: 503 },
    ))
    .mockImplementationOnce(async () => Response.json(
      { code: "UNAVAILABLE" },
      { status: 503 },
    ));
  const api = createMudApi("https://localhost");
  const signal = new AbortController().signal;
  const body = { action: "pause", expectedVersion: 1 } as const;
  await expect(api.changeTerminalAccess("access", "101", body, signal))
    .rejects.toMatchObject({ status: 503, code: "UNAVAILABLE", requestId: "isolation-unavailable" });
  await expect(api.changeTerminalAccess("access", "101", body, signal))
    .rejects.toMatchObject({ status: 503, code: undefined, requestId: undefined });
});
