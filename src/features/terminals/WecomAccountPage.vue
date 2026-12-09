<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watchEffect } from "vue";
import { Check } from "typebox/value";
import { WecomAccountBindInputSchema } from "maia-mud-client/schemas";
import type { WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import StandaloneHeader from "../../ui/StandaloneHeader.vue";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import BindingCodeForm from "./BindingCodeForm.vue";
import { openWecomTaskChat } from "../contacts/wecom-sdk";
import {
  consumeReloginAuthorization,
  readWecomAccountEntry,
  rememberReloginAuthorization,
  taskExecutionPath,
  wecomAccountPath,
  wecomAuthorizationDestination,
} from "./wecom-binding-route";

const props = defineProps<{
  api?: WecomAccountApi;
  entry: ReturnType<typeof readWecomAccountEntry>;
}>();
type AccountStatus = Awaited<ReturnType<WecomAccountApi["getWecomAccountStatus"]>>;
type Account = AccountStatus["account"];
const account = shallowRef<Account>();
const currentTask = shallowRef<AccountStatus["currentTask"]>();
const busy = ref(false);
const reauthorizing = ref(false);
const pending = ref(false);
const message = ref("");
const accessDenied = ref(false);
const bindingCode = ref("");
const relogin = ref(false);
const reloginNotice = ref("");
const reloginTrigger = useTemplateRef("reloginTrigger");
const chatBusy = ref(false);
const chatMessage = ref("");
const lifetime = new globalThis.AbortController();
const showCodeForm = computed(() => !pending.value && !reauthorizing.value &&
  (relogin.value || account.value?.state === "unbound"));
const title = computed(() => showCodeForm.value ? "账号绑定" : "企微账号");
watchEffect(() => { globalThis.document.title = title.value; });
const connectionLabel = { online: "在线", offline: "离线", unknown: "待确认" };
const invalidBinding = "未能完成绑定，请核对绑定码和 Sage 中的本轮状态。";
const invalidRelogin = "未能核验重新登录，请核对绑定码和 Sage 中的本轮状态。";
const reloginMismatch = "扫码账号与终端原绑定账号不一致，请在 Sage 核对当前登录会话后重试。";
const existingLoginMismatch = "当前企微账号与终端原绑定账号不一致，请在 Sage 核对。";
const staleReloginAuthorization = "企微身份核验凭据早于本轮，请在工作台重新认证。";
const expiredBindingAuthorization = "企微认证已失效，请重新认证。";
const unnamedEnterpriseMismatch = "本轮要求使用另一家企业的企微账号，请在 Sage 核对绑定企业后重新扫码。";
const namedEnterpriseMismatch = /^本轮需绑定「[^\r\n]+」，请在 Sage 重新发起绑定，并使用该企业的企微账号扫码。$/u;
let context: string | undefined;
let statusTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
let taskTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
let readingTask = false;
const taskRefreshDelayMs = 2500;

function updateCurrentTask(task?: AccountStatus["currentTask"]) {
  if (task?.taskId !== currentTask.value?.taskId || task?.stage !== currentTask.value?.stage) {
    chatMessage.value = "";
  }
  currentTask.value = task;
}

function loseAccountSession() {
  account.value = undefined;
  context = undefined;
  pending.value = false;
  bindingCode.value = "";
  relogin.value = false;
  reloginNotice.value = "";
  updateCurrentTask();
  message.value = "企微认证已失效，请重新认证。";
}

function scheduleTaskRefresh(delay = taskRefreshDelayMs) {
  globalThis.clearTimeout(taskTimer);
  if (lifetime.signal.aborted || relogin.value || account.value?.state !== "bound" || !account.value.trialTask) return;
  taskTimer = globalThis.setTimeout(() => void refreshCurrentTask(), delay);
}

async function refreshCurrentTask() {
  if (!props.api || !context || lifetime.signal.aborted) return;
  if (readingTask || busy.value || chatBusy.value) {
    scheduleTaskRefresh();
    return;
  }
  readingTask = true;
  try {
    const result = await props.api.getWecomAccountStatus(context, lifetime.signal);
    if (lifetime.signal.aborted || relogin.value) return;
    account.value = result.account;
    updateCurrentTask(result.account.state === "bound" ? result.currentTask : undefined);
  } catch (error) {
    if (lifetime.signal.aborted || relogin.value) return;
    if (error instanceof ApiFailure && [401, 403, 410].includes(error.status))
      loseAccountSession();
    else updateCurrentTask();
  } finally {
    readingTask = false;
    scheduleTaskRefresh();
  }
}

async function authorize(forRelogin = false) {
  if (busy.value || lifetime.signal.aborted) return;
  if (!props.api) {
    globalThis.location.reload();
    return;
  }
  busy.value = true;
  message.value = "";
  if (forRelogin) {
    reauthorizing.value = true;
    bindingCode.value = "";
  }
  try {
    const { authorizationUrl } = await props.api.startWecomAccountAuthorization(lifetime.signal);
    if (lifetime.signal.aborted) return;
    const destination = wecomAuthorizationDestination(authorizationUrl);
    if (forRelogin) rememberReloginAuthorization(destination);
    globalThis.location.replace(destination);
  } catch {
    if (lifetime.signal.aborted) return;
    busy.value = false;
    reauthorizing.value = false;
    message.value = "暂时无法发起企微认证，请在企业微信中重试。";
  }
}

async function completeAuthorization() {
  if (!props.api || props.entry.kind !== "return" || !props.entry.authorization) {
    message.value = "未能核验当前企微身份，请重新认证。";
    return;
  }
  busy.value = true;
  const authorization = props.entry.authorization;
  const restoreRelogin = consumeReloginAuthorization(authorization.state);
  try {
    const result = await props.api.completeWecomAccountAuthorization(authorization, lifetime.signal);
    if (lifetime.signal.aborted) return;
    context = result.context;
    account.value = result.account;
    updateCurrentTask(result.currentTask);
    if (restoreRelogin) {
      relogin.value = result.account.state === "bound";
      void nextTick(() => globalThis.document.getElementById("binding-code")?.focus());
    }
  } catch (error) {
    if (lifetime.signal.aborted) return;
    if (error instanceof ApiFailure && error.status === 403) {
      accessDenied.value = true;
      message.value = "当前企微成员无法使用此应用，请联系管理员核对应用可见范围。";
    } else if (error instanceof ApiFailure && error.status === 404) {
      accessDenied.value = true;
      message.value = "当前企微身份未匹配到已同步的应用联系人，请联系管理员核对安装和联系人同步。";
    } else if (error instanceof ApiFailure && [400, 401, 410].includes(error.status)) {
      message.value = "未能核验当前企微身份，请重新认证。";
    } else {
      message.value = "暂时无法完成企微认证，请稍后重试。";
    }
  } finally {
    if (!lifetime.signal.aborted) {
      busy.value = false;
      scheduleTaskRefresh(0);
    }
  }
}

async function readStatus(remaining = 0) {
  if (!props.api || !context || lifetime.signal.aborted) return;
  busy.value = true;
  message.value = "";
  try {
    const result = await props.api.getWecomAccountStatus(context, lifetime.signal);
    if (lifetime.signal.aborted) return;
    account.value = result.account;
    updateCurrentTask(result.account.state === "bound" ? result.currentTask : undefined);
    if (result.account.state === "bound") {
      pending.value = false;
      scheduleTaskRefresh();
    } else if (remaining > 0)
      statusTimer = globalThis.setTimeout(() => void readStatus(remaining - 1), 2000);
  } catch (error) {
    if (lifetime.signal.aborted) return;
    if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) {
      loseAccountSession();
    } else {
      updateCurrentTask();
      message.value = "暂时无法核对账号状态，请稍后再检查。";
    }
  } finally {
    if (!lifetime.signal.aborted) busy.value = false;
  }
}

