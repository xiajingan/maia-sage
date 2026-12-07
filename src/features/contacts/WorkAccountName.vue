<script setup lang="ts">
import { useTemplateRef } from "vue";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkAccountNames } from "./work-account-names";
import { nameSessionGuidance } from "./name-unavailable";

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  getConfig?: AccountResourceApi["getWorkAccountNameConfig"];
  accountId: string;
  terminalId?: string;
}>();
const element = useTemplateRef("name");
const { config, reference, unavailable, failure, browserSessionMissing, reloadRequired, retry } =
  useWorkAccountNames(
    props.controller,
    () => props.getConfig,
    () => props.terminalId
      ? { pageKey: "terminal_binding", accountId: props.accountId, terminalId: props.terminalId }
      : { pageKey: "account_readiness", accountId: props.accountId },
    () => element.value ? [element.value] : [],
  );
</script>

<template>
  <ww-open-data
    v-if="config && reference(accountId)"
    ref="name"
    type="userName"
    :openid="reference(accountId)?.userId"
    :corpid="config.corpId"
  />
  <span
    v-else
    class="muted"
  >
    {{ failure ?? (config ? unavailable(accountId) : getConfig ? "—" : "未启用企微姓名展示") }}
    <span v-if="browserSessionMissing">{{ nameSessionGuidance }}</span>
    <button
      v-if="failure && getConfig"
      type="button"
      class="action-link"
      @click="retry"
    >
      {{ reloadRequired ? "刷新页面" : "重试姓名" }}
    </button>
  </span>
</template>
