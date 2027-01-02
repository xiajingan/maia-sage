import { computed, ref, shallowRef } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import { advance, trigger } from "./page-focus";
import { ApiFailure } from "../../auth/session";
import { followupPage, sameForm } from "./followup-page";
import { TaskSdkFailure } from "./task-host";
import {
  executeTaskAnchor,
  resolveAnchor,
  type ApplyAnchor,
} from "./task-anchors";

type Api = Pick<
  TaskExecutionApi,
  "getWecomTaskExecution" | "launchWecomTaskStep" | "confirmWecomTaskStep"
> &
  Partial<Pick<TaskExecutionApi, "invokeTemplateOperation" | "confirmComponentInteraction">>;
type View = Awaited<ReturnType<Api["getWecomTaskExecution"]>>;
type Task = NonNullable<View["currentTask"]>;
// Bounds visual continuity only. Mutations still require live server authorization.
const maxSnapshotAgeMs = 12_000;
type Host = {
  apply: ApplyAnchor;
  sidebar?: boolean;
  inspect?: (
    config: NonNullable<View["hostConfig"]>,
    signal: AbortSignal,
    recipient: string,
  ) => Promise<import("./task-anchors").TaskHost>;
};

export function incompatibleTemplateNotice(error: unknown) {
  return error instanceof ApiFailure &&
    error.status === 409 &&
    error.code === "INCOMPATIBLE"
    ? "当前任务与最新模板不兼容，请在 Sage 按最新模板重新创建任务。"
    : "";
}

