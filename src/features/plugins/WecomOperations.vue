<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue";
import { sectionPath } from "./plugin-route";
const props = defineProps<{
  workspaceId: string;
  instanceId: string;
  returnOperationId?: string;
}>();
defineEmits<{
  source: [event: globalThis.MouseEvent, path: string, itemId: string];
}>();
const path =
  sectionPath(props.workspaceId, "operations") +
  "/instances/" +
  props.instanceId;
const link = useTemplateRef("link");
onMounted(() => {
  if (
    props.returnOperationId &&
    globalThis.document.activeElement === globalThis.document.body
  )
    link.value?.focus();
});
</script>
<template>
  <a
    ref="link"
    class="action-link"
    :href="path"
    @click="$emit('source', $event, path, 'wecom-operation:list')"
  >查看可用操作</a>
</template>
