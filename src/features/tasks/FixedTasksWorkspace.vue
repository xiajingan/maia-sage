<script setup lang="ts">
import type { AutomationApi } from "../../api/automation";
import type { ExecutionApi } from "../../api/execution-tasks";
import ExecutionTasks from "./ExecutionTasks.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import ListSearch from "../../ui/ListSearch.vue";
import CursorPagination from "../../ui/CursorPagination.vue";
import {
  withPaginationFocus,
  type ListPosition,
} from "../../ui/pagination-focus";
import Button from "primevue/button";
import {
  computed,
  onMounted,
  onScopeDispose,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import type { AccountResourceApi, FixedTaskApi } from "../../api/mud";
import { type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import WecomName from "../contacts/WecomName.vue";
import { useWorkAccountNames } from "../contacts/work-account-names";
import {
  fixedTaskPath,
  manualSendMessage,
  requiresManualSend,
} from "./fixed-task-read";
type Options = Awaited<ReturnType<FixedTaskApi["getFixedTaskOptions"]>>;
type TaskPage = Awaited<ReturnType<FixedTaskApi["listFixedTasks"]>>;
const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  returnPosition?: ListPosition;
  listTasks(
    ...args: Parameters<FixedTaskApi["listFixedTasks"]>
  ): Promise<TaskPage>;
  getOptions?(
    ...args: Parameters<FixedTaskApi["getFixedTaskOptions"]>
  ): Promise<Options>;
  assets?: AutomationApi;
  execution?: ExecutionApi;
  templateChoice?: { id: string; version: number };
  searchRecipients?: FixedTaskApi["searchWecomRecipients"];
  getNameConfig?(
    ...args: Parameters<AccountResourceApi["getWorkAccountNameConfig"]>
  ): ReturnType<AccountResourceApi["getWorkAccountNameConfig"]>;
}>();
const emit = defineEmits<{
  openTask: [
    taskId: string,
    cursor?: string,
    filters?: Omit<ListPosition, "cursor" | "itemId">,
  ];
}>();
const tasks = useWorkspaceRead<TaskPage>(props.controller, props.workspaceId);
const cursor = ref(props.returnPosition?.cursor);
const search = ref(props.returnPosition?.search ?? "");
const accountSearch = ref(props.returnPosition?.taskAccountSearch ?? "");
const accountIdQuery = computed(() => accountSearch.value.trim());
const invalidAccountId = computed(
  () =>
    Boolean(accountIdQuery.value) &&
    (!/^[1-9]\d{0,18}$/.test(accountIdQuery.value) ||
      BigInt(accountIdQuery.value) > 9223372036854775807n),
);
const status = ref<ListPosition["taskStatus"]>(
  props.returnPosition?.taskStatus,
);
const taskRows = useTemplateRef("taskRows");
const taskList = useTemplateRef("taskList");
const publishedAccountIds = computed(
  () =>
    tasks.result.value?.items.flatMap((item) =>
      item.accountId ? [item.accountId] : [],
    ) ?? [],
);
const names = useWorkAccountNames(
  props.controller,
  () => props.getNameConfig,
  () =>
    publishedAccountIds.value.length
      ? { pageKey: "fixed_tasks", accountIds: publishedAccountIds.value }
      : undefined,
  () => [...(taskRows.value?.querySelectorAll("ww-open-data") ?? [])],
  undefined,
  () => JSON.stringify(tasks.result.value?.items.map(({ taskId }) => taskId)),
);
const statusLabel = {
  queued: "排队中",
  running: "执行中",
  succeeded: "已完成",
  failed: "失败",
  needs_attention: "需要处理",
} satisfies Record<TaskPage["items"][number]["status"], string>;
const statusTone = {
  queued: "info",
  running: "info",
  succeeded: "success",
  failed: "danger",
  needs_attention: "warning",
} as const satisfies Record<TaskPage["items"][number]["status"], string>;
const waitingLabel = {
  terminal_offline: "等待终端上线",
  configuration_pending: "等待终端同步配置",
  terminal_not_ready: "等待终端具备执行条件",
  retry_wait: "准备执行时中断，等待自动重试",
};
const typeLabel = {
  action_flow: "历史动作",
  fixed_test_send: "固定测试发送",
  send_message: "发送文本消息",
};
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});
const formatDate = (value: string) => dateFormat.format(new Date(value));
function load(next = cursor.value, background = false) {
  if (tasks.busy.value || invalidAccountId.value) return;
  cursor.value = next;
  const q = search.value.trim();
  return tasks.read(
    (token, signal) =>
      props.listTasks(
        token,
        {
          cursor: next,
          q: q || undefined,
          status: status.value,
          accountId: accountIdQuery.value || undefined,
        },
        signal,
      ),
    background,
  );
}
function turnPage(next?: string) {
  if (tasks.busy.value) return;
  cursor.value = next;
  return withPaginationFocus(
    () => load(),
    () => taskList.value,
  );
}

