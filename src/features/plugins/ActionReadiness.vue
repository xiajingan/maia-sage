<script setup lang="ts">
import type { WorkApi } from "../../api/work-plugins";
import type { createSessionController } from "../../auth/session";
import { useActionCheck } from "./action-check";
import ReadinessObservation from "./ReadinessObservation.vue";
import ActionReadinessResult from "./ActionReadinessResult.vue";

import type { stage } from "./action-readiness";

const props = defineProps<{
  api: WorkApi;
  builtin?: keyof typeof stage | undefined;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  pluginId: string;
  pluginVersion: number;
  actionId: string;
  actionVersion: number;
}>();
const { busy, failure, result, expired, refresh } = useActionCheck(
  props.session,
  props.workspaceId,
  () => ({
    api: props.api,
    pluginId: props.pluginId,
    pluginVersion: props.pluginVersion,
    all: false,
    entries: [
      {
        actionId: props.actionId,
        actionVersion: props.actionVersion,
        kind: props.builtin,
      },
    ],
  }),
);
</script>
<template>
  <button
    class="text-action"
    :disabled="busy"
    type="button"
    @click="refresh"
  >
    {{ busy ? "核对中…" : "核对已发布版本" }}
  </button>
  <ReadinessObservation
    :snapshot="result?.snapshot"
    :failure="failure"
    :expired="expired"
  />
  <ActionReadinessResult
    v-if="result"
    :builtin="builtin"
    :result="result.actions.get(actionId)!"
  />
</template>
