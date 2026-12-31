<script setup lang="ts">
import { nameSessionGuidance } from "../contacts/name-unavailable";
import type { useTaskAccountNames } from "./task-account-names";

defineProps<{ names: ReturnType<typeof useTaskAccountNames> }>();
</script>

<template>
  <p
    v-if="names.failure.value || names.missing()"
    role="status"
  >
    {{ names.failure.value || "部分账号姓名暂不可用。" }}
    <span v-if="names.browserSessionMissing.value">{{
      nameSessionGuidance
    }}</span>
    <button
      type="button"
      class="action-link"
      @click="names.retry"
    >
      {{ names.reloadRequired.value ? "刷新页面" : "重试姓名" }}
    </button>
  </p>
</template>
