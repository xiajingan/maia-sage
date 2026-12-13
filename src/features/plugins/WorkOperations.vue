<script setup lang="ts">
import type { Operation } from "./action-flow";
import StatusText from "../../ui/StatusText.vue";
defineProps<{ items: Operation[] }>();
const descriptions: Record<string, string> = {
  open_qiwei: "核验当前账号的企业微信窗口",
  cv_locate: "在指定区域内定位模板并返回匹配框",
  cv_contain: "检查指定区域内是否出现模板",
  click: "在已核验的匹配位置点击",
  key_input: "向受控搜索框输入指定按键",
  paste: "在受控搜索框粘贴文本",
  ocr_verify: "识别区域文字并核对期望值",
  llm_recognize: "使用已批准的模型核对区域内容",
  send_text: "使用经授权的发送流程发送文本",
};
</script>
<template>
  <div
    v-for="scope in ['common', 'environment']"
    :key="scope"
  >
    <h3>{{ scope === "common" ? "通用" : "企微专属" }}</h3>
    <ul class="plugin-operations">
      <li
        v-for="op in items.filter((o) => o.scope === scope)"
        :key="op.id"
      >
        <details>
          <summary>
            {{ op.name }} · v{{ op.version }}
            <StatusText
              v-if="!op.available"
              label="暂不可用"
              tone="warning"
            />
          </summary>
          <div>
            <p>{{ descriptions[op.id] ?? op.name }}</p>
            <p v-if="!op.available">
              {{
                op.id === "llm_recognize"
                  ? "当前未配置可用的识别模型。"
                  : "此操作未开放给当前环境。"
              }}
            </p>
            <p>输入 · {{ Object.keys(op.inputs).length ? "" : "无" }}</p>
            <p
              v-for="(input, key) in op.inputs"
              :key="key"
            >
              {{ key }} · {{ input.type }} ·
              {{ input.required ? "必填" : "可选" }} {{ input.enum?.join(" / ")
              }}{{
                input.minimum !== undefined
                  ? " · " + input.minimum + " 至 " + input.maximum
                  : ""
              }}
            </p>
            <p>
              输出 · {{ Object.keys(op.outputs).length ? "" : "仅执行状态" }}
            </p>
            <p
              v-for="(type, key) in op.outputs"
              :key="key"
            >
              {{ key }} · {{ type }}
            </p>
            <small>风险 {{ op.risk }} · 重试 {{ op.retry }} · 证据
              {{ op.evidence }}</small>
          </div>
        </details>
      </li>
    </ul>
  </div>
</template>
