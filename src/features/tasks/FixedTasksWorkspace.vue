<script setup lang="ts">
import ActionTextValue from "../../ui/ActionTextValue.vue";
import { defineAsyncComponent } from "vue"
import {accepts,shapeMatches,type Value} from "../../ui/action-values"
import {flowDefaults,flowCommand,type FlowOption} from "./action-flow-task"
import ListToolbar from "../../ui/ListToolbar.vue";
import ListSearch from "../../ui/ListSearch.vue";
import CursorPagination from "../../ui/CursorPagination.vue";
import { withPaginationFocus, type ListPosition } from "../../ui/pagination-focus";
import Button from "primevue/button";
import { computed, nextTick, onMounted, onScopeDispose, ref, useTemplateRef, watch } from "vue";
import type { AccountResourceApi, FixedTaskApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import WecomName from "../contacts/WecomName.vue";
import { useWorkAccountNames } from "../contacts/work-account-names";
import { fixedTaskPath, manualSendMessage, requiresManualSend } from "./fixed-task-read";
import WecomRecipientPicker from "./WecomRecipientPicker.vue";

const StructuredValue = defineAsyncComponent(() => import("../../ui/StructuredValue.vue"))
type Options = Awaited<ReturnType<FixedTaskApi["getFixedTaskOptions"]>>;
type TaskPage = Awaited<ReturnType<FixedTaskApi["listFixedTasks"]>>;
type PublishInput = Parameters<FixedTaskApi["publishFixedTask"]>[1];
type ActionOption = NonNullable<Options["actions"]>[number];
type PendingMetadata = Pick<PublishInput, "requestId" | "type"> & {
  accountId?: string;
  targetId?: string;
  terminalId?: string;
  action?: Pick<ActionOption, "id" | "version">;
  plugin?: Pick<FlowOption,"pluginId"|"pluginVersion">;
};
type ActionInputs = Record<string, Value>;

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  returnPosition?: ListPosition;
  listTasks(...args: Parameters<FixedTaskApi["listFixedTasks"]>): Promise<TaskPage>;
  getOptions?(...args: Parameters<FixedTaskApi["getFixedTaskOptions"]>): Promise<Options>;
  publishTask?(...args: Parameters<FixedTaskApi["publishFixedTask"]>): ReturnType<FixedTaskApi["publishFixedTask"]>;
  searchRecipients?: FixedTaskApi["searchWecomRecipients"];
  getNameConfig?(...args: Parameters<AccountResourceApi["getWorkAccountNameConfig"]>): ReturnType<AccountResourceApi["getWorkAccountNameConfig"]>;
}>();
const emit = defineEmits<{ openTask: [taskId: string, cursor?: string, filters?: Omit<ListPosition, "cursor" | "itemId">] }>();
const tasks = useWorkspaceRead<TaskPage>(props.controller, props.workspaceId);
const options = useWorkspaceRead<Options>(props.controller, props.workspaceId);
const actionPage = useWorkspaceRead<Options>(props.controller, props.workspaceId);
const flowPage=useWorkspaceRead<Options>(props.controller,props.workspaceId)
const flowAccountPage=useWorkspaceRead<Options>(props.controller,props.workspaceId)
const extraFlows=ref<FlowOption[]>([])
const extraAccounts=ref<Options["accounts"]>([])
const flows=computed(()=>[...(options.result.value?.flows??[]),...extraFlows.value])
const flowGroups = computed(() => [
  { label: "工作插件 · Windows", items: flows.value.filter(item => item.environment === "windows") },
  { label: "工作插件 · 企业微信", items: flows.value.filter(item => item.environment === "wecom") },
].filter(group => group.items.length));
const flowCursor=computed(()=>(flowPage.result.value??options.result.value)?.nextFlowCursor)
const flowAccountCursor=computed(()=>(flowAccountPage.result.value??options.result.value)?.nextFlowAccountCursor)
const flowKey=(item:Pick<FlowOption,"id"|"version"|"pluginId"|"pluginVersion">)=>`flow:${item.pluginId}:${item.pluginVersion}:${item.id}:${item.version}`
const selectedType = ref("");
const flow=computed(()=>flows.value.find(item=>flowKey(item)===selectedType.value))
const flowSelected=computed(()=>selectedType.value.startsWith("flow:"))
const sending = computed(() => selectedType.value === "wecom_send");
const personalAccounts = computed(() => [...options.result.value?.flowAccounts ?? [], ...extraAccounts.value]);
const sendAvailable = computed(() => !!props.searchRecipients && !!(personalAccounts.value.length || flowAccountCursor.value));
const accounts = computed(() => flowSelected.value || sending.value ? personalAccounts.value : options.result.value?.accounts ?? []);
const recipient = ref<Awaited<ReturnType<FixedTaskApi["searchWecomRecipients"]>>["items"][number]>();
const extraActions = ref<ActionOption[]>([]);
const moreActionsCursor = computed(() =>
  (actionPage.result.value ?? options.result.value)?.nextActionCursor,
);
const cursor = ref(props.returnPosition?.cursor);
const search = ref(props.returnPosition?.search ?? "");
const accountSearch = ref(props.returnPosition?.taskAccountSearch ?? "");
const accountIdQuery = computed(() => accountSearch.value.trim());
const invalidAccountId = computed(() => Boolean(accountIdQuery.value)
  && (!/^[1-9]\d{0,18}$/.test(accountIdQuery.value)
    || BigInt(accountIdQuery.value) > 9223372036854775807n));
