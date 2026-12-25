<script setup lang="ts">
import "./work-operations.css";
import type { Operation } from "./action-flow";

defineProps<{ operationId?: string; contract: Operation["contract"] }>();
const entries = {
  ordinary: "普通动作",
  bind: "绑定企微账号",
  send: "发送企微消息",
  exit_preview: "退出企微确认",
  exit: "确认后退出企微",
};
const sections = [
  ["preconditions", "执行前提"],
  ["effects", "操作影响"],
  ["postconditions", "成功后"],
  ["failures", "失败情况"],
] as const;
</script>
<template>
  <section
    aria-label="操作约束"
    class="work-stack"
  >
    <div class="operation-facts">
      <span>适用场景 ·
        {{
          operationId === "launch_app" ? "准备登录时打开已授权的应用" : contract.entryPoints.map((id) => entries[id]).join("、") || "暂无"
        }}</span>
      <span>最低版本 · Celt {{ contract.minimumClient }}</span>
    </div>
    <div class="operation-cards">
      <article
        v-for="[key, title] in sections"
        :key="key"
      >
        <h4>{{ title }}</h4>
        <p
          v-for="line in contract[key]"
          :key="line"
        >
          {{ line }}
        </p>
      </article>
      <article>
        <h4>结果有效期</h4>
        <p>{{ contract.lifetime }}</p>
      </article>
      <article>
        <h4>示例</h4>
        <p>{{ contract.example }}</p>
      </article>
      <article>
        <h4>反例</h4>
        <p>{{ contract.counterexample }}</p>
      </article>
    </div>
  </section>
</template>
