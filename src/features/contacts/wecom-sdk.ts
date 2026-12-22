import type {
  GetWecomAccountProfileResponse,
  GetNameComponentConfigResponse,
  GetBoundNameComponentConfigResponse,
  GetTerminalBindingNameConfigResponse,
  GetWorkAccountNameConfigResponses,
} from "maia-mud-client";
export type NameComponentConfig =
  GetNameComponentConfigResponse | GetBoundNameComponentConfigResponse |
  GetTerminalBindingNameConfigResponse | GetWorkAccountNameConfigResponses[200];
type ProfileNameConfig = NonNullable<GetWecomAccountProfileResponse["name"]> &
  { pageKey: "account_profile"; pageUrl: string; environment: "member" };
type NameSetupStep = "load" | "config" | "agentConfig" | "checkSession";
type ConfigRejection = "signature" | "domain" | "permission" | "rejected";
export type NameRenderStatus = {
  stage:
    | NameSetupStep
    | "browser_session_unavailable"
    | "bound"
    | "update"
    | "error"
    | "expired"
    | "invalid"
    | "cancelled"
    | "timeout"
    | "reload_required";
  failedAt?: NameSetupStep | "bind";
  configIssue?: ConfigRejection | "timeout";
  realNameVerified: false;
};
type Callbacks = { success: () => void; fail: () => void };
export interface Wx {
  invoke?(method: string, data: object, callback: (result: Record<string, unknown>) => void): void;
  openEnterpriseChat?(input: Callbacks & ({ externalUserIds: string } | { userIds: string } | { chatId: string })
    & { cancel: () => void }): void;
  config(input: {
    beta: true;
    debug: false;
    appId: string;
    timestamp: number;
    nonceStr: string;
    signature: string;
    jsApiList: string[];
  }): void;
  ready(callback: (value?: unknown) => void): void;
  error(callback: (response?: unknown) => void): void;
  agentConfig(
    input: Callbacks & {
      corpid: string;
      agentid: string;
      timestamp: number;
      nonceStr: string;
      signature: string;
      jsApiList: string[];
    },
  ): void;
}
interface OpenData {
  bind(element: Element): void;
  checkSession?(input: Callbacks): void;
  on?(event: "error" | "update", callback: (value?: unknown) => void): void;
  off?(event: "error" | "update", callback: (value?: unknown) => void): void;
}
export interface WecomSdk {
  wx: Wx;
  openData(): OpenData | undefined;
}
const scripts = [
  "https://res.wx.qq.com/open/js/jweixin-1.2.0.js",
  "https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js",
] as const;
type OpenDataWindow = Window & { WWOpenData?: OpenData };
const readOpenData = () => (window as OpenDataWindow).WWOpenData;
function loadScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.referrerPolicy = "origin";
    script.async = false;
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error("load"));
    }, 10000);
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error("load"));
    };
    document.head.append(script);
  });
}
let loaded: Promise<WecomSdk> | undefined;
export function loadWecomSdk(): Promise<WecomSdk> {
  return (loaded ??= (async () => {
    for (const src of scripts) await loadScript(src);
    const globals = window as unknown as { wx?: Wx; WWOpenData?: OpenData };
    if (!globals.wx || typeof globals.wx.agentConfig !== "function")
      throw new Error("load");
    return { wx: globals.wx, openData: () => globals.WWOpenData };
  })().catch((error: unknown) => {
    loaded = undefined;
    throw error;
  }));
}

type TaskSignature = Pick<NameComponentConfig, "corpId" | "agentId" | "nonceStr" | "timestamp" | "corpSignature" | "agentSignature" | "expiresAt">;
type TaskChat = TaskSignature
  & ({ recipientRef: string } | { chatId: string });

