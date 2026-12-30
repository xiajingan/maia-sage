<script setup lang="ts">
defineProps<{ disabled?: boolean }>();
defineEmits<{ submit: [] }>();
const notes = defineModel<string>({ default: "" });
</script>
<template>
  <p>Celt 自动填写示例内容并提交，不读取聊天记录。</p>
  <label class="local-field">
    <span>自动跟进内容</span>
    <input
      v-model="notes"
      type="text"
      maxlength="2000"
      autocomplete="off"
      :disabled="disabled"
      @keydown.enter.prevent
    >
  </label>
  <button
    class="local-action primary mobile-primary"
    type="button"
    :disabled="disabled || !notes.startsWith('【自动测试】')"
    @click="$emit('submit')"
  >
    自动提交跟进记录
  </button>
</template>
<style scoped src="./template-fields.css"></style>
