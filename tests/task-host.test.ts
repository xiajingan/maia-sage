import { expect, test, vi } from "vitest";
import { inspectTaskHost, applyTaskStep } from "../src/features/tasks/task-host";

const version = "4.1.36.6000";
const userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) wxwork/${version}`;
const signature = { corpId: "corp", agentId: "1001", timestamp: 1, nonceStr: "nonce",
  corpSignature: "signature", agentSignature: "signature", expiresAt: Date.now() + 600_000 };
const signal = new AbortController().signal;
function sdk(entry: string, userId: string) {
  const invoke = vi.fn((name: string, _input: unknown, done: (value: object) => void) => {
    done({ err_msg: name + ":ok", entry, userId });
  });
  return { config: vi.fn(), ready: (done: () => void) => done(), error: vi.fn(),
    agentConfig: ({ success }: { success: () => void }) => success(), invoke,
    openEnterpriseChat: vi.fn(({ success }: { success: () => void }) => success()) };
}

// TC-SAGE-010
test("只读识别单聊；未核验的 Windows 版本或不同客户均不可操作", async () => {
  const wx = sdk("single_chat_tools", "customer-a");
  const inspect = (recipient: string, versions: string[]) =>
    inspectTaskHost(wx, signature, signal, recipient, { userAgent, versions });
  expect(await inspect("customer-a", [])).toBe("unverified");
  expect(await inspect("customer-b", [version])).toBe("different_chat");
  expect(await inspect("customer-a", [version])).toBe("sidebar");
  const browserVersion = userAgent.replace(version, "4.1.36");
  expect(await inspectTaskHost(wx, signature, signal, "customer-a", { userAgent: browserVersion, versions: [version] })).toBe("sidebar");
  expect(await inspectTaskHost(wx, signature, signal, "customer-a", {
    userAgent: userAgent.replace(version, "4.1.36.6001"), versions: [version],
  })).toBe("unverified");
  expect(await inspectTaskHost(wx, signature, signal, "customer-a", {
    userAgent: userAgent.replace(version, "4.1.37"), versions: [version],
  })).toBe("unverified");
  expect(wx.invoke.mock.calls.map(([name]) => name)).not.toContain("sendChatMessage");
});

// TC-SAGE-010
test("执行步骤重新核对宿主和收件人；通过后只确认交接，不调用发送 SDK", async () => {
  const wx = sdk("single_chat_tools", "customer-a");
  const launch = { ...signature, recipientRef: "customer-a" };
  const dispatch = vi.fn();
  await expect(applyTaskStep(wx, launch, signal, "sidebar_draft", { userAgent, versions: [] }, dispatch)).rejects.toThrow();
  await expect(applyTaskStep(wx, { ...launch, recipientRef: "customer-b" }, signal, "sidebar_draft", { userAgent, versions: [version] }, dispatch)).rejects.toThrow();
  expect(dispatch).not.toHaveBeenCalled();
  await applyTaskStep(wx, launch, signal, "sidebar_draft", { userAgent, versions: [version] }, dispatch);
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(wx.invoke.mock.calls.map(([name]) => name)).not.toContain("sendChatMessage");
  expect(wx.openEnterpriseChat).not.toHaveBeenCalled();
});