const status = ref<ListPosition["taskStatus"]>(props.returnPosition?.taskStatus);
const publishOpen = ref(false);
const publishTitle = useTemplateRef("publishTitle");
const publishType = useTemplateRef("publishType");
const selectedAccount = ref("");
const selectedTerminal = ref("");
const windows = computed(() => !!flow.value?.executionScope || flow.value?.environment === "windows");
const terminals = ref<{ terminalId: string; label: string }[]>([]);
const terminalCursor = ref<string>();
const terminalBusy = ref(false);
const terminalError = ref(false);
let terminalRequest: globalThis.AbortController | undefined;
async function loadTerminals() {
  if (terminalBusy.value) return;
  const { signal } = terminalRequest = new globalThis.AbortController();
  terminalBusy.value = true;
  terminalError.value = false;
  try {
    const page = await props.controller.listTerminals(terminalCursor.value, signal);
    if (!page || signal.aborted) return;
    const owned = page.items.filter(item => item.access?.state === "registered" &&
      item.access.allowedActions.length > 0 && !terminals.value.some(t => t.terminalId === item.terminalId));
    terminals.value.push(...owned.map(item => ({
      terminalId: item.terminalId, label: item.displayName ?? item.hostname,
    })));
    terminalCursor.value = page.nextCursor ?? undefined;
  } catch {
    if (!signal.aborted) terminalError.value = true;
  } finally {
    if (!signal.aborted) terminalBusy.value = false;
  }
}
watch([windows, publishOpen], ([forWindows, open]) => {
  terminalRequest?.abort();
  terminalBusy.value = false;
  terminalError.value = false;
  terminals.value = [];
  terminalCursor.value = undefined;
  if (forWindows && open) void loadTerminals();
});
onScopeDispose(() => terminalRequest?.abort());
const requestId = ref("");
const pending = ref<PublishInput>();
const pendingMetadata = ref<PendingMetadata>();
const inputValues = ref<ActionInputs>({});
const publishing = ref(false);
const reviewed = ref(false);
const publishMessage = ref("");
const refreshOffered=ref(false);
const publishedId = ref<string>();
const accountChoices = useTemplateRef("accountChoices");
const taskRows = useTemplateRef("taskRows");
const taskList = useTemplateRef("taskList");
const publishedAccountIds = computed(() => tasks.result.value?.items.flatMap((item) => item.accountId ? [item.accountId] : []) ?? []);
const optionAccountIds = computed(() => publishOpen.value && !windows.value
  ? accounts.value.map((item) => item.accountId) : []);
const names = useWorkAccountNames(
  props.controller,
  () => props.getNameConfig,
  () => {
    const accountIds = [...new Set([...optionAccountIds.value, ...publishedAccountIds.value])];
    return accountIds.length ? { pageKey: "fixed_tasks", accountIds } : undefined;
  },
  () => [accountChoices.value, taskRows.value].flatMap((section) =>
    [...(section?.querySelectorAll("ww-open-data") ?? [])]),
  undefined,
  () => JSON.stringify([optionAccountIds.value, tasks.result.value?.items.map(({ taskId }) => taskId)]),
);
let publishRequest: globalThis.AbortController | undefined;

const statusLabel = {
  queued: "排队中",
  running: "执行中",
  succeeded: "已完成",
  failed: "失败",
  needs_attention: "需要处理",
} satisfies Record<TaskPage["items"][number]["status"], string>;
const statusTone = {
  queued: "info",
  running: "info",
  succeeded: "success",
  failed: "danger",
  needs_attention: "warning",
} as const satisfies Record<TaskPage["items"][number]["status"], string>;
const waitingLabel = {
  terminal_offline: "等待终端上线",
  configuration_pending: "等待终端同步配置",
  terminal_not_ready: "等待终端具备执行条件",
  retry_wait: "准备执行时中断，等待自动重试",
};
const typeLabel = { action_flow:"工作插件动作", fixed_test_send: "固定测试发送", send_message: "发送文本消息" };
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});
const formatDate = (value: string) => dateFormat.format(new Date(value));
const actionKey = (action: Pick<ActionOption, "id" | "version">) => `action:${action.id}:${action.version}`;
const actionChoices = computed(() => [
  ...(options.result.value?.actions ?? []),
  ...extraActions.value,
]);
const action = computed(() => flow.value??actionChoices.value.find(item => actionKey(item) === selectedType.value));
const taskType = computed(() => flowSelected.value?undefined:options.result.value?.types.find(
  ({ type }) => type === (action.value ? "fixed_test_send" : selectedType.value),
));
const locked = computed(() => !!pendingMetadata.value);
const actionInputs = computed(() => Object.entries(action.value?.inputs ?? {}));
const validInputs = computed(() => actionInputs.value.every(([field, input]) => {
  const value = inputValues.value[field];
  if (value === undefined || value === "") return !input.required;
  return accepts(input,value);
}));
function defaultMessage(id: string) {
  return `maia 任务实测 #${id.slice(-6).toUpperCase()}`;
}
function initialInputs(): ActionInputs {
  if (sending.value) return { text: defaultMessage(requestId.value) };
  return flow.value ? flowDefaults(flow.value) : {};
}
watch(selectedType, () => {
  if(locked.value)return
  recipient.value = undefined;
  inputValues.value = initialInputs();
  if(!accounts.value.some(item=>item.accountId===selectedAccount.value))selectedAccount.value=accounts.value[0]?.accountId??""
}, { flush: "sync" });
watch(selectedAccount, () => {
  if (!locked.value) recipient.value = undefined;
}, { flush: "sync" });
const account = computed(() => accounts.value.find(({ accountId }) => accountId === selectedAccount.value));
const targetReady = computed(() => windows.value
  ? terminals.value.some(t => t.terminalId === selectedTerminal.value)
  : !!account.value);
