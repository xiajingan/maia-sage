import { Check } from "typebox/value";
import {
  PluginVersionParamsSchema,
  PluginWorkspaceSchema,
} from "maia-mud-client/schemas";

export const pluginCatalogPath = (workspaceId: string) =>
  `/workspaces/${workspaceId}/plugins`;

export function pluginVersionPath(
  workspaceId: string,
  id: string,
  version: number,
) {
  return `${pluginCatalogPath(workspaceId)}/${encodeURIComponent(id)}/versions/${version}`;
}

export function pluginRoute(path: string) {
  const match =
    /^\/workspaces\/([1-9]\d*)\/plugins(?:\/([^/]+)\/versions\/([1-9]\d*))?$/.exec(
      path,
    );
  const workspaceId = match?.[1];
  if (!workspaceId || !Check(PluginWorkspaceSchema, { workspaceId })) return;
  if (!match[2]) return { workspaceId };
  const params = { pluginId: match[2], version: Number(match[3]) };
  if (Check(PluginVersionParamsSchema, params)) {
    return {
      workspaceId,
      item: { id: params.pluginId, version: params.version },
    };
  }
}
