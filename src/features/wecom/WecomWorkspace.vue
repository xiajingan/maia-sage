<script setup lang="ts">
import ResourceColumns from "../../ui/ResourceColumns.vue";
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import type { AutomationCatalogApi } from "../../api/automation-catalog";
import Button from "primevue/button";
import QRCode from "qrcode";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import type { WecomApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import ListToolbar from "../../ui/ListToolbar.vue";
import CursorPagination from "../../ui/CursorPagination.vue";
import { withPaginationFocus, type ListPosition } from "../../ui/pagination-focus";
import ResourceRow from "../../ui/ResourceRow.vue";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
import { createWecomPage } from "./wecom-page";
import { corporationLabel, hasConfirmedWecomInstallation } from "./corporation-label";
import WecomOperations from "../actions/WecomOperations.vue";
import WecomInstallationFacts from "./WecomInstallationFacts.vue";
import { installationStatus } from "./wecom-status";
const props = defineProps<{
  api: WecomApi & {work?:AutomationCatalogApi};
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  returnOperationId?: string;
  operationId?: string;
  returnPosition?: ListPosition;
}>();
const emit = defineEmits<{
  operation: [id: string];
  contacts: [instanceId: string];
  terminals: [event: globalThis.MouseEvent];
  operationSource: [event: globalThis.MouseEvent, path: string, itemId: string];
  instance: [instanceId: string, position?: ListPosition];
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
const showInstallChoices = computed(
  () =>
    canStartInstallation.value &&
    !state.operationId &&
    !state.unknownStart,
);
const showInstallationPanel = computed(
  () =>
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
const currentInstallation = computed(() => {
  if (state.instanceCursor || state.instances?.nextCursor) return undefined;
  const items = state.instances?.items;
  if (items?.length === 1) return items[0];
  const current = items?.filter(({ status }) => status !== "disabled");
  return current?.length === 1 ? current[0] : undefined;
});
const needsInstallationReview = computed(
  () =>
    !currentInstallation.value &&
    Boolean(
      state.instanceCursor ||
        state.instances?.nextCursor ||
        state.instances?.items.length ||
        (state.instances && state.operation?.phase === "completed"),
    ),
);
const instanceSearch = ref(props.returnPosition?.search ?? "");
const reviewOnly = ref(props.returnPosition?.attentionOnly ?? false);
const instanceList = useTemplateRef("instanceList");
const installationPanel = useTemplateRef("installationPanel");
function openInstance(instanceId: string, fromRow: boolean) {
  emit("instance", instanceId, {
    itemId: fromRow ? instanceId : "installation-" + instanceId,
    cursor: state.instanceCursor,
    search: instanceSearch.value,
    attentionOnly: reviewOnly.value,
  });
}
const visibleInstances = computed(() => {
  const q = instanceSearch.value.trim().toLocaleLowerCase();
  return (state.instances?.items ?? []).filter(instance =>
    (!reviewOnly.value || installationStatus(instance).tone === "warning") &&
    corporationLabel(instance).toLocaleLowerCase().includes(q));
});
function turnInstancePage(cursor: string) {
  return withPaginationFocus(() => page.refreshInstances(cursor), () => instanceList.value);
}
const appStatus = computed(() => {
  const installation = currentInstallation.value;
  if (installation)
    return hasConfirmedWecomInstallation(installation)
      ? ({ label: "已安装", tone: "success" } as const)
      : installationStatus(installation);
  if (state.listError) return { label: "状态暂不可用", tone: "warning" } as const;
  if (needsInstallationReview.value)
    return { label: "待核对", tone: "warning" } as const;
  if (!state.instances) return { label: "正在读取安装状态…", tone: "info" } as const;
  if (
    state.busy ||
    state.unknownStart ||
    state.operation?.phase === "awaiting_authorization" ||
    state.operation?.phase === "awaiting_verification"
  )
    return { label: "安装待完成", tone: "info" } as const;
  return { label: "未安装", tone: "neutral" } as const;
});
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
    if (phase === "completed" && previousPhase !== "completed" && !restoringList)
      void page.refreshInstances("");
  },
);
let restoringList = Boolean(props.returnPosition);
async function resumeRoute(id?: string, position?: ListPosition) {
  if (!inWorkspace.value) return;
  await page.resume(id);
  if (!state.listError && (!state.instances || (position && state.instanceCursor !== position.cursor)))
    await page.refreshInstances(position?.cursor ?? "");
}
watch(
  () => props.operationId,
  (id, previous) => {
    if ((id && id !== state.operation?.operationId) || (!id && previous))
      void resumeRoute(id);
  },
);
const operationHeading = useTemplateRef("operationHeading");
const choicesHeading = useTemplateRef("choicesHeading");
async function startInstallation(mode: "member" | "admin") {
  await page.start(mode);
  await nextTick();
  if (globalThis.document.activeElement === globalThis.document.body)
    operationHeading.value?.focus();
}
async function prepareInstallation() {
  await page.newOperation();
  await nextTick();
  if (globalThis.document.activeElement === globalThis.document.body)
    choicesHeading.value?.focus();
}
onMounted(async () => {
  const position = props.returnPosition;
  if (position) {
    await withPaginationFocus(
      () => resumeRoute(props.operationId, position),
      () => position.itemId.startsWith("installation-") ? installationPanel.value : instanceList.value ?? installationPanel.value,
      position.itemId,
    );
    restoringList = false;
  } else await resumeRoute(props.operationId);
});
onBeforeUnmount(page.dispose);
</script>
<template>
  <PageHeader
    compact
    title="应用授权"
    :focus-title="!returnPosition && !returnOperationId"
  >
    <template
      v-if="inWorkspace && !state.forbidden"
      #actions
    >
      <Button
        :label="state.listError ? '重试读取状态' : '刷新安装状态'"
        severity="secondary"
        outlined
        :disabled="state.listBusy || state.busy"
        @click="page.refreshInstances('')"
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
      ref="installationPanel"
      tabindex="-1"
      class="panel wecom-environment"
      aria-labelledby="environment-app-title"
      :aria-busy="state.listBusy"
      :data-instance-id="currentInstallation?.instanceId"
    >
      <div class="panel-heading">
        <div>
          <p class="muted">
            企业微信
          </p>
          <h2 id="environment-app-title">
            智能待办应用
          </h2>
        </div>
        <StatusText v-bind="appStatus" />
      </div>
      <p
        v-if="state.listError"
        class="notice warning"
        role="alert"
      >
        {{ state.listError }}{{ currentInstallation ? " 当前保留上次读取的安装状态。" : "" }}
      </p>
      <p
        v-else-if="needsInstallationReview"
        class="notice warning"
        role="alert"
      >
        无法确认当前安装。请逐个查看企业实例或刷新安装状态。
      </p>
      <div
        v-else-if="state.listBusy && !state.instances"
        class="notice"
        aria-hidden="true"
      >
        <div class="skeleton" />
      </div>
      <div
        v-if="currentInstallation"
        class="notice"
      >
        <WecomInstallationFacts
          :instance="currentInstallation"
          show-corporation
          @terminals="emit('terminals', $event)"
        />
        <div class="terminal-actions">
          <Button
            v-if="currentInstallation.status !== 'disabled'"
            label="查看内部联系人"
            @click="emit('contacts', currentInstallation.instanceId)"
          />
          <Button
            v-else
            label="查看接入详情"
            severity="secondary"
            outlined
            :data-list-action="'installation-' + currentInstallation.instanceId"
            @click="openInstance(currentInstallation.instanceId, false)"
          />
        </div>
      </div>
      <div
        v-if="showInstallChoices"
        class="notice install-choices"
      >
        <template v-if="manager">
          <h3
            ref="choicesHeading"
            tabindex="-1"
          >
            {{ state.retrySourceId ? "重新选择授权方式" : "选择安装方式" }}
          </h3>
          <div class="terminal-actions">
            <Button
              label="成员扫码接入"
              :disabled="state.busy"
              @click="startInstallation('member')"
            />
            <Button
              label="管理员接入"
              severity="secondary"
              outlined
              :disabled="state.busy"
              @click="startInstallation('admin')"
            />
          </div>
        </template>
        <p v-else>
          只有当前空间管理者可以发起接入。
        </p>
      </div>
    </section>
    <WecomOperations
      v-if="
        !operationId && currentInstallation && hasConfirmedWecomInstallation(currentInstallation) &&
          !state.listBusy && !state.listError && api.work
      "
      :key="currentInstallation.instanceId + ':' + currentInstallation.authorizationVersion + ':' + currentInstallation.scopeVersion"
      :workspace-id="workspaceId"
      :instance-id="currentInstallation.instanceId"
      :return-operation-id="returnOperationId"
      @source="(event, path, itemId) => emit('operationSource', event, path, itemId)"
    />
    <section
      v-if="state.instances && (state.instances.items.length > 1 || state.instances.nextCursor || state.instanceCursor)"
      ref="instanceList"
      class="panel instance-list feature-section"
      aria-label="已接入的企业实例"
      tabindex="-1"
    >
      <ListToolbar
        v-model="instanceSearch"
        label="企业实例搜索与筛选"
        search-label="本页企业名称或实例标签"
        :count="'本页 ' + visibleInstances.length + ' 个实例'"
      >
        <button
          type="button"
          class="attention-filter"
          :aria-pressed="reviewOnly"
          @click="reviewOnly = !reviewOnly"
        >
          待核对或受限
        </button>
      </ListToolbar>
      <ResourceColumns
        v-if="visibleInstances.length"
        identity="企业实例"
        status="接入状态"
      />
      <RecordList>
        <RecordItem
          v-for="instance in visibleInstances"
          :key="instance.instanceId"
        >
          <ResourceRow>
            <template #identity>
              <h2>{{ corporationLabel(instance) }}</h2>
            </template>
            <template #status>
              <StatusText v-bind="installationStatus(instance)" />
            </template>
            <template #actions>
              <Button
                label="查看接入详情"
                severity="secondary"
                outlined
                :data-list-action="instance.instanceId"
                @click="openInstance(instance.instanceId, true)"
              />
            </template>
          </ResourceRow>
        </RecordItem>
      </RecordList>
      <p
        v-if="!visibleInstances.length"
        class="notice"
      >
        本页没有匹配的企业实例。
      </p>
      <CursorPagination
        :has-first="!!state.instanceCursor"
        :has-next="!!state.instances.nextCursor"
        :busy="state.listBusy"
        @first="turnInstancePage('')"
        @next="state.instances.nextCursor && turnInstancePage(state.instances.nextCursor)"
      />
    </section>
    <section
      v-if="showInstallationPanel"
      class="panel wecom-install"
      aria-labelledby="install-title"
      :aria-busy="state.busy"
    >
      <div class="panel-heading">
        <h2
          id="install-title"
          ref="operationHeading"
          tabindex="-1"
        >
          本次接入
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
          <h3
            class="result-summary"
            :class="{ attention: phaseTone[state.operation.phase] === 'warning' }"
            aria-live="polite"
          >
            <StatusText
              :label="phases[state.operation.phase]"
              :tone="phaseTone[state.operation.phase]"
            />
          </h3>
          <p v-if="reason">
            {{ reason }}
          </p>
          <p class="operation-reference muted">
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
          <div class="terminal-actions install-actions">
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
              @click="prepareInstallation"
            >
              {{ state.memberTracking ? "重新授权" : "准备重新发起" }}
            </Button>
            <Button
              v-if="
                state.operation.instanceId && !state.instances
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
      </div>
    </section>
  </template>
</template>

<style scoped>
.wecom-environment + .wecom-install {
  margin-block-start: var(--space-5);
}
.wecom-environment {
  overflow-wrap: anywhere;
}
.wecom-environment .panel-heading {
  flex-wrap: wrap;
}
.install-choices {
  border-inline-start: var(--focus-width) solid var(--color-action);
  background: var(--color-soft);
}
.install-choices h3 { margin: 0; font-size: var(--text-section); }
.wecom-install .panel-heading { background: var(--color-surface-muted); }
.operation-reference { font-variant-numeric: tabular-nums; }
.install-actions { align-items: stretch; }
.wecom-install .terminal-actions > * {
  max-inline-size: 100%;
  min-block-size: var(--control-height);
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
  min-block-size: var(--control-height);
  margin-block-start: var(--space-1);
  padding-inline: var(--space-3);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
  background: var(--color-page);
  color: var(--color-ink);
}
.member-authorization-code {
  display: block;
  max-inline-size: 100%;
  block-size: auto;
  margin-block-end: var(--space-3);
}
</style>
