<script setup lang="ts">
import { InfoCard, InlineName } from "../../ui";
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import {
  computed,
  ref,
  shallowRef,
  useTemplateRef,
  onScopeDispose,
  onMounted,
  watch,
} from "vue";
import Dialog from "../../ui/Dialog.vue";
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
import {
  bindingActions,
  copyIssue,
  newDefinition,
  presetPurpose,
  taskAvailable,
  isBindingTemplate,
  published,
  references,
  publicationLabel,
} from "./definition";
import { actionBindings, followupOperations } from "./template-bindings";
import { outline } from "../actions/flow-branches";
import { useOperationCatalog } from "../actions/operation-catalog";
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
  environment?: "wecom" | "windows";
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
  refresh: [];
  back: [];
  task: [id: string];
}>();
const { workspaceId, kind, assets, session } = props;
const single = assetNames[kind].slice(2);
const ops = useOperationCatalog(session, props.api.operations, workspaceId);
const people = useWorkspaceRead<
  Awaited<ReturnType<AutomationCatalogApi["users"]>>
>(session, workspaceId);
const record = shallowRef(props.initial);
const draft = ref<Definition>(
  globalThis.structuredClone(
    props.initial?.definition ??
      newDefinition(kind, props.image, props.environment),
  ),
);
const baseline = ref(JSON.stringify(draft.value));
const template = computed(() =>
  "components" in draft.value ? draft.value : undefined,
);
const catalog=useWorkspaceRead<Awaited<ReturnType<AutomationApi["operations"]>>>(session,workspaceId);
function refreshCatalog(){
  return catalog.read((token,signal)=>assets.operations(token,workspaceId,signal));
}
if (template.value) void refreshCatalog();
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
const createdActions = ref<Asset[]>([]);
const bindings = computed(() => actionBindings([
  ...props.items, ...createdActions.value.filter(row => !props.items.some(item => item.id === row.id)),
]));
const linked = computed(() => bindings.value.linked(record.value?.id));
const controls = computed(() => flow.value && bindings.value.controls(record.value?.id, flow.value));
const actionOperations = computed(() => {
  const items = ops.result.value?.items ?? [];
  return linked.value.some(link => link.template.purpose === "customer_followup")
    ? followupOperations(items)
    : items;
});
const needsTemplate = computed(() =>
  flow.value?.kind === "action" && !linked.value.length && record.value?.canManage &&
  outline(flow.value).some(({step}) =>
    step.kind === "operation" && step.type === "uia_locate" &&
    step.input_mapping.control?.kind === "literal" &&
    !Object.hasOwn(controls.value ?? {},String(step.input_mapping.control.value)),
  ),
);
const templateAction = computed(() => bindings.value.mainActions.find(
  action => action.id === template.value?.mainAction?.id,
));

const formal = computed(() => record.value && published(record.value));
const preset = computed(() =>
  record.value?.system ? record.value.preset : undefined,
);
const searchClick = computed(
  () =>
    record.value?.system &&
    record.value.id === bindingActions.workbench.id &&
    flow.value &&
    outline(flow.value).some(({ step }) => step.id === "click_result"),
);
const systemOnly = computed(
  () => template.value ? isBindingTemplate(template.value) : !!flow.value?.builtin && flow.value.builtin !== "send",
);
const editable = computed(
  () =>
    !record.value ||
    !!preset.value ||
    (!record.value.system && !systemOnly.value && record.value.canManage),
);
const serialized = computed(() => JSON.stringify(draft.value));
const dirty = computed<boolean>(
  (): boolean =>
    editable.value &&
    (serialized.value !== baseline.value || !!resourceEditor.value?.pending),
);
const resign = computed(
  () => record.value?.delivery === "failed" && !record.value?.hasDraft,
);
const busy = ref(false),
  saving = ref(false),
  blocked = ref(false),
  denied = ref(false);
