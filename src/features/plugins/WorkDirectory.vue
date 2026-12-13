<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue";
import PageHeader from "../../ui/PageHeader.vue";
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { withPaginationFocus } from "../../ui/pagination-focus";
import { pluginArchivePath } from "./plugin-route";
import WorkPluginList from "./WorkPluginList.vue";
import "./plugin-catalog.css";
const props = defineProps<{
  workspaceId: string;
  session: ReturnType<typeof createSessionController>;
  api: WorkApi;
  returnId?: string;
}>();
const emit = defineEmits<{
  open: [event: globalThis.MouseEvent, path: string];
}>();
const panel = useTemplateRef("panel");
const { read, result, failure, busy } = useWorkspaceRead<
  Awaited<ReturnType<WorkApi["list"]>>
>(props.session, props.workspaceId);
function load() {
  const previous = result.value;
  return read(async (token, signal) => {
    const page = await props.api.list(
      token,
      props.workspaceId,
      signal,
      previous?.nextCursor ?? undefined,
    );
    return { ...page, items: [...(previous?.items ?? []), ...page.items] };
  }, !!previous);
}
onMounted(() => withPaginationFocus(load, () => panel.value, props.returnId));
</script>
<template>
  <PageHeader title="工作插件">
    <template #actions>
      <a
        class="action-link"
        :href="pluginArchivePath(workspaceId)"
        @click="emit('open', $event, pluginArchivePath(workspaceId))"
      >签名包登记与历史版本</a>
    </template>
  </PageHeader>
  <section
    ref="panel"
    aria-label="工作插件目录"
    class="panel plugin-version-list"
    tabindex="-1"
    :aria-busy="busy"
  >
    <WorkPluginList
      v-if="result?.items.length"
      :items="result.items"
      :workspace-id="workspaceId"
      @open="(event, path) => emit('open', event, path)"
    />
    <p
      v-else-if="result"
      class="notice"
    >
      暂无可用工作插件。请先登记签名包。
    </p>
    <p
      v-if="busy"
      class="notice"
      role="status"
    >
      正在读取工作插件…
    </p>
    <p
      v-if="failure"
      class="notice"
      role="alert"
    >
      {{
        failure === "denied"
          ? "当前无权查看工作插件。"
          : "暂时无法读取工作插件。"
      }}
    </p>
    <button
      v-if="failure === 'unavailable' || result?.nextCursor"
      :disabled="busy"
      @click="load"
    >
      {{ failure ? "重试读取" : "加载更多插件" }}
    </button>
  </section>
</template>
