import { ref, watch } from "vue";
import type { WorkApi } from "../../api/work-plugins";
import { useWorkspaceRead } from "../../auth/workspace-read";
import {
  combineReadiness,
  type ReadinessPage,
  type stage,
} from "./action-readiness";

type Snapshot = NonNullable<ReadinessPage["snapshot"]>;
type Input = {
  api: Pick<WorkApi, "readiness">;
  pluginId: string;
  pluginVersion: number;
  entries: Array<{
    kind?: keyof typeof stage | undefined;
    actionId: string;
    actionVersion: number;
  }>;
  all: boolean;
};

function combineSnapshot(
  current: Snapshot | undefined,
  page: Snapshot,
): Snapshot {
  if (!current) return { ...page };
  const earliest = (a: string, b: string) =>
    Date.parse(a) < Date.parse(b) ? a : b;
  return {
    checkedAt: earliest(current.checkedAt, page.checkedAt),
    validUntil: earliest(current.validUntil, page.validUntil),
    observedAt:
      current.observedAt && page.observedAt
        ? earliest(current.observedAt, page.observedAt)
        : (current.observedAt ?? page.observedAt),
    mainWindow: current.mainWindow + page.mainWindow,
    loginWindow: current.loginWindow + page.loginWindow,
    verified: current.verified + page.verified,
    unconfirmed: current.unconfirmed + page.unconfirmed,
    missing: current.missing + page.missing,
    conflict: current.conflict + page.conflict,
  };
}

async function collect(
  input: Input,
  workspaceId: string,
  token: string,
  signal: AbortSignal,
) {
  const { api, entries, pluginId, pluginVersion, all } = input;
  const { actionId, actionVersion, kind } = entries[0]!;
  const pages = new Map(
    entries.map((e) => [e.actionId, [] as ReadinessPage[]]),
  );
  const seen = new Set<string>();
  let cursor: string | undefined;
  let snapshot: Snapshot | undefined;
  let deadline = Infinity;
  do {
    const start = Date.now();
    const page = await api.readiness(
      token,
      pluginId,
      {
        workspaceId,
        actionId,
        actionVersion,
        pluginVersion,
        cursor,
        ...(all && { includeBuiltins: "1" as const }),
      },
      signal,
    );
    if (signal.aborted) throw new Error("已取消核对");
    if (all && page.builtins?.length !== entries.length)
      throw new Error("未收到整包核对结果");
    if (kind) {
      if (!page.snapshot) throw new Error("缺少窗口观测");
      const ttl =
        Date.parse(page.snapshot.validUntil) -
        Date.parse(page.snapshot.checkedAt);
      if (!Number.isFinite(ttl)) throw new Error("观测时间无效");
      // Anchor server lifetime before the request so transport and pagination cannot extend it.
      deadline = Math.min(deadline, start + ttl);
      snapshot = combineSnapshot(snapshot, page.snapshot);
    }
    for (const entry of entries) {
      const row = all
        ? page.builtins?.find(
            (r) =>
              r.actionId === entry.actionId &&
              r.kind === entry.kind &&
              r.actionVersion === entry.actionVersion,
          )
        : page;
      if (!row || row.total !== page.total) throw new Error("已发布动作不匹配");
      pages.get(entry.actionId)!.push({ ...row, nextCursor: page.nextCursor });
    }
    cursor = page.nextCursor ?? undefined;
    if (cursor) {
      if (seen.has(cursor)) throw new Error("重复的终端页");
      seen.add(cursor);
    }
  } while (cursor);
  const actions = new Map(
    entries.map((e) => [
      e.actionId,
      combineReadiness(pages.get(e.actionId)!, e.kind),
    ]),
  );
  return { actions, snapshot, deadline };
}

export function useActionCheck(
  session: Parameters<typeof useWorkspaceRead>[0],
  workspaceId: string,
  input: () => Input,
) {
  const { result, busy, failure, read, clear } = useWorkspaceRead<
    Awaited<ReturnType<typeof collect>>
  >(session, workspaceId);
  const expired = ref(false);
  watch(
    [input, () => session.state.session],
    () => {
      clear();
      expired.value = false;
    },
    { flush: "sync" },
  );
  watch(
    result,
    (value, _previous, onCleanup) => {
      if (!value?.snapshot) return;
      const expire = () => {
        clear();
        expired.value = true;
      };
      const delay = value.deadline - Date.now();
      if (!(delay > 0)) return expire();
      const timer = globalThis.setTimeout(expire, delay);
      // A background tab can outlive its scheduled timer.
      const recheck = () => {
        if (Date.now() >= value.deadline) expire();
      };
      globalThis.document?.addEventListener("visibilitychange", recheck);
      onCleanup(() => {
        globalThis.clearTimeout(timer);
        globalThis.document?.removeEventListener("visibilitychange", recheck);
      });
    },
    { flush: "sync" },
  );
  function refresh() {
    expired.value = false;
    const target = input();
    return read((token, signal) => collect(target, workspaceId, token, signal));
  }
  return { result, busy, failure, expired, refresh };
}
