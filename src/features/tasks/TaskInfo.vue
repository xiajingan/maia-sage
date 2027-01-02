<script setup lang="ts">
import { phaseNames, type ExecutionPhase } from "../automation/execution-phase";
import { computed } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import type { Template } from "../../api/automation";
import type { TaskExecutionApi } from "../../api/mud";
import TemplateInfo from "../automation/TemplateInfo.vue";
import MemberProfileName from "../contacts/MemberProfileName.vue";
import { phaseLabel, phaseTones } from "./task-status";

type View = Awaited<ReturnType<TaskExecutionApi["getWecomTaskExecution"]>>;
const props = defineProps<{
  phase: ExecutionPhase;
  item: Template["components"][number];
  source: NonNullable<View["currentTask"] | View["currentForm"]>;
  grant?: GetWecomAccountProfileResponse["name"];
}>();

function knownStatus(status?: string): status is keyof typeof phaseTones {
  return !!status && Object.hasOwn(phaseTones, status);
}
const value = computed(() => {
  const { source, item } = props;
  if (item.field === "execution_phase") return source.focusPages ? "" : phaseNames[props.phase];
  if (item.field === "task_name") return source.name;
  if (item.field === "customer") return source.recipient;
  if (item.field === "task_status" && knownStatus(source.taskStatus))
    return phaseLabel(source.taskStatus, "mode" in source);
  return "—";
});
</script>

<template>
  <TemplateInfo
    :item="item"
    :value="value"
  >
    <template
      v-if="item.field === 'account'"
      #default
    >
      <MemberProfileName :grant="grant" />
    </template>
  </TemplateInfo>
</template>
