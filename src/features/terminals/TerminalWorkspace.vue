<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import type { createSessionController } from "../../auth/session";
import type {
  AccountReadinessApi,
  FixedTaskApi,
  NameApi,
  AccountResourceApi,
  TerminalAccessApi,
  PluginApi,
  TerminalBindingApi,
  TerminalRelogin,
  WecomExitApi,
  WecomExitIntent,
  WecomApi,
} from "../../api/mud";
import type { ChangeTerminalAccessData, GetTerminalResponse } from "maia-mud-client";
import PageHeader from "../../ui/PageHeader.vue";
import { withPaginationFocus } from "../../ui/pagination-focus";
import ListToolbar from "../../ui/ListToolbar.vue";
import CursorPagination from "../../ui/CursorPagination.vue";
import ResourceRow from "../../ui/ResourceRow.vue";
import ResourceMenu from "../../ui/ResourceMenu.vue";
import StatusText from "../../ui/StatusText.vue";
import AffectedTasksDialog from "../tasks/AffectedTasksDialog.vue";
import { exitBeforeBinding } from "./binding-page";
import { canStartExit, useCurrentTerminals } from "./current-terminals";
import { createTerminalPage, type UnbindInput } from "./terminal-page";
import TerminalBindingDialog from "./TerminalBindingDialog.vue";
import TerminalSharing from "./TerminalSharing.vue";
import TerminalDetails from "./TerminalDetails.vue";
import TerminalRenameDialog from "./TerminalRenameDialog.vue";
import TerminalRevokeDialog from "./TerminalRevokeDialog.vue";
import TerminalUnbindDialog from "./TerminalUnbindDialog.vue";
import TerminalWecomExitDialog from "./TerminalWecomExitDialog.vue";
import { createWecomExitPage, type ExitDelivery } from "./wecom-exit";
import { createReloginRecovery, type ReloginRecovery } from "./relogin-recovery";
import { readBindingDialog, saveBindingDialog, type BindingDialogRecovery } from "./binding-dialog-recovery";
import { terminalAccessState, terminalListStatus } from "./terminal-list-status";
import "./terminal-list.css";

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  api?: WecomApi & Partial<TerminalBindingApi & NameApi & FixedTaskApi & AccountReadinessApi & AccountResourceApi & TerminalAccessApi & WecomExitApi & PluginApi>;
  wecomNamesEnabled?: boolean;
}>();
const emit = defineEmits<{ openTask: [taskId: string]; openAccount: [accountId: string] }>();
const { getTerminal, changeTerminalAccess, unbindTerminalBinding } = props.api ?? {};
const readTerminal = getTerminal && ((id: string, signal: globalThis.AbortSignal) =>
  props.controller.withAccess(signal, (token) => getTerminal(token, id, signal)));
const accessApi = readTerminal && changeTerminalAccess ? {
  get: readTerminal,
  change: (id: string, input: ChangeTerminalAccessData["body"], signal: globalThis.AbortSignal) =>
    props.controller.withAccess(signal, (token) => changeTerminalAccess(token, id, input, signal)),
} : undefined;
const unbindApi = readTerminal && unbindTerminalBinding ? {
  get: readTerminal,
  submit: (id: string, input: UnbindInput, signal: globalThis.AbortSignal) =>
    props.controller.withAccess(signal, (token) => unbindTerminalBinding(token, id, input, signal)),
} : undefined;
const {
  result: page,
  refreshing,
  loading,
  listError,
  pollingPaused,
  cursor,
  refresh,
  refreshAfterChange,
  applyDisplayName,
  accessNotices,
  inaccessible,
  canChangeAccess,
  changeAccess,
  checkAccess,
  clearAccess,
  bindingNotices,
  canUnbind,
  unbindAccount,
  checkBinding,
  clearBindings,
  installerExpiresAt,
  installerError,
  installerExpired,
  installerProgress,
  issuing,
  issue,
  closeInstaller,
  dispose,
} = createTerminalPage(props.controller, accessApi, unbindApi);
const { createWecomExit, getWecomExit, confirmWecomExit, cancelWecomExit } = props.api ?? {};
const exitRequests = createWecomExit && getWecomExit && confirmWecomExit && cancelWecomExit ? {
  create: (id: string, input: WecomExitIntent & { requestId: string }, signal: globalThis.AbortSignal, delivery: ExitDelivery) =>
    props.controller.withAccess(signal, async (token) => {
      const latest = result.value?.items.find((row) => row.terminalId === id);
      // Recovery uses the original request ID and binding. Mud resolves it under the current authority.
      if (signal.aborted || !latest || !(delivery.recovering ? canViewExit(latest) : canCreateExit(latest, input))) return;
      delivery.sent();
      return createWecomExit(token, id, input, signal);
    }),
  get: (id: string, operationId: string, signal: globalThis.AbortSignal) =>
    props.controller.withAccess(signal, (token) => getWecomExit(token, id, operationId, signal)),
  confirm: (id: string, operationId: string, digest: string, signal: globalThis.AbortSignal) =>
    props.controller.withAccess(signal, async (token) => {
      const active = exitTarget.value;
      if (!active || active.operationId !== operationId || !canConfirmExit(active.input, id)) return;
      return confirmWecomExit(token, id, operationId, digest, signal);
    }),
  cancel: (id: string, operationId: string, signal: globalThis.AbortSignal) =>
    props.controller.withAccess(signal, (token) => cancelWecomExit(token, id, operationId, signal)),
} : undefined;
const exit = createWecomExitPage(exitRequests, refreshAfterChange, () => {
  const session = props.controller.state.session;
  if (session) return `sage.wecom-exit.pending.${session.rootWorkspace.id}.${session.user.id}`;
});
exit.restore();
const reloginRecovery = createReloginRecovery(() => {
  const session = props.controller.state.session;
  if (session) return `sage.wecom-relogin.pending.${session.rootWorkspace.id}.${session.user.id}`;
});
reloginRecovery.restore();
const exitTarget = exit.active;
const dialog = useTemplateRef("dialog");
const accessAction = { pause: "暂停接入", resume: "恢复接入", revoke: "解除接入" };
const accessMessage = {
  submitting: "正在提交接入变更…",
  checking: {
    unknown: "接入变更结果未知，正在核对当前终端状态…",
    conflict: "接入状态已变化，正在核对当前状态…",
    denied: "正在核对当前接入管理权限…",
  },
  updated: "接入状态已更新。",
  failed: "本次操作暂未完成，请稍后重试。",
  checked: {
    unknown: "已核对当前终端接入状态。",
    conflict: "接入状态已变化，已核对当前状态。",
    denied: "已失去接入管理权限，请核对当前权限。",
  },
  unverified: {
    unknown: "接入变更结果未知，请核对当前终端状态。",
    conflict: "接入状态已变化，暂时无法读取当前状态。",
    denied: "无法确认当前接入管理权限，请核对终端状态。",
  },
};
type AccessAction = ChangeTerminalAccessData["body"]["action"];
type RevokeInput = Extract<ChangeTerminalAccessData["body"], { action: "revoke" }>;
const revoked = (terminal: GetTerminalResponse) => terminalAccessState(terminal) === "revoked";
const needsAttention = ref(false);
const current = computed(() => !listError.value && !pollingPaused.value);
const canViewExit = (terminal?: GetTerminalResponse) => !!terminal?.access?.allowedActions.includes("revoke");
const canManageExit = (terminal?: GetTerminalResponse) =>
  terminal && canViewExit(terminal) && terminalAccessState(terminal) === "registered";
