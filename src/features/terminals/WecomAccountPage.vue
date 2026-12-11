<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watchEffect } from "vue";
import { Check } from "typebox/value";
import { WecomAccountBindInputSchema } from "maia-mud-client/schemas";
import type { WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import MemberProfileName from "../contacts/MemberProfileName.vue";
import { useAccountProfile } from "./account-profile";
import "../../styles/wecom-mobile.css";
import BindingCodeForm from "./BindingCodeForm.vue";
import { openWecomTaskChat } from "../contacts/wecom-sdk";
import {
  consumeAccountAuthorizationIntent,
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
const { profile, name, failed: profileFailed, refresh: refreshProfile, clear: clearProfile } = useAccountProfile(props.api, loseAccountSession);
const currentTask = shallowRef<AccountStatus["currentTask"]>();
const busy = ref(false);
const reauthorizing = ref(false);
const pending = ref(false);
const message = ref("");
const accessDenied = ref(false);
const bindingCode = ref("");
const relogin = ref(false);
const bindingMismatch = ref(false);
const reloginNotice = ref("");
const reloginTrigger = useTemplateRef("reloginTrigger");
const chatBusy = ref(false);
const chatMessage = ref("");
const lifetime = new globalThis.AbortController();
const showCodeForm = computed(() => !pending.value && !reauthorizing.value && !bindingMismatch.value &&
  (relogin.value || profile.value?.bindingState === "unbound"));
const title = computed(() => showCodeForm.value ? "账号绑定" : "企微账号");
watchEffect(() => { globalThis.document.title = title.value; });
const connectionLabel = { online: "在线", offline: "离线", unknown: "状态未知" };
const bindingLabels = { bound: "已绑定", unbound: "未绑定", identity_conflict: "身份错误" };
const bindingState = computed(() => bindingMismatch.value ? "identity_conflict" : profile.value?.bindingState);
const canVerifyRelogin = computed(() => bindingState.value === "bound" && profile.value?.reloginPending === true);
const terminal = computed(() => bindingState.value === "bound" ? profile.value?.terminal : undefined);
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
  clearProfile();
  account.value = undefined;
  context = undefined;
  pending.value = false;
  bindingCode.value = "";
  relogin.value = false;
  bindingMismatch.value = false;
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
    const previous = account.value;
    if (previous?.state === "bound" && result.account.state === "bound" &&
        (previous.accountId !== result.account.accountId || previous.memberId !== result.account.memberId)) {
      loseAccountSession();
      return;
    }
    if (previous?.state !== result.account.state) void refreshProfile(context);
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

async function authorize(forRelogin = false, intent: "relogin" | "rebind" = "relogin") {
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
    if (forRelogin) rememberReloginAuthorization(destination, intent);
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
  const intent = consumeAccountAuthorizationIntent(authorization.state);
  try {
    const result = await props.api.completeWecomAccountAuthorization(authorization, lifetime.signal);
    if (lifetime.signal.aborted) return;
    context = result.context;
    account.value = result.account;
    await refreshProfile(result.context);
    if (lifetime.signal.aborted || !context) return;
    updateCurrentTask(result.currentTask);
    relogin.value = intent === "relogin" && canVerifyRelogin.value;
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
      if (intent) {
        await nextTick();
        globalThis.document.getElementById("binding-code")?.focus();
      }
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
    void refreshProfile(context);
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
        if (recovery === reloginMismatch || recovery === existingLoginMismatch) {
          bindingMismatch.value = true;
          updateCurrentTask();
        }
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
  if (busy.value || chatBusy.value || !canVerifyRelogin.value) return;
  reloginNotice.value = "";
  void authorize(true);
}

function closeRelogin(notice = "") {
  relogin.value = false;
  bindingCode.value = "";
  message.value = "";
  reloginNotice.value = notice;
  scheduleTaskRefresh();
  if (context) void refreshProfile(context, false);
  void nextTick(() => reloginTrigger.value?.focus());
}

function checkStatus() {
  if (busy.value || chatBusy.value || readingTask) return;
  globalThis.clearTimeout(statusTimer);
  void readStatus();
}

async function openTrialChat() {
  if (!props.api || !context || chatBusy.value || bindingState.value !== "bound" || account.value?.state !== "bound" ||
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
  clearProfile();
  globalThis.clearTimeout(statusTimer);
  globalThis.clearTimeout(taskTimer);
  globalThis.clearInterval(bindingTimer);
  account.value = undefined;
  updateCurrentTask();
  context = undefined;
  bindingCode.value = "";
}
function refreshBindingOverview() {
  if (context && !busy.value && !pending.value && !relogin.value && globalThis.document.visibilityState === "visible")
    void refreshProfile(context, false);
}
let bindingTimer: ReturnType<typeof setInterval> | undefined;
function restore(event: globalThis.PageTransitionEvent) {
  if (event.persisted) globalThis.location.reload();
}
onMounted(() => {
  bindingTimer = globalThis.setInterval(refreshBindingOverview, 4000);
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
  <div class="wecom-mobile">
    <main
      id="main"
      class="wecom-mobile-main"
      :aria-busy="busy"
      tabindex="-1"
      aria-label="企微账号"
    >
      <section
        class="mobile-card mobile-binding"
        aria-label="企微绑定状态"
      >
        <div class="mobile-between">
          <div>
            <p class="mobile-label">
              企微绑定状态
            </p>
            <h2
              v-if="bindingState"
              :class="{ 'binding-good': bindingState === 'bound' }"
            >
              <i
                v-if="bindingState === 'bound'"
                class="mobile-dot"
                aria-hidden="true"
              />{{ bindingLabels[bindingState] }}
            </h2>
            <p
              v-else-if="!message && !pending"
              role="status"
            >
              正在核对…
            </p>
          </div>
          <div
            v-if="account"
            class="mobile-person"
          >
            <strong><MemberProfileName :grant="name" /></strong>
            <small>{{ profile?.corporationName ?? account.corporationName ?? "企业名称暂不可展示" }}</small>
          </div>
        </div>
        <p
          v-if="message"
          role="alert"
        >
          {{ message }}
        </p>
        <div
          v-if="bindingState === 'identity_conflict' && !showCodeForm"
          class="mobile-feedback"
        >
          <p>企微身份核验发现账号不一致。请切换到正确的企微账号，再重新认证。</p>
          <button
            type="button"
            :disabled="busy"
            @click="authorize(true)"
          >
            重新认证
          </button>
        </div>
        <template v-if="pending">
          <p role="status">
            正在核对本轮绑定结果。也可回到 Sage 查看进度。
          </p>
          <button
            type="button"
            :disabled="busy"
            @click="checkStatus"
          >
            检查绑定结果
          </button>
          <a :href="wecomAccountPath">重新认证</a>
        </template>
        <template v-else-if="showCodeForm">
          <h2>账号绑定</h2>
          <p v-if="account?.corporationName">
            当前企微企业「{{ account.corporationName }}」
          </p>
          <p>{{ relogin ? "Celt 将填写本轮重新登录的绑定码。" : "请在终端管理发起绑定，并提交绑定码。" }}</p>
          <BindingCodeForm
            v-model="bindingCode"
            :busy="busy"
            @submit="submit"
          >
            <template #actions>
              <button
                type="button"
                :disabled="busy"
                @click="authorize(true, relogin ? 'relogin' : 'rebind')"
              >
                重新认证
              </button>
            </template>
          </BindingCodeForm>
          <p
            v-if="busy"
            role="status"
          >
            正在提交绑定码…
          </p>
          <button
            v-if="relogin"
            type="button"
            :disabled="busy"
            @click="closeRelogin()"
          >
            返回企微账号
          </button>
        </template>
        <button
          v-if="!account && !pending && message && !accessDenied"
          type="button"
          :disabled="busy"
          @click="authorize()"
        >
          重新认证
        </button>
      </section>
      <template v-if="account && !relogin && !pending">
        <section
          class="mobile-card"
          aria-labelledby="mobile-terminal-title"
        >
          <div class="mobile-between">
            <h2 id="mobile-terminal-title">
              绑定终端
            </h2>
            <span
              v-if="terminal"
              class="mobile-connection"
            >
              <i
                class="mobile-dot"
                :class="{ muted: terminal.connection !== 'online' }"
                aria-hidden="true"
              />{{ connectionLabel[terminal.connection] }}
            </span>
          </div>
          <template v-if="terminal">
            <p class="mobile-device">
              {{ terminal.name }}
            </p>
            <dl class="mobile-facts">
              <dt>Celt 版本</dt><dd>{{ terminal.celtVersion ?? "未上报" }}</dd>
              <dt>Windows 版本</dt><dd>{{ terminal.windowsVersion ?? "未上报" }}</dd>
              <dt>屏幕分辨率</dt><dd>{{ terminal.resolution ? terminal.resolution.width + " × " + terminal.resolution.height : "未上报" }}</dd>
            </dl>
          </template>
          <p
            v-else
            class="mobile-label"
          >
            {{ profileFailed ? "暂时无法核实绑定终端" : bindingState === "unbound" ? "未绑定终端" : bindingState === "identity_conflict" ? "请先核对绑定身份" : "终端信息暂不可展示" }}
          </p>
          <button
            v-if="profileFailed"
            type="button"
            @click="checkStatus"
          >
            刷新状态
          </button>
          <button
            v-if="canVerifyRelogin"
            ref="reloginTrigger"
            type="button"
            class="text-action mobile-relogin"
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
        </section>
        <section
          class="mobile-card mobile-management"
          aria-labelledby="mobile-management-title"
        >
          <h2 id="mobile-management-title">
            账号管理
          </h2>
          <details><summary>会话</summary><p>会话列表尚未接入</p></details>
          <details><summary>消息</summary><p>消息列表尚未接入</p></details>
          <details>
            <summary>联系人</summary>
            <details><summary>外部联系人</summary><p>外部联系人列表尚未接入</p></details>
            <details><summary>群</summary><p>群列表尚未接入</p></details>
          </details>
          <section
            v-if="bindingState === 'bound' && currentTask?.stage === 'preparing'"
            aria-label="当前任务"
            class="mobile-legacy-task"
          >
            <p>任务编号 {{ currentTask.taskId }}</p>
            <button
              type="button"
              :aria-label="`打开任务会话：${currentTask.recipient}`"
              :disabled="chatBusy"
              @click="openTrialChat"
            >
              {{ currentTask.recipient }}
            </button>
            <p
              v-if="chatBusy || chatMessage"
              role="status"
            >
              {{ chatBusy ? "正在打开聊天…" : chatMessage }}
            </p>
          </section>
        </section>
      </template>
    </main>
    <footer
      v-if="account && bindingState === 'bound' && !relogin && !pending"
      class="mobile-footer"
    >
      <a
        class="mobile-primary"
        :href="taskExecutionPath"
      >查看当前任务</a>
    </footer>
  </div>
</template>
