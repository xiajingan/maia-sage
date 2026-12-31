<script setup lang="ts">
import type { AutomationCatalogApi } from "./api/automation-catalog";
import { clearNameReturn } from "./features/contacts/name-context";
import { ref, watch, onBeforeUnmount, computed, nextTick } from "vue";
import type { createSessionController } from "./auth/session";
import type {
  WecomApi,
  NameApi,
  TerminalBindingApi,
  AccountReadinessApi,
  AccountResourceApi,
  TerminalAccessApi,
  WecomExitApi,
} from "./api/mud";
import WecomWorkspace from "./features/wecom/WecomWorkspace.vue";
import WecomInstanceWorkspace from "./features/wecom/WecomInstanceWorkspace.vue";
import ContactWorkspace from "./features/contacts/ContactWorkspace.vue";
import PersonalWorkspace from "./features/governance/PersonalWorkspace.vue";
import TerminalWorkspace from "./features/terminals/TerminalWorkspace.vue";
import AccountWorkspace from "./features/accounts/AccountWorkspace.vue";
import AccountReadinessWorkspace from "./features/terminals/AccountReadinessWorkspace.vue";
import type { ListPosition } from "./ui/pagination-focus";
import type { ExecutionApi } from "./api/execution-tasks";
import { taskRoute } from "./features/tasks/route";
import ExecutionTasks from "./features/tasks/ExecutionTasks.vue";
import type { AutomationApi } from "./api/automation";
import { automationRoute, assetPath, assetNames, catalogPath, catalogNames } from "./features/automation/route";
import AutomationWorkspace from "./features/automation/AutomationWorkspace.vue";
import WorkspaceNavGroup from "./ui/WorkspaceNavGroup.vue";
import WorkspaceIcon from "./ui/WorkspaceIcon.vue";
import BrandMark from "./ui/BrandMark.vue";
import PageHeader from "./ui/PageHeader.vue";
const props = defineProps<{
  controller?: ReturnType<typeof createSessionController>;
  bootError?: boolean;
  api?: WecomApi & Partial<NameApi & TerminalBindingApi & AccountReadinessApi & AccountResourceApi & TerminalAccessApi & WecomExitApi & {work:AutomationCatalogApi;assets:AutomationApi;execution:ExecutionApi}>;
  wecomNamesEnabled?: boolean;
}>();
const path = ref(
  typeof globalThis.location === "undefined"
    ? "/"
    : globalThis.location.pathname,
);
const automation = computed(() => automationRoute(path.value));
const appHome = computed(() => path.value === "/" || path.value === "/home");
const contactsRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/channel-app-instances\/([1-9]\d*)\/contacts$/.exec(
    path.value,
  ),
);
const installRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/wecom(?:\/install-operations\/([1-9]\d*))?$/.exec(
    path.value,
  ),
);
const wecomInstanceRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/wecom\/instances\/([1-9]\d*)$/.exec(path.value),
);
const tasksRoute = computed(() => taskRoute(path.value));
const accountRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/accounts\/([1-9]\d*)\/readiness$/.exec(path.value),
);
const accountsRoute = computed(() =>
  /^\/workspaces\/([1-9]\d*)\/accounts$/.exec(path.value),
);
function signIn() {
  clearNameReturn();
  void props.controller?.signIn();
}
// History carries only the lookup key. Cursors and row identities belong to this live session.
const positions = new Map<string, ListPosition & { path: string; parent?: string }>();
const listEntry = ref<string>();
const returningList = computed(() => {
  const position = listEntry.value ? positions.get(listEntry.value) : undefined;
  return position?.path === path.value ? position : undefined;
});
// On the way back from a sub-action this entry describes the editor itself.
// Preserve the preceding link so a second Back returns to its original caller.
const assetSource = computed(() => {
  const position = listEntry.value ? positions.get(listEntry.value) : undefined;
  if (position?.path !== path.value) return position;
  return position.parent ? positions.get(position.parent) : undefined;
});
function rememberList(position: ListPosition) {
  const key = listEntry.value && positions.get(listEntry.value)?.path === path.value
    ? listEntry.value : globalThis.crypto.randomUUID();
  const parent = key === listEntry.value ? positions.get(key)?.parent : listEntry.value;
  positions.set(key, { path: path.value, scrollY: globalThis.scrollY, ...position, parent });
  globalThis.history.replaceState({ ...globalThis.history.state, sageListEntry: key }, "");
  return key;
}
function navigate(target: string, entry?: string) {
  path.value = target;
  listEntry.value = entry;
  if (typeof globalThis.history !== "undefined")
    globalThis.history.pushState(entry ? { sageListEntry: entry } : null, "", target);
}
function backToList(target: string) {
  if (listEntry.value && positions.get(listEntry.value)?.path === target)
    globalThis.history.back();
  else navigate(target);
}
function backFromAsset(target: string) {
  if (assetSource.value) globalThis.history.back();
  else navigate(target);
}
const editor=ref<{ guard:(resume:()=>void)=>boolean }>()
function replaceWork(target:string){
  globalThis.history.replaceState(globalThis.history.state,"",target)
  path.value=target
}
function followWorkspace(event: globalThis.MouseEvent, target: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  if (path.value === target) return;
  const proceed=()=>{
    const source = listEntry.value && positions.get(listEntry.value);
    if (source && source.path === target &&
      (tasksRoute.value || automation.value?.kind === "template")) {
      backToList(target);
      return;
    }
    navigate(target);
    void nextTick(focusMain);
  }
  if(!editor.value?.guard(proceed))proceed()
}
// Allow feature views to link to an asset using a normal, copyable deep link.
// Leave editor-owned clicks, external pages, downloads and new tabs to their handlers.
function followAssetLink(event: globalThis.MouseEvent) {
  if (event.defaultPrevented || !(event.target instanceof globalThis.Element)) return;
  const link = event.target.closest("a[href]");
  if (
    !(link instanceof globalThis.HTMLAnchorElement) ||
    link.hasAttribute("download") ||
    (link.target && link.target !== "_self") ||
    link.origin !== globalThis.location.origin || link.search || link.hash
  ) return;
  const route = automationRoute(link.pathname);
  if (route && route.workspaceId === props.controller?.state.session?.rootWorkspace.id)
    followWorkspace(event, link.pathname);
}
function normalizeBusinessUrl() {
  if (
    (path.value === "/terminals" || contactsRoute.value ||
      installRoute.value ||
      wecomInstanceRoute.value || automation.value ||
      tasksRoute.value || accountRoute.value || accountsRoute.value) &&
    (globalThis.location.search || globalThis.location.hash)
  )
    globalThis.history.replaceState(globalThis.history.state, "", globalThis.location.pathname);
}
function onPopState() {
  if(path.value!==globalThis.location.pathname && editor.value?.guard(()=>globalThis.history.back())){
    globalThis.history.pushState(listEntry.value?{sageListEntry:listEntry.value}:null,"",path.value)
    return
  }
  listEntry.value = globalThis.history.state?.sageListEntry;
  path.value = globalThis.location.pathname;
  normalizeBusinessUrl();
}
function focusMain() {
  globalThis.document.getElementById("main")?.focus();
}
if (typeof globalThis.window !== "undefined") {
  globalThis.window.addEventListener("popstate", onPopState);
  globalThis.window.addEventListener("hashchange", onPopState);
  normalizeBusinessUrl();
}
onBeforeUnmount(() => {
  if (typeof globalThis.window !== "undefined")
    globalThis.window.removeEventListener("popstate", onPopState);
  if (typeof globalThis.window !== "undefined")
    globalThis.window.removeEventListener("hashchange", onPopState);
});
function wecomPath() {
  return `/workspaces/${props.controller?.state.session?.rootWorkspace.id}/wecom`;
}
function accountsPath() {
  return `/workspaces/${props.controller?.state.session?.rootWorkspace.id}/accounts`;
}
function tasksPath() {
  const workspaceId = props.controller?.state.session?.rootWorkspace.id;
  return workspaceId ? `/workspaces/${workspaceId}/tasks` : "/";
}
function operationPath(id: string) {
  const target = `${wecomPath()}/install-operations/${id}`;
  if (path.value === target) return;
  path.value = target;
  if (typeof globalThis.history !== "undefined")
    globalThis.history.replaceState(null, "", target);
}
function contactsPath(instanceId: string) {
  const fromInstance = Boolean(wecomInstanceRoute.value);
  navigate(
    `/workspaces/${props.controller?.state.session?.rootWorkspace.id}/channel-app-instances/${instanceId}/contacts`, fromInstance ? listEntry.value : undefined,
  );
  if (fromInstance) globalThis.history.replaceState({ ...globalThis.history.state, sageFromInstance: true }, "");
}
function instancePath(instanceId: string, position?: ListPosition) {
  if (contactsRoute.value && globalThis.history.state?.sageFromInstance) {
    globalThis.history.back();
    return;
  }
  const entry = position && rememberList(position);
  navigate(`${wecomPath()}/instances/${instanceId}`, entry);
}
function backToEnvironment() {
  const source = listEntry.value && positions.get(listEntry.value);
  backToList(source ? source.path : wecomPath());
}
function openAccount(accountId: string, cursor?: string, filters?: Omit<ListPosition, "cursor" | "itemId">) {
  const workspaceId = props.controller?.state.session?.rootWorkspace.id;
  if (workspaceId) navigate(`/workspaces/${workspaceId}/accounts/${accountId}/readiness`,
    accountsRoute.value ? rememberList({ itemId: accountId, cursor, ...filters }) : undefined);
}
const wecomRoute = computed(
  () => installRoute.value || wecomInstanceRoute.value,
);
const inEnvironment = computed(() => Boolean(
  wecomRoute.value || contactsRoute.value || (automation.value && automation.value.kind in catalogNames),
));
const inAuthoring = computed(() => Boolean(automation.value && automation.value.kind in assetNames));
watch(
  () => props.controller?.state.session,
  (value, previous) => {
    if (previous && value !== previous) {
      positions.clear();
      if (!props.controller?.state.loginRequired) navigate("/");
    }
  },
  { flush: "sync" },
);
</script>
<template>
  <a
    href="#main"
    class="skip"
    @click.prevent="focusMain"
  >跳到主要内容</a>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand-host">
        <BrandMark /><span>Sage 工作空间</span>
      </div>
      <div class="terminal-actions">
        <button
          v-if="controller?.state.canLogout"
          @click="
            clearNameReturn();
            controller.logout();
          "
        >
          退出登录
        </button>
        <span v-else>个人办公空间</span>
      </div>
    </div>
  </header>
  <div :class="{ 'workspace-layout': controller?.state.session && !bootError }">
    <aside
      v-if="controller?.state.session && !bootError"
      class="workspace-sidebar"
    >
      <div class="workspace-context">
        <small>当前工作空间</small>
        {{ controller.state.session.rootWorkspace.name }}
      </div>
      <nav
        class="workspace-nav"
        aria-label="工作空间"
      >
        <ul>
          <li>
            <a
              href="/"
              :aria-current="appHome ? 'page' : undefined"
              @click="followWorkspace($event, '/')"
            >
              <WorkspaceIcon name="home" />空间概览
            </a>
          </li>
          <li>
            <a
              href="/terminals"
              :aria-current="path === '/terminals' ? 'page' : undefined"
              @click="followWorkspace($event, '/terminals')"
            >
              <WorkspaceIcon name="desktop" />终端
            </a>
          </li>
          <li v-if="api?.listAccounts">
            <a
              :href="accountsPath()"
              :aria-current="accountsRoute ? 'page' : accountRoute ? 'location' : undefined"
              @click="followWorkspace($event, accountsPath())"
            >
              <WorkspaceIcon name="account" />账号
            </a>
            <ul v-if="accountRoute">
              <li><span aria-current="page">账号状态</span></li>
            </ul>
          </li>
          <li v-if="api?.execution && api.assets">
            <a
              :href="tasksPath()"
              :aria-current="tasksRoute?.page === 'list' ? 'page' : tasksRoute ? 'location' : undefined"
              @click="followWorkspace($event, tasksPath())"
            >
              <WorkspaceIcon name="tasks" />任务
            </a>
            <ul v-if="tasksRoute && tasksRoute.page !== 'list'">
              <li><span aria-current="page">{{ tasksRoute.page === "create" ? "创建任务" : "任务详情" }}</span></li>
            </ul>
          </li>
          <WorkspaceNavGroup
            v-if="api?.work && api.assets"
            id="authoring-options"
            label="执行编排"
            icon="flow"
            :href="assetPath(controller.state.session.rootWorkspace.id, 'template')"
            :path="path"
            :current="inAuthoring"
            @follow="followWorkspace($event, assetPath(controller.state.session.rootWorkspace.id, 'template'))"
          >
            <li
              v-for="(name, kind) in assetNames"
              :key="kind"
            >
              <a
                :href="assetPath(controller.state.session.rootWorkspace.id, kind)"
                :aria-current="automation?.kind === kind ? automation.id ? 'location' : 'page' : undefined"
                @click="followWorkspace($event, assetPath(controller.state.session.rootWorkspace.id, kind))"
              >{{ name }}</a>
            </li>
          </WorkspaceNavGroup>
          <WorkspaceNavGroup
            v-if="api"
            id="environment-options"
            label="工作环境"
            icon="settings"
            :href="wecomPath()"
            :path="path"
            :current="inEnvironment"
            @follow="followWorkspace($event, wecomPath())"
          >
            <li>
              <a
                :href="wecomPath()"
                :aria-current="installRoute && !installRoute[2] ? 'page' : wecomRoute || contactsRoute ? 'location' : undefined"
                @click="followWorkspace($event, wecomPath())"
              >应用授权</a>
              <ul v-if="contactsRoute || wecomInstanceRoute || installRoute?.[2]">
                <li v-if="contactsRoute">
                  <a
                    :href="wecomPath() + '/instances/' + contactsRoute[2]"
                    @click="followWorkspace($event, wecomPath() + '/instances/' + contactsRoute[2])"
                  >企业实例</a>
                  <ul><li><span aria-current="page">内部联系人</span></li></ul>
                </li>
                <li v-else>
                  <span aria-current="page">{{ wecomInstanceRoute ? "企业实例" : "本次接入" }}</span>
                </li>
              </ul>
            </li>
            <template v-if="api.work && api.assets">
              <li
                v-for="(name, kind) in catalogNames"
                :key="kind"
              >
                <a
                  :href="catalogPath(controller.state.session.rootWorkspace.id, kind)"
                  :aria-current="automation?.kind === kind ? 'page' : undefined"
                  @click="followWorkspace($event, catalogPath(controller.state.session.rootWorkspace.id, kind))"
                >{{ name }}</a>
              </li>
            </template>
          </WorkspaceNavGroup>
        </ul>
      </nav>
    </aside>
    <main
      id="main"
      tabindex="-1"
      @click="followAssetLink"
    >
      <section
        v-if="bootError"
        class="panel landing"
        role="alert"
      >
        <PageHeader title="暂时无法打开 Maia" />
        <p>运行配置缺失或无效，请联系管理员核对后重新打开。</p>
      </section>
      <template v-else-if="controller">
        <div
          v-if="controller.state.session && controller.state.renewalFailed"
          class="panel actions"
          role="alert"
        >
          暂时无法验证登录状态。请检查网络后重试。
          <button @click="controller.retryRenewal()">
            重试验证
          </button>
        </div>
        <ContactWorkspace
          v-if="contactsRoute && api && controller.state.session"
          :key="path"
          :wecom-names-enabled="wecomNamesEnabled"
          :api="api"
          :session="controller"
          :workspace-id="contactsRoute[1]!"
          :instance-id="contactsRoute[2]!"
          @back="instancePath(contactsRoute[2]!)"
        />
        <WecomInstanceWorkspace
          v-else-if="wecomInstanceRoute && api && controller.state.session"
          :key="path"
          :api="api"
          :session="controller"
          :workspace-id="wecomInstanceRoute[1]!"
          :instance-id="wecomInstanceRoute[2]!"
          @contacts="contactsPath(wecomInstanceRoute[2]!)"
          @terminals="followWorkspace($event, '/terminals')"
          @back="backToEnvironment"
        />
        <WecomWorkspace
          v-else-if="installRoute && api && controller.state.session"
          :key="installRoute[1]"
          :api="api"
          :session="controller"
          :workspace-id="installRoute[1]!"
          :operation-id="installRoute[2]"
          :return-position="returningList"
          @operation="operationPath"
          @contacts="contactsPath"
          @terminals="followWorkspace($event, '/terminals')"
          @instance="instancePath"
        />
        <AutomationWorkspace
          v-else-if="automation && api?.work && api.assets && controller.state.session"
          ref="editor"
          :key="automation.kind === 'template' ? assetPath(automation.workspaceId, 'template') : path"
          :api="api.work"
          :assets="api.assets"
          :position="returningList"
          :session="controller"
          :route="automation"
          :source="assetSource"
          @open="(target, position) => navigate(target, rememberList(position))"
          @back="backFromAsset"
          @replace="replaceWork"
          @task="(id) => navigate(tasksPath() + '/create/' + id)"
        />
        <TerminalWorkspace
          v-else-if="path === '/terminals' && controller.state.session"
          :controller="controller"
          :api="api"
          :wecom-names-enabled="wecomNamesEnabled"
          @open-account="openAccount"
        />
        <ExecutionTasks
          v-else-if="tasksRoute && api?.execution && api.assets && controller.state.session"
          :key="tasksRoute.workspaceId"
          :controller="controller"
          :workspace-id="tasksRoute.workspaceId"
          :assets="api.assets"
          :execution="api.execution"
          :route="tasksRoute"
          :position="returningList"
          :get-name-config="wecomNamesEnabled ? api.getWorkAccountNameConfig : undefined"
          @open="(target, position) => navigate(target, rememberList(position))"
          @created="(id) => replaceWork(tasksPath() + '/' + id)"
          @back="backToList(tasksPath())"
        />
        <AccountWorkspace
          v-else-if="accountsRoute && api?.listAccounts && controller.state.session"
          :key="path"
          :controller="controller"
          :workspace-id="accountsRoute[1]!"
          :return-position="returningList"
          :list-accounts="api.listAccounts"
          :get-name-config="wecomNamesEnabled ? api.getWorkAccountNameConfig : undefined"
          @terminals="navigate('/terminals')"
          @open-account="openAccount"
        />
        <AccountReadinessWorkspace
          v-else-if="accountRoute && api?.getAccountReadiness && controller.state.session"
          :key="path"
          :controller="controller"
          :get-account="api.getAccountReadiness"
          :workspace-id="accountRoute[1]!"
          :account-id="accountRoute[2]!"
          :get-name-config="wecomNamesEnabled ? api.getWorkAccountNameConfig : undefined"
          :accounts-available="typeof api.listAccounts === 'function'"
          @back="backToList(api.listAccounts ? accountsPath() : '/terminals')"
        />
        <PersonalWorkspace
          v-else-if="
            controller.state.session || controller.state.phase === 'loading'
          "
          :state="controller.state"
          @reload="controller.load()"
        />
        <section
          v-else
          class="panel landing"
          :aria-busy="
            ['authenticating', 'logout-pending'].includes(controller.state.phase)
          "
        >
          <template v-if="controller.state.phase === 'authenticating'">
            <PageHeader title="正在连接你的工作空间" />
            <p role="status">
              正在安全验证登录身份…
            </p>
          </template>
          <template v-else-if="controller.state.phase === 'logout-pending'">
            <PageHeader title="本机已退出" />
            <p role="status">
              正在核实原会话已撤销…
            </p>
            <div>
              <button
                class="primary"
                @click="signIn"
              >
                重新登录
              </button>
            </div>
          </template>
          <template v-else-if="controller.state.phase === 'logout-unknown'">
            <PageHeader title="本机已退出" />
            <p role="status">
              {{ controller.state.message }}
            </p>
            <div class="actions">
              <button
                class="primary"
                @click="controller.retryLogout()"
              >
                重试核实退出
              </button><button @click="signIn">
                重新登录
              </button>
            </div>
          </template>
          <template v-else-if="controller.state.phase === 'signed-out' && controller.state.loginRequired">
            <PageHeader title="登录已失效" />
            <p role="alert">
              请重新登录后继续。未发送的操作不会自动提交。
            </p>
            <button
              class="primary"
              @click="signIn"
            >
              重新登录
            </button>
          </template>
          <template v-else-if="controller.state.phase === 'forbidden'">
            <PageHeader title="无法访问此工作空间" />
            <p role="alert">
              {{ controller.state.message }}
            </p>
            <div>
              <button
                class="primary"
                @click="signIn"
              >
                使用其他账号登录
              </button>
            </div>
          </template>
          <template v-else-if="controller.state.phase === 'error'">
            <PageHeader title="暂时无法进入工作空间" />
            <p role="alert">
              {{ controller.state.message }}
            </p>
            <p
              v-if="controller.state.requestId"
              class="muted"
            >
              关联编号：{{ controller.state.requestId }}
            </p>
            <div class="actions">
              <button
                v-if="controller.state.canReload"
                class="primary"
                @click="controller.load()"
              >
                重试读取
              </button><button @click="signIn">
                重新登录
              </button>
            </div>
          </template>
          <template v-else>
            <PageHeader title="你的个人工作空间" />
            <p>登录后直接进入自己的空间，你是这里的唯一管理者。</p>
            <p
              v-if="controller.state.message"
              role="status"
            >
              {{ controller.state.message }}
            </p>
            <div>
              <button
                class="primary"
                @click="signIn"
              >
                登录或注册
              </button>
            </div>
            <p class="muted">
              账号与密码将在 Maia 认证页面填写。
            </p>
          </template>
        </section>
        <p
          v-if="
            controller.state.requestId &&
              ['forbidden', 'signed-out'].includes(controller.state.phase)
          "
          class="footnote"
        >
          关联编号：{{ controller.state.requestId }}
        </p>
      </template>
    </main>
  </div>
</template>
