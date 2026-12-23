<script setup lang="ts">
import {
  computed,
  onMounted,
  onBeforeUnmount,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import Dialog from "primevue/dialog";
import PageNavigation from "../../ui/PageNavigation.vue";
import ActionReadiness from "./ActionReadiness.vue";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { useWorkDirectory } from "./work-directory";
import BuiltinResourceView from "./BuiltinResourceView.vue";
import { useMemberMove, adaptation, moveDependencies } from "./work-move";
import { pluginCatalogPath, sectionPath, sections, type Section } from "./plugin-route";
import BuiltinOverview from "./BuiltinOverview.vue";
import { isReferencePiece, initialPins, releaseMembers, inspectBuiltins, systemEntries } from "./action-entries";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import type { WorkApi } from "../../api/work-plugins";
import type { FixedTaskApi } from "../../api/mud";
import { outline } from "./flow-branches";
import {
  availableResources,
  readPinnedResources,
  readPinnedFragments,
  fragmentRefs,
} from "./pinned-resources";
import { useWorkPlugin } from "./work-plugin";
import type { Action, Resource, Release, Flow, Detail } from "./action-flow";
import PluginActionEditor from "./PluginActionEditor.vue";
import WorkResourceEditor from "./WorkResourceEditor.vue";
import PluginManagement from "./PluginManagement.vue";
import WorkTimeline from "./WorkTimeline.vue";
import FlowSample from "./FlowSample.vue";
import LatestExecution from "./LatestExecution.vue";
import WorkExecutions from "./WorkExecutions.vue";
import "./plugin-authoring.css";
import "./work-plugins.css";
const props = defineProps<{
  workspaceId: string;
  pluginId: string;
  section?: Section;
  member?: string;
  parentAction?: string;
  session: ReturnType<typeof createSessionController>;
  api: WorkApi;
  getTask?: FixedTaskApi["getFixedTask"];
  listTasks?: FixedTaskApi["listFixedTasks"];
}>();
const emit = defineEmits<{
  back: [];
  fragment: [id: string];
  replace: [path: string];
  open: [event: globalThis.MouseEvent, path: string];
}>();
const { session, workspaceId, pluginId, api } = props;
const {
  result,
  notice,
  validation,
  unknown,
  submitting,
  busy,
  failure,
  refresh,
  submit,
  reconcile,
} = useWorkPlugin(session, api, workspaceId, pluginId);
function audience(detail:Detail){
 const owner=detail.ownerUserId?"用户 "+detail.ownerUserId:"工作空间 "+detail.ownerWorkspaceId;
 return owner+" 所有 · "+(detail.grants?.map(grant=>"userId" in grant?"用户 "+grant.userId:"工作空间 "+grant.workspaceId+(grant.includeDescendants?" 及下级":" 本级")).join("、")||"仅所有者可用");
}
function entryResources(action:Action,detail:Detail){
 return moveDependencies(action.definition,detail.resources,[]).map(pin=>pin.name).join("、");
}
const editable = computed(()=>result.value?.canManage === true && result.value.source !== "external");
const history = useWorkspaceRead<Awaited<ReturnType<WorkApi["history"]>>>(
  session,
  workspaceId,
);
const operations = useWorkspaceRead<Awaited<ReturnType<WorkApi["operations"]>>>(
  session,
  workspaceId,
);
const live = useWorkspaceRead<Detail>(session, workspaceId);
const latest = useWorkspaceRead<Awaited<ReturnType<WorkApi["members"]>>>(
  session,
  workspaceId,
);
const execution = computed(
  () =>
    latest.result.value?.items.find((item) => item.id === selected.value?.id)
      ?.latestExecution,
);
function loadLatest() {
  const item = selected.value;
  const name =
    live.result.value?.actions.find((a) => a.id === item?.id)?.definition
      .name ?? item?.definition.name;
  if (!item?.version || !flow.value || !name) return;
  latest.clear();
  return latest.read((token, signal) =>
    api.members(
      token,
      { workspaceId, pluginId, kind: "action", search: name },
      signal,
    ),
  );
}
watch(live.result, (value) => {
  if (value) void loadLatest();
});
const preview = useWorkspaceRead<Action | Resource>(session, workspaceId);
type Member = Action | Resource;
const selected = shallowRef<Member>();
const area = props.section === "resources" ? "resources" : "actions";
const directory = useWorkDirectory(session, workspaceId, api, !!props.member);
const missing = ref(false);
const baseline = ref("");
const builtinResource = computed(() =>
  selected.value && "builtinSource" in selected.value
    ? selected.value.builtinSource
    : undefined,
);
const builtin = computed(() => flow.value?.builtin);
const piece = computed(() => !!(flow.value && selected.value && result.value && isReferencePiece(result.value, selected.value.id)));
const firstPiece = computed(() => piece.value && result.value?.publishedVersion === null);
const source = computed(() =>
  builtin.value ? (selected.value as Action | undefined)?.baseline : undefined,
);
const entryInfo = computed(() =>
  builtin.value ? systemEntries[builtin.value] : undefined,
);
const flow = ref<Flow>(),
  resource = ref<Resource["definition"]>();
const actionEditor = useTemplateRef("actionEditor"),
  resourceEditor =
    useTemplateRef<InstanceType<typeof WorkResourceEditor>>("resourceEditor");
const draft = computed(() => flow.value ?? resource.value);
const dirty = computed<boolean>(
  () =>
    !!draft.value &&
    (moveChanged.value ||
      JSON.stringify(draft.value) !== baseline.value ||
      !!resourceEditor.value?.pending),
);
const userVersion=computed(()=> (selected.value as Action|undefined)?.userVersion);
const separateAction=computed(()=>!!flow.value && !selected.value?.move && !result.value?.resources.some(r=>r.pendingFor===selected.value?.id) &&
  !(pluginId==="default" && result.value?.publishedVersion===null));
const status = computed(() =>
  dirty.value
    ? "修改未保存"
    : selected.value?.hasDraft
      ? "草稿已保存"
      : userVersion.value ? "待工作插件发版"
      : initialAction.value || firstPiece.value
        ? "参考定义"
        : selected.value?.version
          ? "已发布"
          : "尚未保存",
);
const initialAction = computed(
  () =>
    !!builtin.value &&
    (source.value?.template ||
      (builtin.value === "exit_preview" && selected.value?.version === null)) &&
    !selected.value?.hasDraft &&
    flow.value?.kind === "action",
);
const canSave = computed(() => dirty.value || initialAction.value);
const locked = computed(() => submitting.value || unknown.value);
const timeline = ref(false);
const sampleOpen = ref(false);
const confirming = ref<
  "discard" | "restore" | "publishAction" | "publish" | "leave" | "refresh"
>();
const from = shallowRef<Release>();
const records = shallowRef<Action>();
const editorKey = ref(0);
const rows = computed(() => result.value?.[area] ?? []);
const resourcePicker = ref(false);
const olderResources = shallowRef<Resource[]>([]);
const pins = useWorkspaceRead<Resource[]>(session, workspaceId);
const pinnedActions = useWorkspaceRead<Action[]>(session, workspaceId);
const publishedActions = computed(
  () =>
    result.value?.id === "default" && result.value.publishedVersion === null ? initialPins(result.value) :
    live.result.value?.actions ??
    result.value?.actions.filter((a) => !a.hasDraft) ??
    [],
);
const callers = computed(() =>
  Array.from(
    new Set(
      [...publishedActions.value, ...(result.value?.actions ?? [])]
        .filter((a) =>
          fragmentRefs(a.definition).some(
            (r) => r.action_id === selected.value?.id,
          ),
        )
        .map((a) => a.definition.name),
    ),
  ),
);
const fragments = computed(() => {
  const all = [
    ...publishedActions.value,
    ...(pinnedActions.result.value ?? []),
  ];
  const selectedId = selected.value?.id;
  function cycles(a: Action, seen: Set<string>): boolean {
    if (a.id === selectedId || seen.has(a.id)) return true;
    const next = new Set([...seen, a.id]);
    return fragmentRefs(a.definition).some((r) => {
      if (r.action_id === selectedId) return true;
      const target = all.find(
        (candidate) =>
          candidate.id === r.action_id && candidate.version === r.version,
      );
      return !!target && cycles(target, next);
    });
  }
  return all.filter(
    (a) => a.definition.kind === "sub_action" && !cycles(a, new Set()),
  );
});
const currentResources = computed(() =>
  availableResources(
    result.value?.resources ?? [],
    live.result.value?.resources,
    flow.value ? selected.value?.id : undefined,
  ),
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
const {
  owner,
  choices,
  change,
  move,
  moving,
  target,
  pins: fixed,
  changed: moveChanged,
  blocked,
  stale,
  loadTarget,
  reset: resetMove,
} = useMemberMove(
  session,
  workspaceId,
  api,
  pluginId,
  flow,
  resources,
  selected,
);
const referenceBlock = computed(
  () =>
    moving.value &&
    resource.value &&
    selected.value?.version &&
    (!live.result.value ||
      references(selected.value.id, live.result.value.actions).length > 0),
);
const fragmentBlock = computed(
  () =>
    moving.value &&
    !!flow.value &&
    (callers.value.length || fragmentRefs(flow.value).length),
);
const unavailable = computed(
  () =>
    !!fragmentBlock.value ||
    blocked.value ||
    !!referenceBlock.value ||
    !!(
      flow.value &&
      (!operations.result.value ||
        operations.busy.value ||
        pins.busy.value ||
        pinnedActions.busy.value ||
        live.busy.value)
    ),
);
function loadPins() {
  pins.clear();
  pinnedActions.clear();
  const item = selected.value;
  if (!item || !("steps" in item.definition) || live.busy.value) return;
  const definition = item.definition;
  if (fragmentRefs(definition).length)
    void pinnedActions.read((token, signal) =>
      readPinnedFragments(
        api,
        workspaceId,
        pluginId,
        definition,
        publishedActions.value,
        token,
        signal,
      ),
    );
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
  if ("builtinSource" in choice && choice.builtinSource) return;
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
      outline(action.definition).some(
        ({ step: s }) =>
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
  operations.clear();
  return operations.read((token, signal) =>
    api.operations(token, workspaceId, signal),
  );
}
const overviewPath = pluginCatalogPath(workspaceId) + "/default";
const initial = computed(() =>
  pluginId === "default" && editable.value && !props.member && result.value?.publishedVersion === null,
);
const inspection = computed(() => initial.value && result.value && operations.result.value
  ? inspectBuiltins(result.value, operations.result.value.items) : undefined);
const canRelease = computed(() => !!inspection.value && !inspection.value.issue &&
  !operations.busy.value && !locked.value && !busy.value);
watch(initial, first => { if (first) void loadOperations(); });
function recheck() {
  if ((flow.value || initial.value) && result.value && !submitting.value && !unknown.value)
    void loadOperations();
}
onMounted(() => globalThis.window.addEventListener("focus", recheck));
onBeforeUnmount(() => globalThis.window.removeEventListener("focus", recheck));
async function load() {
  operations.clear();
  await refresh();
  if (!result.value) return;
  const member = props.member;
  if (!member) return;
  const item = rows.value.find((row) => row.id === member);
  missing.value =
    !!(item && "content" in item.definition && (item as Resource).pendingFor) ||
    (!item && (!member.startsWith("new") || !editable.value));
  if (missing.value) return;
  if (!item || !("builtinSource" in item) || !item.builtinSource)
    void loadPublished();
  edit(item, member === "new-image" ? "image" : "region");
}
onMounted(load);
function leave() {
  sampleOpen.value = false;
  latest.clear();
  resourcePicker.value = false;
  olderResources.value = [];
  pins.clear();
  pinnedActions.clear();
  selected.value = undefined;
  resetMove();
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
      pinnedActions.clear();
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
  if (area === "actions") {
    flow.value =
      def && "steps" in def
        ? def
        : {
            name: "",
            environment: "wecom",
            kind: "action",
            inputs: {},
            outputs: {},
            steps: [],
          };
    void loadOperations();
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
  baseline.value = JSON.stringify(draft.value);
  resetMove();
  editorKey.value++;
}

// A member's version sequence spans plugin boundaries. Follow one page per request.
const historyOwners = new Map<Release, string>();
const origin = ref<{ id: string; cursor: string }>();
async function loadHistory() {
  const prev = history.result.value;
  const member = resourcePicker.value ? undefined : selected.value;
  const id = origin.value?.id ?? pluginId;
  const cursor = prev?.nextCursor ?? origin.value?.cursor;
  await history.read(async (token, signal) => {
    const page = await api.history(token, workspaceId, id, signal, cursor);
    if (signal.aborted) throw new Error();
    let items = page.items;
    if (member) {
      const kind = "steps" in member.definition ? "action" : "resource";
      const ownRelease = (item: Release) =>
        item.kind === kind && item.id === member.id && !item.targetPluginId;
      // Resource history needs adjacent snapshots, even on unrelated releases.
      if (kind === "action") items = items.filter(ownRelease);
      const migration = items.find(
        (item) => ownRelease(item) && item.sourcePluginId && item.sourceVersion,
      );
      if (migration) {
        origin.value = {
          id: migration.sourcePluginId!,
          cursor: String(migration.sourceVersion),
        };
        items = items.slice(0, items.indexOf(migration) + 1);
        page.nextCursor = null;
      } else if (!page.nextCursor) {
        origin.value = undefined;
        if (
          source.value &&
          ![...(prev?.items ?? []), ...items].some(
            (item) => item.memberVersion === 2,
          )
        ) {
          const initial = await api.detail(token, workspaceId, id, signal, 5);
          const base = initial.actions.find(
            (a) => a.id === member.id && a.definition.builtin === builtin.value,
          );
          if (base?.version && initial.versionLabel)
            items.push({
              id: base.id,
              version: 5,
              memberVersion: base.version,
              versionLabel: initial.versionLabel,
              kind: "action",
              name: base.definition.name,
              modifiedAt: base.modifiedAt,
              publishedAt: base.modifiedAt,
            });
        }
      }
    }
    for (const item of items) historyOwners.set(item, id);
    return {
      nextCursor: page.nextCursor,
      items: [...(prev?.items ?? []), ...items],
    };
  }, !!prev);
}
function showTimeline(picker = false) {
  origin.value = undefined;
  historyOwners.clear();
  resourcePicker.value = picker;
  timeline.value = true;
  preview.clear();
  history.clear();
  void loadHistory();
}
function showVersion(item: Release & { snapshot?: Release }) {
  return preview.read(async (token, signal) => {
    const detail = await api.detail(
      token,
      workspaceId,
      item.targetPluginId ??
        historyOwners.get(item.snapshot ?? item) ??
        pluginId,
      signal,
      item.targetVersion ?? item.version,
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
    if (response.pluginId && response.pluginId !== pluginId) {
      leave();
      emit(
        "replace",
        sectionPath(workspaceId, area, response.pluginId, response.id),
      );
      return;
    }
    if (props.member !== response.id)
      emit("replace", sectionPath(workspaceId, area, pluginId, response.id));
    selected.value = response;
    if (flow.value && "steps" in response.definition)
      flow.value = globalThis.structuredClone(response.definition);
    else if ("content" in response.definition)
      resource.value = globalThis.structuredClone(response.definition);
    baseline.value = JSON.stringify(draft.value);
    resetMove();
  } else {
    if ("targetPluginId" in response && response.targetPluginId) {
      leave();
      emit(
        "replace",
        sectionPath(workspaceId, area, response.targetPluginId, response.id),
      );
      return;
    }
    const id = "actions" in response ? selected.value?.id : response.id;
    const item = rows.value.find((r) => r.id === id);
    if (item) edit(item);
    else {
      leave();
      emit("back");
      return;
    }
    if ("actions" in response)
      notice.value = item?.hasDraft
        ? "历史版本已还原到草稿。重新发布后生效。"
        : "已丢弃草稿。";
    void loadPublished();
  }
}
async function completeFromPending() {
  const response = await reconcile();
  if (props.member) await complete(response);
}
async function confirm() {
  const cmd = confirming.value;
  confirming.value = undefined;
  if (!cmd) return;
  if (cmd === "publish" && !props.member) {
    if (!canRelease.value) {
      notice.value = "请重新核对内置动作、操作和资源后再发布。";
      return;
    }
    await submit("publish");
    return;
  }
  if (
    (cmd === "publish" || cmd === "publishAction") &&
    (unavailable.value || dirty.value || actionEditor.value?.focusIssue())
  ) {
    notice.value = "请重新核对操作、资源与发布版本。";
    return;
  }
  if (cmd === "refresh") {
    leave();
    await load();
    return;
  }
  if (cmd === "leave") {
    finishLeave();
    return;
  }
  if (cmd === "discard" && !selected.value?.hasDraft) {
    if (selected.value) edit(selected.value);
    timeline.value = false;
    return;
  }
  timeline.value = false;
  await complete(
    await submit(cmd, selected.value, undefined, from.value?.memberVersion, undefined, target.result.value?.accessRevision),
  );
}
async function save(leaveAfter = false) {
  if (
    builtinResource.value ||
    !draft.value ||
    locked.value ||
    !canSave.value ||
    unavailable.value
  )
    return;
  if (flow.value && !flow.value.name.trim()) {
    notice.value = "请填写动作名称。";
    globalThis.document
      .querySelector<globalThis.HTMLInputElement>(".action-title input")
      ?.focus();
    return;
  }
  if (
    flow.value &&
    (!actionEditor.value || actionEditor.value.focusIssue(false))
  ) {
    notice.value = "请先修正标记的步骤或字段。";
    return;
  }
  if (resource.value && !resourceEditor.value?.verify()) return;
  const saved = await submit(
    flow.value ? "saveAction" : "saveResource",
    selected.value,
    draft.value,
    undefined,
    move.value,
  );
  if (saved && leaveAfter) finishLeave();
  else await complete(saved);
  return saved;
}
async function openFragment(id: string) {
  if (locked.value || moving.value || !flow.value || busy.value) return;
  const identity = session.state.session;
  const original = selected.value;
  const editor = actionEditor.value;
  const exists = () => flow.value && fragmentRefs(flow.value).some(ref => ref.action_id === id) &&
    result.value?.actions.some(item => item.id === id && item.definition.kind === "sub_action");
  if (!exists()) {
    notice.value = "当前插件中找不到该子动作，请重新读取后核对。";
    return;
  }
  if (dirty.value) {
    const saved = await save();
    if (!saved || !("definition" in saved) || !saved.hasDraft ||
        (original && saved.id !== original.id) || saved.id !== selected.value?.id ||
        (saved.pluginId && saved.pluginId !== pluginId)) return;
  }
  if (identity !== session.state.session || !editor || editor !== actionEditor.value ||
      !exists() || dirty.value || locked.value) return;
  emit("fragment", id);
}
let resume: (() => void) | undefined;
function guard(proceed: () => void) {
  if (locked.value) return true;
  if (!dirty.value) return false;
  resume = proceed;
  confirming.value = "leave";
  return true;
}
function finishLeave() {
  const next = resume;
  resume = undefined;
  leave();
  next?.();
}
async function saveAndLeave() {
  confirming.value = undefined;
  await save(true);
}
function back() {
  if (!guard(() => emit("back"))) emit("back");
}
function unload(event: globalThis.BeforeUnloadEvent) {
  if (dirty.value || locked.value) {
    event.preventDefault();
    event.returnValue = true;
  }
}
onMounted(() => globalThis.window.addEventListener("beforeunload", unload));
onBeforeUnmount(() =>
  globalThis.window.removeEventListener("beforeunload", unload),
);
defineExpose({ guard });
</script>
<template>
  <PageNavigation
    :label="parentAction ? '返回上级动作' : section ? '返回' + sections[section] : '返回工作插件'"
    :disabled="locked"
    @back="back"
  />
  <div :class="{ 'work-summary': draft }">
    <PageHeader
      :title="
        draft?.name || (draft ? (flow ? '新建动作' : '新建资源') : pluginId)
      "
      :description="draft ? undefined : (result?.versionLabel ?? '从未发布')"
    >
      <template
        v-if="flow && editable"
        #title
      >
        <label class="action-title">
          <span class="accessible-heading">动作名称</span>
          <input
            v-model="flow.name"
            aria-label="动作名称"
            form="work-definition"
            required
            maxlength="128"
            pattern=".*\S.*"
            placeholder="输入动作名称"
            :disabled="locked"
            @change="flow.name = flow.name.trim()"
          >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
          >
            <path d="m15 5 4 4M4 20l4-1L21 6l-3-3L5 16Z" />
          </svg>
        </label>
      </template>
      <template
        v-if="result"
        #actions
      >
        <button
          v-if="!builtinResource && (!draft || selected?.version)"
          :disabled="locked"
          @click="showTimeline()"
        >
          {{ draft ? "版本时间线" : "版本历史" }}
        </button>
        <template v-if="draft && editable && !builtinResource">
          <button
            v-if="selected?.hasDraft && !selected.version"
            :disabled="locked"
            @click="confirming = 'discard'"
          >
            删除草稿
          </button>
          <button
            form="work-definition"
            :class="{ primary: dirty || !selected?.hasDraft }"
            type="submit"
            :disabled="locked || !canSave || unavailable"
          >
            保存草稿
          </button>
          <button
            v-if="!userVersion || selected?.hasDraft"
            :class="{ primary: !dirty && selected?.hasDraft }"
            :disabled="locked || dirty || !selected?.hasDraft || unavailable"
            @click="!actionEditor?.focusIssue() && (confirming = separateAction ? 'publishAction' : 'publish')"
          >
            {{ separateAction ? "发布动作" : "发布" }}
          </button>
          <button
            v-else
            class="primary"
            :disabled="locked || dirty || unavailable"
            @click="confirming='publish'"
          >
            发布工作插件
          </button>
        </template>
      </template>
    </PageHeader>
    <div
      v-if="draft && result"
      class="flow-bar work-metadata"
    >
      <label
        v-if="editable && !builtin && !firstPiece && !builtinResource"
        class="owner-field"
      >所属插件
        <select
          v-model="owner"
          :disabled="locked"
          @change="change"
        >
          <option :value="pluginId">{{ pluginId }}</option>
          <option
            v-for="plugin in directory.plugins.value.filter(
              (p) => p.canManage && p.source !== 'external' && p.id !== pluginId,
            )"
            :key="plugin.id"
          >
            {{ plugin.id }}
          </option>
        </select>
      </label>
      <small v-else>{{
        builtin ? "所属插件 default · 内置主动作" : firstPiece ? "所属插件 default · 随首发整包生效" : "所属插件 " + pluginId
      }}</small>
      <label v-if="flow?.kind && !builtin">工作环境
        <select
          v-model="flow.environment"
          :disabled="!editable || locked"
        >
          <option value="windows">Windows 通用</option>
          <option value="wecom">企业微信</option>
        </select>
        <small v-if="flow.environment === 'windows'">会话查询可独立运行。操作桌面时，第一步选择已授权前台窗口。</small>
      </label>
      <span
        v-else-if="flow"
        class="muted"
      >工作环境 · 企业微信</span>
      <div v-if="flow?.kind && !builtin">
        <label class="flow-check"><input
          v-model="flow.kind"
          type="checkbox"
          role="switch"
          true-value="sub_action"
          false-value="action"
          :disabled="!editable || locked || piece"
        >仅作为子动作</label>
        <small>{{
          flow.kind === "sub_action"
            ? "只能被其他动作引用，不可独立调度"
            : "主动作可由任务直接调用"
        }}</small>
        <small v-if="callers.length">可见调用方 ·
          {{ callers.join("、") }}。切换类型不会修改已固定的版本。</small>
      </div>
      <button
        v-if="
          !builtin &&
            !builtinResource &&
            (directory.result.value?.nextCursor || directory.failure.value)
        "
        :disabled="directory.busy.value"
        @click="directory.loadMore"
      >
        加载更多插件
      </button>
      <div
        v-if="flow"
        class="actions"
      >
        <button
          v-if="editable"
          :disabled="locked"
          @click="showTimeline(true)"
        >
          历史资源
        </button>
        <button
          :disabled="locked || operations.busy.value"
          @click="loadOperations"
        >
          刷新可用操作
        </button>
        <button
          v-if="operations.result.value"
          @click="sampleOpen = true"
        >
          样例演算
        </button>
      </div>
    </div>
    <p
      v-if="fragmentBlock"
      role="alert"
    >
      子动作与调用方须在同一插件。请先调整引用，或保留当前所属插件。{{
        callers.join("、")
      }}
    </p>
    <details
      v-if="flow?.kind"
      class="work-stack"
    >
      <summary>动作说明、分类与标签</summary>
      <fieldset
        class="flow-column"
        :disabled="!editable || locked"
      >
        <label>动作说明<input
          v-model.trim="flow.description"
          maxlength="512"
          @change="!flow.description && delete flow.description"
        ></label>
        <label>分类<input
          v-model.trim="flow.category"
          maxlength="128"
          @change="!flow.category && delete flow.category"
        ></label>
        <label>标签（逗号分隔，最多 16 项）<input
          :value="flow.tags?.join('、')"
          @change="
            (event) => {
              const tags = (event.target as HTMLInputElement).value
                .split(/[,，、]/)
                .map((t) => t.trim())
                .filter(Boolean);
              if (tags.length) flow!.tags = tags;
              else delete flow!.tags;
            }
          "
        ></label>
      </fieldset>
    </details>
    <div
      v-if="entryInfo"
      role="status"
    >
      <strong>{{ entryInfo.purpose }}</strong>
      <span>（新版参考整包需 Celt 0.3.44 或以上，其他版本以签名清单为准）</span>
      {{ entryInfo.scope }}
      <small v-if="editable && !result?.publishedVersion">
        可以保存个人修改，或直接采用参考定义。
        <a
          :href="overviewPath"
          @click="emit('open', $event, overviewPath)"
        >前往整包发布</a>
      </small>
    </div>
    <div
      v-if="draft && result"
      class="flow-bar"
    >
      <div class="actions">
        <StatusText
          :label="status"
          :tone="
            dirty || initialAction
              ? 'warning'
              : selected
                ? 'success'
                : 'neutral'
          "
        />
        <small>{{
                 source?.template
                   ? "内置 " +
                     source.branches.map((b) => "v" + b.version).join(" / ")
                   : selected?.version
                     ? "包内版本 v" + selected.version
                     : "尚未打包"
               }}
          <template v-if="userVersion"> · 用户 v{{ userVersion }} 待打包</template>
          · 工作插件 {{ result.versionLabel ?? pluginId }}</small>
      </div>
      <div
        v-if="flow && selected?.version"
        class="actions"
      >
        <ActionReadiness
          v-if="result.canManage && result.publishedVersion && flow.kind === 'action'"
          :key="[workspaceId, pluginId, result.publishedVersion, selected.id, selected.version].join('/')"
          :builtin="builtin"
          :session="session"
          :api="api"
          :plugin-id="pluginId"
          :plugin-version="result.publishedVersion"
          :action-id="selected.id"
          :action-version="selected.version"
          :workspace-id="workspaceId"
        />
        <small>最近执行</small>
        <LatestExecution
          :workspace-id="workspaceId"
          :execution="execution"
        />
        <button
          v-if="listTasks && execution?.status !== 'forbidden'"
          class="text-action"
          @click="
            records = selected as Action;
            loadLatest();
          "
        >
          执行记录
        </button>
      </div>
    </div>
  </div>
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
      <ul v-if="!member && validation.length">
        <li
          v-for="(issue, index) in validation"
          :key="index"
        >
          {{ issue.stepId ? "步骤 " + issue.stepId + " · " : "" }}请核对字段 {{ issue.field }}
        </li>
      </ul>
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
    <BuiltinOverview
      v-if="!member && result && editable && pluginId === 'default'"
      :plugin="result"
      :workspace-id="workspaceId"
      :api="api"
      :session="session"
      :can-release="canRelease"
      :inspection="inspection"
      :loading="operations.busy.value"
      :locked="locked"
      @refresh="load"
      @publish="confirming = 'publish'"
      @upgrade="submit('upgrade')"
      @open="(event, path) => emit('open', event, path)"
    />
    <PluginManagement
      v-if="!draft && result?.canManage && result.source && result.ownerWorkspaceId"
      :key="[result.id, result.publishedVersion].join('/')"
      :plugin="result"
      :workspace-id="workspaceId"
      :api="api"
      :session="session"
      @refresh="refresh"
    />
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
      <p
        v-if="missing"
        role="alert"
      >
        此项已移动、已删除或无权访问，请返回列表重新查找。
      </p>
      <div
        v-else-if="!draft"
        class="actions"
      >
        <a
          v-for="key in ['actions', 'resources'] as const"
          :key="key"
          class="action-link"
          :href="sectionPath(workspaceId, key, pluginId)"
          @click="emit('open', $event, sectionPath(workspaceId, key, pluginId))"
        >{{ sections[key] }} ·
          {{ key === "actions" ? result.actionCount : result.resourceCount }}</a>
      </div>
      <template v-else>
        <details
          v-if="source"
          class="work-origin"
        >
          <summary>查看初始版本与来源</summary>
          <small>default v{{ source.pluginVersion }} ·
            初始定义。当前加载版本以终端最新报告为准。</small>
          <p
            v-for="branch in source.branches"
            :key="branch.file"
          >
            v{{ branch.version }} · {{ branch.file
            }}<small>摘要 {{ branch.digest }}</small>
          </p>
          <small>内置清单摘要 {{ source.manifestDigest }}</small>
        </details>
        <section
          v-if="moving"
          class="panel notice work-stack"
          aria-label="更改所属插件"
        >
          <h2>{{ pluginId }} → {{ owner }}</h2>
          <p
            v-if="target.busy.value"
            role="status"
          >
            正在核对目标版本…
          </p>
          <p
            v-if="target.failure.value"
            role="alert"
          >
            无法核对目标归属或发布权。<button @click="loadTarget">
              重试读取
            </button>
          </p>
          <template v-if="target.result.value">
            <p>
              源版本 {{ result.versionLabel ?? "从未发布" }} · 目标版本
              {{ target.result.value.versionLabel ?? "从未发布" }}
            </p>
            <p>
              {{
                selected?.version
                  ? "保存只记录拟移动方向。发布后两个插件各生成一版。"
                  : "此项尚未发布，保存后直接更改草稿归属。"
              }}
            </p>
            <p
              v-if="stale"
              role="alert"
            >
              目标版本已变化，请重新核对并保存。
            </p>
            <p
              v-if="referenceBlock"
              role="alert"
            >
              源插件仍有动作引用或引用尚未核实，请先调整引用并发布。
            </p>
            <label
              v-for="pin in fixed"
              :key="pin.key"
            >{{ pin.name }} ·
              {{
                pin.definition ? adaptation(pin.definition) : "固定版本不可用"
              }}
              <select
                :disabled="locked || !pin.definition"
                :value="choices[pin.key] ?? ''"
                @change="
                  choices[pin.key] = ($event.target as HTMLSelectElement).value
                "
              >
                <option value="">复制此版（保留源资源）</option>
                <option
                  v-for="r in pin.options"
                  :key="r.id"
                  :value="r.id + '/' + r.version"
                >
                  改用 {{ r.definition.name }} · v{{ r.version }} ·
                  {{ adaptation(r.definition) }}
                </option>
              </select>
            </label>
            <p
              v-if="blocked"
              role="alert"
            >
              有依赖不可用，请重新选择资源或改为复制。
            </p>
          </template>
        </section>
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
          v-if="flow && (pins.failure.value || pinnedActions.failure.value)"
          role="alert"
        >
          固定资源或子动作版本暂时无法读取。<button @click="loadPins">
            重新核对
          </button>
        </p>
        <BuiltinResourceView
          v-if="resource && builtinResource"
          :definition="resource"
          :source="builtinResource"
          :actions="result.actions"
          :workspace-id="workspaceId"
          :plugin-id="pluginId"
          @open="(event, path) => emit('open', event, path)"
        />
        <form
          v-else
          id="work-definition"
          :novalidate="!!flow"
          @submit.prevent="save()"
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
            :disabled="
              locked ||
                (!!resource && !editable) ||
                !!(flow && operations.busy.value)
            "
          >
            <PluginActionEditor
              v-if="flow"
              :key="editorKey"
              ref="actionEditor"
              v-model="flow"
              :operations="operations.result.value?.items ?? []"
              :fragments="fragments"
              :dirty="dirty"
              :fragment-disabled="locked || moving || busy || (dirty && unavailable)"
              :fragment-message="notice"
              :read-only="!editable || locked"
              :problems="dirty ? [] : validation"
              :resources="resources"
              :step-resources="builtin ? result.resources : undefined"
              :resource-path="
                (id) => sectionPath(workspaceId, 'resources', pluginId, id)
              "
              :action-id="selected?.id"
              @fragment="openFragment"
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
          :fragments="fragments"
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
          :can-manage="editable && !builtinResource"
          :dirty="dirty"
          :more="!!history.result.value.nextCursor || !!origin"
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
        class="work-dialog work-dialog-compact"
        :draggable="false"
        :header="
          confirming === 'leave'
            ? '离开编辑器？'
            : confirming === 'publishAction' ? '发布动作用户版本？'
              : confirming === 'publish' && userVersion ? '确认工作插件发版？'
                : confirming === 'publish'
                  ? initial ? '首次发布内置动作？' : '发布草稿？'
                  : confirming === 'restore'
                    ? '还原到草稿？'
                    : confirming === 'refresh'
                      ? '重新读取？'
                      : '丢弃草稿？'
        "
        @update:visible="confirming = undefined"
      >
        <p v-if="confirming === 'publishAction'">
          将「{{ draft?.name }}」的草稿修订 {{ selected?.editRevision }} 发布为用户 v{{ (userVersion ?? selected?.version ?? 0) + 1 }}。工作插件和终端执行版本保持不变。
        </p>
        <p v-else-if="confirming === 'publish' && userVersion">
          工作插件「{{ pluginId }}」将纳入「{{ draft?.name }}」用户 v{{ userVersion }} 并签发新包。获准的终端将自动同步，已提交任务继续使用原版本。
        </p>
        <p v-else-if="confirming === 'publish'">
          <strong v-if="pluginId === 'default' && !result?.publishedVersion">首次发布将同时启用发送、准备登录、扫码后绑定、退出预览、确认退出五个动作及下列片段和资源。</strong>
          <template v-if="!initial">
            发布「{{ draft?.name }}」的草稿修订 {{ selected?.editRevision }}，生成新的工作插件版本。已提交任务继续使用原版本。
          </template>
          <template v-else>
            请核对下列版本。只纳入你已保存的内置动作草稿，其余采用参考定义。
          </template>
        </p>
        <p v-else-if="confirming === 'restore'">
          将「{{ from?.name }}」从
          {{ from?.versionLabel }}
          还原到草稿。覆盖当前动作或资源的草稿及未保存修改，重新发布后生效。
        </p>
        <p v-else-if="confirming === 'discard'">
          丢弃「{{ draft?.name }}」的草稿和未保存修改。{{
            userVersion
              ? "重新载入待打包的用户 v" + userVersion + "，已提交任务不变。"
              : selected?.version
                ? "重新载入当前发布版本，已提交任务不变。"
                : "此项尚未发布，删除后无法恢复。"
          }}
        </p>
        <p v-else-if="confirming === 'refresh'">
          重新读取会覆盖未保存的修改，已保存草稿不受影响。
        </p>
        <p v-else>
          离开后将丢弃未保存的输入。
        </p>
        <template v-if="confirming === 'publish'">
          <ul v-if="pluginId==='default' && !result.publishedVersion">
            <li
              v-for="entry in releaseMembers(result)"
              :key="entry.id"
            >
              {{ entry.definition.name }} · {{ entry.hasDraft ? "我的草稿修订 "+entry.editRevision : "仓库参考定义" }}
              <small v-if="entryResources(entry,result)">使用资源 {{ entryResources(entry,result) }}</small>
            </li>
          </ul>
          <p v-if="result.ownerWorkspaceId">
            当前插件 {{ audience(result) }}
          </p>
          <p v-if="moving && target.result.value?.ownerWorkspaceId">
            目标插件 {{ audience(target.result.value) }}。移动后按目标插件的范围共享。
          </p>
          <p v-if="entryInfo">
            请核对「{{
              entryInfo.purpose
            }}」的完整步骤。{{ entryInfo.scope }}
          </p>
          <p v-if="moving">
            从 {{ result.versionLabel ?? pluginId }} 移除，添加到
            {{
              target.result.value?.versionLabel ?? owner
            }}，两边各新增一个发布版本。
          </p>
          <p
            v-for="pin in fixed"
            :key="pin.key"
          >
            {{ pin.name }} ·
            {{
              moving
                ? choices[pin.key]
                  ? "改用 " +
                    pin.options.find(
                      (o) => o.id + "/" + o.version === choices[pin.key],
                    )?.definition.name +
                    " " +
                    choices[pin.key]
                  : "复制此版"
                : "固定引用"
            }}
          </p>
          <p v-if="resource">
            {{ adaptation(resource) }}。旧动作的固定资源不会自动更新。
          </p>
          <p>
            {{
              initial ? "内置动作整包" : entryInfo?.entry ??
                (flow?.kind === "sub_action"
                  ? "仅供动作引用"
                  : flow
                    ? "普通任务"
                    : "插件资源")
            }}
            · 确认后立即生效，获准的终端将自动同步。
          </p>
        </template>
        <p v-if="confirming === 'publish' && resource">
          可见引用 · {{ usedBy.join("、") || "暂无" }}
        </p>
        <template #footer>
          <template v-if="confirming === 'leave'">
            <button
              autofocus
              @click="confirming = undefined"
            >
              继续编辑
            </button>
            <button
              class="primary"
              :disabled="unavailable"
              @click="saveAndLeave"
            >
              保存后离开
            </button>
            <button
              class="work-destructive"
              @click="confirm"
            >
              放弃离开
            </button>
          </template>
          <template v-else>
            <button @click="confirming = undefined">
              取消
            </button><button
              :class="confirming === 'discard' ? 'work-destructive' : 'primary'"
              :disabled="confirming === 'publish' && !member && !canRelease"
              @click="confirm"
            >
              确认{{
                confirming === "publishAction" ? "发布动作" : confirming === "publish"
                  ? "发布"
                  : confirming === "restore"
                    ? "还原"
                    : confirming === "refresh"
                      ? "重新读取"
                      : "丢弃"
              }}
            </button>
          </template>
        </template>
      </Dialog>
      <Dialog
        :visible="!!records"
        modal
        class="work-dialog"
        :header="records?.definition.name + ' · 执行记录'"
        @update:visible="records = undefined"
      >
        <strong>最近实际执行</strong>
        <LatestExecution
          :workspace-id="workspaceId"
          :execution="execution"
          expanded
        />
        <WorkExecutions
          v-if="
            records &&
              listTasks &&
              (!builtin || builtin === 'send') &&
              execution?.status !== 'forbidden'
          "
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
