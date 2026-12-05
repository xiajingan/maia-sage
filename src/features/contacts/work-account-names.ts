import { nextTick, onScopeDispose, ref, shallowRef, watch } from "vue";
import type {
  GetWorkAccountNameConfigData,
  GetWorkAccountNameConfigResponse,
} from "maia-mud-client";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { bindNames, preloadWebNameSdk } from "./wecom-sdk";
import { nameConfigFailure, nameElementFailure, nameRenderFailure } from "./name-unavailable";
import { startNameTiming } from "./name-timing";

type Selection = GetWorkAccountNameConfigData["body"];

export function useWorkAccountNames(
  controller: ReturnType<typeof createSessionController>,
  getConfig: () => AccountResourceApi["getWorkAccountNameConfig"] | undefined,
  selection: () => Selection | undefined,
  getElements: () => Element[],
  takeAccountReadStart?: () => number | undefined,
  mountKey?: () => string,
) {
  const config = shallowRef<GetWorkAccountNameConfigResponse>();
  const failure = ref<string>();
  const failedReferences = shallowRef(new Map<string, string>());
  const browserSessionMissing = ref(false);
  const reloadRequired = ref(false);
  let pending: AbortController | undefined;
  let active: AbortController | undefined;
  let renewal: ReturnType<typeof globalThis.setTimeout> | undefined;

  function clear() {
    globalThis.clearTimeout(renewal);
    pending?.abort();
    active?.abort();
    pending = undefined;
    active = undefined;
    config.value = undefined;
    failure.value = undefined;
    failedReferences.value = new Map();
    browserSessionMissing.value = false;
    reloadRequired.value = false;
  }

  async function refresh(isRenewal = false) {
    const fetchConfig = getConfig();
    const input = selection();
    if (!input || !fetchConfig || pending) return;
    const timing = isRenewal ? undefined : startNameTiming(input.pageKey, takeAccountReadStart?.());
    globalThis.clearTimeout(renewal);
    const request = new globalThis.AbortController();
    const { signal } = request;
    pending = request;
    failure.value = undefined;
    reloadRequired.value = false;
    browserSessionMissing.value = false;
    try {
      const next = await controller.withAccess(signal, (token) => {
        preloadWebNameSdk();
        return fetchConfig(token, input, signal);
      });
      if (signal.aborted) return;
      if (!next || next.pageKey !== input.pageKey) {
        timing?.finish("failed");
        active?.abort();
        failure.value = "未能取得当前账号的企微通讯录配置。";
        return;
      }
      if (!next.references.length) {
        timing?.finish("failed");
        active?.abort();
        failure.value = "企微通讯录未提供这些账号的姓名引用。";
        return;
      }
      const previous = active;
      const unresolvedNames = new Set<Element>();
      timing?.advance("sdk-queue");
      await bindNames(next, {
        signal,
        mount: async () => {
          if (signal.aborted) return [];
          timing?.advance("vue-mount");
          active = request;
          previous?.abort();
          failedReferences.value = new Map();
          failure.value = undefined;
          browserSessionMissing.value = false;
          reloadRequired.value = false;
          config.value = next;
          await nextTick();
          if (signal.aborted) return [];
          const elements = getElements();
          if (timing) {
            for (const element of elements) unresolvedNames.add(element);
            if (elements.length) timing.advance("name-render");
            else timing.finish("failed");
          }
          return elements;
        },
        unmount: () => {
          if (active === request) config.value = undefined;
        },
        onElementFailure(element, reason) {
          const id = element.getAttribute("openid");
          if (active === request && id)
            failedReferences.value = new Map(failedReferences.value).set(id, nameElementFailure(reason));
          if (unresolvedNames.delete(element) && !unresolvedNames.size)
            timing?.finish("failed");
        },
        onStatus(status) {
          // Expiry removes the old nodes. A replacement already in flight may
          // still succeed, so suppress the old grant's expiry message.
          if (status.stage === "expired" && pending && pending !== request) return;
          switch (status.stage) {
            case "load": timing?.advance("sdk-load"); break;
            case "config": timing?.advance("corp-config"); break;
            case "agentConfig": timing?.advance("agent-config"); break;
            case "checkSession": timing?.advance("browser-session"); break;
            case "update":
              timing?.finish("first-name");
              unresolvedNames.clear();
              break;
          }
          const reason = nameRenderFailure(status);
          if (reason) {
            timing?.finish("failed");
            previous?.abort();
            failure.value = reason;
          }
          if (status.stage === "browser_session_unavailable")
            browserSessionMissing.value = true;
          if (status.stage === "reload_required") reloadRequired.value = true;
          if (status.stage === "bound") {
            const remaining = next.expiresAt - Date.now();
            renewal = globalThis.setTimeout(
              () => void refresh(true),
              Math.max(1000, remaining - Math.min(10000, remaining / 4)),
            );
          }
          if (["error", "invalid", "reload_required", "browser_session_unavailable"].includes(status.stage))
            globalThis.clearTimeout(renewal);
        },
      });
    } catch (error) {
      if (!signal.aborted) {
        timing?.finish("failed");
        active?.abort();
        failure.value = nameConfigFailure(error);
      }
    } finally {
      if (pending === request) pending = undefined;
    }
  }

  watch(
    [() => controller.state.session, getConfig, () => JSON.stringify(selection()), () => mountKey?.()],
    () => {
      clear();
      void refresh();
    },
    { immediate: true, flush: "sync" },
  );
  onScopeDispose(clear);

  const accountReference = (accountId: string) =>
    config.value?.references.find((item) => item.accountId === accountId);
  const reference = (accountId: string) => {
    const item = accountReference(accountId);
    if (item && !failedReferences.value.has(item.userId)) return item;
  };
  const unavailable = (accountId: string) => {
    const item = accountReference(accountId);
    return (item && failedReferences.value.get(item.userId)) || "企微通讯录未提供姓名";
  };
  const retry = () => {
    if (reloadRequired.value) globalThis.location.reload();
    else void refresh();
  };
  return { reference, unavailable, config, failure, browserSessionMissing, reloadRequired, retry };
}