export function createTaskExecutionPage(
  api: Api,
  context: string,
  identity: View["account"],
  adapter: Host,
) {
  const account = shallowRef<View["account"]>(identity);
  const task = shallowRef<Task>();
  const binding = shallowRef<View["currentBinding"]>();
  const phase = ref<
    | "loading"
    | "idle"
    | "form"
    | "binding"
    | "active"
    | "unavailable"
    | "unauthorized"
    | "unbound"
  >("loading");
  const followup = followupPage(
    context,
    api.invokeTemplateOperation,
    adapter,
    () => {
      if (foreground && !stopped) void refresh();
    },
    deny,
    api.confirmComponentInteraction,
  );
  const ready = ref(false);
  const message = ref("");
  const draftConfirmed = ref(false);
  const busy = ref(false);
  const consumed = ref<string>();
  const action = computed(() => {
    const current = task.value;
    if (
      !ready.value ||
      busy.value ||
      !current ||
      consumed.value === key(current)
    )
      return undefined;
    return resolveAnchor(current);
  });
  let read: AbortController | undefined;
  let operation: AbortController | undefined;
  let dispatched = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  function sameView(a: Task, b: Task) {
    return (
      a.taskId === b.taskId &&
      a.executionId === b.executionId &&
      a.focusPageId === b.focusPageId &&
      a.stage === b.stage &&
      a.viewRevision === b.viewRevision &&
      a.actionType === b.actionType &&
      a.actionVersion === b.actionVersion &&
      a.recipientKind === b.recipientKind &&
      a.recipientRef === b.recipientRef
    );
  }
  let foreground = true;
  function key(current: Task) {
    return `${current.taskId}/${current.executionId}/${current.stage}`;
  }

  let failures = 0;
  let snapshotUntil = 0;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  function forgetSnapshot() {
    clearTimeout(expiry);
    snapshotUntil = 0;
  }
  function confirmSnapshot() {
    forgetSnapshot();
    snapshotUntil = Date.now() + maxSnapshotAgeMs;
  }
  function unavailable(notice = "") {
    forgetSnapshot();
    clearWork();
    task.value = undefined;
    binding.value = undefined;
    message.value = notice;
    if (adapter.sidebar || notice) followup.clear();
    followup.paused.value = true;
    phase.value = "unavailable";
  }
  function keepSnapshot() {
    const remaining = snapshotUntil - Date.now();
    if (!foreground || remaining <= 0 || !["form", "active", "binding"].includes(phase.value))
      return false;
    // Failed reads have no component changes. Never extend the deadline on
    // another failure, even if the next request hangs.
    clearTimeout(expiry);
    expiry = setTimeout(() => unavailable(), remaining);
    return true;
  }
  function pollInterval() {
    if (failures) return 2000 * 2 ** (failures - 1);
    if (followup.form.value?.focusPages || task.value?.focusPages) return 1500;
    if (phase.value === "form" && followup.form.value?.enabled && followup.form.value.mode === "manual") return 6000;
    if (binding.value || (task.value?.step === "none" && !busy.value)) return 1000;
    return task.value ? 4000 : 2000;
  }
  function schedule() {
    clearTimeout(timer);
    if (foreground && !stopped && phase.value !== "unauthorized")
      timer = setTimeout(() => void refresh(false), pollInterval());
  }
  function clearWork() {
    operation?.abort();
    operation = undefined;
    dispatched = false;
    busy.value = false;
    ready.value = false;
    message.value = "";
    draftConfirmed.value = false;
  }
  function deny() {
    forgetSnapshot();
    read?.abort();
    followup.clear();
    clearWork();
    task.value = undefined;
    binding.value = undefined;
    phase.value = "unauthorized";
  }
  async function refresh(force = true, initial?: View) {
    if (stopped || phase.value === "unauthorized" || (!force && read)) return;
    foreground = true;
    clearTimeout(timer);
    read?.abort();
    const request = new AbortController();
    const { signal } = request;
    read = request;
    let transientFailure = false;
    let canKeepView = true;
    if (force) {
      ready.value = false;
      if (!dispatched && !draftConfirmed.value) clearWork();
    }
    try {
      let view =
        initial ??
        (await api.getWecomTaskExecution(
          { context, includeInternal: true },
          signal,
        ));
      if (signal.aborted) return;
      canKeepView = false;
      // The OAuth identity remains the boundary of this document, even after a binding change.
      const sameAccount = (next: View["account"]) =>
        next.state !== "bound" ||
        (identity.state === "bound" &&
          next.accountId === identity.accountId &&
          next.memberId === identity.memberId);
      if (!sameAccount(view.account)) return deny();
      const currentForm = view.currentForm;
      if (currentForm) {
        if (
          view.currentTask ||
          view.currentBinding ||
          view.account.state !== "bound"
        )
          return deny();
        task.value = undefined;
        binding.value = undefined;
        clearWork();
        account.value = view.account;
        if (followup.form.value && !sameForm(followup.form.value, currentForm))
          followup.clear();
        if (adapter.sidebar && !currentForm.focusPages) {
          // Mount only the new target while the host and the scoped read are pending.
          if (!followup.form.value) {
            followup.receive({
              ...currentForm, enabled: false, values: {}, buttons: [], csrfToken: "",
              components: currentForm.components.map(item => ({ ...item, content: undefined })),
              waitingReason: "wrong_host",
            });
            phase.value = "form";
          }
          const config = view.hostConfig;
          const host =
            config &&
            (await adapter.inspect?.(config, signal, currentForm.recipientRef));
          if (signal.aborted) return;
          if (!config || host !== "sidebar") {
            followup.receive({
              ...currentForm,
              enabled: false,
              values: {},
              waitingReason: currentForm.waitingReason ?? "wrong_host",
            }, host === "different_chat" ? config : undefined);
          } else {
            // A matching host has just been inspected, but its scoped record
            // still needs a second request. Never bridge a changed revision.
            const prior = followup.form.value;
            canKeepView = !!prior?.enabled && sameForm(prior, currentForm) &&
              prior.viewRevision === currentForm.viewRevision &&
              currentForm.waitingReason === "wrong_host";
            const checked = await api.getWecomTaskExecution(
              {
                context,
                includeInternal: true,
                sidebarRecipient: currentForm.recipientRef,
              },
              signal,
            );
            if (signal.aborted) return;
            canKeepView = false;
            if (
              !sameAccount(checked.account) ||
              checked.account.state !== "bound"
            )
              return deny();
            if (
              checked.currentTask ||
              checked.currentBinding ||
              !checked.currentForm ||
              !sameForm(currentForm, checked.currentForm)
            ) {
              followup.clear();
              phase.value = "loading";
              return;
            }
            followup.receive(checked.currentForm, config);
          }
        } else followup.receive(currentForm, view.hostConfig);
        phase.value = "form";
        confirmSnapshot();
        return;
      }
      followup.clear();
      const first = view.currentTask;
      if (task.value && (!first || !sameView(task.value, first))) {
        clearWork();
        // Preserve the local template fields across a stage change while
        // checking the sidebar. No text or action is trusted during the check.
        task.value =
          first &&
          view.account.state === "bound" &&
          first.taskId === task.value.taskId &&
          first.executionId === task.value.executionId &&
          first.recipientRef === task.value.recipientRef &&
          first.recipientKind === task.value.recipientKind
            ? { ...first, step: "none", text: "" }
            : undefined;
      }
      if (
        view.account.state === "bound" &&
        first?.stage === "running" &&
        first.recipientKind === "external" &&
        view.hostConfig &&
        adapter.inspect
      ) {
        ready.value = false;
        if (!task.value) {
          task.value = { ...first, step: "none", text: "" };
          phase.value = "active";
        }
        const host = await adapter.inspect(
          view.hostConfig,
          signal,
          first.recipientRef,
        );
        if (signal.aborted) return;
        if (host === "sidebar") {
          view = await api.getWecomTaskExecution(
            {
              context,
              includeInternal: true,
              sidebarRecipient: first.recipientRef,
            },
            signal,
          );
          if (signal.aborted) return;
          if (!sameAccount(view.account)) return deny();
          // A sidebar observation only authorizes the exact view it inspected.
          if (
            view.currentTask?.step === "sidebar_draft" &&
            !sameView(first, view.currentTask)
          ) {
            task.value = undefined;
            clearWork();
            phase.value = "loading";
            return;
          }
        } else if (first.step === "sidebar_draft" || first.text) {
          // Do not expose another customer's draft even if a stale snapshot
          // supplied text before its host check completed.
          view = {
            ...view,
            currentTask: {
              ...first,
              step: "none",
              text: "",
              waitingReason: "wrong_host",
            },
          };
        }
      }
      if (
        view.currentBinding &&
        (view.currentTask || view.account.state !== "bound")
      )
        throw new Error("Contradictory current execution");
      binding.value = view.currentBinding;
      const current = view.account.state === "bound" ? view.currentTask : null;
      const previous = task.value;
      const sameAttempt = previous && current && sameView(previous, current);
      // Stem withdraws the one-use step as soon as it issues the launch.
      // Keep its callback or outcome when the same stage loses the button.
      const withdrawn =
        current?.step === "none" &&
        (operation || consumed.value === key(current));
      if (
        !sameAttempt ||
        (previous.step !== current.step && !withdrawn && !draftConfirmed.value)
      )
        clearWork();
      account.value = view.account;
      task.value = current ?? undefined;
      if (!current) {
        phase.value = binding.value
          ? "binding"
          : view.account.state === "bound"
            ? "idle"
            : "unbound";
        if (binding.value) confirmSnapshot();
        else forgetSnapshot();
        return;
      }
      phase.value = "active";
      ready.value = true;
      confirmSnapshot();
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiFailure && [401, 403, 410].includes(error.status))
        return deny();
      transientFailure = !(error instanceof ApiFailure) || !error.status || error.status === 429 || error.status >= 500;
      // A temporary transport failure conveys no change to the mounted view.
      // Sidebar fields still depend on the current chat, even on a failed read.
      if (canKeepView && transientFailure && keepSnapshot()) {
        if (!adapter.sidebar || binding.value || (!followup.form.value?.enabled && !task.value?.text))
          return;
        const matched = followup.form.value?.focusPages || await followup.sameSidebar(signal);
        if (signal.aborted || matched) return;
      }
      unavailable(incompatibleTemplateNotice(error));
    } finally {
      if (read === request) {
        read = undefined;
        if (!signal.aborted) failures = transientFailure ? Math.min(3, failures + 1) : 0;
        schedule();
      }
    }
  }

  async function perform(draft = false) {
    const current = task.value;
    if (
      !foreground ||
      stopped ||
      !ready.value ||
      busy.value ||
      !current ||
      (!draft && !action.value)
    )
      return;
    if (draft && (current.recipientKind !== "external" || draftConfirmed.value))
      return;
    if (!draft && action.value !== "open_chat") return;
    if (
      draft &&
      current.stage === "running" &&
      consumed.value === key(current)
    ) {
      message.value = "本轮许可已领取，不会重复填入。";
      return;
    }
    if (draft && action.value !== "sidebar_draft") {
      message.value = "尚未获得本轮填入许可，请等待任务更新。";
      return;
    }
    forgetSnapshot();
    clearTimeout(timer);
    read?.abort();
    read = undefined;
    const request = new AbortController();
    operation = request;
    busy.value = true;
    dispatched = false;
    message.value = "";
    const { signal } = request;
    try {
      const result = await executeTaskAnchor(
        api,
        context,
        current,
        signal,
        adapter.apply,
        () => {
          consumed.value = key(current);
        },
        () => {
          dispatched = true;
        },
      );
      if (!signal.aborted) {
        draftConfirmed.value = draft;
        message.value = result;
        ready.value = false;
        if (foreground) await refresh();
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiFailure && [401, 403, 410].includes(error.status))
        return deny();
      if(current.focusPages && error instanceof TaskSdkFailure && error.definite) {
        ready.value=false;
        consumed.value=undefined;
        message.value=error.message;
        return;
      }
      const detail =
        error instanceof TaskSdkFailure
          ? error.message
          : error instanceof ApiFailure && error.status === 409
            ? "本轮许可已被使用或任务阶段已变化。"
            : error instanceof ApiFailure && error.status >= 500
              ? "任务服务暂时不可用，请稍后刷新。"
              : draft && !dispatched
                ? "未能核实企微会话或取得填入许可，请刷新当前任务。"
                : "";
      message.value = dispatched
        ? detail + "本次操作结果待核实，请等待 Celt 核对。"
        : detail || "未能完成当前步骤，请刷新当前任务。";
      if (consumed.value !== key(current)) ready.value = false;
    } finally {
      if (operation === request) {
        operation = undefined;
        busy.value = false;
        dispatched = false;
        schedule();
      }
    }
  }
  async function navigate(componentId: string, fields: Map<string,string|boolean>) {
    const current = task.value;
    if (!current || busy.value || !current.focusToken) return;
    if (current.componentId===componentId) return perform(current.step==="sidebar_draft");
    if (!trigger(current,componentId)) return;
    busy.value = true;
    const request = new AbortController();
    operation = request;
    try {
      await advance(context,api.confirmComponentInteraction,current,componentId,fields,request.signal);
    } catch (error) {
      if (error instanceof ApiFailure && [401,403].includes(error.status)) return deny();
      if (!request.signal.aborted) message.value="无法切换页面，正在核对当前任务。";
    } finally {
      if (operation===request) {
        operation=undefined;
        busy.value=false;
        if (foreground && !stopped) void refresh();
      }
    }
  }
  function resume() {
    // A foreground transition can emit visibilitychange and focus together.
    if (read && !read.signal.aborted) return;
    return refresh();
  }
  function suspend() {
    forgetSnapshot();
    foreground = false;
    followup.paused.value = true;
    read?.abort();
    clearTimeout(timer);
    ready.value = false;
    // OpenChat can background this document before its success callback arrives.
    if (!dispatched && !draftConfirmed.value) clearWork();
  }
  function dispose() {
    stopped = true;
    followup.clear();
    suspend();
    clearWork();
    task.value = undefined;
    binding.value = undefined;
  }
  return {
    followup,
    account,
    binding,
    task,
    phase,
    action,
    busy,
    message,
    draftConfirmed,
    refresh,
    perform: () => perform(),
    fillDraft: () => perform(true),
    navigate,
    suspend,
    resume,
    dispose,
  };
}
