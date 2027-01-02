<script setup lang="ts">
import { submissionButton } from "../automation/followup";
import AutomaticFollowup from "../automation/AutomaticFollowup.vue";
import { prepareLayout } from "../automation/edit-layout";
import { navigationWarning, pageItems } from "../automation/focus-pages";
import TemplateInfo from "../automation/TemplateInfo.vue";
import TemplateFields from "../automation/TemplateFields.vue";
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import {
  ref,
  shallowRef,
  toRaw,
  computed,
  onMounted,
  onScopeDispose,
  useTemplateRef,
  watch,
} from "vue";
import Dialog from "../../ui/Dialog.vue";
import type { AutomationApi, Asset } from "../../api/automation";
import type { ExecutionApi, TaskSubmission } from "../../api/execution-tasks";
import type { AccountResourceApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import {
  taskAvailable,
  bindingTemplateId,
  isBindingTemplate,
  published,
} from "../automation/definition";
import { useTaskAccountNames } from "./task-account-names";
import TaskAccountNameStatus from "./TaskAccountNameStatus.vue";
import TaskAccountName from "./TaskAccountName.vue";
import AccountPicker from "../../ui/AccountPicker.vue";
import InfoCard from "../../ui/InfoCard.vue";
import { withPaginationFocus } from "../../ui/pagination-focus";
import PageHeader from "../../ui/PageHeader.vue";
import PageNavigation from "../../ui/PageNavigation.vue";
import WecomRecipientPicker from "./WecomRecipientPicker.vue";
const props = defineProps<{
  execution: ExecutionApi;
  assets: AutomationApi;
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  templateChoice?: string;
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
const emit = defineEmits<{
  created: [id: string];
  close: [];
}>();
const { controller, workspaceId } = props;
type Options = Awaited<ReturnType<ExecutionApi["options"]>>;
type Recipient = Awaited<
  ReturnType<ExecutionApi["recipients"]>
>["items"][number];
const choices = useWorkspaceRead<{ items: Asset[] }>(controller, workspaceId);
const accounts = useWorkspaceRead<Options>(controller, workspaceId);
const accountId = ref(""),
  text = ref(""),
  issue = ref("");
const busy = ref(false);
const recipients = ref<Recipient[]>([]);
const accountChoices = useTemplateRef("accountChoices");
const selectedId = ref(props.templateChoice ?? "");
const preview = shallowRef<TaskSubmission>();
const options = computed(() =>
  (choices.result.value?.items ?? []).filter((item) => {
    const def = published(item);
    return (
      item.id !== bindingTemplateId &&
      def &&
      "components" in def &&
      !isBindingTemplate(def)
    );
  }),
);
const asset = computed(() =>
  options.value.find((item) => item.id === selectedId.value),
);
const definition = computed(() => asset.value && published(asset.value));
const template = computed(() => {
  const current = definition.value;
  const source = asset.value;
  if (!current || !("components" in current)) return;
  if (source?.system && source.preset && !source.preset.customized &&
      (source.id === "25" || source.id === "34") && !current.focusPages) {
    // Mint resolves these built-ins at admission without changing the signed publication.
    const copy = globalThis.structuredClone(toRaw(current));
    if (prepareLayout(copy)) return copy;
  }
  return current;
});
const mainName = computed(() => {
  const id = template.value?.mainAction?.id;
  if (!id) return "";
  const item = choices.result.value?.items.find(
    (a) => a.id === id && a.kind === "action",
  );
  return (item && published(item)?.name) || "已随模板关联（详情不可见）";
});
const followup = computed(
  () => template.value?.purpose === "customer_followup",
);
const previewPages = computed(() => {
  const item = template.value;
  if (!item) return [];
  return item.focusPages?.map((p,i)=>({
    id:p.id,name:"P"+(i+1),items:pageItems(item,p),
    form:p.componentIds.some(id=>id===submissionButton(item)),
  }))??[];

});
const selectedAccount = computed(() =>
  accountList.value.find((a) => a.accountId === accountId.value),
);
const automatic = computed(
  () =>
    !!selectedAccount.value?.hasTerminal &&
    !!template.value?.mainAction,
);
const pathIssue=computed(()=>{
  if(!template.value)return "";
  if(!template.value.focusPages?.length)return "此模板需要重新编排焦点页面后发布。";
  return automatic.value?navigationWarning(template.value):"";
});
const guidance = computed(() => {
  if (!selectedAccount.value) return "选定执行账号后，可核对处理方式。";
  if (followup.value)
    return automatic.value
      ? "Celt 在客户侧栏自动填写示例内容并提交，不读取聊天记录。任务开始后不可人工接管。"
      : "执行账号本人在企微逐位填写。到期后删除未提交的草稿，保留已提交记录。";
  return automatic.value
    ? "由绑定终端逐位处理，离线时等待终端恢复。"
    : "执行账号本人在企微逐位处理。";
});
const deadline = ref("");
const expiresAt = computed(() =>
  deadline.value ? Date.parse(deadline.value) : undefined,
);
const accountCursor = ref<string>();
const pinnedAccount = shallowRef<Options["accounts"][number]>();
const accountList = computed(() => {
  const accountsOnPage = [...(accounts.result.value?.accounts ?? [])];
  const selected = pinnedAccount.value;
  if (
    selected &&
    selected.accountId === accountId.value &&
    !accountsOnPage.some((a) => a.accountId === selected.accountId)
  )
    accountsOnPage.unshift(selected);
  return accountsOnPage;
});
const previewAccount = useTemplateRef("previewAccount");
const names = useTaskAccountNames(
  props,
  () =>
    preview.value
      ? [preview.value.accountId]
      : accountList.value.map((a) => a.accountId),
  () => (preview.value ? previewAccount.value : accountChoices.value),
  () => (preview.value ? "preview" : "select"),
);
const request = new globalThis.AbortController();
const { signal } = request;
const sessionKey =
  "sage.execution.pending." +
  workspaceId +
  "." +
  controller.state.session?.user.id;
function pendingId() {
  try {
    return globalThis.sessionStorage.getItem(sessionKey) ?? "";
  } catch {
    return "";
  }
}
const pending = ref(pendingId());
const locked = computed(() => busy.value || !!pending.value);
function markPending(id: string) {
  pending.value = id;
  try {
    if (id) globalThis.sessionStorage.setItem(sessionKey, id);
    else globalThis.sessionStorage.removeItem(sessionKey);
  } catch {
    /* This tab still holds the original request. */
  }
}
const ready = computed(() => {
  if (!asset.value?.published || !taskAvailable(asset.value) || locked.value || pathIssue.value)
    return false;
  return (
    (followup.value
      ? !deadline.value || Number.isFinite(expiresAt.value)
      : !!text.value.trim() &&
        text.value.length <= 1000) &&
    !!selectedAccount.value &&
    !accounts.busy.value &&
    recipients.value.length > 0 &&
    recipients.value.length <= 32
  );
});
function loadAssets() {
  return choices.read((token, signal) =>
    props.assets.list(token, workspaceId, signal),
  );
}
async function loadAccounts(next?: string) {
  if (accounts.busy.value) return;
  accountCursor.value = next;
  pinnedAccount.value = selectedAccount.value;
  await accounts.read(
    (token, signal) => props.execution.options(token, signal, next),
    true,
  );
  if (accounts.failure.value === "denied") {
    pinnedAccount.value = undefined;
    accountId.value = "";
  }
}
function accountPage(next?: string) {
  return withPaginationFocus(
    () => loadAccounts(next),
    () => accountChoices.value,
  );
}
watch(
  accountId,
  () => {
    recipients.value = [];
  },
  { flush: "sync" },
);
// A customer search can return a permission denial after the review opened.
watch(recipients, (items) => {
  if (!items.length && !busy.value) preview.value = undefined;
});
function review() {
  const item = asset.value;
  if (!ready.value || !item?.published || preview.value) return;
  if (
    followup.value &&
    expiresAt.value !== undefined &&
    expiresAt.value <= Date.now()
  ) {
    issue.value = "请选择晚于当前时间的截止时间。";
    return;
  }
  issue.value = "";
  const requestId = globalThis.crypto.randomUUID();
  preview.value = {
    requestId,
    accountId: accountId.value,
    templateId: item.id,
    targetIds: recipients.value.map((r) => r.targetId),
    ...(followup.value ? { expiresAt: expiresAt.value } : { text: text.value }),
  };
}
async function submit() {
  const body = preview.value;
  if (
    !body ||
    locked.value ||
    !ready.value ||
    controller.state.session?.rootWorkspace.id !== workspaceId
  )
    return;
  busy.value = true;
  try {
    const result = await controller.withAccess(signal, (token) => {
      markPending(body.requestId);
      return props.execution.publish(token, body, signal);
    });
    if (signal.aborted) return;
    if (!result) throw new ApiFailure(0);
    markPending("");
    emit("created", result.taskId);
  } catch (error) {
    if (signal.aborted) return;
    if (
      error instanceof ApiFailure &&
      [400, 403, 404, 409, 422].includes(error.status)
    ) {
      markPending("");
      issue.value = "当前模板、授权或输入无法提交，请重新核对可用选项。";
      selectedId.value = "";
      void loadAssets();
      if ([403, 404].includes(error.status)) {
        accountId.value = "";
        recipients.value = [];
        accounts.clear();
        void loadAccounts();
      }
    }
  } finally {
    busy.value = false;
    preview.value = undefined;
  }
}
onScopeDispose(() => request.abort());
onMounted(() => {
  void loadAssets();
  void loadAccounts();
});
</script>
<template>
  <section
    class="task-form"
    aria-label="创建任务"
  >
    <PageHeader
      title="创建任务"
      focus-title
    >
      <template #breadcrumb>
        <PageNavigation
          label="返回任务列表"
          :disabled="busy"
          @back="emit('close')"
        />
      </template>
    </PageHeader>
    <div
      v-if="pending && !busy"
      role="alert"
      class="notice warning"
    >
      <p>
        上一次创建任务的结果尚未确认，请先返回任务列表核对记录，避免重复提交。
      </p>
      <div>
        <button @click="markPending('')">
          已核对原记录，结束核对
        </button>
      </div>
    </div>
    <div class="task-columns">
      <div class="task-scope asset-panel">
        <label class="task-field">执行模板
          <select
            v-model="selectedId"
            :disabled="locked || choices.busy.value"
            aria-label="执行模板"
          >
            <option value="">选择已发布模板</option>
            <option
              v-for="option in options"
              :key="option.id"
              :value="option.id"
              :disabled="!taskAvailable(option)"
            >
              {{ published(option)?.name
              }}{{ taskAvailable(option) ? "" : " · 尚不可交付" }}
            </option>
          </select>
        </label>
        <p
          v-if="choices.busy.value"
          role="status"
        >
          正在读取已发布模板…
        </p>
        <p
          v-else-if="choices.failure.value"
          role="alert"
        >
          暂时无法读取模板。<button @click="loadAssets">
            重试读取模板
          </button>
        </p>
        <p v-else-if="!options.length">
          没有可用的模板，请先发布或取得使用权。
        </p>
        <p
          v-else-if="selectedId && (!asset || !taskAvailable(asset))"
          role="alert"
        >
          原模板已不可用，请重新选择。
        </p>
        <div
          ref="accountChoices"
          tabindex="-1"
        >
          <AccountPicker
            v-model="accountId"
            :accounts="accountList"
            :busy="accounts.busy.value"
            :disabled="locked || accounts.busy.value"
            :failed="!!accounts.failure.value"
            :has-first="!!accountCursor"
            :has-next="!!accounts.result.value?.nextCursor"
            @first="accountPage()"
            @next="accountPage(accounts.result.value?.nextCursor)"
            @retry="accountPage(accountCursor)"
          >
            <template #default="{ account }">
              <TaskAccountName
                :names="names"
                :account-id="account.accountId"
              />
              <small v-if="account.hasTerminal !== undefined">
                {{ account.hasTerminal ? "已绑定终端" : "未绑定终端" }}
              </small>
            </template>
          </AccountPicker>
          <TaskAccountNameStatus :names="names" />
        </div>
        <WecomRecipientPicker
          v-model="recipients"
          :workspace-id="workspaceId"
          :controller="controller"
          :account-id="accountId"
          :search="execution.recipients"
          :disabled="locked"
        />
      </div>
      <InfoCard
        class="panel task-content"
        :icon="followup ? 'tasks' : 'application'"
        :title="!template ? '任务内容' : followup ? '跟进设置' : '消息正文'"
      >
        <template #status>
          <small v-if="template && !followup">{{ text.length }} / 1000</small>
        </template>
        <div class="asset-panel">
          <p v-if="!template">
            选择执行模板后，可填写消息正文或设置跟进截止时间。
          </p>
          <template v-else>
            <label
              v-if="followup"
              class="task-field"
            >截止时间（可选，本地时间）
              <input
                v-model="deadline"
                type="datetime-local"
                :disabled="locked"
              >
            </label>
            <textarea
              v-else
              v-model="text"
              :disabled="locked"
              rows="6"
              maxlength="1000"
              aria-label="消息正文"
              placeholder="输入每位客户将收到的消息"
              required
            />
            <p
              role="status"
              aria-label="关联执行动作"
            >
              <template v-if="mainName">
                执行动作 · <strong>{{ mainName }}</strong>
              </template>
              <template v-else>
                由本人执行
              </template>
            </p>
            <p
              v-if="pathIssue"
              class="warning"
              role="alert"
            >
              {{ pathIssue }}
            </p>
            <small v-else>{{ guidance }}</small>
            <p
              v-if="automatic && asset?.delivery === 'failed'"
              class="warning"
              role="status"
            >
              上次交付失败，创建任务时将重新核对主动作。
            </p>
          </template>
          <p
            v-if="issue"
            role="alert"
          >
            {{ issue }}
          </p>
          <div class="task-review">
            <span>已选 <strong>{{ recipients.length }}</strong> 位客户</span>
            <button
              class="primary"
              :disabled="!ready"
              @click="review"
            >
              预览并核对
            </button>
          </div>
        </div>
      </InfoCard>
    </div>
  </section>
  <Dialog
    v-if="preview"
    visible
    modal
    header="确认创建任务"
    class="asset-dialog"
    :draggable="false"
    :closable="!busy"
    :close-on-escape="!busy"
    @update:visible="preview = undefined"
  >
    <div class="asset-panel">
      <h2>{{ definition?.name }}</h2>
      <template v-if="template">
        <div
          ref="previewAccount"
          class="preview-identity"
        >
          执行账号
          <TaskAccountName
            :names="names"
            :account-id="preview.accountId"
          />
        </div>
        <TaskAccountNameStatus :names="names" />
        <p v-if="mainName">
          执行动作 {{ mainName }}
        </p>
        <p>{{ guidance }}</p>
        <p v-if="followup">
          {{
            preview.expiresAt
              ? "截止到 " + new Date(preview.expiresAt).toLocaleString("zh-CN")
              : "未设截止时间"
          }}
        </p>
        <p>每项执行开始时使用最新发布的模板。</p>
        <p>共 {{ preview.targetIds.length }} 位目标，按选择顺序逐位执行。</p>
        <RecordList
          ordered
          compact
        >
          <RecordItem
            v-for="item in recipients"
            :key="item.targetId"
          >
            <bdi>{{ item.label }}</bdi>
            <bdi v-if="item.remark">（{{ item.remark }}）</bdi>
          </RecordItem>
        </RecordList>
        <section
          class="panel asset-panel task-preview"
          aria-label="首位客户预览"
        >
          <small>首位客户预览</small>
          <template
            v-for="part in previewPages"
            :key="part.id"
          >
            <h3 v-if="part.name">
              {{ part.name }}
            </h3>
            <AutomaticFollowup
              v-if="followup && automatic && part.form"
              :items="part.items"
              :input="
                template.bindings
                  ?.find((b) => b.button === (template && submissionButton(template)))
                  ?.inputs.notes.split('.')[0]
              "
              :completion="submissionButton(template)"
              model-value="【自动测试】示例跟进"
              disabled
            >
              <template #contact="{ item }">
                <p class="message">
                  {{ recipients[0]?.label }}
                </p>
                <small>{{ item.label }}</small>
              </template>
              <template #info="{ item }">
                <TemplateInfo
                  :item="item"
                  :value="item.field === 'customer' ? recipients[0]?.label : undefined"
                />
              </template>
            </AutomaticFollowup>
            <TemplateFields
              v-else
              :items="part.items"
              :manual="followup"
              :completion="submissionButton(template)"
              disabled
            >
              <template #info="{ item }">
                <TemplateInfo
                  :item="item"
                  :value="item.field === 'customer' ? recipients[0]?.label : undefined"
                />
              </template>
              <template #contact="{ item }">
                <p class="message">
                  {{ recipients[0]?.label }}
                </p>
                <small>{{ item.label }}</small>
              </template>
              <template #text="{ item }">
                <p class="message">
                  {{ item.source==="task.text" ? preview.text : item.content }}
                </p>
                <small>{{ item.label }}</small>
              </template>
            </TemplateFields>
          </template>
        </section>
        <p v-if="followup">
          <span v-if="automatic">执行动作「{{ mainName }}」将为每位客户写入一条示例记录。</span>
          每位客户提交后进入下一位。仅展示本人有权查看的正式记录。
        </p>
        <p v-else>
          确认后，可能向上述客户逐位发送消息。
        </p>
      </template>
    </div>
    <template #footer>
      <button
        :disabled="busy"
        @click="preview = undefined"
      >
        返回修改
      </button><button
        class="primary"
        :disabled="busy"
        @click="submit"
      >
        {{ busy ? "提交中…" : "确认创建" }}
      </button>
    </template>
  </Dialog>
</template>
<style scoped>
.task-columns {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: var(--space-6);
  align-items: start;
}
.task-scope {
  gap: var(--space-5);
}
.task-field {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  font-weight: var(--weight-strong);
}
.task-field select,
.task-field input {
  font-weight: var(--weight-normal);
}
.task-content {
  position: sticky;
  top: var(--space-4);
}
.task-content textarea {
  resize: vertical;
}
.task-review,
.preview-identity {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.task-review {
  border-block-start: var(--line-thin) solid var(--color-line);
  padding-block-start: var(--space-4);
  justify-content: space-between;
}
.task-form .warning {
  margin-block-end: var(--space-4);
  border-radius: var(--radius-control);
}
.task-preview {
  padding: var(--space-4);
}
.task-content :deep(.card-identity) {
  flex-basis: auto;
}
.message {
  white-space: pre-wrap;
}
@media (max-width: 68rem) {
  .task-columns {
    grid-template-columns: minmax(0, 1fr);
  }
  .task-content {
    position: static;
  }
}
</style>