const sendCommand = computed(() => {
  const text = inputValues.value.text;
  const targetId = recipient.value?.targetId;
  if (!sending.value || !sendAvailable.value || !targetId || typeof text !== "string" ||
      !text.trim() || text.length > 1000) return;
  const original = pendingMetadata.value;
  if (original && (original.targetId !== targetId || original.accountId !== selectedAccount.value)) return;
  return { type: "wecom_send" as const, accountId: selectedAccount.value, targetId, text, requestId: requestId.value };
});
const canPublish = computed(() => Boolean(targetReady.value && requestId.value && !publishing.value &&
  (sending.value ? sendCommand.value : (taskType.value || flow.value) && (!action.value || pending.value || validInputs.value))));
const previewText = computed(() => taskType.value && requestId.value
  ? `${taskType.value.text} #${requestId.value.slice(-6).toUpperCase()}`
  : "");

function load(next = cursor.value, background = false) {
  if (tasks.busy.value || invalidAccountId.value) return;
  cursor.value = next;
  const q = search.value.trim();
  return tasks.read((token, signal) => props.listTasks(token, {
    cursor: next, q: q || undefined, status: status.value, accountId: accountIdQuery.value || undefined,
  }, signal), background);
}
function turnPage(next?: string) {
  if (tasks.busy.value) return;
  cursor.value = next;
  return withPaginationFocus(() => load(), () => taskList.value);
}

function openTask(taskId: string, objectName?: string) {
  emit("openTask", taskId, cursor.value, {
    search: search.value, taskAccountSearch: accountSearch.value, taskStatus: status.value, objectName,
  });
}
watch([() => search.value.trim(), accountIdQuery, status], ([q, id], [previousQ, previousId], onCleanup) => {
  cursor.value = undefined;
  tasks.clear();
  if (q === previousQ && id === previousId) {
    void load();
    return;
  }
  const timer = globalThis.setTimeout(() => void load(), 220);
  onCleanup(() => globalThis.clearTimeout(timer));
}, { flush: "sync" });

function pendingKey() {
  const session = props.controller.state.session;
  if (session?.rootWorkspace.id !== props.workspaceId) return;
  return `sage.fixed-tasks.pending.${props.workspaceId}.${session.user.id}`;
}

function loadPending(key: string | undefined) {
  if (!key) return;
  try {
    const value: unknown = JSON.parse(globalThis.sessionStorage.getItem(key) ?? "null");
    if (value && typeof value === "object" && "requestId" in value &&
        typeof value.requestId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.requestId) &&
        "type" in value && (value.type === "fixed_test_send" || value.type === "action_flow" || value.type === "wecom_send"))
    {
      const data: PendingMetadata = { requestId: value.requestId, type: value.type };
      if (value.type === "action_flow" && "terminalId" in value && typeof value.terminalId === "string" && /^[1-9]\d{0,18}$/.test(value.terminalId))
        data.terminalId = value.terminalId;
      else if ("accountId" in value && typeof value.accountId === "string" && /^[1-9]\d{0,18}$/.test(value.accountId))
        data.accountId = value.accountId;
      else return;
      if (value.type === "wecom_send") {
        if ("targetId" in value && typeof value.targetId === "string" && /^[1-9]\d{0,18}$/.test(value.targetId))
          return { ...data, targetId: value.targetId };
        return;
      }
      if (value.type==="action_flow"){
        if(!("plugin" in value)||!value.plugin||typeof value.plugin!=="object"||!("pluginId" in value.plugin)||!("pluginVersion" in value.plugin)||typeof value.plugin.pluginId!=="string"||typeof value.plugin.pluginVersion!=="number"||!Number.isSafeInteger(value.plugin.pluginVersion))return
        data.plugin={pluginId:value.plugin.pluginId,pluginVersion:value.plugin.pluginVersion}
      }
      if (!("action" in value)) return data.type==="action_flow"?undefined:data;
      const action = value.action;
      if (action && typeof action === "object" && "id" in action && typeof action.id === "string" &&
          /^[1-9]\d{0,18}$/.test(action.id) && "version" in action &&
          typeof action.version === "number" && Number.isSafeInteger(action.version) && action.version > 0)
        return { ...data, action: { id: action.id, version: action.version } };
    }
  } catch { /* Session storage may be disabled. */ }
}

function savePending(key: string | undefined, input?: PendingMetadata) {
  if (!key) return;
  try {
    if (input) globalThis.sessionStorage.setItem(key, JSON.stringify(input));
    else globalThis.sessionStorage.removeItem(key);
  } catch { /* Preserve correlation in memory for this visit. */ }
}

async function loadMoreActions() {
  const get = props.getOptions;
  const next = moreActionsCursor.value;
  if (!get || !next || actionPage.busy.value) return;
  await actionPage.read((token, signal) => get(token, signal, true, next), true);
  if (!actionPage.failure.value) {
    const seen = new Set(actionChoices.value.map(actionKey));
    const page = actionPage.result.value;
    extraActions.value.push(...(page?.actions ?? []).filter(
      item => !seen.has(actionKey(item)),
    ));
    if (page && !page.nextActionCursor && !locked.value) {
      await nextTick();
      publishType.value?.focus();
    }
  }
}

