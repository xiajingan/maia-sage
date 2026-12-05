<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { GetTerminalResponse } from "maia-mud-client";
import type { AccountResourceApi, FixedTaskApi, TerminalAccessApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import WorkAccountName from "../contacts/WorkAccountName.vue";
import TerminalReadinessFacts from "./TerminalReadinessFacts.vue";
import { terminalWecomLoginStatus } from "./terminal-list-status";

const props = defineProps<{
  terminal: GetTerminalResponse;
  current: boolean;
  access: string;
  controller: ReturnType<typeof createSessionController>;
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
  publishFixedTaskConfiguration?: TerminalAccessApi["publishFixedTaskConfiguration"];
  getFixedTaskTrial?: FixedTaskApi["getFixedTaskTrial"];
  submitFixedTaskTrial?: FixedTaskApi["submitFixedTaskTrial"];
}>();
const emit = defineEmits<{ configurationPublished: []; openTask: [taskId: string] }>();
const publication = ref<"publishing" | "published" | "failed">();
const publishSignal = new globalThis.AbortController();
onBeforeUnmount(() => publishSignal.abort());
const canPublish = computed(() => !!props.publishFixedTaskConfiguration && props.current &&
  props.terminal.terminalType !== "sandbox" &&
  props.terminal.access?.allowedActions.includes("revoke") &&
  props.terminal.binding?.state === "bound" &&
  (props.terminal.readiness?.configuration.expected?.version ?? 0) < 2);
const trial = ref<Awaited<ReturnType<FixedTaskApi["getFixedTaskTrial"]>>>();
const trialTaskId = ref<string>();
const submittingTask = ref(false);
const taskMessage = ref("");

onMounted(async () => {
  const preview = props.getFixedTaskTrial;
  if (!preview || props.terminal.binding?.state !== "bound" ||
      !props.terminal.access?.allowedActions.includes("revoke")) return;
  const signal = publishSignal.signal;
  try {
    const result = await props.controller.withAccess(signal, (token) => preview(token, props.terminal.terminalId, signal));
    if (!signal.aborted) trial.value = result;
  } catch {
    // The test is only offered for the configured terminal and its owner.
  }
});

async function createTrialTask() {
  const submit = props.submitFixedTaskTrial;
  if (!submit || submittingTask.value || trialTaskId.value) return;
  const signal = publishSignal.signal;
  submittingTask.value = true;
  taskMessage.value = "";
  try {
    const result = await props.controller.withAccess(signal, (token) => submit(token, props.terminal.terminalId, signal));
    if (signal.aborted || !result) return;
    trialTaskId.value = result.taskId;
    taskMessage.value = "任务已创建。请让终端的企业微信消息主窗口保持在前台，等待 Celt 执行。";
  } catch {
    if (!signal.aborted) taskMessage.value = "暂未确认任务创建，请核对终端的固定任务配置后重试。";
  } finally {
    submittingTask.value = false;
  }
}

async function publishConfiguration() {
  const publish = props.publishFixedTaskConfiguration;
  if (!publish || !canPublish.value || publication.value === "publishing" || publication.value === "published") return;
  publication.value = "publishing";
  const signal = publishSignal.signal;
  try {
    await props.controller.withAccess(signal, (token) => publish(token, props.terminal.terminalId, signal));
    if (signal.aborted) return;
    publication.value = "published";
    emit("configurationPublished");
  } catch {
    if (!signal.aborted) publication.value = "failed";
  }
}
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});
const date = (value: string) => dateFormat.format(new Date(value));
const capabilityLabels: Record<string, string> = {
  "wecom.send_message": "发送文本消息",
  "wecom.prepare_binding": "准备企微绑定",
  "wecom.fixed_chat_handoff": "核对固定任务会话",
};
</script>

