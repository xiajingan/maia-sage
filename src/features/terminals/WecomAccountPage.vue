<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watchEffect } from "vue";
import { Check } from "typebox/value";
import { WecomAccountBindInputSchema } from "maia-mud-client/schemas";
import type { WecomAccountApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import BindingCodeForm from "./BindingCodeForm.vue";
import { openWecomExternalChat } from "../contacts/wecom-sdk";
import { readWecomAccountEntry, wecomAccountPath, wecomAuthorizationDestination } from "./wecom-binding-route";

const props = defineProps<{
  api?: WecomAccountApi;
  entry: ReturnType<typeof readWecomAccountEntry>;
}>();
type Account = Awaited<ReturnType<WecomAccountApi["getWecomAccountStatus"]>>["account"];
const account = shallowRef<Account>();
const busy = ref(false);
const pending = ref(false);
const message = ref("");
const accessDenied = ref(false);
const bindingCode = ref("");
const chatBusy = ref(false);
const chatMessage = ref("");
const handoffCode = ref("");
const queued = ref(false);
const lifetime = new globalThis.AbortController();
const title = computed(() => account.value?.state === "unbound" && !pending.value ? "账号绑定" : "企微账号");
watchEffect(() => { globalThis.document.title = title.value; });
const connectionLabel = { online: "在线", offline: "离线", unknown: "待确认" };
const invalidBinding = "未能完成绑定，请核对绑定码和 Sage 中的本轮状态。";
let context: string | undefined;
let statusTimer: ReturnType<typeof globalThis.setTimeout> | undefined;

async function authorize() {
  if (busy.value || lifetime.signal.aborted) return;
  if (!props.api) {
    globalThis.location.reload();
    return;
  }
  busy.value = true;
  message.value = "";
  try {
    const { authorizationUrl } = await props.api.startWecomAccountAuthorization(lifetime.signal);
    if (!lifetime.signal.aborted)
      globalThis.location.replace(wecomAuthorizationDestination(authorizationUrl));
  } catch {
    if (lifetime.signal.aborted) return;
    busy.value = false;
    message.value = "暂时无法发起企微认证，请在企业微信中重试。";
  }
}

async function completeAuthorization() {
  if (!props.api || props.entry.kind !== "return" || !props.entry.authorization) {
    message.value = "未能核验当前企微身份，请重新认证。";
    return;
  }
  busy.value = true;
  try {
    const result = await props.api.completeWecomAccountAuthorization(props.entry.authorization, lifetime.signal);
    if (lifetime.signal.aborted) return;
    context = result.context;
    account.value = result.account;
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
    if (!lifetime.signal.aborted) busy.value = false;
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
    if (result.account.state === "bound") pending.value = false;
    else if (remaining > 0)
      statusTimer = globalThis.setTimeout(() => void readStatus(remaining - 1), 2000);
  } catch (error) {
    if (lifetime.signal.aborted) return;
    if (error instanceof ApiFailure && [401, 403, 410].includes(error.status)) {
      account.value = undefined;
      context = undefined;
      pending.value = false;
      message.value = "企微认证已失效，请重新认证。";
    } else {
      message.value = "暂时无法核对账号状态，请稍后再检查。";
    }
  } finally {
    if (!lifetime.signal.aborted) busy.value = false;
  }
}

async function submit() {
  if (!props.api || !context || busy.value || pending.value || account.value?.state !== "unbound") return;
  const input = { context, bindingCode: bindingCode.value.trim() };
  if (!Check(WecomAccountBindInputSchema, input)) {
    message.value = invalidBinding;
    return;
  }
  busy.value = true;
  message.value = "";
  try {
    await props.api.bindWecomAccount(input.context, input.bindingCode, lifetime.signal);
    if (lifetime.signal.aborted) return;
    bindingCode.value = "";
    pending.value = true;
    await readStatus(5);
  } catch (error) {
    if (lifetime.signal.aborted) return;
    if (error instanceof ApiFailure && [400, 403, 404, 409, 410].includes(error.status)) {
      message.value = invalidBinding;
    } else {
      bindingCode.value = "";
      pending.value = true;
      await readStatus(5);
    }
  } finally {
    if (!lifetime.signal.aborted) busy.value = false;
  }
}

function checkStatus() {
  if (busy.value) return;
  globalThis.clearTimeout(statusTimer);
  void readStatus();
}

async function openTrialChat(code?: string) {
  if (!props.api || !context || chatBusy.value || account.value?.state !== "bound" || !account.value.trialTask) return;
  chatBusy.value = true;
  chatMessage.value = "";
  try {
    const { chatLaunch } = await props.api.getWecomAccountStatus(context, lifetime.signal, true, code ? { code } : undefined);
    if (!chatLaunch || (code && !chatLaunch.handoffReceipt)) throw new Error("unavailable");
    await openWecomExternalChat(chatLaunch, lifetime.signal);
    if (code && chatLaunch.handoffReceipt) {
      await props.api.getWecomAccountStatus(context, lifetime.signal, undefined, { code, receipt: chatLaunch.handoffReceipt });
      chatMessage.value = "已打开聊天，等待 Celt 执行。";
      return;
    }
    chatMessage.value = "已打开聊天。请在企微会话中输入任务正文并发送一次。";
  } catch (error) {
    if (!lifetime.signal.aborted)
      chatMessage.value = error instanceof ApiFailure && error.status === 401
        ? "企微认证已过期。请重新打开账号页。"
        : "未能打开企鹅的单聊，请稍后重试。";
  } finally {
    chatBusy.value = false;
  }
}

function submitHandoff() {
  const code = handoffCode.value;
  if (!/^[a-f0-9]{32}$/.test(code) || chatBusy.value) return;
  handoffCode.value = "";
  void openTrialChat(code);
}

async function queueTrialTask() {
  if (!props.api || !context || chatBusy.value || queued.value) return;
  chatBusy.value = true;
  chatMessage.value = "";
  try {
    const { queuedTrial } = await props.api.getWecomAccountStatus(context, lifetime.signal, undefined, { queue: true });
    if (!queuedTrial) throw new Error("unavailable");
    queued.value = true;
    chatMessage.value = `任务已创建。返回企微主窗口，Celt 将发送「${queuedTrial.text}」。`;
  } catch (error) {
    if (!lifetime.signal.aborted)
      chatMessage.value = error instanceof ApiFailure && error.status === 409
        ? "终端发送配置尚未就绪。"
        : "暂未确认任务是否创建，请使用本页重试。";
  } finally {
    chatBusy.value = false;
  }
}

function dispose() {
  lifetime.abort();
  globalThis.clearTimeout(statusTimer);
  account.value = undefined;
  context = undefined;
  bindingCode.value = "";
  handoffCode.value = "";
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
  <main
    id="main"
    class="account-page"
    :aria-busy="busy"
  >
    <PageHeader :title="title" />
    <section
      v-if="account || pending || message"
      class="panel notice account-panel"
    >
      <template v-if="account?.state === 'bound'">
        <div role="status">
          <StatusText
            label="已绑定企微账号"
            tone="success"
          />
        </div>
        <dl class="terminal-facts">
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
        <div>
          <button
            type="button"
            :disabled="busy"
            @click="checkStatus"
          >
            刷新状态
          </button>
        </div>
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
      <template v-else-if="account?.state === 'unbound'">
        <p>当前企微账号尚未绑定。请输入 Sage 本轮终端绑定码。</p>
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
          @click="authorize"
        >
          重新认证
        </button>
      </div>
    </section>
    <section
      v-if="account?.state === 'bound' && account.trialTask"
      class="panel notice account-panel"
      aria-labelledby="trial-task-title"
    >
      <h2 id="trial-task-title">
        测试任务
      </h2>
      <p>
        给 <button
          type="button"
          :disabled="chatBusy"
          @click="openTrialChat()"
        >
          {{ account.trialTask.recipient }}
        </button>
        发消息
      </p>
      <p>{{ account.trialTask.text }}</p>
      <button
        type="button"
        :disabled="queued || chatBusy"
        @click="queueTrialTask"
      >
        创建 Celt 自动发送任务
      </button>
      <form @submit.prevent="submitHandoff">
        <label for="fixed-chat-handoff">任务会话码</label>
        <input
          id="fixed-chat-handoff"
          v-model="handoffCode"
          autocomplete="off"
          maxlength="32"
          :spellcheck="false"
          :disabled="chatBusy"
        >
        <button
          type="submit"
          :disabled="chatBusy"
        >
          打开任务会话
        </button>
      </form>
      <p
        v-if="chatBusy || chatMessage"
        role="status"
      >
        {{ chatBusy ? "正在打开聊天…" : chatMessage }}
      </p>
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
</style>
