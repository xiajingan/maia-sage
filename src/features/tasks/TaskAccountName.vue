<script setup lang="ts">
import WecomName from "../contacts/WecomName.vue";
import type { useTaskAccountNames } from "./task-account-names";

defineOptions({ inheritAttrs: false });
defineProps<{
  names: ReturnType<typeof useTaskAccountNames>;
  accountId: string;
}>();
</script>
<template>
  <template v-if="names.reference(accountId)">
    <WecomName
      :active="!!names.config.value"
      :corp-id="names.config.value?.corpId"
      :reference="names.reference(accountId)"
    />
  </template>
  <bdi v-else>{{ names.fallback(accountId) }}</bdi>
</template>
