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
  expect(wx.config).toHaveBeenCalledTimes(1);
  expect(wx.invoke.mock.calls.filter(([name]) => name === "getCurExternalContact")).toHaveLength(2);
  await inspectTaskHost(wx, { ...signature, agentId: "1002" }, signal, "customer-a", true);
  expect(wx.config).toHaveBeenCalledTimes(2);
  await expect(inspectTaskHost(wx, { ...signature, expiresAt: 1 }, signal, "customer-a", true)).rejects.toThrow();
  expect(wx.invoke.mock.calls.map(([name]) => name)).not.toContain("sendChatMessage");
});

// TC-SAGE-010
test("执行步骤重新核对宿主和收件人，然后将正文提交给 JSSDK 一次", async () => {
  const wx = sdk("single_chat_tools", "customer-a");
  const launch = { ...signature, recipientKind: "external" as const, recipientRef: "customer-a" };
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

// TC-SAGE-010
test("客户基础信息权限错误保留接口名，且不会分发发送", async () => {
  const wx = sdk("single_chat_tools", "customer-a");
  wx.invoke.mockImplementation((name, _input, done) => {
    done(name === "getContext" ? { err_msg: "getContext:ok", entry: "single_chat_tools" }
      : { err_msg: "getCurExternalContact:fail no permission" });
  });
  const dispatch = vi.fn();
  const launch = { ...signature, recipientKind: "external" as const, recipientRef: "customer-a" };
  await expect(applyTaskStep(wx, launch, signal, "sidebar_draft", true, "验收正文", dispatch))
    .rejects.toThrow("getCurExternalContact：请核对应用签名和客户基础信息权限。");
  expect(dispatch).not.toHaveBeenCalled();
  expect(wx.invoke.mock.calls.map(([name]) => name)).toEqual(["getContext", "getCurExternalContact"]);
});

// TC-SAGE-010
test.each(["__proto__", "constructor", "sendChatMessage", "https://example.invalid"])("未登记的锚点 %s 在注册 JSSDK 之前拒绝", async id => {
  const wx = sdk("normal", "customer-a");
  await expect(applyTaskStep(wx, { ...signature, recipientKind: "external" as const, recipientRef: "customer-a" }, signal,
    id as Parameters<typeof applyTaskStep>[3], true, "正文")).rejects.toThrow("未登记");
  expect(wx.config).not.toHaveBeenCalled();
  expect(wx.invoke).not.toHaveBeenCalled();
  expect(wx.openEnterpriseChat).not.toHaveBeenCalled();
});

// TC-SAGE-010
test("准备阶段只向获准的工作台客户打开会话", async () => {
  const wx = sdk("normal", "customer-a");
  const dispatch = vi.fn();
  const launch = { ...signature, recipientKind: "external" as const, recipientRef: "customer-a" };
  await applyTaskStep(wx, launch, signal, "open_chat", true, "正文", dispatch);
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(wx.openEnterpriseChat).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ externalUserIds: "customer-a" }));
  expect(wx.invoke.mock.calls.map(([name]) => name)).toEqual(["getContext"]);
});

test("单聊使用成员标识开聊，禁止分号列表或把客户侧栏证据当成内部成员身份", async () => {
  const wx = sdk("normal", "colleague");
  const launch = { ...signature, recipientKind: "internal" as const, recipientRef: "colleague" };
  const dispatch = vi.fn();
  await applyTaskStep(wx, launch, signal, "open_chat", true, "正文", dispatch);
  expect(wx.openEnterpriseChat).toHaveBeenCalledWith(expect.objectContaining({userIds:"colleague"}));
  expect(wx.openEnterpriseChat.mock.calls[0]?.[0]).not.toHaveProperty("externalUserIds");
  for (const recipientRef of ["colleague;other", " ", "a\nb"]) {
    await expect(applyTaskStep(wx, {...launch, recipientRef}, signal, "open_chat", true, "正文", dispatch)).rejects.toThrow();
  }
  expect(wx.openEnterpriseChat).toHaveBeenCalledTimes(1);
  const sidebar = sdk("single_chat_tools", "colleague");
  await expect(applyTaskStep(sidebar, launch, signal, "sidebar_draft", true, "正文", dispatch)).rejects.toThrow();
  expect(sidebar.invoke.mock.calls.map(([name])=>name)).not.toContain("sendChatMessage");
  expect(dispatch).toHaveBeenCalledTimes(1);
});
