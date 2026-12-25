<script setup lang="ts">
import {InfoCard,DetailGroup} from "../../ui";
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import Button from "primevue/button";
import { computed, onMounted } from "vue";
import type { GetAccountReadinessResponse } from "maia-mud-client";
import type { AccountReadinessApi, AccountResourceApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import WorkAccountName from "../contacts/WorkAccountName.vue";

const props = defineProps<{
  getAccount: AccountReadinessApi["getAccountReadiness"];
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  accountId: string;
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
  accountsAvailable?: boolean;
}>();
const emit = defineEmits<{ back: [] }>();
const { result, busy, failure, read } =
  useWorkspaceRead<GetAccountReadinessResponse>(
    props.controller,
    props.workspaceId,
  );
const connection = { online: "在线", offline: "离线", unknown: "待确认" };
const connectionTone = {
  online: "success",
  offline: "warning",
  unknown: "neutral",
} as const;
const login = {
  signed_in: "已登录",
  signed_out: "当前账号未登录，暂不能发送",
  unknown: "登录情况待确认",
  unreported: "未上报登录状态",
};
const runtime = computed(() => {
  const terminal = result.value?.terminal;
  if (!terminal || terminal.runtime.state === "unreported") return "未上报";
  if (terminal.connection !== "online" || terminal.runtime.state === "unknown")
    return "运行情况待确认";
  return terminal.runtime.state === "passed" ? "通过" : "未通过";
});
const checkAction = {
  wecom_unavailable: "可刷新状态，等待终端上报企业微信运行情况。",
  desktop_unavailable: "请核对 Windows 桌面会话。",
  check_unavailable: "请在终端核对 Celt 的运行状态。",
};
const nextSteps = computed(() => {
  const account = result.value;
  if (!account) return [];
  const { terminal, login } = account;
  if (!terminal) return ["可返回终端核对可绑定的设备。"];

  const steps: string[] = [];
  if (terminal.connection === "offline") {
    steps.push("请确认绑定终端已开机并联网，再刷新状态。");
  } else if (
    terminal.connection === "online" &&
    terminal.runtime.state === "failed" &&
    terminal.runtime.reason
  ) {
    steps.push(checkAction[terminal.runtime.reason]);
  }
  if (login.state === "signed_out") {
    steps.push("可刷新状态。如需重新绑定，请在「终端」解除绑定后发起绑定。");
  }
  return steps;
});
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});
const date = (value: string) => dateFormat.format(new Date(value));
function load() {
  return read(async (token, signal) => {
    const account = await props.getAccount(token, props.accountId, signal);
    if (account.accountId !== props.accountId) throw new ApiFailure(0);
    return account;
  });
}
onMounted(() => void load());
</script>

<template>
  <PageHeader
    :title="result ? `企微账号 ${accountId}` : '企微账号状态'"
    focus-title
  >
    <template #breadcrumb>
      <Button
        :label="accountsAvailable ? '返回账号' : '返回终端'"
        text
        @click="emit('back')"
      />
    </template>
    <template #actions>
      <Button
        v-if="failure !== 'denied'"
        :label="failure ? '重试读取' : '刷新状态'"
        severity="secondary"
        outlined
        :disabled="busy"
        @click="load"
      />
    </template>
  </PageHeader>
  <section
    class="panel"
    aria-label="账号状态"
    :aria-busy="busy"
  >
    <div :class="{notice:busy || failure}">
      <div
        v-if="busy"
        role="status"
      >
        <StatusText
          label="正在核对账号状态…"
          tone="info"
        />
      </div>
      <div
        v-else-if="failure"
        role="alert"
      >
        <StatusText
          :label="failure === 'denied' ? '当前无法查看此账号。' : '暂时无法读取此账号，请重试。'"
          :tone="failure === 'denied' ? 'warning' : 'danger'"
        />
      </div>
      <template v-else-if="result">
        <InfoCard icon="account">
          <template #title>
            <h2>
              <WorkAccountName
                v-if="getNameConfig"
                :controller="controller"
                :account-id="accountId"
                :get-config="getNameConfig"
              /><template v-else>
                企业微信
              </template>
            </h2>
          </template>
          <template #status>
            <StatusText
              :label="result.terminal ? '已绑定终端' : '未绑定终端'"
              :tone="result.terminal ? 'success' : 'neutral'"
            />
          </template>
          <section
            v-if="nextSteps.length"
            class="account-next-step"
            aria-labelledby="account-next-step-title"
          >
            <h3 id="account-next-step-title">
              下一步
            </h3>
            <RecordList compact>
              <RecordItem
                v-for="step in nextSteps"
                :key="step"
              >
                {{ step }}
              </RecordItem>
            </RecordList>
          </section>
          <DetailGroup
            facts
            title="设备与登录"
          >
            <div v-if="result.terminal">
              <dt>绑定终端</dt>
              <dd>{{ result.terminal.name }}</dd>
            </div>
            <div v-if="result.terminal">
              <dt>连接</dt>
              <dd>
                <StatusText
                  :label="connection[result.terminal.connection]"
                  :tone="connectionTone[result.terminal.connection]"
                />
                <p
                  v-if="result.terminal.lastSeenAt"
                  class="muted"
                >
                  最后在线
                  <time :datetime="result.terminal.lastSeenAt">{{
                    date(result.terminal.lastSeenAt)
                  }}</time>
                </p>
              </dd>
            </div>
            <div v-if="result.terminal">
              <dt>运行检查</dt>
              <dd>
                {{ runtime }}
                <p
                  v-if="result.terminal.runtime.observedAt"
                  class="muted"
                >
                  上次检查
                  <time :datetime="result.terminal.runtime.observedAt">{{
                    date(result.terminal.runtime.observedAt)
                  }}</time>
                </p>
              </dd>
            </div>
            <div>
              <dt>企微登录状态</dt>
              <dd>
                {{ login[result.login.state] }}
                <p
                  v-if="result.login.observedAt"
                  class="muted"
                >
                  检查于
                  <time :datetime="result.login.observedAt">{{
                    date(result.login.observedAt)
                  }}</time>
                </p>
              </dd>
            </div>
          </DetailGroup>
        </InfoCard>
      </template>
    </div>
  </section>
</template>

<style scoped>
.account-next-step {
  display: grid;
  gap: var(--space-2);
  padding:var(--space-3);background:var(--color-warning-bg);border-radius:var(--radius-control);
}
.account-next-step h3 {
  margin: 0;
  font-size: var(--text-section);
}
</style>
