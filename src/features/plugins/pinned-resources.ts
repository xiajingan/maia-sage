import type { WorkApi } from "../../api/work-plugins";
import { outline } from "./flow-branches";
import type { Action, Flow, Resource } from "./action-flow";

export function availableResources(
  resources: Resource[],
  published: Resource[] | undefined,
  actionId?: string,
) {
  return [
    ...(published ?? resources.filter((item) => !item.hasDraft)),
    ...resources.filter((item) => !!actionId && item.pendingFor === actionId),
  ];
}

// At most 32 pages of 32 releases. Older versions remain accessible from
// the paged history picker. Each fetched snapshot can satisfy several pins.
const pageBudget = 32;
export async function readPinnedResources(
  api: Pick<WorkApi, "history" | "detail">,
  workspaceId: string,
  pluginId: string,
  flow: Flow,
  current: Resource[],
  token: string,
  signal: AbortSignal,
) {
  const missing = new Set<string>();
  for (const { step } of outline(flow)) {
    if (step.kind === "condition") continue;
    for (const m of Object.values(step.input_mapping)) {
      if (m.kind === "resource")
        missing.add(m.resourceId + ":" + m.resourceVersion);
    }
  }
  for (const item of current) missing.delete(item.id + ":" + item.version);
  return (
    await readPins(
      "resource",
      missing,
      api,
      workspaceId,
      pluginId,
      token,
      signal,
    )
  ).resources;
}
export function fragmentRefs(flow: Flow) {
  return outline(flow).flatMap(({ step }) =>
    step.kind === "action_ref" ? [step.action_ref] : [],
  );
}
export async function readPinnedFragments(
  api: Pick<WorkApi, "history" | "detail">,
  workspaceId: string,
  pluginId: string,
  flow: Flow,
  current: Action[],
  token: string,
  signal: AbortSignal,
) {
  const missing = new Set(
    fragmentRefs(flow).map((r) => r.action_id + ":" + r.version),
  );
  for (const item of current)
    if (!item.hasDraft) missing.delete(item.id + ":" + item.version);
  return (
    await readPins("action", missing, api, workspaceId, pluginId, token, signal)
  ).actions;
}
async function readPins(
  kind: "resource" | "action",
  missing: Set<string>,
  api: Pick<WorkApi, "history" | "detail">,
  workspaceId: string,
  pluginId: string,
  token: string,
  signal: AbortSignal,
) {
  const found: Resource[] = [];
  const actions: Action[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < pageBudget && missing.size; page++) {
    signal.throwIfAborted();
    const releases = await api.history(
      token,
      workspaceId,
      pluginId,
      signal,
      cursor,
    );
    for (const release of releases.items) {
      // The first published copy can be part of an action release.
      const direct =
        release.kind === kind &&
        !release.targetPluginId &&
        missing.has(release.id + ":" + release.memberVersion);
      const included =
        kind === "resource" &&
        release.resources?.some(({ id, version }) =>
          missing.has(id + ":" + version),
        );
      if (!direct && !included) continue;
      signal.throwIfAborted();
      const snapshot = await api.detail(
        token,
        workspaceId,
        pluginId,
        signal,
        release.version,
      );
      if (
        snapshot.id !== pluginId ||
        snapshot.publishedVersion !== release.version
      )
        continue;
      if (kind === "action") {
        for (const item of snapshot.actions)
          if (
            !item.hasDraft &&
            item.definition.kind === "sub_action" &&
            missing.delete(item.id + ":" + item.version)
          )
            actions.push(item);
      } else
        for (const item of snapshot.resources) {
          if (!item.hasDraft && missing.delete(item.id + ":" + item.version))
            found.push(item);
        }
      if (!missing.size) break;
    }
    if (!releases.nextCursor || releases.nextCursor === cursor) break;
    cursor = releases.nextCursor;
  }
  return { resources: found, actions };
}
