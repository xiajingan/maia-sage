// TC-SAGE-010 — production entry points and generated client, isolated WeCom / Mud responses.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { build } from "vite";

const result = await build({ build: { write: false } });
const assets = new Map(result.output.map(asset => ["/" + asset.fileName, asset]));
const origin = "https://execution.test";
const state = "a".repeat(64);
const context = "b".repeat(64);
const receipt = "e".repeat(64);
const provider = "https://open.weixin.qq.com/connect/oauth2/authorize?state=" + state;
const account = { state: "bound", accountId: "125", memberId: "合成成员甲", connection: "online" };
let task = { taskId: "501", executionId: "701", name: "给客户 A 发送固定测试消息", type: "fixed_test_send",
  actionType: "wecom.send_message", actionVersion: 2, stage: "preparing", step: "open_chat", recipient: "客户 A",
  recipientRef: "customer-a", text: "合成验收正文" };
const hostConfig = { corpId: "corp", agentId: "agent", nonceStr: "nonce", timestamp: 1,
  corpSignature: "corp-signature", agentSignature: "agent-signature", expiresAt: Date.now() + 600000 };
const version = "4.1.36.6000";
const browser = await chromium.launch({ executablePath: process.env.SAGE_CHROME || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 },
    userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) wxwork/${version}` });
  let reads = 0;
  let status = 200;
  let versions = [];
  let entry = "normal";
  const errors = [];
  const launches = [];
  const confirmations = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.href === provider) return route.fulfill({ status: 303, headers: {
      location: `${origin}/task-execution?code=synthetic&state=${state}` } });
    if (url.origin === "https://res.wx.qq.com") return route.fulfill({ contentType: "application/javascript", body: `
      window.entry=${JSON.stringify(entry)}; window.customer="customer-a"; window.sdkWrites=[];
      window.wx={config(){}, ready(done){done()}, error(){}, agentConfig({success}){success()},
        openEnterpriseChat({externalUserIds,success}){window.sdkWrites.push(externalUserIds);success()},
        invoke(name,input,done){if(name==="sendChatMessage")window.sdkWrites.push(input.text.content);
          done({err_msg:name+":ok",entry:window.entry,userId:window.customer});}};` });
    if (url.origin === "https://open.work.weixin.qq.com") return route.fulfill({ contentType: "application/javascript", body: "" });
    assert.equal(url.origin, origin);
    if (url.pathname === "/runtime-config.json") return route.fulfill({ json: {
      apiBaseUrl: origin, issuer: origin+"/api/mud/auth", redirectUri: origin+"/auth/callback",
      clientId: "sage", version: "test", wecomWindowsDraftVersions: versions,
    } });
    if (url.pathname.startsWith("/api/")) {
      const body = route.request().postDataJSON();
      assert.equal(route.request().headers().authorization, undefined);
      switch (url.pathname.replace("/api/mud/v1/wecom/account/", "")) {
        case "authorize":
          assert.deepEqual(body, { returnTo: "/task-execution" });
          return route.fulfill({ json: { authorizationUrl: provider } });
        case "complete": return route.fulfill({ json: { context, account } });
        case "execution":
          assert.equal(body.context, context);
          reads++;
          return route.fulfill({ status, json: { account, currentTask: task, ...(body.includeHostConfig && task && { hostConfig }) } });
        case "execution/step":
          launches.push(body);
          return route.fulfill({ json: { launch: { ...hostConfig, recipientRef: task.recipientRef, handoffReceipt: receipt } } });
        case "execution/confirm":
          confirmations.push(body);
          return route.fulfill({ json: { confirmed: true } });
        default: throw new Error("Unexpected API " + url.pathname);
      }
    }
    const asset = assets.get(url.pathname === "/account" || url.pathname === "/task-execution" ? "/index.html" : url.pathname);
    if (!asset) return route.fulfill({ status: 404 });
    return asset.type === "chunk"
      ? route.fulfill({ contentType: "application/javascript", body: asset.code })
      : route.fulfill({ contentType: asset.fileName.endsWith(".css") ? "text/css" : "text/html", body: asset.source });
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const refresh = button("刷新当前任务");
  await page.goto(`${origin}/account?code=synthetic&state=${state}`);
  await page.getByRole("link", { name: "打开任务执行页" }).click();
  await expect(page).toHaveURL(origin+"/task-execution");
  await expect(page).toHaveTitle("任务执行");
  const open = button("打开任务会话：客户 A（执行 701）");
  await expect(open).toBeVisible();
  await expect(open).toBeInViewport();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await open.scrollIntoViewIfNeeded();
  await expect(open).toBeInViewport();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(launches.length, 0);
  await open.click();
  await expect.poll(() => confirmations.length).toBe(1);
  assert.deepEqual(launches[0], { context, taskId: "501", executionId: "701", step: "open_chat" });
  assert.deepEqual(confirmations[0], { ...launches[0], handoffReceipt: receipt });
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), ["customer-a"]);
  await expect(open).toHaveCount(0);
  entry = "single_chat_tools";
  task = { ...task, stage: "running", step: "sidebar_draft" };
  await page.goto(origin+"/task-execution");
  await expect(page.getByText("当前企微版本尚未核验草稿填入。")).toBeVisible();
  const fill = button("填入聊天输入框（执行 701）");
  await expect(fill).toHaveCount(0);
  versions = [version];
  await page.goto(origin+"/task-execution");
  await expect(fill).toBeVisible();
  await page.evaluate(() => { globalThis.customer = "customer-b"; });
  await fill.click();
  await expect(page.getByText("未能完成当前步骤，请刷新当前任务。")).toBeVisible();
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), []);
  assert.equal(confirmations.length, 1);
  await refresh.click();
  await expect(fill).toHaveCount(0);
  await page.evaluate(() => { globalThis.customer = "customer-a"; globalThis.dispatchEvent(new globalThis.Event("focus")); });
  await expect(fill).toBeVisible();
  await fill.click();
  await expect.poll(() => confirmations.length).toBe(2);
  assert.deepEqual(await page.evaluate(() => globalThis.sdkWrites), ["合成验收正文"]);
  await refresh.click();
  await expect(fill).toHaveCount(0);
  assert.equal(confirmations.length, 2);
  status = 503;
  await refresh.click();
  await expect(page.getByRole("alert")).toHaveText("暂时无法核实当前任务。");
  status = 200;
  task = null;
  await refresh.click();
  await expect(page.getByText("暂无正在执行的任务。")).toBeVisible();
  status = 403;
  await refresh.click();
  await expect(page.getByRole("alert")).toContainText("企微授权已失效");
  await expect(refresh).toHaveCount(0);
  assert(reads >= 7);
  assert.deepEqual(errors, []);
  console.log("TC-SAGE-010 生产入口、企微授权、恢复强刷、可见锚点与隔离模拟宿主通过");
} finally { await browser.close(); }