async function submit() {
  if (!props.api || !context || busy.value || !showCodeForm.value) return;
  const verifyingRelogin = relogin.value;
  const invalidCode = verifyingRelogin ? invalidRelogin : invalidBinding;
  const input = { context, bindingCode: bindingCode.value.trim() };
  if (!Check(WecomAccountBindInputSchema, input)) {
    message.value = invalidCode;
    return;
  }
  busy.value = true;
  message.value = "";
  try {
    const result = await props.api.bindWecomAccount(input.context, input.bindingCode, lifetime.signal);
    if (lifetime.signal.aborted) return;
    bindingCode.value = "";
    if (verifyingRelogin) {
      closeRelogin(result.phase === "completed" ? "企微重新登录已核验。" : "已提交核验，请在 Sage 查看本轮重新登录结果。");
      return;
    }
    pending.value = true;
    await readStatus(5);
  } catch (error) {
    if (lifetime.signal.aborted) return;
    if (error instanceof ApiFailure && [400, 403, 404, 409, 410].includes(error.status)) {
      const recovery = error.recovery;
      if (error.status === 409 && error.code === "CONFLICT" &&
          (recovery === staleReloginAuthorization || recovery === expiredBindingAuthorization)) {
        bindingCode.value = "";
        message.value = recovery;
      } else if (error.status === 403 && error.code === "FORBIDDEN" && recovery &&
          (recovery === reloginMismatch || recovery === existingLoginMismatch ||
            recovery === unnamedEnterpriseMismatch || namedEnterpriseMismatch.test(recovery))) {
        bindingCode.value = "";
        message.value = recovery;
      } else message.value = invalidCode;
    } else if (verifyingRelogin) {
      closeRelogin("本轮重新登录结果待核实，请在 Sage 查看进度。");
    } else {
      bindingCode.value = "";
      pending.value = true;
      await readStatus(5);
    }
  } finally {
    if (!lifetime.signal.aborted) busy.value = false;
  }
}

