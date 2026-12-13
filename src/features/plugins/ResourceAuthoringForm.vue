<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  PluginAuthoringApi, PluginDefinitionIssue, PluginDefinitionScope, ResourceDraft, ResourceVersion,
} from "../../api/plugin-authoring";
import type { createSessionController } from "../../auth/session";
import { useWorkspaceRead } from "../../auth/workspace-read";
import { issueLabel } from "./action-authoring";

const props = defineProps<{
  draft: ResourceVersion | null;
  readOnly: boolean;
  busy: boolean;
  enabled: boolean;
  issues: PluginDefinitionIssue[];
  preview: PluginAuthoringApi["previewResource"];
  session: ReturnType<typeof createSessionController>;
  scope: PluginDefinitionScope;
}>();
const emit = defineEmits<{
  save: [definition: ResourceDraft]; publish: []; fork: []; close: [];
}>();
const name = ref(props.draft?.name ?? "");
const kind = ref(props.draft?.content.type ?? "region");
const applicationVersion = ref(props.draft?.applicationVersion ?? "");
const dpi = ref<number | string>(props.draft?.dpi ?? "");
const bounds = ref<(string | number)[]>(props.draft?.content.type === "region" ?
  [...props.draft.content.bounds] : ["", "", "", ""]);
const boundLabels = ["左", "上", "右", "下"];
const localErrors = ref<Record<string, string>>({});
const dirty = ref(false);
const uploading = ref(false);
const uploaded = ref("");
const replacementError = ref("");
const preview = useWorkspaceRead<{ png: string }>(props.session, props.scope.workspaceId);
const png = computed(() => uploaded.value || preview.result.value?.png || "");
const imageUrl = computed(() => png.value ? "data:image/png;base64," + png.value : undefined);
const maxImageBytes = 2 * 1024 * 1024;

function readPreview() {
  const target = props.draft;
  if (target?.content.type === "image") {
    return preview.read((token, signal) => props.preview(token, props.scope, target.id, target.version, signal));
  }
}
onMounted(() => void readPreview());

function errorFor(field: string) {
  if (localErrors.value[field]) return localErrors.value[field];
  const issue = props.issues.find(item => item.field === field || item.field.startsWith(field + "."));
  return issue ? issueLabel(issue.code) : undefined;
}
function markDirty() {
  dirty.value = true;
  localErrors.value = {};
}
async function choosePng(event: globalThis.Event) {
  const file = (event.target as globalThis.HTMLInputElement).files?.item(0);
  if (!file) return;
  uploaded.value = "";
  replacementError.value = "";
  if (file.size > maxImageBytes) {
    replacementError.value = "PNG 文件不能超过 2 MiB。";
    return;
  }
  uploading.value = true;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (!signature.every((value, i) => bytes[i] === value)) throw new Error("PNG");
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    uploaded.value = globalThis.btoa(binary);
  } catch {
    replacementError.value = "请选择可读取的 PNG 模板。";
  } finally {
    uploading.value = false;
  }
}
function save() {
  if (props.busy || props.readOnly || uploading.value || !name.value.trim()) return;
  let content: ResourceDraft["content"];
  if (kind.value === "image") {
    if (replacementError.value) return;
    if (!png.value) {
      localErrors.value = { "content.png": "请选择 PNG 模板。" };
      return;
    }
    content = { type: "image", png: png.value };
  } else {
    const [left, top, right, bottom] = bounds.value.map(Number);
    if (left === undefined || top === undefined || right === undefined || bottom === undefined ||
      bounds.value.some(value => value === "" || !Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 65535) ||
      right <= left || bottom <= top) {
      localErrors.value = { "content.bounds": "右坐标须大于左坐标，下坐标须大于上坐标。" };
      return;
    }
    content = { type: "region", bounds: [left, top, right, bottom] };
  }
  emit("save", {
    name: name.value.trim(),
    content,
    ...(applicationVersion.value.trim() && { applicationVersion: applicationVersion.value.trim() }),
    ...(dpi.value !== "" && { dpi: Number(dpi.value) }),
  });
}
</script>

<template>
  <form
    class="authoring-form"
    @submit.prevent="save"
    @input="markDirty"
    @change="markDirty"
  >
    <fieldset :disabled="busy || uploading || readOnly">
      <legend>Resource 定义</legend>
      <label for="resource-name">资源名称</label>
      <input
        id="resource-name"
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
      <label for="resource-kind">资源类型</label>
      <select
        id="resource-kind"
        v-model="kind"
      >
        <option value="region">
          识别区域
        </option>
        <option value="image">
          模板图片
        </option>
      </select>
      <label for="resource-app-version">适配企微版本</label>
      <input
        id="resource-app-version"
        v-model="applicationVersion"
        pattern="[0-9]{1,5}(\.[0-9]{1,5}){3}"
        placeholder="例如 4.1.0.0"
        :aria-invalid="Boolean(errorFor('applicationVersion'))"
      >
      <p
        v-if="errorFor('applicationVersion')"
        class="authoring-issue"
      >
        {{ errorFor('applicationVersion') }}
      </p>
      <label for="resource-dpi">适配 DPI</label>
      <input
        id="resource-dpi"
        v-model="dpi"
        type="number"
        min="48"
        max="768"
        :aria-invalid="Boolean(errorFor('dpi'))"
      >
      <p
        v-if="errorFor('dpi')"
        class="authoring-issue"
      >
        {{ errorFor('dpi') }}
      </p>
      <fieldset v-if="kind === 'region'">
        <legend>识别区域坐标</legend>
        <div class="authoring-bounds">
          <label
            v-for="(label, index) in boundLabels"
            :key="label"
          >
            {{ label }}
            <input
              v-model="bounds[index]"
              type="number"
              min="0"
              max="65535"
              required
              :aria-invalid="Boolean(errorFor('content.bounds'))"
            >
          </label>
        </div>
        <p
          v-if="errorFor('content.bounds')"
          class="authoring-issue"
          role="alert"
        >
          {{ errorFor('content.bounds') }}
        </p>
      </fieldset>
      <template v-else>
        <label for="resource-png">PNG 模板</label>
        <input
          id="resource-png"
          type="file"
          accept=".png,image/png"
          :aria-invalid="Boolean(replacementError || errorFor('content.png'))"
          @change="choosePng"
        >
        <p
          v-if="replacementError || errorFor('content.png')"
          class="authoring-issue"
          role="alert"
        >
          {{ replacementError || errorFor('content.png') }}
        </p>
      </template>
    </fieldset>
    <template v-if="kind === 'image'">
      <img
        v-if="imageUrl"
        :src="imageUrl"
        alt="PNG 模板预览"
      >
      <p v-if="draft?.content.type === 'image'">
        {{ draft.content.width }} × {{ draft.content.height }} 像素
      </p>
      <p
        v-if="preview.busy.value || uploading"
        role="status"
      >
        正在读取图片…
      </p>
      <button
        v-else-if="preview.failure.value === 'unavailable' && !imageUrl"
        type="button"
        @click="readPreview"
      >
        重试读取模板
      </button>
      <p
        v-else-if="preview.failure.value === 'denied' && !imageUrl"
        role="alert"
      >
        无法查看原模板图片。
      </p>
    </template>
    <p
      v-if="draft?.state === 'published'"
      role="status"
    >
      已发布 v{{ draft.version }}
    </p>
    <div class="actions">
      <button
        type="button"
        :disabled="busy || uploading"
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
          :disabled="busy || uploading"
        >
          保存草稿
        </button>
        <button
          v-if="draft"
          type="button"
          :disabled="busy || dirty || uploading"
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
