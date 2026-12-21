import { ref, shallowRef, watch } from "vue";
import type { IssueTerminalBindingOperationResponse } from "maia-mud-client";
import type { TerminalBindingApi, TerminalRelogin } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";

const POLL_INTERVAL_MS = 3000;
const QR_WAIT_MS = 20_000;
const MAX_POLLS = 120;
const RESCAN_WAIT_MS = 30_000;
export const exitBeforeRelogin = "原账号绑定保留。请在终端核对企微登录状态，回到登录窗口后再点「重新登录企微」。";
export const exitBeforeBinding = "目标终端的企微已登录，尚未进入待扫码状态。请回到终端列表，先退出企微，再点击「绑定企微账号」。";
const EXIT_CHECK_RECOVERY = "终端须空闲且企微已退出，请核对终端后重试。";
type Operation = IssueTerminalBindingOperationResponse;

export function awaitingReceipt(op: Operation) {
  return op.phase !== "awaiting_member" && Object.values(op.actionResults ?? {}).some(
    (state) => state === "running" || state === "pending_receipt",
  );
}

export function createBindingPage(
  api: TerminalBindingApi,
  session: ReturnType<typeof createSessionController>,
  terminalId: string,
  relogin?: TerminalRelogin,
  bindingBlock?: () => string | undefined,
) {
  const root = session.state.session;
  const activity = relogin ? "重新登录" : "绑定";
  const lifetime = new AbortController();
  const operation = shallowRef<Operation>();
  const busy = ref(false);
  const qr = ref<string>();
  const qrStatus = ref<"waiting" | "expired" | "timedOut">("waiting");
  const message = ref("");
  const denied = ref(false);
  const pendingInstanceId = ref<string>();
  const requestedExistingVerification = ref(relogin?.verifyExisting === true);
  const rescanWaiting = ref(false);
  let poll: ReturnType<typeof setTimeout> | undefined;
  let qrExpiry: ReturnType<typeof setTimeout> | undefined;
  let qrWait: ReturnType<typeof setTimeout> | undefined;
  let qrOperationId: string | undefined;
  let qrDeadline: number | undefined;
  let remaining = MAX_POLLS;
  let rescanRetry: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    lifetime.abort();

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
    const untilExpiry = Date.parse(op.expiresAt) - Date.now();
    if (op.phase !== "awaiting_member") {
      // A business decision can arrive before the terminal's final receipt.
      if (!awaitingReceipt(op)) return;
      if (remaining <= 0 || untilExpiry <= 0) {
        message.value = "未收齐执行回执，自动核对已停止。请查看动作执行记录。";
        return;
      }
      remaining--;
      poll = setTimeout(() => {
        if (Date.parse(op.expiresAt) <= Date.now()) schedule(op);
        else void query(false);
      }, Math.min(untilExpiry, POLL_INTERVAL_MS));
      return;
    }
    const untilQrExpiry = op.loginQr
      ? Date.parse(op.loginQr.expiresAt) - Date.now()
      : 0;
    if (!op.verifyExisting && op.loginQr && untilQrExpiry > 0 && untilExpiry > 0) {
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
    } else if (!op.verifyExisting && !op.preparation && qrDeadline === undefined && qrStatus.value === "waiting" && !qrWait) {
      qrWait = setTimeout(() => {
        qrStatus.value = "timedOut";
      }, QR_WAIT_MS);
    }
    if (remaining <= 0 || untilExpiry < 0) {
      message.value = `自动检查已暂停，请核对本轮${activity}结果。`;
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
    expected: { instanceId: string; operationId?: string; rescanUntil?: number; verifyExisting?: boolean },
  ) {
    const signal = lifetime.signal;
    if (busy.value || signal.aborted || !root || root !== session.state.session)
      return;
    clearTimeout(poll);
    busy.value = true;
    message.value = "";
    try {
      const result = await session.withAccess(signal, async (token) => {
        if (!expected.operationId && !relogin) {
          const blocked = bindingBlock?.();
          if (blocked) {
            pendingInstanceId.value = undefined;
            message.value = blocked;
            return;
          }
        }
        return request(token, signal);
      });
      if (signal.aborted || !result) return;
      if (
        result.terminalId !== terminalId ||
        result.instanceId !== expected.instanceId ||
        Boolean(result.relogin) !== Boolean(relogin) ||
        (result.verifyExisting === true) !== Boolean(expected.verifyExisting) ||
        (expected.operationId && result.operationId !== expected.operationId) ||
        (result.phase === "completed" && (!result.account || (relogin && result.account.accountId !== relogin.accountId)))
      )
        throw new ApiFailure(0);
      const previous = operation.value;
      if (previous?.operationId === result.operationId && previous.phase !== "awaiting_member") {
        if (previous.phase !== result.phase || previous.account?.accountId !== result.account?.accountId)
          throw new ApiFailure(0);
        // A temporary gap in Stem must not erase either phase or stop reconciliation.
        if (previous.actionResults && (["login", "execute"] as const).some(
          (phase) => previous.actionResults?.[phase] && !result.actionResults?.[phase],
        )) {
          message.value = "暂未收到完整的动作回执，本轮业务结果不变。";
          schedule(previous);
          return;
        }
      }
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
          (relogin ? "当前无法发起重新登录。请核对终端状态和原账号绑定。"
            : "当前无法发起绑定。请核对终端已在线、空闲、具备绑定能力且没有绑定其他账号。");
        if (status === 409 && error instanceof ApiFailure && error.recovery === EXIT_CHECK_RECOVERY) {
          if (expected.rescanUntil !== undefined) keepWaitingForRescan(expected.instanceId, expected.rescanUntil);
          else message.value = relogin ? exitBeforeRelogin : exitBeforeBinding;
        }
      } else if (operation.value && operation.value.phase !== "awaiting_member" &&
                 operation.value.operationId === expected.operationId) {
        message.value = "暂时无法刷新动作回执，本轮业务结果不变。";
        schedule(operation.value);
      } else {
        message.value = expected.operationId
          ? `结果待核实，请核对本轮${activity}结果。`
          : `发起结果待核实，请核对原${activity}请求。`;
        const current = operation.value;
        if (current?.operationId === expected.operationId && current?.phase === "awaiting_member" &&
            current.preparation && remaining > 0 && Date.parse(current.expiresAt) > Date.now()) {
          remaining--;
          poll = setTimeout(() => void query(false), POLL_INTERVAL_MS);
        }
      }
    } finally {
      busy.value = false;
    }
  }

  function issue(instanceId: string, rescanUntil?: number, verifyExisting = requestedExistingVerification.value) {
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

    pendingInstanceId.value = instanceId;
    requestedExistingVerification.value = verifyExisting;
    remaining = MAX_POLLS;
    return execute(
      (token, signal) =>
        api.issueTerminalBindingOperation(
          token,
          terminalId,
          instanceId,
          signal,
          undefined,
          relogin && { accountId: relogin.accountId, bindingVersion: relogin.bindingVersion,
            ...(verifyExisting && { verifyExisting: true }) },
        ),
      { instanceId, rescanUntil, verifyExisting },
    );
  }

  function keepWaitingForRescan(instanceId: string, deadline: number) {
    const left = deadline - Date.now();
    if (left <= 0) {
      message.value = "目标终端尚未进入待扫码状态，请稍后重新发起绑定。";
      return;
    }
    rescanWaiting.value = true;
    message.value = "正在等待终端退出企业微信并准备新的登录二维码…";
    rescanRetry = setTimeout(() => void issue(instanceId, deadline), Math.min(left, POLL_INTERVAL_MS));
  }

  async function rescan() {
    const op = operation.value;
    if (op?.phase !== "awaiting_member" || op.verifyExisting || op.preparation || busy.value) return;
    await cancel();
    if (operation.value?.phase === "cancelled") await issue(op.instanceId, Date.now() + RESCAN_WAIT_MS);
  }

  function query(manual = true) {
    const op = operation.value;
    if (!op || busy.value) return;
    if (manual) remaining = MAX_POLLS;
    return resume(op.instanceId, op.operationId, op.verifyExisting);
  }

  function resume(instanceId: string, operationId: string, verifyExisting?: true) {
    requestedExistingVerification.value = verifyExisting === true;
    return execute(
      (token, signal) =>
        api.getTerminalBindingOperation(
          token,
          terminalId,
          operationId,
          signal,
        ),
      { instanceId, operationId, verifyExisting },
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
    requestedExistingVerification,
    rescanWaiting,
    issue,
    query,
    resume,
    cancel,
    rescan,
    dispose,
  };
}
