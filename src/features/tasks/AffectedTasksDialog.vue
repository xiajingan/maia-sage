<script setup lang="ts">
import { useWorkspaceRead } from "../../auth/workspace-read";
import { onMounted, ref, useTemplateRef } from "vue";
import type {
  ListAffectedFixedTasksData,
  ListAffectedFixedTasksResponse,
} from "maia-mud-client";
import type { FixedTaskApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import {
  fixedTaskPath,
  impactReason,
} from "./fixed-task-read";

const props = defineProps<{
  listAffectedTasks: FixedTaskApi["listAffectedFixedTasks"];
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  scope: ListAffectedFixedTasksData["body"]["scope"];
  scopeLabel: string;
}>();
const emit = defineEmits<{ close: []; openTask: [taskId: string] }>();
const dialog = useTemplateRef("dialog");
const heading = useTemplateRef("heading");
const cursor = ref<string>();
const { result, busy, failure, read } =
  useWorkspaceRead<ListAffectedFixedTasksResponse>(
    props.controller,
    props.workspaceId,
  );

function load() {
  return read((token, signal) =>
    props.listAffectedTasks(
      token,
      { scope: props.scope, limit: 20, afterTodoId: cursor.value },
      signal,
    ),
  );
}

function changePage(afterTodoId?: string) {
  heading.value?.focus();
  cursor.value = afterTodoId;
  void load();
}

onMounted(() => {
  dialog.value?.showModal();
  void load();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="panel terminal-dialog"
    aria-labelledby="affected-tasks-title"
    @close="emit('close')"
  >
    <div class="notice">
      <div>
        <h2
          id="affected-tasks-title"
          ref="heading"
          tabindex="-1"
        >
          受影响任务
        </h2>
        <p
          v-if="failure !== 'denied'"
          class="muted"
        >
          {{ scopeLabel }}
        </p>
      </div>
      <p
        v-if="busy"
        role="status"
      >
        正在读取受影响任务…
      </p>
      <p
        v-else-if="failure"
        role="alert"
      >
        {{
          failure === "denied"
            ? "当前无法查看此范围的受影响任务。"
            : "暂时无法读取受影响任务，请重试。"
        }}
      </p>
      <template v-else-if="result">
        <p
          v-if="!result.items.length"
          role="status"
        >
          当前页没有可查看的受影响任务。
        </p>
        <template v-else>
          <p role="status">
            当前范围可查看 {{ result.total }} 条记录。
          </p>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">
                    任务或待办
                  </th>
                  <th scope="col">
                    影响原因
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in result.items"
                  :key="item.todoId"
                >
                  <th scope="row">
                    <a
                      v-if="item.taskId"
                      :href="fixedTaskPath(workspaceId, item.taskId)"
                      @click.left.exact.prevent="emit('openTask', item.taskId)"
                    >任务 {{ item.taskId }}</a>
                    <template v-else>
                      待办 {{ item.todoId }}
                    </template>
                  </th>
                  <td>{{ impactReason[item.reason] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </template>
      <div class="terminal-actions">
        <button
          autofocus
          @click="dialog?.close()"
        >
          关闭
        </button>
        <template v-if="failure !== 'denied'">
          <button
            :disabled="busy"
            @click="load()"
          >
            {{ failure ? "重试读取" : "刷新任务列表" }}
          </button>
          <button
            v-if="cursor"
            :disabled="busy"
            @click="changePage()"
          >
            任务列表首页
          </button>
          <button
            v-if="result?.nextTodoId"
            @click="changePage(result.nextTodoId)"
          >
            下一页任务
          </button>
        </template>
      </div>
    </div>
  </dialog>
</template>
