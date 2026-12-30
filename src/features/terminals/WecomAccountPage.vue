<script setup lang="ts">
import { useWorkbenchMarker } from "./workbench-marker";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from "vue";
import { Check } from "typebox/value";
import { WecomAccountBindInputSchema } from "maia-mud-client/schemas";
import type { TaskExecutionApi, WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import MemberProfileName from "../contacts/MemberProfileName.vue";
import { incompatibleTemplateNotice } from "../tasks/task-execution-page";
import { useWecomExecution } from "../tasks/use-wecom-execution";
import { forgetTaskDocument, rememberTaskDocument, resumeTaskDocument } from "../tasks/task-session";
import { useAccountProfile } from "./account-profile";
import "../../styles/wecom-mobile.css";
import BindingCodeForm from "./BindingCodeForm.vue";
import {
  consumeAccountAuthorizationIntent,
  readWecomAccountEntry,
  rememberReloginAuthorization,
  taskExecutionPath,
  legacyTaskExecutionPath,
  wecomAccountPath,
  wecomAuthorizationDestination,
} from "./wecom-binding-route";

import TaskExecutionPage from "../tasks/TaskExecutionPage.vue";
type Session = Awaited<ReturnType<WecomAccountApi["completeWecomAccountAuthorization"]>>;
const props = defineProps<{
  api?: WecomAccountApi & TaskExecutionApi;
  path: typeof wecomAccountPath | typeof taskExecutionPath | typeof legacyTaskExecutionPath;
  entry: ReturnType<typeof readWecomAccountEntry>;
  session?: Session;
}>();
const emit = defineEmits<{ authenticated: [session: Session]; sessionLost: [] }>();
type AccountStatus = Awaited<ReturnType<WecomAccountApi["getWecomAccountStatus"]>>;
type Account = AccountStatus["account"];
const account = shallowRef<Account>();
const accountEntry = props.path === wecomAccountPath;
const { profile, name, failed: profileFailed, refresh: refreshProfile, clear: clearProfile } = useAccountProfile(props.api, loseAccountSession, true);
const busy = ref(false);
const reauthorizing = ref(false);
const pending = ref(false);
const message = ref("");
const accessDenied = ref(false);
const bindingCode = ref("");
const submittedRound = ref<string>();
const reloginReturn = ref(false);
const bindingMismatch = ref(false);
const reloginNotice = ref("");
const noRequest = "当前没有待核验的请求，请在 Sage 查看进度。";
const roundEnded = "本轮核验已结束，结果请在 Sage 查看。";
const lastSubmission = "上次提交已通过核验，当前账号状态请在 Sage 查看。";
let noticeTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
function clearNotice() {
  globalThis.clearTimeout(noticeTimer);
  reloginNotice.value = "";
}
function showNotice(notice: string) {
  clearNotice();
  reloginNotice.value = notice;
  if (notice) noticeTimer = globalThis.setTimeout(clearNotice, 30000);
}
const lifetime = new globalThis.AbortController();
const connectionLabel = { online: "在线", offline: "离线", unknown: "状态未知" };
const bindingLabels = { bound: "已绑定", unbound: "未绑定", identity_conflict: "身份错误" };
const bindingState = computed(() => bindingMismatch.value ? "identity_conflict" : profile.value?.bindingState);
// Stay subscribed while a binding template is visible. Account metadata
// cannot start, replace, or finish the current execution.
const executionAccount = computed(() => account.value?.state === "bound" &&
  bindingState.value !== "identity_conflict" && !pending.value ? account.value : undefined);
const execution = useWecomExecution(
  props.api, () => executionAccount.value,
  () => context, loseAccountSession,
);
const { task, page, phase } = execution;
const verification = computed(() => page.value?.binding.value);
const round = computed(() => verification.value?.operationId);
const currentRelogin = () => verification.value;
const entryMarker = useWorkbenchMarker(currentRelogin, "entry");
const formMarker = useWorkbenchMarker(currentRelogin, "form");
const formReady = computed(() => verification.value?.authorization === "form" && !!formMarker.value);
const verificationActive = computed(() => !!round.value && !pending.value && !bindingMismatch.value);
const relogin = verificationActive;
const submitted = computed(() => !!round.value && submittedRound.value === round.value);
// Stem chooses the page. A short-lived proof enables its inputs, never its visibility.
const showCodeForm = computed(() => verificationActive.value ||
  (!pending.value && !bindingMismatch.value && !profileFailed.value && !reloginReturn.value &&
    profile.value?.bindingState === "unbound"));
const canSubmit = computed(() => showCodeForm.value && !reauthorizing.value &&
  (!relogin.value || (formReady.value && !submitted.value)));
type PublishedForm = NonNullable<NonNullable<typeof profile.value>["bindingTemplate"]>;
const personalForm = shallowRef<PublishedForm>();
const bindingForm = computed(() => verification.value?.template ?? personalForm.value ?? profile.value?.bindingTemplate);
const progress = computed(() => {
  switch (verification.value?.stage) {
    case "queued": return "正在等待终端执行";
    case "login_completed": return "已登录，正在核验账号";
    case "ready_for_member": return "等待提交核验码";
    default: return "";
  }
});
watch(() => verification.value?.operationId, (id, previous) => {
  bindingCode.value = "";
  if (id) {
    message.value = "";
    if (id !== submittedRound.value) clearNotice();
  }
  else if (previous && phase.value === "idle" && !busy.value && !reloginNotice.value) showNotice(roundEnded);
});
let templateLoad: Promise<void> | undefined;
// Only a valid first-binding code identifies the owner's published template.
// This optional read must never replace the bind command's identity checks.
watch([bindingCode, showCodeForm], ([value, visible], _, onCleanup) => {
  personalForm.value = undefined;
  templateLoad = undefined;
  const code = value.trim();
  if (!visible || relogin.value || !props.api || !context ||
      !Check(WecomAccountBindInputSchema, { context, bindingCode: code })) return;
  const controller = new globalThis.AbortController();
  onCleanup(() => controller.abort());
  const signal = globalThis.AbortSignal.any([controller.signal, lifetime.signal]);
  templateLoad = props.api.getWecomAccountProfile(
    { context, includeBindingTemplate: true, bindingCode: code }, signal,
  ).then(result => {
    if (!signal.aborted) personalForm.value = result.bindingTemplate;
  }).catch(() => {
    // Preserve the authorized system form and let bind report the business result.
  });
}, { flush: "sync" });
const bindingMarker = computed(() => {
  if (!account.value || busy.value || pending.value || accessDenied.value || message.value) return;
  return relogin.value && canSubmit.value && !bindingCode.value ? formMarker.value : undefined;
});

// Remember the attempted round across the one-use OAuth return only.
let attempted: string | undefined;
let renewal: globalThis.AbortController | undefined;
// A provider return may open a separate WebView without sessionStorage.
// Never redirect again for its first resolved round without a known intent.
let untrackedReturn = false;
watch([round, entryMarker, formReady, busy, submitted, phase], ([id, entry, ready, working, done, state]) => {
  if (untrackedReturn && state && !["loading", "unavailable"].includes(state)) {
    untrackedReturn = false;
    attempted = id;
  }
  if (renewal && (id !== attempted || ready || done || !entry)) {
    renewal.abort();
    attempted = undefined;
    renewal = undefined;
    reauthorizing.value = false;
  }
  if (!id || working || done || !verificationActive.value) return;
  if (ready) return;
  bindingCode.value = "";
  if (!entry || verification.value?.authorization !== "entry" || attempted === id) return;
  attempted = id;
  const controller = new globalThis.AbortController();
  renewal = controller;
  void authorize(true, "relogin", controller.signal).finally(() => {
    if (renewal === controller) renewal = undefined;
  });
}, { flush: "post" });
watch([round, formReady], ([id, ready]) => {
  if (id && ready && !submitted.value) {
    message.value = "";
    void nextTick(() => globalThis.document.getElementById("binding-code")?.focus());
  }
});
const checking = computed(() =>
  (account.value && !verificationActive.value && !profile.value && !profileFailed.value) ||
  (executionAccount.value && (!phase.value || phase.value === "loading" || (phase.value === "active" && !task.value))));
const taskMarker = useWorkbenchMarker(() => phase.value === "active" && task.value?.stage === "preparing" &&
  !page.value?.busy.value && !profileFailed.value &&
  (page.value?.action.value === "open_chat" || task.value.step === "none") ? task.value : undefined, "task");
watchEffect(() => {
  globalThis.document.title = task.value || phase.value==="form" ? "任务执行" : showCodeForm.value ? "账号绑定" : "企微账号";
});
watch(profile, (value) => {
  if (value && value.bindingState !== "bound") forgetTaskDocument();
  // Another document may have finished the binding while this one was open.
  // A profile alone cannot establish the new execution identity.
  if (value?.bindingState === "bound" && account.value?.state === "unbound" &&
      !busy.value && !pending.value) void readStatus();
});
watch([profile, profileFailed], () => {
  if (profileFailed.value || bindingState.value !== "bound") clearNotice();
});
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
function loseAccountSession() {
  forgetTaskDocument();
  emit("sessionLost");
  clearProfile();
  account.value = undefined;
  context = undefined;
  pending.value = false;
  bindingCode.value = "";
  bindingMismatch.value = false;
  clearNotice();

  message.value = "企微认证已失效，请重新认证。";
}

async function authorize(forRelogin = false, intent: "relogin" | "rebind" = "relogin", automatic?: globalThis.AbortSignal) {
  if (busy.value || lifetime.signal.aborted) return;
  if (!props.api) {
    message.value = "暂时无法连接企微服务，请稍后重新打开应用。";
    return;
  }
  const signal = automatic ? globalThis.AbortSignal.any([automatic, lifetime.signal]) : lifetime.signal;
  if (!automatic) busy.value = true;
  message.value = "";
  if (forRelogin) {
    reauthorizing.value = true;
    bindingCode.value = "";
  }
  try {
    const { authorizationUrl } = await props.api.startWecomAccountAuthorization(
      signal, props.path !== wecomAccountPath ? { returnTo: props.path } : {},
    );
    if (signal.aborted) return;
    const destination = wecomAuthorizationDestination(authorizationUrl);
    if (forRelogin) rememberReloginAuthorization(destination, intent, round.value);
    globalThis.location.replace(destination);
  } catch {
    if (signal.aborted) return;
    if (!automatic) busy.value = false;
    reauthorizing.value = false;
    message.value = "暂时无法发起企微认证，请在企业微信中重试。";
  }
}

function beginSession(result: Session) {
  emit("authenticated", result);
  context = result.context;
  account.value = result.account;
  return refreshProfile(result.context);
}

async function enter() {
  const { api, session, entry, path } = props;
  if (!api) {
    message.value = "暂时无法打开企微账号页面。";
    return;
  }
  if (session) return beginSession(session);
  if (!accountEntry && entry.kind === "entry") {
    try {
      const resumed = await resumeTaskDocument(api, path, lifetime.signal);
      if (lifetime.signal.aborted) return;
      if (resumed) {
        execution.seed(resumed.view);
        await beginSession(resumed.session);
        execution.seed(undefined);
        return;
      }
    } catch (error) {
      if (!lifetime.signal.aborted)
        message.value = incompatibleTemplateNotice(error) || "暂时无法核实当前任务。";
      return;
    }
  }
  forgetTaskDocument();
  if (entry.kind === "entry") return authorize();
  return completeAuthorization();
}

// Account metadata and the first Stem poll complete independently on OAuth return.
watch([reloginReturn, phase, bindingState, busy], ([returned, state, identity, working]) => {
  if (!returned || working || identity !== "bound" || !state || state === "loading" || state === "unavailable") return;
  reloginReturn.value = false;
  if (state === "idle") showNotice(noRequest);
});

async function completeAuthorization() {
  if (!props.api || props.entry.kind !== "return" || !props.entry.authorization) {
    message.value = "未能核验当前企微身份，请重新认证。";
    return;
  }
  busy.value = true;
  const authorization = props.entry.authorization;
  const returning = consumeAccountAuthorizationIntent(authorization.state);
  const intent = returning?.intent;
  attempted = returning?.round;
  untrackedReturn = !returning;
  reloginReturn.value = intent === "relogin";
  try {
    const result = await props.api.completeWecomAccountAuthorization(authorization, lifetime.signal);
    if (lifetime.signal.aborted) return;
    if (!accountEntry) await rememberTaskDocument(props.path, result, lifetime.signal);
    if (lifetime.signal.aborted) return;
    await beginSession(result);
    if (lifetime.signal.aborted || !context) return;

    if (reloginReturn.value && !profileFailed.value && bindingState.value !== "bound") bindingMismatch.value = true;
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

      if (intent || relogin.value) {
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
    if (lifetime.signal.aborted || !context) return;
    account.value = result.account;
    emit("authenticated", { context, account: result.account });
    if (result.account.state === "bound" || pending.value) void refreshProfile(context);

    if (result.account.state === "bound") {
      pending.value = false;
    } else if (remaining > 0)
      statusTimer = globalThis.setTimeout(() => void readStatus(remaining - 1), 2000);
  } catch (error) {
    if (lifetime.signal.aborted) return;
    if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) {
      loseAccountSession();
    } else {
      message.value = "暂时无法核对账号状态，请稍后再检查。";
    }
  } finally {
    if (!lifetime.signal.aborted) busy.value = false;
  }
}

async function submit() {
  if (!props.api || !context || busy.value || !canSubmit.value || !bindingForm.value) return;
  const operation = round.value;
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
    await templateLoad;
    if (lifetime.signal.aborted || input.context !== context || !canSubmit.value || operation !== round.value ||
        input.bindingCode !== bindingCode.value.trim()) return;
    const result = await props.api.bindWecomAccount(input.context, input.bindingCode, lifetime.signal);
    if (lifetime.signal.aborted || input.context !== context || (round.value && operation !== round.value)) return;
    bindingCode.value = "";
    if (verifyingRelogin) {
      finishRelogin(operation, result.phase === "completed" ? lastSubmission : "已提交核验，请在 Sage 查看本轮重新登录结果。");
      return;
    }
    pending.value = true;
    await readStatus(5);
  } catch (error) {
    if (lifetime.signal.aborted || input.context !== context || (round.value && operation !== round.value)) return;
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
        if (recovery === reloginMismatch || recovery === existingLoginMismatch) bindingMismatch.value = true;
        message.value = recovery;
      } else message.value = invalidCode;
    } else if (verifyingRelogin) {
      finishRelogin(operation, "本轮重新登录结果待核实，请在 Sage 查看进度。");
    } else {
      bindingCode.value = "";
      pending.value = true;
      await readStatus(5);
    }
  } finally {
    if (!lifetime.signal.aborted) busy.value = false;
  }
}