// Only the host registration is reusable. Neither a chat identity nor a
// one-use authorization is a property of this registration.
let taskRegistration: { wx: Wx; scope: string; expires: number } | undefined;
export async function configureTaskSdk(wx: Wx, input: TaskSignature, signal: AbortSignal, api: string[]) {
  const check = () => {
    signal.throwIfAborted();
    if (Date.now() >= input.expiresAt) throw new Error("expired");
  };
  function step(start: (callbacks: Callbacks) => void) {
    check();
    return new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        if (error) reject(error);
        else resolve();
      };
      const abort = () => finish(new Error("aborted"));
      const timer = setTimeout(() => finish(new Error("timeout")), 8000);
      signal.addEventListener("abort", abort, { once: true });
      try {
        start({ success: () => finish(), fail: () => finish(new Error("rejected")) });
      } catch {
        finish(new Error("rejected"));
      }
    });
  }
  const shared = { nonceStr: input.nonceStr, timestamp: input.timestamp, jsApiList: api };
  while (initializing && !signal.aborted) await initializing;
  check();
  const scope = JSON.stringify([globalThis.location?.href, input.corpId, input.agentId, api]);
  if (taskRegistration?.wx === wx && taskRegistration.scope === scope &&
      taskRegistration.expires > Date.now()) return step;
  taskRegistration = undefined;
  let finish!: () => void;
  initializing = new Promise<void>(resolve => { finish = resolve; });
  try {
    await step(({ success, fail }) => {
      wx.config({ ...shared, beta: true, debug: false, appId: input.corpId, signature: input.corpSignature });
      wx.ready(success);
      wx.error(fail);
    });
    await step(callbacks => wx.agentConfig({ ...shared, ...callbacks, corpid: input.corpId,
      agentid: input.agentId, signature: input.agentSignature }));
    check();
    taskRegistration = { wx, scope, expires: input.expiresAt };
  } finally {
    initializing = undefined;
    finish();
  }
  return step;
}

