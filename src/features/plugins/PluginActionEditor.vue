<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import type { Action, Flow, Operation, Resource } from "./action-flow";
import { protectedFlows } from "./action-entries";
import { legacySteps } from "./legacy-action";
import { publicOperations } from "./work-labels";
import LegacyStepMappings from "./LegacyStepMappings.vue";
import ActionFlowEditor from "./ActionFlowEditor.vue";
defineProps<{
  operations: Operation[];
  fragments?: Action[];
  resources: Resource[];
  stepResources?: Resource[];
  resourcePath?: (id: string) => string;
  actionId?: string;
  readOnly?: boolean;
  problems?: import("../../api/work-plugins").WorkFailure["issues"];
}>();
const flow = defineModel<Flow>({ required: true });
const editor = useTemplateRef("editor");
const context = computed(() =>
  flow.value.builtin ? protectedFlows[flow.value.builtin] : undefined,
);
defineExpose({
  focusIssue: (publishing = true) =>
    editor.value?.focusIssue(publishing) ?? true,
});
</script>
<template>
  <ActionFlowEditor
    ref="editor"
    v-model="flow"
    :operations="publicOperations(operations)"
    :fragments="fragments"
    :resources="resources"
    :read-only="readOnly"
    :problems="problems"
    :context="context"
    :initial-node="context ? flow.steps[0]?.id : undefined"
    :compatibility="context ? legacySteps : undefined"
  >
    <template #legacy="{ step, describe, select }">
      <LegacyStepMappings
        v-model="flow"
        :step="step"
        :describe="describe"
        :action-id="actionId"
        :step-resources="stepResources"
        :resource-path="resourcePath"
        @select="select"
      />
    </template>
  </ActionFlowEditor>
</template>
