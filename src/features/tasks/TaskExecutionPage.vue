<script setup lang="ts">
import { computed } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import TemplateFields from "../automation/TemplateFields.vue";
import MemberProfileName from "../contacts/MemberProfileName.vue";
import { taskAnchor } from "./task-anchors";
import type { createTaskExecutionPage } from "./task-execution-page";

// Older executions have only the two original anchors.
const legacyLayout = [
  {id: "contact", type: "contact", version: 1, label: ""},
  {id: "text", type: "text", version: 1, label: ""},
] as const;
const props = defineProps<{
  page: ReturnType<typeof createTaskExecutionPage>;
  name?: GetWecomAccountProfileResponse["name"];
  marker?: string;
}>();
const task = computed(() => props.page.task.value);
const action = computed(() => props.page.action.value);
const anchor = computed(() => taskAnchor(action.value));
const guidance = computed(() => {
  if (!task.value || props.page.busy.value || props.page.message.value) return "";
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
        <h1>当前任务</h1>
        <button
          type="button"
          class="text-action"
          @click="page.refresh()"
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
          :key="task.taskId + '/' + task.executionId"
          :items="task.components ?? legacyLayout"
          :disabled="page.busy.value"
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
              @click="page.perform()"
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
                @click="page.fillDraft()"
              >
                {{ task.buttonLabel }}
              </button>
            </template>
          </template>
        </TemplateFields>
        <p
          v-if="guidance || page.message.value || page.busy.value"
          role="status"
          class="mobile-label mobile-hint"
        >
          {{ page.busy.value ? (task.stage === "preparing" ? "正在打开会话…" : "正在填入聊天输入框…") : page.message.value || guidance }}
        </p>
      </article>
    </main>
  </div>
</template>
