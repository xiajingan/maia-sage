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
  async function refresh(context: string) {
    if (!api) return;
    clear();
    const next = new AbortController();
    request = next;
    try {
      const result = await api.getWecomAccountProfile({ context, includeName: true }, next.signal);
      if (!next.signal.aborted) profile.value = result;
    } catch (error) {
      if (next.signal.aborted) return;
      failed.value = true;
      if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) onDenied();
    }
  }
  return { profile, failed, refresh, clear };
}
