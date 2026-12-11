import { expect, test, vi } from "vitest";
import { inspectTaskHost, applyTaskStep } from "../src/features/tasks/task-host";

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
test("按 JSSDK 识别 Windows 侧栏及本次客户", async () => {
  const wx = sdk("single_chat_tools", "customer-a");
  expect(await inspectTaskHost(wx, signature, signal, "customer-a", false)).toBe("other");
  expect(await inspectTaskHost(wx, signature, signal, "customer-b", true)).toBe("different_chat");
  expect(await inspectTaskHost(wx, signature, signal, "customer-a", true)).toBe("sidebar");
  expect(wx.invoke.mock.calls.map(([name]) => name)).not.toContain("sendChatMessage");
});

// TC-SAGE-010
test("执行步骤重新核对宿主和收件人，然后将正文提交给 JSSDK 一次", async () => {
  const wx = sdk("single_chat_tools", "customer-a");
  const launch = { ...signature, recipientRef: "customer-a" };
  const dispatch = vi.fn();
  await expect(applyTaskStep(wx, launch, signal, "sidebar_draft", false, "验收正文", dispatch)).rejects.toThrow();
  await expect(applyTaskStep(wx, { ...launch, recipientRef: "customer-b" }, signal, "sidebar_draft", true, "验收正文", dispatch)).rejects.toThrow();
  expect(dispatch).not.toHaveBeenCalled();
  await applyTaskStep(wx, launch, signal, "sidebar_draft", true, "验收正文", dispatch);
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(wx.invoke.mock.calls.filter(([name]) => name === "sendChatMessage")).toEqual([
    ["sendChatMessage", { msgtype: "text", text: { content: "验收正文" } }, expect.any(Function)],
  ]);
  expect(wx.openEnterpriseChat).not.toHaveBeenCalled();
});
