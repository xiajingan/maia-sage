// TC-SAGE-010 — production entry points and generated client, isolated WeCom / Mud responses.
import assert from "node:assert/strict";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { chromium, expect } from "@playwright/test";
import { build } from "vite";

const result = await build({ build: { write: false } });
const assets = new Map(result.output.map(asset => ["/" + asset.fileName, asset]));
const origin = "https://execution.test";
const state = "a".repeat(64);
const context = "b".repeat(64);
const receipt = "e".repeat(64);
const contact = { componentId: "contact", buttonLabel: "打开会话" };
const message = { componentId: "draft", buttonLabel: "填入聊天输入框" };
function grantIds(n) {
  return { attemptId: String(n), invocationId: String(n).padStart(36, "a") };
}
const provider = "https://open.weixin.qq.com/connect/oauth2/authorize?state=" + state;
const account = { state: "bound", accountId: "125", memberId: "合成成员甲", connection: "online" };
let task = { ...contact, components: [
  {id:"name", type:"info", field:"task_name", label:"工作内容", version:1},
  {id:"status", type:"info", field:"task_status", label:"处理进度", version:1},
  {id:"member", type:"info", field:"account", label:"负责人", version:1},
  {id:"result", type:"info", field:"execution_phase", label:"交接结果", phases:["completed"], version:1},
  {id:"contact", type:"contact", label:contact.buttonLabel, version:1},
  {id:"draft", type:"text", label:message.buttonLabel, version:1},
  {id:"note", type:"input", required:true, label:"本地备注", placeholder:"填写备注", version:1},
  {id:"check", type:"button", action:"validate", label:"检查填写", version:1},
], taskStatus: "not_started", viewRevision: 1, taskId: "501", executionId: "701", name: "发送客户消息", type: "send_message",
  actionType: "wecom.send_message", actionVersion: 2, stage: "preparing", step: "open_chat", recipient: "林晓",
  recipientKind: "external", recipientRef: "customer-a", text: "你好，祝你工作顺利。" };
const hostConfig = { corpId: "corp", agentId: "agent", nonceStr: "nonce", timestamp: 1,
  corpSignature: "corp-signature", agentSignature: "agent-signature", expiresAt: Date.now() + 600000 };
