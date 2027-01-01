<script setup lang="ts">
import { inPhase, type ExecutionPhase } from "../automation/execution-phase";
import { computed } from "vue";
import type { GetWecomAccountProfileResponse } from "maia-mud-client";
import AutomaticFollowup from "../automation/AutomaticFollowup.vue";
import TemplateFields from "../automation/TemplateFields.vue";
import TaskInfo from "./TaskInfo.vue";
import { taskAnchor } from "./task-anchors";
import type { createTaskExecutionPage } from "./task-execution-page";

// Older executions have only the two original anchors.
const legacyLayout = [
  { id: "contact", type: "contact", version: 1, label: "" },
  { id: "text", type: "text", version: 1, label: "" },
] as const;
const props = defineProps<{
  page: ReturnType<typeof createTaskExecutionPage>;
  name?: GetWecomAccountProfileResponse["name"];
  marker?: string;
}>();
const followup = computed(() => props.page.followup);
const form = computed(() => followup.value.form.value);
const automatic = computed(() => form.value?.mode === "automatic");
function latest(id: string) {
  const value = form.value?.values[id];
  if (!value) return "";
  return "value" in value ? value.value : value.checked ? "已勾选" : "未勾选";
}
const task = computed(() => props.page.task.value);
const executionPhase = computed<ExecutionPhase>(() => {
  if (form.value) {
    if (followup.value.done.value) return "completed";
    return form.value.enabled ? "running" : "preparing";
  }
  if (props.page.draftConfirmed.value) return "completed";
  return task.value?.stage === "running" && task.value.text ? "running" : "preparing";
});
const formItems = computed(() => form.value?.components.filter(c => inPhase(c, executionPhase.value)) ?? []);
const taskItems = computed(() => task.value?.components?.filter(c =>
  inPhase(c, executionPhase.value) && (c.type !== "text" || executionPhase.value === "running"),
));
const action = computed(() => props.page.action.value);
const anchor = computed(() => taskAnchor(action.value));
const guidance = computed(() => {
  if (!task.value || props.page.busy.value || props.page.message.value)
    return "";
  if (anchor.value) return anchor.value.guidance(task.value);
  if (task.value.waitingReason === "occupied")
    return "正在完成上一位联系人的操作，请稍候。";
  if (task.value.waitingReason === "review")
    return "上一次操作的结果待核实，请勿重复操作。";
  if (task.value.waitingReason === "wrong_host")
    return "请进入对应客户的聊天侧栏。";
  if (task.value.step === "none")
    return task.value.stage === "preparing"
      ? "本轮打开会话入口暂不可用。请刷新当前任务，或查看任务执行结果。"
      : "等待本轮填入许可。";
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
      <article
        v-if="form"
        :data-followup-mode="form.mode"
        class="mobile-card mobile-task"
        aria-label="客户跟进记录"
      >
        <template v-if="executionPhase === 'completed'">
          <TaskInfo
            v-for="item in formItems"
            :key="item.id"
            :phase="executionPhase"
            :item="item"
            :source="form"
            :grant="name"
          />
          <p
            v-if="!formItems.length"
            role="status"
          >
            {{ followup.message.value }}
          </p>
        </template>
        <p
          v-else-if="followup.paused.value"
          role="status"
        >
          正在核对当前客户…
        </p>
        <template v-else-if="!form.enabled">
          <TemplateFields
            :key="form.executionId"
            :items="formItems"
            disabled
            manual
          >
            <template #info="{ item }">
              <TaskInfo
                :phase="executionPhase"
                :item="item"
                :source="form"
                :grant="name"
              />
            </template>
            <template #text="{ item }">
              <button
                disabled
                class="mobile-target"
              >
                {{ item.label }}
              </button>
            </template>
            <template #contact="{ item }">
              <button
                :key="form.executionId + '/' + item.id"
                type="button"
                class="mobile-target"
                data-anchor="open_chat"
                :data-component-id="item.id"
                :aria-label="'打开任务会话：' + form.recipient + '（执行 ' + form.executionId + '）'"
                :disabled="!followup.navigation.value || followup.busy.value || !!followup.guidance(item.id)"
                @click="followup.useChat(item.id)"
              >
                <strong>{{ form.recipient }}</strong><span>{{ item.label }} ›</span>
              </button>
            </template>
          </TemplateFields>
          <p
            v-if="!followup.navigation.value"
            role="status"
          >
            {{
              form.waitingReason === "wrong_host"
                ? "请进入对应客户的聊天侧栏。"
                : "当前记录正在核对，请等待任务更新。"
            }}
          </p>
        </template>
        <template v-else>
          <div
            v-if="automatic && followup.automaticInput.value && followup.completion.value"
            :key="form.executionId"
            role="group"
            :aria-label="'自动跟进执行 ' + form.executionId"
          >
            <AutomaticFollowup
              v-model="followup.automaticNotes.value"
              :items="formItems"
              :input="followup.automaticInput.value"
              :completion="followup.completion.value"
              :disabled="followup.locked.value"
              @submit="followup.submit(followup.completion.value)"
            >
              <template #info="{ item }">
                <TaskInfo
                  :phase="executionPhase"
                  :item="item"
                  :source="form"
                  :grant="name"
                />
              </template>
              <template #contact="{ item }">
                <button
                  type="button"
                  class="mobile-target"
                  data-anchor="open_chat"
                  :aria-label="'打开任务会话：' + form.recipient + '（执行 ' + form.executionId + '）'"
                  :disabled="followup.locked.value"
                  @click="followup.useChat(item.id)"
                >
                  <strong>{{ form.recipient }}</strong><span>{{ item.label }} ›</span>
                </button>
              </template>
            </AutomaticFollowup>
          </div>
          <TemplateFields
            v-else-if="!automatic"
            :key="form.taskId + '/' + form.executionId"
            v-model="followup.fields.value"
            manual
            :items="formItems"
            :completion="followup.completion.value"
            :require-filled="form.buttons.filter(button => button.requireFilled).map(button => button.button)"
            :disabled="followup.locked.value"
            @edit="followup.edit"
            @invoke="followup.submit($event)"
          >
            <template #info="{ item }">
              <TaskInfo
                :phase="executionPhase"
                :item="item"
                :source="form"
                :grant="name"
              />
            </template>
            <template #contact="{ item }">
              <button
                type="button"
                class="mobile-target"
                :disabled="followup.locked.value || !!followup.guidance(item.id)"
                @click="followup.useChat(item.id)"
              >
                <strong>{{ form.recipient }}</strong>
                <span class="followup-label">{{ item.label }}</span>
              </button>
              <small
                v-if="followup.guidance(item.id)"
                class="mobile-label"
              >
                {{ followup.guidance(item.id) }}
              </small>
            </template>
            <template #text="{ item }">
              <p class="mobile-message">
                {{ item.content }}
              </p>
              <button
                type="button"
                class="mobile-target"
                :disabled="followup.locked.value || !!followup.guidance(item.id)"
                @click="followup.useChat(item.id)"
              >
                {{ item.label }}
              </button>
              <small class="mobile-label">
                {{ followup.guidance(item.id) || "仅填入聊天框，发送由你确认。" }}
              </small>
            </template>
          </TemplateFields>
          <p
            role="status"
            class="mobile-label mobile-hint"
          >
            {{
              followup.chatBusy.value ? "正在连接企微…" : followup.busy.value ? "正在核对写入结果…" : followup.message.value
            }}
          </p>
          <template v-if="!automatic && followup.conflict.value">
            <h3>最新草稿</h3>
            <template
              v-for="item in formItems"
              :key="item.id"
            >
              <p
                v-if="form.values[item.id]"
                class="mobile-message"
              >
                {{ item.label }} · {{ latest(item.id) }}
              </p>
            </template>
            <button
              type="button"
              :disabled="followup.busy.value"
              @click="followup.resolve(false)"
            >
              使用最新草稿
            </button>
            <button
              type="button"
              :disabled="followup.busy.value"
              @click="followup.resolve(true)"
            >
              保留本页编辑
            </button>
          </template>
          <button
            v-else-if="!automatic && followup.pending.value"
            type="button"
            :disabled="followup.busy.value"
            @click="followup.submit(followup.pending.value.buttonId, true)"
          >
            核对原请求
          </button>
        </template>
      </article>
      <article
        v-else-if="task"
        class="mobile-card mobile-task"
        aria-label="当前执行"
      >
        <TemplateFields
          :key="task.taskId + '/' + task.executionId + (executionPhase === 'completed' ? '/done' : '')"
          :items="taskItems ?? (executionPhase === 'completed' ? [] : legacyLayout)"
          :disabled="page.busy.value"
        >
          <template #info="{ item }">
            <TaskInfo
              :phase="executionPhase"
              :item="item"
              :source="task"
              :grant="name"
            />
          </template>
          <template #contact>
            <button
              v-if="action === 'open_chat'"
              :key="task.componentId"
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
            <p class="mobile-label mobile-field-title">
              待发送正文
            </p>
            <p
              v-if="task.stage !== 'running' || !task.text"
              class="mobile-label"
            >
              进入目标客户的聊天侧栏后可填入。
            </p>
            <template v-else>
              <p class="mobile-message">
                {{ task.text }}
              </p>
              <button
                v-if="action === 'sidebar_draft'"
                :key="task.componentId"
                type="button"
                class="mobile-primary primary"
                :data-component-id="task.componentId"
                :data-anchor="action === 'sidebar_draft' ? action : undefined"
                :aria-label="
                  action === 'sidebar_draft' ? anchor?.label(task) : undefined
                "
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
          {{
            page.busy.value
              ? task.stage === "preparing"
                ? "正在打开会话…"
                : "正在填入聊天输入框…"
              : page.message.value || guidance
          }}
        </p>
      </article>
    </main>
  </div>
</template>
<style scoped>
.mobile-task button.mobile-target .followup-label {
  flex-shrink: 1;
  overflow-wrap: anywhere;
}
</style>
