<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref, useTemplateRef } from "vue";
import { wecomRegions } from "maia-mud-client";
import type { Resource } from "./action-flow";
import { percent, regionPixels, regionSummary } from "./region-percent";
const resource = defineModel<Resource["definition"]>({ required: true });
const preset = computed(() => {
  const { content } = resource.value;
  return content.type === "region" ? content.wecomPreset : undefined;
});
const availablePresets = computed(() =>
  wecomRegions.filter((item) => item.id !== "outgoing_v1" || preset.value === item.id),
);
const selected = computed(() =>
  wecomRegions.find((item) => item.id === preset.value),
);
const frame = computed(() => selected.value?.reference);
const pixels = computed(() => {
  const ref = frame.value;
  if (!ref) return;
  const area = regionPixels(box.value, ref.width, 1032);
  return { ...area, x: ref.left + area.x };
});
const examples = computed(() =>
  [1126, 1486].map((width) => {
    const area = regionPixels(box.value, width, 1032);
    const detail = area.width && area.height
      ? `左 ${area.x}，上 ${area.y}，宽 ${area.width}，高 ${area.height} 像素`
      : "不足一个像素，无法定位";
    return `${width} × 1032 窗口示例 · ${detail}`;
  }),
);
function choosePreset(id: string) {
  const { content, name } = resource.value;
  if (content.type !== "region") return;
  if (!id) {
    const copy = { ...content };
    if (frame.value && pixels.value && frame.value.left) {
      copy.x_ratio = pixels.value.x / frame.value.hostWidth;
      copy.w_ratio = pixels.value.width / frame.value.hostWidth;
    }
    delete copy.wecomPreset;
    resource.value = { ...resource.value, content: copy };
  } else {
    const definition = wecomRegions.find((item) => item.id === id)?.definition;
    if (!definition) return;
    resource.value = {
      ...definition,
      content: { ...definition.content },
      name:
        !name.trim() || name === selected.value?.name ? definition.name : name,
    };
  }
  first = undefined;
  sample.value = error.value = "";
}
const prefix = "data:image/png;base64,";
const error = ref(""),
  sample = ref(""),
  busy = ref(false);