function finishRelogin(operation: string | undefined, notice: string) {
  submittedRound.value = operation;
  bindingCode.value = "";
  message.value = "";
  showNotice(notice);
  if (context) void refreshProfile(context, false);
  void page.value?.refresh();
}

function checkStatus() {
  if (busy.value) return;
  globalThis.clearTimeout(statusTimer);
  void readStatus();
}

function dispose() {
  lifetime.abort();
  clearNotice();
  page.value?.dispose();
  clearProfile();
  globalThis.clearTimeout(statusTimer);
  globalThis.clearInterval(bindingTimer);
  account.value = undefined;

  context = undefined;
  bindingCode.value = "";
}
function refreshBindingOverview() {
  if (context && !busy.value && !pending.value && globalThis.document.visibilityState === "visible")
    void refreshProfile(context, false);
}
function resumeOverview() {
  refreshBindingOverview();
  if (globalThis.document.hidden) execution.suspend();
  else execution.resume();
}
let bindingTimer: ReturnType<typeof globalThis.setInterval> | undefined;
onMounted(() => {
  globalThis.document.addEventListener("visibilitychange", resumeOverview, { signal: lifetime.signal });
  globalThis.window.addEventListener("focus", resumeOverview, { signal: lifetime.signal });
  bindingTimer = globalThis.setInterval(refreshBindingOverview, 10000);
  globalThis.window.addEventListener("pagehide", dispose, { once: true });
  void enter();
});
onBeforeUnmount(() => {
  globalThis.window.removeEventListener("pagehide", dispose);
  dispose();
});
</script>

