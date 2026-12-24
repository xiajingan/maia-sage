<script setup lang="ts">
import {
  computed,
  ref,
  shallowRef,
  useTemplateRef,
  onScopeDispose,
  onMounted,
  watch,
} from "vue";
import Dialog from "primevue/dialog";
import type { AutomationCatalogApi } from "../../api/automation-catalog";
import { AutomationFailure } from "../../api/automation-catalog";
import type {
  AutomationApi,
  Asset,
  Definition,
  ForkPreview,
} from "../../api/automation";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { ListPosition } from "../../ui/pagination-focus";
import PageNavigation from "../../ui/PageNavigation.vue";
import { assetNames, assetPath, type AssetKind } from "./route";
import { copyIssue, newDefinition, published, references } from "./definition";
import { useWecomOperations } from "../actions/wecom-operations";
import ActionFlowEditor from "../actions/ActionFlowEditor.vue";
import WorkResourceEditor from "../actions/WorkResourceEditor.vue";
import { fragmentRefs } from "../actions/pinned-resources";
import { moveDependencies } from "../actions/work-move";
import TemplateCanvas from "./TemplateCanvas.vue";
import "../actions/action-editor.css";
const props = defineProps<{
  workspaceId: string;
  kind: AssetKind;
  image: boolean;
  initial?: Asset;
  items: Asset[];
  api: AutomationCatalogApi;
  assets: AutomationApi;
  session: ReturnType<typeof createSessionController>;
  returnLabel: string;
  selection?: string;
}>();
const emit = defineEmits<{
  open: [path: string, position: ListPosition];
  replace: [path: string];
  back: [];
  task: [id: string, version: number];
}>();
const { workspaceId, kind, assets, session } = props;
const single = assetNames[kind].slice(2);
const ops = useWecomOperations(session, props.api.operations, workspaceId);
const people = useWorkspaceRead<Awaited<ReturnType<AutomationCatalogApi["users"]>>>(
  session,
  workspaceId,
);
const record = shallowRef(props.initial);
const draft = ref<Definition>(
  globalThis.structuredClone(
    props.initial?.definition ?? newDefinition(kind, props.image),
  ),
);
const baseline = ref(JSON.stringify(draft.value));
const template = computed(() =>
  "components" in draft.value ? draft.value : undefined,
);
const flow = computed({
  get: () => ("steps" in draft.value ? draft.value : undefined),
  set: (v) => {
    if (v) draft.value = v;
  },
});
const resource = computed({
  get: () => ("content" in draft.value ? draft.value : undefined),
  set: (v) => {
    if (v) draft.value = v;
  },
});
const canvas = useTemplateRef("canvas"),
  actionEditor = useTemplateRef("actionEditor"),
  resourceEditor = useTemplateRef<{ pending: boolean; verify: () => boolean }>(
    "resourceEditor",
  );
const selection = ref(
  props.selection ?? template.value?.components[0]?.id ?? "",
);
const directory = computed(() => references(props.items));
const formal = computed(() => record.value && published(record.value));
const systemOnly = computed(
  () => !!flow.value?.builtin && flow.value.builtin !== "send",
);
const editable = computed(
  () =>
    !record.value ||
    (!record.value.system && !systemOnly.value && record.value.canManage),
);
const dirty = computed<boolean>(
  (): boolean =>
    editable.value &&
    (JSON.stringify(draft.value) !== baseline.value ||
      !!resourceEditor.value?.pending),
);
const resign = computed(
  () => record.value?.delivery === "failed" && !record.value?.hasDraft,
);
const busy = ref(false),
  blocked = ref(false),
  denied = ref(false);
const locked = computed(() => busy.value || blocked.value);
const note = ref("");
const problems = ref<AutomationFailure["issues"]>([]);
const dialog = ref<"publish" | "share" | "fork" | "leave">();
const name = ref("");
const shared = ref<string[]>([]);
const preview = shallowRef<ForkPreview>();
const copyError = computed(() =>
  copyIssue(
    formal.value?.name ?? "",
    name.value,
    props.items
      .filter((i) => i.kind === kind && i.canManage)
      .map((i) => i.name),
  ),
);
const actionDependencies = computed(() => {
  const def = flow.value;
  if (!def) return [];
  const { resources, actions } = directory.value;
  return [
    ...fragmentRefs(def).map(
      (r) =>
        (actions.find((a) => a.id === r.action_id && a.version === r.version)
          ?.definition.name ?? "子动作 " + r.action_id) +
        " v" +
        r.version,
    ),
    ...moveDependencies(def, resources, []).map((r) => r.name),
  ];
});
const abort = new globalThis.AbortController();
const { signal } = abort;
let resume: (() => void) | undefined;
let leaving = false;
function discardAndLeave() {
  leaving = true;
  close();
  resume?.();
}

