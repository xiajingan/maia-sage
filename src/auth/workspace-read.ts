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

  function cancel() {
    pending?.abort();
    pending = undefined;
    busy.value = false;
  }

  function clear() {
    cancel();
    result.value = undefined;
    failure.value = undefined;
  }

  watch(() => controller.state.session, clear, { flush: "sync" });
  onScopeDispose(clear);

  async function read(
    load: (token: string, signal: AbortSignal) => Promise<T>,
    retainResult = false,
  ) {
    if (busy.value) return;
    if (!retainResult) clear();
    if (controller.state.session?.rootWorkspace.id !== workspaceId) {
      clear();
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
        if (response === undefined) {
          failure.value = "unavailable";
        } else {
          result.value = response;
          failure.value = undefined;
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        failure.value =
          error instanceof ApiFailure && [403, 404].includes(error.status)
            ? "denied"
            : "unavailable";
        if (failure.value === "denied") result.value = undefined;
      }
    } finally {
      if (pending === request) {
        pending = undefined;
        busy.value = false;
      }
    }
  }

  return { result, busy, failure, read, cancel, clear };
}
