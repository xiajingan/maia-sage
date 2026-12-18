<script setup lang="ts">
import {
  computed,
  ref,
  shallowRef,
  onMounted,
  onBeforeUnmount,
  watch,
  useTemplateRef,
  nextTick,
} from "vue";
import Dialog from "primevue/dialog";
import PageHeader from "../../ui/PageHeader.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import CursorPagination from "../../ui/CursorPagination.vue";
import {
  withPaginationFocus,
  type ListPosition,
} from "../../ui/pagination-focus";
import type { WorkApi } from "../../api/work-plugins";
import type { FixedTaskApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { ApiFailure } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import {
  pluginArchivePath,
  sectionPath,
  sections,
  type Section,
} from "./plugin-route";
import { useWecomOperations } from "./wecom-operations";
import { useWorkDirectory } from "./work-directory";
import WorkPluginList from "./WorkPluginList.vue";
import LatestExecution from "./LatestExecution.vue";
import WorkMembers from "./WorkMembers.vue";
import WorkOperations from "./WorkOperations.vue";
import WorkExecutions from "./WorkExecutions.vue";
import CreateWorkPlugin from "./CreateWorkPlugin.vue";
import "./work-plugins.css";
import "./plugin-catalog.css";
const props = defineProps<{
  workspaceId: string;
  session: ReturnType<typeof createSessionController>;
  api: WorkApi;
  section?: Section;
  instanceId?: string;
  filter?: string;
  position?: ListPosition;
  getTask?: FixedTaskApi["getFixedTask"];
  listTasks?: FixedTaskApi["listFixedTasks"];
}>();
const emit = defineEmits<{
  open: [event: globalThis.MouseEvent, path: string, position: ListPosition];
}>();
const { session, workspaceId, api, section, position } = props;
const title = section ? sections[section] : "工作插件";
const directory = useWorkDirectory(
  session,
  workspaceId,
  api,
  section !== "operations",
);
const { plugins } = directory;
type Members = Awaited<ReturnType<WorkApi["members"]>>;
const members = useWorkspaceRead<Members>(session, workspaceId);
const ops = useWecomOperations(
  session,
  api.operations,
  workspaceId,
  props.instanceId,
);
const { failure, busy } = !section
  ? directory
  : section === "operations"
    ? ops
    : members;
const panel = useTemplateRef("panel");
const search = ref(position?.search ?? "");
const cursor = ref(position?.cursor);
const filters = ref<NonNullable<ListPosition["workFilters"]>>({
  ...position?.workFilters,
  pluginId: position ? position.workFilters?.pluginId : props.filter,
});
const actions = section === "actions";
const manageable = computed(() => plugins.value.filter((p) => p.canManage && p.source !== "external"));
const owner = computed(() =>
  filters.value.pluginId
    ? manageable.value.find((p) => p.id === filters.value.pluginId)
    : manageable.value[0],
);
const rows = computed(() =>
  plugins.value.filter((p) => p.id.includes(search.value.trim().toLowerCase())),
);
const records = shallowRef<Members["items"][number]>();
const notice = ref("");
function open(event: globalThis.MouseEvent, path: string) {
  emit("open", event, path, {
    itemId: path,
    cursor: cursor.value,
    search: search.value,
    workFilters: { ...filters.value },
    scrollY: globalThis.scrollY,
  });
}
function load(next?: string) {
  if (section === "operations") return ops.refresh();
  if (!section) return directory.loadMore();
  cursor.value = next;
  members.clear();
  records.value = undefined;
  return members.read(async (token, signal) => {
    const query = {
      workspaceId,
      kind: actions ? ("action" as const) : ("resource" as const),
      search: search.value.trim() || undefined,
      ...filters.value,
    };
    try {
      return await api.members(token, { ...query, cursor: next }, signal);
    } catch (error) {
      if (
        signal.aborted ||
        !next ||
        !(error instanceof ApiFailure) ||
        error.status !== 409
      )
        throw error;
      cursor.value = undefined;
      notice.value = "列表已变化，已按原筛选返回第一页。";
      return api.members(token, query, signal);
    }
  });
}
function page(next?: string) {
  return withPaginationFocus(
    () => load(next),
    () => panel.value,
  );
}
async function created(id: string) {
  notice.value = "已创建 " + id + "，首次发布前没有安装包。";
  search.value = id;
  directory.clear();
  await directory.loadMore();
}
watch(
  [filters, search],
  () => {
    if (section && section !== "operations") void load();
  },
  { deep: true },
);
watch(
  () => session.state.session,
  () => {
    records.value = undefined;
    search.value = "";
    notice.value = "";
  },
  { flush: "sync" },
);
function recheck() {
  if (section === "operations") {
    ops.clear();
    void load();
  }
}
onBeforeUnmount(() => globalThis.window.removeEventListener("focus", recheck));
onMounted(async () => {
  globalThis.window.addEventListener("focus", recheck);
  if (!section) return;
  if (!position?.itemId) return load(cursor.value);
  await withPaginationFocus(
    () => load(cursor.value),
    () => panel.value,
    position?.itemId,
  );
  if (
    position?.scrollY &&
    panel.value?.contains(globalThis.document.activeElement)
  )
    globalThis.scrollTo(0, position.scrollY);
});
watch(directory.result, async (value) => {
  if (!value || section || !position) return;
  await nextTick();
  await withPaginationFocus(
    () => {},
    () => panel.value,
    position.itemId,
  );
});
</script>
<template>
  <PageHeader
    compact
    :title="title"
  />
  <p
    v-if="instanceId"
    class="muted"
  >
    仅查看此企业微信接入的可用操作
  </p>
  <section
    ref="panel"
    class="work-stack"
    :aria-label="title + '目录'"
    tabindex="-1"
    :aria-busy="busy"
  >
    <p
      v-if="notice"
      role="status"
    >
      {{ notice }}
    </p>
    <ListToolbar
      v-if="section !== 'operations'"
      v-model="search"
      :search-label="
        !section ? '搜索插件' : actions ? '搜索动作名称' : '搜索资源名称'
      "
      :max-length="128"
      :label="'查找' + title"
      :count="
        (section ? (members.result.value?.items.length ?? 0) : rows.length) +
          ' 项'
      "
    >
      <template v-if="section">
        <select
          v-model="filters.pluginId"
          aria-label="筛选所属插件"
        >
          <option :value="undefined">
            全部插件
          </option>
          <option
            v-if="
              filters.pluginId &&
                !plugins.some((p) => p.id === filters.pluginId)
            "
          >
            {{ filters.pluginId }}
          </option>
          <option
            v-for="plugin in plugins"
            :key="plugin.id"
          >
            {{ plugin.id }}
          </option>
        </select>
        <select
          v-if="actions"
          v-model="filters.environment"
          aria-label="筛选工作环境"
        >
          <option :value="undefined">
            全部环境
          </option>
          <option value="windows">
            Windows 通用
          </option>
          <option value="wecom">
            企业微信
          </option>
        </select>
        <select
          v-else
          v-model="filters.resourceType"
          aria-label="筛选资源类型"
        >
          <option :value="undefined">
            全部类型
          </option>
          <option value="image">
            图片模板
          </option>
          <option value="region">
            识别区域
          </option>
        </select>
        <select
          v-if="actions"
          v-model="filters.actionKind"
          aria-label="筛选动作类型"
          @change="filters.actionKind === 'sub_action' && delete filters.entry"
        >
          <option :value="undefined">
            全部动作
          </option>
          <option value="action">
            主动作
          </option>
          <option value="sub_action">
            子动作
          </option>
        </select>
        <select
          v-if="actions && filters.actionKind !== 'sub_action'"
          v-model="filters.entry"
          aria-label="筛选入口"
        >
          <option :value="undefined">
            全部入口
          </option>
          <option value="ordinary">
            普通任务
          </option>
          <option value="send">
            授权任务
          </option>
          <option value="system">
            系统入口
          </option>
        </select>
        <select
          v-model="filters.status"
          aria-label="筛选发布状态"
        >
          <option :value="undefined">
            全部状态
          </option>
          <option value="published">
            已发布
          </option>
          <option value="draft">
            有草稿
          </option>
          <option value="unpublished">
            从未发布
          </option>
        </select>
        <button
          :disabled="busy"
          @click="page()"
        >
          刷新
        </button>
      </template>
      <template #actions>
        <template v-if="!section">
          <a
            class="action-link"
            :href="pluginArchivePath(workspaceId)"
            @click="open($event, pluginArchivePath(workspaceId))"
          >签名包登记与历史版本</a>
          <CreateWorkPlugin
            v-if="directory.result.value"
            :session="session"
            :workspace-id="workspaceId"
            :create="api.create"
            @created="created"
            @denied="
              directory.clear();
              directory.failure.value = 'denied';
            "
          />
        </template>
        <template v-else-if="owner">
          <a
            v-for="kind in actions ? ['new'] : ['new-image', 'new-region']"
            :key="kind"
            :href="sectionPath(workspaceId, section, owner.id, kind)"
            :class="['action-link', { primary: kind !== 'new-region' }]"
            @click="
              open($event, sectionPath(workspaceId, section, owner.id, kind))
            "
          >{{
            actions
              ? "新建动作"
              : kind === "new-image"
                ? "新建图片模板"
                : "新建识别区域"
          }}</a>
        </template>
      </template>
    </ListToolbar>
    <template v-if="section === 'operations'">
      <WorkOperations
        v-if="ops.result.value"
        v-model="search"
        :items="ops.result.value.items"
      >
        <button
          :disabled="busy"
          @click="load()"
        >
          刷新操作
        </button>
      </WorkOperations>
    </template>
    <template v-else-if="section">
      <WorkMembers
        v-if="members.result.value?.items.length"
        :workspace-id="workspaceId"
        :section="section"
        :items="members.result.value.items"
        @open="open"
        @records="records = $event"
      />
      <p v-else-if="members.result.value">
        没有匹配项，请调整搜索或筛选。{{ owner ? "也可从上方新建。" : "" }}
      </p>
      <CursorPagination
        :has-first="!!cursor"
        :has-next="!!members.result.value?.nextCursor"
        :busy="busy"
        @first="page()"
        @next="page(members.result.value?.nextCursor ?? undefined)"
      />
      <p
        v-if="directory.failure.value"
        role="alert"
      >
        插件筛选项不可用。<button @click="directory.loadMore">
          重新读取插件
        </button>
      </p>
    </template>
    <template v-else>
      <WorkPluginList
        v-if="rows.length"
        :workspace-id="workspaceId"
        :items="rows"
        @open="open"
      />
      <p v-else-if="directory.result.value">
        暂无匹配插件，请调整搜索或查看历史版本。
      </p>
    </template>
    <button
      v-if="directory.result.value?.nextCursor"
      :disabled="directory.busy.value"
      @click="directory.loadMore"
    >
      加载更多插件
    </button>
    <p
      v-if="busy"
      role="status"
    >
      正在读取{{ title }}…
    </p>
    <p
      v-if="failure"
      role="alert"
    >
      {{ failure === "denied" ? "当前无权查看" : "暂时无法读取"
      }}{{ title }}。<button
        v-if="failure === 'unavailable'"
        @click="page()"
      >
        重试读取
      </button>
    </p>
    <Dialog
      :visible="!!records"
      modal
      class="work-dialog"
      :header="records?.name + ' · 执行记录'"
      @update:visible="records = undefined"
    >
      <template v-if="records">
        <strong>最近实际执行</strong>
        <LatestExecution
          :workspace-id="workspaceId"
          :execution="records.latestExecution"
          expanded
        />
        <p v-if="records.builtin && records.builtin !== 'send'">
          由受保护的系统入口执行。
        </p>
        <WorkExecutions
          v-else-if="listTasks"
          :session="session"
          :workspace-id="workspaceId"
          :list="listTasks"
          :get-task="getTask"
          :action-id="records.id"
        />
      </template>
    </Dialog>
  </section>
</template>
