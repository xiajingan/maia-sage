import { ref, shallowRef } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import type { WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";

export function useAccountProfile(api: Pick<WecomAccountApi, "getWecomAccountProfile"> | undefined, onDenied: () => void) {
  const profile = shallowRef<GetWecomAccountProfileResponse>();
  const failed = ref(false);
  let request: AbortController | undefined;
  function clear() {
    request?.abort();
    request = undefined;
    profile.value = undefined;
    failed.value = false;
  }
  async function refresh(context: string, includeName = true) {
    if (!api || (!includeName && (request || !profile.value))) return;
    if (includeName) clear();
    const next = new AbortController();
    request = next;
    try {
      const result = await api.getWecomAccountProfile({ context, includeRelogin: true, ...(includeName && { includeName: true }) }, next.signal);
      if (!next.signal.aborted) {
        profile.value = includeName ? result : { ...result, name: profile.value?.name ?? null };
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