function openTask(taskId: string, objectName?: string) {
  emit("openTask", taskId, cursor.value, {
    search: search.value,
    taskAccountSearch: accountSearch.value,
    taskStatus: status.value,
    objectName,
  });
}
watch(
  [() => search.value.trim(), accountIdQuery, status],
  ([q, id], [previousQ, previousId], onCleanup) => {
    cursor.value = undefined;
    tasks.clear();
    if (q === previousQ && id === previousId) {
      void load();
      return;
    }
    const timer = globalThis.setTimeout(() => void load(), 220);
    onCleanup(() => globalThis.clearTimeout(timer));
  },
  { flush: "sync" },
);

let refreshTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
watch([tasks.result, tasks.busy], ([page, reading]) => {
  globalThis.clearTimeout(refreshTimer);
  if (
    !reading &&
    !tasks.failure.value &&
    page?.items.some(
      (task) => task.status === "queued" || task.status === "running",
    )
  )
    refreshTimer = globalThis.setTimeout(
      () => void load(cursor.value, true),
      4000,
    );
});
onScopeDispose(() => globalThis.clearTimeout(refreshTimer));
onMounted(() =>
  props.returnPosition
    ? withPaginationFocus(
        () => load(),
        () => taskList.value,
        props.returnPosition.itemId,
      )
    : load(),
);
</script>

