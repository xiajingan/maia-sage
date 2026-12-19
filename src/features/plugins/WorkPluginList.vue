<script setup lang="ts">
import { computed } from "vue";
import type { ListWorkPluginsResponse } from "maia-mud-client";
import { pluginCatalogPath, sectionPath } from "./plugin-route";
import StatusText from "../../ui/StatusText.vue";
import "./work-table.css";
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
const path = (id: string) =>
  pluginCatalogPath(props.workspaceId) + "/" + encodeURIComponent(id);
function firstRelease(item: ListWorkPluginsResponse["items"][number]) {
  return item.canManage && item.id === "default" && item.source !== "external" && !item.publishedVersion;
}
</script>
<template>
  <table
    class="work-table"
    aria-label="插件列表"
  >
    <thead>
      <tr>
        <th scope="col">
          插件名称
        </th>
        <th scope="col">
          当前发布版本
        </th>
        <th scope="col">
          插件动作
        </th>
        <th scope="col">
          插件资源
        </th>
        <th scope="col">
          版本与同步
        </th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="item in plugins"
        :key="item.id"
      >
        <td data-key="插件名称">
          <div>
            <h2>{{ item.id }}</h2>
            <small v-if="item.source">{{ item.source==="external"?"外部签名包":"自建插件" }} · {{ item.ownerUserId?"用户 "+item.ownerUserId:"工作空间 "+item.ownerWorkspaceId }}</small>
            <StatusText
              v-if="item.hasDraft"
              label="有草稿"
              tone="warning"
            />
          </div>
        </td>
        <td data-key="当前版本">
          {{
            item.versionLabel ??
              (item.publishedVersion ? "v" + item.publishedVersion : "从未发布")
          }}
        </td>
        <td
          v-for="section in ['actions', 'resources'] as const"
          :key="section"
          :data-key="section === 'actions' ? '插件动作' : '插件资源'"
        >
          <a
            :href="sectionPath(workspaceId, section, item.id)"
            :aria-label="
              item.id + (section === 'actions' ? ' 的插件动作' : ' 的插件资源')
            "
            @click="
              emit('open', $event, sectionPath(workspaceId, section, item.id))
            "
          >{{
            section === "actions" ? item.actionCount : item.resourceCount
          }}
            项</a>
        </td>
        <td data-key="版本与同步">
          <div>
            <a
              :href="path(item.id)"
              :aria-label="firstRelease(item)
                ? '核对内置动作并发布 default' : '查看工作插件 ' + item.id"
              :data-list-action="path(item.id)"
              @click="emit('open', $event, path(item.id))"
            >{{
              !item.canManage ? "版本历史" :
              firstRelease(item)
                ? "核对内置动作并发布" : "管理与同步"
            }}</a>
          </div>
        </td>
      </tr>
    </tbody>
  </table>
</template>
