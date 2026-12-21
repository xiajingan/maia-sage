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
it("区分窗口证据、绑定关系和当前账号核验，过期不显示已登录", () => {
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
    "当前登录账号已核验",
  );
  const waiting = terminalListStatus(
    {
      ...verified,
      binding: { ...verified.binding, loginVerification: "unverified" },
    },
    true,
  );
  expect(waiting.verification?.label).toBe("绑定账号待核验");
  expect(waiting.guidance).toContain("再次核验");
  expect(waiting.wecomLogin.label).toBe("检测到企微主窗口");
  expect(terminalListStatus(verified, false).verification).toBeUndefined();
  expect(terminalListStatus(verified, true).guidance ?? "").not.toContain("再次核验");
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

import { effectScope, shallowRef } from "vue";
import { vi } from "vitest";
import { recordLoginTime } from "../src/api/terminal-observation";
import {
  useCurrentTerminals,
  canStartExit,
} from "../src/features/terminals/current-terminals";

// TC-SAGE-005
it("窗口读数按服务端时间扣除往返耗时，主动刷新和到期时关闭退出入口", () => {
  vi.useFakeTimers();
  const scope = effectScope();
  const ready = shallowRef(true);
  const raw = shallowRef({ items: [terminal], nextCursor: null });
  try {
    const date = new Date(Date.parse(observedAt) + 42000).toUTCString();
    recordLoginTime(terminal, date, Date.now() - 500);
    const result = scope.run(() => useCurrentTerminals(raw, ready))!;
    expect(canStartExit(result.value!.items[0]!)).toBe(true);
    ready.value = false;
    expect(result.value!.items[0]!.wecomLogin?.state).toBe("unknown");
    ready.value = true;
    vi.advanceTimersByTime(1500);
    expect(result.value!.items[0]!.wecomLogin?.state).toBe("unknown");
    expect(canStartExit(terminal)).toBe(false);
  } finally {
    scope.stop();
    vi.useRealTimers();
  }
});
it("拒绝缺失、冲突、离线和过期读数", () => {
  const now = new Date().toISOString();
  for (const row of [
    { ...terminal, wecomLogin: undefined },
    { ...terminal, wecomLogin: { state: "unknown" as const, observedAt: now } },
    { ...terminal, connection: "offline" as const },
    {
      ...terminal,
      wecomLogin: {
        state: "signed_in" as const,
        observedAt: new Date(Date.now() - 45000).toISOString(),
      },
    },
  ])
    expect(canStartExit(row)).toBe(false);
});
