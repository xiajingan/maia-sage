<script setup lang="ts">
import { computed, onMounted } from "vue";
import type { GetAccountReadinessResponse } from "maia-mud-client";
import type { AccountReadinessApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";

const props = defineProps<{
  getAccount: AccountReadinessApi["getAccountReadiness"];
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  accountId: string;
}>();
const emit = defineEmits<{ back: [] }>();
const { result, busy, failure, read } = useWorkspaceRead<GetAccountReadinessResponse>(
  props.controller, props.workspaceId,
);
const connection = { online: "在线", offline: "离线", unknown: "待确认" };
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
  wecom_unavailable: "请在终端打开企业微信。",
  desktop_unavailable: "请核对 Windows 桌面会话。",
  check_unavailable: "请在终端核对 Celt 的运行状态。",
};
const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "medium" });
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
  <section class="intro">
    <h1>企微账号状态</h1>
  </section>
  <section
    class="panel"
    aria-label="账号状态"
  >
    <p
      v-if="busy"
      role="status"
    >
      正在核对账号状态…
    </p>
    <p
      v-else-if="failure"
      role="alert"
    >
      {{ failure === "denied" ? "当前无法查看此账号。" : "暂时无法读取此账号。" }}
    </p>
    <template v-else-if="result">
      <dl class="terminal-facts">
        <div>
          <dt>绑定终端</dt>
          <dd>{{ result.terminal?.name ?? "未绑定" }}</dd>
        </div>
        <div v-if="result.terminal">
          <dt>连接</dt>
          <dd>
            {{ connection[result.terminal.connection] }}
            <p
              v-if="result.terminal.lastSeenAt"
              class="muted"
            >
              最后在线 {{ date(result.terminal.lastSeenAt) }}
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
              上次检查 {{ date(result.terminal.runtime.observedAt) }}
            </p>
            <p v-if="result.terminal.connection === 'online' && result.terminal.runtime.state === 'failed' && result.terminal.runtime.reason">
              {{ checkAction[result.terminal.runtime.reason] }}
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
              检查于 {{ date(result.login.observedAt) }}
            </p>
            <p v-if="result.login.state === 'signed_out'">
              请到绑定终端重新登录此企微账号。
            </p>
          </dd>
        </div>
      </dl>
    </template>
    <div class="terminal-actions">
      <button
        v-if="!busy && failure !== 'denied'"
        type="button"
        @click="load"
      >
        刷新状态
      </button>
      <button
        type="button"
        @click="emit('back')"
      >
        返回工作空间
      </button>
    </div>
  </section>
</template>
