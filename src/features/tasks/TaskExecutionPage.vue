<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, ref, watch } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import MemberProfileName from "../contacts/MemberProfileName.vue";
import { useAccountProfile } from "../terminals/account-profile";
import "../../styles/wecom-mobile.css";
import { loadWecomSdk } from "../contacts/wecom-sdk";
import { legacyTaskExecutionPath, readWecomAccountEntry, taskExecutionPath, wecomAccountPath, wecomAuthorizationDestination } from "../terminals/wecom-binding-route";
import { applyTaskStep, inspectTaskHost } from "./task-host";
import { createTaskExecutionPage } from "./task-execution-page";

type Session = Awaited<ReturnType<TaskExecutionApi["completeWecomAccountAuthorization"]>>;
const props = defineProps<{
  api?: TaskExecutionApi;
  entry: ReturnType<typeof readWecomAccountEntry>;
  taskPath: typeof taskExecutionPath | typeof legacyTaskExecutionPath;
  verifiedVersions?: string[];
  session?: Session;
}>();
const emit = defineEmits<{ authenticated: [session: Session]; sessionLost: []; account: [] }>();
const page = shallowRef<ReturnType<typeof createTaskExecutionPage>>();
const notice = ref("");
const lifetime = new globalThis.AbortController();
const { profile, name, failed: profileFailed, refresh: refreshProfile, clear: clearProfile } = useAccountProfile(props.api, () => {
  emit("sessionLost");
  page.value?.dispose();
  page.value = undefined;
  notice.value = "企微授权已失效，请重新认证。";
});
const authorized = computed(() => page.value && page.value.phase.value !== "unauthorized");
const canShowExecution = computed(() => !profile.value || profile.value.bindingState === "bound");
const task = computed(() => canShowExecution.value ? page.value?.task.value : undefined);
const phase = computed(() => page.value?.phase.value);
watch(phase, (next) => { if (next === "unauthorized") emit("sessionLost"); });
const action = computed(() => canShowExecution.value ? page.value?.action.value : undefined);
const guidance = computed(() => {
  if (!task.value || page.value?.busy.value || page.value?.message.value) return "";
  if (action.value === "open_chat") return task.value.actionVersion === 2
    ? "打开目标单聊后，在该会话的侧边栏填入正文。" : "点击联系人名称打开目标单聊。";
  if (action.value === "sidebar_draft") return "已核对目标单聊，可填入正文。";
  if (task.value.actionVersion !== 2) return "本次执行由 Celt 按原版本处理。";
  if (task.value.step === "none") return "等待 Celt 核对本次执行。";
  switch (page.value?.host.value) {
    case "different_chat": return "当前单聊与任务客户不一致。";
    case "unverified": return "当前企微版本尚未核验草稿填入。";
    case "workbench": return "请在任务客户的单聊侧边栏继续。";
    case "sidebar": return "请从企微工作台打开任务会话。";
    default: return "正在核对企微入口，暂时无法操作。";
  }
});
async function enter() {
  const { api, entry } = props;
  if (!api) { notice.value = "暂时无法打开任务执行页。"; return; }
  const { signal } = lifetime;
  try {
    if (!props.session && entry.kind === "entry") {
      const result = await api.startWecomAccountAuthorization(signal, { returnTo: props.taskPath });
      if (!signal.aborted) globalThis.location.replace(wecomAuthorizationDestination(result.authorizationUrl));
      return;
    }
    const authorization = entry.kind === "return" ? entry.authorization : undefined;
    if (!props.session && !authorization) { notice.value = "未能核验当前企微身份，请重新认证。"; return; }
    const result = props.session ?? await api.completeWecomAccountAuthorization(authorization!, signal);
    if (signal.aborted) return;
    emit("authenticated", result);
    const policy = { userAgent: globalThis.navigator.userAgent, versions: props.verifiedVersions ?? [] };
    page.value = createTaskExecutionPage(api, result.context, result.account, {
      inspect: async (config, request, recipient) =>
        inspectTaskHost((await loadWecomSdk()).wx, config, request, recipient, policy),
      apply: async (launch, request, step, dispatch) =>
        applyTaskStep((await loadWecomSdk()).wx, launch, request, step, policy, dispatch),
    });
    void refreshProfile(result.context);
    if (!globalThis.document.hidden) await page.value.refresh();
  } catch (error) {
    if (!signal.aborted) notice.value = error instanceof ApiFailure && [400, 401, 403, 404, 410].includes(error.status)
      ? "未能核验当前企微身份，请重新认证。" : "暂时无法核实当前任务。";
  }
}
function visibility() {
  if (globalThis.document.hidden) page.value?.suspend();
  else void page.value?.refresh();
}
function restore(event: globalThis.PageTransitionEvent) {
  if (event.persisted) globalThis.location.reload();
}
function dispose() {
  lifetime.abort();
  clearProfile();
  page.value?.dispose();
}
onMounted(() => {
  globalThis.document.title = "任务执行";
  globalThis.document.addEventListener("visibilitychange", visibility);
  globalThis.window.addEventListener("focus", visibility);
  globalThis.window.addEventListener("pageshow", restore);
  globalThis.window.addEventListener("pagehide", dispose);
  void enter();
});
onBeforeUnmount(() => {
  globalThis.document.removeEventListener("visibilitychange", visibility);
  globalThis.window.removeEventListener("focus", visibility);
  globalThis.window.removeEventListener("pageshow", restore);
  globalThis.window.removeEventListener("pagehide", dispose);
  dispose();
});
</script>

