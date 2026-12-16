<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import type { Action, Flow, Operation, Resource } from "./action-flow";
import { legacySteps } from "./legacy-action";
import { publicOperations } from "./work-labels";
import LegacyStepMappings from "./LegacyStepMappings.vue";
import ActionFlowEditor from "./ActionFlowEditor.vue";
const props = defineProps<{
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
const firstLegacy = computed(() =>
  flow.value.builtin
    ? flow.value.steps.find(
        (s) =>
          s.kind === "operation" &&
          legacySteps.match(
            s,
            props.operations.find((op) => op.id === s.type),
          ),
      )?.id
    : undefined,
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
    :operations="publicOperations(operations, !flow.kind)"
    :fragments="fragments"
    :resources="resources"
    :read-only="readOnly"
    :problems="problems"
    :initial-node="firstLegacy"
    :compatibility="flow.builtin ? legacySteps : undefined"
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
