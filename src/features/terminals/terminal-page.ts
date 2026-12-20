import { ref, shallowReactive, shallowRef } from "vue";
import type {
  ChangeTerminalAccessData,
  ChangeTerminalAccessResponse,
  GetTerminalResponse,
  ListTerminalsResponse,
} from "maia-mud-client";
import { ApiFailure, TerminalInstallerExpired, type createSessionController } from "../../auth/session";

const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 60;
const MAX_ENROLLMENT_LIFETIME_MS = 600_000;
const ENROLLMENT_PROPAGATION_MS = 30_000;

type Terminal = ListTerminalsResponse["items"][number];
type AccessInput = ChangeTerminalAccessData["body"];
export type UnbindInput = { accountId: string; bindingVersion: number };
type AccessRequests = {
  get(terminalId: string, signal: AbortSignal): Promise<GetTerminalResponse | undefined>;
  change(
    terminalId: string, input: AccessInput, signal: AbortSignal,
  ): Promise<ChangeTerminalAccessResponse | undefined>;
};
type UnbindRequests = {
  get: AccessRequests["get"];
  submit(id: string, input: UnbindInput, signal: AbortSignal): Promise<true | undefined>;
};
type Recheck = "unknown" | "conflict" | "denied";
type AccessNotice = {
  phase: "submitting" | "checking" | "unverified" | "failed" | "checked" | "updated";
  reason?: Recheck;
  requestId?: string;
};

function matchesBinding(binding: Terminal["binding"], input: UnbindInput) {
  return binding?.state === "bound" && binding.accountId === input.accountId &&
    binding.bindingVersion === input.bindingVersion;
}

