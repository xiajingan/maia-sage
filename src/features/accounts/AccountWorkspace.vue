<script setup lang="ts">
import Button from "primevue/button";
import { onMounted, ref, useTemplateRef } from "vue";
import type { ListAccountsResponse } from "maia-mud-client";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { useWorkAccountNames } from "../contacts/work-account-names";

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  listAccounts: AccountResourceApi["listAccounts"];
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
const emit = defineEmits<{ terminals: []; openAccount: [accountId: string] }>();
const { result, busy, failure, read } = useWorkspaceRead<ListAccountsResponse>(
  props.controller,
  props.workspaceId,
);
const cursor = ref<string>();
const accounts = useTemplateRef("accounts");
const names = useWorkAccountNames(
  props.controller,
  () => props.getNameConfig,
  () => result.value?.items.length
    ? { pageKey: "accounts", accountIds: result.value.items.map((item) => item.accountId) }
    : undefined,
  () => [...(accounts.value?.querySelectorAll("ww-open-data") ?? [])],
);
function load(next = cursor.value) {
  if (busy.value) return;
  cursor.value = next;
  return read((token, signal) => props.listAccounts(token, next, signal));
}
function firstPage() {
  cursor.value = undefined;
  void load();
}
onMounted(() => void load());
</script>

<template>
  <PageHeader title="账号">
    <template #actions>
      <Button
        v-if="failure !== 'denied'"
        :label="failure ? '重试读取' : '刷新账号'"
        severity="secondary"
        outlined
        :disabled="busy"
        @click="load()"
      />
    </template>
  </PageHeader>
  <section
    ref="accounts"
    class="panel feature-section accounts-panel"
    aria-label="工作账号"
    :aria-busy="busy"
  >
    <p
      v-if="busy"
      role="status"
    >
      正在读取工作账号…
    </p>
    <p
      v-else-if="failure"
      role="alert"
    >
      {{ failure === "denied" ? "当前空间无法访问工作账号。" : "暂时无法读取工作账号，请重试。" }}
    </p>
    <template v-else-if="result?.items.length">
      <p
        v-if="names.browserSessionMissing.value || names.reloadRequired.value"
        role="status"
      >
        当前浏览器的企微姓名展示会话未就绪。可从企业微信管理端打开智能待办应用的业务设置，再返回重试。
        <button
          type="button"
          class="action-link"
          @click="names.retry"
        >
          {{ names.reloadRequired.value ? "刷新页面" : "重试姓名" }}
        </button>
      </p>
      <p v-else-if="getNameConfig && !names.busy.value && !names.config.value">
        <button
          type="button"
          class="action-link"
          @click="names.retry"
        >
          重试姓名
        </button>
      </p>
      <ul class="terminal-list account-list">
        <li
          v-for="account in result.items"
          :key="account.accountId"
          class="terminal-card"
        >
          <div class="terminal-title">
            <h2>
              <ww-open-data
                v-if="names.config.value && names.reference(account.accountId)"
                type="userName"
                :openid="names.reference(account.accountId)?.userId"
                :corpid="names.config.value.corpId"
              />
              <template v-else>
                {{ names.busy.value ? "正在读取姓名…" : "企微账号 · 姓名暂不可用" }}
              </template>
            </h2>
            <StatusText
              :label="account.terminal ? '已绑定终端' : '未绑定终端'"
              :tone="account.terminal ? 'success' : 'neutral'"
            />
          </div>
          <p>{{ account.terminal ? account.terminal.name : "绑定终端后可以执行任务。" }}</p>
          <Button
            label="查看账号状态"
            severity="secondary"
            outlined
            @click="emit('openAccount', account.accountId)"
          />
        </li>
      </ul>
    </template>
    <p v-else-if="result && cursor">
      当前页暂无账号。
    </p>
    <div v-else-if="result">
      <h2>还没有工作账号</h2>
      <p>选择终端并绑定企微账号，完成后即可在这里查看。</p>
      <Button
        label="选择终端"
        @click="emit('terminals')"
      />
    </div>
    <div
      v-if="cursor || result?.nextCursor"
      class="actions"
    >
      <Button
        v-if="cursor"
        label="返回第一页"
        severity="secondary"
        text
        :disabled="busy"
        @click="firstPage"
      />
      <Button
        v-if="result?.nextCursor"
        label="下一页"
        severity="secondary"
        outlined
        :disabled="busy"
        @click="load(result.nextCursor)"
      />
    </div>
  </section>
</template>


<style scoped>
.accounts-panel {
  padding: var(--space-4);
}
.account-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.account-list + .actions {
  margin-top: var(--space-4);
}
</style>
