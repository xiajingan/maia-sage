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
import { checkAffectedTasks } from "./check-affected-tasks.mjs";
import { checkTerminalAccess } from "./check-terminal-access.mjs";
import { checkTerminalBindingControls } from "./check-terminal-binding-controls.mjs";
import { checkTerminalWecomExit } from "./check-terminal-wecom-exit.mjs";
import { checkPluginInstallation } from "./check-terminal-plugin-installation.mjs";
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
    ].includes(path) || /^\/workspaces\/[1-9]\d*\/(?:fixed-tasks(?:\/[1-9]\d*)?|accounts(?:\/[1-9]\d*\/readiness)?)$/.test(path)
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
  const installationPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await checkPluginInstallation({ page: installationPage, origin, sample });
  } finally {
    await installationPage.close();
  }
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
  let accountAuthorizations = 0;
  let accountCompletions = 0;
  let accountBinds = 0;
  let reloginOutcome = 403;
  let boundAccount = false;
  let accountCompletionError;
  let releaseAccount;
  const accountReturned = new Promise((resolve) => { releaseAccount = resolve; });
  let reloginAuthorizationStart;
  let reloginAuthorization;
  await page.route(`${accountApi}/authorize`, async (route) => {
    assert.equal(route.request().headers().authorization, undefined);
    assert.deepEqual(route.request().postDataJSON(), {});
    accountAuthorizations++;
    await reloginAuthorizationStart;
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
  await page.route(`${accountApi}/profile`, route => route.fulfill({
    headers: reloginPending ? { "X-Maia-Workbench-Context": "form." + (Date.now()+30000) + "." + "d".repeat(64) } : {},
    json: {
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
      reloginPending = false;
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
  await expect(page.getByRole("heading", { name: "账号绑定", exact: true })).toBeVisible();
  await expect(page).toHaveTitle("账号绑定");
  await expect(bindingCode).toHaveAttribute("id", "binding-code");
  await expect(page.getByText("请在终端管理发起绑定，并提交绑定码。", { exact: true })).toBeVisible();
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 640 });
  const [submitBox, reauthorizeBox] = await Promise.all([
    button("提交").boundingBox(),
    button("重新认证").boundingBox(),
  ]);
  assert.ok(submitBox && reauthorizeBox);
  assert.equal(submitBox.y, reauthorizeBox.y, "绑定操作应在同一行");
  assert.ok(submitBox.x + submitBox.width <= reauthorizeBox.x && reauthorizeBox.x + reauthorizeBox.width <= 320);
  await page.setViewportSize(viewport);
  await expect(button("提交")).toBeEnabled();
  await expect(page.getByText("当前企微企业「江苏微盛武汉分公司」", { exact: true })).toBeVisible();
  await bindingCode.fill("5".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("alert")).toHaveText("企微认证已失效，请重新认证。");
  await expect(bindingCode).toHaveValue("");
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
  await page.getByRole("link", { name: "重新认证" }).click();
  await expect(bindingCode).toBeEnabled();
  assert.equal(accountBinds, 4);
  await bindingCode.fill("1".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("heading", { name: "已绑定", exact: true })).toBeVisible();
  await expect(page.getByText("synthetic-member", { exact: true })).toHaveCount(0);
  await expect(bindingCode).toHaveCount(0);
  assert.equal(accountBinds, 5);

  await expect(page.getByRole("link", { name: "查看当前任务" })).toHaveAttribute("href", "/account/exec/");
  await page.goto(`${origin}/account`);
  await expect.poll(() => accountAuthorizations).toBe(4);
  await expect(page.getByRole("heading", { name: "已绑定", exact: true })).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  await expect(page.getByText("离线", { exact: true })).toBeVisible();
  await expect(button("重新登录验证")).toHaveCount(0);
  reloginPending = true;
  await expect(button("重新登录验证")).toBeVisible({ timeout: 8000 });
  let releaseRelogin;
  reloginAuthorization = new Promise((resolve) => { releaseRelogin = resolve; });
  await button("重新登录验证").click();
  await expect.poll(() => accountCompletions).toBe(5);
  await expect(bindingCode).toHaveCount(0);
  releaseRelogin();
  await expect(page).toHaveTitle("账号绑定");
  await expect(bindingCode).toBeFocused();
  const formMarker = page.getByRole("group", { name: /^本轮页面 form\.[0-9]{13}\.d{64}$/ });
  await expect(formMarker).toBeVisible();
  await bindingCode.fill("6".repeat(32));
  await expect(formMarker).toHaveCount(0);
  let releaseReloginStart;
  reloginAuthorizationStart = new Promise((resolve) => { releaseReloginStart = resolve; });
  reloginAuthorization = new Promise((resolve) => { releaseRelogin = resolve; });
  await button("重新认证").click();
  await expect.poll(() => accountAuthorizations).toBe(6);
  await expect(page).toHaveTitle("企微账号");
  await expect(bindingCode).toHaveCount(0);
  releaseReloginStart();
  await expect.poll(() => accountCompletions).toBe(6);
  await expect(bindingCode).toHaveCount(0);
  assert.equal(accountBinds, 5);
  releaseRelogin();
  await expect(bindingCode).toBeFocused();
  await expect(bindingCode).toHaveValue("");
  await bindingCode.fill("6".repeat(32));
  await button("提交").click();
  await expect(page.getByRole("alert")).toContainText("扫码账号与终端原绑定账号不一致");
  await expect(page.getByRole("heading", { name: "身份错误" })).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  await button("重新认证").click();
  await expect(bindingCode).toBeFocused();
  await expect(bindingCode).toHaveValue("");

  reloginOutcome = 503;
  await bindingCode.fill("6".repeat(32));
  await button("提交").click();
  await expect(page.getByText("本轮重新登录结果待核实，请在 Sage 查看进度。", { exact: true })).toBeVisible();
  await expect(page.getByText("企微重新登录已核验。", { exact: true })).toHaveCount(0);
  await expect(button("重新登录验证")).toBeFocused();

  reloginOutcome = 200;
  await button("重新登录验证").click();
  await bindingCode.fill("6".repeat(32));
  await button("提交").click();
  await expect(page).toHaveTitle("企微账号");
  const lastSubmission = page.getByText("上次提交已通过核验，当前账号状态请在 Sage 查看。", { exact: true });
  await expect(lastSubmission).toBeVisible();
  await expect(button("重新登录验证")).toHaveCount(0);
  reloginPending = true;
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await expect(lastSubmission).toHaveCount(0, { timeout: 1000 });
  await expect(button("重新登录验证")).toBeVisible({ timeout: 1500 });
  reloginPending = false;
  await page.evaluate(() => globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange")));
  await expect(button("重新登录验证")).toHaveCount(0, { timeout: 1500 });
  await expect(bindingCode).toHaveCount(0);

  await page.goto(`${origin}/account?state=${providerState}&error=access_denied`);
  await expect(page).toHaveURL(`${origin}/account`);
  await expect(page.getByRole("alert")).toContainText("未能核验当前企微身份");
  await expect(button("重新认证")).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  assert.equal(accountAuthorizations, 8);
  assert.equal(accountCompletions, 8);

  reloginPending = true;
  await page.goto(`${origin}/account`);
  await expect(button("重新登录验证")).toBeVisible();
  const viewMarker = page.getByRole("group", { name: /^应用视图 [0-9a-f]{16}$/ });
  await expect(viewMarker).toHaveCount(1);
  const previousView = await viewMarker.getAttribute("aria-label");
  await page.reload();
  await expect(button("重新登录验证")).toBeVisible();
  await expect(viewMarker).toHaveCount(1);
  assert.notEqual(await viewMarker.getAttribute("aria-label"), previousView);
  const submittedBeforeRefresh = accountBinds;
  reloginAuthorization = new Promise((resolve) => { releaseRelogin = resolve; });
  await button("重新登录验证").click();
  await expect.poll(() => accountCompletions).toBe(11);
  reloginPending = false;
  releaseRelogin();
  await expect(page.getByText("当前没有待核验的请求，请在 Sage 查看进度。", { exact: true })).toBeVisible();
  await expect(bindingCode).toHaveCount(0);
  assert.equal(accountBinds, submittedBeforeRefresh);

  reloginPending = true;
  await page.goto(`${origin}/account`);
  await expect(button("重新登录验证")).toBeVisible();
  accountCompletionError = 403;
  await button("重新登录验证").click();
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

  // TC-SAGE-002: workbench identity verification and name rendering fail independently.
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
  await expect(page.getByRole("link", { name: "查看当前任务" })).toBeEnabled();
  await expect(page.getByText("正在核对姓名…", { exact: true })).toBeVisible();
  releaseName();
  await expect(page.getByText("企微 JSSDK 应用配置核验失败", { exact: true })).toBeVisible();
  rejectNameAgentConfig = false;
  await page.goto(`${origin}/account`);
  await expect(page.getByText("林禾", { exact: true })).toBeVisible();
  await page.unroute(`${accountApi}/profile`);
  await page.route(`${accountApi}/profile`, route => route.fulfill({ json: {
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
  await expect(page.getByRole("link", { name: "查看当前任务" })).toBeVisible();
  await expect(page.getByRole("region", { name: "当前任务" })).toHaveCount(0);
  await expect(page.getByText("企鹅", { exact: true })).toHaveCount(0);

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
  assert.deepEqual(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
    [0, 0],
  );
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
  await checkAffectedTasks({
    page,
    origin,
    card,
    recoverTerminal: (recoveredAt) => {
      list = list.map((item) =>
        item.terminalId === "102"
          ? {
              ...sample,
              terminalId: item.terminalId,
              readiness: {
                ...readiness,
                runtime: { ...readiness.runtime, observedAt: recoveredAt },
              },
            }
          : item,
      );
    },
  });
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

  // The independent task workspace can queue against an offline terminal and retry the original request.
  const endpoint = "**/api/mint/v1/fixed-tasks";
  const taskPath = `${origin}/workspaces/1/fixed-tasks`;
  const sent = [];
  const testLabel = "给企鹅发送固定测试消息";
  let published = false;
  let waitingReason = "terminal_offline";
  let failActionPage = true;
  await page.route(endpoint + "/options{,?*}", (route) => {
    const params = new URL(route.request().url()).searchParams;
    assert.equal(params.get("fixedDefinitions"), "true");
    const cursor = params.get("actionCursor");
    if (cursor === "900" && failActionPage) {
      failActionPage = false;
      return route.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
    }
    return route.fulfill({ json: {
      accounts: [{ accountId: "125", label: "彦祖" }],
      types: [{ type: "fixed_test_send", label: "固定测试发送", recipient: "企鹅", text: "maia 任务实测" }],
      ...(cursor === "900" ? {
        actions: [{ id: "801", version: 2, name: "已发布的校验发送",
          inputs: {
            recipientName: { type: "string", required: true, label: "联系人名称" },
            text: { type: "string", required: true, label: "消息文本" },
          } }],
      } : { actions: [], nextActionCursor: "900" }),
    } });
  });
  await page.route(endpoint + "/publish", (route) => {
    assert.equal(route.request().headers().authorization, "Bearer browser-fixture");
    sent.push(route.request().postDataJSON());
    if (sent.length === 1 || sent.length === 3) return route.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
    if (sent.length === 5) {
      return route.fulfill({ status: 409, json: {
        code: "INCOMPATIBLE", requestId: "plugin-missing", message: "合成拒绝", recovery: "核对终端版本",
      } });
    }
    published = true;
    return route.fulfill({ json: { taskId: "501", todoId: "601" } });
  });
  await page.route(endpoint + "{,?*}", (route) => route.fulfill({ json: {
    totalCount: published ? 1 : 0, needsAttentionCount: 0,
    items: published ? [{
      taskId: "501", name: testLabel, type: "fixed_test_send", accountId: "125",
      status: "queued", waitingReason,
      createdAt: "2026-12-05T08:00:00.000Z", expiresAt: "2026-12-05T08:15:00.000Z",
    }] : [],
  } }));
  const tasksTab = page.getByRole("link", { name: "任务", exact: true });
  await tasksTab.click();
  await expect(page).toHaveURL(taskPath);
  await expect(tasksTab).toHaveAttribute("aria-current", "page");
  await button("发布任务").click();
  const accounts = page.getByRole("group", { name: "执行账号" });
  await expect(accounts.getByRole("radio")).toBeChecked();
  await expect(accounts).toContainText("彦祖");
  await expect(page.getByRole("combobox", { name: "任务类型" })).toHaveValue("fixed_test_send");
  const preview = page.getByText(/^maia 任务实测 #[A-F0-9]{6}$/);
  await expect(preview).toBeVisible();
  const firstPreview = (await preview.textContent()).trim();
  await button("立即执行").click();
  await expect(page.getByText("暂未确认发布结果，可继续提交同一请求。")).toBeVisible();
  await page.reload();
  await button("发布任务").click();
  await expect(preview).toHaveText(firstPreview);
  await button("继续提交原请求").click();
  await expect(page.getByText("任务已发布。", { exact: true })).toBeVisible();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], { accountId: "125", type: "fixed_test_send", requestId: sent[1].requestId });
  assert.equal(firstPreview, `maia 任务实测 #${sent[0].requestId.slice(-6).toUpperCase()}`);

  await button("发布任务").click();
  await button("加载更多已发布动作").click();
  await expect(page.getByText("暂时无法读取后续动作，可以重试。")).toBeVisible();
  await button("加载更多已发布动作").click();
  await page.getByRole("combobox", { name: "任务类型" }).selectOption("action:801:2");
  await expect(button("加载更多已发布动作")).toHaveCount(0);
  await expect(button("立即执行")).toBeDisabled();
  await page.getByLabel("联系人名称").fill("企鹅");
  await page.getByLabel("消息文本", { exact: true }).fill("由动作输入提供的合成文本");
  await button("立即执行").click();
  await expect(page.getByText("暂未确认发布结果，可继续提交同一请求。")).toBeVisible();
  assert.equal(await page.evaluate(() => Object.values(sessionStorage).some(value => value.includes("由动作输入提供的合成文本"))), false);
  await page.reload();
  await button("发布任务").click();
  await expect(page.getByText("请加载更多动作以找回原版本。")).toBeVisible();
  await button("加载更多已发布动作").click();
  await expect(page.getByRole("combobox", { name: "任务类型" })).toHaveValue("action:801:2");
  await expect(button("继续提交原请求")).toBeDisabled();
  await page.getByLabel("联系人名称").fill("企鹅");
  await page.getByLabel("消息文本", { exact: true }).fill("由动作输入提供的合成文本");
  await button("继续提交原请求").click();
  await expect(page.getByText("任务已发布。", { exact: true })).toBeVisible();
  assert.deepEqual(sent[2], sent[3]);
  assert.deepEqual(sent[3].action, { id: "801", version: 2 });
  assert.deepEqual(sent[3].inputs, { recipientName: "企鹅", text: "由动作输入提供的合成文本" });
  await button("发布任务").click();
  await button("加载更多已发布动作").click();
  const typePicker = page.getByRole("combobox", { name: "任务类型" });
  await typePicker.selectOption("action:801:2");
  await page.getByLabel("联系人名称").fill("企鹅");
  const input = page.getByLabel("消息文本");
  await input.fill("首行\n 第二行 ");
  await expect(input).toHaveValue("首行\n 第二行 ");
  await input.fill("用于核对资格的合成文本");
  await button("立即执行").click();
  await expect(page.getByText("当前终端缺少此动作所需的 Plugin 版本。", { exact: false })).toBeVisible();
  await expect(typePicker).toBeEnabled();
  await expect(page.getByLabel("消息文本")).toHaveValue("用于核对资格的合成文本");
  await expect(button("继续提交原请求")).toHaveCount(0);
  await button("关闭发布表单").click();
  await expect(page.getByRole("table", { name: "任务" })).toContainText("等待终端上线");
  await expect(page.getByRole("table", { name: "任务" })).toContainText("截止");
  await expect(page.getByRole("table", { name: "任务" }).getByRole("columnheader")).toHaveText(["任务名称", "执行目标", "任务状态", "发布时间"]);
  await page.setViewportSize({ width: 375, height: 812 });
  for (const size of ["24px", "32px"]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
    const name = page.getByRole("link", { name: testLabel });
    await expect(name).toBeVisible();
    const widths = await name.evaluate(link => ({
      name: link.closest("th").getBoundingClientRect().width, table: link.closest("table").getBoundingClientRect().width,
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    assert(widths.name >= widths.table * 0.65 && !widths.overflow, JSON.stringify(widths));
  }
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  waitingReason = "retry_wait";
  await expect(page.getByRole("table", { name: "任务" })).toContainText("准备执行时中断，等待自动重试", { timeout: 6500 });
  await page.route(endpoint + "/501{,?*}", (route) => {
    assert.equal(new URL(route.request().url()).searchParams.get("includePublishedAction"), "true");
    return route.fulfill({ json: {
      taskId: "501", status: "queued", todo: { todoId: "601", status: "queued", reason: "retry_wait" },
      execution: { executionId: "701", status: "failed", startedAt: null },
      publishedAction: { id: "801", version: 2 },
    } });
  });
  await page.getByRole("link", { name: testLabel }).click();
  await expect(page).toHaveURL(`${taskPath}/501`);
  await expect(page.getByText("准备执行时中断，等待自动重试")).toBeVisible();
  await expect(page.getByRole("heading", { name: "上一次执行 701" })).toBeVisible();
  await expect(page.getByText("Action 801 · v2", { exact: true })).toBeVisible();
  await expect(page.getByText("发送状态", { exact: true })).toHaveCount(0);
  let detailReads = 0;
  await page.route(endpoint + "/501{,?*}", (route) => {
    detailReads++;
    return route.fulfill({ json: {
      taskId: "501", status: "needs_attention", todo: { todoId: "601", status: "outcome_unknown", reason: "device_unknown" },
      execution: { executionId: "701", status: "outcome_unknown", startedAt: null },
    } });
  });
  const detail = page.getByRole("region", { name: "任务状态" });
  for (let attempt = 1; attempt <= 2; attempt++) {
    await button("刷新任务详情").click();
    await expect.poll(() => detailReads).toBe(attempt);
    await expect(page.getByRole("heading", { name: testLabel, exact: true })).toBeVisible();
    await expect(detail.getByRole("region", { name: "执行记录" })).toContainText("结果未知");
    await expect(detail).toContainText("可刷新任务详情，核对同一任务的执行结果。");
    await expect(detail.getByText("已完成", { exact: true })).toHaveCount(0);
  }
  await expect(button("按原版本重试")).toHaveCount(0);
  const sendResult = detail.getByRole("region", { name: "任务结果" });
  const checkSend = async (status, actionStatus, steps, expected, id = "1") => {
    const response = {
      taskId: "501", publishedAction: { id, version: 11 },
      status: status === "outcome_unknown" ? "needs_attention" : status,
      todo: { todoId: "601", status, reason: status === "outcome_unknown" ? "device_unknown" : null },
      execution: { executionId: "701", status, startedAt: "2026-12-05T08:01:00.000Z", actionStatus, steps },
    };
    await page.route(endpoint + "/501{,?*}", route => route.fulfill({ json: response }), { times: 1 });
    await button("刷新任务详情").click();
    await expect(sendResult).toContainText(expected);
  };
  const failedCheck = stepId => ({
    stepId, path: ["submit:3"], iteration: 0, durationMs: 16, status: "failed",
    reason: "CONDITION_FAILED", conditionMet: false, failFast: true,
  });
  await checkSend("failed", "failed", [failedCheck("draft_matches")], "未能确认草稿与任务正文一致");
  await expect(sendResult).toContainText("本次动作未提交消息");
  await checkSend("outcome_unknown", "unknown", [failedCheck("before_ready")], "请勿重复发送");
  await expect(sendResult).not.toContainText("未提交");
  await expect(button("按原版本重试")).toHaveCount(0);
  await checkSend("succeeded", "succeeded", [], "已确认消息发送成功");
  await expect(sendResult).toContainText("已发出");
  for (const [sendStatus, label, execution] of [
    ["unknown", "未知", null],
    ["not_sent", "未发出", {executionId: "701", status: "failed", actionStatus: "failed", startedAt: null}],
    ["sent", "已发出", {executionId: "701", status: "succeeded", actionStatus: "succeeded", startedAt: null}],
  ]) {
    await page.route(endpoint + "/501{,?*}", route => route.fulfill({ json: {
      taskId: "501", status: "succeeded",
      publishedAction: { id: "1", version: 15 }, canRetry: true,
      todo: { todoId: "601", status: "succeeded", reason: null }, execution, sendStatus,
    } }), { times: 1 });
    await button("刷新任务详情").click();
    await expect(sendResult).toContainText("待办已完成");
    await expect(sendResult.getByText("发送状态", { exact: true })).toBeVisible();
    await expect(sendResult.getByText(label, { exact: true })).toBeVisible();
    if (sendStatus !== "sent") await expect(sendResult).not.toContainText("发送成功");
    if (sendStatus === "unknown") {
      await expect(sendResult).toContainText("请勿重复发送");
      await expect(detail).toContainText("暂无执行记录");
    }
    if (sendStatus === "not_sent")
      await expect(detail.getByRole("region", { name: "执行记录" })).toContainText("失败");
    await expect(button("按原版本重试")).toHaveCount(0);
  }
  let retried = false;
  await page.route(endpoint + "/501{,?*}", route => route.fulfill({ json: {
    taskId:"501",status:retried?"queued":"failed",canRetry:!retried,
    todo:{todoId:"601",status:retried?"queued":"failed",reason:null},
    execution:retried?null:{executionId:"701",status:"failed",startedAt:"2026-12-05T08:01:00.000Z",
      actionStatus:"failed",steps:[
        {stepId:"locate",iteration:0,durationMs:7,status:"failed",attemptCount:2,detailsExpired:true},
        {stepId:"click",iteration:0,durationMs:3,status:"failed",attemptCount:1,
          attemptDetails:[{attemptNo:1,startOffsetMs:0,endOffsetMs:3,outcome:"failed",reason:"NOT_FOUND"}]}
      ]}
  } }));
  await page.route(endpoint+"/retry",route=>{
    assert.deepEqual(route.request().postDataJSON(),{taskId:"501",executionId:"701"});
    assert.equal(retried,false);
    retried=true;
    return route.fulfill({json:{taskId:"501",todoId:"601"}});
  });
  await button("刷新任务详情").click();
  await expect(detail).toContainText("尝试 2 次");
  await expect(detail).toContainText("逐次明细已到期");
  await page.getByText("查看逐次明细").click();
  await expect(detail).toContainText("第 1 次 · 失败 · 3 毫秒");
  await button("按原版本重试").click();
  await button("取消").click();
  assert.equal(retried,false);
  await button("按原版本重试").click();
  await button("确认重试").click();
  await expect.poll(()=>retried).toBe(true);
  await expect(button("按原版本重试")).toHaveCount(0);
  await button("返回任务列表").click();
  await expect(page).toHaveURL(taskPath);
  // Third-page item is discoverable from page one. Search and counts come from the same authorized collection.
  const collection = Array.from({ length: 45 }, (_, i) => ({
    taskId: String(501 + i), accountId: i === 43 ? "222" : "125", type: "fixed_test_send",
    name: i === 43 ? "独立核验任务" : "批次任务 " + i, status: i === 43 ? "needs_attention" : "succeeded",
    createdAt: "2026-12-05T08:00:00.000Z", expiresAt: "2026-12-05T08:15:00.000Z",
  }));
  const taskQueryReads = [];
  let releaseOld;
  const stale = new Promise(resolve => { releaseOld = resolve; });
  await page.route(endpoint + "{,?*}", async route => {
    const params = new URL(route.request().url()).searchParams;
    assert.equal(params.get("includeCounts"), "true");
    const q = params.get("q") ?? "";
    const accountId = params.get("accountId");
    const state = params.get("status");
    const cursor = Number(params.get("cursor") ?? 0);
    taskQueryReads.push({ q, state, cursor, accountId });
    if (q === "旧查询") await stale;
    const searched = collection.filter(item => (!accountId || item.accountId === accountId)
      && (item.name.includes(q) || item.accountId === q));
    const matching = searched.filter(item => !state || item.status === state);
    return route.fulfill({ json: {
      items: matching.slice(cursor, cursor + 20), totalCount: matching.length,
      needsAttentionCount: searched.filter(item => item.status === "needs_attention").length,
      ...(matching.length > cursor + 20 && { nextCursor: String(cursor + 20) }),
    } });
  });
  await page.route(endpoint + "/544{,?*}", route => route.fulfill({ json: {
    taskId: "544", status: "needs_attention", todo: { todoId: "610", status: "outcome_unknown", reason: "session_lost" },
    execution: { executionId: "710", status: "outcome_unknown", startedAt: null },
  } }));
  await button("刷新任务").click();
  const toolbar = page.getByRole("group", { name: "任务搜索与筛选" });
  const query = toolbar.getByRole("searchbox", { name: "搜索任务名称或完整执行账号 ID" });
  const accountSearch = toolbar.getByRole("searchbox", { name: "按完整执行账号 ID 筛选" });
  const priority = toolbar.getByRole("button", { name: /^需要处理/ });
  const thirdPageTask = page.getByRole("link", { name: "独立核验任务" });
  await expect(toolbar).toContainText("45 项任务");
  await expect(thirdPageTask).toHaveCount(0);
  await priority.click();
  await expect(thirdPageTask).toBeVisible();
  assert.equal(taskQueryReads.at(-1).cursor, 0);
  await toolbar.getByRole("combobox").selectOption("succeeded");
  await expect(toolbar).toContainText("44 项任务");
  await expect(priority).toHaveText(/需要处理\s*1/);
  await query.fill("222");
  await expect(toolbar).toContainText("0 项任务");
  await expect(priority).toHaveText(/需要处理\s*1/);
  await priority.click();
  await accountSearch.fill("abc");
  await expect(accountSearch).toHaveAttribute("aria-invalid", "true");
  await accountSearch.fill("125");
  await expect(toolbar).toContainText("0 项任务");
  await accountSearch.fill("222");
  await expect(thirdPageTask).toBeVisible();
  assert.equal(taskQueryReads.at(-1).accountId, "222");
  await thirdPageTask.click();
  await expect(page.getByRole("heading", { name: "独立核验任务" })).toBeFocused();
  await expect(page.getByRole("region", { name: "任务结果" })).toContainText("结果未知");
  await expect(page.getByRole("region", { name: "任务结果" })).not.toContainText("手动发送");
  await button("返回任务列表").click();
  await expect(query).toHaveValue("222");
  await expect(accountSearch).toHaveValue("222");
  await expect(priority).toHaveAttribute("aria-pressed", "true");
  await expect(thirdPageTask).toBeFocused();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(thirdPageTask).toBeVisible();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await query.fill("旧查询");
  await expect.poll(() => taskQueryReads.at(-1).q).toBe("旧查询");
  await query.fill("独立核验");
  await expect(thirdPageTask).toBeVisible();
  releaseOld();
  await expect(thirdPageTask).toBeVisible();
  await query.fill("没有此任务");
  await expect(toolbar).toContainText("0 项任务");
  await expect(priority).toHaveText(/需要处理\s*0/);
  await expect(page.getByText("没有匹配的任务。可修改搜索词或切换状态。")).toBeVisible();

  // 上游任务只读。排队、普通失败和未知结果均不代表可以手动重发。
  const manualNotice = "未自动完成，请本人核对会话和发送记录后在企微手动发送。";
  const upstream = {
    taskId: "901", name: "企微单聊", type: "send_message", accountId: "125",
    createdAt: "2026-12-05T08:00:00.000Z", expiresAt: "2026-12-05T08:15:00.000Z",
  };
  let manual = false;
  await page.route(endpoint + "{,?*}", route => route.fulfill({ json: {
    totalCount: 2, needsAttentionCount: 0, items: [
      { ...upstream, ...(manual ? { status: "failed", manualSendRequired: true }
        : { status: "queued", waitingReason: "terminal_offline" }) },
      { ...upstream, taskId: "902", name: "普通失败", status: "failed" },
    ],
  } }));
  await page.route(endpoint + "/901{,?*}", route => route.fulfill({ json: manual ? {
    taskId: "901", status: "failed", manualSendRequired: true,
    todo: { todoId: "801", status: "failed", reason: null },
    execution: { executionId: "903", status: "failed", startedAt: null },
  } : {
    taskId: "901", status: "queued", todo: { todoId: "801", status: "queued", reason: null }, execution: null,
  } }));
  await page.goto(taskPath);
  const messages = page.getByRole("table", { name: "任务" });
  await expect(messages).toContainText("等待终端上线");
  await expect(messages).not.toContainText("手动发送");
  await page.getByRole("link", { name: "企微单聊" }).click();
  const result = page.getByRole("region", { name: "任务结果" });
  await expect(result).toContainText("排队中");
  await expect(result).not.toContainText("手动发送");
  manual = true;
  await button("刷新任务详情").click();
  await expect(result).toContainText(manualNotice);
  await expect(result).not.toContainText("已完成");
  await expect(button("按原版本重试")).toHaveCount(0);
  await button("返回任务列表").click();
  await expect(messages.getByRole("row", { name: /企微单聊/ })).toContainText(manualNotice);
  await expect(messages.getByRole("row", { name: /普通失败/ })).not.toContainText("手动发送");
  await expect(messages).not.toContainText("已完成");
  await button("发布任务").click();
  await expect(page.getByRole("combobox", { name: "任务类型" })).toHaveValue("fixed_test_send");
  await expect(page.getByRole("button", { name: "搜索收件人" })).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log(
    `Chrome ${browser.version()} 终端页面、接入管理、执行观测、受影响任务、企微账号页、企微退出确认、专属 ZIP、键盘与移动布局通过`,
  );
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(outDir, { recursive: true, force: true });
}
