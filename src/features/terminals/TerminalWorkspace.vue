<script setup lang="ts">
import {
  computed,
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
  TerminalAccessApi,
  TerminalBindingApi,
  WecomApi,
} from "../../api/mud";
import type { ChangeTerminalAccessData, GetTerminalResponse } from "maia-mud-client";
import AffectedTasksDialog from "../tasks/AffectedTasksDialog.vue";
import { createTerminalPage } from "./terminal-page";
import TerminalBindingDialog from "./TerminalBindingDialog.vue";
import TerminalReadinessFacts from "./TerminalReadinessFacts.vue";
import TerminalRevokeDialog from "./TerminalRevokeDialog.vue";

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  api?: WecomApi & Partial<TerminalBindingApi & NameApi & FixedTaskApi & AccountReadinessApi & TerminalAccessApi>;
  wecomNamesEnabled?: boolean;
}>();
const emit = defineEmits<{ openTask: [taskId: string]; openAccount: [accountId: string] }>();
const { getTerminal, changeTerminalAccess } = props.api ?? {};
const accessApi = getTerminal && changeTerminalAccess ? {
  get: (id: string, signal: globalThis.AbortSignal) =>
    props.controller.withAccess(signal, (token) => getTerminal(token, id, signal)),
  change: (id: string, input: ChangeTerminalAccessData["body"], signal: globalThis.AbortSignal) =>
    props.controller.withAccess(signal, (token) => changeTerminalAccess(token, id, input, signal)),
} : undefined;
const {
  result,
  loading,
  listError,
  pollingPaused,
  cursor,
  refresh,
  accessNotices,
  inaccessible,
  canChangeAccess,
  changeAccess,
  checkAccess,
  clearAccess,
  installerExpiresAt,
  installerError,
  installerExpired,
  installerProgress,
  issuing,
  issue,
  closeInstaller,
  dispose,
} = createTerminalPage(props.controller, accessApi);
const dialog = useTemplateRef("dialog");
const connection = { online: "在线", offline: "离线", unknown: "待确认" };
const accessAction = { pause: "暂停接入", resume: "恢复接入", revoke: "解除接入" };
const accessStatus = { registered: "已激活", paused: "已暂停", revoked: "已解除接入" };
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
const accessState = (terminal: GetTerminalResponse) =>
  terminal.access?.state ?? terminal.readiness?.registration ?? "registered";
const revoked = (terminal: GetTerminalResponse) => accessState(terminal) === "revoked";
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
const affectedTerminalId = ref<string>();
const affectedTerminal = computed(() =>
  result.value?.items.find(
    (item) => item.terminalId === affectedTerminalId.value,
  ),
);
const bindingTerminal = computed(() =>
  result.value?.items.find((item) =>
    item.terminalId === bindingTerminalId.value && !revoked(item),
  ),
);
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
    affectedTerminalId.value = undefined;
    revokeTarget.value = undefined;
    clearAccess();
  },
  { flush: "sync" },
);
watch(affectedTerminal, (terminal) => {
  if (!terminal) affectedTerminalId.value = undefined;
});

const revokeTarget = ref<{ terminalId: string; hostname: string; version: number }>();
const revokeCurrent = computed(() =>
  !!revokeTarget.value && canChangeAccess(revokeTarget.value.terminalId, {
    action: "revoke",
    expectedVersion: revokeTarget.value.version,
  }),
);
watch(result, (page) => {
  const id = revokeTarget.value?.terminalId;
  if (id && !page?.items.some((terminal) => terminal.terminalId === id))
    revokeTarget.value = undefined;
});

function act(terminal: GetTerminalResponse, action: AccessAction) {
  if (!terminal.access) return;
  const expectedVersion = terminal.access.version;
  if (!canChangeAccess(terminal.terminalId, { action, expectedVersion })) return;
  if (action !== "revoke") {
    void changeAccess(terminal.terminalId, { action, expectedVersion });
    return;
  }
  revokeTarget.value = {
    terminalId: terminal.terminalId,
    hostname: terminal.hostname,
    version: expectedVersion,
  };
}

