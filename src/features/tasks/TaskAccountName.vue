<script setup lang="ts">
import WecomName from "../contacts/WecomName.vue";
import { accountLabel, type useTaskAccountNames } from "./task-account-names";

defineProps<{
  names: ReturnType<typeof useTaskAccountNames>;
  accountId: string;
  label?: string;
}>();
</script>
<template>
  <template v-if="names.reference(accountId)">
    <WecomName
      :active="!!names.config.value"
      :corp-id="names.config.value?.corpId"
      :reference="names.reference(accountId)"
    />
    <small v-if="label && label !== accountId">{{
      accountLabel(accountId, label)
    }}</small>
  </template>
  <bdi v-else>{{ accountLabel(accountId, label) }}</bdi>
</template>