export function createTerminalPage(
  api: Pick<
    ReturnType<typeof createSessionController>,
    "downloadTerminalInstaller" | "listTerminals"
  >,
  access?: AccessRequests,
  unbind?: UnbindRequests,
) {
  const lifetime = new AbortController();
  const result = shallowRef<ListTerminalsResponse>();
  const loading = ref(false);
  const refreshing = ref(false);
  const listError = shallowRef<{ requestId?: string }>();
  const cursor = ref<string>();
  const pollingPaused = ref(false);
  let poll: ReturnType<typeof setTimeout> | undefined;
  let remaining = MAX_POLLS;
  let enrollmentDeadline = 0;
  let enrollmentReads = 0;
  let listRevision = 0;
  let changeRefreshQueued = false;
  const accessNotices = shallowReactive(new Map<string, AccessNotice>());
  const accessRequests = shallowReactive(new Map<string, AbortController>());
  const inaccessible = shallowRef<{ requestId?: string }>();
  const bindingNotices = shallowReactive(new Map<string, {
    message: string; unverified?: boolean; requestId?: string;
  }>());
  const bindingRequests = shallowReactive(new Map<string, AbortController>());

  function schedule() {
    if (lifetime.signal.aborted) return;
    const windowLeft = enrollmentDeadline - Date.now();
    if (windowLeft > 0 && enrollmentReads > 0) {
      enrollmentReads--;
      poll = setTimeout(
        () => void read(),
        Math.min(POLL_INTERVAL_MS, windowLeft),
      );
    } else if (remaining > 0) {
      remaining--;
      poll = setTimeout(() => void read(), POLL_INTERVAL_MS);
    } else {
      pollingPaused.value = true;
    }
  }

  async function read() {
    if (loading.value || lifetime.signal.aborted) return;
    loading.value = true;
    const revision = listRevision;
    try {
      const page = await api.listTerminals(cursor.value, lifetime.signal);
      if (lifetime.signal.aborted || revision !== listRevision) return;
      if (!page) throw new ApiFailure(0);
      pollingPaused.value = false;
      result.value = page;
      listError.value = undefined;
    } catch (error) {
      if (lifetime.signal.aborted || revision !== listRevision) return;
      listError.value = {
        requestId: error instanceof ApiFailure ? error.requestId : undefined,
      };
    } finally {
      loading.value = false;
      if (changeRefreshQueued) {
        changeRefreshQueued = false;
        remaining = MAX_POLLS;
        void read();
      } else {
        schedule();
      }
    }
  }

  async function refresh(target: string | null = cursor.value ?? null) {
    if (loading.value) return;
    clearTimeout(poll);
    const next = target ?? undefined;
    if (next !== cursor.value) {
      clearAccess();
      clearBindings();
      result.value = undefined;
      listError.value = undefined;
      cursor.value = next;
    }
    remaining = MAX_POLLS;
    refreshing.value = true;
    try {
      await read();
    } finally {
      refreshing.value = false;
    }
  }

  function refreshAfterChange() {
    if (!loading.value) {
      void refresh();
      return;
    }
    listRevision++;
    changeRefreshQueued = true;
  }

  const findTerminal = (id: string) =>
    result.value?.items.find((terminal) => terminal.terminalId === id);

  function replaceTerminal(id: string, terminal?: Terminal) {
    const page = result.value;
    const current = findTerminal(id);
    if (!page || !current) return;
    if (terminal?.access && terminal.access.version < (current.access?.version ?? 0))
      return;
    listRevision++;
    result.value = {
      ...page,
      items: terminal
        ? page.items.map((item) => item === current ? terminal : item)
        : page.items.filter((item) => item !== current),
    };
  }

  function applyDisplayName(id: string, displayName: string) {
    const terminal = findTerminal(id);
    if (terminal) replaceTerminal(id, { ...terminal, displayName });
    refreshAfterChange();
  }

  function clearBindings() {
    for (const request of bindingRequests.values()) request.abort();
    bindingRequests.clear();
    bindingNotices.clear();
  }

  function canUnbind(id: string, input: UnbindInput) {
    const terminal = findTerminal(id);
    return Boolean(unbind && !lifetime.signal.aborted && !bindingRequests.has(id) &&
      !bindingNotices.get(id)?.unverified && terminal?.access?.state !== "revoked" &&
      matchesBinding(terminal?.binding, input));
  }

  async function reconcileBinding(
    id: string, request: AbortController, requestId?: string, conflictedBinding?: UnbindInput,
  ) {
    const before = findTerminal(id);
    bindingNotices.set(id, { message: "正在核对当前绑定…", requestId });
    try {
      const observed = await unbind?.get(id, request.signal);
      if (request.signal.aborted) return;
      if (observed?.terminalId !== id || !observed.binding) throw new ApiFailure(0);
      if (findTerminal(id) === before) replaceTerminal(id, observed);
      const confirmedConflict = conflictedBinding && matchesBinding(observed.binding, conflictedBinding) &&
        matchesBinding(findTerminal(id)?.binding, conflictedBinding);
      bindingNotices.set(id, {
        message: confirmedConflict
          ? "解绑暂未完成。请等待终端上的任务或其他操作结束后再试。"
          : "已核对当前绑定，请查看终端状态。",
        requestId,
      });
      refreshAfterChange();
    } catch (error) {
      if (request.signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : undefined;
      if (failure && [403, 404].includes(failure.status)) {
        replaceTerminal(id);
        bindingNotices.delete(id);
        inaccessible.value = { requestId: failure.requestId ?? requestId };
      } else {
        bindingNotices.set(id, {
          message: "无法确认当前绑定，请核对绑定状态。", unverified: true,
          requestId: requestId ?? failure?.requestId,
        });
      }
    }
  }

  async function withBindingRequest(id: string, run: (request: AbortController) => Promise<void>) {
    if (!unbind || lifetime.signal.aborted || bindingRequests.has(id)) return;
    const request = new AbortController();
    bindingRequests.set(id, request);
    try {
      await run(request);
    } finally {
      if (bindingRequests.get(id) === request) bindingRequests.delete(id);
    }
  }

  function unbindAccount(id: string, input: UnbindInput) {
    if (!unbind || !canUnbind(id, input)) return;
    return withBindingRequest(id, async (request) => {
      bindingNotices.set(id, { message: "正在提交解绑…" });
      let failure: ApiFailure | undefined;
      try {
        await unbind.submit(id, input, request.signal);
      } catch (error) {
        if (error instanceof ApiFailure) failure = error;
      }
      const conflict = failure?.status === 409 && failure.code === "CONFLICT" ? input : undefined;
      if (!request.signal.aborted) await reconcileBinding(id, request, failure?.requestId, conflict);
    });
  }

  function checkBinding(id: string) {
    const notice = bindingNotices.get(id);
    if (notice?.unverified && findTerminal(id))
      return withBindingRequest(id, (request) => reconcileBinding(id, request, notice.requestId));
  }

  function clearAccess() {
    for (const request of accessRequests.values()) request.abort();
    accessRequests.clear();
    accessNotices.clear();
    inaccessible.value = undefined;
  }

  function canChangeAccess(id: string, input: Pick<AccessInput, "action" | "expectedVersion">) {
    const state = findTerminal(id)?.access;
    return Boolean(
      access && !lifetime.signal.aborted &&
      !accessRequests.has(id) && accessNotices.get(id)?.phase !== "unverified" &&
      state && state.version === input.expectedVersion && state.state !== "revoked" &&
      state.allowedActions.includes(input.action),
    );
  }

  async function reconcile(
    id: string, request: AbortController, reason: Recheck, requestId?: string,
  ) {
    const before = findTerminal(id);
    accessNotices.set(id, { phase: "checking", reason, requestId });
    try {
      const terminal = await access?.get(id, request.signal);
      if (request.signal.aborted) return;
      const observed = terminal?.access;
      if (!terminal || !observed) throw new ApiFailure(0);
      const current = findTerminal(id);
      const currentAccess = current?.access;
      if (current && current !== before && currentAccess?.version === observed.version) {
        // Own can change without advancing the terminal access version.
        const allowedActions = currentAccess.allowedActions.filter((action) =>
          observed.allowedActions.includes(action),
        );
        if (allowedActions.length < currentAccess.allowedActions.length) {
          replaceTerminal(id, { ...current, access: { ...currentAccess, allowedActions } });
        }
      } else {
        replaceTerminal(id, terminal);
      }
      accessNotices.set(id, { phase: "checked", reason, requestId });
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof ApiFailure && [403, 404].includes(error.status)) {
        replaceTerminal(id);
        accessNotices.delete(id);
        inaccessible.value = { requestId: error.requestId ?? requestId };
      } else {
        accessNotices.set(id, {
          phase: "unverified", reason,
          requestId: requestId ?? (error instanceof ApiFailure ? error.requestId : undefined),
        });
      }
    }
  }

  async function changeAccess(id: string, input: AccessInput) {
    if (!access || !canChangeAccess(id, input)) return;
    const request = new AbortController();
    accessRequests.set(id, request);
    accessNotices.set(id, { phase: "submitting" });
    try {
      const updated = await access.change(id, input, request.signal);
      if (request.signal.aborted) return;
      if (!updated || updated.version <= input.expectedVersion) throw new ApiFailure(0);
      const terminal = findTerminal(id);
      if (terminal && updated.version > (terminal.access?.version ?? 0))
        replaceTerminal(id, { ...terminal, access: updated });
      accessNotices.set(id, { phase: "updated" });
    } catch (error) {
      if (request.signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : undefined;
      if (failure && (
        [400, 429].includes(failure.status) ||
        (failure.status === 503 && failure.code === "UNAVAILABLE")
      )) {
        accessNotices.set(id, { phase: "failed", requestId: failure.requestId });
      } else {
        const reason = failure?.status === 409 ? "conflict" :
          failure && [403, 404].includes(failure.status) ? "denied" : "unknown";
        await reconcile(id, request, reason, failure?.requestId);
      }
    } finally {
      if (accessRequests.get(id) === request) accessRequests.delete(id);
    }
  }

  async function checkAccess(id: string) {
    const notice = accessNotices.get(id);
    if (
      !access || lifetime.signal.aborted || accessRequests.has(id) ||
      notice?.phase !== "unverified" || !notice.reason || !findTerminal(id)
    ) return;
    const request = new AbortController();
    accessRequests.set(id, request);
    try {
      await reconcile(id, request, notice.reason, notice.requestId);
    } finally {
      if (accessRequests.get(id) === request) accessRequests.delete(id);
    }
  }

  const installerExpiresAt = ref<string>();
  const installerError = shallowRef<{ requestId?: string }>();
  const installerExpired = ref(false);
  const installerProgress = ref<number>();
  const issuing = ref(false);
  let issuance: AbortController | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function clearInstaller() {
    clearTimeout(expiry);
    installerExpiresAt.value = undefined;
  }

  function closeInstaller() {
    issuance?.abort();
    issuance = undefined;
    issuing.value = false;
    clearInstaller();
    installerExpired.value = false;
    installerError.value = undefined;
    installerProgress.value = undefined;
  }

  async function issue() {
    if (issuing.value || lifetime.signal.aborted) return;
    closeInstaller();
    const request = new AbortController();
    issuance = request;
    issuing.value = true;
    try {
      const issued = await api.downloadTerminalInstaller(request.signal, (percent) => {
        if (issuance === request) installerProgress.value = percent;
      });
      if (!issued || request.signal.aborted) return;
      const milliseconds = Date.parse(issued.expiresAt) - Date.now();
      if (!Number.isFinite(milliseconds)) throw new ApiFailure(0);
      if (milliseconds <= 0) {
        installerExpired.value = true;
        return;
      }
      installerExpiresAt.value = issued.expiresAt;
      const duration =
        Math.min(milliseconds, MAX_ENROLLMENT_LIFETIME_MS) +
        ENROLLMENT_PROPAGATION_MS;
      enrollmentDeadline = Math.max(enrollmentDeadline, Date.now() + duration);
      enrollmentReads = Math.ceil(
        (enrollmentDeadline - Date.now()) / POLL_INTERVAL_MS,
      );
      remaining = 0;
      clearTimeout(poll);
      void read();
      expiry = setTimeout(() => {
        clearInstaller();
        installerExpired.value = true;
      }, milliseconds);
      return issued.archive;
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof TerminalInstallerExpired) {
        installerExpired.value = true;
      } else {
        installerError.value = {
          requestId: error instanceof ApiFailure ? error.requestId : undefined,
        };
      }
    } finally {
      if (issuance === request) {
        issuance = undefined;
        issuing.value = false;
        installerProgress.value = undefined;
      }
    }
  }

  function dispose() {
    lifetime.abort();
    clearTimeout(poll);
    clearAccess();
    clearBindings();
    closeInstaller();
    result.value = undefined;
    listError.value = undefined;
  }

  return {
    result,
    loading,
    refreshing,
    listError,
    pollingPaused,
    cursor,
    refresh,
    refreshAfterChange,
    applyDisplayName,
    accessNotices,
    inaccessible,
    canChangeAccess,
    changeAccess,
    checkAccess,
    clearAccess,
    bindingNotices,
    canUnbind,
    unbindAccount,
    checkBinding,
    clearBindings,
    installerExpiresAt,
    installerError,
    installerExpired,
    installerProgress,
    issuing,
    issue,
    closeInstaller,
    dispose,
  };
}
