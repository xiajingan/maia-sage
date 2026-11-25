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
  TerminalBindingApi,
  WecomApi,
} from "../../api/mud";
import AffectedTasksDialog from "../tasks/AffectedTasksDialog.vue";
import { createTerminalPage } from "./terminal-page";
import TerminalBindingDialog from "./TerminalBindingDialog.vue";
import TerminalReadinessFacts from "./TerminalReadinessFacts.vue";

const props = defineProps<{
  controller: ReturnType<typeof createSessionController>;
  api?: WecomApi & Partial<TerminalBindingApi & NameApi & FixedTaskApi & AccountReadinessApi>;
  wecomNamesEnabled?: boolean;
}>();
const emit = defineEmits<{ openTask: [taskId: string]; openAccount: [accountId: string] }>();
const {
  result,
  loading,
  listError,
  pollingPaused,
  cursor,
  refresh,
  installerExpiresAt,
  installerError,
  installerExpired,
  issuing,
  issue,
  closeInstaller,
  dispose,
} = createTerminalPage(props.controller);
const dialog = useTemplateRef("dialog");
const connection = { online: "在线", offline: "离线", unknown: "待确认" };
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
    item.terminalId === bindingTerminalId.value && item.readiness?.registration !== "revoked",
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
  },
  { flush: "sync" },
);
watch(affectedTerminal, (terminal) => {
  if (!terminal) affectedTerminalId.value = undefined;
});

function addTerminal() {
  dialog.value?.showModal();
}

async function downloadInstaller() {
  const archive = await issue();
  if (!archive || !dialog.value?.open) return;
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
    <p>接入装有 Celt 的 Windows 电脑，查看连接、版本和本机能力。</p>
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
          <span class="pill">{{
            terminal.readiness?.registration === "revoked" ? "已撤销" : "已激活"
          }}</span>
        </div>
        <dl class="terminal-facts">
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
            terminal.readiness?.registration === 'revoked' ||
              (terminal.connection !== 'unknown' && !terminal.eligible)
          "
          class="notice warning terminal-eligibility"
        >
          当前不能执行任务。<template v-if="terminal.minimumCeltVersion">
            最低 Celt 版本为 {{ terminal.minimumCeltVersion }}。
          </template>
        </p>
        <div
          v-if="
            api?.listAffectedFixedTasks ||
              (bindingApi && terminal.readiness?.registration !== 'revoked')
          "
          class="actions"
        >
          <button
            v-if="bindingApi && terminal.readiness?.registration !== 'revoked'"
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
      <p>在要接入的 Windows 电脑上下载并解压专属安装包，运行 Install-Celt.exe。安装后启动 Celt，电脑会自动登记到当前工作空间。</p>
      <p
        v-if="issuing"
        role="status"
      >
        正在下载专属安装包…
      </p>
      <template v-if="installerExpiresAt">
        <p>
          请在
          <time :datetime="installerExpiresAt">{{
            dateFormat.format(new Date(installerExpiresAt))
          }}</time>
          前启动 Celt 完成登记。
        </p>
        <p class="muted">
          此安装包只用于接入你的个人终端，请勿转发。
        </p>
      </template>
      <div
        v-if="installerExpired || installerError"
        role="alert"
      >
        <p>
          {{
            installerExpired
              ? "安装包已过期，请重新下载。"
              : "暂时无法下载安装包，请重试。"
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
          {{ installerExpiresAt || installerExpired ? "重新下载" : "下载专属安装包" }}
        </button>
      </div>
    </div>
  </dialog>
</template>
