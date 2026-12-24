<script setup lang="ts">
import {
  ref,
  shallowRef,
  computed,
  onMounted,
  onScopeDispose,
  useTemplateRef,
  watch,
} from "vue";
import Dialog from "primevue/dialog";
import type { AutomationApi, Asset } from "../../api/automation";
import type { ExecutionApi, TaskSubmission } from "../../api/execution-tasks";
import type { FixedTaskApi, AccountResourceApi } from "../../api/mud";
import { ApiFailure, type createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { published } from "../automation/definition";
import { useWorkAccountNames } from "../contacts/work-account-names";
import WecomName from "../contacts/WecomName.vue";
import WecomRecipientPicker from "./WecomRecipientPicker.vue";
import StructuredValue from "../../ui/StructuredValue.vue";
import ActionTextValue from "../../ui/ActionTextValue.vue";
import { accepts, type Value } from "../../ui/action-values";

const props = defineProps<{
  execution: ExecutionApi;
  assets: AutomationApi;
  controller: ReturnType<typeof createSessionController>;
  workspaceId: string;
  templateChoice?: { id: string; version: number };
  getOptions: FixedTaskApi["getFixedTaskOptions"];
  searchRecipients: FixedTaskApi["searchWecomRecipients"];
  getNameConfig?: AccountResourceApi["getWorkAccountNameConfig"];
}>();
const emit = defineEmits<{
  created: [id: string, desktop: boolean];
  close: [];
}>();
const { controller, workspaceId } = props;
type Options = Awaited<ReturnType<FixedTaskApi["getFixedTaskOptions"]>>;
type Recipient = Awaited<
  ReturnType<FixedTaskApi["searchWecomRecipients"]>
>["items"][number];
const choices = useWorkspaceRead<{ items: Asset[] }>(controller, workspaceId);
const accounts = useWorkspaceRead<Options>(controller, workspaceId);
const terminals = useWorkspaceRead<{
  items: { id: string; name: string }[];
  cursor?: string;
}>(controller, workspaceId);
const accountId = ref(""),
  terminalId = ref(""),
  text = ref(""),
  issue = ref("");
const desktop = ref(false),
  busy = ref(false);
const recipients = ref<Recipient[]>([]);
const inputValues = ref<Record<string, Value>>({});
const accountChoices = useTemplateRef("accountChoices");
const selectedKey = ref(
  props.templateChoice
    ? props.templateChoice.id + ":" + props.templateChoice.version
    : "",
);
const preview = shallowRef<TaskSubmission>();
const key = (asset: Asset) => asset.id + ":" + asset.version;
const options = computed(() =>
  (choices.result.value?.items ?? []).filter((item) => {
    const def = published(item);
    return (
      def &&
      (desktop.value
        ? "steps" in def &&
          def.environment === "windows" &&
          def.kind === "action" &&
          !def.builtin
        : "components" in def)
    );
  }),
);
const asset = computed(() =>
  options.value.find((item) => key(item) === selectedKey.value),
);
const definition = computed(() => asset.value && published(asset.value));
const template = computed(() =>
  definition.value && "components" in definition.value
    ? definition.value
    : undefined,
);
const action = computed(() =>
  definition.value && "steps" in definition.value
    ? definition.value
    : undefined,
);
const entries = computed(() => Object.entries(action.value?.inputs ?? {}));
const accountList = computed(() => accounts.result.value?.flowAccounts ?? []);
const names = useWorkAccountNames(
  controller,
  () => props.getNameConfig,
  () => {
    const accountIds = accountList.value.map((a) => a.accountId);
    return accountIds.length && !desktop.value
      ? { pageKey: "fixed_tasks", accountIds }
      : undefined;
  },
  () => [...(accountChoices.value?.querySelectorAll("ww-open-data") ?? [])],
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
  if (!asset.value?.version || asset.value.delivery !== "ready" || locked.value)
    return false;
  if (action.value)
    return (
      terminals.result.value?.items.some((t) => t.id === terminalId.value) &&
      entries.value.every(([k, input]) => {
        const v = inputValues.value[k];
        return v === undefined || v === ""
          ? !input.required
          : accepts(input, v);
      })
    );
  return (
    !!template.value?.mainAction &&
    !!text.value.trim() &&
    text.value.length <= 1000 &&
    accountList.value.some((a) => a.accountId === accountId.value) &&
    recipients.value.length > 0 &&
    recipients.value.length <= 32
  );
});
function loadAssets() {
  return choices.read((token, signal) =>
    props.assets.list(token, workspaceId, signal),
  );
}
function loadAccounts() {
  const before = accounts.result.value;
  return accounts.read(async (token, signal) => {
    const page = await props.getOptions(
      token,
      signal,
      true,
      undefined,
      undefined,
      before?.nextFlowAccountCursor,
    );
    return {
      ...page,
      flowAccounts: [
        ...(before?.flowAccounts ?? []),
        ...(page.flowAccounts ?? []),
      ],
    };
  }, !!before);
}
function loadTerminals() {
  const before = terminals.result.value;
  return terminals.read(async (_, signal) => {
    const page = await controller.listTerminals(before?.cursor, signal);
    if (!page) throw new ApiFailure(0);
    return {
      items: [
        ...(before?.items ?? []),
        ...page.items
          .filter(
            (t) =>
              t.access?.state === "registered" &&
              t.access.allowedActions.length,
          )
          .map((t) => ({
            id: t.terminalId,
            name: t.displayName ?? t.hostname,
          })),
      ],
      cursor: page.nextCursor ?? undefined,
    };
  }, !!before);
}
watch(desktop, () => {
  selectedKey.value = "";
  issue.value = "";
  recipients.value = [];
  if (desktop.value && !terminals.result.value) void loadTerminals();
});
watch(
  accountId,
  () => {
    recipients.value = [];
  },
  { flush: "sync" },
);
watch(action, () => {
  inputValues.value = Object.fromEntries(
    entries.value
      .filter(([, i]) => i.default !== undefined)
      .map(([k, i]) => [k, globalThis.structuredClone(i.default!)]),
  );
});
function review() {
  const item = asset.value;
  if (!ready.value || !item?.version || preview.value) return;
  issue.value = "";
  const requestId = globalThis.crypto.randomUUID();
  if (desktop.value) {
    const inputs = Object.fromEntries(
      Object.entries(inputValues.value).filter(
        ([, v]) => v !== undefined && v !== "",
      ),
    );
    preview.value = {
      requestId,
      type: "desktop_action",
      terminalId: terminalId.value,
      actionId: item.id,
      actionVersion: item.version,
      inputs,
    };
  } else {
    preview.value = {
      requestId,
      type: "execution_template",
      accountId: accountId.value,
      templateId: item.id,
      templateVersion: item.version,
      targetIds: recipients.value.map((r) => r.targetId),
      text: text.value,
    };
  }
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
  markPending(body.requestId);
  try {
    const result = await controller.withAccess(signal, (token) =>
      props.execution.publish(token, body, signal),
    );
    if (signal.aborted) return;
    if (!result) throw new ApiFailure(0);
    markPending("");
    emit("created", result.taskId, body.type === "desktop_action");
  } catch (error) {
    if (signal.aborted) return;
    if (
      error instanceof ApiFailure &&
      [400, 403, 404, 409, 422].includes(error.status)
    ) {
      markPending("");
      issue.value = "当前版本、授权或输入无法提交，请重新核对可用选项。";
      selectedKey.value = "";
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
    class="task-form asset-panel"
    aria-label="创建任务"
  >
    <h2>创建任务</h2>
    <div
      v-if="pending && !busy"
      role="alert"
      class="warning"
    >
      <p>
        原请求
        {{
          pending
        }}
        的结果尚未确认，请先刷新任务列表并核对执行记录，避免重复提交。
      </p>
      <button @click="markPending('')">
        已核对原记录，结束核对
      </button>
    </div>
    <fieldset
      class="asset-panel"
      :disabled="locked"
    >
      <legend>执行方式</legend>
      <div class="actions">
        <label><input
          v-model="desktop"
          type="radio"
          :value="false"
        >
          企业微信模板</label>
        <label><input
          v-model="desktop"
          type="radio"
          :value="true"
        > Windows
          桌面动作</label>
      </div>
      <template v-if="!desktop">
        <fieldset
          ref="accountChoices"
          class="asset-panel"
        >
          <legend>执行账号</legend>
          <label
            v-for="item in accountList"
            :key="item.accountId"
          ><input
             v-model="accountId"
             type="radio"
             name="account"
             :value="item.accountId"
           >
            <WecomName
              :active="!!names.config.value"
              :corp-id="names.config.value?.corpId"
              :reference="names.reference(item.accountId)"
              :fallback="item.label"
            />
            · {{ item.accountId }}
          </label>
          <p
            v-if="accounts.busy.value"
            role="status"
          >
            正在读取执行账号…
          </p>
          <p
            v-else-if="accounts.failure.value"
            role="alert"
          >
            执行账号读取失败。
          </p>
          <p v-else-if="!accountList.length">
            暂无可用的执行账号，请先核对账号授权。
          </p>
          <button
            v-if="
              accounts.failure.value ||
                accounts.result.value?.nextFlowAccountCursor
            "
            :disabled="accounts.busy.value"
            @click="loadAccounts"
          >
            {{ accounts.failure.value ? "重试读取账号" : "加载更多账号" }}
          </button>
        </fieldset>
      </template>
      <template v-else>
        <label>执行终端<select v-model="terminalId">
          <option value="">请选择已接入的终端</option>
          <option
            v-for="t in terminals.result.value?.items"
            :key="t.id"
            :value="t.id"
          >
            {{ t.name }} · {{ t.id }}
          </option>
        </select></label>
        <p
          v-if="terminals.busy.value"
          role="status"
        >
          正在读取终端…
        </p>
        <p
          v-else-if="terminals.failure.value"
          role="alert"
        >
          终端读取失败。
        </p>
        <p v-else-if="!terminals.result.value?.items.length">
          暂无可用终端，请先接入设备。
        </p>
        <button
          v-if="terminals.failure.value || terminals.result.value?.cursor"
          :disabled="terminals.busy.value"
          @click="loadTerminals"
        >
          {{ terminals.failure.value ? "重试读取终端" : "加载更多终端" }}
        </button>
      </template>
      <label>{{ desktop ? "执行动作" : "执行模板" }}
        <select
          v-model="selectedKey"
          :aria-label="desktop ? '执行动作' : '执行模板'"
        >
          <option value="">选择正式版本</option>
          <option
            v-for="option in options"
            :key="key(option)"
            :value="key(option)"
            :disabled="option.delivery !== 'ready'"
          >
            {{ published(option)?.name }} · v{{ option.version
            }}{{ option.delivery === "ready" ? "" : " · 尚不可交付" }}
          </option>
        </select>
      </label>
      <p
        v-if="choices.busy.value"
        role="status"
      >
        正在读取正式版本…
      </p>
      <p
        v-else-if="choices.failure.value"
        role="alert"
      >
        暂时无法读取资产。<button @click="loadAssets">
          重试读取资产
        </button>
      </p>
      <p v-else-if="!options.length">
        没有可选正式版本，请先发布或取得使用权。
      </p>
      <p
        v-else-if="selectedKey && (!asset || asset.delivery !== 'ready')"
        role="alert"
      >
        原版本已不可用，请重新选择。
      </p>
      <template v-if="!desktop">
        <WecomRecipientPicker
          v-model="recipients"
          :workspace-id="workspaceId"
          :controller="controller"
          :account-id="accountId"
          :search="searchRecipients"
          :disabled="locked"
        />
        <label>消息正文<textarea
          v-model="text"
          rows="4"
          maxlength="1000"
          required
        />
        </label>
        <small>正文将对
          {{
            recipients.length
          }}
          位目标分别使用。终端未就绪时任务会排队。</small>
      </template>
      <template v-else>
        <template
          v-for="[k, input] in entries"
          :key="k"
        >
          <StructuredValue
            v-if="input.type === 'array' || input.type === 'object'"
            v-model="inputValues[k]"
            :label="input.label || k"
            :optional="!input.required"
            :shape="input"
          />
          <label v-else>{{ input.label || k }}{{ input.required ? "（必填）" : "" }}
            <select
              v-if="input.type === 'boolean'"
              v-model="inputValues[k]"
            >
              <option value="">请选择</option>
              <option :value="true">是</option>
              <option :value="false">否</option>
            </select>
            <ActionTextValue
              v-else-if="input.type === 'string'"
              v-model="inputValues[k]"
              rows="2"
            />
            <input
              v-else
              v-model.number="inputValues[k]"
              type="number"
              :step="input.type === 'number' ? 'any' : '1'"
            >
          </label>
        </template>
      </template>
    </fieldset>
    <p
      v-if="issue"
      role="alert"
    >
      {{ issue }}
    </p>
    <div class="actions">
      <button
        :disabled="busy"
        @click="emit('close')"
      >
        关闭
      </button><button
        class="primary"
        :disabled="!ready"
        @click="review"
      >
        预览并核对
      </button>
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
      <h2>{{ definition?.name }} · v{{ asset?.version }}</h2>
      <template v-if="preview.type === 'execution_template' && template">
        <p>
          执行账号 {{ preview.accountId }} · 主动作
          {{ template.mainAction?.id }} v{{ template.mainAction?.version }}
        </p>
        <p>共 {{ preview.targetIds.length }} 位目标，按选择顺序逐位执行。</p>
        <ol>
          <li
            v-for="item in recipients"
            :key="item.targetId"
          >
            {{ item.label }} {{ item.remark }} · {{ item.targetId }}
          </li>
        </ol>
        <section
          class="panel asset-panel"
          aria-label="首位目标 H5 预览"
        >
          <small>首位目标 H5 预览</small>
          <div
            v-for="component in template.components"
            :key="component.id"
          >
            <p class="message">
              {{
                component.type === "contact"
                  ? recipients[0]?.label
                  : preview.text
              }}
            </p>
            <small>{{ component.label }}</small>
          </div>
        </section>
        <p>确认后任务将进入执行队列，可能向上述客户发送消息。</p>
      </template>
      <template v-else-if="preview.type === 'desktop_action'">
        <p>执行终端 {{ preview.terminalId }}</p>
        <p
          v-for="(value, k) in preview.inputs"
          :key="k"
        >
          {{ k }} · {{ value }}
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
.task-form {
  max-inline-size: var(--reading-width);
}
.task-form fieldset {
  padding: var(--space-3);
  margin: 0;
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-panel);
}
.message {
  white-space: pre-wrap;
}
</style>
