import { configureTaskSdk, type Wx } from "../contacts/wecom-sdk";

type Signature = Parameters<typeof configureTaskSdk>[1];
type SignedCall = Awaited<ReturnType<typeof configureTaskSdk>>;
export type TaskHost = "workbench" | "sidebar" | "different_chat" | "other";

async function invoke(wx: Wx, step: SignedCall, method: string, data: object, dispatch?: () => void) {
  let result: Record<string, unknown> = {};
  await step(({ success, fail }) => {
    if (!wx.invoke) return fail();
    dispatch?.();
    wx.invoke(method, data, response => {
      if (response?.err_msg !== `${method}:ok` && response?.errMsg !== `${method}:ok`) return fail();
      result = response;
      success();
    });
  });
  return result;
}

const reads = ["getContext", "getCurExternalContact"];
async function inspect(wx: Wx, step: SignedCall, recipient: string, windows: boolean): Promise<TaskHost> {
  const { entry } = await invoke(wx, step, "getContext", {});
  if (entry === "normal") return "workbench";
  if (entry !== "single_chat_tools" || !windows) return "other";
  const { userId } = await invoke(wx, step, "getCurExternalContact", {});
  if (userId !== recipient) return "different_chat";
  return "sidebar";
}

export async function inspectTaskHost(wx: Wx, signature: Signature, signal: AbortSignal, recipient: string, windows: boolean) {
  return inspect(wx, await configureTaskSdk(wx, signature, signal, reads), recipient, windows);
}

export async function applyTaskStep(wx: Wx, launch: Signature & { recipientRef: string }, signal: AbortSignal,
  action: "open_chat" | "sidebar_draft", windows: boolean, text: string, onDispatch?: () => void) {
  const apis = [...reads, action === "open_chat" ? "openEnterpriseChat" : "sendChatMessage"];
  const step = await configureTaskSdk(wx, launch, signal, apis);
  const host = await inspect(wx, step, launch.recipientRef, windows);
  if (action === "sidebar_draft" && host === "sidebar") {
    await invoke(wx, step, "sendChatMessage", { msgtype: "text", text: { content: text } }, onDispatch);
  } else if (action === "open_chat" && host === "workbench" && wx.openEnterpriseChat) {
    await step(callbacks => {
      onDispatch?.();
      wx.openEnterpriseChat!({ ...callbacks, cancel: callbacks.fail, externalUserIds: launch.recipientRef });
    });
  } else throw new Error("宿主上下文已变更");
}
