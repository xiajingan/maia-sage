<script setup lang="ts">
import { useTemplateRef } from "vue";
import type { Action, Flow, Operation, Resource } from "./action-flow";
import { legacySteps } from "./legacy-action";
import { publicOperations } from "./work-labels";
import LegacyStepMappings from "./LegacyStepMappings.vue";
import ActionFlowEditor from "./ActionFlowEditor.vue";
defineProps<{
  operations: Operation[];
  fragments?: Action[];
  dirty?: boolean;
  fragmentDisabled?: boolean;
  fragmentMessage?: string;
  resources: Resource[];
  stepResources?: Resource[];
  resourcePath?: (id: string) => string;
  actionId?: string;
  readOnly?: boolean;
  initialNode?: string;
  problems?: import("../../api/work-plugins").WorkFailure["issues"];
}>();
const emit = defineEmits<{ fragment: [id: string] }>();
const flow = defineModel<Flow>({ required: true });
const editor = useTemplateRef("editor");
defineExpose({
  focusIssue: (publishing = true) =>
    editor.value?.focusIssue(publishing) ?? true,
});
</script>
<template>
  <ActionFlowEditor
    ref="editor"
    v-model="flow"
    :operations="publicOperations(operations, !flow.kind)"
    :fragments="fragments"
    :dirty="dirty"
    :fragment-disabled="fragmentDisabled"
    :fragment-message="fragmentMessage"
    :resources="resources"
    :read-only="readOnly"
    :initial-node="initialNode"
    :problems="problems"
    :compatibility="flow.builtin ? legacySteps : undefined"
    @fragment="emit('fragment', $event)"
  >
    <template #legacy="{ step, describe }">
      <LegacyStepMappings
        :step="step"
        :describe="describe"
        :action-id="actionId"
        :step-resources="stepResources"
        :resource-path="resourcePath"
      />
    </template>
  </ActionFlowEditor>
</template>
