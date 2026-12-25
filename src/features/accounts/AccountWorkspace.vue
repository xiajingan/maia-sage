<script setup lang="ts">
import ResourceColumns from "../../ui/ResourceColumns.vue";
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import CursorPagination from "../../ui/CursorPagination.vue";
import { withPaginationFocus, type ListPosition } from "../../ui/pagination-focus";
import Button from "primevue/button";
import { computed, onMounted, ref, useTemplateRef } from "vue";
import type { ListAccountsResponse } from "maia-mud-client";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import ResourceRow from "../../ui/ResourceRow.vue";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { useWorkAccountNames } from "../contacts/work-account-names";
import { readNameTime } from "../contacts/name-timing";
import { nameSessionGuidance } from "../contacts/name-unavailable";

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  returnPosition?: ListPosition;
  listAccounts: AccountResourceApi["listAccounts"];
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
const emit = defineEmits<{ terminals: []; openAccount: [accountId: string, cursor?: string, filters?: Omit<ListPosition, "cursor" | "itemId">] }>();
const { result, busy, failure, read } = useWorkspaceRead<ListAccountsResponse>(
  props.controller,
  props.workspaceId,
);
const cursor = ref(props.returnPosition?.cursor);
const search = ref(props.returnPosition?.search ?? "");
const unbound = ref(props.returnPosition?.attentionOnly ?? false);
const matchingAccounts = computed(() => {
  const q = search.value.trim().toLocaleLowerCase();
  return (result.value?.items ?? []).filter(item => !q || item.accountId === q || item.terminal?.name.toLocaleLowerCase().includes(q));
});
const visibleIds = computed(() => new Set(matchingAccounts.value.filter(item => !unbound.value || !item.terminal).map(item => item.accountId)));
const accounts = useTemplateRef("accounts");
let accountReadTiming: { startedAt: number | undefined } | undefined;
const names = useWorkAccountNames(
  props.controller,
  () => props.getNameConfig,
  () => result.value?.items.length
    ? { pageKey: "accounts", accountIds: result.value.items.map((item) => item.accountId) }
    : undefined,
  () => [...(accounts.value?.querySelectorAll("ww-open-data") ?? [])],
  () => {
    const startedAt = accountReadTiming?.startedAt;
    accountReadTiming = undefined;
    return startedAt;
  },
);
async function load(next = cursor.value) {
  if (busy.value) return;
  cursor.value = next;
  const timing = { startedAt: readNameTime() };
  accountReadTiming = timing;
  await read((token, signal) => props.listAccounts(token, next, signal));
  if (accountReadTiming === timing) accountReadTiming = undefined;
}
function turnPage(next?: string) {
  if (busy.value) return;
  cursor.value = next;
  return withPaginationFocus(() => load(), () => accounts.value);
}
onMounted(() => props.returnPosition
  ? withPaginationFocus(() => load(), () => accounts.value, props.returnPosition.itemId)
  : load());
</script>

<template>
  <PageHeader
    compact
    title="账号"
  />
  <section
    ref="accounts"
    tabindex="-1"
    class="panel feature-section accounts-panel"
    aria-label="工作账号"
    :aria-busy="busy"
  >
    <ListToolbar
      v-if="failure !== 'denied'"
      v-model="search"
      label="账号搜索与筛选"
      search-label="本页终端名称或完整账号 ID"
      :count="result ? '本页 ' + visibleIds.size + ' 个账号' : undefined"
    >
      <button
        type="button"
        class="attention-filter"
        :aria-pressed="unbound"
        @click="unbound = !unbound"
      >
        未绑定终端
      </button>
      <template #actions>
        <Button
          :label="failure ? '重试读取' : '刷新账号'"
          severity="secondary"
          outlined
          :disabled="busy"
          @click="load()"
        />
      </template>
    </ListToolbar>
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
      <p v-if="!getNameConfig">
        当前环境未启用企微通讯录姓名展示。
      </p>
      <p
        v-if="names.failure.value"
        role="status"
      >
        {{ names.failure.value }}
        <span v-if="names.browserSessionMissing.value">{{ nameSessionGuidance }}</span>
        <button
          type="button"
          class="action-link"
          @click="names.retry"
        >
          {{ names.reloadRequired.value ? "刷新页面" : "重试姓名" }}
        </button>
      </p>
      <ResourceColumns
        v-if="visibleIds.size"
        identity="账号"
        status="绑定状态"
        metadata="关联终端"
      />
      <RecordList
        class="account-list"
      >
        <RecordItem
          v-for="account in result.items"
          v-show="visibleIds.has(account.accountId)"
          :key="account.accountId"
          class="account-row"
        >
          <ResourceRow>
            <template #identity>
              <h2>
                <ww-open-data
                  v-if="names.config.value && names.reference(account.accountId)"
                  type="userName"
                  :openid="names.reference(account.accountId)?.userId"
                  :corpid="names.config.value.corpId"
                />
                <template v-else>
                  {{ names.config.value ? names.unavailable(account.accountId) : "企微账号" }}
                </template>
              </h2>
            </template>
            <template #status>
              <StatusText
                :label="account.terminal ? '已绑定终端' : '未绑定终端'"
                :tone="account.terminal ? 'success' : 'neutral'"
              />
            </template>
            <template #metadata>
              <p :title="account.terminal?.name">
                {{ account.terminal?.name ?? "—" }}
              </p>
            </template>
            <template #actions>
              <Button
                label="查看状态"
                severity="secondary"
                size="small"
                outlined
                :data-list-action="account.accountId"
                @click="emit('openAccount', account.accountId, cursor, { search, attentionOnly: unbound })"
              />
            </template>
          </ResourceRow>
        </RecordItem>
      </RecordList>
      <p
        v-if="!visibleIds.size"
        class="notice"
      >
        本页没有匹配的账号。可更改筛选或翻页。
      </p>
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
    <CursorPagination
      :has-first="!!cursor"
      :has-next="!!result?.nextCursor"
      :busy="busy"
      @first="turnPage()"
      @next="result?.nextCursor && turnPage(result.nextCursor)"
    />
  </section>
</template>


<style scoped src="./account-list.css"></style>
