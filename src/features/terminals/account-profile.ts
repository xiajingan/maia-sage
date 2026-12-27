import { ref, shallowRef } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import type { WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";

const renewalLeadMs = 10_000;
const retryNameAfterMs = 30_000;

export function useAccountProfile(api: Pick<WecomAccountApi, "getWecomAccountProfile"> | undefined, onDenied: () => void, includeBindingTemplate = false) {
  const profile = shallowRef<GetWecomAccountProfileResponse>();
  const name = shallowRef<GetWecomAccountProfileResponse["name"]>();
  const failed = ref(false);
  let request: AbortController | undefined;
  let nameRequest: AbortController | undefined;
  let nextNameAttempt = 0;
  function clear() {
    request?.abort();
    nameRequest?.abort();
    request = undefined;
    nameRequest = undefined;
    nextNameAttempt = 0;
    profile.value = undefined;
    name.value = undefined;
    failed.value = false;
  }

  function sessionDenied(error: unknown) {
    if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) onDenied();
  }

  async function refreshName(context: string) {
    const now = Date.now();
    if (!api || nameRequest || now < nextNameAttempt ||
      (name.value && name.value.expiresAt > now + renewalLeadMs)) return;
    const next = new AbortController();
    nameRequest = next;
    nextNameAttempt = now + retryNameAfterMs;
    try {
      const result = await api.getWecomAccountProfile({ context, includeName: true, includeTerminalMetrics: false }, next.signal);
      if (next.signal.aborted) return;
      name.value = result.name;
      if (result.name) nextNameAttempt = Math.max(now + 4_000, result.name.expiresAt - renewalLeadMs);
    } catch (error) {
      if (next.signal.aborted) return;
      if (!name.value || name.value.expiresAt <= Date.now()) name.value = null;
      sessionDenied(error);
    } finally {
      if (nameRequest === next) nameRequest = undefined;
    }
  }

  async function refresh(context: string, initial = true) {
    if (!api || (!initial && (request || !profile.value))) return;
    if (initial) clear();
    const next = new AbortController();
    request = next;
    void refreshName(context);
    try {
      const result = await api.getWecomAccountProfile({ context, includeRelogin: true, ...(includeBindingTemplate && { includeBindingTemplate: true }) }, next.signal);
      if (!next.signal.aborted) {
        profile.value = result;
        failed.value = false;
      }
    } catch (error) {
      if (next.signal.aborted) return;
      failed.value = true;
      if (profile.value) profile.value = { ...profile.value, reloginPending: false };
      sessionDenied(error);
    } finally {
      if (request === next) request = undefined;
    }
  }
  return { profile, name, failed, refresh, clear };
}
