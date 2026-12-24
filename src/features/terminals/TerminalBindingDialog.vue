<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  useTemplateRef,
} from "vue";
import type {
  ListChannelAppInstancesResponse,
  ListTerminalsResponse,
} from "maia-mud-client";
import type { AccountResourceApi, NameApi, TerminalBindingApi, TerminalRelogin, WecomApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { awaitingReceipt, createBindingPage, exitBeforeBinding, exitBeforeRelogin } from "./binding-page";
import type { BindingDialogRecovery } from "./binding-dialog-recovery";
import type { ReloginRecovery } from "./relogin-recovery";
import WorkAccountName from "../contacts/WorkAccountName.vue";
import TerminalBoundName from "./TerminalBoundName.vue";
import { bindingActions } from "../automation/definition";
import { assetPath } from "../automation/route";

const props = defineProps<{
  api: WecomApi & TerminalBindingApi;
  controller: ReturnType<typeof createSessionController>;
  terminal: ListTerminalsResponse["items"][number];
  relogin?: TerminalRelogin & { instanceId: string };
  recovery?: ReloginRecovery;
  bindingRecovery?: BindingDialogRecovery;
  bindingBlock?: string;
  cleanupAvailable?: boolean;
  canVerifyExisting?: boolean;
  getBoundName?: NameApi["getTerminalBindingNameConfig"];
  getAccountName?: AccountResourceApi["getWorkAccountNameConfig"];
  accountReadinessAvailable?: boolean;
}>();
const emit = defineEmits<{
  close: [];
  openAccount: [accountId: string];
  bound: [];
  recovery: [recovery?: ReloginRecovery];
  bindingRecovery: [recovery?: BindingDialogRecovery];
  cleanup: [operationId: string, event: globalThis.MouseEvent];
}>();
const dialog = useTemplateRef("dialog");
const workspace = props.controller.state.session?.rootWorkspace.id;
const lifetime = new globalThis.AbortController();
const instances = shallowRef<ListChannelAppInstancesResponse>();
const loadingInstances = ref(false);
const listError = ref(false);
const instanceCursor = ref<string>();
const selected = ref("");
const reloginEnterprise = ref<string>();
let initialListPending = true;
const selectable = computed(
  () =>
    instances.value?.items.filter(
      (item) => item.workspaceId === workspace && item.status === "active",
    ) ?? [],
);
const {
  operation,
  busy,
  qr,
  qrStatus,
  message,
  denied,
  pendingInstanceId,
  requestedExistingVerification,
  rescanWaiting,
  issue,
  query,
  resume,
  cancel,
  rescan,
  dispose,
} = createBindingPage(props.api, props.controller, props.terminal.terminalId, props.relogin && {
  accountId: props.relogin.accountId, bindingVersion: props.relogin.bindingVersion,
  ...(props.relogin.verifyExisting && { verifyExisting: true }),
}, () => props.bindingBlock);
const verifyingExisting = computed(() => operation.value?.verifyExisting ?? requestedExistingVerification.value);
const activity = computed(() => props.relogin ? (verifyingExisting.value ? "核验" : "重新登录") : "绑定");
const title = computed(() => props.relogin ? (verifyingExisting.value ? "再次核验企微登录" : "重新登录企微") : "企微账号绑定");
const reloginMismatch = computed(() => props.relogin && !operation.value?.verifyExisting && operation.value?.phase === "failed" &&
  ["enterprise_mismatch", "relogin_identity_mismatch"].includes(operation.value.safeReason ?? ""));
const cleanupObservedAfter = computed(() => props.recovery?.operationId === operation.value?.operationId
  ? props.recovery?.cleanupObservedAfter : undefined);
const readyToRetryRelogin = computed(() => props.terminal.wecomLogin?.state === "signed_out" &&
  (!reloginMismatch.value || (cleanupObservedAfter.value !== undefined &&
    Date.parse(props.terminal.wecomLogin.observedAt) > cleanupObservedAfter.value)));

const actionLabels = {
  pending_receipt: "等待执行回执", running: "执行中", succeeded: "成功", failed: "失败", partial: "部分完成", unknown: "结果未知",
};
watch([operation, denied], ([round, denied], [previous]) => {
  if (props.relogin) {
    if (round && (round.phase === "awaiting_member" || reloginMismatch.value)) {
      const { accountId, bindingVersion, instanceId } = props.relogin;
      emit("recovery", { accountId, bindingVersion, instanceId, terminalId: props.terminal.terminalId,
        operationId: round.operationId, expiresAt: round.expiresAt,
        ...(round.verifyExisting && { verifyExisting: true }) });
    } else if (round || denied) emit("recovery");
  } else if (round?.phase === "awaiting_member") {
    const { terminalId, instanceId, operationId, expiresAt } = round;
    emit("bindingRecovery", { terminalId, instanceId, operationId, expiresAt });
  } else if (round || denied) emit("bindingRecovery");
  if (round?.phase === "completed" && previous?.phase !== "completed") emit("bound");
});
function enterpriseName(name?: string) {
  return name?.trim() || "企业名称暂不可用";
}
const currentEnterpriseName = computed(() =>
  props.relogin ? reloginEnterprise.value : selectable.value.find(({ instanceId }) =>
    instanceId === operation.value?.instanceId,
  )?.corporationName?.trim(),
);
const currentEnterprise = computed(() => enterpriseName(currentEnterpriseName.value));
const scanInstructions = computed(() => {
  const name = currentEnterpriseName.value;
  if (props.relogin) return name ? `请在手机企业微信中选择「${name}」的原绑定账号后扫码。`
    : "请使用原绑定企微账号扫描该终端的登录二维码。";
  return name ? `请在手机企业微信中选择「${name}」后扫码。` : "请使用所选企业的企微账号扫描该终端的登录二维码。";
});
const bindingReason = computed(() => ({
  authorization_lost: "当前授权已失效，请核对终端和企业微信实例的权限。",
  device_session_changed: "终端的连接会话已变化，请重新发起绑定。",
  device_bound_other_workspace: "这台设备已在其他工作空间绑定企微账号，请在原工作空间解除绑定后重试。",
  member_out_of_scope: "当前企微成员不在所选实例的有效授权范围内。",
  enterprise_mismatch: currentEnterpriseName.value
    ? `本轮需绑定「${currentEnterpriseName.value}」，请使用该企业的企微账号重新扫码。`
    : "本轮要求使用另一家企业的企微账号，请核对绑定企业后重新扫码。",
  relogin_identity_mismatch: operation.value?.verifyExisting
    ? "当前企微账号与终端原绑定账号不一致。原账号绑定保留。"
    : "扫码账号与终端原绑定账号不一致。原账号绑定保留。",
  account_bound_elsewhere: "当前企微账号已绑定其他终端，请先解除原绑定。",
  authorization_rejected: "企业微信未能完成本轮成员授权。",
  exchange_unknown: "本轮成员授权结果待核实。",
  workbench_app_unavailable: "终端未找到唯一的智能待办应用，请检查该应用是否对扫码成员可见。",
  binding_page_unverified: "终端无法核验工作台入口或账号绑定页，请检查终端上的企微应用页面。",
  binding_host_unverified: "终端无法确认账号绑定页留在企业微信内，请检查应用的打开方式。",
  device_binding_rejected: "终端已停止本轮绑定，请检查终端上的企业微信和智能待办应用。",
  wecom_start_unavailable: "终端无法启动受信任的企业微信，请核对企业微信安装。",
  interactive_desktop_unavailable: "终端未能切换到可操作的企业微信窗口。请确认 Windows 已解锁，并在终端空闲时重试。",
  wecom_observation_unavailable: "终端暂时无法判断企业微信的登录状态。",
  exit_session_unverified: props.relogin ? exitBeforeRelogin : exitBeforeBinding,
  wecom_exit_unavailable: props.relogin ? exitBeforeRelogin : exitBeforeBinding,
  login_qr_unavailable: "终端未能取得有效的企业微信登录二维码。请保持登录窗口在前台且无遮挡，并确认终端的 Windows 显示缩放为 100%。如已调整缩放，请从系统托盘退出并重新启动企业微信，再重试。",
}));
const preparationText = {
  checking_wecom: "正在检查终端上的企业微信…",
  starting_wecom: "正在启动企业微信…",
  checking_login: "正在检查企业微信登录状态…",
  awaiting_exit: props.relogin ? exitBeforeRelogin : exitBeforeBinding,
  exiting_wecom: "正在退出已确认的企业微信会话…",
  preparing_qr: "正在准备登录二维码…请保持终端上的企业微信登录窗口在前台且无遮挡。当前仅支持 Windows 显示缩放 100%。",
  refreshing_qr: "正在刷新登录二维码…",
  scan_confirmed: props.relogin ? "已收到扫码登录，正在核验原绑定账号…" : "本轮扫码登录已核验，正在自动继续绑定…",
  opening_workbench: "正在打开企业微信工作台…",
  opening_app: "正在打开智能待办应用…",
  opening_configuration: "正在定位并核对绑定码输入框，请勿操作终端…",
  entering_binding_code: "终端正在自动输入绑定码…",
  awaiting_confirmation: "已提交绑定码，正在等待服务端确认…",
};

async function loadReloginEnterprise(instanceId: string) {
  if (!workspace) return;
  const signal = lifetime.signal;
  try {
    const result = await props.controller.withAccess(signal, (token) =>
      props.api.getChannelAppInstance(token, workspace, instanceId, signal),
    );
    if (!signal.aborted && result?.instanceId === instanceId && result.workspaceId === workspace)
      reloginEnterprise.value = result.corporationName?.trim();
  } catch {
    // The relogin operation remains pinned to the original instance without its display name.
  }
}

async function loadInstances(cursor?: string) {
  if (!workspace || loadingInstances.value || lifetime.signal.aborted) return;
  const signal = lifetime.signal;
  loadingInstances.value = true;
  listError.value = false;
  selected.value = "";
  instances.value = undefined;
  instanceCursor.value = cursor;
  try {
    const result = await props.controller.withAccess(signal, (token) =>
      props.api.listChannelAppInstances(token, workspace, cursor, signal),
    );
    if (!signal.aborted && result) {
      instances.value = result;
      const firstList = initialListPending;
      initialListPending = false;
      if (selectable.value.length === 1 && !cursor && result.nextCursor === null) {
        selected.value = selectable.value[0]!.instanceId;
        if (firstList && !props.bindingRecovery && !props.bindingBlock && props.terminal.connection === "online")
          void issue(selected.value);
      }
    }
  } catch {
    if (!signal.aborted) listError.value = true;
  } finally {
    loadingInstances.value = false;
  }
}

onMounted(() => {
  dialog.value?.showModal();
  if (props.relogin) {
    void loadReloginEnterprise(props.relogin.instanceId);
    if (props.recovery) void resume(props.relogin.instanceId, props.recovery.operationId, props.recovery.verifyExisting);
    else void issue(props.relogin.instanceId);
  } else {
    if (props.bindingRecovery) void resume(props.bindingRecovery.instanceId, props.bindingRecovery.operationId);
    void loadInstances();
  }
});
onBeforeUnmount(() => {
  lifetime.abort();
  dispose();
});
</script>
<template>
  <dialog
    ref="dialog"
    class="panel terminal-dialog"
    aria-labelledby="binding-dialog-title"
    @close="$emit('close')"
  >
    <section
      class="notice"
      :aria-busy="busy || loadingInstances"
    >
      <h2 id="binding-dialog-title">
        {{ terminal.displayName ?? terminal.hostname }} · {{ title }}
      </h2>
      <details
        v-if="workspace && !denied"
        class="muted"
      >
        <summary>核验使用的预置动作</summary>
        <p>
          扫码登录使用
          <a :href="assetPath(workspace, 'action', bindingActions.login.id)">{{ bindingActions.login.name }}</a>。
          绑定与再次核验使用
          <a :href="assetPath(workspace, 'action', bindingActions.verify.id)">{{ bindingActions.verify.name }}</a>。
        </p>
        <p>
          如果搜索后没有进入应用，请检查子动作
          <a :href="assetPath(workspace, 'action', bindingActions.workbench.id)">{{ bindingActions.workbench.name }}</a>
          中的“打开匹配的应用”。修改发布后仅对下次操作生效。
        </p>
      </details>
      <dl
        v-if="relogin"
        class="terminal-facts"
      >
        <div>
          <dt>原绑定企业</dt>
          <dd>{{ currentEnterprise }}</dd>
        </div>
        <div>
          <dt>原绑定账号</dt>
          <dd>
            <WorkAccountName
              v-if="getAccountName"
              :get-config="getAccountName"
              :controller="controller"
              :terminal-id="terminal.terminalId"
              :account-id="relogin.accountId"
            />
            <span v-else>{{ relogin.accountId }}</span>
          </dd>
        </div>
      </dl>
      <p
        v-if="busy && !operation"
        role="status"
      >
        {{ verifyingExisting ? "正在发起核验…" : `正在发起企微${activity}…` }}
      </p>
      <p
        v-if="message"
        role="alert"
      >
        {{ message }}
      </p>
      <dl
        v-if="operation?.actionResults"
        class="terminal-facts"
        aria-label="动作执行结果"
      >
        <div v-if="operation.actionResults.login">
          <dt>准备登录动作</dt>
          <dd>{{ actionLabels[operation.actionResults.login] }}</dd>
        </div>
        <div v-if="operation.actionResults.execute">
          <dt>提交绑定码动作</dt>
          <dd>{{ actionLabels[operation.actionResults.execute] }}</dd>
        </div>
      </dl>
      <template v-if="operation?.phase === 'completed' && operation.account">
        <h3 role="status">
          {{ verifyingExisting ? "已核验为原绑定企微账号" : relogin ? "已重新登录原绑定企微账号" : "已绑定企微账号" }}
        </h3>
        <p class="muted">
          发送前，请在终端列表确认「当前登录账号已核验」。若显示待核验，请选择「再次核验」，无需解绑。
        </p>
        <button
          v-if="awaitingReceipt(operation)"
          type="button"
          :disabled="busy"
          @click="query()"
        >
          刷新动作回执
        </button>
        <dl
          v-if="!relogin"
          class="terminal-facts"
        >
          <div>
            <dt>绑定企业</dt>
            <dd>{{ currentEnterprise }}</dd>
          </div>
          <div>
            <dt>企微成员标识</dt>
            <dd>{{ operation.account.memberId }}</dd>
          </div>
          <div>
            <dt>姓名</dt>
            <dd>
              <WorkAccountName
                v-if="getAccountName"
                :key="operation.account.accountId"
                :get-config="getAccountName"
                :controller="controller"
                :terminal-id="terminal.terminalId"
                :account-id="operation.account.accountId"
              />
              <TerminalBoundName
                v-else-if="getBoundName"
                :key="operation.operationId"
                :get-config="getBoundName"
                :controller="controller"
                :terminal-id="terminal.terminalId"
                :operation-id="operation.operationId"
                :instance-id="operation.instanceId"
                :corporation-id="operation.account.corporationId"
              />
              <span
                v-else
                class="muted"
              >姓名暂不可用</span>
            </dd>
          </div>
        </dl>
        <button
          v-if="accountReadinessAvailable"
          type="button"
          @click="$emit('openAccount', operation.account.accountId)"
        >
          查看账号状态
        </button>
      </template>
      <template v-else-if="operation?.phase === 'awaiting_member'">
        <p v-if="!relogin">
          绑定企业 · {{ currentEnterprise }}
        </p>
        <p role="status">
          {{
            qr
              ? (relogin ? "等待扫码并核验原绑定账号。" : "等待本轮成员核验。绑定结果会自动更新。")
              : operation.preparation
                ? preparationText[operation.preparation.stage]
                : operation.verifyExisting
                  ? "正在核验当前登录的企微账号。"
                  : qrStatus === "expired"
                    ? `二维码已过期。如尚未扫码，请关闭并重新打开${activity}窗口获取新码。`
                    : qrStatus === "timedOut"
                      ? "暂未收到终端的登录二维码。请确认终端的 Windows 显示缩放为 100%，并保持企业微信登录窗口在前台且无遮挡。页面会自动更新。"
                      : "正在等待终端返回登录二维码或本轮成员核验结果。页面会自动更新。"
          }}
        </p>
        <template v-if="qr">
          <p>{{ scanInstructions }}</p>
          <img
            class="terminal-login-qr"
            :src="qr"
            alt="该终端本轮企业微信登录二维码"
          >
        </template>
        <p
          v-if="operation.safeReason"
          role="status"
        >
          {{ bindingReason[operation.safeReason] }}
        </p>
        <div class="terminal-actions">
          <button
            :disabled="busy"
            @click="query()"
          >
            核对本轮{{ activity }}结果
          </button>
          <button
            v-if="!operation.verifyExisting && !operation.preparation"
            :disabled="busy"
            @click="rescan"
          >
            重新扫码
          </button>
          <button
            :disabled="busy"
            @click="cancel"
          >
            取消{{ activity }}
          </button>
        </div>
      </template>
      <template v-else-if="!denied">
        <div
          v-if="operation"
          role="status"
        >
          <p>
            {{
              operation.phase === "expired"
                ? `本轮${activity}已过期。`
                : operation.phase === "cancelled"
                  ? `本轮${activity}已取消。`
                  : `本轮${activity}未完成。`
            }}
          </p>
          <p v-if="operation.safeReason">
            {{ bindingReason[operation.safeReason] }}
          </p>
        </div>
        <button
          v-if="operation && awaitingReceipt(operation)"
          type="button"
          :disabled="busy"
          @click="query()"
        >
          刷新动作回执
        </button>
        <p
          v-else-if="bindingBlock && !relogin"
          role="status"
        >
          {{ bindingBlock }}
        </p>
        <div v-else-if="pendingInstanceId && !busy">
          <button @click="issue(pendingInstanceId)">
            核对原{{ activity }}请求
          </button>
        </div>
        <p
          v-else-if="terminal.connection !== 'online'"
          role="status"
        >
          {{
            terminal.connection === "offline"
              ? `终端离线。请在终端重新上线后发起${activity}。`
              : "终端连接待确认，请刷新终端状态。"
          }}
        </p>
        <p
          v-else-if="loadingInstances"
          role="status"
        >
          正在读取可绑定的企业微信实例…
        </p>
        <div v-else-if="listError">
          <p role="alert">
            暂时无法读取企业微信实例。
          </p>
          <button @click="loadInstances(instanceCursor)">
            重新读取
          </button>
        </div>
        <template v-else-if="relogin">
          <button
            v-if="recovery && !operation && !busy && message"
            type="button"
            @click="resume(relogin.instanceId, recovery.operationId, recovery.verifyExisting)"
          >
            核对原重新登录请求
          </button>
          <button
            v-if="reloginMismatch && operation && cleanupObservedAfter === undefined"
            type="button"
            :disabled="busy || !cleanupAvailable || recovery?.operationId !== operation.operationId"
            @click="$emit('cleanup', operation.operationId, $event)"
          >
            核对并退出本轮扫码账号
          </button>
          <p
            v-if="reloginMismatch && cleanupObservedAfter !== undefined && !readyToRetryRelogin"
            role="status"
          >
            等待终端报告企微已退出。原账号绑定保留。
          </p>
          <button
            v-if="!busy && readyToRetryRelogin && (!recovery || operation)"
            type="button"
            @click="issue(relogin.instanceId, undefined, false)"
          >
            重新发起登录
          </button>
          <button
            v-if="!busy && canVerifyExisting && (!recovery || operation)"
            type="button"
            @click="issue(relogin.instanceId, undefined, true)"
          >
            再次核验
          </button>
        </template>
        <template v-else-if="!busy && !rescanWaiting">
          <form
            v-if="selectable.length"
            class="terminal-actions"
            @submit.prevent="issue(selected)"
          >
            <label for="terminal-binding-instance">绑定企业</label>
            <select
              id="terminal-binding-instance"
              v-model="selected"
              required
            >
              <option
                disabled
                value=""
              >
                请选择企业
              </option>
              <option
                v-for="instance in selectable"
                :key="instance.instanceId"
                :value="instance.instanceId"
              >
                {{ enterpriseName(instance.corporationName) }}
              </option>
            </select>
            <button
              class="primary"
              type="submit"
              :disabled="!selected"
            >
              发起绑定
            </button>
          </form>
          <p
            v-else
            role="status"
          >
            当前页没有可绑定的企业微信实例。
          </p>
          <div
            v-if="instances?.nextCursor || instanceCursor"
            class="terminal-actions"
          >
            <button
              v-if="instanceCursor"
              @click="loadInstances()"
            >
              返回实例首页
            </button>
            <button
              v-if="instances?.nextCursor"
              @click="loadInstances(instances.nextCursor)"
            >
              下一页实例
            </button>
          </div>
        </template>
      </template>
      <div>
        <button
          type="button"
          autofocus
          @click="dialog?.close()"
        >
          关闭
        </button>
      </div>
    </section>
  </dialog>
</template>

<style scoped>
.terminal-login-qr {
  inline-size: min(16rem, 100%);
  block-size: auto;
}
select {
  max-inline-size: 100%;
  min-height: var(--control-height);
  font: inherit;
}
</style>
