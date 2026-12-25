import { Check } from "typebox/value";
import { InstallViewSchema } from "maia-mud-client/schemas";

export const assetNames = {
  template: "执行模板",
  action: "执行动作",
  resource: "执行资源",
} as const;
export type AssetKind = keyof typeof assetNames;
export function assetPath(workspaceId: string, kind: AssetKind, id?: string) {
  return `/workspaces/${workspaceId}/automation/${kind}s${id ? "/" + id : ""}`;
}
export function operationsPath(workspaceId: string, instanceId: string) {
  return `/workspaces/${workspaceId}/automation/operations/${instanceId}`;
}
const validId = (id: string) =>
  Check(InstallViewSchema.properties.operationId, id);
export function automationRoute(path: string) {
  const match =
    /^\/workspaces\/([1-9]\d*)\/automation\/(template|action|resource|operation)s(?:\/([1-9]\d*|new|new-windows|new-image|new-region))?$/.exec(
      path,
    );
  if (!match || !validId(match[1]!)) return;
  const [, workspaceId, kind, id] = match;
  if (kind === "operation") {
    if (id && validId(id))
      return { workspaceId: workspaceId!, kind, instanceId: id } as const;
    return;
  }
  if (
    id &&
    !validId(id) &&
    (kind === "resource"
      ? !["new-region", "new-image"].includes(id)
      : id !== "new" && !(kind === "action" && id === "new-windows"))
  )
    return;
  return { workspaceId: workspaceId!, kind: kind as AssetKind, id };
}
