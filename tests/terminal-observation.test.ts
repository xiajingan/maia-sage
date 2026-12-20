import { expect, it } from "vitest";
import type { GetTerminalResponse } from "maia-mud-client";
import { terminalListStatus } from "../src/features/terminals/terminal-list-status";

const observedAt = "2026-12-20T12:00:00Z";
const terminal: GetTerminalResponse = {
  terminalId: "2",
  hostname: "PC",
  connection: "online",
  lastSeenAt: observedAt,
  celtVersion: "0.3.44",
  minimumCeltVersion: "0.3.44",
  windowsVersion: "Windows 11",
  eligible: false,
  capabilities: [],
  wecomLogin: { state: "signed_in", observedAt },
  binding: { state: "unbound" },
};

// TC-SAGE-005
it("区分窗口证据、绑定关系和历史核验，过期不显示已登录", () => {
  expect(terminalListStatus(terminal, true).wecomLogin.label).toBe(
    "检测到企微主窗口",
  );
  const verified = {
    ...terminal,
    binding: {
      state: "bound",
      accountId: "1",
      channel: "wecom",
      loginVerification: "verified",
    },
  } as const;
  expect(terminalListStatus(verified, true).verification?.label).toBe(
    "上次重登已核验",
  );
  const waiting = terminalListStatus(
    {
      ...verified,
      binding: { ...verified.binding, loginVerification: "unverified" },
    },
    true,
  );
  expect(waiting.verification?.label).toBe("绑定账号待核验");
  expect(waiting.wecomLogin.label).toBe("检测到企微主窗口");
  const login = terminalListStatus(
    { ...verified, wecomLogin: { state: "signed_out", observedAt } },
    true,
  );
  expect(login.wecomLogin.label).toBe("检测到企微登录窗口");
  expect(login.verification).toBeUndefined();
  expect(terminalListStatus(verified, false).wecomLogin.label).toBe(
    "企微窗口待确认",
  );
  expect(
    terminalListStatus({ ...verified, connection: "offline" }, true)
      .verification,
  ).toBeUndefined();
});
