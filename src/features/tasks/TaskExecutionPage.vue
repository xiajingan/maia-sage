<script setup lang="ts">
import { useWorkbenchMarker } from "../terminals/workbench-marker";
import { computed, onBeforeUnmount, onMounted, shallowRef, ref, watch } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import TemplateFields from "../automation/TemplateFields.vue";
import MemberProfileName from "../contacts/MemberProfileName.vue";
import { useAccountProfile } from "../terminals/account-profile";
import "../../styles/wecom-mobile.css";
import { loadWecomSdk } from "../contacts/wecom-sdk";
import { legacyTaskExecutionPath, readWecomAccountEntry, taskExecutionPath, wecomAccountPath, wecomAuthorizationDestination } from "../terminals/wecom-binding-route";
import { forgetTaskDocument, rememberTaskDocument, resumeTaskDocument } from "./task-session";
import { taskAnchor } from "./task-anchors";
import { applyTaskStep, inspectTaskHost } from "./task-host";
import { createTaskExecutionPage } from "./task-execution-page";

// Older executions have only the two original anchors.
const legacyLayout = [
  {id: "contact", type: "contact", version: 1, label: ""},
  {id: "text", type: "text", version: 1, label: ""},
] as const;
type Session = Awaited<ReturnType<TaskExecutionApi["completeWecomAccountAuthorization"]>>;
const props = defineProps<{
  api?: TaskExecutionApi;
  entry: ReturnType<typeof readWecomAccountEntry>;
  taskPath: typeof taskExecutionPath | typeof legacyTaskExecutionPath;
  session?: Session;
}>();
const emit = defineEmits<{ authenticated: [session: Session]; sessionLost: []; account: [] }>();
const page = shallowRef<ReturnType<typeof createTaskExecutionPage>>();
const notice = ref("");
const lifetime = new globalThis.AbortController();
const { profile, name, failed: profileFailed, refresh: refreshProfile, clear: clearProfile } = useAccountProfile(props.api, () => {
  forgetTaskDocument();
  emit("sessionLost");
  page.value?.dispose();
  page.value = undefined;
  notice.value = "企微授权已失效，请重新认证。";
});
const authorized = computed(() => page.value && page.value.phase.value !== "unauthorized");
const canShowExecution = computed(() => !profile.value || profile.value.bindingState === "bound");
const task = computed(() => canShowExecution.value ? page.value?.task.value : undefined);
const phase = computed(() => page.value?.phase.value);
watch(phase, (next) => {
  if (next === "unauthorized" || next === "unbound") forgetTaskDocument();
  if (next === "unauthorized") emit("sessionLost");
});
watch(profile, (value) => { if (value && value.bindingState !== "bound") forgetTaskDocument(); });
const action = computed(() => canShowExecution.value ? page.value?.action.value : undefined);
const taskMarker = useWorkbenchMarker(() => phase.value === "active" && task.value?.stage === "preparing" &&
  !page.value?.busy.value && !profileFailed.value &&
  (action.value === "open_chat" || task.value.step === "none") ? task.value : undefined, "task");
const returnMarker = useWorkbenchMarker(() => authorized.value && !page.value?.busy.value && !profileFailed.value &&
  profile.value?.bindingState === "bound" && profile.value.reloginPending ? profile.value : undefined, "account");