<template>
  <PageHeader
    compact
    title="任务"
    :focus-title="!returnPosition"
  />
  <ExecutionTasks
    v-if="assets && execution && getOptions && searchRecipients"
    :assets="assets"
    :execution="execution"
    :controller="controller"
    :workspace-id="workspaceId"
    :get-options="getOptions"
    :search-recipients="searchRecipients"
    :template-choice="templateChoice"
    :get-name-config="getNameConfig"
    @desktop="openTask"
  />
  <h2>桌面任务与历史记录</h2>
  <section
    ref="taskList"
    tabindex="-1"
    class="panel"
    aria-label="任务列表"
    :aria-busy="tasks.busy.value"
  >
    <ListToolbar
      v-model="search"
      label="任务搜索与筛选"
      search-label="搜索任务名称或完整执行账号 ID"
      :max-length="120"
      :count="
        tasks.result.value
          ? tasks.result.value.totalCount + ' 项任务'
          : undefined
      "
    >
      <ListSearch
        v-model="accountSearch"
        label="按完整执行账号 ID 筛选"
        inputmode="numeric"
        :max-length="19"
        :aria-invalid="invalidAccountId || undefined"
        :aria-describedby="
          invalidAccountId ? 'task-account-query-help' : undefined
        "
      />
      <select
        v-model="status"
        aria-label="任务状态"
      >
        <option :value="undefined">
          全部状态
        </option>
        <option
          v-for="(label, key) in statusLabel"
          :key="key"
          :value="key"
        >
          {{ label }}
        </option>
      </select>
      <button
        type="button"
        class="attention-filter"
        :aria-pressed="status === 'needs_attention'"
        @click="
          status = status === 'needs_attention' ? undefined : 'needs_attention'
        "
      >
        需要处理
        <span v-if="tasks.result.value">{{
          tasks.result.value.needsAttentionCount
        }}</span>
      </button>
      <template #actions>
        <Button
          label="刷新任务"
          severity="secondary"
          outlined
          :disabled="tasks.busy.value || invalidAccountId"
          @click="load()"
        />
      </template>
    </ListToolbar>
    <p
      v-if="invalidAccountId"
      id="task-account-query-help"
      role="alert"
    >
      请输入完整的数字账号 ID，或清空账号条件以查看全部执行账号。
    </p>
    <p
      v-if="tasks.failure.value && tasks.result.value"
      class="notice warning"
      role="status"
    >
      刷新失败，当前显示上次读取的任务与计数。
    </p>
    <p
      v-if="tasks.busy.value && !tasks.result.value"
      class="notice"
      role="status"
    >
      正在读取任务…
    </p>
    <p
      v-else-if="tasks.failure.value && !tasks.result.value"
      class="notice"
      role="alert"
    >
      {{
        tasks.failure.value === "denied"
          ? "当前空间无法访问任务。"
          : "暂时无法读取任务，请刷新。"
      }}
    </p>
    <div
      v-else-if="tasks.result.value?.items.length"
      class="table-scroll"
      tabindex="0"
      role="region"
      aria-label="任务列表"
    >
      <table
        aria-label="任务"
        class="task-table"
      >
        <thead>
          <tr>
            <th scope="col">
              任务名称
            </th>
            <th scope="col">
              执行目标
            </th>
            <th scope="col">
              任务状态
            </th>
            <th scope="col">
              发布时间
            </th>
          </tr>
        </thead>
        <tbody ref="taskRows">
          <tr
            v-for="task in tasks.result.value.items"
            :key="task.taskId"
          >
            <th scope="row">
              <a
                :href="fixedTaskPath(workspaceId, task.taskId)"
                :data-list-action="task.taskId"
                @click.left.exact.prevent="openTask(task.taskId, task.name)"
              >{{ task.name }}</a>
              <small
                v-if="task.name !== typeLabel[task.type]"
                class="task-kind muted"
              >{{ typeLabel[task.type] }}</small>
            </th>
            <td data-column="执行目标">
              <WecomName
                v-if="task.accountId"
                :active="!!names.config.value"
                :corp-id="names.config.value?.corpId"
                :reference="names.reference(task.accountId)"
                :fallback="names.unavailable(task.accountId)"
              />
              <span v-else>终端 {{ task.terminalId }}</span>
            </td>
            <td data-column="状态">
              <StatusText
                v-if="requiresManualSend(task)"
                :label="manualSendMessage"
                tone="warning"
              />
              <StatusText
                v-else
                :label="statusLabel[task.status]"
                :tone="statusTone[task.status]"
              />
              <div
                v-if="task.status === 'queued'"
                class="muted"
              >
                <div v-if="task.waitingReason">
                  {{ waitingLabel[task.waitingReason] }}
                </div>
                截止
                <time :datetime="task.expiresAt">{{
                  formatDate(task.expiresAt)
                }}</time>
              </div>
            </td>
            <td data-column="发布时间">
              <time :datetime="task.createdAt">{{
                formatDate(task.createdAt)
              }}</time>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p
      v-else-if="tasks.result.value"
      class="notice"
    >
      {{
        cursor
          ? "当前页暂无任务。"
          : search.trim() || status
            ? "没有匹配的任务。可修改搜索词或切换状态。"
            : "还没有任务。"
      }}
    </p>
    <CursorPagination
      :has-first="!!cursor"
      :has-next="!!tasks.result.value?.nextCursor"
      :busy="tasks.busy.value"
      @first="turnPage()"
      @next="
        tasks.result.value?.nextCursor &&
          turnPage(tasks.result.value.nextCursor)
      "
    />
  </section>
</template>

<style scoped>
th[scope="row"] {
  background: var(--color-surface);
  color: var(--color-ink);
  font-weight: var(--weight-medium);
  overflow-wrap: anywhere;
}
.table-scroll td {
  overflow-wrap: anywhere;
}
.pagination {
  flex-direction: row;
}
</style>
