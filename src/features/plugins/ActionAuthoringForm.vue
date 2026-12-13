<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import type {
  ActionDraft, ActionVersion, PluginAuthoringApi, PluginDefinitionIssue,
  PluginDefinitionScope, ResourceVersion,
} from "../../api/plugin-authoring";
import type { PluginCatalogItem, PluginOperation } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import {
  compatibleResource, initialField, issueLabel, operationFields, resourceKey,
  supportsBinding, toActionDraft, type FieldDraft, type OperationField,
} from "./action-authoring";

const props = defineProps<{
  draft: ActionVersion | null;
  readOnly: boolean;
  busy: boolean;
  issues: PluginDefinitionIssue[];
  anchorOperations: PluginOperation[];
  pluginVersions: PluginCatalogItem[];
  enabled: boolean;
  resources: PluginAuthoringApi["resources"];
  scope: PluginDefinitionScope;
  session: ReturnType<typeof createSessionController>;
}>();
const emit = defineEmits<{
  save: [definition: ActionDraft]; publish: []; fork: []; close: [];
}>();
const operationKey = (item: Pick<PluginOperation, "id" | "version">) => `${item.id}:${item.version}`;
const name = ref(props.draft?.name ?? "");
const selected = ref(props.draft ? `${props.draft.operationId}:${props.draft.operationVersion}` : "");
const pluginVersion = ref(props.draft?.operationPluginVersion ?? props.scope.version);
const operations = computed(() => props.pluginVersions.find(item => item.version === pluginVersion.value)?.operations
  ?? (pluginVersion.value === props.scope.version ? props.anchorOperations : []));
const operation = computed(() => operations.value.find(item => operationKey(item) === selected.value));
const fields = computed(() => operationFields(operation.value));
const edits = ref<Record<string, FieldDraft>>(Object.fromEntries(
  fields.value.map(field => [field.id, initialField(field, props.draft)]),
));
const dirty = ref(false);
const localIssues = ref<PluginDefinitionIssue[]>([]);
const allIssues = computed(() => [...props.issues, ...localIssues.value]);
const visibleResources = shallowRef<ResourceVersion[]>([]);
const directory = useWorkspaceRead<Awaited<ReturnType<typeof props.resources.list>>>(props.session, props.scope.workspaceId);
const { busy: loadingResources, failure: resourceFailure, result: resourcePage } = directory;

async function readResources(cursor?: string) {
  if (loadingResources.value) return;
  await directory.read((token, signal) => props.resources.list(token, props.scope, cursor, signal));
  if (resourceFailure.value === "denied") visibleResources.value = [];
  if (resourcePage.value) {
    const versions = new Map((cursor ? visibleResources.value : []).map(item => [resourceKey(item), item]));
    for (const item of resourcePage.value.items) versions.set(resourceKey(item), item);
    visibleResources.value = Array.from(versions.values());
  }
}
onMounted(() => {
  const available = [...props.anchorOperations, ...props.pluginVersions.flatMap(item => item.operations)];
  if (available.some(item => operationFields(item).some(field => field.type === "object"))) void readResources();
});
function chooseOperation() {
  edits.value = Object.fromEntries(fields.value.map(field => [field.id, initialField(field)]));
  localIssues.value = [];
}
function choosePluginVersion() {
  if (!operation.value) {
    const previousId = selected.value.split(":")[0];
    const replacement = operations.value.findLast(item => item.id === previousId);
    selected.value = replacement ? operationKey(replacement) : "";
  }
  const previous = edits.value;
  edits.value = Object.fromEntries(fields.value.map(field => {
    const edit = previous[field.id];
    return [field.id, edit && (edit.kind === "none" || supportsBinding(operation.value, field, edit.kind))
      ? edit
      : initialField(field)];
  }));
  localIssues.value = [];
}
function markDirty() {
  dirty.value = true;
  localIssues.value = [];
}
function errorFor(field: string) {
  const issue = allIssues.value.find(item => item.field === field);
  return issue ? issueLabel(issue.code) : undefined;
}
function resourceOptions(field: OperationField) {
  return visibleResources.value.filter(resource => compatibleResource(field, resource));
}
function constantOptions(field: OperationField) {
  return Array.isArray(field.schema.enum) ? field.schema.enum.map((value: unknown) => ({
    label: typeof value === "boolean" ? (value ? "是" : "否") : String(value),
    value: typeof value === "string" ? value : JSON.stringify(value),
  })) : [];
}
function save() {
  if (!operation.value || props.busy || props.readOnly) return;
  const { definition, issues } = toActionDraft(name.value, operation.value, fields.value, edits.value, visibleResources.value, props.draft);
  localIssues.value = issues;
  if (pluginVersion.value !== props.scope.version) definition.operationPluginVersion = pluginVersion.value;
  if (definition.name && !issues.length) emit("save", definition);
}
</script>

