<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, ref } from "vue";
import type { TaskExecutionApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import PageHeader from "../../ui/PageHeader.vue";
import StandaloneHeader from "../../ui/StandaloneHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { loadWecomSdk } from "../contacts/wecom-sdk";
import { readWecomAccountEntry, taskExecutionPath, wecomAccountPath, wecomAuthorizationDestination } from "../terminals/wecom-binding-route";
import { applyTaskStep, inspectTaskHost } from "./task-host";
import { createTaskExecutionPage } from "./task-execution-page";

const props = defineProps<{
  api?: TaskExecutionApi;
  entry: ReturnType<typeof readWecomAccountEntry>;
  verifiedVersions?: string[];
}>();
const page = shallowRef<ReturnType<typeof createTaskExecutionPage>>();
const notice = ref("");
const lifetime = new globalThis.AbortController();
const authorized = computed(() => page.value && page.value.phase.value !== "unauthorized");
const account = computed(() => authorized.value ? page.value?.account.value : undefined);
const task = computed(() => page.value?.task.value);
const phase = computed(() => page.value?.phase.value);
const action = computed(() => page.value?.action.value);
const operationLabel = computed(() => action.value === "open_chat" ? "打开任务会话" : "填入聊天输入框");
const guidance = computed(() => {
  if (!task.value || page.value?.busy.value || action.value || page.value?.message.value) return "";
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
    if (entry.kind === "entry") {
      const result = await api.startWecomAccountAuthorization(signal, { returnTo: taskExecutionPath });
      if (!signal.aborted) globalThis.location.replace(wecomAuthorizationDestination(result.authorizationUrl));
      return;
    }
    if (!entry.authorization) { notice.value = "未能核验当前企微身份，请重新认证。"; return; }
    const result = await api.completeWecomAccountAuthorization(entry.authorization, signal);
    if (signal.aborted) return;
    const policy = { userAgent: globalThis.navigator.userAgent, versions: props.verifiedVersions ?? [] };
    page.value = createTaskExecutionPage(api, result.context, result.account, {
      inspect: async (config, request, recipient) =>
        inspectTaskHost((await loadWecomSdk()).wx, config, request, recipient, policy),
      apply: async (launch, request, step, text, dispatch) =>
        applyTaskStep((await loadWecomSdk()).wx, launch, request, step, text, policy, dispatch),
    });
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
  <StandaloneHeader />
  <main
    id="main"
    tabindex="-1"
    class="execution-page"
  >
    <PageHeader title="任务执行">
      <template #breadcrumb>
        <a :href="wecomAccountPath">返回企微账号</a>
      </template>
      <template
        v-if="authorized"
        #actions
      >
        <button
          type="button"
          @click="page?.refresh()"
        >
          刷新当前任务
        </button>
      </template>
    </PageHeader>
    <section
      class="panel notice"
      aria-label="当前执行"
    >
      <p v-if="account?.state === 'bound'">
        当前账号 {{ account.memberId }} · {{ account.accountId }}
      </p>
      <template v-if="task">
        <h2>{{ task.name }}</h2>
        <StatusText
          :label="task.stage === 'preparing' ? '准备执行' : '执行中'"
          tone="info"
        />
        <p>目标客户 {{ task.recipient }}</p>
        <button
          v-if="action"
          :key="`${task.executionId}/${action}`"
          type="button"
          class="primary"
          :aria-label="`${operationLabel}${action === 'open_chat' ? '：' + task.recipient : ''}（执行 ${task.executionId}）`"
          @click="page?.perform()"
        >
          {{ operationLabel }}
        </button>
        <p
          v-if="guidance || page?.message.value || page?.busy.value"
          role="status"
        >
          {{ page?.busy.value ? "正在核对当前步骤…" : page?.message.value || guidance }}
        </p>
        <p class="muted">
          执行 {{ task.executionId }}
        </p>
        <p class="execution-text">
          {{ task.text }}
        </p>
      </template>
      <p
        v-else-if="phase === 'idle'"
        role="status"
      >
        暂无正在执行的任务。
      </p>
      <p
        v-else-if="phase === 'unbound'"
        role="status"
      >
        当前企微账号尚未绑定，请返回企微账号完成绑定。
      </p>
      <p
        v-else-if="phase === 'unavailable'"
        role="alert"
      >
        暂时无法核实当前任务。
      </p>
      <template v-else-if="notice || phase === 'unauthorized'">
        <p role="alert">
          {{ notice || "企微授权已失效，请重新认证。" }}
        </p>
        <a :href="taskExecutionPath">重新认证</a>
      </template>
      <p
        v-else
        role="status"
      >
        正在核对当前任务…
      </p>
    </section>
  </main>
</template>

<style scoped>
.execution-page { max-inline-size: var(--reading-width); overflow-wrap: anywhere; }
.execution-page .panel { justify-items: start; gap: var(--space-2); }
.execution-page .panel :is(h2, p) { margin-block: 0; }
.execution-text { white-space: pre-wrap; }
</style>
