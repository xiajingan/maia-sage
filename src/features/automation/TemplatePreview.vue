<script setup lang="ts">
import { computed, ref } from "vue";
import FocusSimulation from "./FocusSimulation.vue";
import TemplateDevice from "./TemplateDevice.vue";
import { isBindingTemplate } from "./definition";
import BindingCodeForm from "../terminals/BindingCodeForm.vue";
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
          binding
        >
          <p
            v-if="confirmed && !template.focusPages?.[0]?.advance.length"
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
            :confirmed="confirmed"
            :focus-pages="template.focusPages"
            :relogin="bindingMode === '重新核验'"
            @submit="code = ''; confirmed = true"
          />
        </TemplateDevice>
      </section>
    </div>
    <FocusSimulation
      v-else
      :template="template"
    />
  </Dialog>
</template>
<style scoped>
.preview {
  justify-items: center;
}
</style>
