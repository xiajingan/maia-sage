<script setup lang="ts">
import Button from "primevue/button";
import QRCode from "qrcode";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import type { WecomApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { createWecomPage } from "./wecom-page";
import {
  corporationLabel,
  hasConfirmedWecomInstallation,
} from "./corporation-label";
import { installationStatus, syncLabels } from "./wecom-status";
const props = defineProps<{
  api: WecomApi;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  operationId?: string;
}>();
const emit = defineEmits<{
  operation: [id: string];
  contacts: [instanceId: string];
  instance: [instanceId: string];
}>();
const page = createWecomPage({
  api: props.api,
  session: props.session,
  pollMember: true,
});
const { state } = page;
const manager = computed(
  () => props.session.state.session?.membership.role === "manager",
);
const inWorkspace = computed(
  () => props.session.state.session?.rootWorkspace.id === props.workspaceId,
);
const canStartInstallation = computed(page.canStartInstallation);
const showInstances = computed(
  () =>
    !canStartInstallation.value ||
    Boolean(state.instances?.items.length) ||
    state.operation?.phase === "completed",
);
const showInstallationPanel = computed(
  () =>
    canStartInstallation.value ||
    state.busy ||
    Boolean(state.operationId || state.unknownStart || state.message),
);
const phases = {
  awaiting_authorization: "等待企微授权",
  awaiting_verification: "接入待核对",
  completed: "企业微信已接入",
  expired: "本次接入已过期",
  restricted: "接入受限",
  failed: "接入未完成",
};
const phaseTone = {
  awaiting_authorization: "info",
  awaiting_verification: "warning",
  completed: "success",
  expired: "warning",
  restricted: "warning",
  failed: "danger",
} as const satisfies Record<keyof typeof phases, string>;
const reason = computed(() => {
  switch (state.operation?.safeReason) {
    case "administrator_identity_required":
      return "应用授权已收到，还需在本次操作中核验企业管理员身份。";
    case "scope_reverification_required":
      return "原实例已恢复绑定，授权范围仍需重新核对。";
    case "exchange_result_unknown":
    case "exchange_unknown":
    case "exchange_in_progress":
      return "外部授权结果尚未核实，请查询原操作。";
    case "recovery_source_expired":
    case "recovery_source_unavailable":
      return "已保存结果已不可核验，请重新取得可信授权。";
    default:
      if (
        state.source?.safeReason === "recovery_source_expired" ||
        state.source?.safeReason === "recovery_source_unavailable"
      )
        return "已保存结果已不可核验，请重新取得可信授权。";
      return state.operation?.safeReason
        ? "本次接入尚有条件需要核对，请按当前允许的下一步继续。"
        : undefined;
  }
});
const identityRound = computed(
  () =>
    state.operation?.launch?.kind === "member" &&
    (state.kind === "recovery" ||
      state.operation.safeReason === "administrator_identity_required"),
);
const launchUrl = computed(() =>
  identityRound.value || canStartInstallation.value
    ? page.authorizationUrl()
    : undefined,
);
const memberLaunch = computed(() => launchUrl.value && identityRound.value);
const memberInstallUrl = computed(() =>
  state.operation?.launch?.kind === "member" && !identityRound.value
    ? launchUrl.value
    : undefined,
);
const memberCode = useTemplateRef("memberCode");
const memberCodeError = ref(false);
watch([memberCode, memberInstallUrl], async ([canvas, url], _, onCleanup) => {
  memberCodeError.value = false;
  if (!canvas || !url) return;
  let active = true;
  onCleanup(() => {
    active = false;
  });
  try {
    await QRCode.toCanvas(canvas, url, { scale: 5 });
  } catch {
    if (active) memberCodeError.value = true;
  }
});
const canRecover = computed(
  () =>
    !state.mustQuery &&
    !state.unknownRecovery &&
    (state.operation?.nextAction === "recover" ||
      state.source?.nextAction === "recover"),
);
const onlyInstance = computed(() =>
  !state.instanceCursor &&
  !state.instances?.nextCursor &&
  state.instances?.items.length === 1
    ? state.instances.items[0]
    : undefined,
);
const showOperationCheck = computed(
  () =>
    !state.memberTracking ||
    state.mustQuery ||
    state.memberCheckPaused ||
    (state.operation?.phase === "awaiting_verification" &&
      state.operation.safeReason === "administrator_identity_required"),
);
watch(
  () => [state.operation?.operationId, state.operation?.phase] as const,
  ([id, phase], [previousId, previousPhase]) => {
    if (id && id !== previousId) emit("operation", id);
    if (phase === "completed" && previousPhase !== "completed")
      void page.refreshInstances("");
  },
);
async function resumeRoute(id?: string) {
  if (!inWorkspace.value) return;
  await page.resume(id);
  if (!state.instances && !state.listError) await page.refreshInstances();
}
watch(
  () => props.operationId,
  (id, previous) => {
    if ((id && id !== state.operation?.operationId) || (!id && previous))
      void resumeRoute(id);
  },
);
onMounted(() => resumeRoute(props.operationId));
onBeforeUnmount(page.dispose);
</script>
<template>
  <PageHeader title="企业微信接入">
    <template
      v-if="inWorkspace && !state.forbidden && showInstances"
      #actions
    >
      <Button
        :label="state.listError ? '重试读取实例' : '刷新实例'"
        severity="secondary"
        outlined
        :disabled="state.listBusy || state.busy"
        @click="page.refreshInstances()"
      />
    </template>
  </PageHeader>
  <section
    v-if="!inWorkspace || state.forbidden"
    class="panel notice warning"
    role="alert"
  >
    <h2>无法访问此接入</h2>
    <p>{{ state.message ?? "请回到当前个人工作空间核对入口。" }}</p>
  </section>
  <template v-else>
    <section
      v-if="showInstances"
      class="panel wecom-instances"
      aria-labelledby="instances-title"
      :aria-busy="state.listBusy"
    >
      <div class="panel-heading terminal-heading">
        <h2 id="instances-title">
          {{
            onlyInstance && hasConfirmedWecomInstallation(onlyInstance)
              ? "已接入的企业"
              : "企业微信实例"
          }}
        </h2>
      </div>
      <div
        v-if="state.listBusy && !state.instances"
        class="notice"
        role="status"
      >
        <StatusText
          label="正在读取企微实例…"
          tone="info"
        />
      </div>
      <div
        v-if="state.listBusy && !state.instances"
        class="skeleton"
        aria-hidden="true"
      />
      <p
        v-if="state.listError"
        class="notice warning"
        role="alert"
      >
        {{ state.listError
        }}{{ state.instances ? " 当前保留上次读取的实例状态。" : "" }}
      </p>
      <div
        v-if="state.instances?.items.length"
        class="terminal-list"
      >
        <article
          v-for="instance in state.instances.items"
          :key="instance.instanceId"
          class="terminal-card"
          :data-instance-id="instance.instanceId"
        >
          <div class="terminal-title">
            <h3>
              {{ corporationLabel(instance) }}
            </h3>
            <StatusText v-bind="installationStatus(instance)" />
          </div>
          <dl class="terminal-facts">
            <div v-if="!onlyInstance && instance.corporationId">
              <dt>实例编号</dt>
              <dd>{{ instance.instanceId }}</dd>
            </div>
            <div v-if="instance.currentUserWecomBound !== undefined">
              <dt>我的企微身份</dt>
              <dd>
                {{ instance.currentUserWecomBound ? "已绑定" : "未确认绑定" }}
              </dd>
            </div>
            <div>
              <dt>通讯录</dt>
              <dd>{{ syncLabels[instance.sync] }}</dd>
            </div>
            <div>
              <dt>授权范围</dt>
              <dd>
                {{
                  instance.scope.completeness === "verified"
                    ? "当前范围已核实"
                    : "范围待核对"
                }}
              </dd>
            </div>
            <div>
              <dt>最近可信时间</dt>
              <dd>
                {{
                  instance.scope.lastTrustedAt
                    ? new Date(instance.scope.lastTrustedAt).toLocaleString(
                      "zh-CN",
                    )
                    : "尚未建立可信记录"
                }}
              </dd>
            </div>
          </dl>
          <div class="actions">
            <Button
              v-if="onlyInstance"
              label="查看内部联系人"
              @click="emit('contacts', instance.instanceId)"
            />
            <Button
              v-else
              label="查看接入详情"
              severity="secondary"
              outlined
              @click="emit('instance', instance.instanceId)"
            />
          </div>
        </article>
      </div>
      <p
        v-else-if="state.instances && !state.listError"
        class="notice"
      >
        {{
          state.instanceCursor
            ? "当前页没有更多企微实例。"
            : "当前空间暂无企微实例。"
        }}
      </p>
      <div
        v-if="state.instances?.nextCursor || state.instanceCursor"
        class="notice terminal-actions"
      >
        <Button
          v-if="state.instances?.nextCursor"
          severity="secondary"
          outlined
          :disabled="state.listBusy"
          @click="
            page.refreshInstances(state.instances.nextCursor ?? undefined)
          "
        >
          下一页实例
        </Button><Button
          severity="secondary"
          outlined
          :disabled="state.listBusy"
          @click="page.refreshInstances('')"
        >
          返回实例首页
        </Button>
      </div>
    </section>
    <section
      v-if="showInstallationPanel"
      class="panel wecom-install"
      aria-labelledby="install-title"
      :aria-busy="state.busy"
    >
      <div class="panel-heading">
        <h2 id="install-title">
          {{
            state.operation
              ? "本次接入"
              : canStartInstallation && !state.retrySourceId
                ? "企业微信尚未接入"
                : "接入当前空间"
          }}
        </h2>
      </div>
      <div class="notice">
        <p
          v-if="state.busy && !state.operation"
          role="status"
        >
          <StatusText
            label="正在核对本次接入…"
            tone="info"
          />
        </p>
        <div
          v-if="state.message"
          class="notice warning"
          role="alert"
        >
          <p>{{ state.message }}</p>
          <p
            v-if="state.requestId"
            class="muted"
          >
            关联编号：{{ state.requestId }}
          </p>
        </div>
        <template v-if="state.operation">
          <h3 aria-live="polite">
            <StatusText
              :label="phases[state.operation.phase]"
              :tone="phaseTone[state.operation.phase]"
            />
          </h3>
          <p v-if="reason">
            {{ reason }}
          </p>
          <p class="muted">
            操作编号：{{ state.operation.operationId }} · 到期时间
            <time
              :datetime="new Date(state.operation.expiresAt).toISOString()"
            >{{
              new Date(state.operation.expiresAt).toLocaleString("zh-CN")
            }}</time>
          </p>
          <template v-if="memberInstallUrl">
            <p v-if="!memberCodeError">
              用手机企业微信扫码并确认授权。本页会自动检查接入进展。
            </p>
            <canvas
              v-show="!memberCodeError"
              ref="memberCode"
              class="member-authorization-code"
              role="img"
              aria-label="成员授权二维码"
              width="240"
              height="240"
            />
            <p
              v-if="memberCodeError"
              role="status"
            >
              二维码暂不可用。可刷新重试，或用下方链接在手机企业微信内继续授权。
            </p>
          </template>
          <div class="terminal-actions">
            <Button
              v-if="memberLaunch"
              :disabled="state.busy"
              @click="page.copyIdentityLink()"
            >
              复制管理员身份核验链接
            </Button>
            <Button
              v-if="launchUrl"
              as="a"
              :href="launchUrl"
              target="_blank"
              rel="noopener noreferrer"
              severity="secondary"
              outlined
              :label="state.operation.launch?.kind === 'admin'
                ? '打开管理员授权入口'
                : state.operation.safeReason === 'administrator_identity_required'
                  ? '核验管理员身份'
                  : '在企业微信内继续授权'"
            />
            <Button
              v-if="showOperationCheck"
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="page.query()"
            >
              {{ state.memberTracking ? "再次检查本次接入" : "查询原操作" }}
            </Button>
            <Button
              v-if="
                state.operation.nextAction === 'complete' &&
                  !state.mustQuery &&
                  (!state.memberTracking ||
                    state.operation.safeReason ===
                    'administrator_identity_required')
              "
              :disabled="state.busy"
              @click="page.complete()"
            >
              核对并完成接入
            </Button>
            <Button
              v-if="canRecover"
              :disabled="state.busy"
              @click="page.recover()"
            >
              {{
                state.kind === "recovery"
                  ? "重新核验管理员身份"
                  : "使用已保存结果重新核验管理员身份"
              }}
            </Button>
            <Button
              v-if="state.unknownRecovery"
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="page.retryRecovery()"
            >
              核对原核验请求
            </Button>
            <Button
              v-if="page.canPrepareInstallation()"
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="page.newOperation()"
            >
              {{ state.memberTracking ? "重新授权" : "准备重新发起" }}
            </Button>
            <Button
              v-if="
                state.operation.instanceId &&
                  !state.instances?.items.some(
                    (instance) =>
                      instance.instanceId === state.operation?.instanceId,
                  )
              "
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="emit('contacts', state.operation.instanceId)"
            >
              查看内部联系人
            </Button>
          </div>
          <p
            v-if="state.memberCheckPaused"
            role="status"
          >
            自动检查已暂停。可再次检查本次接入。
          </p>
          <p
            v-if="state.unknownRecovery"
            class="muted"
          >
            查询只核对原请求；选择“核对原核验请求”时，未找到结果才重试相同请求，不会重新安装。
          </p>
          <p
            v-if="state.launchExpired && state.kind === 'recovery'"
            class="muted"
          >
            本轮身份核验已过期，请查询原操作后按当前允许的入口重新核验。
          </p>
          <p
            v-if="canRecover"
            class="muted"
          >
            只重新核验管理员身份，不会重新安装。
          </p>
          <template v-if="memberLaunch">
            <p class="muted">
              保留此电脑页面与当前 Maia
              登录；把此链接交给本次企业管理员，在手机企业微信内打开完成身份核验，无需在手机登录
              Maia。完成后回到此电脑查询原操作。
            </p>
            <p
              v-if="state.handoffMessage"
              role="status"
            >
              {{ state.handoffMessage }}
            </p>
            <label v-if="state.handoffFallback">管理员身份核验链接（只读）<input
              :value="launchUrl"
              readonly
              @focus="($event.target as HTMLInputElement).select()"
            ></label>
          </template>
          <p
            v-else-if="launchUrl && !memberInstallUrl"
            class="muted"
          >
            在新窗口完成企微授权后，回到此页查询原操作。刷新此页不会再次提交安装邀请。
          </p>
        </template>
        <template v-else-if="state.operationId">
          <p>
            原操作 {{ state.operationId }} 的当前结果尚未读取，请核对原操作。
          </p>
          <div>
            <Button
              v-if="state.unknownRecovery"
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="page.retryRecovery()"
            >
              核对原核验请求
            </Button>
            <Button
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="page.query()"
            >
              查询原操作
            </Button>
          </div>
        </template>
        <template v-else-if="state.unknownStart">
          <p>正在保留原发起请求，不会自动建立另一次接入。</p>
          <div>
            <Button
              v-if="!state.retrySourceId || canStartInstallation"
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="page.retryStart()"
            >
              核对原发起请求
            </Button>
          </div>
        </template>
        <template v-else-if="canStartInstallation && manager">
          <p>使用成员扫码，或由企业管理员授权。</p>
          <div class="terminal-actions">
            <Button
              :disabled="state.busy"
              @click="page.start('member')"
            >
              成员扫码接入
            </Button><Button
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="page.start('admin')"
            >
              管理员接入
            </Button>
          </div>
        </template>
        <p v-else-if="canStartInstallation">
          只有当前空间管理者可以发起接入。
        </p>
      </div>
    </section>
  </template>
</template>

<style scoped>
.wecom-instances + .wecom-install {
  margin-block-start: var(--space-5);
}
.wecom-install {
  overflow-wrap: anywhere;
}
.wecom-install h3 {
  margin: 0;
}
.wecom-install input {
  display: block;
  inline-size: 100%;
  max-inline-size: var(--reading-width);
}
.member-authorization-code {
  display: block;
  max-inline-size: 100%;
  block-size: auto;
  margin-block-end: var(--space-3);
}
</style>