const result = useCurrentTerminals(page, computed(() => current.value && !refreshing.value));
function canConfirmExit(input: WecomExitIntent, id: string) {
  const terminal = result.value?.items.find((row) => row.terminalId === id);
  return !!terminal && canCreateExit(terminal, input);
}
const exitCurrent = computed(() => !!exitTarget.value && canConfirmExit(exitTarget.value.input, exitTarget.value.terminalId));
const details = ref(new Set<string>());
const filterButton = useTemplateRef("filterButton");
const refreshButton = useTemplateRef("refreshButton");
function bindingBlock(terminal: GetTerminalResponse) {
  if (terminal.binding?.state !== "unbound") return "终端绑定状态已变化，请重新核对。";
  if (exit.waitingUnknown(terminal.terminalId)) return "退出结果未知，请人工核对企微，等待终端上报新的窗口状态。";
  if (exit.waiting(terminal.terminalId)) return "退出成功，等待终端上报新的企微窗口状态。";
  if (exit.has(terminal.terminalId)) return "请先查看企微退出操作，核对退出结果。";
  if (terminal.wecomLogin?.state === "signed_in")
    return canManageExit(terminal) && exitRequests ? exitBeforeBinding : "请联系终端管理员先退出企微，再绑定账号。";
  if (!current.value || refreshing.value) return "请等待终端状态更新后再绑定。";
}
const records = computed(() => result.value?.items.map((terminal) => {
  const status = terminalListStatus(terminal, current.value);
  const unbound = terminal.binding?.state === "unbound" && !revoked(terminal);
  const block = unbound && bindingBlock(terminal);
  const standaloneExit = unbound && !!exitRequests && !exit.has(terminal.terminalId) &&
    canCreateExit(terminal, { mode: "exit" });
  if (standaloneExit) status.guidance = exit.wasCancelled(terminal.terminalId)
    ? "退出已取消。再次操作前请先返回企微主窗口。"
    : "绑定前请先退出企微。退出成功后，需另点「绑定企微账号」。";
  else if (block && current.value && !refreshing.value && terminal.connection === "online" &&
    terminalAccessState(terminal) === "registered") status.guidance = block;
  const notice = accessNotices.get(terminal.terminalId);
  const bindingNotice = bindingNotices.get(terminal.terminalId);
  return {
    terminal,
    status,
    notice,
    bindingNotice,
    standaloneExit,
    showBinding: unbound && !block,
    actions: rowActions(terminal),
    attention: Boolean(status.guidance || notice?.phase === "unverified" || notice?.phase === "failed" || bindingNotice?.unverified),
  };
}) ?? []);
const search = ref("");
const searchedRecords = computed(() => {
  const q = search.value.trim().toLocaleLowerCase();
  return records.value.filter(({ terminal }) => !q || (terminal.displayName ?? terminal.hostname).toLocaleLowerCase().includes(q));
});
const visibleRecords = computed(() => searchedRecords.value.filter(record => !needsAttention.value || record.attention));
watch(cursor, () => details.value.clear());

