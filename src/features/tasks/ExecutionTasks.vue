<script setup lang="ts">
import PageHeader from "../../ui/PageHeader.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import StatusText from "../../ui/StatusText.vue";
import RecordTable from "../../ui/RecordTable.vue";
import RecordRow from "../../ui/RecordRow.vue";
import { ref, onMounted, onScopeDispose, watch } from "vue";
import Dialog from "primevue/dialog";
import type { AutomationApi } from "../../api/automation";
import type { ExecutionApi } from "../../api/execution-tasks";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import CursorPagination from "../../ui/CursorPagination.vue";
import CreateExecutionTask from "./CreateExecutionTask.vue";
import "../automation/automation.css";

const props = defineProps<{
  execution: ExecutionApi;
  assets: AutomationApi;
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  templateChoice?: { id: string; version: number };
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
const tasks = useWorkspaceRead<Awaited<ReturnType<ExecutionApi["list"]>>>(
  props.controller,
  props.workspaceId,
);
const detail = useWorkspaceRead<Awaited<ReturnType<ExecutionApi["detail"]>>>(
  props.controller,
  props.workspaceId,
);
const creating = ref(!!props.templateChoice);
const selected = ref("");
const cursor = ref<string>();
const phases = {
  queued: "排队中",
  running: "执行中",
  completed: "已交接",
  failed: "交接失败",
  needs_attention: "需关注",
};
const phaseTones = {
  queued: "neutral",
  running: "info",
  completed: "success",
  failed: "danger",
  needs_attention: "warning",
} as const;
const sentTones = { unknown: "neutral", sent: "success", not_sent: "warning" } as const;
const sent = { unknown: "未知", sent: "已发出", not_sent: "未发出" };
const createdId = ref("");
function load(next?: string, retain = false) {
  if (!retain) tasks.clear();
  cursor.value = next;
  return tasks.read(
    (token, signal) => props.execution.list(token, signal, next),
    retain,
  );
}
let remainingChecks = 8;
function open(id: string, retain = false) {
  if (!retain) {
    detail.clear();
    remainingChecks = 8;
  }
  selected.value = id;
  return detail.read(
    (token, signal) => props.execution.detail(token, id, signal),
    retain,
  );
}
function created(id: string) {
  creating.value = false;
  createdId.value = id;
  void load();
  void open(id);
}
let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
watch([tasks.busy, tasks.result, detail.busy, detail.result, selected], () => {
  globalThis.clearTimeout(timer);
  const current = detail.result.value;
  const refreshDetails =
    selected.value &&
    !detail.failure.value &&
    (current?.status !== "completed" ||
      (remainingChecks > 0 &&
        current.items.some((item) => item.sendStatus === "unknown")));
  const refreshList =
    !tasks.failure.value &&
    tasks.result.value?.items.some((t) => t.status !== "completed");
  if (
    !tasks.busy.value &&
    !detail.busy.value &&
    (refreshDetails || refreshList)
  ) {
    timer = globalThis.setTimeout(() => {
      if (refreshList) void load(cursor.value, true);
      if (refreshDetails) {
        if (current?.status === "completed") remainingChecks--;
        void open(selected.value, true);
      }
    }, 4000);
  }
});
onScopeDispose(() => globalThis.clearTimeout(timer));
onMounted(() => void load());
</script>
<template>
  <section
    class="panel asset-panel"
    aria-label="任务"
  >
    <PageHeader
      compact
      title="任务"
    />
    <ListToolbar
      label="任务列表"
      :count="tasks.result.value ? '本页 ' + tasks.result.value.items.length + ' 项' : undefined"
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
          :disabled="creating"
          @click="
            creating = true;
            createdId = '';
          "
        >
          创建任务
        </button>
      </template>
    </ListToolbar>
    <CreateExecutionTask
      v-if="creating"
      v-bind="props"
      @close="creating = false"
      @created="created"
    />
    <p
      v-if="createdId"
      role="status"
    >
      已创建任务 {{ createdId }}。
    </p>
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
    <template v-if="tasks.result.value">
      <RecordTable
        v-if="tasks.result.value.items.length"
        :columns="{ identity: '执行模板', account: '账号', progress: '交接进度', date: '创建时间' }"
        stacked
        aria-label="任务清单"
      >
        <RecordRow
          v-for="task in tasks.result.value.items"
          :key="task.taskId"
        >
          <template #identity>
            <button
              class="text-action"
              @click="open(task.taskId)"
            >
              {{ task.templateName }} · v{{ task.templateVersion }}
            </button><small>{{ task.taskId }}</small>
          </template>
          <template #account>
            {{ task.accountId }}
          </template>
          <template #progress>
            <StatusText
              :label="phases[task.status]"
              :tone="phaseTones[task.status]"
            /> · {{ task.completedCount }} /
            {{ task.targetCount }}
          </template>
          <template #date>
            <time :datetime="task.createdAt">{{
              new Date(task.createdAt).toLocaleString("zh-CN")
            }}</time>
          </template>
        </RecordRow>
      </RecordTable>
      <p v-else>
        还没有任务，可从正式模板创建。
      </p>
      <CursorPagination
        :has-first="!!cursor"
        :has-next="!!tasks.result.value.nextCursor"
        :busy="tasks.busy.value"
        @first="load()"
        @next="load(tasks.result.value.nextCursor)"
      />
    </template>
  </section>
  <Dialog
    v-if="selected"
    visible
    modal
    class="asset-dialog"
    header="任务交接与发送状态"
    :draggable="false"
    @update:visible="
      selected = '';
      detail.clear();
    "
  >
    <div class="asset-panel">
      <p
        v-if="detail.busy.value && !detail.result.value"
        role="status"
      >
        正在核对各目标结果…
      </p>
      <p
        v-if="detail.failure.value"
        role="alert"
      >
        暂时无法读取任务进度。
      </p>
      <template v-if="detail.result.value">
        <h2>
          {{ detail.result.value.templateName }} · v{{
            detail.result.value.templateVersion
          }}
        </h2>
        <p>
          账号 {{ detail.result.value.accountId }} · 已交接
          {{ detail.result.value.completedCount }} /
          {{ detail.result.value.targetCount }}
        </p>
        <RecordTable
          :columns="{ identity: '目标', handover: '交接状态', sent: '发送状态' }"
          stacked
          aria-label="逐位客户结果"
        >
          <RecordRow
            v-for="item in detail.result.value.items"
            :key="item.targetId"
          >
            <template #identity>
              {{ item.name }}<small>{{ item.targetId }}</small>
            </template>
            <template #handover>
              <StatusText
                :label="phases[item.status]"
                :tone="phaseTones[item.status]"
              />
            </template>
            <template #sent>
              <StatusText
                :label="sent[item.sendStatus]"
                :tone="sentTones[item.sendStatus]"
              />
            </template>
          </RecordRow>
        </RecordTable>
        <small>已交接表示正文已填入聊天输入框。是否发出以发送状态为准。</small>
      </template>
      <button
        :disabled="detail.busy.value"
        @click="open(selected, true)"
      >
        刷新目标状态
      </button>
    </div>
  </Dialog>
</template>
