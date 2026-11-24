import { onScopeDispose, ref, shallowRef, watch } from "vue";
import { ApiFailure, type createSessionController } from "./session";

export function useWorkspaceRead<T>(
  controller: Pick<
    ReturnType<typeof createSessionController>,
    "state" | "withAccess"
  >,
  workspaceId: string,
) {
  const result = shallowRef<T>();
  const busy = ref(false);
  const failure = ref<"denied" | "unavailable">();
  let pending: AbortController | undefined;

  function clear() {
    pending?.abort();
    pending = undefined;
    result.value = undefined;
    failure.value = undefined;
    busy.value = false;
  }

  watch(() => controller.state.session, clear, { flush: "sync" });
  onScopeDispose(clear);

  async function read(
    load: (token: string, signal: AbortSignal) => Promise<T>,
  ) {
    if (busy.value) return;
    clear();
    if (controller.state.session?.rootWorkspace.id !== workspaceId) {
      failure.value = "denied";
      return;
    }
    const request = new globalThis.AbortController();
    const signal = request.signal;
    pending = request;
    busy.value = true;
    try {
      const response = await controller.withAccess(signal, (token) =>
        load(token, signal),
      );
      if (!signal.aborted) {
        result.value = response;
        if (response === undefined) failure.value = "unavailable";
      }
    } catch (error) {
      if (!signal.aborted)
        failure.value =
          error instanceof ApiFailure && [403, 404].includes(error.status)
            ? "denied"
            : "unavailable";
    } finally {
      if (pending === request) {
        pending = undefined;
        busy.value = false;
      }
    }
  }

  return { result, busy, failure, read };
}
