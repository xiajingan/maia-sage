<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { GetTerminalResponse, GetTerminalTaskQueueResponse } from "maia-mud-client";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { AccountResourceApi, TerminalAccessApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import StatusText from "../../ui/StatusText.vue";
import WorkAccountName from "../contacts/WorkAccountName.vue";
import TerminalReadinessFacts from "./TerminalReadinessFacts.vue";
import { terminalVerificationStatus, terminalWecomLoginStatus, type TerminalStatus } from "./terminal-list-status";

const props = defineProps<{
  terminal: GetTerminalResponse;
  current: boolean;
  access: TerminalStatus;
  controller: ReturnType<typeof createSessionController>;
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
  getTaskQueue?: TerminalAccessApi["getTerminalTaskQueue"];
  canOpenTask?: boolean;
  publishFixedTaskConfiguration?: TerminalAccessApi["publishFixedTaskConfiguration"];
}>();
const verification = computed(() => terminalVerificationStatus(props.terminal, props.current));
const emit = defineEmits<{ configurationPublished: []; openTask: [taskId: string] }>();
const queue = useWorkspaceRead<GetTerminalTaskQueueResponse>(props.controller, props.controller.state.session!.rootWorkspace.id);
watch(() => [props.terminal, props.current, props.controller.state.session] as const, () => {
  queue.clear();
  const load = props.getTaskQueue;
  if (load && props.current && props.controller.state.session)
    void queue.read((token, signal) => load(token, props.terminal.terminalId, signal));
}, { immediate: true });
const publication = ref<"publishing" | "published" | "failed">();
const publishSignal = new globalThis.AbortController();
onBeforeUnmount(() => publishSignal.abort());
const canPublish = computed(() => !!props.publishFixedTaskConfiguration && props.current &&
  props.terminal.terminalType !== "sandbox" &&
  props.terminal.access?.allowedActions.includes("revoke") &&
  props.terminal.binding?.state === "bound" &&
  (props.terminal.readiness?.configuration.expected?.version ?? 0) <= 2);
const configApplied = computed(() => props.terminal.readiness?.configuration.state === "applied");

async function publishConfiguration() {
  const publish = props.publishFixedTaskConfiguration;
  if (!publish || !canPublish.value || publication.value === "publishing") return;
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
  <section
    v-if="getTaskQueue"
    aria-label="任务队列"
  >
    <h3 class="terminal-detail-heading">
      任务队列
    </h3>
    <dl class="terminal-detail-facts">
      <div>
        <dt>当前可见执行</dt>
        <dd v-if="queue.result.value?.current">
          <button
            v-if="canOpenTask"
            type="button"
            class="text-action"
            @click="emit('openTask', queue.result.value.current.taskId)"
          >
            任务 {{ queue.result.value.current.taskId }}
          </button>
          <span v-else>任务 {{ queue.result.value.current.taskId }}</span>
          · {{ queue.result.value.current.stage === "preparing" ? "准备执行" : "执行中" }}
        </dd>
        <dd v-else>
          {{ queue.result.value ? "暂无可见执行" : queue.busy.value ? "正在读取…" : "暂时无法核实" }}
        </dd>
      </div>
      <div>
        <dt>可见等待数</dt>
        <dd>{{ queue.result.value?.waitingCount ?? (queue.busy.value ? "正在读取…" : "暂时无法核实") }}</dd>
      </div>
    </dl>
  </section>
  <h3 class="terminal-detail-heading">
    运行与配置
  </h3>
  <dl class="terminal-detail-facts">
    <div>
      <dt>接入状态</dt>
      <dd>
        <StatusText v-bind="access" />
      </dd>
    </div>
    <div>
      <dt>企微窗口</dt>
      <dd><StatusText v-bind="terminalWecomLoginStatus(terminal, current)" /></dd>
      <dd
        v-if="terminal.wecomLogin"
        class="muted"
      >
        上次观测于 <time :datetime="terminal.wecomLogin.observedAt">{{ date(terminal.wecomLogin.observedAt) }}</time>
      </dd>
    </div>
    <div v-if="terminal.binding?.state === 'bound'">
      <dt>已绑定的企微账号</dt>
      <dd v-if="verification">
        <StatusText v-bind="verification" />
      </dd>
      <dd
        v-if="!verification"
        class="muted"
      >
        窗口状态无法确认当前账号，执行前还需核验身份。
      </dd>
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
    <TerminalReadinessFacts
      :terminal="terminal"
      :current="current"
    />
    <div v-if="canPublish || publication">
      <dt>固定任务配置</dt>
      <dd>
        <button
          v-if="canPublish"
          type="button"
          class="primary"
          :aria-busy="publication === 'publishing'"
          :disabled="publication === 'publishing'"
          @click="publishConfiguration"
        >
          同步固定任务配置
        </button>
        <p
          v-if="publication"
          role="status"
        >
          {{ { publishing: "正在同步…", published: configApplied ? "Celt 已应用当前配置。" : "配置已发布，等待 Celt 应用。", failed: "暂未确认配置已同步，请刷新状态或重试。" }[publication] }}
        </p>
      </dd>
    </div>
  </dl>
  <h3 class="terminal-detail-heading">
    设备信息
  </h3>
  <dl class="terminal-detail-facts">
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