const marker = computed(() => returnMarker.value ?? taskMarker.value);
const anchor = computed(() => taskAnchor(action.value));
const guidance = computed(() => {
  if (!task.value || page.value?.busy.value || page.value?.message.value) return "";
  if (anchor.value) return anchor.value.guidance(task.value);
  if (task.value.waitingReason === "occupied") return "正在完成上一位联系人的操作，请稍候。";
  if (task.value.waitingReason === "review") return "上一次操作的结果待核实，请勿重复操作。";
  if (task.value.waitingReason === "wrong_host") return "请进入对应客户的聊天侧栏。";
  if (task.value.step === "none") return task.value.stage === "preparing"
    ? "本轮打开会话入口暂不可用。请刷新当前任务，或查看任务执行结果。" : "等待本轮填入许可。";
  return task.value.recipientKind === "internal"
    ? "当前侧边栏不能核实内部成员身份，已停止自动填入和发送。"
    : "本轮操作暂不可用，请查看任务执行结果。";
});
async function enter() {
  const { api, entry } = props;
  if (!api) { notice.value = "暂时无法打开任务执行页。"; return; }
  const { signal } = lifetime;
  try {
    const resumed = !props.session && entry.kind === "entry"
      ? await resumeTaskDocument(api, props.taskPath, signal) : undefined;
    if (signal.aborted) return;
    if (!resumed && !props.session) forgetTaskDocument();
    if (!resumed && !props.session && entry.kind === "entry") {
      const result = await api.startWecomAccountAuthorization(signal, { returnTo: props.taskPath });
      if (!signal.aborted) globalThis.location.replace(wecomAuthorizationDestination(result.authorizationUrl));
      return;
    }
    const authorization = entry.kind === "return" ? entry.authorization : undefined;
    if (!resumed && !props.session && !authorization) { notice.value = "未能核验当前企微身份，请重新认证。"; return; }
    const result = props.session ?? resumed?.session ?? await api.completeWecomAccountAuthorization(authorization!, signal);
    if (!signal.aborted && !props.session && !resumed) await rememberTaskDocument(props.taskPath, result, signal);
    if (signal.aborted) return;
    emit("authenticated", result);
    const windows = /\bWindows NT\b/i.test(globalThis.navigator.userAgent);
    page.value = createTaskExecutionPage(api, result.context, result.account, {
      inspect: async (signature, signal, recipient) =>
        inspectTaskHost((await loadWecomSdk()).wx, signature, signal, recipient, windows),
      apply: async (launch, request, step, text, dispatch) =>
        applyTaskStep((await loadWecomSdk()).wx, launch, request, step, windows, text, dispatch),
    });
    void refreshProfile(result.context);
    if (!globalThis.document.hidden) await page.value.refresh(true, resumed?.view);
  } catch (error) {
    if (!signal.aborted) notice.value = error instanceof ApiFailure && [400, 401, 403, 404, 410].includes(error.status)
      ? "未能核验当前企微身份，请重新认证。" : "暂时无法核实当前任务。";
  }
}
function visibility() {
  if (globalThis.document.hidden) page.value?.suspend();
  else if (page.value && !lifetime.signal.aborted) {
    if (props.session) void refreshProfile(props.session.context, !profile.value);
    void page.value.refresh();
  }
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
  globalThis.window.addEventListener("pagehide", dispose);
  void enter();
});
onBeforeUnmount(() => {
  globalThis.document.removeEventListener("visibilitychange", visibility);
  globalThis.window.removeEventListener("focus", visibility);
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
      tabindex="-1"
      class="wecom-mobile-main"
    >
      <header class="mobile-between mobile-task-head">
        <a
          :href="wecomAccountPath"
          @click.prevent="emit('account')"
        >返回首页</a>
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
        <TemplateFields
          :key="task.executionId + '/' + task.stage"
          :items="task.components ?? legacyLayout"
          :disabled="page?.busy.value"
        >
          <template #contact>
            <p class="mobile-label mobile-field-title">
              目标联系人
            </p>
            <button
              v-if="action === 'open_chat'"
              :key="task.executionId + '/' + task.viewRevision"
              type="button"
              class="mobile-target"
              :data-component-id="task.componentId"
              :data-anchor="action"
              :aria-label="anchor?.label(task)"
              @click="page?.perform()"
            >
              <strong>{{ task.recipient }}</strong><span>{{ task.buttonLabel }} ›</span>
            </button>
            <p
              v-else
              class="mobile-target"
            >
              <strong>{{ task.recipient }}</strong>
            </p>
          </template>
          <template #text>
            <template v-if="task.stage === 'running' && task.text">
              <p class="mobile-label mobile-field-title">
                待发送正文
              </p>
              <p class="mobile-message">
                {{ task.text }}
              </p>
              <button
                v-if="action === 'sidebar_draft'"
                :key="task.executionId + '/' + task.viewRevision"
                type="button"
                class="mobile-primary primary"
                :data-component-id="task.componentId"
                :data-anchor="action === 'sidebar_draft' ? action : undefined"
                :aria-label="action === 'sidebar_draft' ? anchor?.label(task) : undefined"
                @click="page?.fillDraft()"
              >
                {{ task.buttonLabel }}
              </button>
            </template>
          </template>
        </TemplateFields>
        <p
          v-if="guidance || page?.message.value || page?.busy.value"
          role="status"
          class="mobile-label mobile-hint"
        >
          {{ page?.busy.value ? (task.stage === "preparing" ? "正在打开会话…" : "正在填入聊天输入框…") : page?.message.value || guidance }}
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
          已结束的任务可在 Sage 任务详情中查看结果。
        </p>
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
          </p><a
            :href="taskPath"
            @click="forgetTaskDocument"
          >重新认证</a>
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
          正在加载任务…
        </p>
      </section>
    </main>
  </div>
</template>
