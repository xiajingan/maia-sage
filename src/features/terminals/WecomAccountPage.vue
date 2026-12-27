<script setup lang="ts">
import { useWorkbenchMarker } from "./workbench-marker";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch, watchEffect } from "vue";
import { Check } from "typebox/value";
import { WecomAccountBindInputSchema } from "maia-mud-client/schemas";
import type { WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import MemberProfileName from "../contacts/MemberProfileName.vue";
import { useAccountProfile } from "./account-profile";
import "../../styles/wecom-mobile.css";
import BindingCodeForm from "./BindingCodeForm.vue";
import {
  consumeAccountAuthorizationIntent,
  readWecomAccountEntry,
  rememberReloginAuthorization,
  taskExecutionPath,
  wecomAccountPath,
  wecomAuthorizationDestination,
} from "./wecom-binding-route";

type Session = Awaited<ReturnType<WecomAccountApi["completeWecomAccountAuthorization"]>>;
const props = defineProps<{
  api?: WecomAccountApi;
  entry: ReturnType<typeof readWecomAccountEntry>;
  session?: Session;
}>();
const emit = defineEmits<{ authenticated: [session: Session]; sessionLost: []; task: [] }>();
type AccountStatus = Awaited<ReturnType<WecomAccountApi["getWecomAccountStatus"]>>;
type Account = AccountStatus["account"];
const account = shallowRef<Account>();
const { profile, name, failed: profileFailed, refresh: refreshProfile, clear: clearProfile } = useAccountProfile(props.api, loseAccountSession, true);
const busy = ref(false);
const reauthorizing = ref(false);
const pending = ref(false);
const message = ref("");
const accessDenied = ref(false);
const bindingCode = ref("");
const relogin = ref(false);
const reloginReturn = ref(false);
const bindingMismatch = ref(false);
const reloginNotice = ref("");
const noRequest = "当前没有待核验的请求，请在 Sage 查看进度。";
const lastSubmission = "上次提交已通过核验，当前账号状态请在 Sage 查看。";
let noticeTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
function clearNotice() {
  globalThis.clearTimeout(noticeTimer);
  reloginNotice.value = "";
}
const reloginTrigger = useTemplateRef("reloginTrigger");
const lifetime = new globalThis.AbortController();
const showCodeForm = computed(() => !profileFailed.value && !pending.value && !reauthorizing.value && !bindingMismatch.value &&
  (relogin.value || (!reloginReturn.value && profile.value?.bindingState === "unbound")));
type PublishedForm = NonNullable<NonNullable<typeof profile.value>["bindingTemplate"]>;
const personalForm = shallowRef<PublishedForm>();
const bindingForm = computed(() => personalForm.value ?? profile.value?.bindingTemplate);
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
const title = computed(() => showCodeForm.value ? "账号绑定" : "企微账号");
watchEffect(() => { globalThis.document.title = title.value; });
const connectionLabel = { online: "在线", offline: "离线", unknown: "状态未知" };
const bindingLabels = { bound: "已绑定", unbound: "未绑定", identity_conflict: "身份错误" };
const bindingState = computed(() => bindingMismatch.value ? "identity_conflict" : profile.value?.bindingState);
const canVerifyRelogin = computed(() => bindingState.value === "bound" && profile.value?.reloginPending === true);
const bindingMarker = useWorkbenchMarker(() => canVerifyRelogin.value && !profileFailed.value && account.value &&
  !busy.value && !pending.value && !accessDenied.value && !message.value &&
  (!relogin.value || (showCodeForm.value && bindingForm.value && !bindingCode.value)) ? profile.value : undefined, "account", () => relogin.value);
const taskMarker = useWorkbenchMarker(() => bindingState.value === "bound" && !relogin.value && !pending.value &&
  !canVerifyRelogin.value && !profileFailed.value && !busy.value && !message.value ? account.value : undefined, "task");
const marker = computed(() => bindingMarker.value ?? taskMarker.value);
watch([profile, profileFailed], () => {
  if (profileFailed.value || bindingState.value !== "bound" ||
    (canVerifyRelogin.value && [lastSubmission, noRequest].includes(reloginNotice.value))) clearNotice();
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
  emit("sessionLost");
  clearProfile();
  account.value = undefined;
  context = undefined;
  pending.value = false;
  bindingCode.value = "";
  relogin.value = false;
  bindingMismatch.value = false;
  clearNotice();

  message.value = "企微认证已失效，请重新认证。";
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
  reloginReturn.value = intent === "relogin";
  try {
    const result = await props.api.completeWecomAccountAuthorization(authorization, lifetime.signal);
    if (lifetime.signal.aborted) return;
    emit("authenticated", result);
    context = result.context;
    account.value = result.account;
    await refreshProfile(result.context);
    if (lifetime.signal.aborted || !context) return;

    relogin.value = reloginReturn.value && canVerifyRelogin.value;
    if (reloginReturn.value && !relogin.value && !profileFailed.value) {
      if (bindingState.value === "bound") reloginNotice.value = noRequest;
      else bindingMismatch.value = true;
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
    if (lifetime.signal.aborted || !context) return;
    account.value = result.account;
    emit("authenticated", { context, account: result.account });
    void refreshProfile(context);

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
  if (!props.api || !context || busy.value || !showCodeForm.value || !bindingForm.value) return;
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
    if (lifetime.signal.aborted || input.context !== context || !showCodeForm.value ||
        input.bindingCode !== bindingCode.value.trim()) return;
    const result = await props.api.bindWecomAccount(input.context, input.bindingCode, lifetime.signal);
    if (lifetime.signal.aborted) return;
    bindingCode.value = "";
    if (verifyingRelogin) {
      closeRelogin(result.phase === "completed" ? lastSubmission : "已提交核验，请在 Sage 查看本轮重新登录结果。");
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
  if (busy.value || !canVerifyRelogin.value) return;
  clearNotice();
  void authorize(true);
}

function closeRelogin(notice = "") {
  relogin.value = false;
  bindingCode.value = "";
  message.value = "";
  clearNotice();
  if (globalThis.document.visibilityState === "visible") {
    reloginNotice.value = notice;
    if (notice === lastSubmission) noticeTimer = globalThis.setTimeout(clearNotice, 6000);
  }

  if (context) void refreshProfile(context, false);
  void nextTick(() => reloginTrigger.value?.focus());
}

function checkStatus() {
  if (busy.value) return;
  globalThis.clearTimeout(statusTimer);
  void readStatus();
}

function dispose() {
  lifetime.abort();
  clearNotice();
  clearProfile();
  globalThis.clearTimeout(statusTimer);
  globalThis.clearInterval(bindingTimer);
  account.value = undefined;

  context = undefined;
  bindingCode.value = "";
}
function refreshBindingOverview() {
  if (context && !busy.value && !pending.value && !relogin.value && globalThis.document.visibilityState === "visible")
    void refreshProfile(context, !profile.value);
}
function resumeOverview() {
  clearNotice();
  refreshBindingOverview();
}
let bindingTimer: ReturnType<typeof globalThis.setInterval> | undefined;
onMounted(() => {
  globalThis.document.addEventListener("visibilitychange", resumeOverview, { signal: lifetime.signal });
  globalThis.window.addEventListener("focus", resumeOverview, { signal: lifetime.signal });
  globalThis.window.addEventListener("blur", clearNotice, { signal: lifetime.signal });
  bindingTimer = globalThis.setInterval(refreshBindingOverview, 4000);
  globalThis.window.addEventListener("pagehide", dispose, { once: true });
  if (!props.api) message.value = "暂时无法打开企微账号页面。";
  else if (props.session) {
    context = props.session.context;
    account.value = props.session.account;
    void refreshProfile(context);
  } else if (props.entry.kind === "entry") void authorize();
  else void completeAuthorization();
});
onBeforeUnmount(() => {
  globalThis.window.removeEventListener("pagehide", dispose);
  dispose();
});
</script>

<template>
  <div
    class="wecom-mobile"
    :role="marker ? 'group' : undefined"
    :aria-label="marker"
  >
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
            v-if="bindingForm"
            v-model="bindingCode"
            :components="bindingForm.components"
            :relogin="relogin"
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
            v-if="canVerifyRelogin && !profileFailed"
            ref="reloginTrigger"
            type="button"
            class="text-action mobile-relogin"
            :disabled="busy"
            @click="openRelogin"
          >
            重新登录验证
          </button>
          <p
            v-if="reloginNotice && (reloginNotice !== lastSubmission || !canVerifyRelogin)"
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
    <footer
      v-if="account && !profileFailed && bindingState === 'bound' && !relogin && !pending"
      class="mobile-footer"
    >
      <a
        class="mobile-primary"
        :href="taskExecutionPath"
        @click.prevent="emit('task')"
      >查看当前任务</a>
    </footer>
  </div>
</template>
