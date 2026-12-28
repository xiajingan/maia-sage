import { computed, shallowRef, watch } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import { loadWecomSdk } from "../contacts/wecom-sdk";
import { applyTaskStep, inspectTaskHost } from "./task-host";
import { createTaskExecutionPage } from "./task-execution-page";
import { forgetTaskDocument } from "./task-session";

type View = Awaited<ReturnType<TaskExecutionApi["getWecomTaskExecution"]>>;

// Keep one observer for the document. Neither changing the visible template
// nor refreshing the profile should restart the current execution.
export function useWecomExecution(
  api: TaskExecutionApi | undefined,
  account: () => View["account"] | undefined,
  context: () => string | undefined,
  onDenied: () => void,
) {
  const page = shallowRef<ReturnType<typeof createTaskExecutionPage>>();
  const phase = computed(() => page.value?.phase.value);
  const task = computed(() => page.value?.task.value);
  let initial: View | undefined;

  watch(account, (identity, _, cleanup) => {
    const session = context();
    if (!api || !session || identity?.state !== "bound") return;
    const windows = /\bWindows NT\b/i.test(globalThis.navigator.userAgent);
    const controller = createTaskExecutionPage(api, session, identity, {
      sidebar:globalThis.location?.pathname!=="/account",
      inspect: async (signature, signal, recipient) =>
        inspectTaskHost((await loadWecomSdk()).wx, signature, signal, recipient, windows),
      apply: async (launch, request, step, text, dispatch) =>
        applyTaskStep((await loadWecomSdk()).wx, launch, request, step, windows, text, dispatch),
    });
    page.value = controller;
    cleanup(() => {
      controller.dispose();
      page.value = undefined;
    });
    if (!globalThis.document.hidden) void controller.refresh(true, initial);
    initial = undefined;
  });
  watch(phase, (value) => {
    if (value === "unauthorized" || value === "unbound") forgetTaskDocument();
    if (value === "unauthorized") onDenied();
  });

  return {
    page, phase, task,
    seed(view: View | undefined) { initial = view; },
    resume() { void page.value?.resume(); },
    suspend() { page.value?.suspend(); },
  };
}
