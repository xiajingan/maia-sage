<script setup lang="ts">
import PageHeader from "../../ui/PageHeader.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import StatusText from "../../ui/StatusText.vue";
import RecordTable from "../../ui/RecordTable.vue";
import RecordRow from "../../ui/RecordRow.vue";
import { useTemplateRef, ref, onMounted, onScopeDispose, watch } from "vue";
import type { taskRoute } from "./route";
import { active, phaseLabel, phaseTones } from "./task-status";
import { useTaskAccountNames } from "./task-account-names";
import TaskAccountName from "./TaskAccountName.vue";
import TaskAccountNameStatus from "./TaskAccountNameStatus.vue";
import {
  restoreListPosition,
  withPaginationFocus,
  type ListPosition,
} from "../../ui/pagination-focus";
import type { AutomationApi } from "../../api/automation";
import type { ExecutionApi } from "../../api/execution-tasks";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import CursorPagination from "../../ui/CursorPagination.vue";
import ExecutionTaskDetail from "./ExecutionTaskDetail.vue";
import CreateExecutionTask from "./CreateExecutionTask.vue";
import "../automation/automation.css";

const props = defineProps<{
  execution: ExecutionApi;
  assets: AutomationApi;
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  route: NonNullable<ReturnType<typeof taskRoute>>;
  position?: ListPosition;
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
const tasks = useWorkspaceRead<Awaited<ReturnType<ExecutionApi["list"]>>>(
  props.controller,
  props.workspaceId,
);
const emit = defineEmits<{
  open: [target: string, position: ListPosition];
  back: [];
  created: [id: string];
}>();
const root = useTemplateRef("root");
const cursor = ref<string>();
const base = "/workspaces/" + props.workspaceId + "/tasks";
const names = useTaskAccountNames(
  props,
  () =>
    props.route.page === "list"
      ? (tasks.result.value?.items.map((task) => task.accountId) ?? [])
      : [],
  () => root.value,
);
function open(event: globalThis.MouseEvent, id: string) {
  if (
    event.button ||
    event.ctrlKey ||
    event.shiftKey ||
    event.metaKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  emit("open", base + "/" + id, { itemId: id, cursor: cursor.value });
}
function load(next?: string, retain = false) {
  if (!retain) tasks.clear();
  cursor.value = next;
  return tasks.read(
    (token, signal) => props.execution.list(token, signal, next),
    retain,
  );
}

function page(next?: string) {
  return withPaginationFocus(
    () => load(next),
    () => root.value,
  );
}
let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
watch([tasks.busy, tasks.result, () => props.route.page], () => {
  globalThis.clearTimeout(timer);
  if (
    props.route.page === "list" &&
    !tasks.busy.value &&
    !tasks.failure.value &&
    tasks.result.value?.items.some(
      (t) => active(t.status) || t.pendingConfirmation,
    )
  ) {
    timer = globalThis.setTimeout(() => void load(cursor.value, true), 4000);
  }
});
onScopeDispose(() => globalThis.clearTimeout(timer));
function visit() {
  if (props.route.page !== "list") return tasks.cancel();
  const position = props.position;
  const samePage = cursor.value === position?.cursor;
  if (position && samePage)
    void restoreListPosition(() => root.value, position);
  void load(position?.cursor, samePage);
}
onMounted(visit);
watch(() => props.route.page, visit);
</script>
<template>
  <CreateExecutionTask
    v-if="route.page === 'create'"
    :key="route.templateId"
    :execution="execution"
    :assets="assets"
    :controller="controller"
    :workspace-id="workspaceId"
    :template-choice="route.templateId"
    :get-name-config="getNameConfig"
    @created="emit('created', $event)"
    @close="emit('back')"
  />
  <ExecutionTaskDetail
    v-else-if="route.taskId"
    :key="route.taskId"
    :task-id="route.taskId"
    :execution="execution"
    :controller="controller"
    :workspace-id="workspaceId"
    :get-name-config="getNameConfig"
    @back="emit('back')"
  />
  <section
    v-else
    ref="root"
    tabindex="-1"
    class="panel asset-panel"
    aria-label="任务"
  >
    <PageHeader
      compact
      title="任务"
    />
    <ListToolbar
      label="任务列表"
      :count="
        tasks.result.value
          ? '本页 ' + tasks.result.value.items.length + ' 项'
          : undefined
      "
    >
      <template #actions>
        <button
          :disabled="tasks.busy.value"
          @click="load(cursor, true)"
        >
          刷新进度
        </button>
        <button
          class="primary"
          data-list-action="create"
          @click="emit('open', base + '/create', { itemId: 'create', cursor })"
        >
          创建任务
        </button>
      </template>
    </ListToolbar>
    <p
      v-if="tasks.busy.value && !tasks.result.value"
      role="status"
    >
      正在读取任务…
    </p>
    <p
      v-if="tasks.failure.value"
      role="alert"
    >
      {{
        tasks.failure.value === "denied"
          ? "当前无法查看任务。"
          : "读取任务失败，请刷新进度。"
      }}
    </p>
    <TaskAccountNameStatus :names="names" />
    <template v-if="tasks.result.value">
      <RecordTable
        v-if="tasks.result.value.items.length"
        :columns="{
          identity: '执行模板',
          account: '账号',
          progress: '完成进度',
          date: '创建时间',
        }"
        stacked
        aria-label="任务清单"
      >
        <RecordRow
          v-for="task in tasks.result.value.items"
          :key="task.taskId"
        >
          <template #identity>
            <a
              :href="base + '/' + task.taskId"
              :data-list-action="task.taskId"
              @click="open($event, task.taskId)"
            >
              {{ task.templateName }}
            </a>
            <small>{{
              task.purpose === "customer_followup" ? "客户跟进" : "企微单聊"
            }}</small>
          </template>
          <template #account>
            <TaskAccountName
              :names="names"
              :account-id="task.accountId"
            />
            <small v-if="task.terminalOffline">终端离线</small>
          </template>
          <template #progress>
            <StatusText
              :label="
                phaseLabel(
                  task.status,
                  task.purpose === 'customer_followup',
                  task.stopReason,
                )
              "
              :tone="phaseTones[task.status]"
            />
            · {{ task.completedCount }} /
            {{ task.targetCount }}
            <small v-if="task.failedCount">失败 {{ task.failedCount }} 项</small>
            <small v-if="task.reviewCount">待核对 {{ task.reviewCount }} 项</small>
          </template>
          <template #date>
            <time :datetime="task.createdAt">{{
              new Date(task.createdAt).toLocaleString("zh-CN")
            }}</time>
          </template>
        </RecordRow>
      </RecordTable>
      <p v-else>
        还没有任务，可从已发布模板创建。
      </p>
      <CursorPagination
        :has-first="!!cursor"
        :has-next="!!tasks.result.value.nextCursor"
        :busy="tasks.busy.value"
        @first="page()"
        @next="page(tasks.result.value.nextCursor)"
      />
    </template>
  </section>
</template>
