<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref } from "vue";
import TemplateDevice from "./TemplateDevice.vue";
import { isBindingTemplate } from "./definition";
import BindingCodeForm from "../terminals/BindingCodeForm.vue";
import TemplateFields from "./TemplateFields.vue";
import TemplateSample from "./TemplateSample.vue";
import Dialog from "primevue/dialog";
import type { Template } from "../../api/automation";
const props = defineProps<{ template: Template }>();
defineEmits<{ close: [] }>();
const binding = computed(() => isBindingTemplate(props.template));
const bindingMode = ref("首次绑定");
const code = ref("");
const confirmed = ref(false);
const run = ref(0);
function changeMode(value: string) {
  bindingMode.value = value;
  run.value++;
  code.value = "";
  confirmed.value = false;
}
const actor = ref("本人");
const phase = ref<"contact" | "text" | "report" | "timeout">("contact");
const results = ref<string[]>([]);
const target = computed(() => (results.value.length ? "B" : "A"));
const component = computed(() =>
  props.template.components.find((c) => c.type === phase.value),
);
function start(mode: string) {
  run.value++;
  actor.value = mode;
  phase.value = "contact";
  results.value = [];
}
function settle(result: string) {
  results.value.push(result);
  phase.value = "contact";
}
function advance() {
  if (phase.value === "contact") phase.value = "text";
  else if (actor.value === "Celt") phase.value = "report";
  else settle("未知");
}
</script>
<template>
  <Dialog
    visible
    modal
    header="模拟预览"
    class="asset-dialog"
    :draggable="false"
    @update:visible="$emit('close')"
  >
    <div
      v-if="binding"
      class="asset-panel"
    >
      <small>仅模拟填写和提交，请使用示例数据。不会发起真实绑定。</small>
      <div class="actions">
        <button
          v-for="label in ['首次绑定', '重新核验']"
          :key="label"
          :aria-pressed="bindingMode === label"
          @click="changeMode(label)"
        >
          {{ label }}
        </button>
        <button @click="changeMode(bindingMode)">
          重新开始
        </button>
      </div>
      <section class="asset-panel preview">
        <TemplateDevice
          :name="template.name"
          :host="bindingMode"
        >
          <p
            v-if="confirmed"
            role="status"
          >
            模拟提交完成，未发起真实绑定。
          </p>
          <BindingCodeForm
            v-else
            :key="run"
            v-model="code"
            :busy="false"
            :components="template.components"
            :relogin="bindingMode === '重新核验'"
            @submit="confirmed = true"
          />
        </TemplateDevice>
      </section>
    </div>
    <div
      v-else
      class="asset-panel"
    >
      <small>仅模拟两个目标的页面切换，不访问客户或发送消息。</small>
      <div class="actions">
        <button
          v-for="mode in ['本人', 'Celt']"
          :key="mode"
          :aria-pressed="actor === mode"
          @click="start(mode)"
        >
          {{ mode }}
        </button><button @click="start(actor)">
          重新开始
        </button>
      </div>
      <h2>
        {{ template.name }} · 已交接
        {{ results.length + (phase === "report" ? 1 : 0) }} / 2
      </h2>
      <section
        class="asset-panel preview"
        aria-live="polite"
      >
        <strong v-if="results.length === 2">所有目标已交接</strong>
        <p v-else-if="phase === 'timeout'">
          调用超时，结果未知。请核对原调用，暂停后续操作。
        </p>
        <template v-else-if="phase === 'report'">
          <p>模拟目标 {{ target }} 已交接，等待 Celt 回报。</p>
          <div class="actions">
            <button
              v-for="value in ['已发出', '未发出', '未知']"
              :key="value"
              @click="settle(value)"
            >
              {{ value === "未知" ? "无发送回报" : value }}
            </button>
          </div>
        </template>
        <template v-else>
          <small>{{ phase === "contact" ? "工作台" : "聊天侧栏" }} · 模拟目标
            {{ target }}</small>
          <TemplateDevice
            :name="template.name"
            :host="phase === 'contact' ? '工作台' : '聊天侧栏'"
          >
            <TemplateFields
              :key="run + target + phase"
              :items="template.components"
            >
              <template #[phase]>
                <TemplateSample
                  v-if="component"
                  :item="component"
                  :target="target"
                  simulated
                  @click="advance"
                />
              </template>
            </TemplateFields>
          </TemplateDevice>
          <button @click="phase = 'timeout'">
            模拟超时
          </button>
        </template>
      </section>
      <RecordList
        v-if="results.length"
        compact
        aria-label="模拟结果"
      >
        <RecordItem
          v-for="(result, i) in results"
          :key="i"
        >
          模拟目标 {{ i ? "B" : "A" }} · 已交接 · 发送{{ result }}
        </RecordItem>
      </RecordList>
    </div>
  </Dialog>
</template>
<style scoped>
.preview {
  justify-items: center;
}
</style>