function clearFlows(){
 flowPage.clear()
 flowAccountPage.clear()
 extraFlows.value=[]
 extraAccounts.value=[]
}
async function loadFlows(accountPage=false){
 const cursor=accountPage?flowAccountCursor.value:flowCursor.value
 const page=accountPage?flowAccountPage:flowPage
 const get=props.getOptions
 if(!get||!cursor||page.busy.value)return
 await page.read((token,signal)=>get(token,signal,true,undefined,accountPage?undefined:cursor,accountPage?cursor:undefined),true)
 if(page.failure.value==="denied"){clearFlows();options.clear();options.failure.value="denied";return}
 if(page.failure.value||!page.result.value)return
 if(accountPage)extraAccounts.value.push(...(page.result.value.flowAccounts??[]).filter(item=>!personalAccounts.value.some(a=>a.accountId===item.accountId)))
 else extraFlows.value.push(...(page.result.value.flows??[]).filter(item=>!flows.value.some(a=>flowKey(a)===flowKey(item))))
}
async function loadOptions() {
  const get = props.getOptions;
  if (!get) return;
  actionPage.clear();
  clearFlows()
  extraActions.value = [];
  await options.read((token, signal) => get(token, signal, true));
  if (!publishOpen.value || locked.value) return;
  selectedType.value = sendAvailable.value ? "wecom_send"
    : options.result.value?.accounts.length && options.result.value.types.length ? options.result.value.types[0]!.type
    : flows.value[0] ? flowKey(flows.value[0]) : "";
  recipient.value = undefined;
  selectedAccount.value = accounts.value[0]?.accountId ?? "";
  inputValues.value = initialInputs();
}

async function refreshChoices(){
  const wasSending = sending.value;
  const prior=flow.value, accountId=selectedAccount.value, values={...inputValues.value}
  await loadOptions()
  if(!publishOpen.value||options.failure.value||!options.result.value)return
  refreshOffered.value=false
  publishMessage.value="已刷新发布选项。请核对执行目标、版本和参数后再提交。"
  if (wasSending) {
    selectedType.value = sendAvailable.value ? "wecom_send" : "";
    selectedAccount.value = personalAccounts.value.some(item => item.accountId === accountId) ? accountId : "";
    if (sending.value) inputValues.value = values;
    publishMessage.value = sending.value ? "请重新核对执行账号并搜索客户。" : "当前没有可用于固定测试发送的账号。";
    return;
  }
  if(!prior)return
  const next=flows.value.find(item=>item.id===prior.id&&item.pluginId===prior.pluginId)
  selectedType.value=next?flowKey(next):""
  if(!next){
    selectedAccount.value=""
    publishMessage.value="原动作不在当前选项中，请重新选择。"
    return
  }
  selectedAccount.value=accounts.value.some(item=>item.accountId===accountId)?accountId:""
  for(const [name,value] of Object.entries(values)){
    if(next.inputs[name]&&prior.inputs[name]&&shapeMatches(next.inputs[name]!,prior.inputs[name]!))inputValues.value[name]=value
  }
}
async function openPublish() {
  if (publishOpen.value) return;
  refreshOffered.value=false
  reviewed.value = false;
  pendingMetadata.value ??= loadPending(pendingKey());
  const original = pendingMetadata.value;
  requestId.value = original?.requestId ?? globalThis.crypto.randomUUID();
  selectedAccount.value = original?.accountId ?? "";
  selectedTerminal.value = original?.terminalId ?? "";
  selectedType.value = original?.action ? original.plugin?flowKey({...original.action,...original.plugin}):actionKey(original.action) : original?.type ?? "";
  if(!pending.value) {
    inputValues.value = {};
    recipient.value = undefined;
  }
  if (pending.value && "inputs" in pending.value) inputValues.value = { ...pending.value.inputs };
  publishMessage.value = original
    ? (original.action || original.type === "wecom_send") && !pending.value
      ? "上次发布结果待确认。核对任务列表，继续原请求时请重新输入原内容。"
      : "上次发布结果待确认，继续提交将核对原请求。"
    : "";
  publishedId.value = undefined;
  publishOpen.value = true;
  await nextTick();
  publishTitle.value?.focus();
  await loadOptions();
}

