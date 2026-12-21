<script setup lang="ts">
import { stage, type combineReadiness } from "./action-readiness";
defineProps<{
  builtin?: keyof typeof stage | undefined;
  result: ReturnType<typeof combineReadiness>;
}>();
</script>
<template>
  <small
    class="action-readiness"
    role="status"
  >
    <template v-if="!result.total">暂无可用终端，请先核对终端登记和插件使用范围。</template>
    <template v-else-if="builtin">
      <span v-if="builtin !== 'exit'">
        {{ stage[builtin] }} {{ result.ready }}/{{ result.total }}
      </span>
      <span v-if="builtin === 'bind_login' && result.ready">可由 Celt 启动企微，需本人完成登录。</span>
      <span v-if="builtin === 'send' && result.ready">提交时仍需核对授权会话和正文。</span>
      <span v-if="builtin === 'exit_preview' && result.ready">预览不会退出企微。</span>
      <span
        v-for="reason in result.waiting"
        :key="reason"
      >{{ reason }}</span>
      <span v-if="!result.waiting.length && result.ready < result.total">执行条件待核对，请刷新后重试。</span>
    </template>
    <template v-else>
      终端就绪 {{ result.ready }}/{{ result.total }}，待核对
      {{ result.unknown }}
      <span v-if="result.ready < result.total">请检查终端在线状态、实装版本与操作授权。</span>
    </template>
  </small>
</template>
<style scoped>
.action-readiness {
  display: grid;
  gap: var(--space-1);
  margin-block-start: var(--space-1);
}
</style>
