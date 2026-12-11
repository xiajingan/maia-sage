import { computed, ref, shallowRef } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import { TaskSdkFailure, type TaskHost } from "./task-host";

type Api = Pick<TaskExecutionApi, "getWecomTaskExecution" | "launchWecomTaskStep" | "confirmWecomTaskStep">;
type View = Awaited<ReturnType<Api["getWecomTaskExecution"]>>;
type Task = NonNullable<View["currentTask"]>;
type Config = NonNullable<View["hostConfig"]>;
type Step = Parameters<Api["launchWecomTaskStep"]>[0]["step"];
type Launch = Awaited<ReturnType<Api["launchWecomTaskStep"]>>["launch"];
type Host = {
  inspect(config: Config, signal: AbortSignal, recipient: string): Promise<TaskHost>;
  apply(launch: Launch, signal: AbortSignal, step: Step, text: string, dispatch: () => void): Promise<void>;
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
        current.type !== "fixed_test_send" || current.actionType !== "wecom.send_message" || consumed.value === key(current)) return undefined;
    if (current.step === "open_chat" && current.stage === "preparing" && host.value === "workbench") return current.step;
    if (current.actionVersion === 2 && current.step === "sidebar_draft" && current.stage === "running" && host.value === "sidebar") return current.step;
    return undefined;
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
      timer = setTimeout(() => void refresh(false), 4000);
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
  async function refresh(force = true) {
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
        context, ...(include && { includeHostConfig: true }),
      }, signal);
      let view = await query(sign);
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
        previous.recipientRef === current.recipientRef && previous.text === current.text;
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
      if (current.type !== "fixed_test_send" || current.actionType !== "wecom.send_message") return;
      if (!config || config.execution !== current.executionId || config.value.expiresAt <= Date.now()) {
        inspection?.abort();
        inspection = undefined;
        host.value = "other";
        hostIssue.value = "暂未取得当前页面的企微应用签名。";
        return;
      }
      if (current.step === "none" || inspection) return;
      const checking = new AbortController();
      inspection = checking;
      read = undefined;
      schedule();
      try {
        const detected = await adapter.inspect(config.value, checking.signal, current.recipientRef);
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

  async function perform() {
    const current = task.value;
    const step = action.value;
    if (!foreground || stopped || !current || !step) return;
    read?.abort();
    const input = { context, taskId: current.taskId, executionId: current.executionId, step };
    const request = new AbortController();
    operation = request;
    busy.value = true;
    dispatched = false;
    message.value = "";
    const { signal } = request;
    try {
      const { launch } = await api.launchWecomTaskStep(input, signal);
      signal.throwIfAborted();
      if (launch.recipientRef !== current.recipientRef) throw new Error("目标已变更");
      await adapter.apply(launch, signal, step, current.text, () => {
        signal.throwIfAborted();
        dispatched = true;
        consumed.value = key(current);
      });
      signal.throwIfAborted();
      await api.confirmWecomTaskStep({ ...input, handoffReceipt: launch.handoffReceipt }, signal);
      if (!signal.aborted) message.value = step === "open_chat" ? "已打开任务会话。" : "已提交填入，等待 Celt 核对草稿。";
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) return deny();
      const detail = error instanceof TaskSdkFailure ? error.message : "";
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
  return { account, task, phase, host, hostIssue, action, busy, message, refresh, perform, suspend, dispose };
}
