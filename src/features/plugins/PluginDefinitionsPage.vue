<script setup lang="ts" generic="Definition, View extends PluginDefinitionVersion">
import { computed, nextTick, onMounted, useTemplateRef } from "vue";
import type {
  PluginDefinitionApi, PluginDefinitionIssue, PluginDefinitionScope, PluginDefinitionVersion,
} from "../../api/plugin-authoring";
import type { createSessionController } from "../../auth/session";
import { withPaginationFocus } from "../../ui/pagination-focus";
import CursorPagination from "../../ui/CursorPagination.vue";
import ResourceRow from "../../ui/ResourceRow.vue";
import StatusText from "../../ui/StatusText.vue";
import { usePluginDefinitions } from "./plugin-definitions";
import { issueLabel } from "./action-authoring";

const props = defineProps<{
  title: string;
  session: ReturnType<typeof createSessionController>;
  scope: PluginDefinitionScope;
  enabled: boolean;
  api: PluginDefinitionApi<Definition, View>;
}>();
defineSlots<{
  editor(props: {
    draft: View | null;
    readonly: boolean;
    busy: boolean;
    issues: PluginDefinitionIssue[];
    save: (definition: Definition) => void;
    publish: () => void;
    close: () => void;
    fork: () => void;
  }): unknown;
}>();
const { items, cursor, result, failure, busy, editing, submitting, unknown, issueList, message, canCreate, canReplay,
  open, close, check, refresh, replay, save, publish, fork } = usePluginDefinitions(
    props.session, props.api, props.scope, props.enabled,
);
const list = useTemplateRef("list");
const form = useTemplateRef("form");
const readOnly = computed(() => !props.enabled || (editing.value !== null &&
  (editing.value?.state === "published" || !editing.value?.canManage)));
const versionKey = (item: PluginDefinitionVersion) => `${item.id}:${item.version}`;
let opener = "";
async function openForm(item: View | null) {
  open(item);
  opener = item ? versionKey(item) : "new-definition";
  await nextTick();
  form.value?.focus();
}
function closeForm() {
  return withPaginationFocus(close, () => list.value, opener);
}
function resetFocus(read: () => Promise<void>) {
  return withPaginationFocus(read, () => list.value, "definition-retry");
}
function recoverForm(action: () => Promise<void> | undefined) {
  return withPaginationFocus(action, () => form.value ?? list.value, "definition-retry");
}
onMounted(() => void refresh());
</script>

<template>
  <section
    v-if="editing === undefined"
    ref="list"
    class="panel feature-section notice"
    :aria-label="title"
    :aria-busy="busy"
    tabindex="-1"
  >
    <div class="actions">
      <button
        v-if="canCreate && !unknown"
        class="primary"
        type="button"
        data-list-action="new-definition"
        @click="openForm(null)"
      >
        新建草稿
      </button>
      <button
        v-if="failure === 'unavailable' || unknown"
        type="button"
        data-list-action="definition-retry"
        :disabled="busy"
        @click="resetFocus(unknown ? check : () => refresh())"
      >
        {{ unknown ? "核对当前版本" : "重试读取" }}
      </button>
    </div>
    <p
      v-if="message"
      role="status"
    >
      {{ message }}
    </p>
    <p
      v-if="busy"
      role="status"
    >
      正在读取版本…
    </p>
    <p
      v-else-if="failure === 'denied'"
      role="alert"
    >
      当前无权查看此目录。
    </p>
    <p
      v-else-if="failure === 'unavailable'"
      role="alert"
    >
      暂时无法读取版本。
    </p>
    <p v-else-if="result && !items.length">
      当前没有可查看的版本。
    </p>
    <ul
      v-else
      class="plugin-versions"
    >
      <li
        v-for="item in items"
        :key="versionKey(item)"
      >
        <ResourceRow>
          <template #identity>
            <strong>{{ item.name }}</strong>
          </template>
          <template #status>
            <StatusText
              :label="item.state === 'published' ? '已发布' : '草稿'"
              :tone="item.state === 'published' ? 'success' : 'neutral'"
            />
          </template>
          <template #metadata>
            v{{ item.version }}
          </template>
          <template #actions>
            <button
              type="button"
              :data-list-action="versionKey(item)"
              :aria-label="'查看 ' + item.name + ' · v' + item.version"
              :disabled="unknown"
              @click="openForm(item)"
            >
              查看版本
            </button>
          </template>
        </ResourceRow>
      </li>
    </ul>
    <CursorPagination
      v-if="cursor || result?.nextCursor"
      :has-first="Boolean(cursor)"
      :has-next="Boolean(result?.nextCursor)"
      :busy="busy || unknown"
      @first="resetFocus(() => refresh(null))"
      @next="result?.nextCursor && resetFocus(() => refresh(result!.nextCursor))"
    />
  </section>
  <section
    v-else
    ref="form"
    class="panel feature-section notice"
    :aria-label="editing ? '版本详情' : '新建草稿'"
    tabindex="-1"
  >
    <h2>{{ editing ? editing.name + ' · v' + editing.version : '新建草稿' }}</h2>
    <p
      v-if="message"
      role="status"
    >
      {{ message }}
    </p>
    <ul
      v-if="issueList.length"
      class="authoring-issue"
      role="alert"
    >
      <li
        v-for="{ field, code } in issueList"
        :key="field + ':' + code"
      >
        {{ field }}：{{ issueLabel(code) }}
      </li>
    </ul>
    <div
      v-if="unknown || failure === 'unavailable'"
      class="actions"
    >
      <button
        type="button"
        data-list-action="definition-retry"
        :disabled="busy || submitting"
        @click="recoverForm(check)"
      >
        {{ unknown ? "核对当前版本" : "重新读取版本" }}
      </button>
      <button
        v-if="canReplay"
        type="button"
        @click="recoverForm(replay)"
      >
        重试原操作
      </button>
    </div>
    <slot
      name="editor"
      :draft="editing"
      :readonly="readOnly"
      :busy="submitting || unknown || busy"
      :issues="issueList"
      :save="save"
      :publish="publish"
      :close="closeForm"
      :fork="fork"
    />
  </section>
</template>
