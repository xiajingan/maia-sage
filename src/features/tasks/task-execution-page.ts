import { computed, ref, shallowRef } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import { TaskSdkFailure } from "./task-host";
import { executeTaskAnchor, resolveAnchor, type ApplyAnchor, type TaskHost } from "./task-anchors";

type Api = Pick<TaskExecutionApi, "getWecomTaskExecution" | "launchWecomTaskStep" | "confirmWecomTaskStep">;
type View = Awaited<ReturnType<Api["getWecomTaskExecution"]>>;
type Task = NonNullable<View["currentTask"]>;
type Config = NonNullable<View["hostConfig"]>;
type Host = {
  inspect(config: Config, signal: AbortSignal, recipient: string, kind: Task["recipientKind"]): Promise<TaskHost>;
  apply: ApplyAnchor;
};

export function createTaskExecutionPage(api: Api, context: string, identity: View["account"], adapter: Host) {
  const account = shallowRef<View["account"]>(identity);
  const task = shallowRef<Task>();
  const phase = ref<"loading" | "idle" | "active" | "unavailable" | "unauthorized" | "unbound">("loading");
  const host = ref<TaskHost>("other");
  const hostIssue = ref("");
  const message = ref("");
  const busy = ref(false);
  const consumed = ref<string>();
  const action = computed(() => {
    const current = task.value;
    if (phase.value !== "active" || busy.value || !current ||
        consumed.value === key(current)) return undefined;
    return resolveAnchor(current, host.value);
  });
  let read: AbortController | undefined;
  let inspection: AbortController | undefined;
  let operation: AbortController | undefined;
  let dispatched = false;
  let config: { execution: string; value: Config } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let foreground = true;
  function key(current: Task) { return `${current.taskId}/${current.executionId}/${current.step}`; }

  function schedule() {
    clearTimeout(timer);
    if (foreground && !stopped && phase.value !== "unauthorized")
      timer = setTimeout(() => void refresh(false), task.value?.step === "none" && !busy.value ? 1000 : 4000);
  }
  function clearWork() {
    inspection?.abort();
    inspection = undefined;
    operation?.abort();
    operation = undefined;
    dispatched = false;
    busy.value = false;
    host.value = "other";
    hostIssue.value = "";
    message.value = "";
  }
  function deny() {
    clearWork();
    task.value = undefined;
    config = undefined;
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
    if (force) {
      host.value = "other";
      if (!dispatched) clearWork();
    }
    try {
      const sign = force || !config || config.value.expiresAt <= Date.now();
      const query = (include: boolean) => api.getWecomTaskExecution({
        context, includeInternal: true, ...(include && { includeHostConfig: true }),
      }, signal);
      let view = initial ?? await query(sign);
      if (signal.aborted) return;
      // The OAuth identity remains the boundary of this document, even after a binding change.
      const sameAccount = (next: View["account"]) => next.state !== "bound" ||
        (identity.state === "bound" && next.accountId === identity.accountId && next.memberId === identity.memberId);
      if (!sameAccount(view.account)) return deny();
      if (!sign && view.currentTask && config?.execution !== view.currentTask.executionId) {
        clearWork();
        task.value = undefined;
        view = await query(true);
        if (signal.aborted) return;
        if (!sameAccount(view.account)) return deny();
      }
      const current = view.account.state === "bound" ? view.currentTask : null;
      const previous = task.value;
      const sameAttempt = previous && current && previous.taskId === current.taskId &&
        previous.executionId === current.executionId && previous.stage === current.stage &&
        previous.actionType === current.actionType && previous.actionVersion === current.actionVersion &&
        previous.recipientKind === current.recipientKind && previous.recipientRef === current.recipientRef && previous.text === current.text;
      // Mud withdraws the one-use step as soon as it issues the launch.
      // Its in-flight callback can still confirm this exact attempt.
      if (!sameAttempt || (previous.step !== current.step && !(operation && current.step === "none"))) clearWork();
      account.value = view.account;
      task.value = current ?? undefined;
      if (!current) {
        config = undefined;
        phase.value = view.account.state === "bound" ? "idle" : "unbound";
        return;
      }
      phase.value = "active";
      if (sign || view.hostConfig || config?.execution !== current.executionId)
        config = view.hostConfig ? { execution: current.executionId, value: view.hostConfig } : undefined;
      if (busy.value) return;
      if (current.recipientKind === "internal" && current.step === "sidebar_draft") {
        host.value = "member_unverified";
        return;
      }
      const anchor = resolveAnchor(current);
      if (!anchor) return;
      if (anchor === "open_chat") {
        // The execution-specific link is the authority for opening a chat.
        // Only filling a draft requires reading the current conversation.
        hostIssue.value = "";
        host.value = "workbench";
        return;
      }
      if (!config || config.execution !== current.executionId || config.value.expiresAt <= Date.now()) {
        inspection?.abort();
        inspection = undefined;
        host.value = "other";
        hostIssue.value = "暂未取得当前页面的企微应用签名。";
        return;
      }
      if (inspection) return;
      const checking = new AbortController();
      inspection = checking;
      read = undefined;
      schedule();
      try {
        const detected = await adapter.inspect(config.value, checking.signal, current.recipientRef, current.recipientKind);
        if (!checking.signal.aborted) {
          host.value = detected;
          hostIssue.value = "";
        }
      } catch (error) {
        if (!checking.signal.aborted) {
          host.value = "other";
          hostIssue.value = error instanceof TaskSdkFailure ? error.message : "暂时无法加载企微 JSSDK。";
        }
      } finally {
        if (inspection === checking) inspection = undefined;
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) return deny();
      clearWork();
      task.value = undefined;
      config = undefined;
      phase.value = "unavailable";
    } finally {
      if (read === request) {
        read = undefined;
        schedule();
      }
    }
  }

  async function perform(draft = false) {
    let current = task.value;
    if (!foreground || stopped || busy.value || !current || (!draft && !action.value)) return;
    if (draft && current.recipientKind !== "external") return;
    if (!draft && action.value !== "open_chat") return;
    if (consumed.value === key(current)) {
      message.value = "本轮已调用企微，请等待 Celt 核对，不会重复填入。";
      return;
    }
    // The launch endpoint checks the live execution and binding. Reuse a
    // settled page only for this task, never as proof of the current chat.
    const reuse = draft && action.value === "sidebar_draft" && !read && !inspection;
    read?.abort();
    inspection?.abort();
    inspection = undefined;
    const request = new AbortController();
    operation = request;
    busy.value = true;
    dispatched = false;
    message.value = "";
    const { signal } = request;
    try {
      if (draft) {
        const cached = config?.execution === current.executionId && config.value.expiresAt > Date.now()
          ? config.value : undefined;
        const view = reuse && cached ? { account: account.value, currentTask: current, hostConfig: cached }
          : await api.getWecomTaskExecution({
            context, includeInternal: true, ...(!cached && { includeHostConfig: true }),
          }, signal);
        if (signal.aborted) return;
        if (identity.state !== "bound" || view.account.state !== "bound" ||
            view.account.accountId !== identity.accountId || view.account.memberId !== identity.memberId) return deny();
        const next = view.currentTask;
        if (!next || next.taskId !== current.taskId || next.executionId !== current.executionId ||
            next.recipientKind !== current.recipientKind || next.recipientRef !== current.recipientRef ||
            next.text !== current.text || next.actionType !== current.actionType || next.actionVersion !== current.actionVersion)
          throw new TaskSdkFailure("任务已结束或发生变化，请刷新当前任务。");
        if (next.stage !== "running")
          throw new TaskSdkFailure("尚未获得本轮填入许可，请等待会话打开。");
        const signed = view.hostConfig ?? cached;
        if (!signed || signed.expiresAt <= Date.now())
          throw new TaskSdkFailure("暂未取得当前页面的企微应用签名。");
        const found = await adapter.inspect(signed, signal, next.recipientRef, next.recipientKind);
        if (signal.aborted) return;
        if (found !== "sidebar") throw new TaskSdkFailure(found === "different_chat"
          ? "当前单聊与任务客户不一致。" : "请从任务客户的单聊侧边栏打开当前任务。");
        if (resolveAnchor(next, found) !== "sidebar_draft")
          throw new TaskSdkFailure("尚未获得本轮填入许可，请等待 Celt 核对会话。");
        current = next;
        task.value = next;
        host.value = found;
        config = { execution: next.executionId, value: signed };
      }
      const attempt = key(current);
      if (consumed.value === attempt) throw new TaskSdkFailure("本轮已调用企微，不会重复填入。");
      const result = await executeTaskAnchor(api, context, current, host.value, signal, adapter.apply, () => {
        dispatched = true;
        consumed.value = attempt;
      });
      if (!signal.aborted) message.value = result;
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) return deny();
      const detail = error instanceof TaskSdkFailure ? error.message
        : error instanceof ApiFailure && error.status === 409 ? "本轮许可已被使用或任务阶段已变化。"
        : error instanceof ApiFailure && error.status >= 500 ? "任务服务暂时不可用，请稍后刷新。"
        : draft && !dispatched ? "未能核实企微会话或取得填入许可，请刷新当前任务。" : "";
      message.value = dispatched ? detail + "本次操作结果待核实，请等待 Celt 核对。"
        : detail || "未能完成当前步骤，请刷新当前任务。";
      host.value = "other";
    } finally {
      if (operation === request) {
        operation = undefined;
        busy.value = false;
        dispatched = false;
        schedule();
      }
    }
  }
  function suspend() {
    foreground = false;
    read?.abort();
    clearTimeout(timer);
    host.value = "other";
    // OpenChat can background this document before its success callback arrives.
    if (!dispatched) clearWork();
  }
  function dispose() {
    stopped = true;
    suspend();
    clearWork();
    task.value = undefined;
    config = undefined;
  }
  return { account, task, phase, host, hostIssue, action, busy, message, refresh, perform: () => perform(), fillDraft: () => perform(true), suspend, dispose };
}
