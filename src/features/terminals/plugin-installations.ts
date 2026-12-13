import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { InstallPluginVersionSchema } from "maia-mud-client/schemas";
import type { ListTerminalsResponse } from "maia-mud-client";
import type {
  PluginApi,
  PluginCatalogItem,
  PluginInstallationApi,
} from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";

type TerminalRow = ListTerminalsResponse["items"][number];
type Target = Pick<
  TerminalRow,
  "terminalId" | "hostname" | "displayName" | "access"
>;
type InstallApi = PluginInstallationApi & Pick<PluginApi, "listPlugins">;
type Progress = Awaited<ReturnType<InstallApi["listPluginInstallations"]>>;
type Command = Parameters<InstallApi["installPluginVersion"]>[4];
type UnknownCommand = { command: Command; observed: Set<string> };
const maxTargets = InstallPluginVersionSchema.properties.terminalIds.maxItems;
const reconciliationPageLimit = 8;

export function ownsPluginInstallTarget(terminal?: Target) {
  return (
    terminal?.access?.state === "registered" &&
    terminal.access.allowedActions.includes("revoke")
  );
}

export function usePluginInstallations(
  controller: Pick<
    ReturnType<typeof createSessionController>,
    "state" | "withAccess"
  >,
  api: InstallApi | undefined,
  workspaceId: string,
  terminalListCurrent: () => boolean,
) {
  const catalog = useWorkspaceRead<
    Awaited<ReturnType<InstallApi["listPlugins"]>>
  >(controller, workspaceId);
  const progress = useWorkspaceRead<Progress>(controller, workspaceId);
  const openPanel = ref(false);
  const selected = shallowRef<PluginCatalogItem>();
  const targets = shallowRef<Target[]>([]);
  const terminals = shallowRef(new Map<string, TerminalRow>());
  const message = ref("");
  const submitting = ref(false);
  const unresolved = shallowRef(new Map<string, UnknownCommand>());
  const replayReady = ref(false);
  const statusCursor = ref<string>();
  let activeCommand: AbortController | undefined;
  let poll: ReturnType<typeof setTimeout> | undefined;

  const key = (version: PluginCatalogItem) =>
    `${version.id}:${version.version}`;
  const versions = computed(
    () =>
      catalog.result.value?.items.filter(
        ({ state, source }) => state === "enabled" && source === "signed",
      ) ?? [],
  );
  const unknown = computed(
    () => selected.value && unresolved.value.get(key(selected.value)),
  );
  const installations = computed(
    () =>
      new Map(
        progress.failure.value
          ? []
          : (progress.result.value?.items.map((item) => [
              item.terminalId,
              item,
            ]) ?? []),
      ),
  );
  const writeAllowed = computed(() =>
    Boolean(
      api &&
      selected.value &&
      progress.result.value &&
      !progress.failure.value &&
      !submitting.value &&
      terminalListCurrent() &&
      controller.state.session?.rootWorkspace.id === workspaceId,
    ),
  );
  const canWrite = computed(() => writeAllowed.value && !unknown.value);
  const canReplay = computed(() =>
    writeAllowed.value && !progress.busy.value && replayReady.value && Boolean(unknown.value),
  );

  function clearVersion() {
    activeCommand?.abort();
    activeCommand = undefined;
    clearTimeout(poll);
    progress.clear();
    statusCursor.value = undefined;
    selected.value = undefined;
    submitting.value = false;
    replayReady.value = false;
    targets.value = [];
    message.value = "";
  }
  watch(
    () => controller.state.session,
    () => {
      clearVersion();
      openPanel.value = false;
      unresolved.value = new Map();
      terminals.value = new Map();
    },
    { flush: "sync" },
  );
  onScopeDispose(clearVersion);

  async function open() {
    if (!api) return;
    openPanel.value = true;
    await catalog.read((token, signal) =>
      api.listPlugins(token, workspaceId, signal),
    );
  }
  function close() {
    clearVersion();
    catalog.clear();
    openPanel.value = false;
  }
  async function choose(version?: PluginCatalogItem) {
    clearVersion();
    if (!version) return;
    selected.value = versions.value.find(
      (item) => item.id === version.id && item.version === version.version,
    );
    await refresh();
  }
  function matches(
    version: PluginCatalogItem,
    { items }: Pick<Progress, "items">,
  ) {
    return (
      items.every(
        (item) =>
          item.pluginId === version.id &&
          item.pluginVersion === version.version &&
          item.manifestDigest === version.digest,
      ) && new Set(items.map((item) => item.terminalId)).size === items.length
    );
  }
  function resolveUnknown(version: PluginCatalogItem) {
    const unknownCommand = unresolved.value.get(key(version));
    if (!unknownCommand) return;
    const { command, observed } = unknownCommand;
    for (const id of command.terminalIds) {
      const item = installations.value.get(id);
      if (item && !command.retryInstallationIds?.includes(item.installationId))
        observed.add(id);
    }
    if (observed.size !== command.terminalIds.length) return;
    clearUnknown(version);
    targets.value = targets.value.filter(
      (item) => !observed.has(item.terminalId),
    );
    message.value = "已核对本次提交，请查看逐台安装状态。";
  }
  function clearUnknown(version: PluginCatalogItem) {
    const next = new Map(unresolved.value);
    next.delete(key(version));
    unresolved.value = next;
    replayReady.value = false;
  }
  async function refresh(target: string | null = statusCursor.value ?? null) {
    const version = selected.value;
    if (!api || !version || progress.busy.value) return;
    clearTimeout(poll);
    const next = target ?? undefined;
    const samePage = next === statusCursor.value;
    statusCursor.value = next;
    await progress.read(async (token, signal) => {
      const reply = await api.listPluginInstallations(
        token,
        workspaceId,
        version.id,
        version.version,
        next,
        signal,
      );
      if (!matches(version, reply) || (next && reply.nextCursor === next))
        throw new ApiFailure(0);
      return reply;
    }, samePage);
    if (version !== selected.value) return;
    if (progress.failure.value === "denied") targets.value = [];
    if (!progress.failure.value) {
      resolveUnknown(version);
      targets.value = targets.value.filter(
        (item) => !installations.value.has(item.terminalId),
      );
    }
    schedule();
  }
  async function check() {
    const version = selected.value;
    const pending = unknown.value;
    if (!version || !pending || progress.busy.value) return;
    let cursor: string | null = null;
    const visited = new Set<string>();
    for (let page = 0; page < reconciliationPageLimit; page++) {
      await refresh(cursor);
      if (version !== selected.value || pending !== unknown.value || progress.failure.value) return;
      cursor = progress.result.value?.nextCursor ?? null;
      if (!cursor || visited.has(cursor)) break;
      visited.add(cursor);
    }
    replayReady.value = true;
  }
  function schedule() {
    clearTimeout(poll);
    if (
      Array.from(installations.value.values()).some(
        (item) => item.state !== "failed" && item.state !== "installed",
      )
    )
      poll = setTimeout(() => void refresh(), 5000);
  }
  function observe(items: TerminalRow[]) {
    const updated = new Map(terminals.value);
    for (const item of items) updated.set(item.terminalId, item);
    terminals.value = updated;
    targets.value = targets.value.filter((target) =>
      ownsPluginInstallTarget(updated.get(target.terminalId)),
    );
  }
  function remove(terminalId: string) {
    targets.value = targets.value.filter(
      (target) => target.terminalId !== terminalId,
    );
  }
  function toggle(terminal: Target) {
    if (targets.value.some((item) => item.terminalId === terminal.terminalId)) {
      remove(terminal.terminalId);
    } else if (
      canWrite.value &&
      ownsPluginInstallTarget(terminal) &&
      !installations.value.has(terminal.terminalId) &&
      targets.value.length < maxTargets
    ) {
      targets.value = [...targets.value, terminal];
    }
  }
  async function write(command: Command, replay = false) {
    const version = selected.value;
    if (
      !api ||
      !version ||
      !(replay ? canReplay.value : canWrite.value) ||
      progress.busy.value ||
      !command.terminalIds.length
    )
      return;
    clearTimeout(poll);
    const request = new globalThis.AbortController();
    activeCommand = request;
    const { signal } = request;
    submitting.value = true;
    message.value = "";
    try {
      const reply = await controller.withAccess(signal, (token) =>
        api.installPluginVersion(
          token,
          workspaceId,
          version.id,
          version.version,
          command,
          signal,
        ),
      );
      if (signal.aborted) return;
      if (
        !reply ||
        !matches(version, reply) ||
        reply.items.length !== command.terminalIds.length ||
        reply.items.some(
          (item) => !command.terminalIds.includes(item.terminalId),
        )
      )
        throw new ApiFailure(0);
      const entries = new Map(installations.value);
      for (const item of reply.items) entries.set(item.terminalId, item);
      progress.result.value = {
        items: Array.from(entries.values()),
        nextCursor: progress.result.value?.nextCursor ?? null,
      };
      if (replay) clearUnknown(version);
      targets.value = [];
      message.value = "已提交，请查看逐台安装状态。";
      schedule();
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : undefined;
      if (failure?.code === "RETRYABLE") {
        message.value = "当前安装请求有冲突，可以重试原操作。";
      } else if (failure?.status === 403 || failure?.status === 404) {
        if (replay) clearUnknown(version);
        targets.value = [];
        message.value = "当前无法为这批终端安排安装，请核对权限。";
      } else if (failure?.status === 409) {
        if (replay) clearUnknown(version);
        message.value = "安装条件或状态已变化，请核对逐台状态。";
      } else if (failure?.status === 400) {
        if (replay) clearUnknown(version);
        message.value = "本次安装请求不符合要求，请重新核对终端。";
      } else {
        if (!replay) unresolved.value = new Map(unresolved.value).set(key(version), { command, observed: new Set() });
        replayReady.value = false;
        message.value = "提交结果待核对，请刷新原安装状态。";
      }
      await refresh();
    } finally {
      if (activeCommand === request) {
        activeCommand = undefined;
        submitting.value = false;
      }
    }
  }
  function submit() {
    return write({ terminalIds: targets.value.map((item) => item.terminalId) });
  }
  function replay() {
    const pending = unknown.value;
    if (pending) return write(pending.command, true);
  }
  function retry(terminalId: string) {
    const previous = installations.value.get(terminalId);
    if (
      previous?.state !== "failed" ||
      previous.reason === "superseded" ||
      !ownsPluginInstallTarget(terminals.value.get(terminalId))
    )
      return;
    return write({
      terminalIds: [terminalId],
      retryInstallationIds: [previous.installationId],
    });
  }
  return {
    openPanel,
    selected,
    versions,
    targets,
    terminals,
    installations,
    message,
    submitting,
    unknown,
    canWrite,
    canReplay,
    maxTargets,
    catalog,
    progress,
    statusCursor,
    open,
    close,
    choose,
    refresh,
    check,
    observe,
    remove,
    toggle,
    submit,
    retry,
    replay,
  };
}

export type PluginInstallationsPanelState = ReturnType<
  typeof usePluginInstallations
>;