function guard(next: () => void) {
  if (leaving || denied.value) return false;
  if (busy.value) return true;
  if (!dirty.value) return false;
  resume = next;
  dialog.value = "leave";
  return true;
}
function beforeUnload(event: globalThis.BeforeUnloadEvent) {
  if (!leaving && (dirty.value || busy.value)) {
    event.preventDefault();
    event.returnValue = true;
  }
}
onMounted(() => {
  globalThis.window.addEventListener("beforeunload", beforeUnload);
  if (flow.value) void ops.refresh();
});
onScopeDispose(() => {
  abort.abort();
  globalThis.window.removeEventListener("beforeunload", beforeUnload);
});
defineExpose({ guard });
function back() {
  if (!guard(() => emit("back"))) emit("back");
}
function close() {
  if (!busy.value) dialog.value = undefined;
}
watch(name, () => {
  preview.value = undefined;
  note.value = "";
});
watch(dirty, (changed) => {
  if (changed && !blocked.value) {
    note.value = "";
    problems.value = [];
  }
});
function loadPeople() {
  const before = people.result.value;
  return people.read(async (token, signal) => {
    const page = await props.api.users(
      token,
      workspaceId,
      signal,
      before?.nextCursor ?? undefined,
    );
    return { ...page, items: [...(before?.items ?? []), ...page.items] };
  }, !!before);
}
async function send<T>(run: (token: string) => Promise<T>, write = true) {
  if (locked.value || session.state.session?.rootWorkspace.id !== workspaceId)
    return;
  busy.value = true;
  note.value = "";
  problems.value = [];
  try {
    const response = await session.withAccess(signal, run);
    if (response !== undefined && !signal.aborted) return response;
    if (!signal.aborted) throw new ApiFailure(0);
  } catch (error) {
    if (signal.aborted) return;
    const status = error instanceof ApiFailure ? error.status : 0;
    if (error instanceof AutomationFailure) problems.value = error.issues;
    if (status === 403 || status === 404) {
      denied.value = true;
      dialog.value = undefined;
      note.value = "当前资产或依赖已不可访问，请返回列表重新核对。";
    } else if (status === 409) {
      preview.value = undefined;
      note.value = "名称、授权或版本有变化，请检查名称并重新读取当前版本。";
    } else if (status >= 400 && status < 500) {
      note.value = "无法提交，请核对名称、组件及引用版本。";
    } else if (write) {
      blocked.value = true;
      dialog.value = undefined;
      note.value = "提交结果尚未确认，请返回列表核对，避免重复提交。";
    } else note.value = "暂时无法读取复制范围，请重试。";
  } finally {
    busy.value = false;
  }
}
function accept(asset: Asset, message: string) {
  record.value = asset;
  draft.value = globalThis.structuredClone(asset.definition);
  baseline.value = JSON.stringify(draft.value);
  dialog.value = undefined;
  note.value = message;
}
async function save() {
  if (!editable.value || locked.value) return false;
  draft.value.name = draft.value.name.trim();
  if (!draft.value.name) {
    note.value = "请先填写名称。";
    return false;
  }
  if (template.value?.components.some((c) => !c.label.trim())) {
    note.value = "请填写组件按钮名称。";
    return false;
  }
  if (
    flow.value &&
    (!actionEditor.value || actionEditor.value.focusIssue(false))
  ) {
    note.value = "请修正标记的步骤或字段。";
    return false;
  }
  if (resource.value && !resourceEditor.value?.verify()) {
    note.value = "请先核对资源内容。";
    return false;
  }
  const item = record.value;
  const response = await send((token) =>
    assets.save(
      token,
      {
        workspaceId,
        kind,
        ...(item && { id: item.id }),
        editRevision: item?.editRevision ?? 0,
        definition: draft.value,
      },
      signal,
    ),
  );
  if (!response) return false;
  accept(response, "已保存个人草稿。");
  if (!item) emit("replace", assetPath(workspaceId, kind, response.id));
  return true;
}
async function openAction(id: string) {
  if (locked.value || !record.value) return;
  if (dirty.value && !(await save())) return;
  if (!signal.aborted)
    emit("open", assetPath(workspaceId, "action", id), {
      itemId: id,
      objectName: selection.value,
    });
}
function preparePublish() {
  if (
    !editable.value ||
    (!record.value?.hasDraft && !resign.value) ||
    dirty.value
  )
    return;
  if (resign.value) {
    dialog.value = "publish";
    return;
  }
  if (canvas.value?.problem) {
    note.value = canvas.value.problem;
    return;
  }
  if (
    flow.value &&
    (!actionEditor.value || actionEditor.value.focusIssue(true))
  ) {
    note.value = "请补齐步骤及参数。";
    return;
  }
  note.value = "";
  dialog.value = "publish";
}
async function publish() {
  const asset = record.value;
  if (
    !asset ||
    (!asset.hasDraft && !resign.value) ||
    dirty.value ||
    !editable.value
  )
    return;
  const commandId = globalThis.crypto.randomUUID();
  const result = await send((token) =>
    assets.publish(
      token,
      {
        workspaceId,
        id: asset.id,
        editRevision: asset.editRevision,
        commandId,
      },
      signal,
    ),
  );
  if (result)
    accept(
      result,
      result.delivery === "failed"
        ? "已发布，交付失败。"
        : "已发布 v" + result.version + "。",
    );
}
function openShare() {
  const current = record.value;
  if (!current?.canManage || !current.version) return;
  shared.value = [...current.sharedUserIds];
  note.value = "";
  dialog.value = "share";
  people.clear();
  void loadPeople();
}
async function share() {
  const current = record.value;
  if (!current?.canManage || !current.version || dirty.value) return;
  const result = await send((token) =>
    assets.share(
      token,
      {
        workspaceId,
        id: current.id,
        editRevision: current.editRevision,
        sharedUserIds: shared.value,
      },
      signal,
    ),
  );
  if (result) accept(result, "正式版本的共享范围已更新。");
}
async function fork() {
  const current = record.value;
  if (!current?.version || copyError.value || dirty.value) return;
  const body = {
    workspaceId,
    id: current.id,
    version: current.version,
    name: name.value.trim(),
  };
  const plan = preview.value;
  if (!plan) {
    preview.value = await send(
      (token) => assets.preview(token, body, signal),
      false,
    );
    return;
  }
  const commandId = globalThis.crypto.randomUUID();
  const result = await send((token) =>
    assets.fork(token, { ...body, digest: plan.digest, commandId }, signal),
  );
  if (result) emit("replace", assetPath(workspaceId, kind, result.id));
}
function restore() {
  if (!formal.value || !editable.value) return;
  draft.value = globalThis.structuredClone(formal.value);
  note.value = "已载入正式版本，保存草稿后生效。";
}
</script>
<template>
  <PageNavigation
    :label="returnLabel"
    :disabled="busy"
    @back="back"
  />
  <p
    v-if="denied"
    role="alert"
  >
    {{ note }}
  </p>
  <template v-else>
    <header class="work-summary asset-panel">
      <div class="asset-heading">
        <div>
          <input
            v-if="!resource"
            v-model="draft.name"
            class="asset-name"
            :aria-label="single + '名称'"
            :placeholder="'请输入' + single + '名称'"
            maxlength="128"
            :readonly="!editable || locked"
          >
          <h2 v-else>
            {{ draft.name || "新建资源" }}
          </h2>
          <div>
            <small>{{ record?.version ? "正式版 v" + record.version : "未发布" }} ·
              {{
                dirty
                  ? "有未保存更改"
                  : record?.hasDraft
                    ? "我的草稿 · 修订 " + record.editRevision
                    : !editable
                      ? systemOnly
                        ? "系统专用 · 只读"
                        : "只读 · 可使用并另存"
                      : record?.sharedUserIds.length
                        ? "已共享给 " + record.sharedUserIds.length + " 人"
                        : "仅自己"
              }}</small>
          </div>
        </div>
        <div class="actions">
          <button
            v-if="template"
            :disabled="!!canvas?.problem || locked"
            @click="canvas?.showPreview()"
          >
            预览
          </button>
          <button
            v-if="record?.version && !systemOnly"
            :disabled="dirty || locked"
            @click="
              name = '';
              preview = undefined;
              note = '';
              dialog = 'fork';
            "
          >
            另存为我的{{ single }}
          </button>
          <template v-if="editable">
            <button
              v-if="formal && (dirty || record?.hasDraft)"
              :disabled="locked"
              @click="restore"
            >
              还原正式版
            </button>
            <button
              v-if="record?.version"
              :disabled="dirty || locked"
              @click="openShare"
            >
              共享{{ single }}
            </button>
            <button
              :disabled="locked || !dirty"
              @click="save"
            >
              保存草稿
            </button>
            <button
              class="primary"
              :disabled="locked || dirty || (!record?.hasDraft && !resign)"
              @click="preparePublish"
            >
              {{ resign ? "重试签名" : "发布" + single }}
            </button>
          </template>
          <button
            v-if="template && record?.version"
            class="primary"
            :disabled="locked || dirty || record.delivery !== 'ready'"
            @click="emit('task', record.id, record.version)"
          >
            创建任务
          </button>
        </div>
      </div>
      <p
        v-if="busy"
        role="status"
      >
        正在处理…
      </p>
      <p
        v-else-if="note && !dialog"
        role="status"
      >
        {{ note }}
      </p>
      <p
        v-if="record?.delivery === 'failed'"
        role="alert"
      >
        正式版本交付失败，暂时不可用于任务。
      </p>
      <p v-if="systemOnly">
        此动作仅供绑定或退出企微时使用，不能由其他动作调用。
      </p>
      <p v-else-if="!editable">
        修改前请改名另存。复制的依赖归你所有，原件升级或撤回共享不影响副本。
      </p>
    </header>
    <TemplateCanvas
      v-if="template"
      ref="canvas"
      v-model:selection="selection"
      :model-value="template"
      :read-only="!editable || locked"
      :can-open="!!record && !locked"
      :actions="directory.actions"
      @open="openAction"
    />
    <template v-if="flow">
      <div class="work-summary asset-panel">
        <div class="actions">
          <label class="environment">工作环境<select
            v-model="flow.environment"
            :disabled="!editable || locked || !!flow.builtin"
          >
            <option value="wecom">企业微信</option>
            <option value="windows">Windows 通用</option>
          </select></label>
          <label v-if="!flow.builtin"><input
            v-model="flow.kind"
            type="checkbox"
            true-value="sub_action"
            false-value="action"
            :disabled="!editable || locked"
          >
            仅作为子动作</label>
        </div>
        <p
          v-if="ops.failure.value"
          role="alert"
        >
          可用操作读取失败。<button @click="ops.refresh">
            重试读取
          </button>
        </p>
        <p
          v-if="ops.busy.value"
          role="status"
        >
          正在读取可用操作…
        </p>
      </div>
      <ActionFlowEditor
        v-if="ops.result.value"
        ref="actionEditor"
        v-model="flow"
        :operations="ops.result.value.items"
        :fragments="directory.actions.filter((a) => a.id !== record?.id)"
        :dirty="dirty"
        :fragment-disabled="locked || !record"
        :read-only="!editable || locked"
        :resources="directory.resources"
        :problems="problems"
        @fragment="openAction"
      />
    </template>
    <fieldset
      v-if="resource"
      class="asset-resource"
      :disabled="!editable || locked"
    >
      <WorkResourceEditor
        ref="resourceEditor"
        v-model="resource"
      />
    </fieldset>
    <Dialog
      v-if="dialog"
      visible
      modal
      :draggable="false"
      :closable="!busy"
      :close-on-escape="!busy"
      class="asset-dialog"
      :header="
        dialog === 'share'
          ? '共享' + single
          : dialog === 'fork'
            ? '另存为我的' + single
            : dialog === 'leave'
              ? '放弃未保存的更改？'
              : resign
                ? '重新签名'
                : '确认发布' + single
      "
      @update:visible="close"
    >
      <div class="asset-panel">
        <template v-if="dialog === 'leave'">
          <p>离开后当前修改会丢失，已保存的草稿不受影响。</p>
        </template>
        <template v-if="dialog === 'publish'">
          <p v-if="resign">
            重新签名交付「{{ draft.name }}」v{{ record?.version }}，版本号不变。
          </p>
          <p v-else>
            将「{{ draft.name }}」草稿修订 {{ record?.editRevision }} 发布为 v{{
              (record?.version ?? 0) + 1
            }}。已提交任务继续使用原版本。
          </p>
          <p v-if="template?.mainAction">
            主动作 {{ template.mainAction.id }} · v{{
              template.mainAction.version
            }}，{{ template.components.length }}
            个组件。确认正文交接后完成当前项。
          </p>
          <p v-if="actionDependencies.length">
            引用 {{ actionDependencies.join("、") }}
          </p>
          <p>
            {{
              record?.sharedUserIds.length
                ? "已共享的 " +
                  record.sharedUserIds.length +
                  " 人可以使用并复制新版本。"
                : "仅自己可用。"
            }}系统将检查依赖，任务所需的签名交付由平台处理。
          </p>
        </template>
        <template v-else-if="dialog === 'share'">
          <p>
            「{{ formal?.name }}」正式版 v{{
              record?.version
            }}。对方可使用并复制完整内容，已复制的副本不会随撤回消失。取消勾选即可撤回。
          </p>
          <label
            v-for="user in people.result.value?.items.filter(
              (u) => u.userId !== record?.ownerUserId,
            )"
            :key="user.userId"
          ><input
             v-model="shared"
             :disabled="busy"
             type="checkbox"
             :value="user.userId"
           >
            {{ user.loginName }} · {{ user.userId }}</label>
          <p
            v-if="people.busy.value"
            role="status"
          >
            正在读取成员…
          </p>
          <p
            v-else-if="people.failure.value"
            role="alert"
          >
            暂时无法读取成员。
          </p>
          <p
            v-else-if="
              !people.result.value?.items.some(
                (u) => u.userId !== record?.ownerUserId,
              ) && !people.result.value?.nextCursor
            "
          >
            当前空间暂无其他成员。
          </p>
          <button
            v-if="people.failure.value || people.result.value?.nextCursor"
            :disabled="people.busy.value || busy"
            @click="loadPeople"
          >
            {{ people.failure.value ? "重试读取" : "加载更多成员" }}
          </button>
        </template>
        <template v-else-if="dialog === 'fork'">
          <p>
            从「{{ formal?.name }}」正式版 v{{ record?.version }}
            复制，个人草稿和原共享名单不会复制。
          </p>
          <label>新名称 <input
            v-model="name"
            :disabled="busy"
            maxlength="128"
          ></label>
          <small v-if="copyError">{{ copyError }}</small>
          <template v-if="preview">
            <p>
              共 {{ preview.items.length }} 项，归我所有。{{
                single
              }}保存为私有草稿，依赖成为独立的个人版本。
            </p>
            <ol>
              <li
                v-for="item in preview.items"
                :key="item.id + ':' + item.version"
              >
                {{ assetNames[item.kind] }} · {{ item.name }} v{{
                  item.version
                }}
                → {{ item.newName }}
              </li>
            </ol>
            <small>清单摘要 {{ preview.digest }}</small>
          </template>
        </template>
        <p
          v-if="note && dialog !== 'leave'"
          role="alert"
        >
          {{ note }}
        </p>
      </div>
      <template #footer>
        <button
          :disabled="busy"
          @click="close"
        >
          取消
        </button>
        <button
          v-if="dialog === 'leave'"
          class="primary"
          @click="discardAndLeave"
        >
          放弃并离开
        </button>
        <button
          v-else-if="dialog === 'publish'"
          class="primary"
          :disabled="busy"
          @click="publish"
        >
          {{ resign ? "确认重试" : "确认发布" }}
        </button>
        <button
          v-else-if="dialog === 'share'"
          class="primary"
          :disabled="busy || !people.result.value || people.busy.value"
          @click="share"
        >
          保存共享范围
        </button>
        <button
          v-else
          class="primary"
          :disabled="busy || !!copyError"
          @click="fork"
        >
          {{ preview ? "确认完整复制" : "预览复制范围" }}
        </button>
      </template>
    </Dialog>
  </template>
</template>
<style scoped>
.environment {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}
.asset-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.asset-heading > div {
  min-inline-size: 0;
  max-inline-size: 100%;
}
.asset-heading .asset-name {
  font-size: var(--text-section);
  font-weight: var(--weight-strong);
}
.asset-resource {
  padding: 0;
  margin: 0;
  border: 0;
  min-inline-size: 0;
}
</style>