function openRelogin() {
  if (busy.value || chatBusy.value || account.value?.state !== "bound") return;
  reloginNotice.value = "";
  void authorize(true);
}

function closeRelogin(notice = "") {
  relogin.value = false;
  bindingCode.value = "";
  message.value = "";
  reloginNotice.value = notice;
  scheduleTaskRefresh();
  void nextTick(() => reloginTrigger.value?.focus());
}

function checkStatus() {
  if (busy.value || chatBusy.value || readingTask) return;
  globalThis.clearTimeout(statusTimer);
  void readStatus();
}

async function openTrialChat() {
  if (!props.api || !context || chatBusy.value || account.value?.state !== "bound" ||
      !account.value.trialTask || currentTask.value?.stage !== "preparing") return;
  const taskId = currentTask.value.taskId;
  chatBusy.value = true;
  chatMessage.value = "";
  try {
    const { chatLaunch } = await props.api.getWecomAccountStatus(context, lifetime.signal, true, { taskId });
    if (!chatLaunch?.handoffReceipt) throw new Error("unavailable");
    await openWecomTaskChat(chatLaunch, lifetime.signal);
    await props.api.getWecomAccountStatus(context, lifetime.signal, undefined, { taskId, receipt: chatLaunch.handoffReceipt });
    chatMessage.value = "已打开聊天，等待 Celt 执行。";
  } catch (error) {
    if (!lifetime.signal.aborted)
      chatMessage.value = error instanceof ApiFailure && error.status === 401
        ? "企微认证已过期。请重新打开账号页。"
        : "未能打开任务会话。";
  } finally {
    chatBusy.value = false;
  }
}

function dispose() {
  lifetime.abort();
  globalThis.clearTimeout(statusTimer);
  globalThis.clearTimeout(taskTimer);
  account.value = undefined;
  updateCurrentTask();
  context = undefined;
  bindingCode.value = "";
}
function restore(event: globalThis.PageTransitionEvent) {
  if (event.persisted) globalThis.location.reload();
}
onMounted(() => {
  globalThis.window.addEventListener("pagehide", dispose, { once: true });
  globalThis.window.addEventListener("pageshow", restore);
  if (!props.api) message.value = "暂时无法打开企微账号页面。";
  else if (props.entry.kind === "entry") void authorize();
  else void completeAuthorization();
});
onBeforeUnmount(() => {
  globalThis.window.removeEventListener("pagehide", dispose);
  globalThis.window.removeEventListener("pageshow", restore);
  dispose();
});
</script>

