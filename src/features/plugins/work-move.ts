import { computed, ref, watch, type Ref } from "vue";
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { Action, Resource, Flow, Detail } from "./action-flow";
export type Move = NonNullable<Action["move"]>;
export function adaptation(item: Resource["definition"]) {
  return [
    item.applicationVersion ?? "不限企微版本",
    item.dpi ? item.dpi + " DPI" : "不限 DPI",
  ].join(" · ");
}
export function moveDependencies(
  flow: Flow | undefined,
  source: Resource[],
  targets: Resource[],
) {
  const seen = new Map<string, Move["resources"][number]>();
  for (const step of flow?.steps ?? [])
    if (step.kind !== "condition")
      for (const mapping of Object.values(step.input_mapping))
        if (mapping.kind === "resource") {
          const { resourceId, resourceVersion } = mapping;
          seen.set(resourceId + "/" + resourceVersion, {
            resourceId,
            resourceVersion,
          });
        }
  return Array.from(seen, ([key, pin]) => {
    const definition = source.find(
      (item) =>
        !item.builtinSource &&
        item.id === pin.resourceId &&
        item.version === pin.resourceVersion,
    )?.definition;
    const options = targets.filter(
      ({ definition: target, version, hasDraft, pendingFor, builtinSource }) =>
        !builtinSource &&
        !pendingFor &&
        !hasDraft &&
        version &&
        definition?.content.type === target.content.type &&
        (!target.dpi || !definition.dpi || target.dpi === definition.dpi) &&
        (!target.applicationVersion ||
          !definition.applicationVersion ||
          target.applicationVersion === definition.applicationVersion),
    );
    return {
      key,
      pin,
      definition,
      options,
      name: (definition?.name ?? pin.resourceId) + " · v" + pin.resourceVersion,
    };
  });
}
export function useMemberMove(
  session: ReturnType<typeof createSessionController>,
  workspaceId: string,
  api: WorkApi,
  pluginId: string,
  flow: Ref<Flow | undefined>,
  resources: Ref<Resource[]>,
  selected: Ref<Action | Resource | undefined>,
) {
  const owner = ref(pluginId);
  const choices = ref<Record<string, string>>({});
  const target = useWorkspaceRead<Detail>(session, workspaceId);
  const moving = computed(() => owner.value !== pluginId);
  function loadTarget() {
    target.clear();
    const id = owner.value;
    if (!moving.value) return;
    return target.read(async (token, signal) => {
      const detail = await api.detail(token, workspaceId, id, signal);
      if (!detail.canManage || detail.id !== id) throw new Error();
      return detail.publishedVersion
        ? api.detail(token, workspaceId, id, signal, detail.publishedVersion)
        : detail;
    });
  }
  function reset() {
    const saved = selected.value?.move;
    choices.value = {};
    for (const pin of saved?.resources ?? [])
      if (pin.targetId)
        choices.value[pin.resourceId + "/" + pin.resourceVersion] =
          pin.targetId + "/" + pin.targetVersion;
    owner.value = saved?.pluginId ?? pluginId;
    void loadTarget();
  }
  function change() {
    choices.value = {};
    void loadTarget();
  }
  watch(
    () => session.state.session,
    () => {
      owner.value = pluginId;
      choices.value = {};
    },
    { flush: "sync" },
  );
  const pins = computed(() =>
    moveDependencies(
      flow.value,
      resources.value,
      target.result.value?.resources ?? [],
    ),
  );
  const move = computed<Move | undefined>(() =>
    !moving.value
      ? undefined
      : {
          pluginId: owner.value,
          baseVersion: target.result.value?.publishedVersion ?? null,
          resources: pins.value.map(({ key, pin }) => {
            const [targetId, version] = (choices.value[key] ?? "").split("/");
            return targetId
              ? { ...pin, targetId, targetVersion: Number(version) }
              : pin;
          }),
        },
  );
  const stale = computed(
    () =>
      moving.value &&
      selected.value?.move?.pluginId === owner.value &&
      target.result.value &&
      target.result.value.publishedVersion !== selected.value.move.baseVersion,
  );
  const changed = computed(
    () =>
      owner.value !== (selected.value?.move?.pluginId ?? pluginId) ||
      !!stale.value ||
      (moving.value &&
        pins.value.some(({ key, pin }) => {
          const original = selected.value?.move?.resources.find(
            (item) =>
              item.resourceId === pin.resourceId &&
              item.resourceVersion === pin.resourceVersion,
          );
          return (
            (choices.value[key] ?? "") !==
            (original?.targetId
              ? original.targetId + "/" + original.targetVersion
              : "")
          );
        })),
  );
  const blocked = computed(
    () =>
      moving.value &&
      (!target.result.value ||
        pins.value.some(
          ({ key, definition, options }) =>
            !definition ||
            (choices.value[key] &&
              !options.some(
                (item) => item.id + "/" + item.version === choices.value[key],
              )),
        )),
  );
  return {
    owner,
    choices,
    change,
    reset,
    move,
    moving,
    target,
    pins,
    changed,
    blocked,
    stale,
    loadTarget,
  };
}
