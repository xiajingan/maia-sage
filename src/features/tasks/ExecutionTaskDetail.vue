<script setup lang="ts">
import {
  computed,
  onMounted,
  onScopeDispose,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import type { ExecutionApi } from "../../api/execution-tasks";
import type { AccountResourceApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import PageHeader from "../../ui/PageHeader.vue";
import PageNavigation from "../../ui/PageNavigation.vue";
import InfoCard from "../../ui/InfoCard.vue";
import DetailGroup from "../../ui/DetailGroup.vue";
import StatusText from "../../ui/StatusText.vue";
import RecordTable from "../../ui/RecordTable.vue";
import RecordRow from "../../ui/RecordRow.vue";
import CancelFollowup from "./CancelFollowup.vue";
import TaskAccountName from "./TaskAccountName.vue";
import TaskAccountNameStatus from "./TaskAccountNameStatus.vue";
import { useTaskAccountNames } from "./task-account-names";
import { active, phaseLabel, phaseTones } from "./task-status";

const props = defineProps<{
  taskId: string;
  execution: ExecutionApi;
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
defineEmits<{ back: [] }>();

const {
  result: task,
  busy,
  failure,
  read,
} = useWorkspaceRead<Awaited<ReturnType<ExecutionApi["detail"]>>>(
  props.controller,
  props.workspaceId,
);
const root = useTemplateRef("root");
const names = useTaskAccountNames(
  props,
  () => (task.value ? [task.value.accountId] : []),
  () => root.value,
);
const isFollowup = computed(() => task.value?.purpose === "customer_followup");
const failuresOnly = ref(false);
const failed = computed(
  () => task.value?.items.filter((item) => item.status === "failed") ?? [],
);
const reasons = {
  preparation_failed: "执行准备未完成",
  before_steps: "首个步骤执行前中断",
  before_submit: "提交前执行中断",
  rejected: "业务服务未受理提交",
  unconfirmed: "结果尚未确认，后续目标暂停",
};
const sentTones = {
  unknown: "neutral",
  sent: "success",
  not_sent: "warning",
} as const;
const sent = { unknown: "未知", sent: "已发出", not_sent: "未发出" };

function refresh() {
  return read(
    (token, signal) => props.execution.detail(token, props.taskId, signal),
    true,
  );
}
let remainingChecks = 8;
let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
watch([busy, task], () => {
  globalThis.clearTimeout(timer);
  const current = task.value;
  if (!current || busy.value || failure.value) return;
  if (
    active(current.status) ||
    current.pendingConfirmation ||
    (remainingChecks > 0 &&
      current.items.some((item) => item.sendStatus === "unknown"))
  ) {
    timer = globalThis.setTimeout(() => {
      if (!active(current.status)) remainingChecks--;
      void refresh();
    }, 4000);
  }
});
onScopeDispose(() => globalThis.clearTimeout(timer));
onMounted(() => void refresh());
</script>

<template>
  <section
    ref="root"
    aria-label="任务详情"
  >
    <PageHeader
      title="任务详情"
      focus-title
    >
      <template #breadcrumb>
        <PageNavigation
          label="返回任务列表"
          @back="$emit('back')"
        />
      </template>
      <template #actions>
        <button
          :disabled="busy"
          @click="refresh"
        >
          刷新目标状态
        </button>
      </template>
    </PageHeader>
    <div class="asset-panel">
      <p
        v-if="busy && !task"
        role="status"
      >
        正在核对各目标结果…
      </p>
      <p
        v-if="failure"
        role="alert"
      >
        {{
          failure === "denied"
            ? "任务不存在或当前账号无权查看。"
            : "暂时无法读取任务进度，请刷新目标状态。"
        }}
      </p>
      <template v-if="task">
        <InfoCard
          :title="task.templateName"
          icon="tasks"
          class="panel"
        >
          <template #status>
            <StatusText
              :tone="phaseTones[task.status]"
              :label="phaseLabel(task.status, isFollowup, task.stopReason)"
            />
          </template>
          <DetailGroup facts>
            <div>
              <dt>执行账号</dt>
              <dd>
                <TaskAccountName
                  :names="names"
                  :account-id="task.accountId"
                />
                <TaskAccountNameStatus :names="names" />
              </dd>
            </div>
            <div>
              <dt>{{ isFollowup ? "已提交" : "已交接" }}</dt>
              <dd>{{ task.completedCount }} / {{ task.targetCount }} 位客户</dd>
            </div>
            <div>
              <dt>创建时间</dt>
              <dd>
                <time :datetime="task.createdAt">{{
                  new Date(task.createdAt).toLocaleString("zh-CN")
                }}</time>
              </dd>
            </div>
            <div v-if="task.expiresAt">
              <dt>截止时间</dt>
              <dd>{{ new Date(task.expiresAt).toLocaleString("zh-CN") }}</dd>
            </div>
            <div v-if="task.stoppedAt">
              <dt>结束时间</dt>
              <dd>{{ new Date(task.stoppedAt).toLocaleString("zh-CN") }}</dd>
            </div>
          </DetailGroup>
          <p
            v-if="task.terminalOffline"
            role="status"
            class="warning"
          >
            终端离线，请检查终端连接。
          </p>
          <p
            v-if="task.pendingConfirmation"
            role="status"
          >
            正在核对原提交结果。
          </p>
          <div v-if="isFollowup && active(task.status) && !task.stopReason">
            <CancelFollowup
              :controller="controller"
              :task-id="taskId"
              :execution="execution"
              :workspace-id="workspaceId"
              @refresh="refresh"
            />
          </div>
        </InfoCard>
        <h2>{{ isFollowup ? "客户跟进记录" : "交接与发送状态" }}</h2>
        <div
          v-if="failed.length"
          class="actions"
          role="group"
          aria-label="筛选执行结果"
        >
          <button
            :aria-pressed="!failuresOnly"
            @click="failuresOnly = false"
          >
            全部目标 · {{ task.targetCount }}
          </button>
          <button
            :aria-pressed="failuresOnly"
            @click="failuresOnly = true"
          >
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
            v-for="item in failuresOnly && failed.length ? failed : task.items"
            :key="item.targetId"
          >
            <template #identity>
              <bdi>{{
                item.name && item.name !== item.targetId
                  ? item.name
                  : "客户名称暂不可用"
              }}</bdi>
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
    </div>
  </section>
</template>
<style scoped>
.notes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.asset-panel > h2 {
  margin-block-start: var(--space-3);
}
dd small {
  display: block;
}
</style>
