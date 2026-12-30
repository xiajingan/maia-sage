import { Check } from "typebox/value";
import { InstallViewSchema } from "maia-mud-client/schemas";

export function taskRoute(path: string) {
  const match =
    /^\/workspaces\/(\d+)\/tasks(?:\/(?:(create)(?:\/(\d+))?|(\d+)))?$/.exec(
      path,
    );
  if (!match) return;
  const [, workspaceId, create, templateId, taskId] = match;
  if (
    ![workspaceId, templateId, taskId].every(
      (id) => !id || Check(InstallViewSchema.properties.operationId, id),
    )
  )
    return;
  return {
    workspaceId: workspaceId!,
    page: create ? "create" : taskId ? "detail" : "list",
    templateId,
    taskId,
  } as const;
}
