<script setup lang="ts">
import {DetailGroup,InfoCard} from "../../ui";
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed } from "vue";
import type { GetTerminalResponse } from "maia-mud-client";
import type { AccountResourceApi } from "../../api/mud";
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
}>();
const verification = computed(() => terminalVerificationStatus(props.terminal, props.current));
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});
const date = (value: string) => dateFormat.format(new Date(value));
const capabilityLabels: Record<string, string> = {
  "wecom.send_message": "发送文本消息",
  "wecom.prepare_binding": "准备企微绑定",
  "wecom.fixed_chat_handoff": "核对会话",
};
</script>

<template>
  <InfoCard
    title="运行与配置"
    compact
    icon="settings"
  >
    <template #status>
      <StatusText v-bind="access" />
    </template>
    <DetailGroup facts>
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
    </DetailGroup>
    <DetailGroup
      title="设备信息"
      facts
    >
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
          <RecordList
            inline
            class="terminal-capabilities"
          >
            <RecordItem
              v-for="capability in terminal.capabilities"
              :key="capability"
            >
              {{ capabilityLabels[capability] ?? capability }}
            </RecordItem>
          </RecordList>
        </dd>
        <dd v-else>
          {{ terminal.connection === "unknown" ? "待确认" : "暂无已上报能力" }}
        </dd>
      </div>
    </DetailGroup>
    <DetailGroup
      v-if="terminal.access?.revocation"
      title="接入变更记录"
      facts
    >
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
    </DetailGroup>
  </InfoCard>
</template>