const image = useTemplateRef("image");
const position = ref(-1);
const crop = ref({ x_ratio: 0, y_ratio: 0, w_ratio: 1, h_ratio: 1 });
const box = computed(() =>
  resource.value.content.type === "region"
    ? resource.value.content
    : crop.value,
);
const coords = {
  x_ratio: "左侧",
  y_ratio: "顶部",
  w_ratio: "宽度",
  h_ratio: "高度",
};
const percentLabels = {
  x_ratio: "X（%）",
  y_ratio: "Y（%）",
  w_ratio: "宽度（%）",
  h_ratio: "高度（%）",
};
function changePercent(key: keyof typeof coords, event: globalThis.Event) {
  const field = event.target as globalThis.HTMLInputElement;
  // Round the conversion, not the sum. 0.71% + 99.29% must end at 1.
  box.value[key] = Number((field.valueAsNumber / 100).toPrecision(15));
  error.value = "";
}
const variants = computed(() =>
  resource.value.content.type === "image"
    ? [
        resource.value.content.png,
        ...(resource.value.content.variants ?? []),
      ].filter(Boolean)
    : [],
);
const issue = computed(() => {
  const { x_ratio: x, y_ratio: y, w_ratio: w, h_ratio: h } = box.value;
  if (![x, y, w, h].every(Number.isFinite)) return "请填写完整的区域位置和尺寸。";
  if (x < 0 || y < 0) return "左侧和顶部位置不能小于 0。";
  if (w <= 0 || h <= 0) return "宽度和高度必须大于 0。";
  if (resource.value.content.type === "region") {
    if (x + w > 1) return "X 与宽度之和不能超过 100%。";
    if (y + h > 1) return "Y 与高度之和不能超过 100%。";
  }
  return x + w > 1 || y + h > 1 ? "选区超出图片范围。" : "";
});
const valid = computed(() => !issue.value);
const style = computed(() => ({
  left: box.value.x_ratio * 100 + "%",
  top: box.value.y_ratio * 100 + "%",
  width: box.value.w_ratio * 100 + "%",
  height: box.value.h_ratio * 100 + "%",
}));
function verify() {
  if (busy.value) {
    error.value = "正在检查图片，请稍候。";
    return false;
  }
  if (
    resource.value.content.type === "image" &&
    (!variants.value.length || sample.value)
  ) {
    error.value = "请先应用选区，或取消本次裁剪。";
    return false;
  }
  if (preset.value && !selected.value?.definition) {
    error.value = "当前预设未完成标定，无法保存。";
    return false;
  }
  return valid.value;
}
defineExpose({
  verify,
  pending: computed(
    () =>
      busy.value || (!!sample.value && resource.value.content.type === "image"),
  ),
});
async function read(event: globalThis.Event) {
  const input = event.target as globalThis.HTMLInputElement;
  const file = input.files?.item(0);
  if (!file || busy.value) return;
  input.value = "";
  error.value = "";
  sample.value = "";
  busy.value = true;
  try {
    if (file.type !== "image/png" || file.size > 12 * 1024 * 1024)
      throw new Error();
    const bytes = new DataView(await file.slice(0, 24).arrayBuffer());
    if (
      bytes.getUint32(0) !== 0x89504e47 ||
      bytes.getUint32(4) !== 0x0d0a1a0a ||
      bytes.getUint32(16) * bytes.getUint32(20) > 24000000
    )
      throw new Error();
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new globalThis.FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const decoded = new globalThis.Image();
    decoded.src = url;
    await decoded.decode();
    sample.value = url;
    crop.value = { x_ratio: 0, y_ratio: 0, w_ratio: 1, h_ratio: 1 };
  } catch {
    error.value = "无法读取 PNG。请使用不超过 12 MiB、2400 万像素的窗口样图。";
  } finally {
    busy.value = false;
  }
}
let first: { x: number; y: number } | undefined;
function point(e: globalThis.PointerEvent) {
  const rect = image.value!.getBoundingClientRect();
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  return {
    x: clamp((e.clientX - rect.left) / rect.width),
    y: clamp((e.clientY - rect.top) / rect.height),
  };
}
function start(e: globalThis.PointerEvent) {
  if (e.button !== 0 || !e.isPrimary) return;
  image.value!.setPointerCapture(e.pointerId);
  first = point(e);
}
function drag(e: globalThis.PointerEvent) {
  if (!first || !e.isPrimary) return;
  const end = point(e);
  const round = (n: number) => Math.round(n * 100000) / 100000;
  Object.assign(box.value, {
    x_ratio: round(Math.min(first.x, end.x)),
    y_ratio: round(Math.min(first.y, end.y)),
    w_ratio: round(Math.abs(first.x - end.x)),
    h_ratio: round(Math.abs(first.y - end.y)),
  });
  error.value = "";
}
function update(pictures: string[]) {
  if (resource.value.content.type !== "image") return;
  const [png, ...more] = pictures;
  resource.value.content = {
    type: "image",
    png: png ?? "",
    ...(more.length ? { variants: more } : {}),
  };
  position.value = -1;
  sample.value = "";
  error.value = "";
}
function apply() {
  const img = image.value;
  if (!img || !valid.value) return;
  const b = box.value,
    w = img.naturalWidth,
    h = img.naturalHeight;
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * b.w_ratio));
  canvas.height = Math.max(1, Math.round(h * b.h_ratio));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    error.value = "浏览器无法裁剪，请重新选择。";
    return;
  }
  ctx.drawImage(img, -Math.round(w * b.x_ratio), -Math.round(h * b.y_ratio));
  const png = canvas.toDataURL("image/png").slice(prefix.length);
  if (!png || png.length > 4 * Math.ceil((2 * 1024 * 1024) / 3)) {
    error.value = "选区图片超过 2 MiB，请缩小选区。";
    return;
  }
  const next = [...variants.value];
  next[position.value < 0 ? next.length : position.value] = png;
  update(next);
}
</script>
<template>
  <div class="flow-column panel notice">
    <label>资源名称<input
      v-model.trim="resource.name"
      required
      maxlength="128"
    ></label>
    <template v-if="resource.content.type === 'region'">
      <label>企微预制区域
        <select
          aria-label="企微预制区域"
          :value="preset ?? ''"
          @change="choosePreset(($event.target as HTMLSelectElement).value)"
        >
          <option value="">自定义区域</option>
          <option
            v-for="item in availablePresets"
            :key="item.id"
            :value="item.id"
            :disabled="!item.definition"
          >
            {{ item.name }}{{ item.definition ? "" : "（待标定）" }}
          </option>
        </select>
      </label>
      <template v-if="selected?.definition && frame && pixels">
        <div class="region-preview">
          <svg
            :viewBox="`0 0 ${frame.hostWidth} 1032`"
            role="img"
            :aria-label="selected.name + '在企微主窗中的位置'"
          >
            <rect
              :width="frame.hostWidth"
              height="1032"
              fill="var(--color-surface)"
            />
            <path
              d="M0 28H1126 M160 28V1032"
              fill="none"
              stroke="currentColor"
              stroke-width="4"
              opacity=".35"
            />
            <path
              v-if="selected.page !== '工作台'"
              d="M400 28V1032 M160 64H400 M400 858H1126"
              fill="none"
              stroke="currentColor"
              stroke-width="4"
              opacity=".35"
            />
            <rect
              v-if="frame.left"
              :x="frame.left"
              :width="frame.width"
              height="1032"
              fill="var(--color-line)"
            />
            <rect
              v-bind="pixels"
              stroke="var(--color-focus)"
              stroke-width="5"
              fill="var(--color-focus)"
              fill-opacity=".28"
            />
          </svg>
          <div>
            <strong>{{ selected.name }}</strong>
            <p>{{ selected.hint }}</p>
            <p>比例基准为{{ frame.left ? selected.page : "主窗" }} {{ frame.width }} × 1032</p>
            <p>{{ regionSummary(box) }}</p>
            <p>
              相对主窗左 {{ pixels.x }}，上 {{ pixels.y }}，宽
              {{ pixels.width }}，高 {{ pixels.height }} 像素
            </p>
            <small>企微 5.0.16.6016 · 96 DPI · Celt {{ selected.minCeltVersion }} 起。
              {{ frame.pane === "main" ? "展开侧栏时保持原位。" : "需匹配对应页面和布局。" }}
              复制后按整个目标窗口计算，不保留预设校验。</small>
            <div>
              <button
                type="button"
                @click="choosePreset('')"
              >
                复制为自定义区域
              </button>
            </div>
          </div>
        </div>
      </template>
      <template v-else>
        <small>以目标窗口左上角为原点。X 和宽度按窗口宽度计算，Y 和高度按窗口高度计算。</small>
        <div
          v-if="valid && !sample"
          class="region-preview"
        >
          <svg
            role="img"
            aria-label="自定义区域预览"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <rect
              width="100"
              height="100"
              fill="var(--color-surface)"
            />
            <rect
              :x="box.x_ratio * 100"
              :y="box.y_ratio * 100"
              :width="box.w_ratio * 100"
              :height="box.h_ratio * 100"
              stroke="var(--color-focus)"
              vector-effect="non-scaling-stroke"
              fill="var(--color-focus)"
              fill-opacity=".28"
            />
          </svg>
          <div>
            {{ regionSummary(box) }}
            <RecordList
              v-if="examples.length"
              compact
              aria-label="区域示例"
            >
              <RecordItem
                v-for="example in examples"
                :key="example"
              >
                {{ example }}
              </RecordItem>
            </RecordList>
          </div>
        </div>
      </template>
    </template>
    <small v-if="!preset">当前执行环境只支持企业微信 5.0.16.6016 和 96 DPI。两项均可留空。</small>
    <div
      v-if="!preset"
      class="authoring-bounds"
    >
      <label>企微版本<input
        v-model="resource.applicationVersion"
        placeholder="5.0.16.6016"
        pattern="[0-9]{1,5}(\.[0-9]{1,5}){3}"
        @change="
          !resource.applicationVersion && delete resource.applicationVersion
        "
      ></label>
      <label>DPI<input
        v-model.number="resource.dpi"
        type="number"
        min="48"
        max="768"
        @change="!resource.dpi && delete resource.dpi"
      ></label>
    </div>
    <template v-if="resource.content.type === 'image'">
      <h3>图片模板 · {{ variants.length }} / 4</h3>
      <RecordList
        spaced
        aria-label="图片模板"
      >
        <RecordItem
          v-for="(png, i) in variants"
          :key="i"
        >
          <div
            class="flow-route"
          >
            <img
              class="template-preview"
              :src="prefix + png"
              :alt="i ? '变体 ' + i : '主图'"
            >
            <div class="actions">
              <button
                type="button"
                :aria-pressed="position === i"
                @click="position = i"
              >
                替换{{ i ? "变体 " + i : "主图" }}
              </button><button
                type="button"
                @click="update(variants.filter((_, n) => n !== i))"
              >
                移除
              </button>
            </div>
          </div>
        </RecordItem>
      </RecordList>
      <button
        v-if="variants.length < 4"
        type="button"
        :aria-pressed="position === -1"
        @click="position = -1"
      >
        追加图片
      </button>
    </template>
    <template
      v-if="
        !preset &&
          (resource.content.type === 'region' ||
            variants.length < 4 ||
            position >= 0)
      "
    >
      <label>{{
        resource.content.type === "region"
          ? "窗口样图"
          : position < 0
            ? "选择新图片"
            : "选择替换图片"
      }}（PNG）<input
        type="file"
        accept="image/png"
        :disabled="busy"
        @change="read"
      ></label>
      <small>在窗口样图上拖动框选，或输入数值微调。{{
        resource.content.type === "region"
          ? "仅保存区域比例。"
          : "仅保存应用的选区，单张最多 2 MiB。"
      }}</small>
    </template>
    <div
      v-if="sample"
      class="sample"
    >
      <img
        ref="image"
        :src="sample"
        alt="窗口样图"
        draggable="false"
        @pointerdown.prevent="start"
        @pointermove="drag"
        @pointerup="first = undefined"
        @pointercancel="first = undefined"
      >
      <div
        v-if="valid"
        class="crop-box"
        :style="style"
      />
    </div>
    <div
      v-if="resource.content.type === 'region' && !preset"
      class="authoring-bounds"
    >
      <label
        v-for="(label, key) in percentLabels"
        :key="key"
      >{{ label }}<input
        :value="percent(box[key])"
        type="number"
        step="any"
        min="0"
        max="100"
        required
        @input="changePercent(key, $event)"
      ></label>
    </div>
    <div
      v-else-if="!preset && sample"
      class="authoring-bounds"
    >
      <label
        v-for="(label, key) in coords"
        :key="key"
      >{{ label }}比例<input
        v-model.number="box[key]"
        type="number"
        step="any"
        min="0"
        max="1"
        required
        @input="error = ''"
      ></label>
    </div>
    <div
      v-if="sample && resource.content.type === 'image'"
      class="actions"
    >
      <button
        type="button"
        :disabled="!valid"
        @click="apply"
      >
        应用选区
      </button>
      <button
        type="button"
        @click="
          sample = '';
          error = '';
        "
      >
        取消裁剪
      </button>
    </div>
    <p
      v-if="error || !valid"
      role="alert"
      class="authoring-issue"
    >
      {{ error || issue }}
    </p>
  </div>
</template>
<style scoped>
.region-preview {
  display: flex;
  gap: 1rem;
  flex-wrap: wrap;
  align-items: center;
}
.region-preview svg {
  width: min(100%, 13rem);
  border: var(--line-thin) solid currentColor;
  border-radius: 0.375rem;
}
.region-preview svg[preserveAspectRatio="none"] {
  aspect-ratio: 16 / 9;
}
.region-preview div {
  flex: 1 1 14rem;
}
.region-preview p {
  margin: 0.35rem 0;
}
.sample {
  position: relative;
  max-width: 100%;
  width: fit-content;
  overflow: hidden;
}
.sample img {
  display: block;
  touch-action: none;
  cursor: crosshair;
  user-select: none;
  max-width: 100%;
}
.crop-box {
  position: absolute;
  pointer-events: none;
  border: var(--focus-width) solid var(--color-focus);
  outline: var(--line-thin) solid var(--color-surface);
  outline-offset: calc(-1 * var(--focus-width));
  background: color-mix(in srgb, var(--color-focus) 15%, transparent);
}
.template-preview {
  max-width: 100%;
  max-height: var(--workspace-sidebar-width);
}
</style>
