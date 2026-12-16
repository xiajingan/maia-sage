<script setup lang="ts">
import type { Action, Resource } from "./action-flow";
import { sectionPath } from "./plugin-route";
import { protectedTitles } from "./legacy-action";
import { adaptation } from "./work-move";
const props = defineProps<{
  workspaceId: string;
  pluginId: string;
  actions: Action[];
  source: NonNullable<Resource["builtinSource"]>;
  definition: Resource["definition"];
}>();
const emit = defineEmits<{
  open: [event: globalThis.MouseEvent, path: string];
}>();
const path = (id: string) =>
  sectionPath(props.workspaceId, "actions", props.pluginId, id);
const action = (id: string) =>
  props.actions.find((a) => a.id === id)?.definition;
function stepName(id: string, key: string) {
  const step = action(id)?.steps.find((s) => s.id === key);
  return (
    (Object.hasOwn(protectedTitles, key) ? protectedTitles[key] : undefined) ||
    step?.name ||
    (step && "type" in step ? protectedTitles[step.type] : undefined) ||
    key
  );
}
</script>
<template>
  <section
    class="panel notice flow-column"
    aria-label="内置资源详情"
  >
    <h2>初始资源 · 可引用</h2>
    <p>在动作的参数映射中选择此版本，发布后随插件安装。原始文件只读。</p>
    <p>{{ source.file }} · {{ adaptation(definition) }}</p>
    <template v-if="definition.content.type === 'image'">
      <img
        v-for="(png, index) in [
          definition.content.png,
          ...(definition.content.variants ?? []),
        ]"
        :key="index"
        :src="'data:image/png;base64,' + png"
        :alt="definition.name + (index ? ' 变体 ' + index : ' 主图')"
      >
    </template>
    <template v-else>
      <svg
        role="img"
        aria-label="区域比例"
        viewBox="0 0 100 60"
      >
        <rect
          width="100"
          height="60"
          fill="var(--color-line)"
        />
        <rect
          :x="definition.content.x_ratio * 100"
          :y="definition.content.y_ratio * 60"
          :width="definition.content.w_ratio * 100"
          :height="definition.content.h_ratio * 60"
          fill="var(--color-action)"
        />
      </svg>
      <p>
        左 {{ definition.content.x_ratio }} · 上
        {{ definition.content.y_ratio }} · 宽 {{ definition.content.w_ratio }} ·
        高 {{ definition.content.h_ratio }}
      </p>
    </template>
    <h3>初始版本中的使用位置</h3>
    <div
      v-for="use in source.uses"
      :key="use.actionId"
      class="flow-route"
    >
      <a
        v-if="action(use.actionId)"
        :href="path(use.actionId)"
        @click="emit('open', $event, path(use.actionId))"
      >{{ action(use.actionId)?.name }}</a>
      <span v-else>动作 {{ use.actionId }}</span>
      <span>{{
        use.stepIds.map((key) => stepName(use.actionId, key)).join("、")
      }}</span>
    </div>
    <details v-if="source.digest">
      <summary>文件摘要</summary>
      <code>{{ source.digest }}</code>
    </details>
  </section>
</template>
<style scoped>
img,
svg {
  max-inline-size: 100%;
  max-block-size: var(--workspace-sidebar-width);
}
</style>