<template>
  <div class="wecom-mobile">
    <main
      id="main"
      tabindex="-1"
      class="wecom-mobile-main"
    >
      <header class="mobile-between mobile-task-head">
        <h1>当前任务</h1>
        <button
          v-if="authorized && (task || phase === 'unavailable')"
          type="button"
          class="text-action"
          @click="page?.refresh()"
        >
          刷新当前任务
        </button>
      </header>
      <article
        v-if="task"
        class="mobile-card mobile-task"
        aria-label="当前执行"
      >
        <div class="mobile-between">
          <h2>{{ task.name }}</h2>
          <span class="mobile-stage">{{ task.stage === "preparing" ? "准备执行" : "执行中" }}</span>
        </div>
        <p class="mobile-label">
          执行账号 · <MemberProfileName :grant="name" />
        </p>
        <p class="mobile-label mobile-field-title">
          目标联系人
        </p>
        <button
          v-if="action === 'open_chat'"
          :key="task.executionId"
          type="button"
          class="mobile-target"
          :aria-label="`打开任务会话：${task.recipient}（执行 ${task.executionId}）`"
          @click="page?.perform()"
        >
          <strong>{{ task.recipient }}</strong><span>打开会话 ›</span>
        </button>
        <p
          v-else
          class="mobile-target"
        >
          <strong>{{ task.recipient }}</strong>
        </p>
        <p class="mobile-label mobile-field-title">
          待发送正文
        </p>
        <p class="mobile-message">
          {{ task.text }}
        </p>
        <button
          type="button"
          class="mobile-primary primary"
          :disabled="action !== 'sidebar_draft'"
          :aria-label="action === 'sidebar_draft' ? `填入聊天输入框（执行 ${task.executionId}）` : undefined"
          @click="page?.perform()"
        >
          填入聊天输入框
        </button>
        <p
          v-if="guidance || page?.message.value || page?.busy.value"
          role="status"
          class="mobile-label mobile-hint"
        >
          {{ page?.busy.value ? "正在核对当前步骤…" : page?.message.value || guidance }}
        </p>
      </article>
      <section
        v-else-if="phase === 'idle' && canShowExecution"
        class="mobile-card mobile-idle"
        role="status"
      >
        <span
          aria-hidden="true"
          class="mobile-idle-mark"
        >✓</span>
        <h2>当前没有正在执行的任务</h2>
        <p class="mobile-label">
          执行账号 · <MemberProfileName :grant="name" />
        </p>
      </section>
      <section
        v-else
        class="mobile-card"
        aria-label="任务状态"
      >
        <template v-if="profile?.bindingState === 'identity_conflict' || profile?.bindingState === 'unbound' || phase === 'unbound'">
          <p role="status">
            {{ profile?.bindingState === "identity_conflict" ? "当前企微绑定身份错误。" : "当前企微账号尚未绑定。" }}
          </p>
          <a :href="wecomAccountPath" @click.prevent="emit('account')">返回企微账号</a>
        </template>
        <p
          v-else-if="phase === 'unavailable'"
          role="alert"
        >
          暂时无法核实当前任务。
        </p>
        <template v-else-if="notice || phase === 'unauthorized'">
          <p role="alert">
            {{ notice || "企微授权已失效，请重新认证。" }}
          </p><a :href="taskPath">重新认证</a>
        </template>
        <template v-else-if="profileFailed">
          <p role="alert">
            暂时无法核实当前账号。
          </p><a :href="taskPath">重新核对账号</a>
        </template>
        <p
          v-else
          role="status"
        >
          正在核对当前任务…
        </p>
      </section>
    </main>
  </div>
</template>
