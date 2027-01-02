import { taskAnchor, type AnchorId, type TaskHost } from "./task-anchors";
import { configureTaskSdk, type Wx } from "../contacts/wecom-sdk";

type Signature = Parameters<typeof configureTaskSdk>[1];
type SignedCall = Awaited<ReturnType<typeof configureTaskSdk>>;
export type { TaskHost } from "./task-anchors";

import { TaskSdkFailure } from "./task-sdk-failure";
export { TaskSdkFailure };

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
    throw new TaskSdkFailure(`${method}：${detail}。`, !!rejection && !/timeout/i.test(rejection));
  }
  return result;
}

type RecipientKind = "external" | "internal";
function reads(kind: RecipientKind) {
  return kind === "internal" ? ["getContext"] : ["getContext", "getCurExternalContact"];
}
async function configure(wx: Wx, signature: Signature, signal: AbortSignal, apis: string[]) {
  try {
    return await configureTaskSdk(wx, signature, signal, apis);
  } catch {
    throw new TaskSdkFailure("企微应用身份注册失败，请核对当前页面签名。");
  }
}
async function inspect(wx: Wx, step: SignedCall, recipient: string, windows: boolean, kind: RecipientKind): Promise<TaskHost> {
  const { entry } = await invoke(wx, step, "getContext", {});
  if (entry === "normal") return "workbench";
  if (entry !== "single_chat_tools" || !windows) return "other";
  // getCurExternalContact proves a customer only, even if IDs happen to coincide.
  if (kind === "internal") return "member_unverified";
  const { userId } = await invoke(wx, step, "getCurExternalContact", {});
  if (userId !== recipient) return "different_chat";
  return "sidebar";
}

export async function inspectTaskHost(wx: Wx, signature: Signature, signal: AbortSignal, recipient: string, windows: boolean, kind: RecipientKind = "external") {
  return inspect(wx, await configure(wx, signature, signal, reads(kind)), recipient, windows, kind);
}

type Invocation = {
  wx: Wx;
  step: SignedCall;
  recipient: string;
  kind: RecipientKind;
  text: string;
  onDispatch?: () => void;
};
const methods = {
  async openEnterpriseChat({ wx, step, recipient, kind, onDispatch }: Invocation) {
    if (!wx.openEnterpriseChat) throw new TaskSdkFailure("当前企微入口不支持打开会话。");
    let rejected = false;
    await step(callbacks => {
      onDispatch?.();
      const target = kind === "internal" ? { userIds: recipient } : { externalUserIds: recipient };
      const fail = () => { rejected = true; callbacks.fail(); };
      wx.openEnterpriseChat!({ ...callbacks, fail, cancel: fail, ...target });
    }).catch(error => {
      if(rejected) throw new TaskSdkFailure("企微未打开会话，请重试。",true);
      throw error;
    });
  },
  async sendChatMessage({ wx, step, text, onDispatch }: Invocation) {
    await invoke(wx, step, "sendChatMessage", { msgtype: "text", text: { content: text } }, onDispatch);
  },
};

export async function applyTaskStep(wx: Wx, launch: Signature & { recipientRef: string; recipientKind: RecipientKind }, signal: AbortSignal,
  action: AnchorId, windows: boolean, text: string, onDispatch?: () => void) {
  const anchor = taskAnchor(action);
  if (!anchor) throw new TaskSdkFailure("未登记的任务锚点。");
  const kind = launch.recipientKind;
  if ((kind !== "external" && kind !== "internal") || !launch.recipientRef || /[;\s]/u.test(launch.recipientRef))
    throw new TaskSdkFailure("无法核对单聊收件人。");
  const apis = action === "open_chat" ? [anchor.method] : [...reads(kind), anchor.method];
  const step = await configure(wx, launch, signal, apis);
  if (action === "sidebar_draft") {
    const host = await inspect(wx, step, launch.recipientRef, windows, kind);
    if (host !== anchor.host) throw new TaskSdkFailure(host === "different_chat"
      ? "当前单聊与任务客户不一致。" : "当前企微入口与本次操作不匹配。");
  }
  signal.throwIfAborted();
  await methods[anchor.method]({ wx, step, recipient: launch.recipientRef, kind, text, onDispatch });
}