const terminalList = useTemplateRef("terminalList");
function turnPage(target: string | null) {
  if (loading.value) return;
  return withPaginationFocus(() => refresh(target), () => terminalList.value);
}

function toggleDetails(terminalId: string) {
  if (details.value.has(terminalId)) details.value.delete(terminalId);
  else details.value.add(terminalId);
}

function clearFilter() {
  needsAttention.value = false;
  filterButton.value?.focus();
}
function noticeText(notice: NonNullable<ReturnType<typeof accessNotices.get>>) {
  if (notice.phase === "checking" || notice.phase === "checked" || notice.phase === "unverified")
    return accessMessage[notice.phase][notice.reason ?? "unknown"];
  return accessMessage[notice.phase];
}
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "medium",
});
const bindingTerminalId = ref<string>();
const bindingRelogin = ref<TerminalRelogin & { instanceId: string }>();
const bindingRecovery = ref<BindingDialogRecovery>();
const bindingStorageKey = computed(() => {
  const session = props.controller.state.session;
  return session ? `sage.binding-dialog.pending.${session.rootWorkspace.id}.${session.user.id}` : undefined;
});
function recordBindingRecovery(recovery?: BindingDialogRecovery) {
  const key = bindingStorageKey.value;
  if (key) saveBindingDialog(key, recovery && { ...recovery, cursor: cursor.value });
}
let bindingTrigger: globalThis.HTMLButtonElement | undefined;
function reloginTarget(terminal: GetTerminalResponse) {
  const binding = terminal.binding;
  if (!canManageExit(terminal) || binding?.state !== "bound" || !binding.accountId || !binding.instanceId ||
      binding.bindingVersion === undefined || !Number.isSafeInteger(binding.bindingVersion) ||
      binding.bindingVersion < 1) return undefined;
  return { accountId: binding.accountId, bindingVersion: binding.bindingVersion, instanceId: binding.instanceId };
}
function canVerifyExistingLogin(terminal: GetTerminalResponse) {
  return terminal.wecomLogin?.state === "signed_in" && terminal.binding?.state === "bound" &&
    terminal.binding.loginVerification === "unverified";
}
function recoverRelogin(terminal: GetTerminalResponse) {
  const target = reloginTarget(terminal);
  const saved = reloginRecovery.get(terminal.terminalId);
  if (target && saved && saved.accountId === target.accountId && saved.instanceId === target.instanceId &&
      saved.bindingVersion === target.bindingVersion) return saved;
}
function recordRelogin(recovery?: ReloginRecovery) {
  const terminalId = bindingTerminalId.value;
  if (!terminalId || !bindingRelogin.value) return;
  const saved = reloginRecovery.get(terminalId);
  reloginRecovery.save(terminalId, recovery && {
    ...recovery,
    ...(saved?.operationId === recovery.operationId && saved.cleanupObservedAfter !== undefined &&
      { cleanupObservedAfter: saved.cleanupObservedAfter }),
  });
}
const affectedTerminalId = ref<string>();
const renameTarget = ref<{ terminalId: string; name: string }>();
let renameTrigger: globalThis.HTMLButtonElement | undefined;
const canRename = (terminal: GetTerminalResponse) =>
  Boolean(props.api?.renameTerminal &&
    terminal.terminalType !== "sandbox" && !revoked(terminal) &&
    terminal.access?.allowedActions.includes("revoke"));
const renameCurrent = computed(() => {
  const terminal = result.value?.items.find(({ terminalId }) => terminalId === renameTarget.value?.terminalId);
  return terminal ? canRename(terminal) : false;
});
const saveName = (displayName: string, signal: globalThis.AbortSignal) => {
  const terminalId = renameTarget.value?.terminalId;
  const rename = props.api?.renameTerminal;
  if (!terminalId || !rename) return Promise.resolve(undefined);
  return props.controller.withAccess(signal, (token) => rename(token, terminalId, displayName, signal));
};
function closeRename() {
  renameTarget.value = undefined;
  restoreRowFocus(renameTrigger);
  renameTrigger = undefined;
}
function renamed(displayName: string) {
  const id = renameTarget.value?.terminalId;
  if (id) applyDisplayName(id, displayName);
  closeRename();
}
let affectedTrigger: globalThis.HTMLButtonElement | undefined;
let revokeTrigger: globalThis.HTMLButtonElement | undefined;
let unbindTrigger: globalThis.HTMLButtonElement | undefined;
let exitTrigger: globalThis.HTMLButtonElement | undefined;
const unbindTarget = ref<UnbindInput & { terminalId: string; name: string }>();
const unbindCurrent = computed(() => !!unbindTarget.value && current.value &&
  canUnbind(unbindTarget.value.terminalId, unbindTarget.value));

function restoreRowFocus(trigger?: globalThis.HTMLButtonElement) {
  void nextTick(() => {
    if (trigger?.isConnected) trigger.focus();
    else refreshButton.value?.focus();
  });
}

