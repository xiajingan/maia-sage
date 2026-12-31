<script setup lang="ts">
import { RecordPreview } from "../../ui";
import RecordTable from "../../ui/RecordTable.vue";
import RecordRow from "../../ui/RecordRow.vue";
import Dialog from "../../ui/Dialog.vue";
import { computed, onMounted, ref, useTemplateRef, watch } from "vue";
import type { createSessionController } from "../../auth/session";
import type { AutomationCatalogApi } from "../../api/automation-catalog";
import type { AutomationApi, Asset } from "../../api/automation";
import type { automationRoute } from "./route";
import { assetPath, assetNames, catalogNames, catalogPath } from "./route";
import TemplateCatalog from "./TemplateCatalog.vue";
import { useOperationCatalog } from "../actions/operation-catalog";
import WorkOperations from "../actions/WorkOperations.vue";
import PageHeader from "../../ui/PageHeader.vue";
import ListToolbar from "../../ui/ListToolbar.vue";
import StatusText from "../../ui/StatusText.vue";
import { useWorkspaceRead } from "../../auth/workspace-read";
import {
  restoreListPosition,
  withPaginationFocus,
  type ListPosition,
} from "../../ui/pagination-focus";
import AssetEditor from "./AssetEditor.vue";
import { presetPurpose, published, publicationLabel, taskAvailable } from "./definition";
import "./automation.css";

const props = defineProps<{
  session: ReturnType<typeof createSessionController>;
  route: NonNullable<ReturnType<typeof automationRoute>>;
  api: AutomationCatalogApi;
  assets: AutomationApi;
  source?: ListPosition & { path: string };
  position?: ListPosition;
}>();
const emit = defineEmits<{
  open: [path: string, position: ListPosition];
  replace: [path: string];
  back: [path: string];
  task: [id: string];
}>();
const { workspaceId, kind } = props.route;
const id = computed(() => props.route.id);
const ops = useOperationCatalog(
  props.session,
  props.api.operations,
  workspaceId,
);
// The editor always starts from a fresh read. Returning can reuse the last list
// for this workspace while authorization and any saved changes are rechecked.
const listing = useWorkspaceRead<{ items: Asset[] }>(props.session, workspaceId);
const editing = useWorkspaceRead<{ items: Asset[] }>(props.session, workspaceId);
const directory = computed(() => id.value ? editing : listing);
const catalog = useWorkspaceRead<Awaited<ReturnType<AutomationApi["operations"]>>>(props.session, workspaceId);
const current = computed(() => kind === "operation" ? ops :
  kind === "component" || kind === "api" ? catalog : directory.value);
const busy = computed(() => current.value.busy.value);
const failure = computed(() => current.value.failure.value);
const title = { ...assetNames, ...catalogNames }[kind];
const listPath =
  kind === "operation" || kind === "component" || kind === "api"
    ? catalogPath(workspaceId, kind)
    : assetPath(workspaceId, kind);
