import { nextTick, onScopeDispose, ref, shallowRef, watch } from "vue";
import type {
  GetWorkAccountNameConfigData,
  GetWorkAccountNameConfigResponse,
} from "maia-mud-client";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { bindNames } from "./wecom-sdk";

type Selection = GetWorkAccountNameConfigData["body"];

export function useWorkAccountNames(
  controller: ReturnType<typeof createSessionController>,
  getConfig: () => AccountResourceApi["getWorkAccountNameConfig"] | undefined,
  selection: () => Selection | undefined,
  getElements: () => Element[],
) {
  const config = shallowRef<GetWorkAccountNameConfigResponse>();
  const busy = ref(false);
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
    busy.value = false;
    browserSessionMissing.value = false;
    reloadRequired.value = false;
  }

  async function refresh() {
    const fetchConfig = getConfig();
    const input = selection();
    if (!input || !fetchConfig || pending) return;
    globalThis.clearTimeout(renewal);
    const request = new globalThis.AbortController();
    const { signal } = request;
    pending = request;
    busy.value = true;
    browserSessionMissing.value = false;
    try {
      const next = await controller.withAccess(signal, (token) =>
        fetchConfig(token, input, signal),
      );
      if (signal.aborted) return;
      if (!next || next.pageKey !== input.pageKey || !next.references.length) {
        active?.abort();
        return;
      }
      active?.abort();
      active = request;
      await bindNames(next, {
        signal,
        mount: async () => {
          config.value = next;
          await nextTick();
          return signal.aborted ? [] : getElements();
        },
        unmount: () => {
          if (active === request) config.value = undefined;
        },
        onStatus(status) {
          if (status.stage === "browser_session_unavailable")
            browserSessionMissing.value = true;
          if (status.stage === "reload_required") reloadRequired.value = true;
          if (status.stage === "bound") {
            const remaining = next.expiresAt - Date.now();
            renewal = globalThis.setTimeout(
              () => void refresh(),
              Math.max(1000, remaining - Math.min(10000, remaining / 4)),
            );
          }
          if (["error", "invalid", "reload_required", "browser_session_unavailable"].includes(status.stage))
            globalThis.clearTimeout(renewal);
        },
      });
    } catch {
      if (!signal.aborted) active?.abort();
    } finally {
      if (pending === request) {
        pending = undefined;
        busy.value = false;
      }
    }
  }

  watch(
    [() => controller.state.session, getConfig, () => JSON.stringify(selection())],
    () => {
      clear();
      void refresh();
    },
    { immediate: true, flush: "sync" },
  );
  onScopeDispose(clear);

  const reference = (accountId: string) =>
    config.value?.references.find((item) => item.accountId === accountId);
  const retry = () => {
    if (reloadRequired.value) globalThis.location.reload();
    else void refresh();
  };
  return { reference, config, busy, browserSessionMissing, reloadRequired, retry };
}
