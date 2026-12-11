import { configureTaskSdk, type Wx } from "../contacts/wecom-sdk";

type Signature = Parameters<typeof configureTaskSdk>[1];
type SignedCall = Awaited<ReturnType<typeof configureTaskSdk>>;
export type TaskHost = "workbench" | "sidebar" | "different_chat" | "other";

export class TaskSdkFailure extends Error {}

async function invoke(wx: Wx, step: SignedCall, method: string, data: object, dispatch?: () => void) {
  let result: Record<string, unknown> = {};
  let rejection = "";
  try {
    await step(({ success, fail }) => {
      if (!wx.invoke) return fail();
      dispatch?.();
      wx.invoke(method, data, response => {
        const status = response?.err_msg ?? response?.errMsg;
        if (status !== `${method}:ok`) {
          rejection = typeof status === "string" ? status : "";
          return fail();
        }
        result = response;
        success();
      });
    });
  } catch (error) {
    const detail = /without context/i.test(rejection) ? "当前企微入口不支持此操作"
      : /no permission|permission denied/i.test(rejection) ? "请核对应用签名和客户基础信息权限"
      : error instanceof Error && error.message === "timeout" ? "企微响应超时" : "企微未确认操作";
    throw new TaskSdkFailure(`${method}：${detail}。`);
  }
  return result;
}

const reads = ["getContext", "getCurExternalContact"];
async function configure(wx: Wx, signature: Signature, signal: AbortSignal, apis: string[]) {
  try {
    return await configureTaskSdk(wx, signature, signal, apis);
  } catch {
    throw new TaskSdkFailure("企微应用身份注册失败，请核对当前页面签名。");
  }
}
async function inspect(wx: Wx, step: SignedCall, recipient: string, windows: boolean): Promise<TaskHost> {
  const { entry } = await invoke(wx, step, "getContext", {});
  if (entry === "normal") return "workbench";
  if (entry !== "single_chat_tools" || !windows) return "other";
  const { userId } = await invoke(wx, step, "getCurExternalContact", {});
  if (userId !== recipient) return "different_chat";
  return "sidebar";
}

export async function inspectTaskHost(wx: Wx, signature: Signature, signal: AbortSignal, recipient: string, windows: boolean) {
  return inspect(wx, await configure(wx, signature, signal, reads), recipient, windows);
}

export async function applyTaskStep(wx: Wx, launch: Signature & { recipientRef: string }, signal: AbortSignal,
  action: "open_chat" | "sidebar_draft", windows: boolean, text: string, onDispatch?: () => void) {
  const apis = [...reads, action === "open_chat" ? "openEnterpriseChat" : "sendChatMessage"];
  const step = await configure(wx, launch, signal, apis);
  const host = await inspect(wx, step, launch.recipientRef, windows);
  if (action === "sidebar_draft" && host === "sidebar") {
    await invoke(wx, step, "sendChatMessage", { msgtype: "text", text: { content: text } }, onDispatch);
  } else if (action === "open_chat" && host === "workbench" && wx.openEnterpriseChat) {
    await step(callbacks => {
      onDispatch?.();
      wx.openEnterpriseChat!({ ...callbacks, cancel: callbacks.fail, externalUserIds: launch.recipientRef });
    });
  } else throw new TaskSdkFailure(host === "different_chat"
    ? "当前单聊与任务客户不一致。" : "当前企微入口与本次操作不匹配。");
}
