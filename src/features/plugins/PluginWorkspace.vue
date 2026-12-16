<script setup lang="ts">
import Button from "primevue/button";
import {
  computed,
  nextTick,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
} from "vue";
import type { PluginAuthoringApi } from "../../api/plugin-authoring";
import type { PluginApi } from "../../api/mud";
import type { createSessionController } from "../../auth/session";
import PageNavigation from "../../ui/PageNavigation.vue";
import PageHeader from "../../ui/PageHeader.vue";
import ResourceRow from "../../ui/ResourceRow.vue";
import StatusText from "../../ui/StatusText.vue";
import {
  type ListPosition,
  withPaginationFocus,
} from "../../ui/pagination-focus";
import { usePluginCatalog } from "./plugin-catalog";
import { pluginVersionPath, type PluginAuthoringArea } from "./plugin-route";
import PluginAuthoringWorkspace from "./PluginAuthoringWorkspace.vue";
import PluginVersionDetails from "./PluginVersionDetails.vue";
import "./plugin-catalog.css";

const props = defineProps<{
  api: Pick<PluginApi, "listPlugins"> & Partial<PluginApi>;
  session: ReturnType<typeof createSessionController>;
  workspaceId: string;
  selected?: { id: string; version: number };
  returnPosition?: ListPosition;
  focusDetail?: boolean;
  fromWorkEnvironment?: boolean;
  area?: PluginAuthoringArea;
  authoringApi?: PluginAuthoringApi;
  returningDefinition?: PluginAuthoringArea;
}>();
const emit = defineEmits<{
  open: [event: globalThis.MouseEvent, item: { id: string; version: number }];
  registered: [item: { id: string; version: number }];
  back: [];
  openDefinitions: [event: globalThis.MouseEvent, target: string];
}>();
const {
  result,
  failure,
  busy,
  canRegister,
  submitting,
  message,
  refresh,
  register,
  enable,
} = usePluginCatalog(props.session, props.api, props.workspaceId);
const selectedItem = computed(() => {
  const selected = props.selected;
  if (!selected) return;
  return result.value?.items.find(
    (item) => item.id === selected.id && item.version === selected.version,
  );
});
const actionPluginVersions = computed(
  () =>
    result.value?.items
      .filter(
        (item) =>
          item.id === selectedItem.value?.id && item.state === "enabled",
      )
      .sort((a, b) => a.version - b.version) ?? [],
);
const canEnable = computed(
  () =>
    !props.area &&
    props.api.enablePluginVersion &&
    canRegister.value &&
    selectedItem.value?.canManage &&
    selectedItem.value.state === "registered",
);
const list = useTemplateRef("list");
const catalogState = useTemplateRef("catalogState");
const fileInput = useTemplateRef("fileInput");
const detailsTitleId = "plugins-title";
const registerAction = useTemplateRef("registerAction");
const registerOpen = ref(false);
const file = shallowRef<globalThis.File>();
const fileError = ref("");
const readingFile = ref(false);
// Mirrors the maximum request body for Mud's registration route.
const maxBundleBytes = 13 * 1024 * 1024;

onMounted(() =>
  props.returnPosition?.itemId
    ? withPaginationFocus(
        refresh,
        () => list.value,
        props.returnPosition.itemId,
      )
    : refresh(),
);
function retry() {
  return withPaginationFocus(
    refresh,
    () =>
      catalogState.value ??
      list.value ??
      globalThis.document.getElementById(detailsTitleId),
    "plugin-retry",
  );
}
function itemKey(item: { id: string; version: number }) {
  return pluginVersionPath(props.workspaceId, item.id, item.version);
}
function title(item: { id: string; version: number }) {
  return `${item.id} · v${item.version}`;
}
async function enableSelected() {
  if (!selectedItem.value) return;
  if (await enable(selectedItem.value)) {
    await nextTick();
    globalThis.document.getElementById(detailsTitleId)?.focus();
  }
}
function chooseFile(event: globalThis.Event) {
  file.value =
    (event.target as globalThis.HTMLInputElement).files?.item(0) ?? undefined;
  fileError.value = "";
}
async function showRegistration() {
  registerOpen.value = true;
  await nextTick();
  fileInput.value?.focus();
}
async function cancelRegistration() {
  registerOpen.value = false;
  file.value = undefined;
  fileError.value = "";
  await nextTick();
  registerAction.value?.focus();
}
async function submitRegistration() {
  if (
    !file.value ||
    readingFile.value ||
    submitting.value ||
    !canRegister.value
  )
    return;
  if (file.value.size > maxBundleBytes) {
    fileError.value = "插件包超过 13 MiB，请核对文件。";
    return;
  }
  readingFile.value = true;
  fileError.value = "";
  let bundleText: string;
  try {
    bundleText = await file.value.text();
  } catch {
    fileError.value = "无法读取此 JSON 插件包，请选择 Maia 官方签发的文件。";
    return;
  } finally {
    readingFile.value = false;
  }
  const item = await register(bundleText);
  if (item && canRegister.value) emit("registered", item);
}
</script>

