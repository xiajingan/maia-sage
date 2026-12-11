import { configureTaskSdk, type Wx } from "../contacts/wecom-sdk";

type Signature = Parameters<typeof configureTaskSdk>[1];
type SignedCall = Awaited<ReturnType<typeof configureTaskSdk>>;
type HostPolicy = { versions: readonly string[]; userAgent: string };
export type TaskHost = "workbench" | "sidebar" | "different_chat" | "unverified" | "other";

function verifiedWindowsVersion({ userAgent, versions }: HostPolicy) {
  const version = /\bwxwork\/(\d+(?:\.\d+){2,3})(?=[\s;)]|$)/i.exec(userAgent)?.[1];
  if (!/\bWindows NT\b/i.test(userAgent) || version === undefined) return false;
  if (version.split(".").length === 4) return versions.includes(version);
  // Windows WeCom exposes only the release in some WebViews; Celt checks the full build.
  return versions.some(build => build.slice(0, build.lastIndexOf(".")) === version);
}

async function invoke(wx: Wx, step: SignedCall, method: string, data: object) {
  let result: Record<string, unknown> = {};
  await step(({ success, fail }) => {
    if (!wx.invoke) return fail();
    wx.invoke(method, data, response => {
      if (response?.err_msg !== `${method}:ok` && response?.errMsg !== `${method}:ok`) return fail();
      result = response;
      success();
    });
  });
  return result;
}

const reads = ["getContext", "getCurExternalContact"];
async function inspect(wx: Wx, step: SignedCall, recipient: string, policy: HostPolicy): Promise<TaskHost> {
  const { entry } = await invoke(wx, step, "getContext", {});
  if (!/\bwxwork\/\d+/i.test(policy.userAgent)) return "other";
  if (entry === "normal") return "workbench";
  if (entry !== "single_chat_tools") return "other";
  const { userId } = await invoke(wx, step, "getCurExternalContact", {});
  if (userId !== recipient) return "different_chat";
  return verifiedWindowsVersion(policy) ? "sidebar" : "unverified";
}

export async function inspectTaskHost(wx: Wx, signature: Signature, signal: AbortSignal, recipient: string, policy: HostPolicy) {
  return inspect(wx, await configureTaskSdk(wx, signature, signal, reads), recipient, policy);
}

export async function applyTaskStep(wx: Wx, launch: Signature & { recipientRef: string }, signal: AbortSignal,
  action: "open_chat" | "sidebar_draft", policy: HostPolicy, onDispatch?: () => void) {
  const apis = action === "open_chat" ? [...reads, "openEnterpriseChat"] : reads;
  const step = await configureTaskSdk(wx, launch, signal, apis);
  const host = await inspect(wx, step, launch.recipientRef, policy);
  if (action === "sidebar_draft" && host === "sidebar") {
    // The controller confirms the handoff to Celt after this check. The SDK never receives the draft.
    signal.throwIfAborted();
    onDispatch?.();
  } else if (action === "open_chat" && host === "workbench" && wx.openEnterpriseChat) {
    await step(callbacks => {
      onDispatch?.();
      wx.openEnterpriseChat!({ ...callbacks, cancel: callbacks.fail, externalUserIds: launch.recipientRef });
    });
  } else throw new Error("宿主上下文已变更");
}
