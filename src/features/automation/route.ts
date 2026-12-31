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
export const catalogNames = {
  component: "可用组件",
  api: "可用接口",
  operation: "可用操作",
} as const;
export type CatalogKind = keyof typeof catalogNames;
export function catalogPath(workspaceId: string, kind: CatalogKind) {
  return `/workspaces/${workspaceId}/automation/${kind}s`;
}
const validId = (id: string) =>
  Check(InstallViewSchema.properties.operationId, id);
export function automationRoute(path: string) {
  const match =
    /^\/workspaces\/([1-9]\d*)\/automation\/(template|action|resource|component|api|operation)s(?:\/([1-9]\d*|new|new-windows|new-image|new-region))?$/.exec(
      path,
    );
  if (!match || !validId(match[1]!)) return;
  const [, workspaceId, kind, id] = match;
  if (kind === "operation" || kind === "component" || kind === "api") {
    if (!id) return { workspaceId: workspaceId!, kind, id: undefined } as const;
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
