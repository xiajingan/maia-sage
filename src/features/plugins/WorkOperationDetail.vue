<script setup lang="ts">
import { recognitionTarget } from "./recognition";
import { computed, ref, onMounted, useTemplateRef } from "vue";
import type { Operation } from "./action-flow";
import OperationContract from "./OperationContract.vue";
import { fieldName, optionLabel, typeName, retryable, terminalRequirement, outputLabel } from "./work-labels";
import StatusText from "../../ui/StatusText.vue";
const props = defineProps<{ op: Operation; scope: string }>();
defineEmits<{ close: [] }>();
const dialog = useTemplateRef("dialog");
onMounted(() => dialog.value?.showModal());
const mode = ref(props.op.inputs.by?.enum?.[0] ?? "");
const target = computed(() => recognitionTarget(props.op, mode.value));
const inputs = computed(() => Object.entries(target.value.inputs));
const outputs = computed(() => Object.entries(props.op.outputs));
const evidence: Record<string, string> = {
  foreground: "前台窗口",
  template: "区域截图与模板匹配",
  windows_ocr: "Windows OCR",
  model: "已获准的模型",
  verified_control: "控件和匹配位置",
  search_focus: "搜索框焦点",
  focused_control: "当前输入控件焦点",
};
</script>
<template>
  <dialog
    ref="dialog"
    class="operation-detail"
    aria-labelledby="operation-title"
    @close="$emit('close')"
  >
    <header>
      <div>
        <small>{{ scope }} · {{ op.category ?? "操作详情" }}</small>
        <h2 id="operation-title">
          {{ op.name }} <code>{{ op.id }} · v{{ op.version }}</code>
        </h2>
      </div>
      <button
        type="button"
        @click="dialog?.close()"
      >
        关闭
      </button>
    </header>
    <div class="operation-body">
      <section aria-label="使用说明">
        <p>{{ op.description ?? op.name }}</p>
        <div class="operation-facts">
          <StatusText
            :label="op.available ? '可选' : '暂不可用'"
            :tone="op.available ? 'success' : 'warning'"
          />
          <span>{{
            retryable(op) ? "只读操作，可配置重试" : "不自动重试"
          }}</span>
          <span v-if="evidence[op.evidence]">核验依据 · {{ evidence[op.evidence] }}</span>
        </div>
        <p v-if="op.available && terminalRequirement(op.id)">
          {{ terminalRequirement(op.id) }}
        </p>
        <p v-if="!op.available">
          {{
            op.reason === "MODEL_UNAVAILABLE"
              ? "尚未配置可用的识别模型，当前不能添加到动作中。"
              : "当前环境未开放此操作。"
          }}
        </p>
      </section>
      <OperationContract
        v-if="op.contract"
        :contract="op.contract"
      />
      <section aria-label="输入参数">
        <h3>
          输入参数 <small>{{ inputs.length }} 项</small>
        </h3>
        <label v-if="op.inputs.by?.enum">预览识别方式
          <select v-model="mode">
            <option
              v-for="name in op.inputs.by.enum"
              :key="name"
              :value="name"
            >{{ optionLabel("by",name) }}</option>
          </select>
        </label>
        <div
          v-if="inputs.length"
          class="operation-cards"
        >
          <article
            v-for="[key, field] in inputs"
            :key="key"
          >
            <h4>
              {{ key === "threshold" ? "二值化阈值" : fieldName(key) }}
              <code>{{ key }}</code>
            </h4>
            <small>{{ typeName(field.type) }} ·
              {{ field.required ? "必填" : "可选" }}
              <template
                v-if="
                  field.minimum !== undefined && field.maximum !== undefined
                "
              >
                · {{ field.minimum }} 至 {{ field.maximum }}</template>
              <template v-else-if="field.minimum !== undefined">
                · 最小 {{ field.minimum }}</template>
              <template v-else-if="field.maximum !== undefined">
                · 最大 {{ field.maximum }}</template>
            </small>
            <small v-if="target.contract?.defaults[key] !== undefined">
              默认值 {{ optionLabel(key, target.contract.defaults[key]) }}
            </small>
            <p v-if="op.inputDescriptions?.[key]">
              {{ op.inputDescriptions[key] }}
            </p>
            <p v-if="field.enum?.length">
              可选值
              <code>{{
                field.enum.map((value) => optionLabel(key, value)).join(" / ")
              }}</code>
            </p>
          </article>
        </div>
        <p v-else>
          此操作无需填写参数。
        </p>
      </section>
      <section aria-label="输出结果">
        <h3>
          输出结果 <small>{{ outputs.length }} 项</small>
        </h3>
        <template v-if="outputs.length">
          <p>
            后续步骤可在参数映射中选择以下结果。示例中的
            <code>step_id</code> 代表当前步骤标识。
          </p>
          <div class="operation-cards">
            <article
              v-for="[key, type] in outputs"
              :key="key"
            >
              <h4>
                {{ outputLabel(key, op.id) }}
                <small>{{ typeName(type) }}{{ op.contract?.optionalOutputs.includes(key) ? " · 可选输出" : "" }}</small>
              </h4>
              <code>$step_id.output.{{ key }}</code>
              <p v-if="op.outputDescriptions?.[key]">
                {{ op.outputDescriptions[key] }}
              </p>
            </article>
          </div>
        </template>
        <p v-else>
          此操作仅返回步骤执行信息。
        </p>
      </section>
      <section aria-label="步骤执行信息">
        <h3>步骤执行信息</h3>
        <p>是否成功 · 布尔 <code>$step_id.successed</code></p>
        <small>操作成功或用完重试次数后才有结果，再按「失败即结束」决定是否继续。</small>
      </section>
    </div>
  </dialog>
</template>
