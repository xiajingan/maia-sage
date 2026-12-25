<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import Button from "primevue/button";
import { ref, watch } from "vue";
import type { ExecutionApi } from "../../api/execution-tasks";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import ListSearch from "../../ui/ListSearch.vue";
import CursorPagination from "../../ui/CursorPagination.vue";

type Search = ExecutionApi["recipients"];
type Page = Awaited<ReturnType<Search>>;

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  accountId: string;
  search: Search;
  disabled: boolean;
}>();
const selected = defineModel<Page["items"]>({ required: true });
const query = ref("");
const cursor = ref<string>();
const { result, busy, failure, read, clear } = useWorkspaceRead<Page>(
  props.controller,
  props.workspaceId,
);

function checked(id: string) {
  return selected.value.some((t) => t.targetId === id);
}
function toggle(item: Page["items"][number]) {
  if (checked(item.targetId))
    selected.value = selected.value.filter((t) => t.targetId !== item.targetId);
  else if (selected.value.length < 32)
    selected.value = [...selected.value, item];
}
function reset() {
  clear();
  cursor.value = undefined;
}
watch(query, reset, { flush: "sync" });
watch(
  () => props.accountId,
  () => {
    selected.value = [];
    query.value = "";
    reset();
  },
  { flush: "sync" },
);

function searchPage(next?: string) {
  if (busy.value || props.disabled || !props.accountId) return;
  reset();
  cursor.value = next;
  const body: Parameters<Search>[1] = {
    accountId: props.accountId,
    kind: "external",
    q: query.value.trim(),
    cursor: next,
  };
  return read((token, signal) => props.search(token, body, signal));
}

function searchOnEnter(event: globalThis.KeyboardEvent) {
  if (event.isComposing) return;
  event.preventDefault();
  void searchPage();
}
</script>

<template>
  <fieldset
    class="recipients"
    :disabled="disabled || !accountId"
  >
    <legend>外部客户</legend>
    <p role="status">
      已选择 {{ selected.length }} / 32 位客户
    </p>
    <RecordList
      v-if="selected.length"
      inline
      aria-label="已选客户"
    >
      <RecordItem
        v-for="item in selected"
        :key="item.targetId"
      >
        <button
          type="button"
          :aria-label="'移除 ' + item.label + ' ' + item.targetId"
          @click="toggle(item)"
        >
          {{ item.label }} · {{ item.targetId }} ×
        </button>
      </RecordItem>
    </RecordList>
    <div class="actions">
      <ListSearch
        v-model="query"
        label="客户姓名或备注"
        :max-length="80"
        autocomplete="off"
        @keydown.enter="searchOnEnter"
      />
      <Button
        type="button"
        label="搜索客户"
        severity="secondary"
        outlined
        :disabled="busy"
        @click="searchPage()"
      />
    </div>
    <p
      v-if="busy"
      role="status"
    >
      正在查找客户…
    </p>
    <div v-else-if="failure">
      <p role="alert">
        {{
          failure === "denied"
            ? "当前账号无法读取客户，请核对账号。"
            : "暂时无法读取客户。"
        }}
      </p>
      <Button
        type="button"
        label="重试搜索"
        severity="secondary"
        text
        @click="searchPage(cursor)"
      />
    </div>
    <template v-else-if="result">
      <p role="status">
        {{
          result.items.length
            ? "本页 " + result.items.length + " 位，请核对备注或标识后选择。"
            : "没有匹配的客户，请修改关键词或切换账号。"
        }}
      </p>
      <RecordList
        v-if="result.items.length"
        aria-label="客户搜索结果"
      >
        <RecordItem
          v-for="item in result.items"
          :key="item.targetId"
        >
          <label
            class="recipient"
          >
            <input
              type="checkbox"
              :checked="checked(item.targetId)"
              :disabled="selected.length >= 32 && !checked(item.targetId)"
              @change="toggle(item)"
            >
            <span><bdi>{{ item.label }}</bdi><template v-if="item.remark">
              · <bdi>{{ item.remark }}</bdi></template>
              · {{ item.targetId }}</span>
          </label>
        </RecordItem>
      </RecordList>
      <CursorPagination
        :has-first="!!cursor"
        :has-next="!!result.nextCursor"
        :busy="busy"
        first-label="返回客户首页"
        next-label="下一页客户"
        @first="searchPage()"
        @next="searchPage(result.nextCursor)"
      />
    </template>
    <p v-else>
      留空搜索可浏览当前账号的客户。
    </p>
  </fieldset>
</template>

<style scoped>
.recipients {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  min-inline-size: 0;
  padding: var(--space-2) var(--space-3);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
}
.recipients p {
  margin: 0;
}
.recipients .actions {
  margin-block-start: 0;
}
.recipients :deep(input[type="search"]) {
  min-inline-size: 0;
  max-inline-size: 100%;
  min-block-size: var(--control-height);
  padding-inline: var(--space-2);
  border: var(--line-thin) solid var(--color-active-line);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  color: inherit;
  font: inherit;
}
</style>
