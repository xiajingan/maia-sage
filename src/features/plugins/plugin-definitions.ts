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
  const unknown = ref(false);
  const issueList = shallowRef<PluginDefinitionIssue[]>([]);
  const message = ref("");
  let active: AbortController | undefined;
  let unknownTarget: View | undefined;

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
  const mayWrite = () =>
    canCreate.value && !submitting.value && !page.busy.value && !unknown.value;
  function reset() {
    active?.abort();
    active = undefined;
    submitting.value = false;
    editing.value = undefined;
    unknown.value = false;
    unknownTarget = undefined;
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
  async function check() {
    const target = unknownTarget;
    await refresh();
    if (!unknown.value || page.failure.value || !page.result.value) return;
    const checked =
      target && items.value.find((item) => sameVersion(item, target));
    if (
      target &&
      checked &&
      target.editRevision === checked.editRevision &&
      target.state === checked.state
    ) {
      message.value = "当前仍未确认提交。请继续核对原版本。";
      return;
    }
    editing.value = checked || undefined;
    unknown.value = false;
    unknownTarget = undefined;
    message.value = "已读取目录，请核对当前版本和状态。";
  }
  async function run(
    command: (token: string, signal: AbortSignal) => Promise<View>,
    expected?: View,
  ) {
    if (!mayWrite()) return;
    const request = new globalThis.AbortController();
    active = request;
    const { signal } = request;
    submitting.value = true;
    message.value = "";
    issueList.value = [];
    try {
      const updated = await session.withAccess(signal, (token) =>
        command(token, signal),
      );
      if (signal.aborted) return;
      if (!updated || (expected && !sameVersion(updated, expected)))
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
      message.value =
        updated.state === "draft" ? "草稿已保存。" : "版本已发布。";
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : undefined;
      if (failure?.status === 403 || failure?.status === 404) {
        editing.value = undefined;
        message.value = "当前无权修改此版本。";
        await refresh();
      } else if (failure?.status === 400) {
        issueList.value =
          error instanceof PluginDefinitionFailure ? error.issues : [];
        message.value = "请核对表单中的字段。";
      } else {
        unknownTarget = expected;
        unknown.value = true;
        message.value =
          failure?.status === 409
            ? "版本已变化，正在核对当前版本。"
            : "提交结果未知，正在核对当前版本。";
      }
    } finally {
      if (active === request) {
        active = undefined;
        submitting.value = false;
      }
    }
    if (!signal.aborted && unknown.value) await check();
  }
  function save(definition: Definition) {
    const target = editing.value;
    if (target === null)
      return run((token, signal) =>
        api.create(token, scope, definition, signal),
      );
    if (target?.state === "draft" && target.canManage)
      return run(
        (token, signal) =>
          api.update(
            token,
            scope,
            target.id,
            target.version,
            target.editRevision,
            definition,
            signal,
          ),
        target,
      );
  }
  function publish() {
    const target = editing.value;
    if (target?.state === "draft" && target.canManage)
      return run(
        (token, signal) =>
          api.publish(
            token,
            scope,
            target.id,
            target.version,
            target.editRevision,
            signal,
          ),
        target,
      );
  }
  function fork() {
    const target = editing.value;
    if (target?.state === "published" && target.canManage)
      return run((token, signal) =>
        api.fork(token, scope, target.id, target.version, signal),
      );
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
    refresh,
    open,
    close,
    save,
    check,
    publish,
    fork,
  };
}
