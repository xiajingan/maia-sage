<script setup lang="ts">
import CustomerPicker from "../../ui/CustomerPicker.vue";
import { ref, watch, useTemplateRef } from "vue";
import { withPaginationFocus } from "../../ui/pagination-focus";
import type { ExecutionApi } from "../../api/execution-tasks";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";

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
const picker = useTemplateRef("picker");
const query = ref("");
const cursor = ref<string>();
const { result, busy, failure, read, clear } = useWorkspaceRead<Page>(
  props.controller,
  props.workspaceId,
);

function reset() {
  clear();
  cursor.value = undefined;
}
watch(query, reset, { flush: "sync" });
watch(failure, (reason) => {
  if (reason === "denied") selected.value = [];
});
watch(
  () => props.accountId,
  (id) => {
    selected.value = [];
    query.value = "";
    reset();
    if (id) void searchPage();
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
  return read(async (token, signal) => {
    const page = await props.search(token, body, signal);
    return {
      ...page,
      items: page.items.map((item) => ({
        ...item,
        label: item.label === item.targetId ? "客户名称暂不可用" : item.label,
      })),
    };
  });
}
function changePage(next?: string) {
  return withPaginationFocus(
    () => searchPage(next),
    () => picker.value,
  );
}
</script>
<template>
  <div
    ref="picker"
    tabindex="-1"
  >
    <CustomerPicker
      v-model="selected"
      v-model:query="query"
      :customers="result?.items"
      :limit="32"
      :disabled="disabled || !accountId"
      :hint="!accountId ? '请先选择执行账号。' : undefined"
      :busy="busy"
      :error="
        failure === 'denied'
          ? '当前账号无法读取客户，请核对账号。'
          : failure
            ? '暂时无法读取客户。'
            : undefined
      "
      :has-first="!!cursor"
      :has-next="!!result?.nextCursor"
      @search="searchPage()"
      @first="changePage()"
      @next="changePage(result?.nextCursor)"
      @retry="changePage(cursor)"
    />
  </div>
</template>
