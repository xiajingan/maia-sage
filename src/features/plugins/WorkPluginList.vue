<script setup lang="ts">
import { computed } from "vue";
import type { ListWorkPluginsResponse } from "maia-mud-client";
import ResourceRow from "../../ui/ResourceRow.vue";
import StatusText from "../../ui/StatusText.vue";
import { pluginCatalogPath } from "./plugin-route";
const props = defineProps<{
  workspaceId: string;
  items: ListWorkPluginsResponse["items"];
}>();
const emit = defineEmits<{
  open: [event: globalThis.MouseEvent, path: string];
}>();
const plugins = computed(() =>
  Array.from(new Map(props.items.map((item) => [item.id, item])).values()),
);
function path(id: string) {
  return pluginCatalogPath(props.workspaceId) + "/" + encodeURIComponent(id);
}
</script>
<template>
  <ul class="plugin-versions">
    <li
      v-for="item in plugins"
      :key="item.id"
    >
      <ResourceRow>
        <template #identity>
          <h2>{{ item.id }}</h2>
        </template>
        <template #status>
          <StatusText
            :label="
              item.hasDraft
                ? '有草稿'
                : item.publishedVersion
                  ? '已发布'
                  : '从未发布'
            "
            :tone="
              item.hasDraft
                ? 'warning'
                : item.publishedVersion
                  ? 'success'
                  : 'neutral'
            "
          />
        </template>
        <template #metadata>
          {{
            item.versionLabel ??
              (item.publishedVersion ? "v" + item.publishedVersion : "暂无发布版本")
          }}
        </template>
        <template #actions>
          <a
            class="action-link"
            :href="path(item.id)"
            :aria-label="'查看工作插件 ' + item.id"
            :data-list-action="path(item.id)"
            @click="emit('open', $event, path(item.id))"
          >查看插件</a>
        </template>
      </ResourceRow>
    </li>
  </ul>
</template>
