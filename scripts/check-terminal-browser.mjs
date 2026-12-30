// TC-SAGE-002 — 真实 Chrome 内验证 Vue 页面和生成客户端，业务响应由 route 注入。
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { checkWecomSend } from "./check-wecom-send.mjs";
import { checkTerminalAccess } from "./check-terminal-access.mjs";
import { checkTerminalBindingControls } from "./check-terminal-binding-controls.mjs";
import { checkTerminalWecomExit } from "./check-terminal-wecom-exit.mjs";
import { checkTerminalSharing } from "./check-terminal-sharing.mjs";
import { checkTerminalWorkbench } from "./check-terminal-workbench.mjs";

const outDir = await mkdtemp(join(tmpdir(), "sage-terminal-browser-"));
const archive = Buffer.from("synthetic Celt ZIP archive");
const midpoint = Math.floor(archive.length / 2);
let expiresAt;
let issuanceCount = 0;
let abortedTransfers = 0;
let heldZip;
function holdNextZip() {
  let release;
  heldZip = new Promise((resolve) => { release = resolve; });
  return release;
}
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  if (path === "/api/mud/v1/terminal-installers") {
    issuanceCount++;
    assert.equal(request.method, "POST");
    assert.equal(request.headers.authorization, "Bearer browser-fixture");
    const body = [];
    for await (const chunk of request) body.push(chunk);
    assert.deepEqual(JSON.parse(Buffer.concat(body).toString("utf8")), {});
    response.writeHead(200, {
      "Content-Type": "application/zip",
      "Content-Length": archive.length,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Maia-Enrollment-Expires": expiresAt,
    });
    const pause = heldZip;
    heldZip = undefined;
    if (pause) {
      const closed = new Promise((resolve) => response.once("close", resolve));
      response.write(archive.subarray(0, midpoint));
      await Promise.race([pause, closed]);
      if (response.destroyed) {
        abortedTransfers++;
        return;
      }
      response.end(archive.subarray(midpoint));
    } else {
      response.end(archive);
    }
  } else if (
    [
      "/",
      "/terminals",
      "/workspaces/1/plugins",
      "/workspaces/1/plugins/follow-up",
      "/home",
      "/account",
      "/wecom/terminal-binding",
      "/wecom/terminal-binding/return",
    ].includes(path) || /^\/workspaces\/[1-9]\d*\/(?:tasks(?:\/(?:create(?:\/[1-9]\d*)?|[1-9]\d*))?|accounts(?:\/[1-9]\d*\/readiness)?)$/.test(path)
  ) {
    const nonce = randomBytes(18).toString("base64url");
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `script-src 'self'${path === "/account"
        ? " https://res.wx.qq.com https://open.work.weixin.qq.com" : ""}; style-src 'self' 'nonce-${nonce}'`,
    });
    response.end(
      `<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><meta property="csp-nonce" nonce="${nonce}"><link rel="stylesheet" href="/fixture.css"><div id="app"></div><script type="module" src="/fixture.js"></script></html>`,
    );
  } else if (/^\/[a-zA-Z0-9_-]+\.(js|css)$/.test(request.url)) {
    response.setHeader(
      "Content-Type",
      request.url.endsWith(".js") ? "text/javascript" : "text/css",
    );
    response.end(await readFile(join(outDir, request.url.slice(1))));
  } else {
    response.writeHead(404).end();
  }
});
let browser;
try {
  await build({
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: false,
      rolldownOptions: { output: { codeSplitting: false } },
      lib: {
        entry: "tests/fixtures/terminal-browser.ts",
        formats: ["es"],
        fileName: "fixture",
        cssFileName: "fixture",
      },
    },
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({
    executablePath:
      process.env.SAGE_CHROME ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", () => errors.push("pageerror"));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().startsWith("Failed to load resource:")
    )
      errors.push("console-error");
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const button = (name) => page.getByRole("button", { name, exact: true });
  await checkWecomSend(browser, origin);
  const sample = {
    terminalId: "101",
    hostname: "机器".repeat(32),
    connection: "online",
    lastSeenAt: "2026-11-05T08:00:00.000Z",
    celtVersion: "0.2.0",
    windowsVersion: "Windows 11",
    capabilities: ["wecom.send_message"],
    minimumCeltVersion: "0.2.0",
    eligible: true,
    binding: { state: "unbound" },
  };
  const sharingPage = await browser.newPage({viewport:{width:1280,height:900}});
  try {await checkTerminalSharing({page:sharingPage,origin,sample})}
  finally {await sharingPage.close()}
  const observedAt = "2026-11-05T07:59:00.000Z";
  const readiness = {
    registration: "registered",
    runtime: { state: "passed", reason: null, observedAt },
    configuration: {
      expected: { version: 3, publishedAt: "2026-11-05T07:50:00.000Z" },
      applied: { version: 2, appliedAt: "2026-11-05T07:40:00.000Z" },
      state: "pending",
    },
  };
  let list = [];
  let listReads = 0;
  let failed = false;
  let holdList;
  const waitingForList = new Promise((resolve) => {
    holdList = resolve;
  });
  await page.route("**/api/mud/v1/session", (route) =>
    route.fulfill({
      json: {
        rootWorkspace: { id: "1", name: "个人工作空间" },
        user: { id: "2", loginName: "lin" },
        membership: { role: "manager" },
        accessContextVersion: "1",
      },
    }),
  );
  await page.route("**/api/mud/v1/workspaces/*/members?*", (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.route("**/api/mud/v1/terminals?*", async (route) => {
    assert.equal(route.request().headers()["x-maia-terminal-details"], "1");
    assert.equal(route.request().headers()["x-maia-terminal-access"], "1");
    assert.equal(route.request().headers()["x-maia-terminal-binding"], "1");
    assert.equal(route.request().headers()["x-maia-terminal-relogin"], "1");
    assert.equal(route.request().headers()["x-maia-terminal-verify-login"], "1");
    assert.equal(route.request().headers()["x-maia-terminal-display-name"], "1");
    listReads++;
    await waitingForList;
    if (failed)
      return route.fulfill({
        status: 503,
        json: { code: "UNAVAILABLE", requestId: "ui-list-request" },
      });
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    return route.fulfill({
      json: {
        items: cursor ? [sample] : list,
        nextCursor: !cursor && list.length ? "second" : null,
      },
    });
  });
  // TC-SAGE-005 — workbench opens the account page and authorizes before showing a form.
  const providerUrl = "https://open.weixin.qq.com/connect/oauth2/authorize";
  const providerState = "2".repeat(64);
  let bindingSubmits = 0;
  await page.route("**/api/mud/v1/wecom/terminal-binding/start", (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    assert.deepEqual(route.request().postDataJSON(), {
      bindingCode: "1".repeat(32),
    });
    return route.fulfill({ json: { authorizationUrl: providerUrl } });
  });
  await page.route(providerUrl, (route) =>
    route.fulfill({
      status: 303,
      headers: {
        location: `${origin}/wecom/terminal-binding/return?state=${providerState}&code=provider-code`,
      },
    }),
  );
  await page.route("**/api/mud/v1/wecom/terminal-binding/complete", (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    assert.deepEqual(route.request().postDataJSON(), {
      state: providerState,
      code: "provider-code",
    });
    bindingSubmits++;
    return route.fulfill({ json: { phase: "awaiting_member" } });
  });
  for (const entry of ["/home?signed-out", "/home"]) {
    await page.goto(origin + entry);
    await expect(
      entry.includes("signed-out") ? button("登录或注册") : button("退出登录"),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "账号绑定", exact: true })).toHaveCount(0);
    await expect(page.getByText("配置", { exact: true })).toHaveCount(0);
  }
  await page.goto(`${origin}/wecom/terminal-binding`);
  await page.getByRole("textbox", { name: "绑定码", exact: true }).fill("1".repeat(32));
  await button("提交").click();
  await expect(page).toHaveURL(`${origin}/wecom/terminal-binding/return`);
  await expect(page.getByRole("status")).toContainText("正在等待绑定结果");

  await page.goto(`${origin}/wecom/terminal-binding/return`);
  await expect(page.getByRole("heading", { name: "账号绑定", exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("请回到原终端页面查看进度");
  await expect(page.getByRole("link", { name: "返回账号绑定" })).toHaveAttribute(
    "href",
    "/wecom/terminal-binding",
  );
  assert.equal(bindingSubmits, 1);

  await page.unroute(providerUrl);
  const workbenchProviderUrl = `${providerUrl}?state=${providerState}`;
  await page.route(workbenchProviderUrl, (route) => route.fulfill({
    status: 303, headers: { location: `${origin}/account?code=provider-code&state=${providerState}` },
  }));
  const accountApi = "**/api/mud/v1/wecom/account";
  const authorizedContext = "a".repeat(64);
  const currentAccount = {
    state: "bound", accountId: "125", memberId: "synthetic-member",
    corporationName: "青禾科技", connection: "online",
  };
  const unboundAccount = { state: "unbound", corporationName: "江苏微盛武汉分公司" };
  let operationId = "800";
  let interruptExecution = false;
  let executionReads = 0;
  await page.route("**/api/stem/v2/h5/execution", route => {
    executionReads++;
    if (interruptExecution) return route.fulfill({ status: 503 });
    const authorization = freshRelogin ? "form" : "entry";
    const validUntil = Date.now()+30000;
    return route.fulfill({
      headers: reloginPending ? { "X-Maia-Workbench-Context": authorization+"."+validUntil+"."+"d".repeat(64) } : {},
      json: { account: currentAccount, currentTask: null, ...(reloginPending && {
        currentBinding: {
          operationId, stage: "login_completed", authorization, validUntil,
          template: { ...bindingTemplate, templateVersion: 3, components: [
            { ...bindingTemplate.components[0], reloginLabel: "终端核验码" },
            { ...bindingTemplate.components[1], label: "提交本轮核验" },
          ] },
        }
      }) },
    });
  });
  let accountAuthorizations = 0;
  let accountCompletions = 0;
  let accountBinds = 0;
  let reloginOutcome = 403;
  let boundAccount = false;
  let accountCompletionError;
  let releaseAccount;
  const accountReturned = new Promise((resolve) => { releaseAccount = resolve; });
  let denyAuthorizationStart = false;
  let reloginAuthorizationStart;
  let reloginAuthorization;
  await page.route(`${accountApi}/authorize`, async (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    assert.deepEqual(route.request().postDataJSON(), {});
    accountAuthorizations++;
    await reloginAuthorizationStart;
    if (denyAuthorizationStart) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { authorizationUrl: workbenchProviderUrl } });
  });
  await page.route(`${accountApi}/complete`, async (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    assert.deepEqual(route.request().postDataJSON(), { state: providerState, code: "provider-code" });
    accountCompletions++;
    await accountReturned;
    await reloginAuthorization;
    if (accountCompletionError) return route.fulfill({ status: accountCompletionError });
    return route.fulfill({ json: {
      context: authorizedContext, account: boundAccount ? currentAccount : unboundAccount,
    } });
  });
  let reloginPending = false;
  let freshRelogin = false;
  const bindingTemplate = {
    templateId: "33", templateVersion: 1, components: [
      { id: "code", type: "input", version: 1, required: true, label: "绑定码", reloginLabel: "重新核验绑定码", placeholder: "请输入本轮绑定码" },
      { id: "submit", type: "button", version: 1, action: "bind", label: "提交" },
    ],
  };
  await page.route(`${accountApi}/profile`, route =>
    route.request().postDataJSON().bindingCode === "7".repeat(32)
    ? route.fulfill({ status: 403 })
    : route.fulfill({
    headers: reloginPending ? { "X-Maia-Workbench-Context": (freshRelogin ? "form." : "entry.") + (Date.now()+30000) + "." + "d".repeat(64) } : {},
    json: {
    ...(route.request().postDataJSON().includeBindingTemplate && {
      bindingTemplate: route.request().postDataJSON().bindingCode === "1".repeat(32)
        ? { ...bindingTemplate, templateVersion: 2, components: [
          { ...bindingTemplate.components[0], label: "我的绑定码" },
          { id: "notice", type: "input", version: 1, label: "备注" },
          { id: "local", type: "button", version: 1, label: "提交", action:"reset" },
          { ...bindingTemplate.components[1], label: "提交绑定" },
        ] } : bindingTemplate,
    }),
    bindingState: boundAccount ? "bound" : "unbound", reloginPending: boundAccount && reloginPending, name: null,
    terminal: boundAccount
      ? { name: "测试工作站", connection: "offline", celtVersion: null, windowsVersion: null, resolution: null }
      : null,
    corporationName: (boundAccount ? currentAccount : unboundAccount).corporationName,
  } }));
  await page.route(`${accountApi}/bind`, (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    accountBinds++;
    const input = route.request().postDataJSON();
    if (input.bindingCode === "5".repeat(32)) {
      assert.deepEqual(input, { context: authorizedContext, bindingCode: "5".repeat(32) });
      return route.fulfill({ status: 409, json: {
        code: "CONFLICT", message: "操作版本或请求内容冲突", requestId: "expired-binding-authorization",
        recovery: "企微认证已失效，请重新认证。",
      } });
    }
    if (input.bindingCode === "9".repeat(32)) {
      assert.deepEqual(input, { context: authorizedContext, bindingCode: "9".repeat(32) });
      return route.fulfill({ status: 403, json: { code: "FORBIDDEN", message: "权限不足", requestId: "wecom-binding" } });
    }
    if (input.bindingCode === "8".repeat(32)) {
      assert.deepEqual(input, { context: authorizedContext, bindingCode: "8".repeat(32) });
      return route.fulfill({ status: 503 });
    }
    if (input.bindingCode === "7".repeat(32)) {
      assert.deepEqual(input, { context: authorizedContext, bindingCode: "7".repeat(32) });
      return route.fulfill({ status: 403, json: {
        code: "FORBIDDEN", message: "当前访问权无效", requestId: "wrong-enterprise",
        recovery: "本轮需绑定「微盛产品试用」，请在 Sage 重新发起绑定，并使用该企业的企微账号扫码。",
      } });
    }
    if (input.bindingCode === "6".repeat(32)) {
      assert.deepEqual(input, { context: authorizedContext, bindingCode: "6".repeat(32) });
      if (reloginOutcome === 403) return route.fulfill({ status: 403, json: {
        code: "FORBIDDEN", message: "当前访问权无效", requestId: "wrong-member",
        recovery: "扫码账号与终端原绑定账号不一致，请在 Sage 核对当前登录会话后重试。",
      } });
      if (reloginOutcome === 503) return route.fulfill({ status: 503 });
      // Hold Stem at the current round until the test advances it.
      return route.fulfill({ json: { phase: "completed" } });
    }
    assert.deepEqual(input, { context: authorizedContext, bindingCode: "1".repeat(32) });
    boundAccount = true;
    return route.fulfill({ json: { phase: "completed" } });
  });
  await page.route(`${accountApi}/status`, (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    assert.deepEqual(route.request().postDataJSON(), { context: authorizedContext });
    return route.fulfill({ json: { account: boundAccount ? currentAccount : unboundAccount } });
  });
  await page.goto(`${origin}/account`);
  const bindingCode = page.getByRole("textbox", { name: "绑定码", exact: true });
  await expect.poll(() => accountCompletions).toBe(1);
  await expect(page).toHaveURL(`${origin}/account`);
  await expect(page).toHaveTitle("企微账号");
  await expect(page.getByText("正在核验当前企微身份", { exact: false })).toHaveCount(0);
  await expect(bindingCode).toHaveCount(0);
  releaseAccount();
  await expect(bindingCode).toBeVisible();
  await expect(page).toHaveTitle("账号绑定");
  await expect(bindingCode).toHaveAttribute("id", "binding-code");
  await expect(page.locator(".mobile-binding h2,.mobile-binding p")).toHaveCount(0);
  await expect(button("重新认证")).toHaveCount(0);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(button("提交")).toBeInViewport();
  await page.setViewportSize(viewport);
  await expect(button("提交")).toBeEnabled();
  await bindingCode.fill("5".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("alert")).toHaveText("企微认证已失效，请重新认证。");
  await expect(bindingCode).toHaveValue("");
  await expect(bindingCode).toBeDisabled();
  denyAuthorizationStart = true;
  await button("重新认证").click();
  await expect(page.getByRole("alert")).toContainText("暂时无法发起企微认证");
  await expect(bindingCode).toBeDisabled();
  await expect(page.locator(".mobile-binding button")).toHaveCount(1);
  denyAuthorizationStart = false;
  await button("重新认证").click();
  await expect.poll(() => accountCompletions).toBe(2);
  await expect(bindingCode).toBeFocused();
  await expect(button("返回企微账号")).toHaveCount(0);
  await bindingCode.fill("7".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("alert")).toContainText("本轮需绑定「微盛产品试用」");
  await expect(bindingCode).toHaveValue("");
  await bindingCode.fill("9".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("alert")).toContainText("未能完成绑定，请核对绑定码");
  await expect(bindingCode).toBeEnabled();
  await bindingCode.fill("8".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("status")).toContainText("正在核对本轮绑定结果");
  await button("重新认证").click();
  await expect(bindingCode).toBeEnabled();
  assert.equal(accountBinds, 4);
  await bindingCode.fill("1".repeat(32));
  await expect(page.getByText("我的绑定码", {exact:true})).toBeVisible();
  await expect(button("提交")).toHaveText("提交绑定");
  const remark = page.getByRole("textbox", {name:"备注"});
  await remark.fill("不随绑定提交");
  await remark.press("Enter");
  await button("本地操作 · 提交").click();
  await expect(remark).toHaveValue("");
  await expect(bindingCode).toHaveValue("1".repeat(32));
  assert.equal(accountBinds, 4);
  await bindingCode.press("Enter");
  await expect(page.getByRole("heading", { name: "已绑定", exact: true })).toBeVisible();
  await expect(page.getByText("synthetic-member", { exact: true })).toHaveCount(0);
  await expect(bindingCode).toHaveCount(0);
  assert.equal(accountBinds, 5);

  await expect(page.getByRole("heading", { name: "账号管理" })).toBeVisible();
  await page.goto(`${origin}/account`);
  await expect.poll(() => accountAuthorizations).toBe(5);
  await expect(page.getByRole("heading", { name: "已绑定", exact: true })).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  await expect(page.getByText("离线", { exact: true })).toBeVisible();
  await expect(button("重新登录验证")).toHaveCount(0);
  // A pre-existing /account tab gets an entry proof. Render the actual Stem
  // template immediately, but never expose an actionable field to Celt yet.
  const formMarker = page.getByRole("group", { name: /^本轮页面 form\.[0-9]{13}\.d{64}$/ });
  const activeTitle = page.getByText("终端核验码", { exact: true });
  const checkNoTransfer = async () => {
    await expect(button("重新登录验证")).toHaveCount(0);
    await expect(button("返回企微账号")).toHaveCount(0);
  };
  const checkDisabled = async () => {
    await expect(activeTitle).toBeVisible();
    await expect(bindingCode).toBeDisabled();
    await expect(button("提交")).toBeDisabled();
    await expect(button("提交")).toHaveText("提交本轮核验");
    await expect(page.getByRole("group", { name: /^本轮页面 / })).toHaveCount(0);
    await checkNoTransfer();
  };
  const pollCurrent = async () => {
    const before = executionReads;
    await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
    await expect.poll(() => executionReads).toBeGreaterThan(before);
  };
  let releaseReloginStart;
  let releaseRelogin;
  reloginAuthorizationStart = new Promise((resolve) => { releaseReloginStart = resolve; });
  reloginAuthorization = new Promise((resolve) => { releaseRelogin = resolve; });
  reloginPending = true;
  await expect(activeTitle).toBeVisible({ timeout: 8000 });
  await checkDisabled();
  await expect.poll(() => accountAuthorizations).toBe(6);
  assert.equal(accountBinds, 5);
  releaseReloginStart();
  await expect.poll(() => accountCompletions).toBe(5);
  await expect(bindingCode).toHaveCount(0);
  freshRelogin = true;
  releaseRelogin();
  await expect(page).toHaveTitle("账号绑定");
  await expect(bindingCode).toBeFocused();
  await expect(formMarker).toBeVisible();
  await expect(activeTitle).toBeVisible();
  await checkNoTransfer();
  await expect(button("重新认证")).toHaveCount(0);
  await expect(page.locator(".mobile-binding h2,.mobile-binding p")).toHaveCount(0);
  await expect(page.locator(".mobile-binding button")).toHaveCount(1);
  await expect(page.locator(".mobile-binding")).toHaveText("终端核验码提交本轮核验");
  await bindingCode.fill("6".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("alert")).toContainText("扫码账号与终端原绑定账号不一致");
  await expect(page.getByRole("heading", { name: "身份错误" })).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  await button("重新认证").click();
  await expect(bindingCode).toBeFocused();
  await expect(bindingCode).toHaveValue("");

  reloginOutcome = 503;
  const beforeUnknown = accountBinds;
  await bindingCode.fill("6".repeat(32));
  await button("提交").click();
  await expect(page.getByText("本轮重新登录结果待核实，请在 Sage 查看进度。", { exact: true })).toBeVisible();
  await expect(page.getByText("企微重新登录已核验。", { exact: true })).toHaveCount(0);
  // Same-round polls may still expose form credentials after a write.
  await pollCurrent();
  await checkDisabled();
  assert.equal(accountBinds, beforeUnknown + 1);

  reloginOutcome = 200;
  operationId = "801";
  await pollCurrent();
  await expect(formMarker).toBeVisible();
  await expect(bindingCode).toHaveValue("");
  await bindingCode.fill("6".repeat(32));
  await button("提交").click();
  await expect.poll(() => accountBinds).toBe(beforeUnknown + 2);
  await pollCurrent();
  await checkDisabled();
  reloginPending = false;
  await pollCurrent();
  await expect(page).toHaveTitle("企微账号");
  const lastSubmission = page.getByText("上次提交已通过核验，当前账号状态请在 Sage 查看。", { exact: true });
  await expect(lastSubmission).toBeVisible();
  await checkNoTransfer();
  operationId = "802";
  reloginPending = true;
  await pollCurrent();
  await expect(lastSubmission).toHaveCount(0);
  await expect(formMarker).toBeVisible();
  await expect(bindingCode).toHaveValue("");
  await expect(page).toHaveTitle("账号绑定");
  const beforeRefresh = accountBinds;
  await bindingCode.fill("6".repeat(32));
  const updated = page.waitForResponse(response => response.url().endsWith("/profile"));
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await updated;
  await expect(bindingCode).toHaveValue("6".repeat(32));
  operationId = "803";
  await pollCurrent();
  await expect(bindingCode).toHaveValue("");
  await expect(formMarker).toBeVisible();
  freshRelogin = false;
  reloginPending = false;
  await page.evaluate(() => globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange")));
  await expect(page).toHaveTitle("企微账号");
  assert.equal(accountBinds, beforeRefresh);
  await expect(button("重新登录验证")).toHaveCount(0, { timeout: 1500 });
  await expect(bindingCode).toHaveCount(0);

  await page.goto(`${origin}/account?state=${providerState}&error=access_denied`);
  await expect(page).toHaveURL(`${origin}/account`);
  await expect(page.getByRole("alert")).toContainText("未能核验当前企微身份");
  await expect(button("重新认证")).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  assert.equal(accountAuthorizations, 7);
  assert.equal(accountCompletions, 6);

  operationId = "804";
  freshRelogin = true;
  reloginPending = true;
  await page.goto(`${origin}/account`);
  await expect(formMarker).toBeVisible();
  const viewMarker = page.getByRole("group", { name: /^应用视图 [0-9a-f]{16}$/ });
  await expect(viewMarker).toHaveCount(1);
  const previousView = await viewMarker.getAttribute("aria-label");
  await page.reload();
  await expect(formMarker).toBeVisible();
  await expect(viewMarker).toHaveCount(1);
  assert.notEqual(await viewMarker.getAttribute("aria-label"), previousView);
  const submittedBeforeRefresh = accountBinds;
  const beforeAutomatic = accountCompletions;
  freshRelogin = false;
  operationId = "805";
  reloginAuthorization = new Promise((resolve) => { releaseRelogin = resolve; });
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await expect.poll(() => accountCompletions).toBe(beforeAutomatic + 1);
  reloginPending = false;
  releaseRelogin();
  await expect(page.getByText("当前没有待核验的请求，请在 Sage 查看进度。", { exact: true })).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  assert.equal(accountBinds, submittedBeforeRefresh);

  // A failed OAuth start keeps the template visible and retryable. Polling
  // must not initiate another request for this same round.
  operationId = "806";
  denyAuthorizationStart = true;
  reloginPending = true;
  const beforeRefused = accountAuthorizations;
  await pollCurrent();
  await expect(page.getByRole("alert")).toContainText("暂时无法发起企微认证");
  await checkDisabled();
  await expect(button("重新认证")).toBeEnabled();
  await pollCurrent();
  await checkDisabled();
  assert.equal(accountAuthorizations, beforeRefused + 1);
  assert.equal(accountBinds, submittedBeforeRefresh);
  denyAuthorizationStart = false;

  // Stale proof after returning from OAuth must not cause a redirect loop.
  operationId = "807";
  const beforeStale = accountAuthorizations;
  const beforeReturn = accountCompletions;
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await expect.poll(() => accountCompletions).toBe(beforeReturn + 1);
  await checkDisabled();
  await pollCurrent();
  await pollCurrent();
  await checkDisabled();
  assert.equal(accountAuthorizations, beforeStale + 1);
  // A fresh WebView without an intent also stops on the first stale callback.
  await page.goto(origin + "/account?state=" + providerState + "&code=provider-code");
  await checkDisabled();
  await pollCurrent();
  assert.equal(accountAuthorizations, beforeStale + 1);

  // One failed read keeps the same entry proof and pending OAuth request.
  operationId = "808";
  reloginAuthorizationStart = new Promise(resolve => { releaseReloginStart = resolve; });
  await pollCurrent();
  await expect.poll(() => accountAuthorizations).toBe(beforeStale + 2);
  const entryField = await bindingCode.elementHandle();
  const unavailable = page.waitForResponse(response =>
    response.url().endsWith("/h5/execution") && response.status() === 503);
  interruptExecution = true;
  await pollCurrent();
  await unavailable;
  interruptExecution = false;
  await checkDisabled();
  await pollCurrent();
  await checkDisabled();
  assert(await entryField.evaluate(node => node.isConnected));
  assert.equal(accountAuthorizations, beforeStale + 2);
  const completions = accountCompletions;
  releaseReloginStart();
  await expect.poll(() => accountCompletions).toBe(completions + 1);
  await checkDisabled();
  await expect(button("重新认证")).toBeEnabled();
  accountCompletionError = 403;
  await button("重新认证").click();
  await expect(page.getByRole("alert")).toContainText("请联系管理员核对应用可见范围");
  await expect(bindingCode).toHaveCount(0);

  accountCompletionError = 403;
  await page.goto(`${origin}/account?state=${providerState}&code=provider-code`);
  await expect(page.getByRole("alert")).toContainText("请联系管理员核对应用可见范围");
  await expect(button("重新认证")).toHaveCount(0);
  await expect(bindingCode).toHaveCount(0);

  accountCompletionError = 404;
  await page.goto(`${origin}/account?state=${providerState}&code=provider-code`);
  await expect(page.getByRole("alert")).toContainText("未匹配到已同步的应用联系人");
  await expect(button("重新认证")).toHaveCount(0);
  await expect(bindingCode).toHaveCount(0);

  accountCompletionError = 503;
  await page.goto(`${origin}/account?state=${providerState}&code=provider-code`);
  await expect(page.getByRole("alert")).toContainText("暂时无法完成企微认证");
  await expect(button("重新认证")).toBeVisible();

  // Another page finishes the first binding. Its old code cannot seed a fresh round.
  reloginPending = false;
  boundAccount = false;
  accountCompletionError = undefined;
  await page.goto(origin + "/account");
  await bindingCode.fill("1234");
  boundAccount = true;
  operationId = "809";
  freshRelogin = true;
  reloginPending = true;
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await expect(formMarker).toBeVisible();
  await expect(bindingCode).toHaveValue("");

  // TC-SAGE-002: workbench identity verification and name rendering fail independently.
  reloginPending = false;
  accountCompletionError = undefined;
  await page.goto(`${origin}/account`);
  await expect(page.getByText("未取得姓名展示授权", { exact: true })).toBeVisible();
  let rejectNameAgentConfig = true;
  await page.route("https://res.wx.qq.com/open/js/jweixin-1.2.0.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.wx={config(){},ready(done){done()},error(){},agentConfig(input){input[${JSON.stringify(rejectNameAgentConfig ? "fail" : "success")}]()}};`,
  }));
  await page.route("https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js", route => route.fulfill({
    contentType: "application/javascript",
    body: 'window.WWOpenData={checkSession({success}){success()},bind(element){element.textContent="林禾"}};',
  }));
  let releaseName = () => {};
  const holdName = new Promise(resolve => { releaseName = resolve; });
  await page.route(`${accountApi}/profile`, async route => {
    const input = route.request().postDataJSON();
    if (input.includeName) {
      assert.equal(input.includeTerminalMetrics, false);
      await holdName;
    }
    return route.fulfill({ json: {
      bindingState: "bound", corporationName: "测试企业", terminal: null,
      name: input.includeName ? {
        userId: "synthetic-member", type: "userName", corpId: "corp", agentId: "agent",
        nonceStr: "nonce", timestamp: 1, corpSignature: "corp-sig",
        agentSignature: "agent-sig", expiresAt: Date.now() + 60000,
      } : null,
    } });
  });
  await page.goto(`${origin}/account`);
  await expect(page.getByRole("heading", { name: "已绑定", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "账号管理" })).toBeVisible();
  await expect(page.getByText("正在核对姓名…", { exact: true })).toBeVisible();
  releaseName();
  await expect(page.getByText("企微 JSSDK 应用配置核验失败", { exact: true })).toBeVisible();
  rejectNameAgentConfig = false;
  await page.goto(`${origin}/account`);
  await expect(page.getByText("林禾", { exact: true })).toBeVisible();
  await page.unroute(`${accountApi}/profile`);
  await page.route(`${accountApi}/profile`, route =>
    route.request().postDataJSON().bindingCode === "7".repeat(32)
    ? route.fulfill({ status: 403 })
    : route.fulfill({ json: {
    bindingState: "bound", corporationName: "测试企业", terminal: null, name: null,
  } }));
  await page.unroute("https://res.wx.qq.com/open/js/jweixin-1.2.0.js");
  await page.unroute("https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js");

  // Legacy task data must not surface on the account page.
  const taskAccount = { ...currentAccount, trialTask: { recipient: "企鹅", text: "maia 任务实测" } };
  await page.unroute(`${accountApi}/complete`);
  await page.route(`${accountApi}/complete`, (route) =>
    route.fulfill({ json: { context: authorizedContext, account: taskAccount } }));
  await page.goto(`${origin}/account`);
  await expect(page.getByRole("heading", { name: "账号管理" })).toBeVisible();
  await expect(page.getByRole("region", { name: "当前任务" })).toHaveCount(0);
  await expect(page.getByText("企鹅", { exact: true })).toHaveCount(0);

  // The earlier WeCom document can keep its tab-scoped proof. Downloads must leave storage unchanged.
  const storage = () => page.evaluate(() => [Object.entries(localStorage), Object.entries(sessionStorage)]);
  const storageBeforeDownload = await storage();
  assert.deepEqual(storageBeforeDownload[0], []);
  assert(storageBeforeDownload[1].every(([key]) => key === "maia.wecom.task-document"));
  await page.clock.install();
  await page.goto(origin);
  await page.getByRole("link", { name: "终端", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "终端", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("正在读取终端…");
  holdList();
  await expect(page.getByText("暂无终端。", { exact: false })).toBeVisible();

  for (let expected = 2; expected <= 61; expected++) {
    await page.clock.fastForward(3000);
    await expect.poll(() => listReads, { intervals: [10] }).toBe(expected);
    await expect(button("刷新终端")).toBeEnabled();
  }
  const paused = page.getByText("自动刷新已暂停", { exact: false });
  await expect(paused).toBeVisible();
  expiresAt = await page.evaluate(() =>
    new Date(Date.now() + 120000).toISOString(),
  );
  const add = button("添加终端");
  await add.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "添加终端" });
  const downloadZip = dialog.getByRole("button", { name: "下载专属 ZIP", exact: true });
  const progress = dialog.getByRole("progressbar", { name: "专属 ZIP 下载进度" });
  await expect(dialog.getByRole("heading", { name: "添加终端" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button("关闭")).toBeFocused();
  await expect(dialog).toContainText("Windows 电脑上下载专属 ZIP，解压到要保留的文件夹");
  await expect(dialog).toContainText("双击解压目录里的 Celt.exe，电脑会自动登记到当前工作空间");
  await expect(dialog).toContainText("以后也从这个目录启动 Celt.exe");
  assert.equal(issuanceCount, 0);
  async function checkDownload(slow = false) {
    const release = slow ? holdNextZip() : undefined;
    const pending = page.waitForEvent("download");
    await downloadZip.click();
    if (release) {
      await expect(progress).toHaveAttribute("value", "50");
      await expect(downloadZip).toBeDisabled();
      release();
    }
    const download = await pending;
    assert.equal(download.suggestedFilename(), "Celt-Windows.zip");
    assert.deepEqual(await readFile(await download.path()), archive);
    await expect(dialog.locator("time")).toHaveAttribute("datetime", expiresAt);
    await expect(dialog).toContainText("前双击 Celt.exe 完成登记");
    await expect(downloadZip).toBeEnabled();
  }
  await checkDownload(true);
  assert.deepEqual(await storage(), storageBeforeDownload);
  holdNextZip();
  await downloadZip.click();
  await expect(progress).toHaveAttribute("value", "50");
  await page.keyboard.press("Escape");
  await expect.poll(() => abortedTransfers).toBe(1);
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("output")).toHaveCount(0);
  await expect(add).toBeFocused();
  await expect(paused).toHaveCount(0);
  await expect(button("刷新终端")).toBeEnabled();
  list = [sample];
  await page.clock.fastForward(3000);
  await expect(page.locator('[data-terminal-id="101"]')).toBeVisible();
  list = [];

  await add.click();
  await checkDownload();
  await page.clock.fastForward(121000);
  await expect(dialog.getByRole("alert")).toContainText("专属 ZIP 已过期，请重新下载。");
  expiresAt = await page.evaluate(() =>
    new Date(Date.now() + 120000).toISOString(),
  );
  await checkDownload();
  await button("关闭").click();
  assert.equal(issuanceCount, 4);

  failed = true;
  await button("刷新终端").click();
  await expect(page.getByRole("alert")).toContainText("ui-list-request");
  failed = false;
  await checkTerminalWorkbench({ page, sample, readiness, setTerminals: (items) => { list = items; } });
  list = [
    { ...sample, readiness, resolution: { width: 1920, height: 1080, observedAt } },
    {
      ...sample,
      terminalId: "102",
      connection: "offline",
      eligible: false,
      readiness: {
        ...readiness,
        runtime: { ...readiness.runtime, state: "unknown" },
      },
    },
    { ...sample, terminalId: "103", celtVersion: "0.1.0", eligible: false },
    {
      ...sample,
      terminalId: "104",
      connection: "unknown",
      eligible: false,
      lastSeenAt: null,
      celtVersion: null,
      windowsVersion: null,
      minimumCeltVersion: null,
      capabilities: [],
    },
    {
      ...sample,
      terminalId: "105",
      connection: "offline",
      eligible: false,
      readiness: { ...readiness, registration: "revoked" },
    },
    {
      ...sample,
      terminalId: "106",
      terminalType: "sandbox",
      readiness: {
        ...readiness,
        runtime: { ...readiness.runtime, state: "unknown" },
      },
    },
  ];
  await button("刷新终端").click();
  const card = (id) => page.locator(`[data-terminal-id="${id}"]`);
  const showDetails = async (id) => {
    const detailControl = card(id).getByRole("button", { name: "详情" });
    await expect(detailControl).toBeVisible();
    if (await detailControl.getAttribute("aria-expanded") === "false")
      await detailControl.click();
  };
  await showDetails("101");
  await showDetails("102");
  await showDetails("103");
  await expect(card("101")).toContainText("已激活");
  // TC-SAGE-005 — legacy and sandbox records may share the same hostname.
  await expect(card("101").getByText("个人终端", { exact: true })).toBeVisible();
  await expect(card("106").getByText("沙箱终端", { exact: true })).toBeVisible();
  await expect(card("101")).toContainText("发送文本消息");
  await expect(card("101")).toContainText("Windows 11");
  await expect(card("101")).toContainText("1920 × 1080");
  await expect(card("101").getByText("101", { exact: true })).toBeVisible();
  await expect(card("102").getByText("未上报", { exact: true }).first()).toBeVisible();
  await expect(card("102").getByText("离线", { exact: true })).toBeVisible();
  await expect(
    card("102").locator(`time[datetime="${sample.lastSeenAt}"]`),
  ).toHaveAttribute("datetime", sample.lastSeenAt);
  await expect(card("101")).toContainText("期望第 3 版");
  await expect(card("101")).toContainText("最近应用第 2 版");
  await expect(card("101")).toContainText("待应用");
  await expect(card("102")).toContainText("运行情况待确认");
  await expect(
    card("102").locator(`time[datetime="${observedAt}"]`),
  ).toBeVisible();
  await expect(card("104")).toContainText("未上报");
  await expect(card("105").getByText("已解除接入", { exact: true })).toBeVisible();
  await expect(
    card("105").getByRole("button", { name: "绑定企微账号" }),
  ).toHaveCount(0);
  await expect(card("106")).toContainText("运行情况待确认");
  await expect(card("103")).toContainText("不能执行任务");
  const instance = {
    instanceId: "20",
    workspaceId: "1",
    corporationId: "synthetic-corporation",
    corporationName: "青禾科技",
    status: "active",
    authorizationVersion: "1",
    scopeVersion: "1",
    rowVersion: "1",
    installation: "completed",
    sync: "running",
    archive: "not_enabled",
    terminal: "not_configured",
    scope: {
      authority: "member",
      basis: "member_self",
      member: null,
      completeness: "verified",
      lastTrustedAt: 1800000000000,
    },
  };
  let instanceChoices = [instance];
  let instanceNextCursor = null;
  await page.route(
    "**/api/mud/v1/workspaces/1/channel-app-instances",
    (route) =>
      route.fulfill({
        json: {
          items: instanceChoices,
          nextCursor: instanceNextCursor,
        },
      }),
  );
  const binding = {
    operationId: "120",
    terminalId: "101",
    instanceId: "20",
    phase: "awaiting_member",
    expiresAt: await page.evaluate(() =>
      new Date(Date.now() + 60_000).toISOString(),
    ),
    loginQr: null,
    account: null,
    safeReason: null,
  };
  let verified = false;
  let loginQrAvailable = false;
  let refuseBinding = false;
  let failureReason = "binding_host_unverified";
  let bindingReads = 0;
  const bindingIssues = [];
  const refused = {
    ...binding,
    operationId: "121",
    loginQr: {
      imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yoAAAAASUVORK5CYII=",
      expiresAt: binding.expiresAt,
    },
  };
  let activeQr = {
    ...refused.loginQr,
    expiresAt: await page.evaluate(() => new Date(Date.now() + 9000).toISOString()),
  };
  await page.route(
    "**/api/mud/v1/terminals/101/binding-operations",
    (route) => {
      assert.equal(
        route.request().headers().authorization,
        "Bearer browser-fixture",
      );
      bindingIssues.push(route.request().postDataJSON());
      if (bindingIssues.at(-1).instanceId === "21")
        return route.fulfill({ status: 409, json: {} });
      if (refuseBinding && failureReason === "login_qr_unavailable")
        return route.fulfill({ json: { ...refused, loginQr: null, preparation: { stage: "preparing_qr" } } });
      return route.fulfill({ json: refuseBinding ? refused : binding });
    },
  );
  await page.route(
    "**/api/mud/v1/terminals/101/binding-operations/120",
    (route) => {
      bindingReads++;
      return route.fulfill({
        json: verified
          ? {
              ...binding,
              phase: "completed",
              account: {
                accountId: "125",
                corporationId: "synthetic-corporation",
                memberId: "verified-employee",
                memberNamespace: "wecom.synthetic",
              },
            }
          : { ...binding, loginQr: loginQrAvailable ? activeQr : null },
      });
    },
  );
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  const bindingDialog = page.getByRole("dialog", { name: /企微账号绑定/ });
  await bindingDialog.getByText("核验使用的预置动作").click();
  for (const [name, id] of [["扫码后完成绑定", "2"], ["打开工作台应用", "19"]])
    await expect(bindingDialog.getByRole("link", { name })).toHaveAttribute("href", new RegExp("/automation/actions/" + id + "$"));
  await bindingDialog.getByText("核验使用的预置动作").click();
  const loginQr = bindingDialog.getByRole("img", {
    name: /本轮企业微信登录二维码/,
  });
  await expect.poll(() => bindingIssues).toEqual([{ instanceId: "20" }]);
  await expect(bindingDialog).toContainText("正在等待终端返回登录二维码");
  await expect(bindingDialog).toContainText("青禾科技");
  await expect(loginQr).toHaveCount(0);
  loginQrAvailable = true;
  await page.clock.fastForward(3000);
  await expect.poll(() => bindingReads).toBe(1);
  await expect(loginQr).toBeVisible();
  await expect(bindingDialog).toContainText("请在手机企业微信中选择「青禾科技」后扫码。");
  await page.reload();
  await expect(bindingDialog).toBeVisible();
  await expect(loginQr).toBeVisible();
  assert.equal(bindingIssues.length, 1);
  await expect(bindingDialog).not.toContainText("已绑定企微账号");
  await page.clock.fastForward(7000);
  await expect(loginQr).toHaveCount(0);
  await expect(bindingDialog).toContainText("二维码已过期");
  assert.equal(bindingIssues.length, 1);
  loginQrAvailable = false;
  await bindingDialog.getByRole("button", { name: "关闭" }).click();
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  await expect.poll(() => bindingIssues.length).toBe(2);
  await expect(bindingDialog).toContainText("正在等待终端返回登录二维码");
  await page.clock.fastForward(21_000);
  await expect(bindingDialog).toContainText("暂未收到终端的登录二维码");
  await expect(bindingDialog).toContainText("100%");
  activeQr = { ...refused.loginQr };
  loginQrAvailable = true;
  await page.clock.fastForward(3000);
  await expect(loginQr).toBeVisible();
  verified = true;
  await expect(
    bindingDialog.getByRole("button", { name: "取消绑定" }),
  ).toBeEnabled();
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toContainText("verified-employee");
  await expect(bindingDialog).toContainText("青禾科技");
  await expect(bindingDialog).not.toContainText("synthetic-corporation");
  await bindingDialog.getByRole("button", { name: "关闭" }).click();
  await expect(bindingDialog).toHaveCount(0);
  await page.route("**/api/mud/v1/terminals/101/binding-operations/121", (route) =>
    route.fulfill({ json: {
      ...refused, loginQr: null, phase: "failed", safeReason: failureReason,
    } }),
  );
  refuseBinding = true;
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  await expect.poll(() => bindingIssues).toEqual([
    { instanceId: "20" },
    { instanceId: "20" },
    { instanceId: "20" },
  ]);
  await expect(loginQr).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toContainText("终端无法确认账号绑定页留在企业微信内");
  await expect(loginQr).toHaveCount(0);
  await expect(bindingDialog.getByRole("button", { name: "取消绑定" })).toHaveCount(0);
  await bindingDialog.getByRole("button", { name: "关闭" }).click();

  failureReason = "enterprise_mismatch";
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  await expect(loginQr).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toContainText("本轮需绑定「青禾科技」");
  await expect(bindingDialog).not.toContainText("100%");
  await expect(loginQr).toHaveCount(0);
  await bindingDialog.getByRole("button", { name: "关闭" }).click();

  instanceNextCursor = "next-instance-page";
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  const instanceSelect = bindingDialog.getByRole("combobox", { name: "绑定企业" });
  const issueBinding = bindingDialog.getByRole("button", { name: "发起绑定" });
  await expect(instanceSelect).toHaveValue("");
  await expect(issueBinding).toBeDisabled();
  assert.equal(bindingIssues.length, 4);
  await bindingDialog.getByRole("button", { name: "关闭" }).click();

  instanceNextCursor = null;
  instanceChoices = [
    instance,
    { ...instance, instanceId: "21", corporationId: "another-corporation", corporationName: undefined },
  ];
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  await expect(instanceSelect).toHaveValue("");
  await expect(instanceSelect.getByRole("option", { name: "青禾科技" })).toHaveAttribute("value", "20");
  await expect(instanceSelect.getByRole("option", { name: "企业名称暂不可用" })).toHaveAttribute("value", "21");
  await expect(issueBinding).toBeDisabled();
  await instanceSelect.selectOption("21");
  await expect(issueBinding).toBeEnabled();
  assert.equal(bindingIssues.length, 4);
  await issueBinding.click();
  await expect.poll(() => bindingIssues.at(-1)).toEqual({ instanceId: "21" });
  await expect(bindingDialog.getByRole("alert")).toContainText("当前无法发起绑定");
  await expect(issueBinding).toBeEnabled();
  await bindingDialog.getByRole("button", { name: "关闭" }).click();
  instanceChoices = [instance];
  failureReason = "login_qr_unavailable";
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  await expect(bindingDialog).toContainText("正在准备登录二维码");
  await expect(bindingDialog).toContainText("100%");
  await expect(loginQr).toHaveCount(0);
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toContainText("未能取得有效的企业微信登录二维码");
  await expect(bindingDialog).toContainText("100%");
  await expect(bindingDialog).toContainText("重新启动企业微信");
  await expect(loginQr).toHaveCount(0);
  await bindingDialog.getByRole("button", { name: "关闭" }).click();

  const priorBindingIssues = bindingIssues.length;
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  await expect.poll(() => bindingIssues.length).toBe(priorBindingIssues + 1);
  const visibleTerminals = list;
  list = list.filter((item) => item.terminalId !== "101");
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toHaveCount(0);
  list = visibleTerminals;
  await page.clock.fastForward(3000);
  await expect(card("101")).toBeVisible();
  await expect(bindingDialog).toHaveCount(0);
  assert.equal(bindingIssues.length, priorBindingIssues + 1);
  const prepared = {
    ...binding,
    operationId: "122",
    expiresAt: await page.evaluate(() => new Date(Date.now() + 90_000).toISOString()),
  };
  let preparation = { stage: "checking_login" };
  const preparationRequests = [];
  const mainObserved = await page.evaluate(() => new Date().toISOString());
  list = list.map((item) => item.terminalId === "101"
    ? { ...item, wecomLogin: { state: "signed_in", observedAt: mainObserved } }
    : item);
  await page.clock.fastForward(3000);
  await expect(card("101")).toContainText("检测到企微主窗口");
  await expect(card("101").getByRole("button", { name: "绑定企微账号" })).toHaveCount(0);
  await expect(card("101")).toContainText("先退出企微");
  list = list.map((item) => item.terminalId === "101"
    ? { ...item, wecomLogin: { state: "unknown", observedAt: mainObserved } }
    : item);
  await page.clock.fastForward(3000);
  await page.route("**/api/mud/v1/terminals/101/binding-operations", (route) => {
    const body = route.request().postDataJSON();
    preparationRequests.push(body);
    return route.fulfill({ json: { ...prepared, preparation } });
  });
  await page.route("**/api/mud/v1/terminals/101/binding-operations/122", (route) =>
    route.fulfill({ json: { ...prepared, preparation } }),
  );
  await page.route("**/api/mud/v1/terminals/101/binding/exit-check", () => {
    throw new Error("The binding window must not request an exit confirmation");
  });
  await card("101").getByRole("button", { name: "绑定企微账号" }).click();
  await expect(bindingDialog).toContainText("正在检查企业微信登录状态");
  await expect(bindingDialog.getByRole("button", { name: "重新扫码" })).toHaveCount(0);
  preparation = { stage: "awaiting_exit", confirmationRequired: true };
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toContainText("尚未进入待扫码状态");
  assert.deepEqual(preparationRequests, [{ instanceId: "20" }]);
  preparation = { stage: "opening_configuration" };
  await page.clock.fastForward(3000);
  await expect(bindingDialog).toContainText("正在定位并核对绑定码输入框");
  await expect(bindingDialog).not.toContainText("已绑定企微账号");
  await bindingDialog.getByRole("button", { name: "关闭" }).click();
  await page.unroute("**/api/mud/v1/terminals/101/binding-operations");
  const versionDetails = card("103").getByRole("button", { name: "详情" });
  if (await versionDetails.getAttribute("aria-expanded") === "false") await versionDetails.click();
  await expect(card("103")).toContainText("最低 Celt 版本为 0.2.0");
  await expect(card("104").getByText("待确认", { exact: true })).toBeVisible();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const terminalPages = page.getByRole("navigation", { name: "列表分页" });
  await terminalPages.getByRole("button", { name: "下一页" }).click();
  await expect(card("101")).toBeVisible();
  await expect(card("102")).toHaveCount(0);
  await terminalPages.getByRole("button", { name: "返回首页" }).click();
  await expect(terminalPages.getByRole("button", { name: "下一页" })).toBeFocused();
  await expect(card("102")).toBeVisible();

  failed = true;
  await button("刷新终端").click();
  await expect(page.getByRole("alert")).toContainText("上次读取");
  await expect(card("101")).toBeVisible();
  await page.getByRole("link", { name: "空间概览", exact: true }).click();
  await expect(page.getByRole("heading", { name: "空间成员" })).toBeVisible();
  await expect(card("101")).toHaveCount(0);
  failed = false;
  await page.getByRole("link", { name: "终端", exact: true }).click();
  await expect(page.getByText(/查看受影响任务|同步固定任务配置|任务队列/)).toHaveCount(0);
  await checkTerminalAccess({ page, card, sample, setTerminals: (items) => { list = items; } });
  // TC-SAGE-006. The account route uses only its independently authorized view.
  let accountReads = 0;
  let accountRevoked = false;
  const boundTerminalName = `前台电脑-${"WindowsClient".repeat(4)}`;
  await page.route("**/api/mud/v1/accounts/125/readiness", (route) => {
    accountReads++;
    if (accountRevoked)
      return route.fulfill({ status: 404, json: {
        code: "NOT_FOUND", message: "不可访问", recovery: "核对权限", requestId: "account",
      } });
    return route.fulfill({ json: {
      accountId: "125",
      terminal: { name: boundTerminalName, connection: "online", lastSeenAt: null,
        runtime: { state: "passed", reason: null, observedAt: null } },
      login: { state: "signed_out", observedAt: null },
    } });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${origin}/workspaces/1/accounts/125/readiness`);
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const account = page.getByRole("region", { name: "账号状态" });
  await expect(page.getByRole("heading", { name: "企微账号 125" })).toBeFocused();
  await expect(account.getByText("已绑定终端", { exact: true })).toBeVisible();
  if (process.env.SAGE_SCREENSHOTS) await account.screenshot({ path: join(process.env.SAGE_SCREENSHOTS, "account-status.png") });
  await expect(account).toContainText(boundTerminalName);
  await expect(account).toContainText("当前账号未登录，暂不能发送");
  await expect(account.getByRole("region", { name: "下一步" })).toContainText("可刷新状态。如需重新绑定，请在「终端」解除绑定后发起绑定。");
  await expect(button("返回账号")).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= globalThis.innerWidth));
  await expect(account).not.toContainText("配置");
  await expect(account.getByRole("link", { name: /终端/ })).toHaveCount(0);
  accountRevoked = true;
  await button("刷新状态").click();
  await expect(account).toContainText("当前无法查看此账号");
  await expect(account).not.toContainText("前台电脑");
  await page.goto(`${origin}/workspaces/99/accounts/125/readiness`);
  await expect(account).toContainText("当前无法查看此账号");
  assert.equal(accountReads, 2);
  // TC-SAGE-009 — Account first-use, durable Account after unbinding and bound badge.
  let accountItems = [];
  await page.route("**/api/mud/v1/accounts", (route) =>
    route.fulfill({ json: { items: accountItems, nextCursor: null } }),
  );
  await page.goto(`${origin}/workspaces/1/accounts`);
  await expect(page.getByRole("heading", { name: "还没有工作账号" })).toBeVisible();
  await expect(page.getByRole("link", { name: "账号", exact: true })).toHaveAttribute("aria-current", "page");
  await button("选择终端").click();
  await expect(page.getByRole("heading", { name: "终端", exact: true })).toBeVisible();
  list = [
    { ...sample, binding: { state: "bound", channel: "wecom", accountId: "125" }},
    { ...sample, terminalId: "102", binding: { state: "bound", channel: "wecom", accountId: null }},
  ];
  await button("刷新终端").click();
  await expect(card("101").getByText("已绑定", { exact: true })).toBeVisible();
  await expect(card("101").getByRole("button", { name: "绑定企微账号" })).toHaveCount(0);
  await showDetails("102");
  await expect(card("102")).toContainText("已绑定，当前无权查看姓名");
  await checkTerminalBindingControls({ page, card, sample, instance, setTerminals: (items) => { list = items; } });
  await checkTerminalWecomExit({ page, card, sample, setTerminals: (items) => { list = items; } });
  accountItems = [
    { accountId: "125", channel: "wecom", terminal: { name: "前台电脑" }},
    { accountId: "126", channel: "wecom", terminal: null },
  ];
  await page.getByRole("link", { name: "账号", exact: true }).click();
  await expect(page.getByText("已绑定终端", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").getByText("未绑定终端", { exact: true })).toBeVisible();
  await expect(page.getByText("还没有工作账号")).toHaveCount(0);

  await page.route("**/api/mint/v1/execution-tasks",route=>route.fulfill({json:{items:[]}}));
  await page.getByRole("link",{name:"任务",exact:true}).click();
  await expect(page).toHaveURL(origin+"/workspaces/1/tasks");
  await expect(page.getByText(/历史记录|模板任务/)).toHaveCount(0);
  await expect(button("创建任务")).toBeVisible();
  assert.deepEqual(errors, []);
  console.log(
    `Chrome ${browser.version()} 终端页面、接入管理、执行观测、任务入口、企微账号页、企微退出确认、专属 ZIP、键盘与移动布局通过`,
  );
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(outDir, { recursive: true, force: true });
}
