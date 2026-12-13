<script setup lang="ts">
import {
  computed,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import Dialog from "primevue/dialog";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import ResourceRow from "../../ui/ResourceRow.vue";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { WorkApi } from "../../api/work-plugins";
import type { FixedTaskApi } from "../../api/mud";
import { readPinnedResources } from "./pinned-resources";
import { useWorkPlugin } from "./work-plugin";
import type { Action, Resource, Release, Flow, Detail } from "./action-flow";
import ActionFlowEditor from "./ActionFlowEditor.vue";
import WorkResourceEditor from "./WorkResourceEditor.vue";
import WorkTimeline from "./WorkTimeline.vue";
import FlowSample from "./FlowSample.vue";
import WorkExecutions from "./WorkExecutions.vue";
import "./plugin-authoring.css";
import "./work-plugins.css";
const props = defineProps<{
  workspaceId: string;
  pluginId: string;
  session: ReturnType<typeof createSessionController>;
  api: WorkApi;
  getTask?: FixedTaskApi["getFixedTask"];
  listTasks?: FixedTaskApi["listFixedTasks"];
}>();
const emit = defineEmits<{ back: [] }>();
const { session, workspaceId, pluginId, api } = props;
const {
  result,
  notice,
  unknown,
  submitting,
  busy,
  failure,
  refresh,
  submit,
  reconcile,
} = useWorkPlugin(session, api, workspaceId, pluginId);
const history = useWorkspaceRead<Awaited<ReturnType<WorkApi["history"]>>>(
  session,
  workspaceId,
);
const operations = useWorkspaceRead<Awaited<ReturnType<WorkApi["operations"]>>>(
  session,
  workspaceId,
);
const live = useWorkspaceRead<Detail>(session, workspaceId);
const preview = useWorkspaceRead<Action | Resource>(session, workspaceId);
type Member = Action | Resource;
const selected = shallowRef<Member>();
const area = ref<"actions" | "resources">("actions");
const flow = ref<Flow>(),
  resource = ref<Resource["definition"]>();
const actionEditor = useTemplateRef("actionEditor"),
  resourceEditor = useTemplateRef("resourceEditor");
const draft = computed(() => flow.value ?? resource.value);
const dirty = computed(
  () =>
    !!draft.value &&
    JSON.stringify(draft.value) !== JSON.stringify(selected.value?.definition),
);
const status = computed(() =>
  dirty.value
    ? "修改未保存"
    : selected.value?.hasDraft
      ? "草稿已保存"
      : "已发布",
);
const locked = computed(() => submitting.value || unknown.value);
const timeline = ref(false);
const sampleOpen = ref(false);
const confirming = ref<
  "discard" | "restore" | "publish" | "leave" | "refresh"
>();
const from = shallowRef<Release>();
const records = shallowRef<Action>();
const editorKey = ref(0);
const rows = computed(() => result.value?.[area.value] ?? []);
const dependencies = computed(() => {
  const refs = new Map<string, string>();
  for (const step of flow.value?.steps ?? [])
    if (step.kind !== "condition")
      for (const m of Object.values(step.input_mapping)) {
        if (m.kind === "resource")
          refs.set(
            m.resourceId + ":" + m.resourceVersion,
            (resources.value.find(
              (r) => r.id === m.resourceId && r.version === m.resourceVersion,
            )?.definition.name ?? m.resourceId) +
              " · v" +
              m.resourceVersion,
          );
      }
  return Array.from(refs.values());
});
const resourcePicker = ref(false);
const olderResources = shallowRef<Resource[]>([]);
const pins = useWorkspaceRead<Resource[]>(session, workspaceId);
const currentResources = computed(
  () =>
    live.result.value?.resources ??
    result.value?.resources.filter((r) => !r.hasDraft) ??
    [],
);
const resources = computed(() => {
  const versions = new Map<string, Resource>();
  for (const item of [
    ...currentResources.value,
    ...(pins.result.value ?? []),
    ...olderResources.value,
  ])
    versions.set(item.id + ":" + item.version, item);
  return Array.from(versions.values());
});
function loadPins() {
  pins.clear();
  const item = selected.value;
  if (!item || !("steps" in item.definition) || live.busy.value) return;
  const definition = item.definition;
  return pins.read((token, signal) =>
    readPinnedResources(
      api,
      workspaceId,
      pluginId,
      definition,
      currentResources.value,
      token,
      signal,
    ),
  );
}
watch([selected, live.busy, live.result], loadPins);
async function pickResource(item: Release) {
  if (preview.busy.value) return;
  await showVersion(item);
  const choice = preview.result.value;
  if (!choice || !("content" in choice.definition) || !resourcePicker.value)
    return;
  if (
    !resources.value.some(
      (r) => r.id === choice.id && r.version === choice.version,
    )
  )
    olderResources.value = [...olderResources.value, choice as Resource];
  notice.value =
    choice.definition.name +
    " · v" +
    choice.version +
    " 已加入资源选项，请在步骤中选择。";
  timeline.value = false;
  preview.clear();
}
function references(id: string, actions: Action[]) {
  return actions
    .filter((action) =>
      action.definition.steps.some(
        (s) =>
          s.kind !== "condition" &&
          Object.values(s.input_mapping).some(
            (m) => m.kind === "resource" && m.resourceId === id,
          ),
      ),
    )
    .map((a) => a.definition.name);
}
const usedBy = computed(() =>
  selected.value && resource.value
    ? Array.from(
        new Set([
          ...references(selected.value.id, result.value?.actions ?? []),
          ...references(selected.value.id, live.result.value?.actions ?? []),
        ]),
      )
    : [],
);
function loadPublished() {
  live.clear();
  const version = result.value?.publishedVersion;
  if (version)
    return live.read((token, signal) =>
      api.detail(token, workspaceId, pluginId, signal, version),
    );
}
function loadOperations() {
  return operations.read((token, signal) =>
    api.operations(token, workspaceId, signal),
  );
}
async function load() {
  await refresh();
  if (result.value) void loadPublished();
}
onMounted(load);
function leave() {
  sampleOpen.value = false;
  resourcePicker.value = false;
  olderResources.value = [];
  pins.clear();
  selected.value = undefined;
  resource.value = undefined;
  flow.value = undefined;
  timeline.value = false;
  records.value = undefined;
  preview.clear();
  history.clear();
}
watch(
  () => session.state.session,
  () => {
    leave();
    confirming.value = undefined;
    from.value = undefined;
  },
  { flush: "sync" },
);
watch(
  [history.failure, preview.failure, live.failure, pins.failure],
  (reasons) => {
    if (reasons.includes("denied")) {
      olderResources.value = [];
      pins.clear();
    }
  },
);
watch(failure, (reason) => {
  if (reason === "denied") {
    leave();
    live.clear();
    operations.clear();
  }
});
function edit(item?: Member, kind?: "image" | "region") {
  selected.value = item;
  const def = item ? globalThis.structuredClone(item.definition) : undefined;
  if (area.value === "actions") {
    flow.value =
      def && "steps" in def
        ? def
        : {
            name: "",
            environment: "wecom",
            inputs: {},
            outputs: {},
            steps: [
              {
                id: "open",
                type: "open_qiwei",
                kind: "operation",
                input_mapping: {},
              },
            ],
          };
    if (!operations.result.value) void loadOperations();
  } else
    resource.value =
      def && "content" in def
        ? def
        : {
            name: "",
            content:
              kind === "image"
                ? { type: "image", png: "" }
                : {
                    type: "region",
                    x_ratio: 0,
                    y_ratio: 0,
                    w_ratio: 1,
                    h_ratio: 1,
                  },
          };
  editorKey.value++;
}
function open(item?: Member, kind?: "image" | "region") {
  notice.value = "";
  edit(item, kind);
}
async function loadHistory() {
  const prev = history.result.value;
  await history.read(async (token, signal) => {
    const page = await api.history(
      token,
      workspaceId,
      pluginId,
      signal,
      prev?.nextCursor ?? undefined,
    );
    return { ...page, items: [...(prev?.items ?? []), ...page.items] };
  }, !!prev);
}
function showTimeline(picker = false) {
  resourcePicker.value = picker;
  timeline.value = true;
  preview.clear();
  history.clear();
  void loadHistory();
}
function showVersion(item: Release) {
  return preview.read(async (token, signal) => {
    const detail = await api.detail(
      token,
      workspaceId,
      pluginId,
      signal,
      item.version,
    );
    const member = detail[
      item.kind === "action" ? "actions" : "resources"
    ].find((m) => m.id === item.id && m.version === item.memberVersion);
    if (!member) throw new Error();
    return member;
  });
}
function askRestore(item: Release) {
  from.value = item;
  confirming.value = "restore";
}
async function complete(response: Awaited<ReturnType<typeof submit>>) {
  if (!response) return;
  timeline.value = false;
  history.clear();
  preview.clear();
  if ("definition" in response) {
    selected.value = response;
    if (flow.value && "steps" in response.definition)
      flow.value = globalThis.structuredClone(response.definition);
    else if ("content" in response.definition)
      resource.value = globalThis.structuredClone(response.definition);
  } else {
    const id = "actions" in response ? selected.value?.id : response.id;
    const item = rows.value.find((r) => r.id === id);
    if (item) edit(item);
    else leave();
    if ("actions" in response)
      notice.value = item?.hasDraft
        ? "历史版本已还原到草稿。重新发布后生效。"
        : "已丢弃草稿。";
    void loadPublished();
  }
}
async function completeFromPending() {
  await complete(await reconcile());
}
async function confirm() {
  const cmd = confirming.value;
  confirming.value = undefined;
  if (!cmd) return;
  if (cmd === "refresh") {
    leave();
    await load();
    return;
  }
  if (cmd === "leave") {
    leave();
    notice.value = "";
    return;
  }
  if (cmd === "discard" && !selected.value?.hasDraft) {
    if (selected.value) edit(selected.value);
    timeline.value = false;
    return;
  }
  timeline.value = false;
  await complete(
    await submit(cmd, selected.value, undefined, from.value?.memberVersion),
  );
}
async function save() {
  if (!draft.value || locked.value || !dirty.value) return;
  if (flow.value && (!actionEditor.value || actionEditor.value.focusIssue())) {
    notice.value = "请先修正标记的步骤或字段。";
    return;
  }
  if (resource.value && !resourceEditor.value?.verify()) return;
  await complete(
    await submit(
      flow.value ? "saveAction" : "saveResource",
      selected.value,
      draft.value,
    ),
  );
}
function back() {
  if (locked.value) return;
  if (dirty.value) {
    confirming.value = "leave";
    return;
  }
  if (draft.value) {
    leave();
    notice.value = "";
  } else emit("back");
}
</script>
<template>
  <PageHeader
    :title="
      draft?.name ||
        (draft ? (flow ? '新建 Action' : '新建 Resource') : pluginId)
    "
    :description="
      draft
        ? pluginId + ' · ' + (flow ? '企业微信' : 'Resource 管理')
        : (result?.versionLabel ?? '从未发布')
    "
    focus-title
  >
    <template #breadcrumb>
      <button
        class="text-action"
        :disabled="locked"
        @click="back"
      >
        {{ draft ? "返回 " + pluginId : "返回工作插件" }}
      </button>
    </template>
    <template
      v-if="result"
      #actions
    >
      <button
        v-if="!draft || selected?.version"
        :disabled="locked"
        @click="showTimeline()"
      >
        {{ draft ? "版本时间线" : "版本历史" }}
      </button>
      <template v-if="draft && result.canManage">
        <button
          v-if="selected?.hasDraft && !selected.version"
          :disabled="locked"
          @click="confirming = 'discard'"
        >
          删除草稿
        </button>
        <button
          form="work-definition"
          type="submit"
          :disabled="
            locked ||
              !dirty ||
              (!!flow &&
                (!operations.result.value || pins.busy.value || live.busy.value))
          "
        >
          保存草稿
        </button>
        <button
          class="primary"
          :disabled="locked || dirty || !selected?.hasDraft"
          @click="confirming = 'publish'"
        >
          发布
        </button>
      </template>
      <a
        v-else-if="!draft"
        class="action-link"
        href="/terminals"
      >终端安装与状态</a>
    </template>
  </PageHeader>
  <div class="work-stack">
    <p
      v-if="busy || submitting"
      role="status"
    >
      {{ busy ? "正在读取工作插件…" : "正在提交…" }}
    </p>
    <div
      v-if="failure"
      role="alert"
    >
      {{ failure === "denied" ? "当前无法访问此插件。" : "读取工作插件失败。"
      }}<button
        v-if="failure === 'unavailable'"
        @click="load"
      >
        重新读取
      </button>
    </div>
    <div
      v-if="notice"
      class="flow-bar"
      role="status"
    >
      {{ notice }}
      <button
        v-if="unknown"
        :disabled="submitting"
        @click="completeFromPending"
      >
        核对原请求
      </button>
      <button
        v-else-if="notice.includes('重新读取')"
        @click="confirming = 'refresh'"
      >
        重新读取
      </button>
    </div>
    <template v-if="result">
      <div
        v-if="live.failure.value"
        role="alert"
      >
        无法读取当前发布内容，资源选择与引用可能不完整。<button
          @click="loadPublished"
        >
          重试读取
        </button>
      </div>
      <template v-if="!draft">
        <div class="flow-bar">
          <div
            class="actions"
            aria-label="插件内容"
          >
            <button
              :class="{ primary: area === 'actions' }"
              :aria-pressed="area === 'actions'"
              @click="area = 'actions'"
            >
              Action 管理
            </button>
            <button
              :class="{ primary: area === 'resources' }"
              :aria-pressed="area === 'resources'"
              @click="area = 'resources'"
            >
              Resource 管理
            </button>
          </div>
          <div
            v-if="result.canManage"
            class="actions"
          >
            <button
              v-if="area === 'actions'"
              @click="open()"
            >
              新建 Action
            </button>
            <template v-else>
              <button @click="open(undefined, 'image')">
                新建图片模板
              </button><button @click="open(undefined, 'region')">
                新建识别区域
              </button>
            </template>
          </div>
        </div>
        <section
          class="panel plugin-version-list"
          :aria-label="area === 'actions' ? '动作列表' : '资源列表'"
        >
          <p
            v-if="!rows.length"
            class="notice"
          >
            暂无{{ area === "actions" ? "动作" : "资源" }}。{{
              result.canManage ? "可从上方新建。" : ""
            }}
          </p>
          <ResourceRow
            v-for="item in rows"
            :key="item.id"
          >
            <template #identity>
              <strong>{{ item.definition.name }}</strong>
            </template>
            <template #status>
              <StatusText
                :label="item.hasDraft ? '有草稿' : '已发布'"
                :tone="item.hasDraft ? 'warning' : 'success'"
              />
            </template>
            <template #metadata>
              {{ item.version ? "v" + item.version : "从未发布" }} ·
              {{
                "steps" in item.definition
                  ? "企业微信 · " + item.definition.steps.length + " 步"
                  : item.definition.content.type === "image"
                    ? "图片模板"
                    : "识别区域"
              }}
              <small v-if="'content' in item.definition">{{ item.definition.applicationVersion ?? "不限企微版本" }} ·
                {{
                  item.definition.dpi
                    ? item.definition.dpi + " DPI"
                    : "不限 DPI"
                }}</small>
            </template>
            <template #actions>
              <button
                v-if="'steps' in item.definition && item.version && listTasks"
                @click="records = item as Action"
              >
                执行记录
              </button>
              <button
                :aria-label="
                  (result.canManage ? '编辑 ' : '查看 ') + item.definition.name
                "
                @click="open(item)"
              >
                {{ result.canManage ? "编辑" : "查看" }}
              </button>
            </template>
          </ResourceRow>
        </section>
      </template>
      <template v-else>
        <div class="flow-bar">
          <div class="actions">
            <StatusText
              :label="status"
              :tone="dirty ? 'warning' : 'success'"
            /><small>{{
              selected?.version ? "当前发布 v" + selected.version : "从未发布"
            }}
              · 工作插件 {{ result.versionLabel ?? pluginId }}</small>
          </div>
          <div class="actions">
            <button
              v-if="flow && result.canManage"
              :disabled="locked"
              @click="showTimeline(true)"
            >
              历史资源
            </button>
            <button
              v-if="flow && operations.result.value"
              @click="sampleOpen = true"
            >
              样例演算
            </button>
            <button
              v-if="flow && selected?.version && listTasks"
              @click="records = selected as Action"
            >
              执行记录
            </button>
          </div>
        </div>
        <p
          v-if="resource"
          class="muted"
        >
          可见动作引用 · {{ usedBy.join("、") || "暂无" }}
        </p>
        <p
          v-if="flow && pins.busy.value"
          aria-live="polite"
        >
          正在核对固定资源版本…
        </p>
        <p
          v-if="flow && pins.failure.value"
          role="alert"
        >
          固定资源版本暂时无法读取。<button @click="loadPins">
            重新核对
          </button>
        </p>
        <form
          id="work-definition"
          @submit.prevent="save"
        >
          <p
            v-if="flow && operations.failure.value"
            role="alert"
          >
            无法读取可用操作。<button
              type="button"
              @click="loadOperations"
            >
              重试读取
            </button>
          </p>
          <p
            v-if="flow && operations.busy.value"
            role="status"
          >
            正在读取可用操作…
          </p>
          <fieldset
            class="work-definition"
            :disabled="locked || (!!resource && !result.canManage)"
          >
            <ActionFlowEditor
              v-if="flow && operations.result.value"
              :key="editorKey"
              ref="actionEditor"
              v-model="flow"
              :operations="operations.result.value.items"
              :read-only="!result.canManage"
              :resources="resources"
            />
            <WorkResourceEditor
              v-if="resource"
              :key="editorKey"
              ref="resourceEditor"
              v-model="resource"
            />
          </fieldset>
        </form>
      </template>
      <Dialog
        v-model:visible="sampleOpen"
        modal
        class="work-dialog"
        header="样例演算"
      >
        <FlowSample
          v-if="flow && sampleOpen"
          :flow="flow"
          :operations="operations.result.value?.items"
        />
      </Dialog>
      <Dialog
        v-model:visible="timeline"
        modal
        class="work-dialog"
        :header="
          resourcePicker
            ? '选择历史资源'
            : selected
              ? selected.definition.name + ' · 版本时间线'
              : pluginId + ' · 版本历史'
        "
      >
        <p
          v-if="history.busy.value"
          role="status"
        >
          正在读取时间线…
        </p>
        <p
          v-if="history.failure.value"
          role="alert"
        >
          无法读取发布历史。<button @click="loadHistory">
            重试读取
          </button>
        </p>
        <WorkTimeline
          v-if="history.result.value"
          :items="history.result.value.items"
          :member="resourcePicker ? undefined : selected"
          :resource-picker="resourcePicker"
          :can-manage="result.canManage"
          :dirty="dirty"
          :more="!!history.result.value.nextCursor"
          :busy="history.busy.value || preview.busy.value"
          @pick="pickResource"
          @load="loadHistory"
          @discard="confirming = 'discard'"
          @restore="askRestore"
          @preview="showVersion"
        />
        <div
          v-if="preview.busy.value"
          role="status"
        >
          读取中…
        </div>
        <div
          v-if="preview.failure.value"
          role="alert"
        >
          暂时无法查看该版本内容。
        </div>
        <div
          v-if="preview.result.value"
          class="work-stack"
        >
          <h3>
            {{ preview.result.value.definition.name }} · v{{
              preview.result.value.version
            }}
          </h3>
          <pre v-if="'steps' in preview.result.value.definition">{{
            JSON.stringify(preview.result.value.definition, null, 2)
          }}</pre>
          <fieldset
            v-else
            disabled
            class="work-definition"
          >
            <WorkResourceEditor
              :model-value="preview.result.value.definition"
            />
          </fieldset>
        </div>
      </Dialog>
      <Dialog
        :visible="!!confirming"
        modal
        class="work-dialog"
        header="确认变更"
        @update:visible="confirming = undefined"
      >
        <p v-if="confirming === 'publish'">
          发布「{{ draft?.name }}」的草稿修订
          {{
            selected?.editRevision
          }}，生成新的工作插件版本。已提交任务继续使用原版本。
        </p>
        <p v-else-if="confirming === 'restore'">
          将「{{ from?.name }}」从
          {{ from?.versionLabel }}
          还原到草稿。覆盖当前动作或资源的草稿及未保存修改，重新发布后生效。
        </p>
        <p v-else-if="confirming === 'discard'">
          丢弃「{{ draft?.name }}」的草稿和未保存修改。{{
            selected?.version
              ? "重新载入当前发布版本，已提交任务不变。"
              : "此成员尚未发布，删除后无法恢复。"
          }}
        </p>
        <p v-else>
          离开后将丢弃未保存的输入。
        </p>
        <p v-if="confirming === 'publish' && dependencies.length">
          固定资源 · {{ dependencies.join("、") }}
        </p>
        <p v-if="confirming === 'publish' && resource">
          可见引用 · {{ usedBy.join("、") || "暂无" }}
        </p>
        <template #footer>
          <button @click="confirming = undefined">
            取消
          </button><button
            class="primary"
            @click="confirm"
          >
            确认{{
              confirming === "publish"
                ? "发布"
                : confirming === "restore"
                  ? "还原"
                  : "丢弃"
            }}
          </button>
        </template>
      </Dialog>
      <Dialog
        :visible="!!records"
        modal
        class="work-dialog"
        :header="records?.definition.name + ' · 执行记录'"
        @update:visible="records = undefined"
      >
        <WorkExecutions
          v-if="records && listTasks"
          :action-id="records.id"
          :workspace-id="workspaceId"
          :session="session"
          :list="listTasks"
          :get-task="getTask"
        />
      </Dialog>
    </template>
  </div>
</template>
