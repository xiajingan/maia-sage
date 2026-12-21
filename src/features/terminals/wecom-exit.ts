import { computed, reactive, shallowRef } from "vue";
import { Type, type Static } from "typebox";
import { Check } from "typebox/value";
import type { GetTerminalResponse } from "maia-mud-client";
import { freshLoginAfter } from "../../api/terminal-observation";
import { ApiFailure } from "../../auth/session";
import type { WecomExitIntent, WecomExitOperation } from "../../api/mud";

type CreateInput = WecomExitIntent & { requestId: string };
type Result = Promise<WecomExitOperation | undefined>;
export type ExitDelivery = { recovering: boolean; sent: () => void };
export type WecomExitRequests = {
  create: (terminalId: string, input: CreateInput, signal: AbortSignal, delivery: ExitDelivery) => Result;
  get: (terminalId: string, operationId: string, signal: AbortSignal) => Result;
  confirm: (terminalId: string, operationId: string, digest: string, signal: AbortSignal) => Result;
  cancel: (terminalId: string, operationId: string, signal: AbortSignal) => Result;
};

const id = Type.String({ pattern: "^[1-9]\\d{0,18}$" });
const requestId = Type.String({ pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" });
const pendingSchema = Type.Array(Type.Object({
  terminalId: id,
  operationId: Type.Optional(id),
  completedAt: Type.Optional(Type.Integer({ minimum: 1 })),
  unknownAcknowledgedAt: Type.Optional(Type.Integer({ minimum: 1 })),
  input: Type.Union([
    Type.Object({ mode: Type.Literal("exit"), requestId }, { additionalProperties: false }),
    Type.Object({ mode: Type.Literal("unbind_and_exit"), requestId, accountId: id, bindingVersion: Type.Integer({ minimum: 1 }) }, { additionalProperties: false }),
    Type.Object({ mode: Type.Literal("relogin_cleanup"), requestId, reloginOperationId: id }, { additionalProperties: false }),
  ]),
}, { additionalProperties: false }));
type PendingExit = Static<typeof pendingSchema>[number];

type ExitRecord = PendingExit & {
  name: string;
  operation?: WecomExitOperation;
  busy?: boolean;
  issue?: { message: string; requestId?: string };
  rejected?: boolean;
  closeRequested?: boolean;
  confirmSent?: boolean;
};

const POLL_MS = 2_000;
const deviceRejections = new Set([
  "这台设备已在其他工作空间绑定企微账号，请在原工作空间处理。",
  "终端尚未同步设备身份，请等待 Celt 在线同步后重试。",
]);

function finished(record: ExitRecord) {
  return record.rejected || (record.operation &&
    ["completed", "failed", "cancelled"].includes(record.operation.phase));
}

export function createWecomExitPage(
  requests: WecomExitRequests | undefined,
  changed: () => void,
  storageKey?: () => string | undefined,
) {
  const cancelled = reactive(new Set<string>());
  const records = reactive(new Map<string, ExitRecord>());
  const pending = shallowRef<PendingExit[]>([]);
  const activeId = shallowRef<string>();
  const active = computed(() => activeId.value ? records.get(activeId.value) : undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lifetime = new AbortController();

  function restore() {
    const key = storageKey?.();
    if (!key) return;
    try {
      const saved: unknown = JSON.parse(globalThis.sessionStorage.getItem(key) ?? "null");
      if (Check(pendingSchema, saved)) pending.value = saved;
    } catch { /* Session storage may be disabled. */ }
  }

  function waitSince(item: PendingExit) {
    return item.completedAt ?? item.unknownAcknowledgedAt;
  }

  function remember(record: PendingExit, remove = false) {
    const { terminalId, operationId, input, completedAt, unknownAcknowledgedAt } = record;
    const remaining = pending.value.filter((item) => item.terminalId !== terminalId);
    pending.value = remove ? remaining : [...remaining, { terminalId, operationId, input, completedAt, unknownAcknowledgedAt }];
    const key = storageKey?.();
    if (!key) return;
    try {
      if (pending.value.length) globalThis.sessionStorage.setItem(key, JSON.stringify(pending.value));
      else globalThis.sessionStorage.removeItem(key);
    } catch { /* Preserve correlation in memory for this visit. */ }
  }

  function hideEvidence(record: ExitRecord) {
    if (record.operation?.evidence) record.operation = { ...record.operation, evidence: undefined };
  }

  function manageClosed(record: ExitRecord): void {
    if (record.busy) return;
    if (finished(record) && active.value !== record) {
      records.delete(record.terminalId);
      if (!record.completedAt) remember(record, true);
    } else if (record.closeRequested) {
      record.closeRequested = false;
      if (!record.confirmSent) void run(record, "cancel");
      if (!record.busy) schedule(record);
    }
  }

  function schedule(record: ExitRecord) {
    if (active.value !== record || record.issue || finished(record)) return;
    const operation = record.operation;
    if (operation?.phase === "unknown") return;
    const expiry = operation?.phase === "awaiting_confirmation" ? Date.parse(operation.expiresAt) : Infinity;
    timer = setTimeout(() => {
      if (expiry <= Date.now()) hideEvidence(record);
      void check();
    }, expiry > Date.now() ? Math.min(POLL_MS, expiry - Date.now()) : POLL_MS);
  }

  async function run(record: ExitRecord, kind: "create" | "get" | "confirm" | "cancel") {
    if (!requests || record.busy || finished(record)) return;
    const operation = record.operation;
    const operationId = record.operationId;
    const digest = operation?.evidence?.digest;
    if (kind === "confirm" && (!digest || !operation || operation.phase !== "awaiting_confirmation" ||
      Date.parse(operation.expiresAt) <= Date.now() || record.issue)) return;
    if (kind === "cancel" && (!operation || !["preparing", "awaiting_confirmation"].includes(operation.phase))) return;
    if (kind !== "create" && !operationId) return;

    clearTimeout(timer);
    record.busy = true;
    if (kind === "confirm") record.confirmSent = true;
    const signal = lifetime.signal;
    let sent = pending.value.some((item) => item.input.requestId === record.input.requestId);
    try {
      const updated = !operationId ? await requests.create(record.terminalId, record.input, signal, {
        recovering: sent,
        sent: () => {
          if (sent || signal.aborted) return;
          sent = true;
          remember(record);
        },
      })
        : kind === "confirm" && digest ? await requests.confirm(record.terminalId, operationId, digest, signal)
        : kind === "cancel" ? await requests.cancel(record.terminalId, operationId, signal)
        : await requests.get(record.terminalId, operationId, signal);
      if (signal.aborted) return;
      if (!updated || updated.terminalId !== record.terminalId || updated.mode !== record.input.mode ||
        (updated.mode === "relogin_cleanup" && updated.unbound) ||
        (operationId && updated.operationId !== operationId) || !Number.isFinite(Date.parse(updated.expiresAt))) {
        throw new ApiFailure(0);
      }
      record.issue = undefined;
      record.operation = updated;
      if (updated.mode === "exit" && updated.phase === "cancelled") cancelled.add(record.terminalId);
      if (updated.mode === "exit" && updated.phase === "completed") record.completedAt = Date.now();
      if (!operationId || record.completedAt) {
        record.operationId = updated.operationId;
        remember(record);
      }
      if (active.value !== record || updated.phase !== "awaiting_confirmation" || Date.parse(updated.expiresAt) <= Date.now()) {
        hideEvidence(record);
      }
      if (updated.unbound !== Boolean(operation?.unbound) ||
        (finished(record) && operation?.phase !== updated.phase)) changed();
    } catch (error) {
      if (signal.aborted) return;
      hideEvidence(record);
      const failure = error instanceof ApiFailure ? error : undefined;
      const notSent = kind === "create" && !sent;
      const missing = kind === "get" && failure?.status === 404;
      const rejected = kind === "create" && [400, 403, 404, 409].includes(failure?.status ?? 0);
      const deviceRejection = failure?.status === 409 && failure.recovery && deviceRejections.has(failure.recovery)
        ? failure.recovery : undefined;
      record.rejected = notSent || missing || rejected || Boolean(deviceRejection);
      if (record.rejected) remember(record, true);
      record.issue = {
        message: notSent ? "未发起退出请求，请重新核对终端登录、绑定状态和管理权限。"
          : missing ? "原操作已无法查看，请核对当前终端的登录和绑定状态。"
          : deviceRejection ? deviceRejection
          : rejected ? failure?.recovery ?? "暂时无法发起企微退出，请核对终端状态和管理权限。"
          : "暂时无法确认退出操作的状态，请查询原操作。",
        requestId: failure?.requestId,
      };
      if (missing) changed();
    } finally {
      if (!signal.aborted) {
        record.busy = false;
        if (record.closeRequested || active.value !== record) manageClosed(record);
        else schedule(record);
      }
    }
  }

  function check() {
    const record = active.value;
    if (record) return run(record, record.operationId ? "get" : "create");
  }

  function open(terminalId: string, name: string, intent?: WecomExitIntent) {
    if (!requests || active.value) return;
    if (!records.has(terminalId)) {
      const saved = pending.value.find((item) => item.terminalId === terminalId);
      if (saved && waitSince(saved)) return;
      const input = saved?.input ?? (intent && { ...intent, requestId: globalThis.crypto.randomUUID() });
      if (!input) return;
      const record = { terminalId, name, input, operationId: saved?.operationId };
      records.set(terminalId, record);
    }
    cancelled.delete(terminalId);
    activeId.value = terminalId;
    void check();
  }

  function close(acknowledgeUnknown = false) {
    const record = active.value;
    clearTimeout(timer);
    if (!record) return;
    hideEvidence(record);
    activeId.value = undefined;
    if (acknowledgeUnknown && !record.busy && !record.issue && record.input.mode === "exit" &&
        record.operation?.phase === "unknown") {
      records.delete(record.terminalId);
      remember({ ...record, unknownAcknowledgedAt: Date.now() });
      changed();
      return;
    }
    record.closeRequested = true;
    manageClosed(record);
  }

  function clear() {
    clearTimeout(timer);
    activeId.value = undefined;
    lifetime.abort();
    lifetime = new AbortController();
    records.clear();
    cancelled.clear();
    pending.value = [];
  }

  function observe(terminalId: string, login: GetTerminalResponse["wecomLogin"]) {
    const saved = pending.value.find((item) => item.terminalId === terminalId);
    if (login?.state === "signed_out") cancelled.delete(terminalId);
    if (!saved) return;
    const after = waitSince(saved);
    if (after && login && login.state !== "unknown" && freshLoginAfter(login, after)) {
      remember(saved, true);
    }
  }

  return {
    active, open, close, clear, restore, check, observe,
    wasCancelled: (id: string) => cancelled.has(id),
    waitingUnknown: (id: string) => pending.value.some((item) => item.terminalId === id && item.unknownAcknowledgedAt),
    waiting: (id: string) => pending.value.some((item) => item.terminalId === id && waitSince(item)),
    has: (id: string) => records.has(id) || pending.value.some((item) => item.terminalId === id && !waitSince(item)),
    confirm: (digest: string) => active.value?.operation?.evidence?.digest === digest && run(active.value, "confirm"),
  };
}
