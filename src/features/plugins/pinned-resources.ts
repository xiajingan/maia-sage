import type { WorkApi } from "../../api/work-plugins";
import type { Flow, Resource } from "./action-flow";

export function availableResources(
  resources: Resource[],
  published: Resource[] | undefined,
  actionId?: string,
) {
  return [
    ...(published ?? resources.filter((item) => !item.hasDraft)),
    ...resources.filter((item) => !!actionId && item.pendingFor === actionId),
  ].filter((item) => !item.builtinSource);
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
  for (const step of flow.steps) {
    if (step.kind === "condition") continue;
    for (const m of Object.values(step.input_mapping)) {
      if (m.kind === "resource")
        missing.add(m.resourceId + ":" + m.resourceVersion);
    }
  }
  for (const item of current) missing.delete(item.id + ":" + item.version);
  const found: Resource[] = [];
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
        release.kind === "resource" &&
        !release.targetPluginId &&
        missing.has(release.id + ":" + release.memberVersion);
      const included = release.resources?.some(({ id, version }) =>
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
      for (const item of snapshot.resources) {
        if (
          !item.builtinSource &&
          !item.hasDraft &&
          missing.delete(item.id + ":" + item.version)
        )
          found.push(item);
      }
      if (!missing.size) break;
    }
    if (!releases.nextCursor || releases.nextCursor === cursor) break;
    cursor = releases.nextCursor;
  }
  return found;
}