function confirmRevoke(input: RevokeInput) {
  const id = revokeTarget.value?.terminalId;
  if (!id || !revokeCurrent.value) return;
  revokeTarget.value = undefined;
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

onMounted(() => void refresh());
onBeforeUnmount(dispose);
</script>

<template>
  <section class="intro">
    <h1>终端</h1>
    <p>通过 Celt 接入 Windows 电脑，查看连接、版本和本机能力。</p>
  </section>
  <section
    class="panel"
    aria-labelledby="terminals-title"
  >
    <div class="panel-heading terminal-heading">
      <h2 id="terminals-title">
        已接入终端
      </h2>
      <button
        class="primary"
        @click="addTerminal"
      >
        添加终端
      </button>
    </div>
    <div
      v-if="loading && !result && !listError"
      class="notice"
      role="status"
    >
      正在读取终端…
    </div>
    <div
      v-if="loading && !result && !listError"
      class="skeleton"
      aria-hidden="true"
    />
    <div
      v-if="listError"
      class="notice warning"
      role="alert"
    >
      <p>
        {{
          result
            ? "暂时无法刷新终端，以下显示上次读取的状态。"
            : "暂时无法读取终端，请重试。"
        }}
      </p>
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
    <div
      v-if="result?.items.length"
      class="terminal-list"
    >
      <article
        v-for="terminal in result.items"
        :key="terminal.terminalId"
        class="terminal-card"
        :data-terminal-id="terminal.terminalId"
      >
        <div class="terminal-title">
          <h3>{{ terminal.hostname }}</h3>
        </div>
        <dl class="terminal-facts">
          <div>
            <dt>接入状态</dt>
            <dd><span class="pill">{{ accessStatus[accessState(terminal)] }}</span></dd>
          </div>
          <div>
            <dt>终端类型</dt>
            <dd>
              {{ terminal.terminalType === "sandbox" ? "沙箱终端" : "个人终端" }}
            </dd>
          </div>
          <div>
            <dt>终端 ID</dt>
            <dd>{{ terminal.terminalId }}</dd>
          </div>
          <div>
            <dt>连接状态</dt>
            <dd>{{ connection[terminal.connection] }}</dd>
          </div>
          <div>
            <dt>最后在线</dt>
            <dd>
              <time
                v-if="terminal.lastSeenAt"
                :datetime="terminal.lastSeenAt"
              >{{ dateFormat.format(new Date(terminal.lastSeenAt)) }}</time>
              <template v-else>
                待确认
              </template>
            </dd>
          </div>
          <div>
            <dt>Celt 版本</dt>
            <dd>{{ terminal.celtVersion ?? "待确认" }}</dd>
          </div>
          <div>
            <dt>Windows 版本</dt>
            <dd>{{ terminal.windowsVersion ?? "待确认" }}</dd>
          </div>
          <div>
            <dt>主屏分辨率</dt>
            <dd v-if="terminal.resolution">
              {{ terminal.resolution.width }} × {{ terminal.resolution.height }}
              <p class="muted">
                上报于 <time :datetime="terminal.resolution.observedAt">{{
                  dateFormat.format(new Date(terminal.resolution.observedAt))
                }}</time>
              </p>
            </dd>
            <dd v-else>
              未上报
            </dd>
          </div>
          <TerminalReadinessFacts
            :terminal="terminal"
            :current="!listError && !pollingPaused"
          />
          <div>
            <dt>本机能力</dt>
            <dd v-if="terminal.capabilities.length">
              <ul class="terminal-capabilities">
                <li
                  v-for="capability in terminal.capabilities"
                  :key="capability"
                >
                  {{
                    capability === "wecom.send_message"
                      ? "发送文本消息"
                      : capability
                  }}
                </li>
              </ul>
            </dd>
            <dd v-else>
              {{
                terminal.connection === "unknown" ? "待确认" : "暂无已上报能力"
              }}
            </dd>
          </div>
        </dl>
        <p
          v-if="
            accessState(terminal) === 'paused' || revoked(terminal) ||
              (terminal.connection !== 'unknown' && !terminal.eligible)
          "
          class="notice warning terminal-eligibility"
        >
          当前不能执行任务。<template
            v-if="terminal.minimumCeltVersion && accessState(terminal) === 'registered'"
          >
            最低 Celt 版本为 {{ terminal.minimumCeltVersion }}。
          </template>
        </p>
        <template v-if="revoked(terminal)">
          <p class="notice">
            如需重新接入，请从「添加终端」重新下载新版专属 ZIP，解压后双击 Celt.exe。
          </p>
          <div
            v-if="terminal.access?.revocation"
            class="table-scroll"
          >
            <table aria-label="接入变更记录">
              <thead>
                <tr>
                  <th scope="col">
                    解除时间
                  </th>
                  <th scope="col">
                    操作人 ID
                  </th>
                  <th scope="col">
                    解除原因
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <time :datetime="terminal.access.revocation.changedAt">{{
                      dateFormat.format(new Date(terminal.access.revocation.changedAt))
                    }}</time>
                  </td>
                  <td>{{ terminal.access.revocation.operatorUserId }}</td>
                  <td>{{ terminal.access.revocation.reason }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <div
          v-if="accessNotices.get(terminal.terminalId)"
          class="notice"
          role="status"
        >
          <p>{{ noticeText(accessNotices.get(terminal.terminalId)!) }}</p>
          <p
            v-if="accessNotices.get(terminal.terminalId)?.requestId"
            class="muted"
          >
            关联编号：{{ accessNotices.get(terminal.terminalId)?.requestId }}
          </p>
        </div>
        <div class="actions">
          <template v-if="accessApi && terminal.access && !revoked(terminal)">
            <button
              v-for="action in terminal.access.allowedActions"
              :key="action"
              :disabled="!canChangeAccess(terminal.terminalId, {
                action, expectedVersion: terminal.access.version,
              })"
              @click="act(terminal, action)"
            >
              {{ accessAction[action] }}
            </button>
          </template>
          <button
            v-if="accessNotices.get(terminal.terminalId)?.phase === 'unverified'"
            @click="checkAccess(terminal.terminalId)"
          >
            核对接入状态
          </button>
          <button
            v-if="bindingApi && !revoked(terminal)"
            @click="bindingTerminalId = terminal.terminalId"
          >
            绑定企微账号
          </button>
          <button
            v-if="api?.listAffectedFixedTasks"
            @click="affectedTerminalId = terminal.terminalId"
          >
            查看受影响任务
          </button>
        </div>
      </article>
    </div>
    <div
      v-else-if="result && !listError"
      class="notice"
    >
      <p>暂无终端。选择“添加终端”开始接入。</p>
    </div>
    <p
      v-if="pollingPaused && result && !listError"
      class="notice muted"
      role="status"
    >
      自动刷新已暂停，当前显示上次读取的状态。可手动刷新终端。
    </p>
    <div class="notice terminal-actions">
      <button
        :disabled="loading"
        @click="refresh()"
      >
        刷新终端
      </button>
      <button
        v-if="cursor"
        :disabled="loading"
        @click="refresh(null)"
      >
        返回首页
      </button>
      <button
        v-if="result?.nextCursor"
        :disabled="loading"
        @click="refresh(result.nextCursor)"
      >
        下一页
      </button>
    </div>
    <p
      v-if="result?.nextCursor"
      class="notice muted"
    >
      新接入的终端显示在列表末尾，可翻页查看。
    </p>
  </section>

  <TerminalBindingDialog
    v-if="bindingTerminal && bindingApi"
    :key="bindingTerminal.terminalId"
    :terminal="bindingTerminal"
    :api="bindingApi"
    :controller="controller"
    :get-bound-name="wecomNamesEnabled ? api?.getTerminalBindingNameConfig : undefined"
    :account-readiness-available="typeof api?.getAccountReadiness === 'function'"
    @open-account="emit('openAccount', $event)"
    @close="bindingTerminalId = undefined"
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
    :scope-label="affectedTerminal.hostname"
    @open-task="emit('openTask', $event)"
    @close="affectedTerminalId = undefined"
  />

  <TerminalRevokeDialog
    v-if="revokeTarget"
    :target="revokeTarget"
    :current="revokeCurrent"
    @confirm="confirmRevoke"
    @close="revokeTarget = undefined"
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