function closeAffected() {
  affectedTerminalId.value = undefined;
  restoreRowFocus(affectedTrigger);
  affectedTrigger = undefined;
}

function closeRevoke() {
  revokeTarget.value = undefined;
  restoreRowFocus(revokeTrigger);
  revokeTrigger = undefined;
}

function closeUnbind() {
  unbindTarget.value = undefined;
  restoreRowFocus(unbindTrigger);
  unbindTrigger = undefined;
}

function closeExit(acknowledgeUnknown = false) {
  const record = exitTarget.value;
  if (record?.input.mode === "relogin_cleanup" && record.operation?.phase === "completed") {
    const saved = reloginRecovery.get(record.terminalId);
    if (saved?.operationId === record.input.reloginOperationId && saved.cleanupObservedAfter === undefined)
      reloginRecovery.save(record.terminalId, { ...saved, cleanupObservedAfter: Date.now() });
  }
  exit.close(acknowledgeUnknown);
  restoreRowFocus(exitTrigger);
  exitTrigger = undefined;
}

function canCreateExit(terminal: GetTerminalResponse, intent: WecomExitIntent) {
  if (!canManageExit(terminal)) return false;
  if (intent.mode === "relogin_cleanup") return true;
  return canStartExit(terminal) && (intent.mode === "exit"
    ? terminal.binding?.state === "unbound" && !exit.waiting(terminal.terminalId) : canUnbind(terminal.terminalId, intent));
}

function previewExit(terminal: GetTerminalResponse, event: globalThis.MouseEvent) {
  if (event.currentTarget instanceof globalThis.HTMLButtonElement)
    openExit(terminal, event.currentTarget, { mode: "exit" });
}
function openExit(terminal: GetTerminalResponse, trigger: globalThis.HTMLButtonElement, intent?: WecomExitIntent) {
  const latest = result.value?.items.find((row) => row.terminalId === terminal.terminalId);
  if (!latest || !(intent ? canCreateExit(latest, intent) : canViewExit(latest))) return;
  exitTrigger = trigger;
  exit.open(terminal.terminalId, terminal.displayName ?? terminal.hostname, intent);
}

function confirmUnbind() {
  const target = unbindTarget.value;
  if (!target || !unbindCurrent.value) return;
  closeUnbind();
  void unbindAccount(target.terminalId, {
    accountId: target.accountId, bindingVersion: target.bindingVersion,
  });
}
const affectedTerminal = computed(() =>
  result.value?.items.find(
    (item) => item.terminalId === affectedTerminalId.value,
  ),
);
const bindingTerminal = computed(() => {
  const terminal = result.value?.items.find((item) =>
    item.terminalId === bindingTerminalId.value && !revoked(item),
  );
  const expected = bindingRelogin.value;
  if (!terminal || !expected) return terminal;
  const candidate = reloginTarget(terminal);
  return candidate?.accountId === expected.accountId && candidate.bindingVersion === expected.bindingVersion &&
      candidate.instanceId === expected.instanceId ? terminal : undefined;
});
const currentReloginRecovery = computed(() => bindingRelogin.value && bindingTerminal.value
  ? recoverRelogin(bindingTerminal.value) : undefined);
const bindingApi = computed(() => {
  const api = props.api;
  return api?.issueTerminalBindingOperation &&
    api.getTerminalBindingOperation &&
    api.cancelTerminalBindingOperation
    ? (api as WecomApi & TerminalBindingApi)
    : undefined;
});
watch(
  () => props.controller.state.session,
  () => {
    bindingTerminalId.value = undefined;
    bindingRelogin.value = undefined;
    bindingRecovery.value = undefined;
    affectedTerminalId.value = undefined;
    revokeTarget.value = undefined;
    unbindTarget.value = undefined;
    renameTarget.value = undefined;
    renameTrigger = undefined;
    affectedTrigger = undefined;
    revokeTrigger = undefined;
    unbindTrigger = undefined;
    bindingTrigger = undefined;
    exitTrigger = undefined;
    details.value.clear();
    needsAttention.value = false;
    clearAccess();
    clearBindings();
    exit.clear();
    exit.restore();
    reloginRecovery.restore();
  },
  { flush: "sync" },
);
watch(affectedTerminal, (terminal) => {
  if (!terminal && affectedTerminalId.value) closeAffected();
});
function closeBinding() {
  if (!bindingRelogin.value) recordBindingRecovery();
  bindingTerminalId.value = undefined;
  bindingRelogin.value = undefined;
  bindingRecovery.value = undefined;
  restoreRowFocus(bindingTrigger);
  bindingTrigger = undefined;
}
function openBinding(terminalId: string, event: globalThis.MouseEvent, relogin?: TerminalRelogin & { instanceId: string }) {
  const terminal = result.value?.items.find((item) => item.terminalId === terminalId);
  if (!terminal || (!relogin && bindingBlock(terminal))) return;
  if (event.currentTarget instanceof globalThis.HTMLButtonElement) bindingTrigger = event.currentTarget;
  bindingRelogin.value = relogin;
  bindingRecovery.value = undefined;
  bindingTerminalId.value = terminalId;
}
function openRelogin(terminal: GetTerminalResponse, event: globalThis.MouseEvent) {
  const target = reloginTarget(terminal);
  if (!target || !current.value || terminal.connection !== "online" || exit.has(terminal.terminalId)) return;
  const recovery = recoverRelogin(terminal);
  const verifyExisting = recovery ? recovery.verifyExisting === true : canVerifyExistingLogin(terminal);
  if (terminal.wecomLogin?.state === "signed_out" || recovery || verifyExisting)
    openBinding(terminal.terminalId, event, { ...target, ...(verifyExisting && { verifyExisting: true }) });
}
function openReloginCleanup(operationId: string, event: globalThis.MouseEvent) {
  const terminal = bindingTerminal.value;
  if (!terminal || !current.value || currentReloginRecovery.value?.operationId !== operationId ||
      currentReloginRecovery.value.cleanupObservedAfter !== undefined || exit.has(terminal.terminalId) ||
      !(event.currentTarget instanceof globalThis.HTMLButtonElement)) return;
  openExit(terminal, event.currentTarget, { mode: "relogin_cleanup", reloginOperationId: operationId });
}
watch(bindingTerminal, (terminal) => {
  if (!terminal && bindingTerminalId.value) closeBinding();
});

