import { ref, shallowRef } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import type { WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";

const renewalLeadMs = 10_000;
const retryNameAfterMs = 30_000;

export function useAccountProfile(api: Pick<WecomAccountApi, "getWecomAccountProfile"> | undefined, onDenied: () => void) {
  const profile = shallowRef<GetWecomAccountProfileResponse>();
  const failed = ref(false);
  let request: AbortController | undefined;
  let nextNameAttempt = 0;
  function clear() {
    request?.abort();
    request = undefined;
    nextNameAttempt = 0;
    profile.value = undefined;
    failed.value = false;
  }
  async function refresh(context: string, initial = true) {
    if (!api || (!initial && (request || !profile.value))) return;
    if (initial) clear();
    const now = Date.now();
    const currentName = profile.value?.name;
    const includeName = initial || (now >= nextNameAttempt &&
      (!currentName || currentName.expiresAt <= now + renewalLeadMs));
    const next = new AbortController();
    request = next;
    if (includeName) nextNameAttempt = now + retryNameAfterMs;
    try {
      const result = await api.getWecomAccountProfile({ context, includeRelogin: true, ...(includeName && { includeName: true }) }, next.signal);
      if (!next.signal.aborted) {
        profile.value = includeName ? result : { ...result, name: currentName ?? null };
        if (includeName && result.name) {
          // Avoid requesting a near-expiry cached ticket on every account poll.
          nextNameAttempt = Math.max(now + 4_000, result.name.expiresAt - renewalLeadMs);
        }
        failed.value = false;
      }
    } catch (error) {
      if (next.signal.aborted) return;
      failed.value = true;
      if (profile.value) profile.value = { ...profile.value, reloginPending: false };
      if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) onDenied();
    } finally {
      if (request === next) request = undefined;
    }
  }
  return { profile, failed, refresh, clear };
}
