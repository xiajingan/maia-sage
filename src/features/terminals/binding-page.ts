import { computed, ref, shallowRef, watch } from "vue";
import type { IssueTerminalBindingOperationResponse } from "maia-mud-client";
import type { TerminalBindingApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";

const POLL_INTERVAL_MS = 3000;
const QR_WAIT_MS = 20_000;
const MAX_POLLS = 120;
const EXIT_CONFIRMATION_MS = 25_000;
const RESCAN_WAIT_MS = 30_000;
const EXIT_CHECK_RECOVERY = "终端须空闲且企微已退出，请核对终端后重试。";
type Operation = IssueTerminalBindingOperationResponse;

export function createBindingPage(
  api: TerminalBindingApi,
  session: ReturnType<typeof createSessionController>,
  terminalId: string,
) {
  const root = session.state.session;
  const lifetime = new AbortController();
  const operation = shallowRef<Operation>();
  const busy = ref(false);
  const qr = ref<string>();
  const qrStatus = ref<"waiting" | "expired" | "timedOut">("waiting");
  const message = ref("");
  const denied = ref(false);
  const pendingInstanceId = ref<string>();
  const rescanWaiting = ref(false);
  const exitOffer = shallowRef<{ instanceId: string; value: string; deadline: number }>();
  const exitInstanceId = computed(() => exitOffer.value?.instanceId);
  let poll: ReturnType<typeof setTimeout> | undefined;
  let qrExpiry: ReturnType<typeof setTimeout> | undefined;
  let qrWait: ReturnType<typeof setTimeout> | undefined;
  let qrOperationId: string | undefined;
  let qrDeadline: number | undefined;
  let remaining = MAX_POLLS;
  let exitExpiry: ReturnType<typeof setTimeout> | undefined;
  let rescanRetry: ReturnType<typeof setTimeout> | undefined;

  function cancelExit() {
    clearTimeout(exitExpiry);
    exitOffer.value = undefined;
  }

  function clear() {
    lifetime.abort();
    cancelExit();
    clearTimeout(rescanRetry);
    rescanWaiting.value = false;
    clearTimeout(poll);
    clearTimeout(qrExpiry);
    clearTimeout(qrWait);
    operation.value = undefined;
    qr.value = undefined;
    pendingInstanceId.value = undefined;
  }
  const stop = watch(() => session.state.session, clear, { flush: "sync" });

  async function checkExit(instanceId: string, signal: AbortSignal) {
    const check = api.checkTerminalBindingExit;
    if (!check) return;
    const deadline = Date.now() + EXIT_CONFIRMATION_MS;
    try {
      const reply = await session.withAccess(signal, (token) => check(token, terminalId, instanceId, signal));
      if (!reply?.confirmation || signal.aborted || Date.now() >= deadline) return;
      exitOffer.value = { instanceId, value: reply.confirmation, deadline };
      message.value = "";
      exitExpiry = setTimeout(() => {
        cancelExit();
        message.value = "退出确认已过期。请重新发起绑定。";
      }, deadline - Date.now());
    } catch {
      // A server without the preview route retains the original binding conflict.
    }
  }

  function schedule(op: Operation) {
    clearTimeout(qrExpiry);
    qr.value = undefined;
    if (qrOperationId !== op.operationId || op.phase !== "awaiting_member") {
      clearTimeout(qrWait);
      qrWait = undefined;
      qrDeadline = undefined;
      qrStatus.value = "waiting";
      qrOperationId = op.operationId;
    }
    if (op.phase !== "awaiting_member") return;
    const untilExpiry = Date.parse(op.expiresAt) - Date.now();
    const untilQrExpiry = op.loginQr
      ? Date.parse(op.loginQr.expiresAt) - Date.now()
      : 0;
    if (op.loginQr && untilQrExpiry > 0 && untilExpiry > 0) {
      clearTimeout(qrWait);
      qrWait = undefined;
      qrStatus.value = "waiting";
      qrDeadline = Math.min(Date.parse(op.loginQr.expiresAt), Date.parse(op.expiresAt));
      qr.value = op.loginQr.imageDataUrl;
      qrExpiry = setTimeout(
        () => {
          qr.value = undefined;
          qrStatus.value = "expired";
        },
        Math.min(untilQrExpiry, untilExpiry),
      );
    } else if (qrDeadline !== undefined && qrDeadline <= Date.now()) {
      qrStatus.value = "expired";
    } else if (qrDeadline === undefined && qrStatus.value === "waiting" && !qrWait) {
      qrWait = setTimeout(() => {
        qrStatus.value = "timedOut";
      }, QR_WAIT_MS);
    }
    if (remaining <= 0 || untilExpiry < 0) {
      message.value = "自动检查已暂停，请核对本轮绑定结果。";
      return;
    }
    remaining--;
    poll = setTimeout(
      () => void query(false),
      Math.min(untilExpiry, POLL_INTERVAL_MS),
    );
  }

  async function execute(
    request: (token: string, signal: AbortSignal) => Promise<Operation>,
    expected: { instanceId: string; operationId?: string; rescanUntil?: number },
  ) {
    const signal = lifetime.signal;
    if (busy.value || signal.aborted || !root || root !== session.state.session)
      return;
    clearTimeout(poll);
    busy.value = true;
    message.value = "";
    try {
      const result = await session.withAccess(signal, (token) =>
        request(token, signal),
      );
      if (signal.aborted || !result) return;
      if (
        result.terminalId !== terminalId ||
        result.instanceId !== expected.instanceId ||
        (expected.operationId && result.operationId !== expected.operationId) ||
        (result.phase === "completed" && !result.account)
      )
        throw new ApiFailure(0);
      operation.value = result;
      pendingInstanceId.value = undefined;
      schedule(result);
    } catch (error) {
      if (signal.aborted) return;
      clearTimeout(qrExpiry);
      qr.value = undefined;
      const status = error instanceof ApiFailure ? error.status : 0;
      if ([401, 403, 404].includes(status)) {
        operation.value = undefined;
        pendingInstanceId.value = undefined;
        denied.value = true;
        message.value = "当前无法访问此终端的绑定记录。";
      } else if (
        [400, 409, 410, 429].includes(status) &&
        !expected.operationId
      ) {
        pendingInstanceId.value = undefined;
        message.value =
          (error instanceof ApiFailure && error.recovery) ||
          "当前无法发起绑定。请核对终端已在线、空闲、具备绑定能力且没有绑定其他账号。";
        if (status === 409 && error instanceof ApiFailure && error.recovery === EXIT_CHECK_RECOVERY) {
          if (expected.rescanUntil !== undefined) keepWaitingForRescan(expected.instanceId, expected.rescanUntil);
          else await checkExit(expected.instanceId, signal);
        }
      } else {
        message.value = expected.operationId
          ? "结果待核实，请核对本轮绑定结果。"
          : "发起结果待核实，请核对原绑定请求。";
      }
    } finally {
      busy.value = false;
    }
  }

  function issue(instanceId: string, exitConfirmation?: string, rescanUntil?: number) {
    if (
      busy.value ||
      denied.value ||
      lifetime.signal.aborted ||
      (operation.value &&
        ["awaiting_member", "completed"].includes(operation.value.phase)) ||
      (pendingInstanceId.value && pendingInstanceId.value !== instanceId)
    )
      return;
    clearTimeout(rescanRetry);
    rescanWaiting.value = false;
    cancelExit();
    pendingInstanceId.value = instanceId;
    remaining = MAX_POLLS;
    return execute(
      (token, signal) =>
        api.issueTerminalBindingOperation(
          token,
          terminalId,
          instanceId,
          signal,
          exitConfirmation,
        ),
      { instanceId, rescanUntil },
    );
  }

  function keepWaitingForRescan(instanceId: string, deadline: number) {
    const left = deadline - Date.now();
    if (left <= 0) {
      message.value = "暂未确认终端退出。请在终端退出企业微信，再发起绑定。";
      return;
    }
    rescanWaiting.value = true;
    message.value = "正在等待终端退出企业微信并准备新的登录二维码…";
    rescanRetry = setTimeout(() => void issue(instanceId, undefined, deadline), Math.min(left, POLL_INTERVAL_MS));
  }

  async function rescan() {
    const op = operation.value;
    if (op?.phase !== "awaiting_member" || busy.value) return;
    await cancel();
    if (operation.value?.phase === "cancelled") await issue(op.instanceId, undefined, Date.now() + RESCAN_WAIT_MS);
  }

  function confirmExit() {
    const offer = exitOffer.value;
    if (!offer || busy.value) return;
    cancelExit();
    if (Date.now() >= offer.deadline) {
      message.value = "退出确认已过期。请重新发起绑定。";
      return;
    }
    return issue(offer.instanceId, offer.value);
  }

  function query(manual = true) {
    const op = operation.value;
    if (!op || busy.value) return;
    if (manual) remaining = MAX_POLLS;
    return execute(
      (token, signal) =>
        api.getTerminalBindingOperation(
          token,
          terminalId,
          op.operationId,
          signal,
        ),
      op,
    );
  }

  function cancel() {
    const op = operation.value;
    if (op?.phase !== "awaiting_member") return;
    return execute(
      (token, signal) =>
        api.cancelTerminalBindingOperation(
          token,
          terminalId,
          op.operationId,
          signal,
        ),
      op,
    );
  }

  function dispose() {
    clear();
    stop();
  }

  return {
    operation,
    busy,
    qr,
    qrStatus,
    message,
    denied,
    pendingInstanceId,
    rescanWaiting,
    exitInstanceId,
    confirmExit,
    cancelExit,
    issue,
    query,
    cancel,
    rescan,
    dispose,
  };
}
