<script setup lang="ts">
import PageHeader from "../../ui/PageHeader.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import StatusText from "../../ui/StatusText.vue";
import RecordTable from "../../ui/RecordTable.vue";
import RecordRow from "../../ui/RecordRow.vue";
import { computed, ref, onMounted, onScopeDispose, watch } from "vue";
import Dialog from "primevue/dialog";
import type { AutomationApi } from "../../api/automation";
import type { ExecutionApi } from "../../api/execution-tasks";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import CursorPagination from "../../ui/CursorPagination.vue";
import CancelFollowup from "./CancelFollowup.vue";
import CreateExecutionTask from "./CreateExecutionTask.vue";
import "../automation/automation.css";

const props = defineProps<{
  execution: ExecutionApi;
  assets: AutomationApi;
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  templateChoice?: string;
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
const failuresOnly = ref(false);
const failed = computed(() => detail.result.value?.items.filter(item => item.status === "failed") ?? []);
const reasons = {
  preparation_failed: "执行准备未完成",
  before_steps: "首个步骤执行前中断",
  before_submit: "提交前执行中断",
  rejected: "业务服务未受理提交",
  unconfirmed: "结果尚未确认，后续目标暂停",
};
const cursor = ref<string>();
const isFollowup = computed(
  () => detail.result.value?.purpose === "customer_followup",
);
const active = (status: string) =>
  ["queued", "running", "needs_attention"].includes(status);
function refresh() {
  void load(cursor.value, true);
  if (selected.value) void open(selected.value, true);
}
const phases = {
  cancelled: "已取消",
  expired: "已到期",
  partial_success: "部分完成",
  queued: "排队中",
  running: "执行中",
  completed: "已交接",
  failed: "交接失败",
  needs_attention: "需关注",
  review: "待核对",
};
function phaseLabel(
  status: keyof typeof phases,
  followup: boolean,
  stopReason?: "expired" | "cancelled",
) {
  if (!followup) return phases[status];
  const label =
    status === "completed"
      ? "已提交"
      : status === "failed"
        ? stopReason ? "未完成" : "执行失败"
        : phases[status];
  return stopReason && label !== phases[stopReason]
    ? label + " · " + phases[stopReason]
    : label;
}
const phaseTones = {
  cancelled: "neutral",
  expired: "neutral",
  partial_success: "warning",
  queued: "neutral",
  running: "info",
  completed: "success",
  failed: "danger",
  needs_attention: "warning",
  review: "warning",
} as const;
const sentTones = {
  unknown: "neutral",
  sent: "success",
  not_sent: "warning",
} as const;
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
    failuresOnly.value = false;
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
    !!current &&
    (active(current.status) ||
      current.pendingConfirmation ||
      (remainingChecks > 0 &&
        current.items.some((item) => item.sendStatus === "unknown")));
  const refreshList =
    !tasks.failure.value &&
    tasks.result.value?.items.some(
      (t) => active(t.status) || t.pendingConfirmation,
    );
  if (
    !tasks.busy.value &&
    !detail.busy.value &&
    (refreshDetails || refreshList)
  ) {
    timer = globalThis.setTimeout(() => {
      if (refreshList) void load(cursor.value, true);
      if (refreshDetails) {
        if (current && !active(current.status)) remainingChecks--;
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
            <button
              class="text-action"
              @click="open(task.taskId)"
            >
              {{ task.templateName }}
            </button><small>{{ task.taskId }}</small>
            <small v-if="task.purpose === 'customer_followup'">{{ task.followupMode === "automatic" ? "自动填写" : "本人填写" }}</small>
          </template>
          <template #account>
            {{ task.accountId }}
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
    :header="isFollowup ? '客户跟进记录' : '任务交接与发送状态'"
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
          {{ detail.result.value.templateName }}
        </h2>
        <p>
          账号 {{ detail.result.value.accountId }} ·
          <template v-if="isFollowup">
            {{ detail.result.value.followupMode === "automatic" ? "自动填写" : "本人填写" }} ·
          </template>
          {{ isFollowup ? "已提交" : "已交接" }}
          {{ detail.result.value.completedCount }} /
          {{ detail.result.value.targetCount }}
        </p>
        <template v-if="isFollowup">
          <p>
            <StatusText
              :tone="phaseTones[detail.result.value.status]"
              :label="
                phaseLabel(
                  detail.result.value.status,
                  true,
                  detail.result.value.stopReason,
                )
              "
            />
            <span v-if="detail.result.value.expiresAt">
              · 截止到
              {{
                new Date(detail.result.value.expiresAt).toLocaleString("zh-CN")
              }}</span>
            <span v-if="detail.result.value.stoppedAt">
              · 结束于
              {{
                new Date(detail.result.value.stoppedAt).toLocaleString("zh-CN")
              }}</span>
          </p>
          <p
            v-if="detail.result.value.pendingConfirmation"
            role="status"
          >
            正在核对原提交结果。
          </p>
          <CancelFollowup
            v-if="
              active(detail.result.value.status) &&
                !detail.result.value.stopReason
            "
            :key="selected"
            :controller="controller"
            :task-id="selected"
            :execution="execution"
            :workspace-id="workspaceId"
            @refresh="refresh"
          />
        </template>
        <div
          v-if="failed.length"
          class="actions"
          role="group"
          aria-label="筛选执行结果"
        >
          <button :aria-pressed="!failuresOnly" @click="failuresOnly = false">
            全部目标 · {{ detail.result.value.targetCount }}
          </button>
          <button :aria-pressed="failuresOnly" @click="failuresOnly = true">
            失败队列 · {{ failed.length }}
          </button>
          <small>已失败的目标不会自动重试。</small>
        </div>
        <RecordTable
          :columns="
            isFollowup
              ? { identity: '目标', handover: '进度', sent: '跟进记录' }
              : { identity: '目标', handover: '交接状态', sent: '发送状态' }
          "
          stacked
          aria-label="逐位客户结果"
        >
          <RecordRow
            v-for="item in failuresOnly && failed.length ? failed : detail.result.value.items"
            :key="item.targetId"
          >
            <template #identity>
              {{ item.name }}<small>{{ item.targetId }}</small>
            </template>
            <template #handover>
              <StatusText
                :label="phaseLabel(item.status, isFollowup)"
                :tone="phaseTones[item.status]"
              />
              <small v-if="item.reason">{{ reasons[item.reason] }}</small>
            </template>
            <template #sent>
              <template v-if="isFollowup">
                <template v-if="item.followup">
                  <p class="notes">
                    {{ item.followup.notes }}
                  </p>
                  <small>{{
                    item.followup.needsFollowUp
                      ? "需要后续跟进"
                      : "无需后续跟进"
                  }}
                    ·
                    {{
                      new Date(item.followup.submittedAt).toLocaleString(
                        "zh-CN",
                      )
                    }}</small>
                </template>
                <span v-else>暂无可见记录</span>
              </template>
              <StatusText
                v-else-if="item.sendStatus"
                :label="sent[item.sendStatus]"
                :tone="sentTones[item.sendStatus]"
              />
            </template>
          </RecordRow>
        </RecordTable>
        <small v-if="isFollowup">仅展示已提交且有权查看的记录。草稿仅填写人可见。</small>
        <small v-else>已交接表示正文已填入聊天输入框。是否发出以发送状态为准。</small>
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
<style scoped>
.notes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
