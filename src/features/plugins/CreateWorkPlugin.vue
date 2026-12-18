<script setup lang="ts">
import { ref, watch, onScopeDispose } from "vue";
import Dialog from "primevue/dialog";
import { Check } from "typebox/value";
import { PluginVersionParamsSchema } from "maia-mud-client/schemas";
import { ApiFailure, type createSessionController } from "../../auth/session";
import type { WorkApi } from "../../api/work-plugins";
const props = defineProps<{
  workspaceId: string;
  session: ReturnType<typeof createSessionController>;
  create: WorkApi["create"];
}>();
const emit = defineEmits<{ created: [pluginId: string]; denied: [] }>();
const open = ref(false),
  name = ref(""),
  error = ref(""),
  busy = ref(false),
  unknown = ref(false);
let pending: globalThis.AbortController | undefined;
let commandId = "";
function clear() {
  pending?.abort();
  open.value = false;
  unknown.value = false;
  busy.value = false;
  name.value = error.value = "";
}
onScopeDispose(clear);
watch(() => props.session.state.session, clear, { flush: "sync" });
async function submit() {
  if (
    busy.value ||
    props.session.state.session?.rootWorkspace.id !== props.workspaceId
  )
    return;
  if (
    !Check(PluginVersionParamsSchema.properties.pluginId, name.value) ||
    ["default", "members", "operations"].includes(name.value)
  ) {
    error.value = "请输入小写字母开头的有效标识，不能使用 default、members 或 operations。";
    return;
  }
  if (!unknown.value) commandId = globalThis.crypto.randomUUID();
  const { signal } = (pending = new globalThis.AbortController());
  busy.value = true;
  error.value = "";
  try {
    const plugin = await props.session.withAccess(signal, (token) =>
      props.create(
        token,
        { pluginId: name.value, workspaceId: props.workspaceId, commandId },
        signal,
      ),
    );
    if (signal.aborted) return;
    if (!plugin || plugin.id !== name.value) throw new Error();
    clear();
    emit("created", plugin.id);
  } catch (e) {
    if (signal.aborted) return;
    if (e instanceof ApiFailure && [401, 403, 404].includes(e.status)) {
      clear();
      emit("denied");
      return;
    }
    unknown.value =
      !(e instanceof ApiFailure) ||
      e.status === 0 ||
      e.status >= 500 ||
      e.code === "RESULT_UNKNOWN";
    error.value = unknown.value
      ? "结果待核实，请核对原请求。"
      : e instanceof ApiFailure && e.status === 409
        ? "该插件标识已存在。"
        : "无法创建，请核对插件标识。";
  } finally {
    if (!signal.aborted) busy.value = false;
  }
}
</script>
<template>
  <button
    class="primary"
    @click="open = true"
  >
    新建插件
  </button>
  <Dialog
    v-model:visible="open"
    modal
    header="新建插件"
    class="work-dialog work-dialog-compact"
    :draggable="false"
    :closable="!busy"
    :close-on-escape="!busy"
    @hide="!unknown && !busy && clear()"
  >
    <form
      id="create-work-plugin"
      class="work-stack"
      :aria-busy="busy"
      @submit.prevent="submit"
    >
      <p class="muted">
        新插件归{{ session.state.session?.membership.role === "manager" ? "当前工作空间" : "你个人" }}所有。首次发布动作或资源时才生成版本和安装包。
      </p>
      <label
        class="work-field"
        for="work-plugin-id"
      >插件标识</label>
      <input
        id="work-plugin-id"
        v-model.trim="name"
        autofocus
        required
        autocomplete="off"
        spellcheck="false"
        maxlength="128"
        :readonly="busy || unknown"
        :aria-invalid="!!error && !unknown"
        :aria-describedby="
          error ? 'plugin-id-help plugin-id-error' : 'plugin-id-help'
        "
        placeholder="例如 ops"
        @input="error = ''"
      >
      <small id="plugin-id-help">以小写字母开头，可用小写字母、数字、点、下划线和短横线。</small>
      <p
        v-if="error"
        id="plugin-id-error"
        role="alert"
      >
        {{ error }}
      </p>
    </form>
    <template #footer>
      <button
        type="button"
        :disabled="busy"
        @click="open = false"
      >
        {{ unknown ? "稍后核对" : "取消" }}
      </button>
      <button
        class="primary"
        form="create-work-plugin"
        type="submit"
        :disabled="busy || !name"
      >
        {{ busy ? "正在提交…" : unknown ? "核对原请求" : "创建插件" }}
      </button>
    </template>
  </Dialog>
</template>