<template>
  <TaskExecutionPage
    v-if="page && (task||phase==='form')"
    :page="page"
    :name="name"
    :marker="taskMarker"
  />
  <div
    v-else
    class="wecom-mobile"
    :role="bindingMarker ? 'group' : undefined"
    :aria-label="bindingMarker"
  >
    <main
      id="main"
      class="wecom-mobile-main"
      :aria-busy="busy"
      tabindex="-1"
      aria-label="企微账号"
    >
      <section
        v-if="checking || phase === 'unavailable'"
        class="mobile-card"
      >
        <p
          v-if="checking"
          role="status"
        >
          正在核对…
        </p>
        <template v-else>
          <p role="alert">
            {{ page?.message.value || "暂时无法核实当前任务。" }}
          </p>
          <button
            type="button"
            @click="page?.refresh()"
          >
            刷新当前任务
          </button>
        </template>
      </section>
      <section
        v-else
        class="mobile-card mobile-binding"
        :aria-label="verificationActive ? '账号核验' : '企微绑定状态'"
      >
        <div
          v-if="!verificationActive"
          class="mobile-between"
        >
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
        <div
          v-if="verificationActive"
          class="verification-progress"
          :data-stage="verification?.stage"
          role="status"
          aria-live="polite"
        >
          <strong>执行中</strong>
          <span>{{ progress }}</span>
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
          <button
            type="button"
            :disabled="busy"
            @click="authorize()"
          >
            重新认证
          </button>
        </template>
        <template v-else-if="showCodeForm">
          <h2>{{ relogin ? "账号核验" : "账号绑定" }}</h2>
          <p v-if="account?.corporationName">
            当前企微企业「{{ account.corporationName }}」
          </p>
          <p
            v-if="submitted"
            role="status"
          >
            {{ reloginNotice || "已提交，正在等待核验结果。" }}
          </p>
          <p
            v-else-if="relogin && !canSubmit"
            role="status"
          >
            {{ reauthorizing ? "正在确认当前企微身份…" : "请重新认证后提交本轮核验码。" }}
          </p>
          <p v-else>
            {{ relogin ? "请填写本轮核验码，也可由 Celt 自动填写。" : "请在终端管理发起绑定，并提交绑定码。" }}
          </p>
          <BindingCodeForm
            v-if="bindingForm"
            :key="round"
            v-model="bindingCode"
            :components="bindingForm.components"
            :relogin="relogin"
            :busy="busy || !canSubmit"
            @submit="submit"
          >
            <template
              v-if="!submitted && !reauthorizing"
              #actions
            >
              <button
                type="button"
                :disabled="busy || reauthorizing"
                @click="authorize(true, relogin ? 'relogin' : 'rebind')"
              >
                重新认证
              </button>
            </template>
          </BindingCodeForm>
          <div v-else>
            <p role="alert">
              暂时无法读取绑定页面，请重新认证。
            </p>
            <button
              type="button"
              :disabled="busy"
              @click="authorize(true, relogin ? 'relogin' : 'rebind')"
            >
              重新认证
            </button>
          </div>
          <p
            v-if="busy"
            role="status"
          >
            正在提交绑定码…
          </p>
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
      <template v-if="!checking && phase !== 'unavailable' && account && !verificationActive && !showCodeForm && !relogin && !pending">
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
          <p
            v-if="reloginNotice && (reloginNotice !== lastSubmission || !verificationActive)"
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
        </section>
      </template>
    </main>
  </div>
</template>

<style scoped>
.verification-progress {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3);
  border-inline-start: 3px solid currentColor;
  border-radius: var(--radius-control);
  background: color-mix(in srgb, currentColor 7%, transparent);
}
.verification-progress span {
  font-size: .875rem;
}
</style>
