import { computed, onMounted } from "vue";
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
export function useWorkDirectory(
  session: ReturnType<typeof createSessionController>,
  workspaceId: string,
  api: WorkApi,
  enabled = true,
) {
  const reader = useWorkspaceRead<Awaited<ReturnType<WorkApi["list"]>>>(
    session,
    workspaceId,
  );
  function loadMore() {
    const previous = reader.result.value;
    return reader.read(async (token, signal) => {
      const page = await api.list(
        token,
        workspaceId,
        signal,
        previous?.nextCursor ?? undefined,
      );
      const unique = new Map(
        [...(previous?.items ?? []), ...page.items].map((item) => [
          item.id,
          item,
        ]),
      );
      return { ...page, items: Array.from(unique.values()) };
    }, !!previous);
  }
  onMounted(() => {
    if (enabled) void loadMore();
  });
  return {
    ...reader,
    loadMore,
    plugins: computed(() => reader.result.value?.items ?? []),
  };
}
