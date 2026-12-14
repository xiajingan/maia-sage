import type { WorkApi } from "../../api/work-plugins";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { createSessionController } from "../../auth/session";

export function useWecomOperations(
  controller: Pick<
    ReturnType<typeof createSessionController>,
    "state" | "withAccess"
  >,
  list: WorkApi["operations"],
  workspaceId: string,
  instanceId?: string,
) {
  const directory = useWorkspaceRead<Awaited<ReturnType<typeof list>>>(
    controller,
    workspaceId,
  );
  return {
    ...directory,
    refresh: () =>
      directory.read((token, signal) =>
        list(token, workspaceId, signal, instanceId),
      ),
  };
}
