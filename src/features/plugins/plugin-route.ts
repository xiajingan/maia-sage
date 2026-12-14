import { Check } from "typebox/value";
import {
  PluginVersionParamsSchema,
  PluginWorkspaceSchema,
} from "maia-mud-client/schemas";

export type PluginAuthoringArea = "actions" | "resources";

export const pluginCatalogPath = (workspaceId: string) =>
  `/workspaces/${workspaceId}/plugins`;

export function pluginVersionPath(
  workspaceId: string,
  id: string,
  version: number,
) {
  return `${pluginCatalogPath(workspaceId)}/${encodeURIComponent(id)}/versions/${version}`;
}

export const pluginArchivePath = (workspaceId: string) =>
  `/workspaces/${workspaceId}/plugin-versions`;
export const sections = {
  actions: "插件动作",
  resources: "插件资源",
  operations: "可用操作",
} as const;
export type Section = keyof typeof sections;
export const sectionPath = (
  workspaceId: string,
  section: Section,
  pluginId?: string,
  member?: string,
) =>
  "/workspaces/" +
  workspaceId +
  "/plugin-" +
  section +
  (pluginId ? "/" + encodeURIComponent(pluginId) : "") +
  (member ? "/" + member : "");
export function pluginRoute(path: string) {
  const sub =
    /^\/workspaces\/([1-9]\d*)\/plugin-(actions|resources|operations)(?:\/([^/]+)(?:\/(new|new-image|new-region|[1-9]\d{0,18}))?)?$/.exec(
      path,
    );
  if (sub?.[1] && Check(PluginWorkspaceSchema, { workspaceId: sub[1] })) {
    const [, workspaceId, area, plugin, member] = sub;
    const section = area as Section;
    if (
      section === "operations" &&
      plugin === "instances" &&
      member &&
      Check(PluginWorkspaceSchema, { workspaceId: member })
    )
      return { workspaceId: workspaceId!, section, instanceId: member };
    if (
      plugin &&
      (section === "operations" ||
        !Check(PluginVersionParamsSchema.properties.pluginId, plugin))
    )
      return;
    if (
      member?.startsWith("new") &&
      (member === "new") !== (section === "actions")
    )
      return;
    return {
      workspaceId: workspaceId!,
      section,
      filter: member ? undefined : plugin,
      pluginId: member ? plugin : undefined,
      member,
    };
  }
  const work =
    /^\/workspaces\/([1-9]\d*)\/(?:plugin-versions|plugins\/([^/]+))$/.exec(
      path,
    );
  if (work?.[1] && Check(PluginWorkspaceSchema, { workspaceId: work[1] })) {
    if (!work[2]) return { workspaceId: work[1], legacy: true };
    if (Check(PluginVersionParamsSchema.properties.pluginId, work[2]))
      return { workspaceId: work[1], pluginId: work[2] };
  }
  const match =
    /^\/workspaces\/([1-9]\d*)\/plugins(?:\/([^/]+)\/versions\/([1-9]\d*)(?:\/(actions|resources))?)?$/.exec(
      path,
    );
  const workspaceId = match?.[1];
  if (!workspaceId || !Check(PluginWorkspaceSchema, { workspaceId })) return;
  if (!match[2]) return { workspaceId };
  const params = { pluginId: match[2], version: Number(match[3]) };
  if (Check(PluginVersionParamsSchema, params)) {
    return {
      workspaceId,
      area:
        match[4] === "actions" || match[4] === "resources"
          ? (match[4] as PluginAuthoringArea)
          : undefined,
      item: { id: params.pluginId, version: params.version },
    };
  }
}
