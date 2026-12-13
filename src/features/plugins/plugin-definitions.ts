import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { ApiFailure, type createSessionController } from "../../auth/session";
import {
  PluginDefinitionFailure,
  type PluginDefinitionApi,
  type PluginDefinitionIssue,
  type PluginDefinitionPage,
  type PluginDefinitionScope,
  type PluginDefinitionVersion,
} from "../../api/plugin-authoring";

const sameVersion = (a: PluginDefinitionVersion, b: PluginDefinitionVersion) =>
  a.id === b.id && a.version === b.version;
const reconciliationPageLimit = 8;

type DefinitionWrite<View> = {
  kind: "create" | "save" | "publish" | "fork";
  target?: View;
  execute: (token: string, signal: AbortSignal) => Promise<View>;
};

export function usePluginDefinitions<
  Definition,
  View extends PluginDefinitionVersion,
>(
  session: Pick<
    ReturnType<typeof createSessionController>,
    "state" | "withAccess"
  >,
  api: PluginDefinitionApi<Definition, View>,
  scope: PluginDefinitionScope,
  enabled: boolean,
) {
  const page = useWorkspaceRead<PluginDefinitionPage<View>>(
    session,
    scope.workspaceId,
  );
  const cursor = ref<string>();
  const editing = shallowRef<View | null>(); // null is an unsaved new definition.
  const submitting = ref(false);
  const pending = shallowRef<DefinitionWrite<View>>();
  const unknown = computed(() => pending.value !== undefined);
  const replayReady = ref(false);
  const issueList = shallowRef<PluginDefinitionIssue[]>([]);
  const message = ref("");
  let active: AbortController | undefined;

  const items = computed(() =>
    page.failure.value ? [] : (page.result.value?.items ?? []),
  );
  const canCreate = computed(() =>
    Boolean(
      enabled &&
      page.result.value &&
      !page.failure.value &&
      session.state.session?.rootWorkspace.id === scope.workspaceId,
    ),
  );
  const mayWrite = () => canCreate.value && !submitting.value && !page.busy.value;
  const canReplay = computed(() =>
    mayWrite() && replayReady.value && Boolean(pending.value?.target),
  );
  function clearUnknown() {
    pending.value = undefined;
    replayReady.value = false;
  }
  function reset() {
    active?.abort();
    active = undefined;
    submitting.value = false;
    editing.value = undefined;
    clearUnknown();
    issueList.value = [];
    message.value = "";
  }
  watch(() => session.state.session, reset, { flush: "sync" });
  onScopeDispose(reset);

  async function refresh(target: string | null = cursor.value ?? null) {
    if (page.busy.value) return;
    const next = target ?? undefined;
    const samePage = cursor.value === next;
    cursor.value = next;
    await page.read(
      (token, signal) => api.list(token, scope, next, signal),
      samePage,
    );
    if (page.failure.value === "denied") reset();
  }
  function open(value: View | null) {
    if (
      submitting.value ||
      unknown.value ||
      (value === null && !canCreate.value)
    )
      return;
    editing.value = value;
    issueList.value = [];
    message.value = "";
  }
  function close() {
    if (submitting.value || unknown.value) return;
    editing.value = undefined;
    issueList.value = [];
  }
  async function readTarget(target?: View, signal?: AbortSignal) {
    await refresh();
    if (!target || signal?.aborted || page.failure.value || !page.result.value)
      return;
    const find = () => items.value.find((item) => sameVersion(item, target));
    let current = find();
    if (current || !cursor.value) return current ?? await fromNextPage();
    await refresh(null);
    current = find();
    return current ?? await fromNextPage();

    async function fromNextPage() {
      const visited = new Set<string>();
      for (let pageIndex = 1; pageIndex < reconciliationPageLimit; pageIndex++) {
        const next = page.result.value?.nextCursor;
        if (!next || visited.has(next) || signal?.aborted || page.failure.value) return;
        visited.add(next);
        await refresh(next);
        const found = find();
        if (found) return found;
      }
    }
  }
  async function check() {
    const operation = pending.value;
    const target = operation?.target ?? editing.value ?? undefined;
    const checked = await readTarget(target);
    if (operation !== pending.value || page.failure.value || !page.result.value) return;
    if (!operation) {
      if (target) editing.value = checked;
      return;
    }
    if (target && (!checked || (checked.canManage &&
      target.editRevision === checked.editRevision && target.state === checked.state))) {
      replayReady.value = true;
      message.value = "当前仍未确认提交，可以重试原操作。";
      return;
    }
    editing.value = checked;
    clearUnknown();
    message.value = operation.kind === "create"
      ? "已读取目录，请人工核对草稿是否已建立。"
      : "已读取目录，请核对当前版本和状态。";
  }
  async function run(operation: DefinitionWrite<View>, replay = false) {
    if (!mayWrite() || (replay ? !canReplay.value || operation !== pending.value : unknown.value))
      return;
    const { execute, target, kind } = operation;
    const request = new globalThis.AbortController();
    active = request;
    const { signal } = request;
    submitting.value = true;
    message.value = "";
    issueList.value = [];
    try {
      const updated = await session.withAccess(signal, (token) =>
        execute(token, signal),
      );
      if (signal.aborted) return;
      if (!updated || (target && (kind === "fork"
        ? updated.id !== target.id || updated.version <= target.version
        : !sameVersion(updated, target))))
        throw new ApiFailure(0);
      const current = page.result.value;
      if (!current) return;
      page.result.value = {
        ...current,
        items: current.items.some((item) => sameVersion(item, updated))
          ? current.items.map((item) =>
              sameVersion(item, updated) ? updated : item,
            )
          : [...current.items, updated],
      };
      editing.value = updated;
      clearUnknown();
      message.value =
        updated.state === "draft" ? "草稿已保存。" : "版本已发布。";
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : undefined;
      if (failure?.status === 403 || failure?.status === 404) {
        clearUnknown();
        editing.value = undefined;
        message.value = "当前无权修改此版本。";
        await refresh();
      } else if (failure?.status === 400) {
        clearUnknown();
        issueList.value =
          error instanceof PluginDefinitionFailure ? error.issues : [];
        message.value = "请核对表单中的字段。";
      } else if (failure?.status === 409) {
        clearUnknown();
        message.value = "版本已变化，请核对最新内容后继续。";
        const checked = await readTarget(target, signal);
        if (!signal.aborted && !page.failure.value && target) editing.value = checked;
      } else if (failure?.code === "RETRYABLE") {
        message.value = "当前操作有冲突，可以重试原操作。";
      } else {
        pending.value = operation;
        replayReady.value = false;
        message.value = "提交结果未知，正在核对当前版本。";
      }
    } finally {
      if (active === request) {
        active = undefined;
        submitting.value = false;
      }
    }
    if (!signal.aborted && pending.value === operation && !replayReady.value) await check();
  }
  function replay() {
    const operation = pending.value;
    if (operation) return run(operation, true);
  }
  function save(definition: Definition) {
    const target = editing.value;
    if (target === null)
      return run({ kind: "create", execute: (token, signal) =>
        api.create(token, scope, definition, signal) });
    if (target?.state === "draft" && target.canManage)
      return run({
        kind: "save", target, execute: (token, signal) =>
          api.update(
            token,
            scope,
            target.id,
            target.version,
            target.editRevision,
            definition,
            signal,
          ),
      });
  }
  function publish() {
    const target = editing.value;
    if (target?.state === "draft" && target.canManage)
      return run({
        kind: "publish", target, execute: (token, signal) =>
          api.publish(
            token,
            scope,
            target.id,
            target.version,
            target.editRevision,
            signal,
          ),
      });
  }
  function fork() {
    const target = editing.value;
    if (target?.state === "published" && target.canManage)
      return run({ kind: "fork", target, execute: (token, signal) =>
        api.fork(token, scope, target.id, target.version, signal) });
  }
  return {
    ...page,
    items,
    cursor,
    editing,
    submitting,
    unknown,
    issueList,
    message,
    canCreate,
    canReplay,
    refresh,
    open,
    close,
    save,
    check,
    replay,
    publish,
    fork,
  };
}
