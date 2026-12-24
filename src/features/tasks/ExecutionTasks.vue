<script setup lang="ts">
import { ref, onMounted, onScopeDispose, watch } from "vue";
import Dialog from "primevue/dialog";
import type { AutomationApi } from "../../api/automation";
import type { ExecutionApi } from "../../api/execution-tasks";
import type { FixedTaskApi, AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import CursorPagination from "../../ui/CursorPagination.vue";
import CreateExecutionTask from "./CreateExecutionTask.vue";
import "../plugins/work-table.css";
import "../automation/automation.css";

const props = defineProps<{
  execution: ExecutionApi;
  assets: AutomationApi;
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  templateChoice?: { id: string; version: number };
  getOptions: FixedTaskApi["getFixedTaskOptions"];
  searchRecipients: FixedTaskApi["searchWecomRecipients"];
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
const emit = defineEmits<{ desktop: [id: string] }>();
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
function created(id: string, desktop: boolean) {
  creating.value = false;
  if (desktop) {
    emit("desktop", id);
    return;
  }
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
    aria-label="模板任务"
  >
    <div class="actions">
      <h2>模板任务</h2>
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
    </div>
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
      正在读取模板任务…
    </p>
    <p
      v-if="tasks.failure.value"
      role="alert"
    >
      {{
        tasks.failure.value === "denied"
          ? "当前无法查看模板任务。"
          : "读取模板任务失败，请刷新进度。"
      }}
    </p>
    <template v-if="tasks.result.value">
      <table
        v-if="tasks.result.value.items.length"
        class="work-table"
        aria-label="模板任务清单"
      >
        <thead>
          <tr>
            <th scope="col">
              执行模板
            </th>
            <th scope="col">
              账号
            </th>
            <th scope="col">
              交接进度
            </th>
            <th scope="col">
              创建时间
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="task in tasks.result.value.items"
            :key="task.taskId"
          >
            <td data-key="执行模板">
              <button
                class="text-action"
                @click="open(task.taskId)"
              >
                {{ task.templateName }} · v{{ task.templateVersion }}
              </button><small>{{ task.taskId }}</small>
            </td>
            <td data-key="账号">
              {{ task.accountId }}
            </td>
            <td data-key="交接进度">
              {{ phases[task.status] }} · {{ task.completedCount }} /
              {{ task.targetCount }}
            </td>
            <td data-key="创建时间">
              <time :datetime="task.createdAt">{{
                new Date(task.createdAt).toLocaleString("zh-CN")
              }}</time>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else>
        还没有模板任务，可从正式模板创建。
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
        <table
          class="work-table"
          aria-label="逐位客户结果"
        >
          <thead>
            <tr>
              <th scope="col">
                目标
              </th>
              <th scope="col">
                交接状态
              </th>
              <th scope="col">
                发送状态
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in detail.result.value.items"
              :key="item.targetId"
            >
              <td data-key="目标">
                {{ item.name }}<small>{{ item.targetId }}</small>
              </td>
              <td data-key="交接状态">
                {{ phases[item.status] }}
              </td>
              <td data-key="发送状态">
                {{ sent[item.sendStatus] }}
              </td>
            </tr>
          </tbody>
        </table>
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
