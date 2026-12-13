<script setup lang="ts">
import { onMounted } from "vue";
import type { PluginAuthoringArea } from "./plugin-route";
import type { PluginCatalogItem } from "../../api/mud";
import OperationDefinition from "./OperationDefinition.vue";
import StatusText from "../../ui/StatusText.vue";

const props = defineProps<{ item: PluginCatalogItem; managementBase?: string; returningDefinition?: PluginAuthoringArea }>();
const emit = defineEmits<{ openDefinitions: [event: globalThis.MouseEvent, target: string] }>();
onMounted(() => {
  const document = globalThis.document;
  if (props.returningDefinition && (document.activeElement === document.body || document.activeElement?.id === "plugins-title"))
    document.getElementById("plugin-manage-" + props.returningDefinition)?.focus();
});

function focusSection(id: string) {
  globalThis.document.getElementById(id)?.focus();
}
</script>

<template>
  <section
    class="panel feature-section notice plugin-manifest"
    aria-label="版本信息"
  >
    <StatusText
      :label="item.state === 'enabled' ? '已启用' : '未启用'"
      :tone="item.state === 'enabled' ? 'success' : 'neutral'"
    />
    <dl class="terminal-facts">
      <div>
        <dt>来源</dt>
        <dd>
          {{ item.source === "builtin" ? "随 Celt 内置" : "Maia 官方签名" }}
        </dd>
      </div>
      <div>
        <dt>最低 Celt 版本</dt>
        <dd>{{ item.minCeltVersion }}</dd>
      </div>
      <div>
        <dt>清单摘要</dt>
        <dd>
          <code>{{ item.digest }}</code>
        </dd>
      </div>
    </dl>
    <nav
      class="actions"
      aria-label="版本内容"
    >
      <a
        class="action-link"
        href="#plugin-operation"
        @click.prevent="focusSection('plugin-operation')"
      >Operation</a>
      <a
        class="action-link"
        href="#plugin-action"
        @click.prevent="focusSection('plugin-action')"
      >Action</a>
      <a
        class="action-link"
        href="#plugin-resource"
        @click.prevent="focusSection('plugin-resource')"
      >Resource</a>
    </nav>
  </section>
  <section
    class="panel feature-section notice plugin-manifest"
    aria-labelledby="plugin-operation"
  >
    <h2
      id="plugin-operation"
      tabindex="-1"
    >
      Operation
    </h2>
    <ul
      v-if="item.operations.length"
      class="plugin-operations"
    >
      <li
        v-for="operation in item.operations"
        :key="`${operation.id}:${operation.version}`"
      >
        <OperationDefinition
          :operation="operation"
          :min-celt-version="item.minCeltVersion"
        />
      </li>
    </ul>
    <p v-else>
      此版本未包含 Operation。
    </p>
  </section>
  <section
    class="panel feature-section notice plugin-manifest"
    aria-labelledby="plugin-action"
  >
    <h2
      id="plugin-action"
      tabindex="-1"
    >
      Action
    </h2>
    <a
      v-if="managementBase"
      id="plugin-manage-actions"
      class="action-link"
      :href="managementBase + '/actions'"
      @click="emit('openDefinitions', $event, managementBase + '/actions')"
    >Action 管理</a>
    <ul v-if="item.actions.length">
      <li
        v-for="action in item.actions"
        :key="`${action.id}:${action.version}`"
      >
        {{ action.id }} · v{{ action.version }}
      </li>
    </ul>
    <p v-else>
      此版本未包含 Action。
    </p>
  </section>
  <section
    class="panel feature-section notice plugin-manifest"
    aria-labelledby="plugin-resource"
  >
    <h2
      id="plugin-resource"
      tabindex="-1"
    >
      Resource
    </h2>
    <a
      v-if="managementBase"
      id="plugin-manage-resources"
      class="action-link"
      :href="managementBase + '/resources'"
      @click="emit('openDefinitions', $event, managementBase + '/resources')"
    >Resource 管理</a>
    <ul v-if="item.resources.length">
      <li
        v-for="resource in item.resources"
        :key="`${resource.id}:${resource.version}`"
      >
        {{ resource.id }} · v{{ resource.version }} ·
        {{ resource.type === "image" ? "模板图片" : "识别区域" }}
      </li>
    </ul>
    <p v-else>
      此版本未包含 Resource。
    </p>
  </section>
</template>