export async function openWecomTaskChat(input: TaskChat, signal: AbortSignal) {
  const { wx } = await loadWecomSdk();
  const step = await configureTaskSdk(wx, input, signal, ["openEnterpriseChat"]);
  const open = wx.openEnterpriseChat;
  if (!open) throw new Error("unsupported");
  const target = "chatId" in input ? { chatId: input.chatId } : { externalUserIds: input.recipientRef };
  await step(callbacks => open.call(wx, { ...callbacks, cancel: callbacks.fail, ...target }));
}
function supportsNativeOpenData(ua: string) {
  const version = /\bwxwork\/(\d+)\.(\d+)\.(\d+)/i.exec(ua);
  if (!version) return false;
  const major = Number(version[1]),
    minor = Number(version[2]),
    patch = Number(version[3]);
  return major > 3 || (major === 3 && (minor > 0 || patch >= 24));
}
function usesNativeAndroidOpenData() {
  const ua = globalThis.navigator?.userAgent ?? "";
  return /\bAndroid\b/i.test(ua) && supportsNativeOpenData(ua);
}
let webScriptsPreloaded = false;
export function preloadWebNameSdk(): void {
  if (typeof document === "undefined" || webScriptsPreloaded || loaded ||
      usesNativeAndroidOpenData()) return;
  // Fetch both public resources while Mud signs the page. Only bindNames may
  // run the scripts and configure the provider with the resulting grant.
  webScriptsPreloaded = true;
  for (const src of scripts) {
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "script";
    link.href = src;
    link.referrerPolicy = "origin";
    document.head.append(link);
  }
}
let handledRegistrationFailures: WeakSet<object> | undefined;
function handleDetachedRegistrationFailure(reason: unknown) {
  if (!reason || typeof reason !== "object") return;
  if (!handledRegistrationFailures) {
    const failures = new WeakSet<object>();
    // SDK 2.4.4 also starts configuration from register() without returning its
    // Promise. initOpenData observes the same failure. Only suppress that exact rejection.
    window.addEventListener("unhandledrejection", (event) => {
      const reason = event.reason as unknown;
      if (reason && typeof reason === "object" && failures.delete(reason))
        event.preventDefault();
    });
    handledRegistrationFailures = failures;
  }
  handledRegistrationFailures.add(reason);
}
export interface NameBinding {
  elements?: Element[];
  mount?: () => Promise<Element[]>;
  unmount?: () => void;
  onDepartmentBindingReady?(bind: (element: Element) => void): void;
  onElementFailure?(element: Element, reason: "unavailable" | "timeout"): void;
  signal: AbortSignal;
  onStatus?(status: NameRenderStatus): void;
  sdk?: WecomSdk;
}
function classifyConfigRejection(response: unknown): ConfigRejection {
  const message =
    response &&
    typeof response === "object" &&
    "errMsg" in response &&
    typeof response.errMsg === "string"
      ? response.errMsg.slice(0, 200)
      : "";
  if (/\binvalid signature\b/i.test(message)) return "signature";
  if (/\binvalid url domain\b/i.test(message)) return "domain";
  if (/\b(?:permission denied|fail_nopermission)\b/i.test(message))
    return "permission";
  return "rejected";
}
function matchesNameReference(input: NameComponentConfig | ProfileNameConfig, element: Element) {
  if (!element.isConnected || element.getAttribute("corpid") !== input.corpId)
    return false;
  const type = element.getAttribute("type");
  const id = element.getAttribute("openid");
  if (input.pageKey === "account_profile") return type === "userName" && id === input.userId;
  if (type === "userName")
    return input.references.some((ref) => ref.userId === id);
  return (
    type === "departmentName" &&
    input.pageKey === "instance_contacts" &&
    Boolean(input.departmentReferences?.some((ref) => ref.departmentId === id))
  );
}
function readElementEvent(event: unknown) {
  const detail =
    event && typeof event === "object" && "detail" in event
      ? event.detail
      : undefined;
  if (!detail || typeof detail !== "object") return {};
  const target = "element" in detail ? detail.element : "el" in detail ? detail.el : undefined;
  return {
    element: target && typeof target === "object" ? target as Element : undefined,
    hasData: "hasData" in detail ? detail.hasData : undefined,
  };
}
// wx has global callbacks without an unregister API. Serialize init; an interrupted
// config/agentConfig must reload before reusing that global SDK for another scope.
let initializing: Promise<void> | undefined;
let uncertain = false;
let nativeScriptLoaded = false;
let nativeRegistration: { pageUrl: string; scope: string; openData: OpenData } | undefined;
export async function bindNames(
  input: NameComponentConfig | ProfileNameConfig,
  binding: NameBinding,
): Promise<NameRenderStatus> {
  const { signal } = binding;
  let elements = binding.elements ?? [];
  let stage: NameRenderStatus["stage"] = "load";
  let stepInProgress: NonNullable<NameRenderStatus["failedAt"]> = "load";
  let configRejection: ConfigRejection | undefined;
  let providerSetupDispatched = false;
  const report = (
    next: NameRenderStatus["stage"],
    failedAt?: NameRenderStatus["failedAt"],
  ): NameRenderStatus => {
    stage = next;
    const configIssue =
      failedAt === "config"
        ? next === "timeout"
          ? "timeout"
          : configRejection
        : undefined;
    const status: NameRenderStatus = {
      stage,
      ...(failedAt ? { failedAt } : {}),
      ...(configIssue ? { configIssue } : {}),
      realNameVerified: false,
    };
    if (!signal.aborted) binding.onStatus?.(status);
    return status;
  };
  if (signal.aborted) return { stage: "cancelled", realNameVerified: false };
  while (initializing && !signal.aborted) await initializing;
  if (signal.aborted) return { stage: "cancelled", realNameVerified: false };
  if (uncertain) return report("reload_required");
  const memberHost = input.environment === "member" ||
    ("source" in input && /wxwork/i.test(globalThis.navigator?.userAgent ?? ""));
  let retired = false;
  const current = () =>
    !retired &&
    !signal.aborted &&
    input.expiresAt > Date.now() &&
    input.pageUrl === location.href;
  if (!current())
    return report(input.expiresAt <= Date.now() ? "expired" : "invalid");
  if (elements.some((element) => !matchesNameReference(input, element)))
    return report("invalid");
  let openData: OpenData | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  const bound = new WeakSet<Element>();
  const elementTimers = new Map<Element, ReturnType<typeof setTimeout>>();
  function clearElementTimer(element: Element) {
    clearTimeout(elementTimers.get(element));
    elementTimers.delete(element);
  }
  function failElement(element: Element, reason: "unavailable" | "timeout") {
    if (!binding.onElementFailure) return false;
    clearElementTimer(element);
    bound.delete(element);
    if (element.isConnected) binding.onElementFailure(element, reason);
    return true;
  }
  const update = (event?: unknown) => {
    if (retired || signal.aborted) return;
    const { element, hasData } = readElementEvent(event);
    if (!element || !bound.has(element)) return;
    if (!current()) {
      report(input.expiresAt <= Date.now() ? "expired" : "invalid");
      cleanup();
    } else if (hasData === true) {
      clearElementTimer(element);
      if (!element.isConnected) return;
      report("update");
    } else if (hasData === false) {
      error(event);
    }
  };
  const error = (event?: unknown) => {
    if (retired || signal.aborted) return;
    const { element } = readElementEvent(event);
    if (element && (!bound.has(element) || failElement(element, "unavailable"))) return;
    report("error", "bind");
    cleanup();
  };
  function bindElement(element: Element) {
    bound.add(element);
    if (binding.onElementFailure && openData?.on && openData.off) {
      elementTimers.set(element, setTimeout(() => {
        if (current() && bound.has(element)) failElement(element, "timeout");
      }, 10000));
    }
    try {
      openData?.bind(element);
    } catch {
      error({ detail: { element } });
    }
  }
  function cleanup() {
    retired = true;
    clearTimeout(expiry);
    for (const timer of elementTimers.values()) clearTimeout(timer);
    elementTimers.clear();
    try {
      openData?.off?.("error", error);
      openData?.off?.("update", update);
    } catch {
      /* A failing provider cleanup must not keep the elements mounted. */
    }
    signal.removeEventListener("abort", cleanup);
    // The framework owns its nodes. Request v-if removal without reading content.
    if (binding.unmount) binding.unmount();
    else for (const element of elements) element.remove();
  }
  async function step(
    next: Exclude<NameSetupStep, "load">,
    start: (callbacks: Callbacks) => void,
    failureReason = "error",
  ) {
    if (!current()) throw new Error(signal.aborted ? "cancelled" : "expired");
    stepInProgress = next;
    report(next);
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (reason?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        if (reason) reject(new Error(reason));
        else resolve();
      };
      const cancel = () => finish("cancelled");
      const timer = setTimeout(
        () => finish("timeout"),
        Math.min(10000, Math.max(1, input.expiresAt - Date.now())),
      );
      signal.addEventListener("abort", cancel, { once: true });
      try {
        providerSetupDispatched = next === "config" || next === "agentConfig";
        start({ success: () => finish(), fail: () => finish(failureReason) });
      } catch {
        finish("error");
      }
    });
    if (!current()) throw new Error(signal.aborted ? "cancelled" : "expired");
  }
  function checkSession(openData: OpenData | undefined) {
    return step(
      "checkSession",
      (callbacks) => {
        if (openData?.checkSession) openData.checkSession(callbacks);
        else callbacks.fail();
      },
      "source" in input ? "browser_session_unavailable" : "error",
    );
  }
  taskRegistration = undefined;
  let finishSetup!: () => void;
  initializing = new Promise<void>((resolve) => { finishSetup = resolve; });
  try {
    report("load");
    if (
      !binding.sdk &&
      memberHost &&
      (usesNativeAndroidOpenData() || (input.pageKey === "account_profile" &&
        supportsNativeOpenData(globalThis.navigator?.userAgent ?? "")))
    ) {
      const scope = JSON.stringify([input.pageUrl, "instanceId" in input ? input.instanceId : undefined, input.corpId, input.agentId]);
      if (nativeRegistration?.scope === scope) {
        openData = nativeRegistration.openData;
      } else {
        // The provider invalidates its configuration task on URL change. A
        // different application at the same URL still requires a new document.
        if (nativeRegistration?.pageUrl === input.pageUrl) return report("reload_required");
        const sdk = await import("@wecom/jssdk");
        if (!nativeScriptLoaded) {
          await loadScript(scripts[1]);
          nativeScriptLoaded = true;
        }
        await step("agentConfig", ({ success, fail }) => {
          sdk.register({
            corpId: input.corpId,
            agentId: input.agentId,
            onAgentConfigFail: handleDetachedRegistrationFailure,
            getAgentConfigSignature: (url) => {
              if (!current() || url !== input.pageUrl) throw new Error("invalid");
              return {
                timestamp: input.timestamp,
                nonceStr: input.nonceStr,
                signature: input.agentSignature,
              };
            },
          });
          void sdk.initOpenData().then(success, fail);
        });
        openData = readOpenData();
        if (openData) nativeRegistration = { pageUrl: input.pageUrl, scope, openData };
      }
    } else {
      const sdk = binding.sdk ?? (await loadWecomSdk());
      if (memberHost)
        await step("config", (callbacks) => {
          sdk.wx.config({
            beta: true,
            debug: false,
            appId: input.corpId,
            nonceStr: input.nonceStr,
            timestamp: input.timestamp,
            signature: input.corpSignature,
            jsApiList: [],
          });
          sdk.wx.ready(callbacks.success);
          sdk.wx.error((response) => {
            configRejection = classifyConfigRejection(response);
            callbacks.fail();
          });
        });
      let rejected = false;
      try {
        await step("agentConfig", (callbacks) =>
          sdk.wx.agentConfig({
            ...callbacks,
            fail: () => {
              rejected = true;
              callbacks.fail();
            },
            corpid: input.corpId,
            agentid: input.agentId,
            nonceStr: input.nonceStr,
            timestamp: input.timestamp,
            signature: input.agentSignature,
            jsApiList: [],
          }),
        );
      } catch (cause) {
        if (memberHost || !("source" in input) || !rejected) throw cause;
        // The ordinary browser has completed the request. It may reject
        // agentConfig before a missing provider session can be reported.
        providerSetupDispatched = false;
        openData = sdk.openData();
        if (openData?.checkSession) await checkSession(openData);
        stepInProgress = "agentConfig";
        throw cause;
      }
      openData = sdk.openData();
    }
    stepInProgress = "bind";
    if (!openData || typeof openData.bind !== "function")
      throw new Error("error");
    if (openData.checkSession || ("source" in input && !memberHost))
      await checkSession(openData);
    stepInProgress = "bind";
    if (!current()) throw new Error("expired");
    // Old clients may lack on/off; only subscribe when both lifecycle operations exist.
    if (openData.on && openData.off) {
      openData.on("error", error);
      openData.on("update", update);
    }
    signal.addEventListener("abort", cleanup, { once: true });
    expiry = setTimeout(() => {
      report("expired");
      cleanup();
    }, input.expiresAt - Date.now());
    if (binding.mount) elements = await binding.mount();
    if (retired) {
      cleanup();
      return { stage, realNameVerified: false };
    }
    if (!current()) throw new Error(signal.aborted ? "cancelled" : "expired");
    if (elements.some((element) => !matchesNameReference(input, element)))
      throw new Error("error");
    for (const element of elements) {
      if (!current()) break;
      bindElement(element);
    }
    if (current() && input.pageKey === "instance_contacts" && binding.unmount) {
      // Tree children mount on expansion. Reuse the verified SDK session and grant.
      binding.onDepartmentBindingReady?.((element) => {
        if (
          !current() ||
          bound.has(element) ||
          element.getAttribute("type") !== "departmentName" ||
          !matchesNameReference(input, element)
        ) return;
        bindElement(element);
      });
    }
    return retired ? { stage, realNameVerified: false } : report("bound");
  } catch (failure) {
    const interruptedGlobal = providerSetupDispatched;
    if (interruptedGlobal) uncertain = true;
    cleanup();
    const reason = failure instanceof Error ? failure.message : "error";
    if (interruptedGlobal && (reason === "error" || reason === "load"))
      return report("reload_required", stepInProgress);
    if (reason === "cancelled" || reason === "expired") return report(reason);
    return report(
      reason === "timeout" || reason === "browser_session_unavailable"
        ? reason
        : "error",
      stepInProgress,
    );
  } finally {
    initializing = undefined;
    finishSetup();
  }
}