<template>
  <form
    class="authoring-form"
    @submit.prevent="save"
    @input="markDirty"
    @change="markDirty"
  >
    <fieldset :disabled="busy || readOnly">
      <legend>Action 定义</legend>
      <label for="action-name">动作名称</label>
      <input
        id="action-name"
        v-model="name"
        required
        maxlength="128"
        :aria-invalid="Boolean(errorFor('name'))"
      >
      <p
        v-if="errorFor('name')"
        class="authoring-issue"
      >
        {{ errorFor('name') }}
      </p>

      <template v-if="pluginVersions.length > 1 || pluginVersion !== scope.version">
        <label for="action-plugin-version">Operation 来源 Plugin 版本</label>
        <select
          id="action-plugin-version"
          v-model="pluginVersion"
          @change="choosePluginVersion"
        >
          <option
            v-if="!pluginVersions.some(item => item.version === pluginVersion)"
            :value="pluginVersion"
          >
            v{{ pluginVersion }}
          </option>
          <option
            v-for="item in pluginVersions"
            :key="item.version"
            :value="item.version"
          >
            v{{ item.version }}
          </option>
        </select>
      </template>
      <label for="action-operation">Operation</label>
      <select
        id="action-operation"
        v-model="selected"
        required
        @change="chooseOperation"
      >
        <option value="">
          请选择 Operation
        </option>
        <option
          v-if="selected && !operation"
          :value="selected"
        >
          原版本 {{ selected }}
        </option>
        <option
          v-for="item in operations"
          :key="operationKey(item)"
          :value="operationKey(item)"
        >
          {{ item.name }} · v{{ item.version }}
        </option>
      </select>
      <p
        v-if="errorFor('operationId')"
        class="authoring-issue"
      >
        {{ errorFor('operationId') }}
      </p>
      <template v-if="operation">
        <p>{{ operation.description }}</p>
        <fieldset
          v-for="field in fields"
          :key="field.id"
          class="authoring-fields"
        >
          <legend>{{ field.title }}{{ field.required ? "（必填）" : "" }}</legend>
          <p v-if="field.description">
            {{ field.description }}
          </p>
          <template v-if="edits[field.id]">
            <label :for="'source-' + field.id">{{ field.title }}值来源</label>
            <select
              :id="'source-' + field.id"
              v-model="edits[field.id]!.kind"
              :aria-invalid="Boolean(errorFor('bindings.' + field.id))"
              :aria-describedby="errorFor('bindings.' + field.id) ? 'issue-' + field.id : undefined"
            >
              <option value="none">
                未设置
              </option>
              <option
                v-if="supportsBinding(operation, field, 'value')"
                value="value"
              >
                常量
              </option>
              <option
                v-if="supportsBinding(operation, field, 'input')"
                value="input"
              >
                Action 输入
              </option>
              <option
                v-if="supportsBinding(operation, field, 'resource')"
                value="resource"
              >
                Resource 版本
              </option>
            </select>
            <template v-if="edits[field.id]!.kind === 'value'">
              <label :for="'value-' + field.id">{{ field.title }}常量</label>
              <select
                v-if="constantOptions(field).length"
                :id="'value-' + field.id"
                v-model="edits[field.id]!.value"
              >
                <option
                  v-for="option in constantOptions(field)"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
              <textarea
                v-else-if="field.type === 'object' || field.type === 'array'"
                :id="'value-' + field.id"
                v-model="edits[field.id]!.value"
                rows="4"
                :aria-invalid="Boolean(errorFor('bindings.' + field.id))"
              />
              <select
                v-else-if="field.type === 'boolean'"
                :id="'value-' + field.id"
                v-model="edits[field.id]!.value"
              >
                <option value="">
                  请选择
                </option><option value="true">
                  是
                </option><option value="false">
                  否
                </option>
              </select>
              <input
                v-else
                :id="'value-' + field.id"
                v-model="edits[field.id]!.value"
                :inputmode="field.type === 'integer' ? 'numeric' : field.type === 'number' ? 'decimal' : undefined"
                :aria-invalid="Boolean(errorFor('bindings.' + field.id))"
              >
            </template>
            <template v-else-if="edits[field.id]!.kind === 'input'">
              <label :for="'input-' + field.id">{{ field.title }}输入标识</label>
              <input
                :id="'input-' + field.id"
                v-model="edits[field.id]!.input"
                maxlength="128"
                :aria-invalid="Boolean(errorFor('bindings.' + field.id))"
              >
              <label :for="'input-label-' + field.id">{{ field.title }}输入显示名称</label>
              <input
                :id="'input-label-' + field.id"
                v-model="edits[field.id]!.inputLabel"
                maxlength="128"
              >
              <template v-if="field.type === 'number'">
                <label :for="'type-' + field.id">{{ field.title }}输入类型</label>
                <select
                  :id="'type-' + field.id"
                  v-model="edits[field.id]!.inputType"
                >
                  <option value="number">
                    数字
                  </option>
                  <option value="integer">
                    整数
                  </option>
                </select>
              </template>
              <label><input
                v-model="edits[field.id]!.required"
                type="checkbox"
              >下任务时必填</label>
            </template>
            <template v-else-if="edits[field.id]!.kind === 'resource'">
              <label :for="'resource-' + field.id">{{ field.title }} Resource 版本</label>
              <select
                :id="'resource-' + field.id"
                v-model="edits[field.id]!.resource"
                :disabled="loadingResources"
                :aria-invalid="Boolean(errorFor('bindings.' + field.id))"
              >
                <option value="">
                  请选择已发布版本
                </option>
                <option
                  v-if="edits[field.id]!.resource && !resourceOptions(field).some(item => resourceKey(item) === edits[field.id]!.resource)"
                  :value="edits[field.id]!.resource"
                >
                  固定引用 {{ edits[field.id]!.resource }}
                </option>
                <option
                  v-for="item in resourceOptions(field)"
                  :key="resourceKey(item)"
                  :value="resourceKey(item)"
                >
                  {{ item.name }} · v{{ item.version }}
                </option>
              </select>
            </template>
            <p
              v-if="errorFor('bindings.' + field.id)"
              :id="'issue-' + field.id"
              class="authoring-issue"
              role="alert"
            >
              {{ errorFor('bindings.' + field.id) }}
            </p>
          </template>
        </fieldset>
      </template>
    </fieldset>
    <div
      v-if="fields.some(field => field.type === 'object')"
      class="actions"
    >
      <p
        v-if="loadingResources"
        role="status"
      >
        正在读取已发布 Resource…
      </p>
      <p
        v-else-if="resourceFailure === 'denied'"
        role="alert"
      >
        无法查看当前 Plugin 的 Resource。
      </p>
      <button
        v-else-if="resourceFailure === 'unavailable'"
        type="button"
        @click="readResources()"
      >
        重试读取 Resource
      </button>
      <button
        v-else-if="resourcePage?.nextCursor"
        type="button"
        @click="readResources(resourcePage.nextCursor)"
      >
        加载更多 Resource
      </button>
    </div>
    <details v-if="operation">
      <summary>Operation 输出</summary>
      <pre>{{ JSON.stringify(operation.outputSchema, null, 2) }}</pre>
    </details>
    <p
      v-if="draft?.state === 'published'"
      role="status"
    >
      已发布 v{{ draft.version }}
    </p>
    <div class="actions">
      <button
        type="button"
        :disabled="busy"
        @click="emit('close')"
      >
        返回列表
      </button>
      <button
        v-if="draft?.state === 'published' && draft.canManage && enabled"
        type="button"
        :disabled="busy"
        @click="emit('fork')"
      >
        派生新草稿
      </button>
      <template v-if="!readOnly">
        <button
          type="submit"
          class="primary"
          :disabled="busy || !operation"
        >
          保存草稿
        </button>
        <button
          v-if="draft"
          type="button"
          :disabled="busy || dirty"
          @click="emit('publish')"
        >
          发布版本
        </button>
      </template>
    </div>
    <p
      v-if="draft && dirty && !readOnly"
      class="muted"
    >
      保存草稿后可发布当前修改。
    </p>
  </form>
</template>
