<script setup lang="ts">
import Button from "primevue/button";
import { ref, watch } from "vue";
import type { FixedTaskApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import ListSearch from "../../ui/ListSearch.vue";
import CursorPagination from "../../ui/CursorPagination.vue";

type Search = FixedTaskApi["searchWecomRecipients"];
type Page = Awaited<ReturnType<Search>>;

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  accountId: string;
  search: Search;
  originalTargetId?: string;
  disabled: boolean;
}>();
const selected = defineModel<Page["items"][number] | undefined>({ required: true });
const kind = defineModel<Parameters<Search>[1]["kind"]>("kind", { required: true });
const query = ref("");
const cursor = ref<string>();
const { result, busy, failure, read, clear } = useWorkspaceRead<Page>(
  props.controller, props.workspaceId,
);

function reset() {
  clear();
  cursor.value = undefined;
  selected.value = undefined;
}
watch(query, reset, { flush: "sync" });
watch([kind, () => props.accountId], () => {
  query.value = "";
  reset();
}, { flush: "sync" });

function searchPage(next?: string) {
  if (busy.value || props.disabled || !props.accountId) return;
  reset();
  cursor.value = next;
  const body = { accountId: props.accountId, kind: kind.value, q: query.value.trim(), cursor: next };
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
    <legend>收件人</legend>
    <p v-if="originalTargetId">
      本次只能核对原收件人 · {{ originalTargetId }}
    </p>
    <p
      v-if="kind === 'internal'"
      role="status"
    >
      无法核验内部同事的会话身份时，终端不会填入或自动发送消息。仅在任务提示“未自动完成”后，请本人核对会话和发送记录，再在企微手动发送。
    </p>
    <div class="actions">
      <select
        v-model="kind"
        aria-label="收件人类型"
      >
        <option value="external">
          跟进的外部客户
        </option>
        <option value="internal">
          内部同事
        </option>
      </select>
      <ListSearch
        v-model="query"
        :label="kind === 'external' ? '客户名称或备注' : '成员标识或职位'"
        :max-length="80"
        autocomplete="off"
        @keydown.enter="searchOnEnter"
      />
      <Button
        type="button"
        label="搜索收件人"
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
      正在查找收件人…
    </p>
    <div v-else-if="failure">
      <p role="alert">
        {{ failure === 'denied' ? '当前账号无法读取收件人，请核对账号。' : '暂时无法读取收件人。' }}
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
        {{ result.items.length ? '本页 ' + result.items.length + ' 位，请核对备注或标识后选择。' : '没有匹配的收件人，请修改关键词或切换类型。' }}
      </p>
      <label
        v-for="item in result.items"
        :key="item.targetId"
        class="recipient"
      >
        <input
          v-model="selected"
          type="radio"
          name="wecom-recipient"
          :value="item"
          :disabled="!!originalTargetId && item.targetId !== originalTargetId"
          required
        >
        <span><bdi>{{ item.label }}</bdi><template v-if="item.remark"> · <bdi>{{ item.remark }}</bdi></template> · {{ item.targetId }}</span>
      </label>
      <CursorPagination
        :has-first="!!cursor"
        :has-next="!!result.nextCursor"
        :busy="busy"
        first-label="返回收件人首页"
        next-label="下一页收件人"
        @first="searchPage()"
        @next="searchPage(result.nextCursor)"
      />
    </template>
    <p v-else>
      留空搜索可浏览当前账号的收件人。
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
.recipients p { margin: 0; }
.recipients .actions { margin-block-start: 0; }
.recipients :is(select, input[type="search"]) {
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
.recipient {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  overflow-wrap: anywhere;
  min-block-size: var(--control-height);
}
.recipient:has(:checked) {
  background: var(--color-soft);
  outline: var(--line-thin) solid var(--color-action);
}
</style>