const locked = computed(() => (busy.value && !saving.value) || blocked.value);
const note = ref("");
const problems = ref<AutomationFailure["issues"]>([]);
const dialog = ref<"publish" | "share" | "fork" | "leave" | "restore">();
const name = ref("");
const shared = ref<string[]>([]);
const preview = shallowRef<ForkPreview>();
const actionSource = shallowRef<Asset>();
async function createAction(source?: string) {
  if (!editable.value || locked.value || !template.value || systemOnly.value) return;
  const base = props.items.find(a => a.id === source && a.kind === "action" && a.published);
  if (!base) {
    if (saving.value || dirty.value || !record.value) {
      if (!(await (preset.value ? flushPreset() : save()))) return;
    }
    emit("open", assetPath(workspaceId, "action", "new"), { itemId: "new", objectName: selection.value });
    return;
  }
  if (pending && !await pending) return;
  actionSource.value = base;
  preview.value = undefined;
  name.value = "";
  dialog.value = "fork";
}
const copyError = computed(() =>
  copyIssue(
    actionSource.value?.name ?? formal.value?.name ?? "",
    name.value,
    props.items
      .filter((i) => i.kind === (actionSource.value ? "action" : kind) && i.canManage)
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
        (actions.find((a) => a.id === r.action_id)
          ?.definition.name ?? "子动作 " + r.action_id),
    ),
    ...moveDependencies(def, resources, []).map((r) => r.name),
  ];
});
const abort = new globalThis.AbortController();
const { signal } = abort;
let resume: (() => void) | undefined;
let leaving = false;
let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
let pending: Promise<boolean> | undefined;
// Serialize writes by edit revision. Keep the live form editable while a snapshot is in flight.
watch(serialized, () => {
  globalThis.clearTimeout(timer);
  if (
    !preset.value ||
    !dirty.value ||
    busy.value ||
    blocked.value ||
    dialog.value ||
    denied.value
  )
    return;
  note.value = "";
  problems.value = [];
  timer = globalThis.setTimeout(() => void flushPreset(true), 650);
});
async function flushPreset(automatic = false) {
  globalThis.clearTimeout(timer);
  if (pending) return pending;
  if (!dirty.value || !preset.value || busy.value || dialog.value) return false;
  saving.value = true;
  pending = (async () => {
    do {
      if (!(await save(automatic))) return false;
    } while (dirty.value && !signal.aborted);
    return !signal.aborted;
  })();
  try {
    return await pending;
  } finally {
    pending = undefined;
    saving.value = false;
  }
}
function discardAndLeave() {
  leaving = true;
  resume?.();
  close();
}

