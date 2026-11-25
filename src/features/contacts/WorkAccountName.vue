<script setup lang="ts">
import { useTemplateRef } from "vue";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkAccountNames } from "./work-account-names";

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  getConfig?: AccountResourceApi["getWorkAccountNameConfig"];
  accountId: string;
  terminalId?: string;
}>();
const element = useTemplateRef("name");
const { config, reference, busy, browserSessionMissing, reloadRequired, retry } =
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
    {{ busy ? "正在读取姓名…" : browserSessionMissing ? "姓名展示会话未就绪" : "姓名暂不可用" }}
    <span v-if="browserSessionMissing || reloadRequired">
      可从企业微信管理端打开智能待办应用的业务设置。
    </span>
    <button
      v-if="!busy && getConfig"
      type="button"
      class="action-link"
      @click="retry"
    >
      {{ reloadRequired ? "刷新页面" : "重试姓名" }}
    </button>
  </span>
</template>
