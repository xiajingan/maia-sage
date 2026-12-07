<script setup lang="ts">
import PageHeader from "../../ui/PageHeader.vue";
</script>

<template>
  <main id="main">
    <section class="panel landing">
      <PageHeader title="姓名授权已返回" />
      <p role="status">
        请回到原 Maia 窗口核对授权结果。若原会话已关闭，请登录 Maia 后重新发起授权。
      </p>
      <div>
        <a
          class="action-link"
          href="/"
        >返回 Maia</a>
      </div>
    </section>
  </main>
</template>
