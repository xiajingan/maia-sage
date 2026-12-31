<script setup lang="ts">
import RecordList from "../../ui/RecordList.vue";
import RecordItem from "../../ui/RecordItem.vue";
import { computed, ref } from "vue";
import { submissionButton } from "./followup";
import TemplateDevice from "./TemplateDevice.vue";
import { pageComponents } from "./template-pages";
import { isBindingTemplate } from "./definition";
import BindingCodeForm from "../terminals/BindingCodeForm.vue";
import AutomaticFollowup from "./AutomaticFollowup.vue";
import TemplateFields from "./TemplateFields.vue";
import TemplateSample from "./TemplateSample.vue";
import Dialog from "../../ui/Dialog.vue";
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
const scenario = ref("工作台");
const sidebar = computed(() =>
  pageComponents(props.template.components, props.template.sidebarOrder),
);
const workbench = computed(() =>
  pageComponents(props.template.components, props.template.workbenchOrder),
);
const items = computed(() =>
  scenario.value === "工作台" ? workbench.value : sidebar.value,
);
const automaticInput = computed(
  () =>
    props.template.bindings
      ?.find((b) => b.button === submissionButton(props.template))
      ?.inputs.notes.split(".")[0],
);
const output = ref("");
const index = ref(0);
function resetFollowup(value: string) {
  scenario.value = value;
  index.value = 0;
  output.value = "";
  run.value++;
}
function simulate(button: string, values: Map<string, string | boolean>) {
  const binding = props.template.bindings?.find((b) => b.button === button);
  if (!binding) return;
  const [id, key] = binding.inputs.notes.split(".");
  const item = props.template.components.find((c) => c.id === id);
  const value =
    key === "label"
      ? item?.label
      : key === "content"
        ? item?.content
        : (values.get(id!) ?? "");
  const done = submissionButton(props.template) === button;
  const checked =
    !!binding.inputs.needsFollowUp &&
    values.get(binding.inputs.needsFollowUp.split(".")[0]!) === true;
  if (typeof value !== "string" || (done && !value.trim())) {
    output.value = "请填写跟进内容。";
    return;
  }
  output.value =
    (done
      ? "模拟提交成功 · followup.submitted"
      : "模拟保存成功 · followup.saved") +
    " · " +
    (done ? value.trim() : value || "空白草稿") +
    " · 需要后续跟进 " +
    checked;
  if (done) index.value++;
}
const actor = ref("本人");
const phase = ref<"contact" | "text" | "report" | "timeout">("contact");
const results = ref<string[]>([]);
const inactive = computed(() =>
  phase.value === "contact" ? "text" : "contact",
);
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
        <button
          v-for="label in ['工作台', '侧边栏']"
          :key="label"
          :aria-pressed="scenario === label"
          @click="
            scenario = label;
            changeMode(bindingMode);
          "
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
          :host="scenario"
          binding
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
            :components="items"
            :relogin="bindingMode === '重新核验'"
            @submit="confirmed = true"
          />
        </TemplateDevice>
      </section>
    </div>
    <section
      v-else-if="template.purpose === 'customer_followup'"
      class="asset-panel"
    >
      <small>仅使用示例客户。不会写入真实记录。</small>
      <div class="actions">
        <button
          v-for="mode in ['工作台', '侧边栏', '客户不符', '失去权限', ...(template.mainAction ? ['Celt'] : [])]"
          :key="mode"
          :aria-pressed="scenario === mode"
          @click="resetFollowup(mode)"
        >
          {{ mode }}
        </button>
        <button @click="resetFollowup(scenario)">
          重新开始
        </button>
      </div>
      <h2>{{ template.name }} · 已提交 {{ index }} / 2</h2>
      <div class="asset-panel preview">
        <TemplateDevice
          :name="template.name"
          :host="scenario"
        >
          <p v-if="scenario === '客户不符'">
            <button
              v-for="entry in sidebar.filter(item => item.type === 'contact')"
              :key="entry.id"
              @click="scenario = '侧边栏'"
            >
              {{ entry.label }} · 林晓
            </button>
            请进入对应客户的侧边栏。
          </p>
          <p v-else-if="scenario === '失去权限'">
            请重新验证账号权限。
          </p>
          <AutomaticFollowup
            v-else-if="scenario === 'Celt' && template.mainAction"
            model-value="【自动测试】示例跟进"
            :items="sidebar"
            :input="automaticInput"
            :completion="submissionButton(template)"
            disabled
          />
          <p v-else-if="scenario === 'Celt'">
            仅允许本人填写，不能自动提交。
          </p>
          <p v-else-if="index === 2">
            所有客户已提交。
          </p>
          <template v-else>
            <TemplateFields
              :key="run + '-' + index"
              :items="items"
              manual
              :completion="submissionButton(template)"
              @invoke="simulate"
            >
              <template #contact="{ item }">
                <button
                  type="button"
                  class="mobile-target"
                  :disabled="scenario !== '工作台'"
                  @click="scenario = '侧边栏'; output = '已进入目标会话'"
                >
                  <strong>{{ index ? "周宁" : "林晓" }}</strong><span>{{ item.label }}</span>
                </button>
              </template>
              <template #text="{ item }">
                <p class="mobile-message">
                  {{ item.content }}
                </p>
                <button
                  type="button"
                  class="mobile-target"
                  :disabled="scenario !== '侧边栏'"
                  @click="output = '模拟填入聊天输入框，不发送消息'"
                >
                  {{ item.label }}
                </button>
                <small class="mobile-label">{{
                  scenario === "侧边栏"
                    ? "仅填入，不发送。"
                    : "请到目标客户侧边栏填入。"
                }}</small>
              </template>
            </TemplateFields>
          </template>
        </TemplateDevice>
      </div>
      <p role="status">
        {{ output }}
      </p>
    </section>
    <div
      v-else
      class="asset-panel"
    >
      <small>仅模拟两个目标的页面切换，不访问客户或发送消息。</small>
      <div class="actions">
        <button
          v-for="mode in template.mainAction ? ['本人', 'Celt'] : ['本人']"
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
          <small>{{ phase === "contact" ? "工作台" : "侧边栏" }} · 模拟目标
            {{ target }}</small>
          <TemplateDevice
            :name="template.name"
            :host="phase === 'contact' ? '工作台' : '侧边栏'"
          >
            <TemplateFields
              :key="run + target + phase"
              :items="phase === 'text' ? sidebar : workbench"
            >
              <template #[inactive]>
                <p
                  v-if="phase === 'contact'"
                  class="mobile-label"
                >
                  待发送正文 · 进入目标客户的侧边栏后可填入。
                </p>
                <p
                  v-else
                  class="mobile-target"
                >
                  <strong>{{ target === "B" ? "周宁" : "林晓" }}</strong>
                </p>
              </template>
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