const editor = useTemplateRef("editor");
defineExpose({
  guard: (resume: () => void) => editor.value?.guard(resume) ?? false,
});
const list = useTemplateRef("list");
const search = ref(props.position?.search ?? "");
const items = computed(() =>
  (directory.value.result.value?.items ?? []).filter(
    (asset) =>
      asset.kind === kind &&
      [asset.name, presetPurpose(asset)]
        .join(" ")
        .toLowerCase()
        .includes(search.value.toLowerCase().trim()),
  ),
);
const selected = computed(() =>
  directory.value.result.value?.items.find(
    (item) => item.kind === kind && item.id === id.value,
  ),
);
const choosingEnvironment = ref(false);
const creating = computed(() => id.value?.startsWith("new"));
function load() {
  if (kind === "operation") return ops.refresh();
  if (kind === "component" || kind === "api")
    return catalog.read((token, signal) => props.assets.operations(token, workspaceId, signal), true);
  return directory.value.read(
    (token, signal) => props.assets.list(token, workspaceId, signal),
    true,
  );
}
function open(target: string) {
  emit("open", listPath + "/" + target, {
    itemId: target,
    search: search.value,
  });
}
function describe(item: Asset) {
  const d = item.definition;
  if ("mainAction" in d) {
    const ref = d.mainAction;
    if (!ref) return "本人执行";
    const action = directory.value.result.value?.items.find(
      (x) => x.id === ref.id,
    );
    return (action && published(action)?.name) ?? "已关联主动作";
  }
  if ("steps" in d)
    return (
      (d.environment === "windows" ? "Windows" : "企业微信") +
      " · " +
      (d.builtin && d.builtin !== "send"
        ? "系统动作"
        : d.kind === "sub_action"
          ? "子动作"
          : "主动作")
    );
  return d.content.type === "image" ? "PNG 图片" : "定位区域";
}
function visit() {
  editing.clear();
  if (id.value) listing.cancel();
  if (id.value || !props.position) return load();
  if (listing.result.value) {
    void restoreListPosition(() => list.value, props.position);
    return load();
  }
  return withPaginationFocus(load, () => list.value, props.position.itemId);
}
onMounted(visit);
watch(id, visit);
watch(editing.failure, (reason) => {
  if (reason === "denied") listing.clear();
});
</script>
<template>
  <PageHeader
    :title="title"
    compact
  />
  <p
    v-if="busy && !current.result.value"
    role="status"
  >
    正在读取{{ title }}…
  </p>
  <p
    v-if="failure"
    role="alert"
  >
    {{ failure === "denied" ? "当前空间无权查看。" : "暂时无法读取，请重试。" }}
    <button
      v-if="failure !== 'denied'"
      @click="load"
    >
      重试读取
    </button>
  </p>
  <section
    v-if="kind === 'operation' && ops.result.value"
    class="panel"
  >
    <WorkOperations :items="ops.result.value.items">
      <button
        :disabled="busy"
        @click="load"
      >
        刷新操作
      </button>
    </WorkOperations>
  </section>
  <template v-else-if="kind === 'component' || kind === 'api'">
    <TemplateCatalog
      v-if="catalog.result.value"
      :kind="kind"
      :catalog="catalog.result.value"
      :busy="busy"
      @refresh="load"
    />
  </template>
  <template v-else-if="kind !== 'operation' && directory.result.value">
    <section
      v-if="!id"
      ref="list"
      tabindex="-1"
      class="panel"
      :aria-label="title"
    >
      <ListToolbar
        v-model="search"
        :label="title + '筛选'"
        :search-label="'搜索' + title"
        :count="items.length + ' 项'"
      >
        <template #actions>
          <button
            :disabled="busy"
            @click="load"
          >
            刷新
          </button>
          <template v-if="kind === 'resource'">
            <button @click="open('new-image')">
              新建图片
            </button><button
              class="primary"
              @click="open('new-region')"
            >
              新建区域
            </button>
          </template>
          <button
            v-else
            data-list-action="new"
            class="primary"
            @click="
              kind === 'action' ? (choosingEnvironment = true) : open('new')
            "
          >
            新建{{ title.slice(2) }}
          </button>
        </template>
      </ListToolbar>
      <Dialog
        v-if="kind === 'action'"
        v-model:visible="choosingEnvironment"
        modal
        :draggable="false"
        class="work-dialog"
        header="选择工作环境"
      >
        <p>创建后工作环境固定，决定可用的操作和子动作。</p>
        <template #footer>
          <button
            type="button"
            @click="open('new-windows')"
          >
            Windows 通用
          </button>
          <button
            type="button"
            class="primary"
            @click="open('new')"
          >
            企业微信
          </button>
        </template>
      </Dialog>
      <RecordTable
        v-if="items.length"
        :columns="{
          identity: '名称',
          type: kind === 'template' ? '主动作' : '类型',
          publication: '发布状态',
          sharing: '使用范围',
        }"
        stacked
        :aria-label="title + '列表'"
      >
        <RecordRow
          v-for="item in items"
          :key="item.id"
        >
          <template
            v-if="
              'content' in item.definition &&
                (item.definition.content.type === 'region' ||
                  item.definition.content.png)
            "
            #preview
          >
            <RecordPreview :name="item.name">
              <img
                v-if="item.definition.content.type === 'image'"
                loading="lazy"
                :src="'data:image/png;base64,' + item.definition.content.png"
                :alt="item.name"
              >
              <svg
                v-else
                viewBox="0 0 320 180"
                role="img"
                :aria-label="item.name + '相对位置'"
                class="region-preview"
              >
                <rect
                  width="320"
                  height="180"
                />
                <rect
                  :x="320 * item.definition.content.x_ratio"
                  :y="180 * item.definition.content.y_ratio"
                  :width="320 * item.definition.content.w_ratio"
                  :height="180 * item.definition.content.h_ratio"
                />
              </svg>
              <template
                v-if="item.definition.content.type === 'region'"
                #caption
              >
                <small>定位区域 · 相对窗口位置示意</small>
              </template>
            </RecordPreview>
          </template>
          <template #identity>
            <a
              :href="listPath + '/' + item.id"
              :data-list-action="item.id"
              @click.left.exact.prevent="open(item.id)"
            >{{ item.name }}</a>
            <StatusText
              v-if="item.hasDraft"
              tone="info"
              label="我的草稿"
            />
            <small v-if="presetPurpose(item)">{{ presetPurpose(item) }}</small>
          </template>
          <template #type>
            {{ describe(item) }}
          </template>
          <template #publication>
            {{ publicationLabel(item) }}
            <StatusText
              v-if="item.delivery === 'failed'"
              tone="danger"
              label="交付失败"
            />
            <StatusText
              v-else-if="item.delivery === 'ready' || taskAvailable(item)"
              tone="success"
              label="可用"
            />
          </template>
          <template #sharing>
            {{
              item.system
                ? item.preset
                  ? "预置 · 本人可调试"
                  : "系统提供"
                : !item.canManage
                  ? "共享给我"
                  : item.sharedUserIds.length
                    ? "已共享给 " + item.sharedUserIds.length + " 人"
                    : "仅自己"
            }}
          </template>
        </RecordRow>
      </RecordTable>
      <p v-else>
        {{
          search
            ? "没有匹配的结果，请调整搜索。"
            : "暂无可查看的" + title + "，可在上方新建。"
        }}
      </p>
    </section>
    <p
      v-else-if="!selected && !creating"
      role="alert"
    >
      该条目不存在或当前无权查看。<button @click="emit('back', listPath)">
        返回{{ title }}
      </button>
    </p>
    <AssetEditor
      v-else
      ref="editor"
      :key="id"
      :initial="selected"
      :items="directory.result.value.items"
      :kind="kind"
      :workspace-id="workspaceId"
      :image="id === 'new-image'"
      :environment="id === 'new-windows' ? 'windows' : 'wecom'"
      :session="session"
      :api="api"
      :assets="assets"
      :return-label="
        source?.path.includes('/templates/')
          ? '返回执行模板'
          : source?.path.includes('/actions/')
            ? '返回上级动作'
            : '返回' + title
      "
      :selection="position?.objectName"
      @refresh="load"
      @open="(path, position) => emit('open', path, position)"
      @replace="(path) => emit('replace', path)"
      @back="emit('back', listPath)"
      @task="(id) => emit('task', id)"
    />
  </template>
</template>
<style scoped>
.region-preview rect {
  fill: var(--color-surface);
  stroke: var(--color-active-line);
  vector-effect: non-scaling-stroke;
}
.region-preview rect + rect {
  fill: var(--color-action);
  fill-opacity: var(--opacity-muted);
  stroke: var(--color-action);
  stroke-width: var(--flow-border);
}
</style>