<template>
  <dl class="terminal-detail-facts">
    <div>
      <dt>接入状态</dt>
      <dd>{{ access }}</dd>
    </div>
    <div v-if="trial">
      <dt>固定发送测试</dt>
      <dd>
        <p>向「{{ trial.recipient }}」发送「{{ trial.text }}」</p>
        <button
          v-if="trialTaskId"
          type="button"
          @click="emit('openTask', trialTaskId)"
        >
          查看任务
        </button>
        <button
          v-else
          type="button"
          :disabled="submittingTask || !current || (terminal.readiness?.configuration.applied?.version ?? 0) < 2"
          @click="createTrialTask"
        >
          创建 Celt 自动发送任务
        </button>
        <p
          v-if="taskMessage"
          role="status"
        >
          {{ taskMessage }}
        </p>
      </dd>
    </div>
    <div>
      <dt>企微登录</dt>
      <dd>{{ terminalWecomLoginStatus(terminal, current).label }}</dd>
      <dd
        v-if="terminal.wecomLogin"
        class="muted"
      >
        上次观测于 <time :datetime="terminal.wecomLogin.observedAt">{{ date(terminal.wecomLogin.observedAt) }}</time>
      </dd>
    </div>
    <div v-if="terminal.binding?.state === 'bound'">
      <dt>企微账号</dt>
      <dd v-if="terminal.binding.accountId">
        <WorkAccountName
          :key="terminal.binding.accountId"
          :controller="controller"
          :account-id="terminal.binding.accountId"
          :terminal-id="terminal.terminalId"
          :get-config="getNameConfig"
        />
      </dd>
      <dd v-else>
        已绑定，当前无权查看姓名
      </dd>
    </div>
    <div v-if="terminal.displayName">
      <dt>Windows 设备名</dt>
      <dd>{{ terminal.hostname }}</dd>
    </div>
    <div>
      <dt>终端 ID</dt>
      <dd>{{ terminal.terminalId }}</dd>
    </div>
    <div>
      <dt>最后在线</dt>
      <dd>
        <time
          v-if="terminal.lastSeenAt"
          :datetime="terminal.lastSeenAt"
        >
          {{ date(terminal.lastSeenAt) }}
        </time>
        <template v-else>
          待确认
        </template>
      </dd>
    </div>
    <div>
      <dt>Celt 版本</dt>
      <dd>{{ terminal.celtVersion ?? "待确认" }}</dd>
      <dd
        v-if="terminal.minimumCeltVersion"
        class="muted"
      >
        最低 Celt 版本为 {{ terminal.minimumCeltVersion }}。
      </dd>
    </div>
    <div>
      <dt>Windows 版本</dt>
      <dd>{{ terminal.windowsVersion ?? "待确认" }}</dd>
    </div>
    <div>
      <dt>主屏分辨率</dt>
      <dd v-if="terminal.resolution">
        {{ terminal.resolution.width }} × {{ terminal.resolution.height }}
        <p class="muted">
          上报于 <time :datetime="terminal.resolution.observedAt">{{ date(terminal.resolution.observedAt) }}</time>
        </p>
      </dd>
      <dd v-else>
        未上报
      </dd>
    </div>
    <TerminalReadinessFacts
      :terminal="terminal"
      :current="current"
    />
    <div v-if="canPublish || publication">
      <dt>固定任务配置</dt>
      <dd>
        <button
          v-if="canPublish && publication !== 'published'"
          type="button"
          :disabled="publication === 'publishing'"
          @click="publishConfiguration"
        >
          发布固定任务配置
        </button>
        <p
          v-if="publication"
          role="status"
        >
          {{ { publishing: "正在发布…", published: "配置已发布，等待 Celt 应用。", failed: "暂未确认配置已发布，请刷新状态或重试。" }[publication] }}
        </p>
      </dd>
    </div>
    <div>
      <dt>本机能力</dt>
      <dd v-if="terminal.capabilities.length">
        <ul class="terminal-capabilities">
          <li
            v-for="capability in terminal.capabilities"
            :key="capability"
          >
            {{ capabilityLabels[capability] ?? capability }}
          </li>
        </ul>
      </dd>
      <dd v-else>
        {{ terminal.connection === "unknown" ? "待确认" : "暂无已上报能力" }}
      </dd>
    </div>
  </dl>
  <section
    v-if="terminal.access?.revocation"
    class="terminal-audit"
    aria-label="接入变更记录"
  >
    <h3>接入变更记录</h3>
    <dl class="terminal-detail-facts">
      <div>
        <dt>解除时间</dt>
        <dd>
          <time :datetime="terminal.access.revocation.changedAt">
            {{ date(terminal.access.revocation.changedAt) }}
          </time>
        </dd>
      </div>
      <div>
        <dt>操作人 ID</dt>
        <dd>{{ terminal.access.revocation.operatorUserId }}</dd>
      </div>
      <div class="terminal-audit-reason">
        <dt>解除原因</dt>
        <dd>{{ terminal.access.revocation.reason }}</dd>
      </div>
    </dl>
  </section>
</template>
