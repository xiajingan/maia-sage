<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Check } from "typebox/value";
import { BindingPageStartInputSchema } from "maia-mud-client/schemas";
import type { CompleteTerminalBindingPageData } from "maia-mud-client";
import type { TerminalBindingApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";
import { terminalBindingPath } from "./wecom-binding-route";

const props = defineProps<{
  api: TerminalBindingApi;
  returned: boolean;
  authorization?: CompleteTerminalBindingPageData["body"];
}>();
const code = ref("");
const busy = ref(false);
const status = ref<"waiting" | "completed">();
const message = ref("");
const lifetime = new globalThis.AbortController();
const invalidCode = "本轮无法绑定，请核对有效绑定码。";

async function submit() {
  if (busy.value || lifetime.signal.aborted) return;
  const data = { bindingCode: code.value.trim() };
  if (!Check(BindingPageStartInputSchema, data)) {
    message.value = invalidCode;
    return;
  }
  busy.value = true;
  message.value = "";
  const signal = lifetime.signal;
  try {
    const result = await props.api.startTerminalBindingPage(
      data.bindingCode,
      signal,
    );
    if (signal.aborted) return;
    const destination = new globalThis.URL(result.authorizationUrl);
    if (
      destination.origin !== "https://open.weixin.qq.com" ||
      destination.pathname !== "/connect/oauth2/authorize" ||
      destination.username ||
      destination.password
    )
      throw new Error();
    code.value = "";
    globalThis.location.replace(destination.href);
  } catch (error) {
    if (signal.aborted) return;
    busy.value = false;
    message.value =
      error instanceof ApiFailure &&
      [400, 401, 403, 404, 409, 410].includes(error.status)
        ? invalidCode
        : "暂时无法核实本轮绑定。请回到原终端页面查看进度。";
  }
}

async function finishAuthorization() {
  if (!props.authorization) {
    message.value = "本轮企微授权未完成，请回到原终端页面查看进度。";
    return;
  }
  busy.value = true;
  const signal = lifetime.signal;
  try {
    const result = await props.api.completeTerminalBindingPage(
      props.authorization,
      signal,
    );
    if (!signal.aborted)
      status.value = result.phase === "completed" ? "completed" : "waiting";
  } catch (error) {
    if (signal.aborted) return;
    message.value =
      error instanceof ApiFailure &&
      [400, 401, 403, 404, 409, 410].includes(error.status)
        ? invalidCode
        : "本轮绑定结果待核实，请回到原终端页面查看进度。";
  } finally {
    if (!signal.aborted) busy.value = false;
  }
}

function dispose() {
  lifetime.abort();
  code.value = "";
}
onMounted(() => {
  globalThis.window.addEventListener("pagehide", dispose, { once: true });
  if (props.returned) void finishAuthorization();
});
onBeforeUnmount(() => {
  globalThis.window.removeEventListener("pagehide", dispose);
  dispose();
});
</script>
<template>
  <main id="main">
    <section
      class="panel landing"
      :aria-busy="busy"
    >
      <h1>账号绑定</h1>
      <form
        v-if="!returned"
        class="binding-code-form"
        @submit.prevent="submit"
      >
        <p>输入本轮终端绑定码，使用当前企业微信账号完成核验。</p>
        <label for="binding-code">绑定码</label>
        <input
          id="binding-code"
          v-model="code"
          required
          autocomplete="off"
          autocapitalize="off"
          :spellcheck="false"
          :disabled="busy"
        >
        <div>
          <button
            type="submit"
            :disabled="busy"
            class="primary"
          >
            提交
          </button>
        </div>
      </form>
      <p
        v-if="busy"
        role="status"
      >
        正在核验本轮绑定…
      </p>
      <p
        v-else-if="status === 'completed'"
        role="status"
      >
        本轮绑定已完成。请回到原终端页面查看已绑定账号。
      </p>
      <p
        v-else-if="status === 'waiting'"
        role="status"
      >
        已提交，正在等待绑定结果。请回到原终端页面查看进度。
      </p>
      <p
        v-if="message"
        role="alert"
      >
        {{ message }}
      </p>
      <div v-if="!busy">
        <a
          :href="returned ? terminalBindingPath : '/'"
          class="action-link"
        >{{
          returned ? "返回账号绑定" : "返回应用"
        }}</a>
      </div>
    </section>
  </main>
</template>

<style scoped>
.binding-code-form {
  display: grid;
  gap: var(--space-3);
  max-width: var(--reading-width);
}
.binding-code-form input {
  min-height: var(--control-height);
  padding: var(--space-2) var(--space-3);
  border: var(--line-thin) solid var(--color-line);
  border-radius: var(--radius-control);
  font: inherit;
}
</style>