const revokeTarget = ref<{ terminalId: string; hostname: string; version: number }>();
const revokeCurrent = computed(() =>
  !!revokeTarget.value && canChangeAccess(revokeTarget.value.terminalId, {
    action: "revoke",
    expectedVersion: revokeTarget.value.version,
  }),
);
watch(result, (page) => {
  for (const row of page?.items ?? []) exit.observe(row.terminalId, row.wecomLogin);
  const id = revokeTarget.value?.terminalId;
  if (id && !page?.items.some((terminal) => terminal.terminalId === id)) closeRevoke();
  const key = bindingStorageKey.value;
  if (!key || !page || bindingTerminalId.value) return;
  const saved = readBindingDialog(key);
  if (saved && page.items.some((terminal) => terminal.terminalId === saved.terminalId && !revoked(terminal))) {
    bindingRecovery.value = saved;
    bindingTerminalId.value = saved.terminalId;
  }
});

function rowActions(terminal: GetTerminalResponse) {
  const { access } = terminal;
  const actions: Array<{
    label: string;
    disabled?: boolean;
    danger?: boolean;
    select: (trigger: globalThis.HTMLButtonElement) => void;
  }> = accessApi && access && !revoked(terminal) ? access.allowedActions.map((action) => ({
    label: accessAction[action],
    disabled: !canChangeAccess(terminal.terminalId, { action, expectedVersion: access.version }),
    danger: action === "revoke",
    select: (trigger: globalThis.HTMLButtonElement) => act(terminal, action, trigger),
  })) : [];
  if (canRename(terminal)) actions.push({
    label: "重命名",
    select: (trigger: globalThis.HTMLButtonElement) => {
      renameTrigger = trigger;
      renameTarget.value = { terminalId: terminal.terminalId, name: terminal.displayName ?? terminal.hostname };
    },
  });
  const binding = terminal.binding;
  const exitPending = exit.has(terminal.terminalId);
  if (unbindApi && !revoked(terminal) && binding?.state === "bound" &&
      binding.accountId !== null && binding.bindingVersion !== undefined) {
    const input = { accountId: binding.accountId, bindingVersion: binding.bindingVersion };
    actions.push({
      label: "解绑企微账号",
      danger: true,
      disabled: exitPending || !current.value || !canUnbind(terminal.terminalId, input),
      select: (trigger: globalThis.HTMLButtonElement) => {
        unbindTrigger = trigger;
        unbindTarget.value = {
          ...input, terminalId: terminal.terminalId, name: terminal.displayName ?? terminal.hostname,
        };
      },
    });
    if (exitRequests && !exitPending && canManageExit(terminal) && canStartExit(terminal)) actions.push({
      label: "解绑并退出企微",
      danger: true,
      disabled: !current.value || terminal.connection !== "online" || !canUnbind(terminal.terminalId, input),
      select: (trigger) => openExit(terminal, trigger, { ...input, mode: "unbind_and_exit" }),
    });
  }
  if (exitPending && canViewExit(terminal)) actions.push({
    label: "查看企微退出操作",
    select: (trigger) => openExit(terminal, trigger),
  });
  if (!props.api?.listAffectedFixedTasks) return actions;
  return [...actions, {
    label: "查看受影响任务",
    select: (trigger: globalThis.HTMLButtonElement) => {
      affectedTrigger = trigger;
      affectedTerminalId.value = terminal.terminalId;
    },
  }];
}

function act(terminal: GetTerminalResponse, action: AccessAction, trigger: globalThis.HTMLButtonElement) {
  if (!terminal.access) return;
  const expectedVersion = terminal.access.version;
  if (!canChangeAccess(terminal.terminalId, { action, expectedVersion })) return;
  if (action !== "revoke") {
    void changeAccess(terminal.terminalId, { action, expectedVersion });
    return;
  }
  revokeTrigger = trigger;
  revokeTarget.value = {
    terminalId: terminal.terminalId,
    hostname: terminal.displayName ?? terminal.hostname,
    version: expectedVersion,
  };
}

