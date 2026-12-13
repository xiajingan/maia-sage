import { computed, onScopeDispose, ref, watch } from "vue";
import type { PluginApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";

export function usePluginCatalog(
  controller: Pick<
    ReturnType<typeof createSessionController>,
    "state" | "withAccess"
  >,
  api: Pick<PluginApi, "listPlugins"> & Partial<PluginApi>,
  workspaceId: string,
) {
  const directory = useWorkspaceRead<
    Awaited<ReturnType<PluginApi["listPlugins"]>>
  >(controller, workspaceId);
  const submitting = ref(false);
  const message = ref("");
  const accessDenied = ref(false);
  let command: AbortController | undefined;
  function clearCommand() {
    command?.abort();
    command = undefined;
    submitting.value = false;
    accessDenied.value = false;
    message.value = "";
  }
  watch(() => controller.state.session, clearCommand, { flush: "sync" });
  onScopeDispose(clearCommand);

  const canRegister = computed(() =>
    Boolean(
      directory.result.value &&
      !accessDenied.value &&
      controller.state.session?.rootWorkspace.id === workspaceId &&
      controller.state.session.membership.role === "manager",
    ),
  );
  function refresh() {
    return directory.read((token, signal) =>
      api.listPlugins(token, workspaceId, signal),
    );
  }
  type Item = NonNullable<typeof directory.result.value>["items"][number];
  async function reconcile(signal: AbortSignal, enabling?: Item) {
    await refresh();
    if (signal.aborted) return;
    const confirmed =
      enabling &&
      directory.result.value?.items.find(
        (item) =>
          item.id === enabling.id &&
          item.version === enabling.version &&
          item.state === "enabled",
      );
    if (confirmed) return confirmed;
    message.value = "提交结果待核对，请查看目录中的版本状态。";
  }
  async function save(
    action: (token: string, signal: AbortSignal) => Promise<Item>,
    enabling?: Item,
  ) {
    if (submitting.value || directory.busy.value || !canRegister.value) return;
    const request = new globalThis.AbortController();
    const signal = request.signal;
    command = request;
    submitting.value = true;
    message.value = "";
    try {
      const saved = await controller.withAccess(signal, (token) =>
        action(token, signal),
      );
      if (signal.aborted) return;
      if (!saved) return await reconcile(signal, enabling);
      const items = directory.result.value?.items ?? [];
      const index = items.findIndex(
        (item) => item.id === saved.id && item.version === saved.version,
      );
      directory.result.value = {
        items:
          index < 0
            ? [...items, saved]
            : items.map((item, i) => (i === index ? saved : item)),
      };
      return saved;
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : undefined;
      if (failure?.status === 403 || failure?.status === 404) {
        accessDenied.value = true;
        await refresh();
        if (!signal.aborted) message.value = "当前无权管理该插件版本。";
      } else if (failure?.code === "PLUGIN_VERSION_EXISTS" && !enabling) {
        await refresh();
        if (!signal.aborted) message.value = "该版本已存在。";
      } else if (failure?.code === "PLUGIN_CATALOG_FULL") {
        message.value = "当前工作空间的插件版本目录已满。";
      } else if (failure?.code === "PLUGIN_SIGNATURE_INVALID") {
        message.value = "插件包没有有效的 Maia 官方签名。";
      } else if (failure?.status === 400 || failure?.status === 413) {
        message.value = enabling
          ? "无法启用该版本，请核对版本信息。"
          : "插件包格式、大小或内容不符合要求。";
      } else {
        return await reconcile(signal, enabling);
      }
    } finally {
      if (command === request) {
        command = undefined;
        submitting.value = false;
      }
    }
  }
  function register(bundle: Parameters<PluginApi["registerPlugin"]>[2]) {
    const send = api.registerPlugin;
    if (send)
      return save((token, signal) => send(token, workspaceId, bundle, signal));
  }
  function enable(item: Item) {
    const send = api.enablePluginVersion;
    if (send && item.canManage && item.state === "registered")
      return save(
        (token, signal) =>
          send(token, workspaceId, item.id, item.version, signal),
        item,
      );
  }
  return {
    ...directory,
    canRegister,
    refresh,
    register,
    enable,
    submitting,
    message,
  };
}