<template>
  <StandaloneHeader />
  <main
    id="main"
    tabindex="-1"
    class="account-page"
    :aria-busy="busy"
  >
    <PageHeader :title="title" />
    <section
      v-if="account || pending || message"
      class="panel notice account-panel"
    >
      <template v-if="account?.state === 'bound' && !relogin">
        <div class="account-status-header">
          <div role="status">
            <StatusText
              label="已绑定企微账号"
              tone="success"
            />
          </div>
          <button
            type="button"
            :disabled="busy"
            @click="checkStatus"
          >
            刷新状态
          </button>
        </div>
        <dl class="terminal-facts account-state-facts">
          <div v-if="account.corporationName">
            <dt>企业</dt>
            <dd>{{ account.corporationName }}</dd>
          </div>
          <div>
            <dt>企微成员</dt>
            <dd>{{ account.memberId }}</dd>
          </div>
          <div>
            <dt>绑定账号</dt>
            <dd>{{ account.accountId }}</dd>
          </div>
          <div>
            <dt>绑定终端连接</dt>
            <dd>{{ connectionLabel[account.connection] }}</dd>
          </div>
        </dl>
        <a
          :href="taskExecutionPath"
          class="action-link"
        >打开任务执行页</a>
        <button
          ref="reloginTrigger"
          type="button"
          :disabled="busy || chatBusy"
          @click="openRelogin"
        >
          重新登录验证
        </button>
        <p
          v-if="reloginNotice"
          role="status"
        >
          {{ reloginNotice }}
        </p>
      </template>
      <template v-else-if="pending">
        <p role="status">
          正在核对本轮绑定结果。也可回到 Sage 查看进度。
        </p>
        <div>
          <button
            type="button"
            :disabled="busy"
            @click="checkStatus"
          >
            检查绑定结果
          </button>
          <a :href="wecomAccountPath">重新认证</a>
        </div>
      </template>
      <template v-else-if="showCodeForm">
        <p v-if="account?.corporationName">
          当前企微企业「{{ account.corporationName }}」
        </p>
        <p>{{ relogin ? "Celt 将填写本轮重新登录的绑定码。" : "当前企微账号尚未绑定。请输入 Sage 本轮终端绑定码。" }}</p>
        <BindingCodeForm
          v-model="bindingCode"
          :busy="busy"
          @submit="submit"
        />
        <p
          v-if="busy"
          role="status"
        >
          正在提交绑定码…
        </p>
        <button
          type="button"
          :disabled="busy"
          @click="authorize(true)"
        >
          重新认证
        </button>
        <button
          v-if="relogin"
          type="button"
          :disabled="busy"
          @click="closeRelogin()"
        >
          返回企微账号
        </button>
      </template>
      <p
        v-if="message"
        role="alert"
      >
        {{ message }}
      </p>
      <div v-if="!account && !pending && message && !accessDenied">
        <button
          type="button"
          :disabled="busy"
          @click="authorize()"
        >
          重新认证
        </button>
      </div>
    </section>
    <section
      v-if="account?.state === 'bound' && currentTask && !relogin"
      class="panel notice account-panel current-task"
      aria-labelledby="current-task-title"
      :data-task-id="currentTask.taskId"
      :data-task-stage="currentTask.stage"
    >
      <div class="current-task-header">
        <h2 id="current-task-title">
          当前任务
        </h2>
        <StatusText
          :label="currentTask.stage === 'preparing' ? '准备执行' : '执行中'"
          tone="info"
          role="status"
        />
      </div>
      <div class="current-task-summary result-summary">
        <h3>{{ currentTask.name }}</h3>
        <p class="muted">
          任务编号 {{ currentTask.taskId }}
        </p>
      </div>
      <div
        v-if="currentTask.stage === 'preparing'"
        class="task-recipient"
      >
        <span class="muted">收件人</span>
        <button
          type="button"
          class="action-link"
          :aria-label="`打开任务会话：${currentTask.recipient}`"
          :disabled="chatBusy"
          @click="openTrialChat"
        >
          {{ currentTask.recipient }}
        </button>
      </div>
      <dl class="terminal-facts">
        <div v-if="currentTask.stage !== 'preparing'">
          <dt>收件人</dt>
          <dd>{{ currentTask.recipient }}</dd>
        </div>
        <div>
          <dt>消息</dt>
          <dd>{{ currentTask.text }}</dd>
        </div>
      </dl>
      <p
        v-if="chatBusy || chatMessage"
        role="status"
      >
        {{ chatBusy ? "正在打开聊天…" : chatMessage }}
      </p>
    </section>
    <section
      v-else-if="account?.state === 'bound' && account.trialTask"
      class="panel notice account-panel"
      aria-labelledby="empty-task-title"
    >
      <h2 id="empty-task-title">
        当前任务
      </h2>
      <p>暂无正在执行的任务。</p>
    </section>
  </main>
</template>

<style scoped>
.account-page {
  max-inline-size: var(--reading-width);
}
.account-panel {
  overflow-wrap: anywhere;
}
.account-status-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-2);
}
.account-state-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2) var(--space-3);
  margin-block: 0;
}
.current-task {
  margin-block-start: var(--space-3);
  border-inline-start: var(--line-accent) solid var(--color-action);
  background: var(--color-soft);
}
.account-state-facts > div {
  min-inline-size: 0;
  border-block-start: var(--line-thin) solid var(--color-line);
  padding-block-start: var(--space-2);
}
.account-state-facts dt { color: var(--color-muted); }
.account-state-facts dd { margin-inline-start: 0; }
@media (max-width: 30rem) {
  .account-state-facts { grid-template-columns: minmax(0, 1fr); }
}
.current-task-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.current-task-header h2,
.current-task-summary :is(h3, p) {
  margin: 0;
}
.task-recipient {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.task-recipient button {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
</style>