function guard(next: () => void) {
  if (leaving || denied.value) return false;
  if (
    preset.value &&
    !blocked.value &&
    !dialog.value &&
    (dirty.value || saving.value)
  ) {
    if (resume) return true;
    resume = next;
    void flushPreset().then((ok) => {
      if (signal.aborted) return;
      if (ok || denied.value) {
        resume = undefined;
        next();
      } else dialog.value = "leave";
    });
    return true;
  }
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
  globalThis.clearTimeout(timer);
  abort.abort();
  globalThis.window.removeEventListener("beforeunload", beforeUnload);
});
defineExpose({ guard });
function back() {
  if (!guard(() => emit("back"))) emit("back");
}
function close() {
  if (!busy.value) {
    const restoreCancelled = dialog.value === "restore" || !!actionSource.value;
    actionSource.value = undefined;
    dialog.value = undefined;
    resume = undefined;
    if (restoreCancelled && dirty.value) void flushPreset(true);
  }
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
  if (
    busy.value ||
    blocked.value ||
    session.state.session?.rootWorkspace.id !== workspaceId
  )
    return;
  busy.value = true;
  note.value = "";
  problems.value = [];
  let dispatched = false;
  try {
    const response = await session.withAccess(signal, (token) => {
      dispatched = true;
      return run(token);
    });
    if (!signal.aborted && !dispatched) {
      dialog.value = undefined;
      note.value = "本次操作未发送，验证登录状态后请重试。";
      return;
    }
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
      if (preset.value && (!template.value || dialog.value === "publish" || dialog.value === "restore")) {
        dialog.value = undefined;
        blocked.value = true;
        note.value =
          "草稿、已发布内容或影响范围已变化，本次更改未提交。请返回列表重新读取后再确认。";
      } else
        note.value = template.value?.mainAction
          ? "模板内容或主动作绑定已变化，请重新读取并确认主动作未被其他模板占用。"
          : "名称、授权或内容有变化，请检查名称并重新读取。";
    } else if (status >= 400 && status < 500) {
      note.value = "无法提交，请核对名称、组件及引用内容。";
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
async function save(automatic = false) {
  if (!editable.value || locked.value) return false;
  draft.value.name = draft.value.name.trim();
  if (!draft.value.name) {
    note.value = "请先填写名称。";
    return false;
  }
  if (template.value && isBindingTemplate(template.value) && canvas.value?.problem) {
    note.value = canvas.value.problem;
    return false;
  }
  if (template.value?.components.some((c) => !c.label.trim())) {
    note.value = "请填写组件标题或按钮名称。";
    return false;
  }
  if (
    flow.value &&
    (!actionEditor.value || actionEditor.value.focusIssue(false, automatic))
  ) {
    note.value = "请修正标记的步骤或字段。";
    return false;
  }
  if (resource.value && !resourceEditor.value?.verify()) {
    note.value = "请先核对资源内容。";
    return false;
  }
  const item = record.value;
  const snapshot = serialized.value;
  const response = await send((token) =>
    assets.save(
      token,
      {
        workspaceId,
        kind,
        ...(item && { id: item.id }),
        editRevision: item?.editRevision ?? 0,
        definition: JSON.parse(snapshot) as Definition,
      },
      signal,
    ),
  );
  if (!response) return false;
  if (preset.value) {
    record.value = response;
    baseline.value = snapshot;
    note.value = "已保存个人草稿。";
  } else accept(response, "已保存个人草稿。");
  if (!item) emit("replace", assetPath(workspaceId, kind, response.id));
  return true;
}
async function openAction(id: string) {
  if (locked.value || !record.value) return;
  if (
    (dirty.value || saving.value) &&
    !(await (preset.value ? flushPreset() : save()))
  )
    return;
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
        ...(asset.preset && { impactDigest: asset.preset.impactDigest }),
        commandId,
      },
      signal,
    ),
  );
  if (result) {
    accept(
      result,
      result.delivery === "failed"
        ? "已发布，交付失败。"
        : result.preset
          ? "已发布，后续操作使用" + publicationLabel(result) + "。"
          : "已发布。",
    );
    if (result.preset) emit("refresh");
  }
}
async function restoreDefault() {
  const item = record.value;
  if (!item || !preset.value || busy.value) return;
  const result = await send((token) =>
    assets.save(
      token,
      {
        workspaceId,
        kind,
        id: item.id,
        editRevision: item.editRevision,
        restoreDefault: true,
        definition: item.definition,
      },
      signal,
    ),
  );
  if (!result) return;
  accept(
    result,
    result.hasDraft
      ? "默认配置已存为草稿。确认发布前仍使用原个人配置。"
      : "草稿已删除，继续使用系统默认。",
  );
  if (template.value) selection.value = template.value.components[0]?.id ?? "";
  if (flow.value) void actionEditor.value?.select("");
  emit("refresh");
}
function openShare() {
  const current = record.value;
  if (!current?.canManage || !current.published) return;
  shared.value = [...current.sharedUserIds];
  note.value = "";
  dialog.value = "share";
  people.clear();
  void loadPeople();
}
async function share() {
  const current = record.value;
  if (!current?.canManage || !current.published || dirty.value) return;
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
  if (result) accept(result, "共享范围已更新。");
}
async function fork() {
  const current = actionSource.value ?? record.value;
  if (!current?.published || copyError.value || (!actionSource.value && dirty.value)) return;
  const body = {
    workspaceId,
    id: current.id,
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
  if (result && actionSource.value && template.value) {
    createdActions.value.push(result);
    actionSource.value = undefined;
    dialog.value = undefined;
    template.value.mainAction = { id: result.id };
  } else if (result) emit("replace", assetPath(workspaceId, kind, result.id));
}
function restore() {
  if (!formal.value || !editable.value) return;
  draft.value = globalThis.structuredClone(formal.value);
  note.value = "已载入最新发布的内容，请保存草稿。";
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
      <InfoCard
        class="asset-heading"
        compact
        :icon="flow ? 'flow' : 'settings'"
      >
        <template #title>
          <div
            v-if="flow"
            class="environment"
          >
            <small>工作环境 ·
              {{
                flow.environment === "windows" ? "Windows 通用" : "企业微信"
              }}</small>
            <small v-if="linked.length">
              · {{ flow.kind === "sub_action" ? "引用模板" : "绑定模板" }} ·
              {{ linked.map(link => link.template.name + (link.draft ? "（草稿）" : "")).join("、") }}
            </small>
            <small v-else-if="!flow.builtin && flow.environment === 'wecom'"> · 未关联执行模板</small>
          </div>
          <InlineName
            v-if="flow || template"
            v-model="draft.name"
            :fallback="'未命名' + single"
            :label="single + '名称'"
            :limit="128"
            :read-only="!editable || locked || !!preset"
          />
          <h2 v-else>
            {{ draft.name || "新建资源" }}
          </h2>
          <div>
            <small>{{
              record ? publicationLabel(record) : "未发布"
            }}
              ·
              {{
                saving
                  ? "正在保存草稿"
                  : dirty
                    ? "有未保存更改"
                    : record?.hasDraft
                      ? (preset?.restoring ? "恢复默认草稿" : "我的草稿")
                      : !editable
                        ? systemOnly
                          ? "系统专用 · 只读"
                          : "只读 · 可使用并另存"
                        : preset
                          ? "仅本人可见的修改"
                          : record?.sharedUserIds.length
                            ? "已共享给 " + record.sharedUserIds.length + " 人"
                            : "仅自己"
              }}</small>
          </div>
        </template><template #actions>
          <div class="actions">
            <label v-if="flow && !flow.builtin && !preset"><input
              v-model="flow.kind"
              type="checkbox"
              true-value="sub_action"
              false-value="action"
              :disabled="!editable || locked || (flow.kind === 'action' && !!linked.length)"
            >
              仅作为子动作</label>
            <button
              v-if="template"
              :disabled="!!canvas?.problem || locked"
              @click="canvas?.showPreview()"
            >
              预览
            </button>
            <button
              v-if="record?.published && !systemOnly"
              :disabled="dirty || locked || busy"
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
                v-if="preset"
                :disabled="
                  locked ||
                    busy ||
                    (!dirty && !record?.hasDraft && !preset.customized)
                "
                @click="dialog = 'restore'"
              >
                恢复默认
              </button>
              <button
                v-else-if="formal && (dirty || record?.hasDraft)"
                :disabled="locked"
                @click="restore"
              >
                还原已发布内容
              </button>
              <button
                v-if="record?.published && record.canManage && !record.system"
                :disabled="dirty || locked"
                @click="openShare"
              >
                共享{{ single }}
              </button>
              <button
                :disabled="locked || busy || !dirty"
                @click="preset ? flushPreset() : save()"
              >
                保存草稿
              </button>
              <button
                class="primary"
                :disabled="
                  locked || busy || dirty || (!resign && (!record?.hasDraft || !!canvas?.problem))
                "
                @click="preparePublish"
              >
                {{
                  resign
                    ? "重试签名"
                    : preset
                      ? "发布个人配置"
                      : "发布" + single
                }}
              </button>
            </template>
            <button
              v-if="template && record?.published && !systemOnly"
              class="primary"
              :disabled="locked || busy || dirty || !taskAvailable(record)"
              @click="emit('task', record.id)"
            >
              创建任务
            </button>
          </div>
        </template>
      </InfoCard>
      <p
        v-if="needsTemplate"
        role="status"
      >
        此动作含页面控件，请先新建模板，选择此动作并保存模板草稿，再返回编辑。
        也可从原模板另存，系统会自动复制主动作及其依赖。
      </p>
      <p v-if="flow?.kind === 'sub_action' && linked.length && controls && !Object.keys(controls).length">
        引用方没有共同可定位的控件。需要操作页面时，请将定位步骤放在对应的主动作中。
      </p>
      <p
        v-if="busy"
        role="status"
      >
        {{ saving ? "正在自动保存个人草稿…" : "正在处理…" }}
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
        {{ template?.purpose === "customer_followup" && template.mainAction
          ? "上次交付失败，创建任务时将重新核对主动作。"
          : "已发布内容交付失败，暂时不可用于任务。" }}
      </p>
      <p v-if="preset && record && !template">
        <strong v-if="presetPurpose(record)">{{ presetPurpose(record) }}。</strong>
        <span v-if="systemOnly">此{{ single }}仅供系统调用，不能共享、复制或用作任务入口。</span>
        <button
          v-if="searchClick"
          type="button"
          :disabled="!actionEditor"
          @click="actionEditor?.select('click_result')"
        >
          定位搜索结果点击步骤
        </button>
      </p>
      <p v-else-if="systemOnly && !template">
        此{{ single }}仅供绑定或退出企微时使用，不能由其他动作调用。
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
      :can-choose-purpose="!record"
      :components="catalog.result.value?.components ?? []"
      :operations="catalog.result.value?.operations??[]"
      :loading="catalog.busy.value"
      :failed="!!catalog.failure.value"
      :read-only="!editable || locked"
      :can-open="!!record && !locked"
      :actions="bindings.mainActions"
      :occupied="bindings.occupied"
      :template-id="record?.id"
      @reload="refreshCatalog"
      @update:model-value="draft=$event"
      @create="createAction"
      @open="openAction"
    />
    <template v-if="flow">
      <div
        v-if="ops.failure.value || ops.busy.value"
        class="work-summary asset-panel"
      >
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
        :preset="!!preset"
        :operations="actionOperations"
        :controls="controls"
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
        dialog === 'restore'
          ? '恢复系统默认？'
          : dialog === 'share'
            ? '共享' + single
            : dialog === 'fork'
              ? actionSource ? '新建动作' : '另存为我的' + single
              : dialog === 'leave'
                ? '放弃未保存的更改？'
                : resign
                  ? '重新签名'
                  : preset
                    ? '确认发布个人配置'
                    : '确认发布' + single
      "
      @update:visible="close"
    >
      <div class="asset-panel">
        <template v-if="dialog === 'leave'">
          <p v-if="preset">
            {{ note || "个人草稿未能保存。" }}
          </p>
          <p>离开后当前修改会丢失，已保存的草稿不受影响。</p>
        </template>
        <p v-if="dialog === 'restore'">
          {{
            preset?.customized
              ? "将系统默认配置写入我的草稿，覆盖当前修改。确认发布后才会替换正在使用的个人配置。"
              : "放弃当前修改并删除我的草稿。系统默认配置继续生效，无需发布。"
          }}
        </p>
        <template v-if="dialog === 'publish'">
          <p v-if="resign">
            重新签名并交付「{{ draft.name }}」已发布的内容。
          </p>
          <template v-else-if="preset">
            <p>
              {{ preset.restoring ? "恢复系统默认" : "发布个人草稿" }}「{{
                draft.name
              }}」。仅影响本人后续操作，已开始的执行项不受影响。
            </p>
            <template v-if="preset.impacts.length">
              <strong>同时更新以下本人预置流程</strong>
              <RecordList compact>
                <RecordItem
                  v-for="impact in preset.impacts"
                  :key="impact.id"
                >
                  {{ assetNames[impact.kind] }} · {{ impact.name }}
                </RecordItem>
              </RecordList>
            </template>
          </template>
          <p v-else>
            发布「{{ draft.name }}」的草稿。尚未开始的执行项使用最新发布的内容。
          </p>
          <p v-if="template?.purpose==='customer_followup'">
            {{ template.mainAction ? "本人可填写，也可由 Celt 自动填写示例内容并提交，不读取聊天记录。" : "仅本人填写。" }}
            收到正式提交回执后进入下一位。
          </p>
          <p v-if="template?.mainAction">
            主动作 {{ templateAction?.definition.name ?? "已由模板关联" }}，{{ template.components.length }}
            个组件。{{ template.purpose === "customer_followup" ? "" : systemOnly ? "首次绑定与重新核验使用同一页面。" : "确认正文交接后完成当前项。" }}
          </p>
          <p v-if="actionDependencies.length">
            引用 {{ actionDependencies.join("、") }}
          </p>
          <p v-if="!preset">
            {{
              record?.sharedUserIds.length
                ? "已共享的 " +
                  record.sharedUserIds.length +
                  " 人可以使用并复制已发布内容。"
                : "仅自己可用。"
            }}<template v-if="template?.purpose!=='customer_followup'">
              系统将检查依赖，任务所需的签名交付由平台处理。
            </template>
          </p>
        </template>
        <template v-else-if="dialog === 'share'">
          <p>
            共享「{{ formal?.name }}」后，对方可使用并复制最新发布的内容，已复制的副本不会随撤回消失。取消勾选即可撤回。
          </p>
          <RecordList aria-label="可共享成员">
            <RecordItem
              v-for="user in people.result.value?.items.filter(
                (u) => u.userId !== record?.ownerUserId,
              )"
              :key="user.userId"
            >
              <label><input
                       v-model="shared"
                       :disabled="busy"
                       type="checkbox"
                       :value="user.userId"
                     >
                {{ user.loginName }} · {{ user.userId }}</label>
            </RecordItem>
          </RecordList>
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
          <p v-if="actionSource">
            以「{{ actionSource.name }}」为基础新建个人动作草稿，创建后关联到当前模板。
          </p>
          <p v-else>
            从「{{ formal?.name }}」复制最新发布的内容，个人草稿和原共享名单不会复制。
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
                actionSource ? "动作" : single
              }}保存为私有草稿，依赖复制为独立的个人资产。
            </p>
            <RecordList
              ordered
              compact
            >
              <RecordItem
                v-for="item in preview.items"
                :key="item.id"
              >
                {{ assetNames[item.kind] }} · {{ item.name }}
                → {{ item.newName }}
              </RecordItem>
            </RecordList>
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
          v-else-if="dialog === 'restore'"
          class="primary"
          :disabled="busy"
          @click="restoreDefault"
        >
          {{ preset?.customized ? "保存默认草稿" : "删除草稿" }}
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
          {{ preview ? (actionSource ? "创建并关联" : "确认完整复制") : "预览复制范围" }}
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
.asset-resource {
  padding: 0;
  margin: 0;
  border: 0;
  min-inline-size: 0;
}
</style>
