<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
import type {
  PluginAuthoringApi, PluginDefinitionScope, ResourceVersion,
} from "../../api/plugin-authoring";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import CursorPagination from "../../ui/CursorPagination.vue";
import { withPaginationFocus } from "../../ui/pagination-focus";

const props = defineProps<{
  resource: ResourceVersion;
  session: ReturnType<typeof createSessionController>;
  scope: PluginDefinitionScope;
  actions: PluginAuthoringApi["actions"];
}>();
const directory = useWorkspaceRead<Awaited<ReturnType<typeof props.actions.list>>>(props.session, props.scope.workspaceId);
const { result, busy, failure } = directory;
const cursor = ref<string>();
const details = useTemplateRef("details");
const links = computed(() => result.value?.items.filter(action => Object.values(action.bindings).some(binding =>
  binding.kind === "resource" && binding.resourceId === props.resource.id && binding.resourceVersion === props.resource.version)));
function read(target: string | null = cursor.value ?? null) {
  cursor.value = target ?? undefined;
  return withPaginationFocus(
    () => directory.read((token, signal) => props.actions.list(token, props.scope, cursor.value, signal)),
    () => details.value,
  );
}
function loadOnOpen() {
  if (details.value?.open && !result.value && !busy.value) void read();
}
</script>

<template>
  <details
    ref="details"
    tabindex="-1"
    @toggle="loadOnOpen"
  >
    <summary>Action 引用</summary>
    <p
      v-if="busy"
      role="status"
    >
      正在读取 Action 引用…
    </p>
    <p
      v-else-if="failure === 'denied'"
      role="alert"
    >
      当前无权查看 Action 引用。
    </p>
    <div v-else-if="failure === 'unavailable'">
      <p role="alert">
        暂时无法读取 Action 引用。
      </p>
      <button
        type="button"
        @click="read()"
      >
        重试读取引用
      </button>
    </div>
    <template v-else-if="result">
      <ul v-if="links?.length">
        <li
          v-for="action in links"
          :key="action.id + ':' + action.version"
        >
          {{ action.name }} · v{{ action.version }} · {{ action.state === "published" ? "已发布" : "草稿" }}
        </li>
      </ul>
      <p v-else>
        {{ cursor || result.nextCursor ? "当前页没有可查看的引用。" : "当前没有可查看的引用。" }}
      </p>
      <CursorPagination
        v-if="cursor || result.nextCursor"
        :has-first="Boolean(cursor)"
        :has-next="Boolean(result.nextCursor)"
        :busy="busy"
        first-label="引用首页"
        next-label="下一页引用"
        @first="read(null)"
        @next="result.nextCursor && read(result.nextCursor)"
      />
    </template>
  </details>
</template>
