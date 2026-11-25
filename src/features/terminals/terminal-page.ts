import { ref, shallowRef } from "vue";
import type { ListTerminalsResponse } from "maia-mud-client";
import { ApiFailure, type createSessionController } from "../../auth/session";

const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 60;
const MAX_ENROLLMENT_LIFETIME_MS = 600_000;
const ENROLLMENT_PROPAGATION_MS = 30_000;

export function createTerminalPage(
  api: Pick<
    ReturnType<typeof createSessionController>,
    "downloadTerminalInstaller" | "listTerminals"
  >,
) {
  const lifetime = new AbortController();
  const result = shallowRef<ListTerminalsResponse>();
  const loading = ref(false);
  const listError = shallowRef<{ requestId?: string }>();
  const cursor = ref<string>();
  const pollingPaused = ref(false);
  let poll: ReturnType<typeof setTimeout> | undefined;
  let remaining = MAX_POLLS;
  let enrollmentDeadline = 0;
  let enrollmentReads = 0;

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
    pollingPaused.value = false;
    try {
      const page = await api.listTerminals(cursor.value, lifetime.signal);
      if (!page || lifetime.signal.aborted) return;
      result.value = page;
      listError.value = undefined;
    } catch (error) {
      if (lifetime.signal.aborted) return;
      listError.value = {
        requestId: error instanceof ApiFailure ? error.requestId : undefined,
      };
    } finally {
      loading.value = false;
      schedule();
    }
  }

  async function refresh(target: string | null = cursor.value ?? null) {
    if (loading.value) return;
    clearTimeout(poll);
    const next = target ?? undefined;
    if (next !== cursor.value) {
      result.value = undefined;
      listError.value = undefined;
      cursor.value = next;
    }
    remaining = MAX_POLLS;
    await read();
  }

  const installerExpiresAt = ref<string>();
  const installerError = shallowRef<{ requestId?: string }>();
  const installerExpired = ref(false);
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
  }

  async function issue() {
    if (issuing.value || lifetime.signal.aborted) return;
    closeInstaller();
    const request = new AbortController();
    issuance = request;
    issuing.value = true;
    try {
      const issued = await api.downloadTerminalInstaller(request.signal);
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
      if (!request.signal.aborted)
        installerError.value = {
          requestId: error instanceof ApiFailure ? error.requestId : undefined,
        };
    } finally {
      if (issuance === request) issuing.value = false;
    }
  }

  function dispose() {
    lifetime.abort();
    clearTimeout(poll);
    closeInstaller();
    result.value = undefined;
    listError.value = undefined;
  }

  return {
    result,
    loading,
    listError,
    pollingPaused,
    cursor,
    refresh,
    installerExpiresAt,
    installerError,
    installerExpired,
    issuing,
    issue,
    closeInstaller,
    dispose,
  };
}