async function publish() {
  const submit = props.publishTask;
  if (!submit || !canPublish.value || (!sendCommand.value && !flow.value && taskType.value?.type !== "fixed_test_send")) return;
  const key = pendingKey();
  if (!key) return;
  const base = {
    accountId: selectedAccount.value,
    type: "fixed_test_send" as const,
    requestId: requestId.value,
  };
  const selected = action.value;
  const values = Object.fromEntries(Object.entries(inputValues.value).filter(([, value]) => value !== ""));
  const input: PublishInput = pending.value ?? sendCommand.value ?? (flow.value?flowCommand(flow.value,windows.value ? selectedTerminal.value : base.accountId,base.requestId,values):selected
    ? { ...base, action: { id: selected.id, version: selected.version }, inputs: Object.fromEntries(Object.entries(values).filter((entry):entry is [string,string|number|boolean]=>typeof entry[1]!=="object")) }
    : base);
  const recoveringSend = pendingMetadata.value?.type === "wecom_send";
  reviewed.value = false;
  pending.value = input;
  const metadata: PendingMetadata = { requestId: input.requestId, type: input.type,
    ...(input.type === "wecom_send" && { targetId: input.targetId }),
    ...("terminalId" in input ? { terminalId: input.terminalId } : { accountId: input.accountId }),
    ...(flow.value&&{plugin:{pluginId:flow.value.pluginId,pluginVersion:flow.value.pluginVersion}}),
    ...(selected && { action: { id: selected.id, version: selected.version } }) };
  pendingMetadata.value = metadata;
  savePending(key, metadata);
  publishRequest = new globalThis.AbortController();
  const signal = publishRequest.signal;
  refreshOffered.value=false
  publishing.value = true;
  publishMessage.value = "";
  try {
    const result = await props.controller.withAccess(signal, (token) => submit(token, input, signal));
    if (signal.aborted || pendingKey() !== key) return;
    if (!result) {
      publishMessage.value = "暂未确认发布结果，可继续提交同一请求。";
      return;
    }
    pending.value = undefined;
    pendingMetadata.value = undefined;
    inputValues.value = {};
    recipient.value = undefined;
    savePending(key);
    publishedId.value = result.taskId;
    publishOpen.value = false;
    cursor.value = undefined;
    tasks.clear();
    void load();
  } catch (error) {
    if (signal.aborted) return;
    if (recoveringSend && error instanceof ApiFailure && [400, 403, 404, 409, 422].includes(error.status)) {
      // A rejected retry says nothing about the response lost on the first submit.
      pending.value = undefined;
      recipient.value = undefined;
      publishMessage.value = "无法确认原任务是否已经创建。请先核对任务列表和企微记录，避免重复发送。";
      return;
    }
    if (error instanceof ApiFailure && error.code!=="RESULT_UNKNOWN" &&
        ([400,403,404,409,422].includes(error.status) || error.code === "INCOMPATIBLE")) {
      pending.value = undefined;
      pendingMetadata.value = undefined;
      savePending(key);
      requestId.value=globalThis.crypto.randomUUID()
      refreshOffered.value=true
      if (input.type === "wecom_send") {
        if (input.text === defaultMessage(input.requestId)) inputValues.value.text = defaultMessage(requestId.value);
        recipient.value = undefined;
        publishMessage.value = [403, 404].includes(error.status)
          ? "账号或客户已不可用，请刷新发布选项后重新选择。"
          : error.code === "INCOMPATIBLE"
          ? "当前账号的终端缺少所需的插件版本，请核对终端安装状态。"
          : error.status === 409
          ? "发布请求发生冲突，请先核对任务列表。"
          : "请重新选择客户并核对消息正文。";
        return;
      }
      publishMessage.value = [403,404].includes(error.status)?"当前无法使用该账号发布任务。":error.code === "INCOMPATIBLE"
        ? "当前终端缺少此动作所需的 Plugin 版本。可更换动作或账号，或先更新终端。"
        : error.status===409?"发布版本或请求发生冲突。已保留本次输入，请刷新发布选项后核对。":flow.value?"动作输入或版本不符，请核对动作定义。":"动作输入与发布定义不符，请检查字段及当前收件人。";
      return;
    }
    publishMessage.value = error instanceof ApiFailure && [403, 404].includes(error.status)
      ? "当前无法使用该账号发布任务。"
      : "暂未确认发布结果，可继续提交同一请求。";
  } finally {
    if (!signal.aborted) publishing.value = false;
  }
}

function clearPublish() {
  publishRequest?.abort();
  actionPage.clear();
  clearFlows()
  extraActions.value = [];
  publishRequest = undefined;
  pending.value = undefined;
  pendingMetadata.value = undefined;
  inputValues.value = {};
  recipient.value = undefined;
  publishing.value = false;
  publishOpen.value = false;
  publishedId.value = undefined;
  publishMessage.value = "";
}
function finishReview() {
  if (!reviewed.value || publishing.value || pendingMetadata.value?.type !== "wecom_send") return;
  savePending(pendingKey());
  clearPublish();
  closePublish();
}
function closePublish() {
  if (!pending.value) {
    recipient.value = undefined;
    inputValues.value = {};
  }
  publishOpen.value = false;
  void nextTick(() => globalThis.document.getElementById("publish-task-toggle")?.focus());
}
watch(() => props.controller.state.session, clearPublish, { flush: "sync" });
onScopeDispose(clearPublish);
let refreshTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
watch([tasks.result, tasks.busy], ([page, reading]) => {
  globalThis.clearTimeout(refreshTimer);
  if (!reading && !tasks.failure.value && page?.items.some(task => task.status === "queued" || task.status === "running"))
    refreshTimer = globalThis.setTimeout(() => void load(cursor.value, true), 4000);
});
onScopeDispose(() => globalThis.clearTimeout(refreshTimer));
onMounted(() => props.returnPosition
  ? withPaginationFocus(() => load(), () => taskList.value, props.returnPosition.itemId)
  : load());
</script>