function confirmRevoke(input: RevokeInput) {
  const id = revokeTarget.value?.terminalId;
  if (!id || !revokeCurrent.value) return;
  closeRevoke();
  void changeAccess(id, input);
}

function addTerminal() {
  dialog.value?.showModal();
}

async function downloadInstaller() {
  const archive = await issue();
  const expiresAt = installerExpiresAt.value;
  if (!archive || !dialog.value?.open || !expiresAt || Date.parse(expiresAt) <= Date.now()) return;
  const url = globalThis.URL.createObjectURL(archive);
  const link = globalThis.document.createElement("a");
  link.href = url;
  link.download = "Celt-Windows.zip";
  globalThis.document.body.append(link);
  link.click();
  link.remove();
  globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(url), 1_000);
}

function closeDialog() {
  closeInstaller();
  dialog.value?.close();
}

onMounted(() => {
  const key = bindingStorageKey.value;
  const saved = key ? readBindingDialog(key) : undefined;
  void refresh(saved?.cursor);
});
onBeforeUnmount(() => {
  exit.clear();
  dispose();
});
</script>

<template>
  <PageHeader
    compact
    title="终端"
    title-id="terminal-page-title"
  >
    <template #actions>
      <a
        v-if="controller.state.session && api?.work"
        class="action-link"
        :href="'/workspaces/' + controller.state.session.rootWorkspace.id + '/plugins'"
      >插件自动同步</a>
    </template>
  </PageHeader>

  <section
    ref="terminalList"
    tabindex="-1"
    class="panel terminal-collection"
    :aria-busy="loading"
    aria-labelledby="terminal-page-title"
  >
    <ListToolbar
      v-model="search"
      label="终端搜索与筛选"
      search-label="本页终端名称"
      :count="result ? (needsAttention ? '当前页 ' + visibleRecords.length + ' 台需处理' : '当前页 ' + visibleRecords.length + ' 台终端') : undefined"
    >
      <button
        ref="filterButton"
        type="button"
        class="attention-filter"
        :aria-pressed="needsAttention"
        @click="needsAttention = !needsAttention"
      >
        需处理
      </button>
      <button
        v-if="needsAttention"
        type="button"
        class="text-action"
        @click="clearFilter"
      >
        清除筛选
      </button>
      <template #actions>
        <button
          ref="refreshButton"
          type="button"
          :disabled="loading"
          @click="refresh()"
        >
          刷新终端
        </button>
        <button
          type="button"
          class="primary"
          @click="addTerminal"
        >
          添加终端
        </button>
      </template>
    </ListToolbar>

    <template v-if="loading && !result && !listError">
      <p
        class="notice"
        role="status"
      >
        正在读取终端…
      </p>
      <div
        class="skeleton"
        aria-hidden="true"
      />
    </template>
    <div
      v-if="listError"
      class="notice warning"
      role="alert"
    >
      <p>{{ result ? "暂时无法刷新终端，以下显示上次读取的状态。" : "暂时无法读取终端，请重试。" }}</p>
      <p
        v-if="listError.requestId"
        class="muted"
      >
        关联编号：{{ listError.requestId }}
      </p>
    </div>
    <div
      v-if="inaccessible"
      class="notice warning"
      role="alert"
    >
      <p>当前无法查看该终端，请核对权限。</p>
      <p
        v-if="inaccessible.requestId"
        class="muted"
      >
        关联编号：{{ inaccessible.requestId }}
      </p>
    </div>
    <p
      v-if="pollingPaused && result && !listError"
      class="notice muted"
      role="status"
    >
      自动刷新已暂停，当前显示上次读取的状态。可手动刷新终端。
    </p>

    <template v-if="visibleRecords.length">
      <div
        class="terminal-record-header"
        aria-hidden="true"
      >
        <span>名称</span>
        <span>连接</span>
        <span>运行检查</span>
        <span>操作</span>
      </div>
      <ul
        class="terminal-records"
        role="list"
      >
        <li
          v-for="{ terminal, status, notice, bindingNotice, actions, standaloneExit, showBinding } in visibleRecords"
          :key="terminal.terminalId"
        >
          <article
            :aria-labelledby="`terminal-name-${terminal.terminalId}`"
            :data-terminal-id="terminal.terminalId"
          >
            <ResourceRow
              class="terminal-record-summary"
              :selected="details.has(terminal.terminalId)"
            >
              <template #identity>
                <h2
                  :id="`terminal-name-${terminal.terminalId}`"
                  class="terminal-record-name"
                >
                  {{ terminal.displayName ?? terminal.hostname }}
                </h2>
                <div class="terminal-record-kind">
                  <span>{{ terminal.terminalType === "sandbox" ? "沙箱终端" : "个人终端" }}</span>
                  <StatusText
                    v-if="status.showAccess"
                    v-bind="status.access"
                  />
                  <StatusText v-bind="status.wecomLogin" />
                  <StatusText
                    v-if="status.verification"
                    v-bind="status.verification"
                  />
                  <StatusText
                    v-if="terminal.binding?.state === 'bound'"
                    label="已绑定"
                    tone="success"
                  />
                </div>
              </template>
              <template #status>
                <span class="terminal-mobile-label">连接</span>
                <StatusText v-bind="status.connection" />
              </template>
              <template #metadata>
                <span class="terminal-mobile-label">运行检查</span>
                <StatusText v-bind="status.runtime" />
                <p
                  v-if="status.guidance"
                  class="terminal-record-guidance"
                >
                  {{ status.guidance }}
                </p>
              </template>
              <template #actions>
                <button
                  v-if="standaloneExit"
                  type="button"
                  class="terminal-bind-action"
                  :aria-describedby="`terminal-name-${terminal.terminalId}`"
                  @click="previewExit(terminal, $event)"
                >
                  退出企微
                </button>
                <button
                  v-else-if="bindingApi && showBinding"
                  type="button"
                  class="terminal-bind-action"
                  :aria-describedby="`terminal-name-${terminal.terminalId}`"
                  @click="openBinding(terminal.terminalId, $event)"
                >
                  绑定企微账号
                </button>
                <button
                  v-if="bindingApi && reloginTarget(terminal) && (terminal.wecomLogin?.state === 'signed_out' || recoverRelogin(terminal) || canVerifyExistingLogin(terminal))"
                  type="button"
                  class="terminal-bind-action"
                  :aria-describedby="`terminal-name-${terminal.terminalId}`"
                  :disabled="!current || terminal.connection !== 'online' || exit.has(terminal.terminalId)"
                  @click="openRelogin(terminal, $event)"
                >
                  {{ canVerifyExistingLogin(terminal) ? "再次核验" : "重新登录企微" }}
                </button>
                <button
                  type="button"
                  class="text-action"
                  :aria-expanded="details.has(terminal.terminalId)"
                  :aria-controls="`terminal-detail-${terminal.terminalId}`"
                  :aria-describedby="`terminal-name-${terminal.terminalId}`"
                  @click="toggleDetails(terminal.terminalId)"
                >
                  详情
                </button>
                <ResourceMenu
                  v-if="actions.length"
                  :items="actions"
                  :describedby="`terminal-name-${terminal.terminalId}`"
                />
              </template>
            </ResourceRow>
            <div
              v-if="bindingNotice"
              class="terminal-record-feedback"
            >
              <div role="status">
                <p>{{ bindingNotice.message }}</p>
                <p
                  v-if="bindingNotice.requestId"
                  class="terminal-notice-caption"
                >
                  关联编号：{{ bindingNotice.requestId }}
                </p>
              </div>
              <button
                v-if="bindingNotice.unverified"
                type="button"
                @click="checkBinding(terminal.terminalId)"
              >
                核对绑定状态
              </button>
            </div>
            <div
              v-if="notice"
              class="terminal-record-feedback"
            >
              <div role="status">
                <p>{{ noticeText(notice) }}</p>
                <p
                  v-if="notice.requestId"
                  class="terminal-notice-caption"
                >
                  关联编号：{{ notice.requestId }}
                </p>
              </div>
              <button
                v-if="notice.phase === 'unverified'"
                type="button"
                @click="checkAccess(terminal.terminalId)"
              >
                核对接入状态
              </button>
            </div>
            <div
              :id="`terminal-detail-${terminal.terminalId}`"
              :hidden="!details.has(terminal.terminalId)"
              class="terminal-detail-panel"
              role="region"
              :aria-labelledby="`terminal-name-${terminal.terminalId}`"
            >
              <TerminalSharing
                v-if="details.has(terminal.terminalId) && current && !revoked(terminal) && controller.state.session && api?.getTerminalSharing && api.setTerminalSharing"
                :key="terminal.terminalId"
                :controller="controller"
                :workspace-id="controller.state.session.rootWorkspace.id"
                :terminal-id="terminal.terminalId"
                :read-sharing="api.getTerminalSharing"
                :write-sharing="api.setTerminalSharing"
                @changed="refreshAfterChange"
              />
              <TerminalDetails
                v-if="details.has(terminal.terminalId)"
                :terminal="terminal"
                :current="current"
                :access="status.access"
                :controller="controller"
                :get-name-config="wecomNamesEnabled ? api?.getWorkAccountNameConfig : undefined"
                :get-task-queue="api?.getTerminalTaskQueue"
                :can-open-task="!!api?.getFixedTask"
                :publish-fixed-task-configuration="api?.publishFixedTaskConfiguration"
                @open-task="emit('openTask', $event)"
                @configuration-published="refreshAfterChange"
              />
            </div>
          </article>
        </li>
      </ul>
    </template>
    <p
      v-else-if="result && (needsAttention || !listError)"
      class="notice"
    >
      {{ search.trim() ? "当前页没有匹配的终端。可修改搜索或翻页。" : needsAttention ? "当前页没有需处理的终端。" : "暂无终端。选择“添加终端”开始接入。" }}
    </p>
    <div
      v-if="cursor || result?.nextCursor"
      class="terminal-list-footer"
    >
      <p
        v-if="result?.nextCursor"
        class="terminal-notice-caption"
      >
        新接入的终端显示在列表末尾，可翻页查看。
      </p>
      <CursorPagination
        :has-first="!!cursor"
        :has-next="!!result?.nextCursor"
        :busy="loading"
        first-label="返回首页"
        @first="turnPage(null)"
        @next="result?.nextCursor && turnPage(result.nextCursor)"
      />
    </div>
  </section>


  <TerminalBindingDialog
    v-if="bindingTerminal && bindingApi"
    :key="bindingTerminal.terminalId"
    :terminal="bindingTerminal"
    :relogin="bindingRelogin"
    :recovery="currentReloginRecovery"
    :binding-recovery="bindingRecovery"
    :binding-block="bindingRelogin ? undefined : bindingBlock(bindingTerminal)"
    :can-verify-existing="current && canVerifyExistingLogin(bindingTerminal)"
    :cleanup-available="!!exitRequests && current && !exit.has(bindingTerminal.terminalId)"
    :api="bindingApi"
    :controller="controller"
    :get-bound-name="wecomNamesEnabled ? api?.getTerminalBindingNameConfig : undefined"
    :get-account-name="wecomNamesEnabled ? api?.getWorkAccountNameConfig : undefined"
    :account-readiness-available="typeof api?.getAccountReadiness === 'function'"
    @open-account="emit('openAccount', $event)"
    @bound="refreshAfterChange"
    @recovery="recordRelogin"
    @binding-recovery="recordBindingRecovery"
    @cleanup="openReloginCleanup"
    @close="closeBinding"
  />

  <AffectedTasksDialog
    v-if="
      affectedTerminal && api?.listAffectedFixedTasks && controller.state.session
    "
    :key="affectedTerminal.terminalId"
    :controller="controller"
    :list-affected-tasks="api.listAffectedFixedTasks"
    :workspace-id="controller.state.session.rootWorkspace.id"
    :scope="{ type: 'terminal', terminalId: affectedTerminal.terminalId }"
    :scope-label="affectedTerminal.displayName ?? affectedTerminal.hostname"
    @open-task="emit('openTask', $event)"
    @close="closeAffected"
  />

  <TerminalRenameDialog
    v-if="renameTarget"
    :key="renameTarget.terminalId"
    :terminal-id="renameTarget.terminalId"
    :current-name="renameTarget.name"
    :current="renameCurrent"
    :save="saveName"
    @saved="renamed"
    @check="refreshAfterChange"
    @close="closeRename"
  />

  <TerminalRevokeDialog
    v-if="revokeTarget"
    :target="revokeTarget"
    :current="revokeCurrent"
    @confirm="confirmRevoke"
    @close="closeRevoke"
  />

  <TerminalUnbindDialog
    v-if="unbindTarget"
    :name="unbindTarget.name"
    :current="unbindCurrent"
    @confirm="confirmUnbind"
    @close="closeUnbind"
  />

  <TerminalWecomExitDialog
    v-if="exitTarget"
    :name="exitTarget.name"
    :mode="exitTarget.input.mode"
    :operation="exitTarget.operation"
    :busy="exitTarget.busy"
    :issue="exitTarget.issue"
    :rejected="exitTarget.rejected"
    :can-manage="exitCurrent"
    @check="exit.check"
    @confirm="exitCurrent && exit.confirm($event)"
    @close="closeExit"
  />

  <dialog
    ref="dialog"
    class="panel terminal-dialog"
    aria-labelledby="terminal-dialog-title"
    @cancel.prevent="closeDialog"
  >
    <div class="notice">
      <h2 id="terminal-dialog-title">
        添加终端
      </h2>
      <p>在要接入的 Windows 电脑上下载专属 ZIP，解压到要保留的文件夹。双击解压目录里的 Celt.exe，电脑会自动登记到当前工作空间。以后也从这个目录启动 Celt.exe。</p>
      <div v-if="issuing">
        <p role="status">
          {{ installerProgress === undefined ? "正在请求专属 ZIP…" : "正在下载专属 ZIP…" }}
        </p>
        <p v-if="installerProgress !== undefined">
          <progress
            aria-label="专属 ZIP 下载进度"
            :value="installerProgress"
            max="100"
          />
          <span aria-hidden="true"> {{ installerProgress }}%</span>
        </p>
      </div>
      <template v-if="installerExpiresAt">
        <p>
          请在
          <time :datetime="installerExpiresAt">{{
            dateFormat.format(new Date(installerExpiresAt))
          }}</time>
          前双击 Celt.exe 完成登记。
        </p>
        <p class="muted">
          此 ZIP 只用于接入你的个人终端，请勿转发。
        </p>
      </template>
      <div
        v-if="installerExpired || installerError"
        role="alert"
      >
        <p>
          {{
            installerExpired
              ? "专属 ZIP 已过期，请重新下载。"
              : "暂时无法下载专属 ZIP，请重试。"
          }}
        </p>
        <p
          v-if="installerError?.requestId"
          class="muted"
        >
          关联编号：{{ installerError.requestId }}
        </p>
      </div>
      <div class="terminal-actions">
        <button
          autofocus
          @click="closeDialog"
        >
          关闭
        </button>
        <button
          class="primary"
          :disabled="issuing"
          @click="downloadInstaller"
        >
          下载专属 ZIP
        </button>
      </div>
    </div>
  </dialog>
</template>
