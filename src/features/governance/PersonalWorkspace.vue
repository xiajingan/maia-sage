<script setup lang="ts">
import Button from "primevue/button";
import type { SessionState } from "../../auth/session";
import PageHeader from "../../ui/PageHeader.vue";
import StatusText from "../../ui/StatusText.vue";
defineProps<{ state: SessionState }>();
defineEmits<{ reload: [] }>();
</script>
<template>
  <PageHeader
    compact
    title="空间概览"
  >
    <template
      v-if="state.session?.membership.role !== 'member'"
      #actions
    >
      <Button
        :label="state.phase === 'degraded' ? '重新读取成员' : '刷新成员'"
        severity="secondary"
        outlined
        :aria-busy="state.phase === 'loading'"
        :disabled="state.phase === 'loading'"
        @click="$emit('reload')"
      />
    </template>
  </PageHeader>
  <section
    v-if="state.session?.membership.role === 'member'"
    class="panel notice"
    aria-label="当前成员"
  >
    <p>{{ state.session.user.loginName }} · 成员</p>
  </section>
  <section
    v-else
    class="panel members-panel"
    aria-labelledby="members-title"
    :aria-busy="state.phase === 'loading'"
  >
    <div class="panel-heading">
      <h2 id="members-title">
        空间成员
      </h2>
    </div>
    <template v-if="state.phase === 'loading'">
      <div
        role="status"
        class="notice"
      >
        <StatusText
          label="正在确认工作空间与成员…"
          tone="info"
        />
      </div>
      <div
        class="skeleton"
        aria-hidden="true"
      />
    </template>
    <div
      v-else-if="state.phase === 'degraded'"
      role="status"
      class="notice warning"
    >
      <p>{{ state.message }}</p>
      <p
        v-if="state.requestId"
        class="muted"
      >
        关联编号：{{ state.requestId }}
      </p>
    </div>
    <template v-else-if="state.members">
      <div
        v-if="state.members.items.length"
        class="table-scroll"
      >
        <table aria-labelledby="members-title">
          <thead>
            <tr>
              <th scope="col">
                成员
              </th>
              <th scope="col">
                角色
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="member in state.members.items"
              :key="member.userId"
            >
              <th scope="row">
                <span class="member-name">{{ member.loginName }}</span><span
                  v-if="member.userId === state.session?.user.id"
                  class="self"
                >本人</span>
              </th>
              <td>{{ member.role === "manager" ? "管理者" : member.role }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div
        v-else
        class="notice"
      >
        <h3>暂未读取到成员</h3>
        <p>可刷新成员以再次核对。</p>
      </div>
    </template>
  </section>
</template>
