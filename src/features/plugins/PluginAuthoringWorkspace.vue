<script setup lang="ts">
import { computed } from "vue";
import type { PluginAuthoringApi } from "../../api/plugin-authoring";
import type { PluginCatalogItem } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import PluginDefinitionsPage from "./PluginDefinitionsPage.vue";
import ActionAuthoringForm from "./ActionAuthoringForm.vue";
import ResourceActionReferences from "./ResourceActionReferences.vue";
import ResourceAuthoringForm from "./ResourceAuthoringForm.vue";
import "./plugin-authoring.css";

const props = defineProps<{
  area: "actions" | "resources";
  item: PluginCatalogItem;
  actionPluginVersions: PluginCatalogItem[];
  workspaceId: string;
  session: ReturnType<typeof createSessionController>;
  api: PluginAuthoringApi;
}>();
const scope = computed(() => ({ workspaceId: props.workspaceId, pluginId: props.item.id, version: props.item.version }));
const enabled = computed(() => props.item.state === "enabled");
</script>

<template>
  <PluginDefinitionsPage
    v-if="area === 'actions'"
    title="Action 管理"
    :api="api.actions"
    :scope="scope"
    :session="session"
    :enabled="enabled"
  >
    <template #editor="{ draft, readonly, busy, issues, save, publish, close, fork }">
      <ActionAuthoringForm
        :key="draft ? draft.id + ':' + draft.version + ':' + draft.editRevision + ':' + draft.state : 'new'"
        :draft="draft"
        :read-only="readonly"
        :busy="busy"
        :issues="issues"
        :plugin-versions="actionPluginVersions"
        :anchor-operations="item.operations"
        :scope="scope"
        :session="session"
        :enabled="enabled"
        :resources="api.resources"
        @save="save"
        @publish="publish"
        @close="close"
        @fork="fork"
      />
    </template>
  </PluginDefinitionsPage>
  <PluginDefinitionsPage
    v-else
    title="Resource 管理"
    :api="api.resources"
    :scope="scope"
    :session="session"
    :enabled="enabled"
  >
    <template #editor="{ draft, readonly, busy, issues, save, publish, close, fork }">
      <ResourceAuthoringForm
        :key="draft ? draft.id + ':' + draft.version + ':' + draft.editRevision + ':' + draft.state : 'new'"
        :draft="draft"
        :read-only="readonly"
        :busy="busy"
        :issues="issues"
        :scope="scope"
        :session="session"
        :enabled="enabled"
        :preview="api.previewResource"
        @save="save"
        @publish="publish"
        @close="close"
        @fork="fork"
      />
      <ResourceActionReferences
        v-if="draft"
        :key="draft.id + ':' + draft.version"
        :resource="draft"
        :session="session"
        :scope="scope"
        :actions="api.actions"
      />
    </template>
  </PluginDefinitionsPage>
</template>
