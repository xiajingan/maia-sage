<script setup lang="ts">
import { computed, onMounted, useTemplateRef } from "vue";
import type { Operation } from "./action-flow";
import OperationContract from "./OperationContract.vue";
import { fieldName, optionLabel, typeName, retryable } from "./work-labels";
import StatusText from "../../ui/StatusText.vue";
const props = defineProps<{ op: Operation; scope: string }>();
defineEmits<{ close: [] }>();
const dialog = useTemplateRef("dialog");
onMounted(() => dialog.value?.showModal());
const inputs = computed(() => Object.entries(props.op.inputs));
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
const meta = [
  ["success", "是否成功", "boolean"],
  ["status", "执行状态", "string"],
  ["duration_ms", "耗时（毫秒）", "integer"],
] as const;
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
            <small v-if="op.contract?.defaults[key] !== undefined">
              默认值 {{ optionLabel(key, op.contract.defaults[key]) }}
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
                {{ key === "confidence" ? "匹配分数" : fieldName(key) }}
                <small>{{ typeName(type) }}{{ op.contract?.optionalOutputs.includes(key) ? " · 可选输出" : "" }}</small>
              </h4>
              <code>$step_id.output.{{ key }}</code>
              <small>旧版 <code>$prev.step_id.output.{{ key }}</code></small>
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
        <small>操作成功或用完重试次数后才有结果。下列路径仅适用于旧版动作。</small>
        <div
          v-for="[key, label, type] in meta"
          :key="key"
          class="operation-meta"
        >
          <span>{{ label }} · {{ typeName(type) }}</span><code>$prev.step_id.{{ key }}</code>
        </div>
      </section>
    </div>
  </dialog>
</template>
