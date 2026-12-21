<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from "vue";
import type { WecomExitOperation } from "../../api/mud";

const props = defineProps<{
  name: string;
  mode: WecomExitOperation["mode"];
  operation?: WecomExitOperation;
  busy?: boolean;
  issue?: { message: string; requestId?: string };
  rejected?: boolean;
  canManage: boolean;
}>();
const emit = defineEmits<{ confirm: [digest: string]; check: []; close: [acknowledgeUnknown?: boolean] }>();
const dialog = useTemplateRef("dialog");
const loadedImage = useTemplateRef("evidenceImage");
const imageState = shallowRef<{ digest: string; loaded: boolean }>();
const title = computed(() => ({
  exit: "退出企微",
  unbind_and_exit: "解绑并退出企微",
  relogin_cleanup: "退出本轮扫码的企微账号",
})[props.mode]);
const phase = computed(() => props.operation?.phase ?? "preparing");
const evidence = computed(() => props.canManage && phase.value === "awaiting_confirmation"
  ? props.operation?.evidence : undefined);
const imageReady = computed(() => imageState.value?.digest === evidence.value?.digest && imageState.value?.loaded);
const imageFailed = computed(() => imageState.value?.digest === evidence.value?.digest && imageState.value?.loaded === false);
const unknownExit = computed(() => props.mode === "exit" && !props.issue && phase.value === "unknown");
const acknowledge = computed(() => props.rejected || (!props.issue && ["completed", "failed", "cancelled"].includes(phase.value)));
const shouldCheck = computed(() => !props.rejected && (Boolean(props.issue) || phase.value === "unknown"));
const canConfirm = computed(() => !props.busy && (acknowledge.value || shouldCheck.value || (evidence.value && imageReady.value)));
const status = computed(() => ({
  preparing: "正在获取终端上的企微登录身份…",
  awaiting_confirmation: evidence.value ? "请核对截图中的公司名称、用户名和头像。" : "当前无法核对登录身份。",
  executing: "Celt 正在退出企业微信…",
  completed: props.mode === "exit"
    ? "企业微信退出成功。终端上报登录窗口后，请在终端列表另点「绑定企微账号」。"
    : "企业微信已退出。",
  failed: "企业微信退出未完成。",
  unknown: unknownExit.value
    ? "退出结果未知，请人工核对终端上的企微。点击「我已知晓」后，等待新的窗口状态，再决定是否继续。"
    : "尚未确认企业微信是否已退出。点击「确认」可查询原操作。",
  cancelled: props.mode === "exit" ? "退出已取消。再次操作前请先返回企微主窗口。" : "退出操作已取消。",
})[phase.value]);
const reasonText: Record<string, string> = {
  UNBIND_NOT_CONFIRMED: "暂时无法确认账号是否已解绑，请核对终端的绑定状态。",
  CONFIRMATION_EXPIRED: "身份确认已过期，请重新发起操作。",
  TERMINAL_ACCESS_CHANGED: "终端接入状态或管理权限已变化。",
  TERMINAL_SESSION_CHANGED: "终端上的会话发生了变化。",
  DEVICE_EXIT_FAILED: "Celt 未能完成退出，请核对终端状态。",
  EXIT_RESULT_UNVERIFIED: "终端尚未回报已退出。",
  EXIT_EXPIRED: "退出操作已过期。",
  TERMINAL_EXIT_UNSUPPORTED: "当前 Celt 版本尚不支持从 Sage 退出企业微信。",
  SIGN_OUT_TARGET_UNVERIFIED: "Celt 未能核对当前企微身份或退出控件。",
  SIGN_OUT_CLAIM_REFUSED: "Celt 未取得本次退出授权。",
  SIGN_OUT_AUTHORIZATION_REFUSED: "本次退出授权已失效。",
  SIGN_OUT_RESULT_UNCONFIRMED: "Celt 尚未核对到企微待登录页面。",
};
const reason = computed(() => {
  const code = props.operation?.reason;
  return code && (Object.hasOwn(reasonText, code) ? reasonText[code] : "请核对终端状态后查看退出操作。");
});

function recordImageLoad(event: globalThis.Event, loaded: boolean) {
  const current = evidence.value;
  if (current && event.currentTarget instanceof globalThis.HTMLImageElement && event.currentTarget.src === current.imageDataUrl) {
    imageState.value = { digest: current.digest, loaded };
  }
}

function confirm() {
  if (!canConfirm.value) return;
  if (unknownExit.value) {
    emit("close", true);
    return;
  }
  if (acknowledge.value) {
    emit("close");
    return;
  }
  if (shouldCheck.value) {
    emit("check");
    return;
  }
  const image = loadedImage.value;
  if (!props.busy && evidence.value && imageReady.value && image?.complete && image.naturalWidth > 0 && image.src === evidence.value.imageDataUrl) {
    emit("confirm", evidence.value.digest);
  }
}

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog
    ref="dialog"
    class="panel terminal-dialog"
    aria-labelledby="terminal-wecom-exit-title"
    @cancel.prevent="emit('close')"
  >
    <div class="notice">
      <h2 id="terminal-wecom-exit-title">
        {{ title }}
      </h2>
      <p>终端「{{ name }}」</p>
      <p
        v-if="!rejected"
        role="status"
      >
        {{ status }}
      </p>
      <p v-if="mode === 'unbind_and_exit' && operation">
        企微账号绑定：{{ operation.unbound ? "已解绑" : "本次操作尚未解绑" }}
      </p>
      <p v-if="mode === 'exit' && evidence">
        确认后将退出截图中的企微账号。退出后不会自动发起绑定。
      </p>
      <p v-if="mode === 'relogin_cleanup'">
        当前操作保留原企微账号绑定。
      </p>
      <p v-if="reason">
        {{ reason }}
      </p>
      <img
        v-if="evidence"
        ref="evidenceImage"
        :key="evidence.digest"
        class="terminal-exit-evidence"
        :src="evidence.imageDataUrl"
        alt="终端上当前登录的企微身份"
        @load="recordImageLoad($event, true)"
        @error="recordImageLoad($event, false)"
      >
      <p
        v-if="imageFailed"
        role="alert"
      >
        身份截图无法读取，请取消操作后重新发起。
      </p>
      <p
        v-if="!rejected && !canManage && ['preparing', 'awaiting_confirmation'].includes(phase)"
        role="alert"
      >
        {{ mode === "relogin_cleanup" ? "当前无法确认终端管理权限，请核对终端列表。" : "退出条件已变化，请重新核对终端登录、账号绑定和管理权限。" }}
      </p>
      <p
        v-if="issue"
        role="alert"
      >
        {{ issue.message }}
        <span v-if="issue.requestId">关联编号 {{ issue.requestId }}</span>
      </p>
      <div class="terminal-actions">
        <button
          type="button"
          autofocus
          @click="emit('close')"
        >
          {{ unknownExit ? "稍后处理" : "取消" }}
        </button>
        <button
          type="button"
          :class="{ 'terminal-danger-action': evidence && !issue }"
          :disabled="!canConfirm"
          @click="confirm"
        >
          {{ unknownExit ? "我已知晓" : "确认" }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.terminal-exit-evidence {
  display: block;
  max-inline-size: 100%;
  max-block-size: 12rem;
  object-fit: contain;
}
</style>