const browser = await chromium.launch({ executablePath: process.env.SAGE_CHROME || undefined });
try {
  const browserContext = await browser.newContext({ viewport: { width: 360, height: 640 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) wxwork/4.1.36" });
  const page = await browserContext.newPage();
  await browserContext.addInitScript(() => {
    globalThis.sdkWrites = [];
    globalThis.sdkReads = [];
    globalThis.customer = "customer-a";
    globalThis.WeixinSandBox = {};
    globalThis.WeixinJSBridge = {
      invoke(method, _params, callback) { callback({ err_msg: method + ":ok" }); },
    };
  });
  let reads = 0;
  const executionPages = [];
  const rendered = new Set();
  let observe = false;
  let bindingState = "bound";
  let reloginPending = false;
  let fresh = false;
  let operation = 900;
  let holdAuthorization;
  let verificationStage = "queued";
  let verificationReads = 0;
  const formCalls=[];
  let currentForm=null;
  let confirmedOpen;
  let nextForm=null;
  let currentError;
  let interruptSidebar = false;
  const submissions = [];
  let bundleRequests = 0;
  const bindingTemplate = {templateId:"33", templateVersion:2, components:[
    {id:"code",type:"input",version:1,label:"绑定码",reloginLabel:"核验当前账号",required:true},
    {id:"submit",type:"button",version:1,label:"确认核验",action:"bind",source:"code.value"},
    {id:"result",type:"text",version:1,label:"核验反馈",content:"本次核验完成"}
  ],focusPages:[
    {id:"p1",componentIds:["submit","code"],advance:[{componentId:"submit",on:"success"}]},
    {id:"result",componentIds:["result"],advance:[]}
  ]};
  let profileReads = 0;
  let profileAvailable = true;
  let reported = true;
  const callbacks = new Map();
  const returnedPaths = new Set();
  const authorizations = [];
  const capture = async name => {
    const directory = process.env.SAGE_SCREENSHOTS;
    if (directory) {
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: join(directory, "mobile-account-" + name + ".png") });
    }
  };
  let status = 200;
  let entry = "normal";
  const errors = [];
  const launches = [];
  const confirmations = [];
  const requestedScripts = new Set();
  page.on("pageerror", error => errors.push(error.message));
  await browserContext.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (callbacks.has(url.href)) {
      const { returnTo, state } = callbacks.get(url.href);
      callbacks.delete(url.href);
      return route.fulfill({ contentType: "text/html", body:
      `<script>location.replace(${JSON.stringify(`${origin}${returnTo}?code=synthetic&state=${state}`)})</script>` });
    }
    if (url.origin === "https://res.wx.qq.com") return route.fulfill({ contentType: "application/javascript", body: `
      window.entry=${JSON.stringify(entry)};
      window.wx={config(){}, ready(done){done()}, error(){}, agentConfig({success}){success()},
        openEnterpriseChat({externalUserIds,userIds,success,fail}){
          window.sdkWrites.push(userIds ? "member/"+userIds : externalUserIds);
          if (window.rejectOpen) fail(); else success();
        },
        invoke(name,input,done){window.sdkReads.push(name);if(name==="sendChatMessage")window.sdkWrites.push(input.text.content);
          done({err_msg:name+":ok",entry:window.entry,userId:window.customer});}};` });
    if (url.origin === "https://open.work.weixin.qq.com") return route.fulfill({ contentType: "application/javascript", body: `
      (() => {
      const listeners = { error: new Set(), update: new Set() };
      window.WWOpenData = {
        initJSSDK() {},
        checkSession({success}) { success(); },
        bind(element) {
          const shadow = element.shadowRoot || element.attachShadow({mode: "open"});
          const name = document.createElement("span");
          name.textContent = "林禾";
          shadow.replaceChildren(name);
          for (const callback of listeners.update) callback({type: "update", detail: {element, hasData: true}});
        },
        on(event, callback) { listeners[event].add(callback); },
        off(event, callback) { listeners[event].delete(callback); },
      };
      })();` });
    assert.equal(url.origin, origin);
    if (url.pathname === "/runtime-config.json") return route.fulfill({ json: {
      apiBaseUrl: origin, issuer: origin+"/api/mud/auth", redirectUri: origin+"/auth/callback",
      clientId: "sage", version: "test",
    } });
    if (url.pathname.startsWith("/api/")) {
      const body = route.request().postDataJSON();
      assert.equal(route.request().headers().authorization, undefined);
      switch (url.pathname.replace("/api/mud/v1/wecom/account/", "").replace("/api/stem/v2/h5/","")) {
        case "authorize": {
          const returnTo = body.returnTo ?? "/account";
          assert(["/account", "/account/exec/", "/task-execution"].includes(returnTo));
          authorizations.push(returnTo);
          const key = authorizations.length.toString(16).padStart(64, "a");
          const authorizationUrl = provider.replace(state, key);
          callbacks.set(authorizationUrl, {returnTo, state: key});
          await holdAuthorization;
          return route.fulfill({ json: { authorizationUrl } });
        }
        case "bind":
          assert(fresh && reloginPending);
          assert.deepEqual(body,{context,bindingCode:"1".repeat(32)});
          submissions.push(route.request().headers()["x-maia-wecom-page"]);
          reloginPending = false;
          return route.fulfill({json:{phase:"completed"}});
        case "profile":
          profileReads++;
          if (!profileAvailable) return route.fulfill({ status: 503, json: {} });
          if (body.includeBindingTemplate) assert.deepEqual(body, { context, includeRelogin: true, includeBindingTemplate: true });
          else if (body.includeRelogin === true) assert.deepEqual(body, { context, includeRelogin: true });
          else assert.deepEqual(body, { context, includeName: true, includeTerminalMetrics: false });
          return route.fulfill({ json: { bindingState, reloginPending: false, corporationName: "春禾科技",
            name: reported && body.includeName ? { ...hostConfig, userId: "synthetic-member", type: "userName" } : null,
            terminal: bindingState === "bound" ? {
              name: "运营工作站", connection: "online", celtVersion: reported ? "0.3.7" : null,
              windowsVersion: reported ? "Windows 11 24H2" : null, resolution: reported ? { width: 1920, height: 1080, observedAt: "2026-12-10T08:00:00.000Z" } : null
            } : null } });
        case "complete":
          returnedPaths.add(new URL(route.request().frame().url()).pathname);
          return route.fulfill({ headers: { "X-Maia-Workbench-Context": "task." + (Date.now()+30000) + "." + "c".repeat(64) }, json: { context, account } });
        case "execution": {
          assert.equal(body.context, context);
          assert.equal(body.includeInternal,true);
          assert.equal(body.includeLaunch, undefined);
          assert.equal(url.pathname,"/api/stem/v2/h5/execution");
          assert.notEqual(body.includeHostConfig, true, "ordinary reads do not pre-sign the host");
          executionPages.push(route.request().headers()["x-maia-wecom-page"]);
          const sample = route.request().headers()["x-maia-h5-rendered"];
          if (sample) {
            assert(observe);
            rendered.add(executionPages.at(-1) + ":" + sample);
          }
          reads++;
          if (interruptSidebar && executionPages.at(-1) === "/account/exec/") {
            interruptSidebar = false;
            return route.fulfill({status:503,json:{code:"UNAVAILABLE",requestId:"request",message:"temporary",recovery:"internal"}});
          }
          if (currentError) return route.fulfill({
            status:409, json:{code:currentError,requestId:"request",message:"technical detail",recovery:"internal"},
          });
          if (currentForm) {
            if(currentForm.focusPages) return route.fulfill({json:{account,currentTask:null,hostConfig,currentForm}});
            const sidebar = executionPages.at(-1) === "/account/exec/";
            const needsOpen = currentForm.executionId === "902" && confirmedOpen !== currentForm.executionId;
            const verified = !needsOpen && sidebar && body.sidebarRecipient === currentForm.recipientRef;
            const scoped = verified
              ? currentForm
              : {
                  ...(needsOpen && {interactionToken:"b".repeat(64)}),
                  ...currentForm, enabled: false, waitingReason: "wrong_host",
                  components: currentForm.components.map(item => ({ ...item, content:undefined })),
                  buttons: [], recordRevision: 0, values: {},
                };
            if (scoped.executionId === "903") await new Promise(resolve => globalThis.setTimeout(resolve, 1850));
            return route.fulfill({
              headers: observe ? {"X-Maia-H5-Observe":"1"} : {},
              json: { account, currentTask: null, ...(!verified && {hostConfig}), currentForm: scoped },
            });
          }
          if (reloginPending) {
            verificationReads++;
            const authorization = fresh ? "form" : "entry";
            const validUntil = Date.now()+30000;
            return route.fulfill({headers:{...(observe && {"X-Maia-H5-Observe":"1"}),"X-Maia-Workbench-Context":authorization+"."+validUntil+"."+"a".repeat(64)},
              json:{account,currentTask:null,currentBinding:{operationId:String(operation),stage:verificationStage,template:bindingTemplate,authorization,validUntil}}});
          }
          assert.match(route.request().headers()["x-maia-workbench-view"], /^[0-9a-f]{16}$/);
          if (task?.executionId === "702" && task.stage === "running" && !body.sidebarRecipient) {
            return route.fulfill({ status, json: { account, hostConfig,
              currentTask: { ...task, step: "none", text: "", waitingReason: "wrong_host" } } });
          }
          if (body.sidebarRecipient) assert.equal(body.sidebarRecipient, task.recipientRef);
          return route.fulfill({ status, headers: { "X-Maia-Workbench-Context": "task." + (Date.now()+30000) + "." + "b".repeat(64) }, json: { account, currentTask: task } });
        }
        case "execution/interaction": {
          if(body.executionId==="905") {
            assert.equal(route.request().headers()["x-maia-csrf"],currentForm.focusToken);
            assert.deepEqual(body,{context,executionId:"905",viewRevision:1,componentId:"target",fromPageId:"p1",result:"success",values:{}});
            assert.equal(currentForm.focusPageId,"p1");
            currentForm.focusPageId="p2";
            return route.fulfill({json:{accepted:true}});
          }
          assert.equal(route.request().headers()["x-maia-csrf"],"b".repeat(64));
          assert.deepEqual(body,{context,executionId:"902",viewRevision:1,componentId:"target",result:"contact.opened"});
          confirmedOpen=body.executionId;
          return route.fulfill({json:{accepted:true}});
        }
        case "execution/invoke": {
          const headers=route.request().headers();
          assert.equal(headers["x-maia-csrf"],currentForm.csrfToken);
          assert.equal(body.context,context);
          assert.equal(body.executionId,currentForm.executionId);
          assert.equal(body.recordRevision,currentForm.recordRevision);
          if(currentForm.focusPages) {
            assert.equal(headers["x-maia-wecom-page"],body.buttonId==="save"?"/account":"/account/exec/");
            assert.equal(body.sidebarRecipient,body.buttonId==="save"?undefined:currentForm.recipientRef);
          } else {
            assert.equal(headers["x-maia-wecom-page"], "/account/exec/");
            assert.equal(body.sidebarRecipient, currentForm.recipientRef);
          }
          assert.equal(body.operation,undefined);
          if(currentForm.executionId==="904")assert.deepEqual(body.values,{});
          else assert.equal(body.values.follow.checked,false);
          formCalls.push(body);
          const recordRevision=++currentForm.recordRevision;
          currentForm.values=body.values;
          const submitted = body.buttonId === "submit";
          if (submitted) {
            currentForm = nextForm;
            nextForm = null;
          }
          return route.fulfill({json:{receipt:submitted?"followup.submitted":"followup.saved",recordRevision}});
        }
        case "execution/step":
          assert.equal(body.viewRevision, task.viewRevision);
          assert.equal(body.recipientRef, task.recipientRef);
          launches.push(body);
          return route.fulfill({ json: { launch: { ...hostConfig, ...grantIds(launches.length), ...(body.step === "sidebar_draft" && { text: task.text }), recipientKind: task.recipientKind, recipientRef: task.recipientRef, handoffReceipt: receipt } } });
        case "execution/confirm":
          assert.equal(url.pathname, "/api/stem/v2/h5/execution/confirm");
          assert.deepEqual(body, { ...launches.at(-1), ...grantIds(launches.length), handoffReceipt: receipt });
          confirmations.push(body);
          return route.fulfill({ json: { confirmed: true } });
        default: throw new Error("Unexpected API " + url.pathname);
      }
    }
    const asset = assets.get(["/account", "/task-execution", "/account/exec", "/account/exec/"].includes(url.pathname) ? "/index.html" : url.pathname);
    if (!asset) return route.fulfill({ status: 404 });
    if (asset.type === "chunk") { bundleRequests++; requestedScripts.add(asset); }
    return asset.type === "chunk"
      ? route.fulfill({ contentType: "application/javascript", body: asset.code })
      : route.fulfill({ contentType: asset.fileName.endsWith(".css") ? "text/css" : "text/html", body: asset.source });
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const resume = doc => doc.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  const originalTask = task;
  task = null;
  await page.goto(`${origin}/account?code=synthetic&state=${state}`);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "企微账号" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "绑定终端" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "账号管理" })).toBeVisible();
  await expect(page.getByText("林禾", { exact: true })).toBeVisible();
  await expect(page.getByText("春禾科技", { exact: true })).toBeVisible();
  await expect(page.getByText("运营工作站", { exact: true })).toBeVisible();
  await expect(page.getByText("1920 × 1080")).toBeVisible();
  const initialScripts = [...requestedScripts];
  assert.equal(initialScripts.length,1);
  assert.equal(result.output.filter(asset => asset.type === "chunk").length,1);
  assert.doesNotMatch(initialScripts[0].code, /\bimport\s*\(/);
  const bytes = initialScripts.reduce((sum, asset) => sum + Buffer.byteLength(asset.code), 0);
  const gzip = initialScripts.reduce((sum, asset) => sum + gzipSync(asset.code).length, 0);
  console.log(`/account first render: ${initialScripts.length} local JS files, ${bytes} bytes, ${gzip} gzip bytes`);
  const link = page.getByRole("link", { name: "查看当前任务" });
  await expect.poll(() => reads).toBe(1);
  await expect(link).toHaveCount(0);
  await expect(page.getByRole("group", { name: /^本轮页面 task/ })).toHaveCount(0);
  await capture("bound");
  await page.getByText("联系人", { exact: true }).click();
  await page.getByText("外部联系人", { exact: true }).click();
  await expect(page.getByText("外部联系人列表尚未接入")).toBeVisible();
  await page.evaluate(() => { globalThis.accountDocument = true; });
  const open = button("打开任务会话：林晓（执行 701）");
  const sidebar = await browserContext.newPage();
  await sidebar.goto(`${origin}/account/exec?code=synthetic&state=${state}`);
  await expect(sidebar.getByRole("heading", { name: "账号管理" })).toBeVisible();
  assert.deepEqual(executionPages, ["/account", "/account/exec/"]);
  task = originalTask;
  await expect(open).toBeVisible({ timeout: 9000 });
  await expect(sidebar.getByRole("button", { name: "打开任务会话：林晓（执行 701）" })).toBeVisible({ timeout: 9000 });
  await expect(sidebar.getByPlaceholder("填写备注")).toHaveCount(0);
  await expect(sidebar).toHaveTitle("任务执行");
  await expect(sidebar).toHaveURL(origin + "/account/exec/");
  await expect(sidebar.getByRole("heading", { name: "账号管理" })).toHaveCount(0);
  assert.equal(launches.length, 0);
  await expect(page).toHaveURL(origin+"/account");
  await expect(page.getByRole("heading", { name: "账号管理" })).toHaveCount(0);
  assert.equal(await page.evaluate(() => globalThis.accountDocument), true);
  assert.deepEqual(authorizations, []);
  await expect(page).toHaveTitle("任务执行");
  const taskMarker = page.getByRole("group", { name: /^本轮页面 task\.[0-9]{13}\.[0-9a-f]{64}$/ });
  await expect(taskMarker).toBeVisible();
  await expect(page.getByRole("group", { name: /^本轮页面 task\.[0-9]{13}\.c{64}$/ })).toHaveCount(0);
  await expect(open).toHaveAttribute("data-anchor", "open_chat");
  await expect(open).toContainText("打开会话");
  await expect(open).toHaveAttribute("data-component-id", contact.componentId);
  assert.equal(await page.evaluate(() => typeof globalThis.wx), "undefined", "open button precedes JSSDK");
  await expect(open).toBeInViewport();
  await expect(page.locator(".mobile-task")).not.toContainText(/发送客户消息|未开始|负责人|检查填写|本地备注|交接结果/);
  await expect(page.getByText("待发送正文",{exact:true})).toHaveCount(0);
  await expect(page.locator('[data-anchor="sidebar_draft"]')).toHaveCount(0);
  assert.deepEqual(executionPages.slice(2).sort(), ["/account", "/account/exec/"]);
  task = null;
  await sidebar.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await expect(sidebar.getByRole("heading", { name: "账号管理" })).toBeVisible();
  await expect(sidebar.getByPlaceholder("填写备注")).toHaveCount(0);
  await expect(sidebar).toHaveTitle("企微账号");
  await sidebar.close();
  task = originalTask;
  const focus = () => page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  const previousReads = reads;
  task = { ...task, stage: "running", taskStatus: "running", step: "none", text: "", viewRevision: 2 };
  await page.evaluate(() => {
    globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    globalThis.dispatchEvent(new globalThis.Event("focus"));
  });
  await expect(open).toHaveCount(0);
  await expect(page.locator(".mobile-task")).toContainText("林晓");
  await expect(page.locator(".mobile-task")).not.toContainText(/执行中|检查填写|本地备注|待发送正文/);
  assert.equal(reads, previousReads + 1);
  task = { ...originalTask, executionId: "799" };
  await focus();
  await expect(button("打开任务会话：林晓（执行 799）")).toBeVisible();
  await expect(page.getByPlaceholder("填写备注")).toHaveCount(0);
  task = null;
  fresh = true;
  reloginPending = true;
  await focus();
  await expect(page).toHaveURL(origin + "/account");
  await expect(page).toHaveTitle("账号绑定");
  await expect(page.getByRole("textbox", {name:"绑定码",exact:true})).toBeEnabled();
  await expect(button("重新登录验证")).toHaveCount(0);
  const marker = page.getByRole("group", { name: /^本轮页面 form\.[0-9]{13}\.[0-9a-f]{64}$/ });
  await expect(marker).toBeVisible();
  await expect(taskMarker).toHaveCount(0);
  reloginPending = false;
  task = originalTask;
  await focus();
  await expect(open).toBeVisible();
  assert.deepEqual(authorizations, []);
  assert.equal(launches.length, 0);
  await expect(marker).toHaveCount(0);
  // A nonempty text in a preparing snapshot must never expose the sidebar draft.
  await expect(page.locator(".mobile-message")).toHaveCount(0);
  await capture("active");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await open.scrollIntoViewIfNeeded();
  await expect(open).toBeInViewport();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(launches.length, 0);
  await open.click();
  await expect.poll(() => confirmations.length).toBe(1);
  assert.deepEqual(launches[0], { context, taskId: "501", executionId: "701", recipientKind: "external", recipientRef: "customer-a", viewRevision: 1, step: "open_chat" });
  assert.deepEqual(confirmations[0], { ...launches[0], ...grantIds(1), handoffReceipt: receipt });
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), ["customer-a"]);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), []);
  await expect(open).toHaveCount(0);
  entry = "single_chat_tools";
  task = { ...task, ...message, viewRevision: task.viewRevision + 1, stage: "running", step: "sidebar_draft" };
  await page.goto(origin+"/task-execution");
  const fill = button("填入聊天输入框（执行 701）");
  await expect(fill).toBeVisible();
  await expect(fill).toHaveAttribute("data-anchor", "sidebar_draft");
  await expect(page.locator(".mobile-task")).not.toContainText(/林晓|打开会话|交接结果/);
  await expect(page.getByText("发送客户消息", {exact:true})).toHaveCount(1);
  await expect(page.getByText("负责人", {exact:true})).toBeVisible();
  await button("检查填写").click();
  await expect(page.getByText("请补全标记的必填项。")).toBeVisible();
  await page.getByPlaceholder("填写备注").fill("不进入任务");
  await button("检查填写").click();
  await expect(page.getByText("本页填写已通过检查。")).toBeVisible();
  assert.equal(launches.length, 1);
  await expect(fill).toHaveAttribute("data-component-id", message.componentId);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), []);
  assert.equal(authorizations.at(-1), "/task-execution");
  assert.equal(await page.evaluate(() => typeof globalThis.wx), "undefined");
  const beforeCache = executionPages.length;
  await page.evaluate(() => {
    globalThis.cachedDocument = true;
    globalThis.dispatchEvent(new globalThis.PageTransitionEvent("pagehide", { persisted: true }));
  });
  await expect(fill).toHaveCount(0);
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.PageTransitionEvent("pageshow", { persisted: true })));
  await expect(fill).toBeVisible();
  assert.equal(await page.evaluate(() => globalThis.cachedDocument), true);
  assert.equal(executionPages.length, beforeCache + 1);
  const readsBeforeResume = executionPages.length;
  const authCount = authorizations.length;
  await page.reload();
  await expect(fill).toBeVisible();
  assert.equal(authorizations.length, authCount);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), []);
  assert.equal(executionPages.length - readsBeforeResume, 1, "reload uses the authenticated task snapshot once");
  currentError = "INCOMPATIBLE";
  await page.reload();
  const rebuild = "当前任务与最新模板不兼容，请在 Sage 按最新模板重新创建任务。";
  await expect(page.getByText(rebuild)).toBeVisible();
  await expect(fill).toHaveCount(0);
  currentError = undefined;
  await page.reload();
  await expect(fill).toBeVisible();
  const sessionKey = "maia.wecom.task-document";
  const stored = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), sessionKey);
  assert.deepEqual(Object.keys(stored).sort(), ["context", "expires", "owner", "path"]);
  for (const change of [{ expires: 1 }, { owner: "0".repeat(64) }]) {
    const before = authorizations.length;
    await page.evaluate(({ key, record }) => sessionStorage.setItem(key, JSON.stringify(record)),
      { key: sessionKey, record: { ...stored, ...change } });
    await page.reload();
    await expect(fill).toBeVisible();
    assert.equal(authorizations.length, before + 1);
  }
  task = { ...task, ...contact, stage: "preparing", step: "none" };
  await resume(page);
  await expect(page.getByRole("status").filter({ hasText: "本轮打开会话入口暂不可用" })).toBeVisible();
  await expect(fill).toHaveCount(0);
  assert.equal(launches.length, 1);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), []);
  task = { ...task, ...message, viewRevision: task.viewRevision + 1, stage: "running", taskStatus: "running", step: "sidebar_draft" };
  profileAvailable = false;
  await page.goto(origin+"/task-execution");
  await expect(page.getByText("执行中", { exact: true })).toBeVisible();
  await expect(page.getByText(task.text, { exact: true })).toBeVisible();
  await expect(fill).toBeVisible();
  await page.getByPlaceholder("填写备注").fill("保留本地填写");
  const beforeProfile = profileReads;
  const taskRefresh = page.waitForResponse(response => response.url().endsWith("/h5/execution"));
  await focus();
  await taskRefresh;
  assert.equal(profileReads, beforeProfile);
  await expect(page.getByPlaceholder("填写备注")).toHaveValue("保留本地填写");
  profileAvailable = true;
  await page.goto(origin+"/task-execution");
  await expect(fill).toBeVisible();
  await expect(page.getByText("林禾", { exact: true })).toBeVisible();
  await capture("draft");
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), []);
  await page.evaluate(() => { globalThis.customer = "customer-b"; });
  await fill.click();
  await expect(page.getByRole("status").filter({ hasText: "当前单聊与任务客户不一致。" })).toBeVisible();
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), []);
  assert.equal(confirmations.length, 1);
  await resume(page);
  await expect(fill).toHaveCount(0);
  await expect(page.locator("[data-anchor]")).toHaveCount(0);
  const manual = page.getByRole("button", { name: "填入聊天输入框", exact: true });
  await expect(manual).toHaveCount(0);
  assert.equal(launches.length, 2);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), ["getContext", "getCurExternalContact"]);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), []);
  task = { ...task, executionId: "704" };
  await page.evaluate(() => { globalThis.customer = "customer-a"; globalThis.dispatchEvent(new globalThis.Event("focus")); });
  const nextFill = button("填入聊天输入框（执行 704）");
  await expect(nextFill).toBeVisible();
  const readyReads = executionPages.length;
  await nextFill.evaluate(button => { button.click(); button.click(); });
  await expect.poll(() => confirmations.length).toBe(2);
  const completed = page.getByText("交接结果", {exact:true});
  await expect(completed).toBeVisible();
  await expect(page.locator(".mobile-task")).toHaveText(/交接结果\s*已完成/);
  await expect(page.locator(".mobile-task")).not.toContainText(/待办已完成|已发送|发送成功|已送达|林晓|待发送正文|本地备注|检查填写|负责人/);
  await expect(manual).toHaveCount(0);
  assert.equal(launches.length, 3);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), [
    "getContext", "getCurExternalContact", "getContext", "getCurExternalContact", "sendChatMessage",
  ]);
  assert.equal(executionPages.length, readyReads + 1, "confirmation refreshes the next task");
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), [task.text]);
  await resume(page);
  await expect(nextFill).toHaveCount(0);
  await expect(completed).toBeVisible();
  await expect(manual).toHaveCount(0);
  await expect(page.locator("[data-anchor]")).toHaveCount(0);
  assert.equal(confirmations.length, 2);
  status = 503;
  await resume(page);
  await expect(page.getByRole("alert")).toHaveText("暂时无法核实当前任务。");
  await expect(page.getByRole("heading", { name: "账号管理" })).toHaveCount(0);
  await expect(page.locator(".mobile-task")).toHaveCount(0);
  status = 200;
  task = null;
  await resume(page);
  await expect(page.getByRole("heading", { name: "账号管理" })).toBeVisible();
  await expect(page.locator(".mobile-task")).toHaveCount(0);
  await page.goto(origin + "/account/exec/");
  await expect(page.getByRole("heading", { name: "绑定终端" })).toBeVisible();
  assert.equal(authorizations.at(-1), "/account/exec/");
  await expect(page.getByText("林禾", { exact: true })).toBeVisible();
  await capture("idle");
  task = { ...contact, viewRevision: 4, taskId: "502", executionId: "702", name: "新任务", type: "send_message",
    actionType: "wecom.send_message", actionVersion: 2, stage: "preparing", step: "open_chat",
    recipient: "周宁", recipientKind: "external", recipientRef: "customer-a", text: "新任务正文" };
  await expect(button("打开任务会话：周宁（执行 702）")).toBeVisible({timeout: 9000});
  await expect(page.getByRole("article", {name:"当前执行"})).not.toContainText(/新任务|林禾|执行账号|准备执行/);
  await expect(completed).toHaveCount(0);
  assert.equal(confirmations.length, 2);
  // The sidebar is still showing a different customer when the new task arrives.
  // Only the current task names the recipient. Do not read or write the old chat.
  await page.evaluate(() => {
    globalThis.customer = "customer-b";
    globalThis.sdkReads.length = 0;
    globalThis.sdkWrites.length = 0;
  });
  const sidebarOpen = button("打开任务会话：周宁（执行 702）");
  await expect(sidebarOpen).toHaveAttribute("data-anchor", "open_chat");
  await expect(page.getByText("打开任务指定的客户单聊。填入前会核对当前客户。", { exact: true })).toBeVisible();
  const sidebarURL = page.url();
  const authBeforeOpen = authorizations.length;
  await sidebarOpen.evaluate(button => { button.click(); button.click(); });
  await expect.poll(() => confirmations.length).toBe(3);
  assert.equal(launches.filter(l=>l.executionId==="702").length,1);
  assert.equal(confirmations.at(-1).step, "open_chat");
  await resume(page);
  await expect(sidebarOpen).toHaveCount(0);
  assert.equal(launches.length, 4);
  assert.equal(page.url(), sidebarURL);
  assert.equal(authorizations.length, authBeforeOpen);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), ["customer-a"]);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), []);
  task = { ...task, ...message, viewRevision: task.viewRevision + 1, stage: "running", step: "sidebar_draft" };
  await page.evaluate(() => { globalThis.customer = "customer-a"; });
  await resume(page);
  const legacyFill = button("填入聊天输入框（执行 702）");
  await expect(legacyFill).toBeVisible();
  await expect(page.locator(".mobile-task")).not.toContainText(/周宁|打开会话/);
  await legacyFill.click();
  await expect.poll(() => confirmations.length).toBe(4);
  await expect(page.locator(".mobile-task")).toHaveCount(0);
  assert.equal(confirmations.at(-1).step, "sidebar_draft");
  assert.equal(launches.filter(l=>l.executionId==="702").length,2);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkReads), ["getContext", "getCurExternalContact",
    "getContext", "getCurExternalContact", "sendChatMessage", "getContext", "getCurExternalContact"]);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), ["customer-a", task.text]);

  // A host refusal after dispatch must not trigger a second open or an acknowledgement.
  task = { ...task, ...contact, executionId: "705", stage: "preparing", step: "open_chat" };
  await page.evaluate(() => { globalThis.rejectOpen = true; });
  await resume(page);
  const denied = button("打开任务会话：周宁（执行 705）");
  await denied.click();
  await expect(page.getByRole("status").filter({ hasText: "本次操作结果待核实" })).toBeVisible();
  await resume(page);
  await expect(denied).toHaveCount(0);
  assert.equal(launches.filter(l => l.executionId === "705").length, 1);
  assert.equal(confirmations.length, 4);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), ["customer-a", task.text, "customer-a"]);

  task = { ...task, taskId:"503", executionId:"703", type:"send_message", recipientKind:"internal",
    recipientRef:"customer-a", recipient:"成员甲", text:"本次调用正文" };
  entry = "normal";
  await page.goto(origin + "/task-execution");
  await page.locator('[data-anchor="open_chat"]').click();
  await expect.poll(() => confirmations.length).toBe(5);
  assert.equal(confirmations[4].recipientKind,"internal");
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites),["member/customer-a"]);
  entry = "single_chat_tools";
  task = { ...task, ...message, stage:"running", step:"sidebar_draft" };
  await page.goto(origin + "/task-execution");
  await expect(page.getByText(/不能核实内部成员身份/)).toBeVisible();
  await expect(page.locator("[data-anchor]")).toHaveCount(0);
  assert.equal(await page.evaluate(() => typeof globalThis.wx),"undefined");
  assert.deepEqual(launches.filter(l=>l.recipientKind==="internal").map(l=>l.step), ["open_chat"]);
  status = 403;
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await expect(page.getByRole("alert")).toContainText("企微认证已失效");
  await expect(button("刷新当前任务")).toHaveCount(0);
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), sessionKey), null);
  reported = false;
  const expiredCount = authorizations.length;
  status = 200;
  task = null;
  await button("重新认证").click();
  await expect.poll(() => authorizations.length).toBe(expiredCount + 1);
  await expect(page).toHaveURL(origin + "/task-execution");
  await expect(page.getByText("未上报", { exact: true })).toHaveCount(3);
  await expect(page.getByText("未取得姓名展示授权")).toBeVisible();
  await expect(page.getByText("合成成员甲", { exact: true })).toHaveCount(0);
  bindingState = "identity_conflict";
  await page.goto(origin + "/account");
  await expect(button("重新认证")).toBeVisible();
  await expect(link).toHaveCount(0);
  await expect(page.getByText("运营工作站", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "绑定码" })).toHaveCount(0);
  const beforeReauthentication = authorizations.length;
  const completedAgain = page.waitForResponse(response => response.url().endsWith("/complete"));
  await button("重新认证").click();
  await completedAgain;
  await expect.poll(() => authorizations.length).toBe(beforeReauthentication + 1);
  await expect(button("重新认证")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "绑定码" })).toHaveCount(0);
  // Reproduce a cached workbench and sidebar receiving a verification round.
  bindingState = "bound";
  task = null;
  const peer = await browserContext.newPage();
  peer.on("pageerror", error => errors.push(error.message));
  const paths = ["/account", "/account/exec/"];
  const docs = [page, peer];
  const idle = p => p.getByRole("heading", {name:"账号管理"});
  const code = p => p.getByRole("textbox", {name:"绑定码",exact:true});
  for (const [i, doc] of docs.entries()) {
    await doc.goto(origin + paths[i] + "?code=synthetic&state=" + state);
    await expect(idle(doc)).toBeVisible();
  }
  const scriptCount = bundleRequests;
  observe = true;
  for (const doc of docs) {
    rendered.clear();
    operation++;
    let finishAuthorization;
    holdAuthorization = new Promise(resolve => { finishAuthorization = resolve; });
    const before = authorizations.length;
    fresh = false;
    verificationStage = "queued";
    reloginPending = true;
    for (const view of docs) {
      await expect(code(view)).toBeVisible({timeout:6500});
      await expect(view.locator(".mobile-binding h2, .verification-progress")).toHaveCount(0);
      await expect(view.getByText("核验当前账号", {exact:true})).toBeVisible();
      await expect(idle(view)).toHaveCount(0);
      await expect(view.getByRole("heading", {name:"已绑定",exact:true})).toHaveCount(0);
      await expect(code(view)).toBeDisabled();
      await expect(view.getByRole("button",{name:"提交",exact:true})).toBeDisabled();
      await expect(view.getByRole("button",{name:"重新登录验证"})).toHaveCount(0);
      await expect(view.getByRole("group",{name:/^本轮页面/})).toHaveCount(0);
    }
    for (const path of paths) await expect.poll(() => rendered.has(path + ":entry.queued")).toBe(true);
    assert.deepEqual(authorizations.slice(before).sort(),[...paths].sort());
    const readsBefore = verificationReads;
    verificationStage = "login_completed";
    fresh = true;
    for (const view of docs) await expect(view.getByRole("group", {name:/^本轮页面 form/})).toBeVisible({timeout:6500});
    finishAuthorization();
    holdAuthorization = undefined;
    for (const view of docs) await expect(code(view)).toBeEnabled({timeout:6500});
    assert(verificationReads >= readsBefore + 2);
    verificationStage = "ready_for_member";
    for (const view of docs) {
      const field = code(view);
      const beforeStage = await field.boundingBox();
      await expect(view.locator("[data-verification-stage=ready_for_member]")).toBeVisible();
      await expect(view.locator(".mobile-binding button")).toHaveCount(1);
      await expect(view.locator(".mobile-binding p")).toHaveCount(0);
      await expect(view.locator(".binding-code-form > :first-child button[type=submit]")).toHaveCount(1);
      assert.deepEqual(await field.boundingBox(), beforeStage);
    }
    for (const path of paths) await expect.poll(() => rendered.has(path + ":form.ready_for_member")).toBe(true);
    await code(doc).fill("1".repeat(32));
    await doc.getByRole("button", {name:"提交",exact:true}).click();
    for (const view of docs) {
      await expect(idle(view)).toBeVisible({timeout:6500});
      await expect(view.getByText(view === doc ? /上次提交已通过核验/ : /本轮核验已结束/)).toBeVisible();
    }
  }
  assert.deepEqual(submissions,paths);
  assert.equal(bundleRequests,scriptCount);
  await peer.evaluate(()=>{globalThis.entry="single_chat_tools";globalThis.customer="customer-other";});
  entry="single_chat_tools";
  currentForm={
    mode:"manual",taskId:"901",executionId:"902",viewRevision:1,recordRevision:0,recipient:"客户甲",recipientRef:"customer-a",
    name:"填写回访",taskStatus:"running",values:{},enabled:true,csrfToken:"a".repeat(64),
    components:[
      {id:"title",type:"info",version:1,field:"task_name",label:"本轮计划"},
      {id:"target",type:"contact",version:1,label:"打开客户会话"},
      {id:"progress",type:"info",version:1,field:"task_status",label:"核对进度"},
      {id:"prep",type:"info",version:1,field:"execution_phase",label:"先打开目标会话",phases:["preparing"]},
      {id:"live",type:"info",version:1,field:"execution_phase",label:"可以填写",phases:["running"]},
      {id:"success",type:"info",version:1,field:"execution_phase",label:"已确认完成",phases:["completed"]},
      {id:"message",type:"text",version:1,label:"填入问候",content:"您好，方便聊两句吗？"},
      {id:"notes",type:"input",version:1,label:"跟进内容",required:true},
      {id:"follow",type:"checkbox",version:1,label:"后续跟进"},
      {id:"save",type:"button",version:1,label:"保存草稿",action:"invoke"},
      {id:"submit",type:"button",version:1,label:"提交并完成",action:"invoke"}
    ],buttons:["save","submit"].map(button=>({button,sources:["notes.value","follow.checked"],completes:button==="submit"}))
  };
  currentError = "INCOMPATIBLE";
  for (const doc of docs) {
    await expect(doc.getByRole("alert")).toHaveText(rebuild,{timeout:6500});
    await expect(doc.getByRole("textbox")).toHaveCount(0);
  }
  currentError = "CONFLICT";
  for (const doc of docs) await expect(doc.getByRole("alert")).toHaveText("暂时无法核实当前任务。",{timeout:6500});
  currentError = undefined;
  const automaticForm = {
    ...currentForm, mode: "automatic", executionId: "903", recipient: "客户乙", recipientRef: "customer-b",
  };
  const notes = peer.getByRole("textbox", {name:/跟进内容/});
  const beforeChat = [launches.length, confirmations.length];
  const sdkWrites = doc => doc.evaluate(() => globalThis.sdkWrites);
  const peerButton = name => peer.getByRole("button", {name, exact: true});
  const peerFill = peerButton("填入问候");
  const openContact = (doc, who, id) => doc.getByRole("button", {name: "打开任务会话：" + who + "（执行 " + id + "）", exact: true});
  async function contactOnly(doc, who, id) {
    const card = doc.getByRole("article", {name:"客户跟进记录"});
    await expect(openContact(doc, who, id)).toBeEnabled({timeout: 9000});
    await expect(card.getByRole("button")).toHaveCount(1);
    await expect(card).toContainText(/打开客户会话.*先打开目标会话.*准备中/s);
    await expect(card).not.toContainText(/本轮计划|核对进度|可以填写|已确认完成|保存草稿|提交并完成|填入问候/);
    await expect(card).not.toContainText(/任务示例|执行账号|当前客户|自动填写|本人填写/);
    await expect(card.getByRole("textbox")).toHaveCount(0);
    await expect(card.getByRole("checkbox")).toHaveCount(0);
    await expect(card).not.toContainText("您好，方便聊两句吗？");
  }
  async function showSidebar(customer) {
    await peer.evaluate(value => { globalThis.customer = value; }, customer);
    await resume(peer);
  }
  // Both the workbench and unrelated chat C may open A, without receiving A's record.
  for (const doc of docs) {
    await contactOnly(doc, "客户甲", "902");
    assert.deepEqual(await sdkWrites(doc), []);
    await openContact(doc, "客户甲", "902").click();
    await expect.poll(() => sdkWrites(doc)).toEqual(["customer-a"]);
    await expect.poll(() => confirmedOpen).toBe("902");
  }
  assert.equal(formCalls.length, 0);
  await showSidebar("customer-a");
  await expect(peer.getByText("可以填写",{exact:true})).toBeVisible();
  await expect(peer.getByText("先打开目标会话",{exact:true})).toHaveCount(0);
  await expect(peer.getByText("您好，方便聊两句吗？")).toBeVisible();
  const followupCard = peer.getByRole("article", {name:"客户跟进记录"});
  await expect(followupCard).toContainText(/本轮计划.*填写回访.*核对进度.*执行中/s);
  await expect(followupCard.getByRole("button").first()).toHaveText("填入问候");
  await expect(followupCard).not.toContainText(/打开客户会话|客户甲/);
  await expect(peer.locator("[data-anchor='open_chat']")).toHaveCount(0);
  await notes.fill("下周回访");
  await peerButton("保存草稿").click();
  await expect(peer.getByRole("status")).toContainText("草稿已保存");
  await expect(peerFill).toBeEnabled();
  await peerFill.evaluate(button => { globalThis.customer = "customer-other"; button.click(); });
  await contactOnly(peer, "客户甲", "902");
  assert.deepEqual(await sdkWrites(peer), ["customer-a"]);
  await showSidebar("customer-a");
  await expect(notes).toHaveValue("下周回访");
  await peerFill.evaluate(button => { button.click(); button.click(); });
  await expect.poll(() => sdkWrites(peer)).toEqual(["customer-a", "您好，方便聊两句吗？"]);
  await expect(peer.getByRole("status")).toHaveText("已填入聊天框，请自行确认发送。");
  await expect(notes).toHaveValue("下周回访");
  assert.equal(formCalls.length, 1);
  assert.deepEqual([launches.length, confirmations.length], beforeChat);
  // Another device updates the record while the local draft is dirty.
  await notes.fill("尚未保存");
  currentForm.recordRevision++;
  currentForm.values = { notes: {value: "更新回访时间"}, follow: {checked: false} };
  await expect(peerButton("使用最新草稿")).toBeVisible({timeout: 9000});
  await expect(notes).toHaveValue("尚未保存");
  await peerButton("使用最新草稿").click();
  await expect(notes).toHaveValue("更新回访时间");
  rendered.clear();
  nextForm = automaticForm;
  await peerButton("提交并完成").click();
  await expect(followupCard).toContainText(/已确认完成.*已完成/s);
  await expect(followupCard.locator("button, textarea, input")).toHaveCount(0);
  await expect(followupCard).not.toContainText(/可以填写|先打开目标会话|客户甲|您好|更新回访时间/);
  assert.deepEqual(formCalls.map(call => call.buttonId), ["save", "submit"]);
  assert.equal(formCalls.at(-1).values.notes.value, "更新回访时间");
  assert.equal(new Set(formCalls.map(call => call.requestId)).size, 2);

  // A's receipt refreshes directly to B. No form mounts until its scoped read succeeds.
  for (const doc of docs) await contactOnly(doc, "客户乙", "903");
  await openContact(peer, "客户乙", "903").click();
  await expect.poll(() => sdkWrites(peer)).toEqual(["customer-a", "您好，方便聊两句吗？", "customer-b"]);
  await showSidebar("customer-b");
  const automaticGroup = peer.getByRole("group", {name: "自动跟进执行 903", exact:true});
  const automaticSubmit = automaticGroup.getByRole("button", {name: "自动提交跟进记录", exact:true});
  await expect(automaticSubmit).toBeDisabled({timeout: 12000});
  await expect(automaticGroup.getByRole("button", {name:/保存草稿/})).toBeDisabled();
  await expect(peer.getByRole("checkbox")).toBeDisabled();
  await expect(automaticGroup.getByText("您好，方便聊两句吗？")).toBeVisible();
  await expect(automaticGroup.locator("button:enabled")).toHaveCount(0);
  await expect(automaticGroup).not.toContainText(/打开客户会话|客户乙|先打开目标会话/);
  await expect(peer.locator("[data-anchor='open_chat']")).toHaveCount(0);
  await contactOnly(page, "客户乙", "903");
  const field = automaticGroup.getByRole("textbox", {name: "自动跟进内容", exact:true});
  await field.fill("【自动测试】客户乙示例");
  const node = await field.elementHandle();
  const beforeCalls = formCalls.length;
  const nextPoll = status => peer.waitForResponse(r => r.url().endsWith("/h5/execution") && r.status() === status &&
    (status !== 200 || r.request().postDataJSON().sidebarRecipient === "customer-b"));
  const failedPoll = nextPoll(503);
  interruptSidebar = true;
  await failedPoll;
  // Check the original node, not just another textbox with the same label.
  const verifyFocus = async () => {
    await peer.evaluate(() => new Promise(resolve => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve))));
    assert(await node.evaluate(n => n.isConnected && n === document.activeElement));
    await expect(field).toHaveValue("【自动测试】客户乙示例");
    assert.equal(formCalls.length, beforeCalls);
    assert.equal(bundleRequests, scriptCount);
  };
  await verifyFocus();
  await nextPoll(200);
  await verifyFocus();
  await expect.poll(() => rendered.has("/account:followup.waiting")).toBe(true);
  await expect.poll(() => rendered.has("/account/exec/:followup.editable")).toBe(true);
  await automaticSubmit.click();
  for (const doc of docs) await expect(idle(doc)).toBeVisible({timeout: 6500});
  assert.deepEqual(formCalls.at(-1).values, {notes:{value:"【自动测试】客户乙示例"},follow:{checked:false}});
  assert.equal(bundleRequests, scriptCount);
  // A static mapping is resolved on the server. The browser sends no label or text.
  currentForm = {...automaticForm, mode:"manual", executionId:"904",
    components: automaticForm.components.filter(c => ["target", "message", "submit"].includes(c.id)),
    buttons:[{button:"submit",sources:[],completes:true}]};
  await resume(peer);
  await peerButton("提交并完成").click();
  await expect(idle(peer)).toBeVisible({timeout:6500});
  assert.equal(formCalls.at(-1).executionId, "904");
  assert.deepEqual(formCalls.at(-1).values, {});
  assert.deepEqual(await sdkWrites(page), ["customer-a"]);
  // One cursor across hosts. Opening must succeed. Save on the workbench,
  // observe the saved record and submit on the sidebar without navigation.
  currentForm = {...automaticForm, mode:"manual", executionId:"905",recordRevision:0,values:{},recipient:"客户丙", recipientRef:"customer-c",
    components:automaticForm.components.filter(c=>["target","notes","follow","save","submit"].includes(c.id)),
    focusPageId:"p1",focusToken:"e".repeat(64),focusValues:{},focusPages:[
      {id:"p1",componentIds:["target"],advance:[{componentId:"target",on:"success"}]},
      {id:"p2",componentIds:["notes","follow","save","submit"],advance:[]}
    ]};
  await resume(page);
  const focusContact=page.locator('[data-focus-page="p1"] [data-anchor="open_chat"]');
  await expect(focusContact).toBeEnabled({timeout:8000});
  await page.evaluate(()=>{globalThis.rejectOpen=false;});
  await focusContact.click();
  const workNotes=page.getByRole("textbox",{name:/跟进内容/});
  await expect(workNotes).toBeEnabled({timeout:8000});
  await workNotes.fill("两端共享已保存记录");
  await page.getByRole("button",{name:"保存草稿"}).click();
  await expect.poll(()=>currentForm.recordRevision,{timeout:8000}).toBe(1);
  await resume(peer);
  await expect(notes).toHaveValue("两端共享已保存记录",{timeout:8000});
  await peerButton("提交并完成").click();
  for(const doc of docs) await expect(idle(doc)).toBeVisible({timeout:8000});
  assert.equal(bundleRequests,scriptCount);
  // Both hosts complete distinct, simultaneous provider round trips.
  returnedPaths.clear();
  const initial = authorizations.length;
  let resumeBoth;
  holdAuthorization = new Promise(resolve => { resumeBoth = resolve; });
  operation++;
  fresh = false;
  reloginPending = true;
  await expect.poll(() => authorizations.length, {timeout:6500}).toBe(initial + 2);
  fresh = true;
  holdAuthorization = undefined;
  resumeBoth();
  await expect.poll(() => [...returnedPaths].sort()).toEqual(paths);
  for (const [i, doc] of docs.entries()) {
    await expect(doc).toHaveURL(origin + paths[i]);
    await expect(code(doc)).toBeEnabled({timeout:6500});
  }
  assert.equal(authorizations.length, initial + 2);
  await page.close();
  fresh = false;
  operation++;
  const automatic = authorizations.length;
  await expect.poll(()=>authorizations.length,{timeout:6500}).toBe(automatic + 1);
  assert.equal(authorizations.at(-1),"/account/exec/");
  await expect(code(peer)).toBeDisabled({timeout:6500});
  const beforeRetry = verificationReads;
  await expect.poll(()=>verificationReads,{timeout:7500}).toBeGreaterThan(beforeRetry + 1);
  assert.equal(authorizations.length,automatic+1);
  fresh = true;
  await expect(code(peer)).toBeEnabled({timeout:6500});
  await expect(peer).toHaveURL(origin + "/account/exec/");
  await peer.close();
  assert(reads >= 7);
  assert.deepEqual(errors, []);
  console.log("TC-SAGE-010 生产入口、企微授权、恢复强刷、可见锚点与隔离模拟宿主通过");
} finally { await browser.close(); }
