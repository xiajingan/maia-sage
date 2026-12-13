<script setup lang="ts">
import type { PluginOperation } from "../../api/mud";

defineProps<{
  operation: PluginOperation;
  source?: string;
  minCeltVersion?: string;
  initiallyOpen?: boolean;
}>();
</script>

<template>
  <details :open="initiallyOpen">
    <summary>{{ operation.name }} · v{{ operation.version }}</summary>
    <div>
      <p>{{ operation.description }}</p>
      <dl class="terminal-facts">
        <div v-if="source">
          <dt>来源版本</dt>
          <dd>{{ source }}</dd>
        </div>
        <div>
          <dt>适用应用</dt>
          <dd>
            {{
              operation.application === "wecom"
                ? "企业微信"
                : operation.application
            }}
          </dd>
        </div>
        <div v-if="minCeltVersion">
          <dt>最低 Celt 版本</dt>
          <dd>{{ minCeltVersion }}</dd>
        </div>
      </dl>
      <slot />
      <details>
        <summary>输入与输出</summary>
        <h3>输入</h3>
        <pre>{{ JSON.stringify(operation.inputSchema, null, 2) }}</pre>
        <h3>输出</h3>
        <pre>{{ JSON.stringify(operation.outputSchema, null, 2) }}</pre>
      </details>
    </div>
  </details>
</template>