<template>
  <PageNavigation
    :label="
      !selected
        ? '返回工作插件'
        : area
          ? '返回 Plugin 版本'
          : fromWorkEnvironment
            ? '返回工作环境'
            : '返回签名包列表'
    "
    @back="emit('back')"
  />
  <PageHeader
    :title="
      area === 'actions'
        ? 'Action 管理'
        : area === 'resources'
          ? 'Resource 管理'
          : selected
            ? title(selected)
            : '签名包与历史版本'
    "
    :description="area && selected ? title(selected) : undefined"
    :focus-title="Boolean(selected && focusDetail)"
    :title-id="detailsTitleId"
  >
    <template
      v-if="(!selected && canRegister && api.registerPlugin) || canEnable"
      #actions
    >
      <button
        v-if="!selected && canRegister && api.registerPlugin"
        ref="registerAction"
        class="primary"
        :disabled="registerOpen"
        @click="showRegistration"
      >
        登记插件版本
      </button>
      <Button
        v-if="canEnable && selectedItem"
        :label="submitting ? '正在启用…' : '启用此版本'"
        :disabled="submitting || busy"
        @click="enableSelected"
      />
    </template>
  </PageHeader>
  <section
    v-if="registerOpen && (canRegister || (busy && submitting))"
    class="panel feature-section notice"
    aria-labelledby="plugin-registration-title"
  >
    <form
      :aria-busy="readingFile || submitting"
      class="plugin-registration-form"
      @submit.prevent="submitRegistration"
    >
      <h2 id="plugin-registration-title">
        登记插件版本
      </h2>
      <p id="plugin-package-help">
        选择由 Maia 官方签发的 JSON 插件包。
      </p>
      <label for="plugin-package">签名插件包</label>
      <input
        id="plugin-package"
        ref="fileInput"
        type="file"
        accept=".json,application/json"
        aria-describedby="plugin-package-help"
        :disabled="readingFile || submitting"
        required
        @change="chooseFile"
      >
      <p
        v-if="fileError"
        role="alert"
      >
        {{ fileError }}
      </p>
      <div class="actions">
        <Button
          type="button"
          label="取消"
          :disabled="readingFile || submitting"
          text
          @click="cancelRegistration"
        />
        <Button
          type="submit"
          :label="submitting ? '正在登记…' : '登记'"
          :disabled="!file || readingFile || submitting"
        />
      </div>
    </form>
  </section>
  <div
    v-if="message"
    class="panel feature-section notice"
    role="alert"
  >
    {{ message }}
  </div>
  <section
    v-if="
      busy ||
        failure ||
        (result && selected && !selectedItem) ||
        (result && !selected && !result.items.length)
    "
    ref="catalogState"
    class="panel feature-section notice"
    aria-label="插件目录状态"
    tabindex="-1"
    :aria-busy="busy"
  >
    <div v-if="busy">
      <p role="status">
        正在读取插件目录…
      </p>
      <div
        class="skeleton"
        aria-hidden="true"
      />
    </div>
    <p
      v-else-if="failure === 'denied'"
      role="alert"
    >
      当前无权查看此工作空间的插件目录。
    </p>
    <template v-else-if="failure === 'unavailable'">
      <p role="alert">
        暂时无法读取插件目录。
      </p>
      <Button
        label="重试读取"
        outlined
        data-list-action="plugin-retry"
        @click="retry"
      />
    </template>
    <p
      v-else-if="selected"
      role="status"
    >
      当前目录中没有可查看的此插件版本。
    </p>
    <p
      v-else
      role="status"
    >
      当前工作空间暂无可查看的插件版本。
    </p>
  </section>
  <PluginAuthoringWorkspace
    v-if="!busy && selectedItem && area && authoringApi"
    :area="area"
    :item="selectedItem"
    :action-plugin-versions="actionPluginVersions"
    :workspace-id="workspaceId"
    :session="session"
    :api="authoringApi"
  />
  <PluginVersionDetails
    v-else-if="!busy && selectedItem"
    :item="selectedItem"
    :management-base="
      authoringApi && selectedItem.state === 'enabled'
        ? itemKey(selectedItem)
        : undefined
    "
    :returning-definition="returningDefinition"
    @open-definitions="
      (event, target) => emit('openDefinitions', event, target)
    "
  />
  <section
    v-else-if="!busy && !selected && result?.items.length"
    ref="list"
    class="panel plugin-version-list"
    aria-labelledby="plugins-title"
    tabindex="-1"
  >
    <ul class="plugin-versions">
      <li
        v-for="item in result.items"
        :key="itemKey(item)"
      >
        <ResourceRow>
          <template #identity>
            <h2>{{ title(item) }}</h2>
          </template>
          <template #status>
            <StatusText
              :label="item.state === 'enabled' ? '已启用' : '未启用'"
              :tone="item.state === 'enabled' ? 'success' : 'neutral'"
            />
          </template>
          <template #metadata>
            {{ item.source === "builtin" ? "随 Celt 内置" : "Maia 官方签名" }}
          </template>
          <template #actions>
            <a
              class="action-link"
              :href="itemKey(item)"
              :data-list-action="itemKey(item)"
              :aria-label="'查看版本 ' + title(item)"
              @click="emit('open', $event, item)"
            >查看版本</a>
          </template>
        </ResourceRow>
      </li>
    </ul>
  </section>
</template>