<template>
  <PageHeader
    compact
    title="任务"
    :focus-title="!returnPosition"
  />
  <section
    v-if="publishOpen"
    class="panel notice publish-panel"
    aria-labelledby="publish-task-title"
  >
    <h2
      id="publish-task-title"
      ref="publishTitle"
      tabindex="-1"
    >
      发布任务
    </h2>
    <p
      v-if="options.busy.value"
      role="status"
    >
      正在读取可用账号和任务类型…
    </p>
    <template v-else-if="options.failure.value">
      <p role="alert">
        暂时无法读取发布选项。
      </p>
      <div>
        <Button
          label="重试读取"
          severity="secondary"
          outlined
          @click="loadOptions"
        />
        <Button
          label="关闭发布表单"
          severity="secondary"
          text
          @click="closePublish"
        />
      </div>
    </template>
    <template v-else-if="!options.result.value || !sendAvailable && !flows.length && !flowCursor && (!options.result.value.accounts.length || !options.result.value.types.length)">
      <p>当前没有可发布的任务或插件动作。</p>
      <p v-if="searchRecipients">
        固定测试发送需要本人已绑定的企微账号，请在账号页核对绑定状态。
      </p>
      <div>
        <Button
          label="关闭发布表单"
          severity="secondary"
          text
          @click="closePublish"
        />
      </div>
    </template>
    <form
      v-else
      class="publish-form"
      autocomplete="off"
      @submit.prevent="!sending && publish()"
    >
      <div class="publish-fields">
        <label for="publish-type">任务类型</label>
        <select
          id="publish-type"
          ref="publishType"
          v-model="selectedType"
          :disabled="publishing || locked"
          required
        >
          <option
            v-if="sendAvailable || sending"
            value="wecom_send"
          >
            固定测试发送
          </option>
          <optgroup
            v-for="group in flowGroups"
            :key="group.label"
            :label="group.label"
          >
            <option
              v-for="item in group.items"
              :key="flowKey(item)"
              :value="flowKey(item)"
            >
              {{ item.pluginId }} · {{ item.name }} · v{{ item.version }}
            </option>
          </optgroup>
          <option
            v-for="item in options.result.value.types"
            :key="item.type"
            :value="item.type"
          >
            {{ sendAvailable && item.type === "fixed_test_send" ? "原固定客户 · " + item.recipient : item.label }}
          </option>
          <option
            v-for="item in actionChoices"
            :key="actionKey(item)"
            :value="actionKey(item)"
          >
            {{ item.name }} · v{{ item.version }}
          </option>
        </select>
        <fieldset
          v-if="windows"
          class="account-choices"
          :disabled="publishing"
        >
          <legend>执行终端</legend>
          <label
            v-for="item in terminals"
            :key="item.terminalId"
            class="account-choice"
          >
            <input
              v-model="selectedTerminal"
              type="radio"
              name="publish-terminal"
              :value="item.terminalId"
              :disabled="locked"
              required
            >
            {{ item.label }} · {{ item.terminalId }}
          </label>
          <p
            v-if="terminalBusy"
            role="status"
          >
            正在读取终端…
          </p>
          <p
            v-else-if="terminalError"
            role="alert"
          >
            读取执行终端失败。
          </p>
          <p v-else-if="!terminals.length">
            当前列表没有已接入的自有终端。
          </p>
          <button
            v-if="terminalCursor || terminalError"
            type="button"
            :disabled="terminalBusy"
            @click="loadTerminals"
          >
            {{ terminalError ? "重试读取" : "加载更多终端" }}
          </button>
        </fieldset>
        <fieldset
          v-else
          ref="accountChoices"
          class="account-choices"
          :disabled="publishing || locked"
        >
          <legend>执行账号</legend>
          <p v-if="!accounts.length">
            暂无可用执行账号。
          </p>
          <label
            v-for="item in accounts"
            :key="item.accountId"
            class="account-choice"
          >
            <input
              v-model="selectedAccount"
              type="radio"
              name="publish-account"
              :value="item.accountId"
              required
            >
            <WecomName
              :active="!!names.config.value"
              :corp-id="names.config.value?.corpId"
              :reference="names.reference(item.accountId)"
              :fallback="item.label"
            />
            <small v-if="sending">账号 {{ item.accountId }}</small>
          </label>
        </fieldset>
        <button
          v-if="!windows && (flowSelected || sending) && flowAccountCursor"
          type="button"
          :disabled="flowAccountPage.busy.value||publishing"
          @click="loadFlows(true)"
        >
          加载更多执行账号
        </button>
        <p
          v-if="!windows && (flowSelected || sending) && flowAccountPage.failure.value"
          role="alert"
        >
          账号读取失败，请重试。
        </p>
        <template v-if="sending && searchRecipients">
          <p
            v-if="locked && !account"
            role="status"
          >
            {{ flowAccountCursor ? "请加载更多执行账号，找回原账号。" : "原账号当前不可用，请核对任务列表。" }}
          </p>
          <WecomRecipientPicker
            v-if="!pending"
            v-model="recipient"
            :controller="controller"
            :workspace-id="workspaceId"
            :account-id="account?.accountId ?? ''"
            :original-target-id="pendingMetadata?.targetId"
            :search="searchRecipients"
            :disabled="publishing"
          />
          <label for="wecom-message">消息正文</label>
          <small v-if="locked && !pending">
            请重新输入原正文。该请求的默认正文为「{{ defaultMessage(requestId) }}」。
          </small>
          <ActionTextValue
            id="wecom-message"
            v-model="inputValues.text"
            rows="3"
            autocomplete="off"
            :disabled="publishing || !!pending"
            required
          />
        </template>
        <button
          v-if="flowCursor"
          type="button"
          :disabled="flowPage.busy.value||publishing"
          @click="loadFlows()"
        >
          加载更多工作插件动作
        </button>
        <p
          v-if="flowPage.failure.value"
          role="alert"
        >
          工作插件动作读取失败，请重试。
        </p>
        <p v-if="flow">
          企业微信 · {{ flow.pluginId }} v{{ flow.pluginVersion }} · {{ flow.name }} v{{ flow.version }}
        </p>
        <Button
          v-if="moreActionsCursor"
          label="加载更多已发布动作"
          severity="secondary"
          outlined
          type="button"
          :loading="actionPage.busy.value"
          :disabled="publishing"
          @click="loadMoreActions"
        />
        <p
          v-if="actionPage.failure.value"
          role="status"
        >
          暂时无法读取后续动作，可以重试。
        </p>
        <p
          v-else-if="pendingMetadata?.action && !action"
          role="status"
        >
          {{ (flowSelected?flowCursor:moreActionsCursor) ? "请加载更多动作以找回原版本。" : "原动作版本当前不可选，请核对任务列表。" }}
        </p>
        <template v-if="action">
          <template
            v-for="[field, input] in actionInputs"
            :key="field"
          >
            <small v-if="'description' in input && input.description">{{ input.description }}</small>
            <StructuredValue
              v-if="input.type==='array'||input.type==='object'"
              v-model="inputValues[field]"
              :shape="input"
              :label="input.label || field"
              :optional="!input.required"
              :disabled="publishing||!!pending"
            />
            <label
              v-else
              :for="'publish-input-' + field"
            >{{ input.label || field }}</label>
            <select
              v-if="input.type === 'boolean'"
              :id="'publish-input-' + field"
              v-model="inputValues[field]"
              :disabled="publishing || !!pending"
              :required="input.required"
            >
              <option value="">
                请选择
              </option>
              <option :value="true">
                是
              </option>
              <option :value="false">
                否
              </option>
            </select>
            <ActionTextValue
              v-else-if="input.type === 'string'"
              :id="'publish-input-' + field"
              v-model="inputValues[field]"
              rows="2"
              :disabled="publishing || !!pending"
              :required="input.required"
            />
            <input
              v-else-if="input.type!=='array' && input.type!=='object'"
              :id="'publish-input-' + field"
              v-model="inputValues[field]"
              type="number"
              :step="input.type === 'integer' ? '1' : 'any'"
              :disabled="publishing || !!pending"
              :required="input.required"
            >
          </template>
        </template>
      </div>
      <dl
        v-if="taskType"
        class="terminal-facts"
      >
        <div>
          <dt>收件人</dt>
          <dd>{{ taskType.recipient }}</dd>
        </div>
        <div v-if="!action">
          <dt>消息</dt>
          <dd>{{ previewText }}</dd>
        </div>
      </dl>
      <p
        v-if="sending"
        role="status"
        class="send-review"
      >
        <template v-if="account && recipient">
          账号 {{ account.accountId }} 将向 <bdi>{{ recipient.label }}</bdi>
          <template v-if="recipient.remark">
            · <bdi>{{ recipient.remark }}</bdi>
          </template>
          · {{ recipient.targetId }} 发送以上正文。
          请核对后再执行。终端未就绪时，任务会先排队。
        </template>
        <template v-else>
          请选择执行账号和一位外部客户，核对正文后再执行。
        </template>
      </p>
      <p v-else-if="windows">
        请确认所选终端已安装该插件版本，并支持所需的{{ flow?.executionScope === "session" ? "会话查询" : "桌面操作" }}。
      </p>
      <p v-else-if="flow">
        按以上账号和固定版本执行。请先核对终端上的插件安装状态。
      </p>
      <p v-else>
        终端暂未就绪时，任务会排队至就绪或超过截止时间。
      </p>
      <div class="actions">
        <Button
          :label="locked ? '继续提交原请求' : '立即执行'"
          :type="sending ? 'button' : 'submit'"
          :disabled="!canPublish"
          :loading="publishing"
          @click="sending && publish()"
        />
        <Button
          label="关闭发布表单"
          severity="secondary"
          text
          :disabled="publishing"
          @click="closePublish"
        />
      </div>
    </form>
    <button
      v-if="refreshOffered&&!options.busy.value"
      type="button"
      @click="refreshChoices"
    >
      刷新发布选项
    </button>
    <div v-if="pendingMetadata?.type === 'wecom_send' && !publishing">
      <p>结束核对只会清除本页的待确认记录，不会取消已创建的任务或发送消息。</p>
      <label>
        <input
          v-model="reviewed"
          type="checkbox"
        >
        已核对任务列表和企微记录，无需继续提交原请求
      </label>
      <Button
        type="button"
        severity="secondary"
        label="结束本次核对"
        :disabled="!reviewed"
        @click="finishReview"
      />
    </div>
    <p
      v-if="publishMessage"
      role="status"
    >
      {{ publishMessage }}
    </p>
  </section>
  <div
    v-if="publishedId"
    class="panel notice publish-panel"
    role="status"
  >
    <p>任务已发布。</p>
    <div>
      <a
        :href="fixedTaskPath(workspaceId, publishedId)"
        @click.left.exact.prevent="openTask(publishedId)"
      >查看已发布任务</a>
    </div>
  </div>
  <section
    ref="taskList"
    tabindex="-1"
    class="panel"
    aria-label="任务列表"
    :aria-busy="tasks.busy.value"
  >
    <ListToolbar
      v-model="search"
      label="任务搜索与筛选"
      search-label="搜索任务名称或完整执行账号 ID"
      :max-length="120"
      :count="tasks.result.value ? tasks.result.value.totalCount + ' 项任务' : undefined"
    >
      <ListSearch
        v-model="accountSearch"
        label="按完整执行账号 ID 筛选"
        inputmode="numeric"
        :max-length="19"
        :aria-invalid="invalidAccountId || undefined"
        :aria-describedby="invalidAccountId ? 'task-account-query-help' : undefined"
      />
      <select
        v-model="status"
        aria-label="任务状态"
      >
        <option :value="undefined">
          全部状态
        </option>
        <option
          v-for="(label, key) in statusLabel"
          :key="key"
          :value="key"
        >
          {{ label }}
        </option>
      </select>
      <button
        type="button"
        class="attention-filter"
        :aria-pressed="status === 'needs_attention'"
        @click="status = status === 'needs_attention' ? undefined : 'needs_attention'"
      >
        需要处理 <span v-if="tasks.result.value">{{ tasks.result.value.needsAttentionCount }}</span>
      </button>
      <template #actions>
        <Button
          label="刷新任务"
          severity="secondary"
          outlined
          :disabled="tasks.busy.value || invalidAccountId"
          @click="load()"
        />
        <Button
          v-if="getOptions && publishTask"
          id="publish-task-toggle"
          label="发布任务"
          :disabled="publishOpen"
          @click="openPublish"
        />
      </template>
    </ListToolbar>
    <p
      v-if="invalidAccountId"
      id="task-account-query-help"
      role="alert"
    >
      请输入完整的数字账号 ID，或清空账号条件以查看全部执行账号。
    </p>
    <p
      v-if="tasks.failure.value && tasks.result.value"
      class="notice warning"
      role="status"
    >
      刷新失败，当前显示上次读取的任务与计数。
    </p>
    <p
      v-if="tasks.busy.value && !tasks.result.value"
      class="notice"
      role="status"
    >
      正在读取任务…
    </p>
    <p
      v-else-if="tasks.failure.value && !tasks.result.value"
      class="notice"
      role="alert"
    >
      {{ tasks.failure.value === "denied" ? "当前空间无法访问任务。" : "暂时无法读取任务，请刷新。" }}
    </p>
    <div
      v-else-if="tasks.result.value?.items.length"
      class="table-scroll"
      tabindex="0"
      role="region"
      aria-label="任务列表"
    >
      <table
        aria-label="任务"
        class="task-table"
      >
        <thead>
          <tr>
            <th scope="col">
              任务名称
            </th>
            <th scope="col">
              执行目标
            </th>
            <th scope="col">
              任务状态
            </th>
            <th scope="col">
              发布时间
            </th>
          </tr>
        </thead>
        <tbody ref="taskRows">
          <tr
            v-for="task in tasks.result.value.items"
            :key="task.taskId"
          >
            <th scope="row">
              <a
                :href="fixedTaskPath(workspaceId, task.taskId)"
                :data-list-action="task.taskId"
                @click.left.exact.prevent="openTask(task.taskId, task.name)"
              >{{ task.name }}</a>
              <small
                v-if="task.name !== typeLabel[task.type]"
                class="task-kind muted"
              >{{ typeLabel[task.type] }}</small>
            </th>
            <td data-column="执行目标">
              <WecomName
                v-if="task.accountId"
                :active="!!names.config.value"
                :corp-id="names.config.value?.corpId"
                :reference="names.reference(task.accountId)"
                :fallback="names.unavailable(task.accountId)"
              />
              <span v-else>终端 {{ task.terminalId }}</span>
            </td>
            <td data-column="状态">
              <StatusText
                v-if="requiresManualSend(task)"
                :label="manualSendMessage"
                tone="warning"
              />
              <StatusText
                v-else
                :label="statusLabel[task.status]"
                :tone="statusTone[task.status]"
              />
              <div
                v-if="task.status === 'queued'"
                class="muted"
              >
                <div v-if="task.waitingReason">
                  {{ waitingLabel[task.waitingReason] }}
                </div>
                截止 <time :datetime="task.expiresAt">{{ formatDate(task.expiresAt) }}</time>
              </div>
            </td>
            <td data-column="发布时间">
              <time :datetime="task.createdAt">{{ formatDate(task.createdAt) }}</time>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p
      v-else-if="tasks.result.value"
      class="notice"
    >
      {{ cursor ? "当前页暂无任务。" : search.trim() || status ? "没有匹配的任务。可修改搜索词或切换状态。" : "还没有任务。" }}
    </p>
    <CursorPagination
      :has-first="!!cursor"
      :has-next="!!tasks.result.value?.nextCursor"
      :busy="tasks.busy.value"
      @first="turnPage()"
      @next="tasks.result.value?.nextCursor && turnPage(tasks.result.value.nextCursor)"
    />
  </section>
</template>

<style scoped>
th[scope="row"] {
  background: var(--color-surface);
  color: var(--color-ink);
  font-weight: var(--weight-medium);
  overflow-wrap: anywhere;
}
.table-scroll td { overflow-wrap: anywhere; }
.account-choice:has(:checked) {
  background: var(--color-soft);
  outline: var(--line-thin) solid var(--color-action);
}
.send-review { overflow-wrap: anywhere; }
.publish-panel {
  margin-block-end: var(--space-4);
}
.publish-panel :is(h2, p) {
  margin: 0;
}
.publish-form {
  display: grid;
  gap: var(--space-4);
}
.publish-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-inline-size: 0;
  gap: var(--space-2);
  max-inline-size: var(--reading-width);
}
.account-choices {
  min-inline-size: 0;
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
}
.account-choice {
  display: flex;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  align-items: center;
  gap: var(--space-2);
  min-block-size: var(--control-height);
}
.publish-fields select {
  inline-size: 100%;
  min-block-size: var(--control-height);
  padding-inline: var(--space-3);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
}
.pagination {
  flex-direction: row;
}
</style>
