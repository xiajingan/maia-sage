// TC-SAGE-004. Real main + oidc-client-ts + JWS in isolated HTTPS Chrome; all identity/API/SDK facts synthetic.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:https";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
const temp = await mkdtemp(join(tmpdir(), "sage-name-recovery-"));
let server, browser;
let silent = "unavailable", attempts = 0;
try {
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      join(temp, "key"),
      "-out",
      join(temp, "cert"),
      "-subj",
      "/CN=localhost",
      "-days",
      "1",
    ],
    { stdio: "ignore" },
  );
  await build({ build: { outDir: join(temp, "dist"), emptyOutDir: true } });
  server = createServer(
    {
      key: await readFile(join(temp, "key")),
      cert: await readFile(join(temp, "cert")),
    },
    async (req, res) => {
      const url = new URL(req.url, "https://localhost");
      const path = url.pathname;
      res.setHeader("Cache-Control", "no-store");
      if (path === "/api/mud/auth/auth") {
        attempts++;
        assert.equal(req.headers.cookie, "mud_session=synthetic");
        assert.equal(req.headers.authorization, undefined);
        assert.equal(url.searchParams.get("prompt"), "none");
        assert.equal(url.searchParams.get("code_challenge_method"), "S256");
        if (silent === "unavailable") {
          res.writeHead(503);
        } else {
          const response = silent === "login" ? "error=login_required" : "code=synthetic";
          res.writeHead(302, { Location: "/auth/callback?" + response + "&state=" + url.searchParams.get("state") });
        }
        return res.end();
      }
      if (path === "/auth/callback") assert.equal(req.headers.cookie, undefined);
      const asset = path.startsWith("/assets/") ? path : "/index.html";
      res.setHeader(
        "Content-Type",
        asset.endsWith(".js")
          ? "text/javascript; charset=utf-8"
          : asset.endsWith(".css")
            ? "text/css"
            : "text/html; charset=utf-8",
      );
      res.end(await readFile(join(temp, "dist", asset)));
    },
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `https://localhost:${server.address().port}`,
    issuer = origin + "/api/mud/auth",
    contactPath = "/workspaces/1/channel-app-instances/20/contacts";
  const keys = await generateKeyPair("RS256"),
    jwk = await exportJWK(keys.publicKey);
  browser = await chromium.launch({
    executablePath:
      process.env.SAGE_CHROME ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.addCookies([{ name: "mud_session", value: "synthetic", domain: "localhost",
    path: "/api/mud/auth", secure: true, httpOnly: true, sameSite: "Lax" }]);
  let authorization,
    mode = "success",
    configReads = 0,
    claims = 0,
    exchanges = 0,
    accountLists = 0,
    accountConfigs = 0,
    accountPreparations = 0;
  const errors = [];
  const pendingPosts = [];
  const taskPosts = [];
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.hostname === "res.wx.qq.com")
      return route.fulfill({
        contentType: "text/javascript",
        body: "window.syntheticStages=[];window.wx={config(){window.syntheticStages.push('config')},ready(cb){cb()},error(){},agentConfig(c){window.syntheticStages.push('agentConfig');c.success()}}",
      });
    if (url.hostname === "open.work.weixin.qq.com")
      return route.fulfill({
        contentType: "text/javascript",
        body: "if(!window.WeixinSandBox)window.WWOpenData={checkSession(c){window.syntheticStages.push('checkSession');c.success()},bind(){window.syntheticStages.push('bind')},on(){},off(){}}",
      });
    assert.equal(
      url.origin,
      origin,
      "No external identity/provider request allowed",
    );
    const path = url.pathname;
    if (path === "/runtime-config.json")
      return route.fulfill({
        json: {
          issuer,
          clientId: "sage",
          redirectUri: origin + "/auth/callback",
          apiBaseUrl: origin,
          version: "synthetic",
          wecomNamesEnabled: mode !== "create-task",
        },
      });
    if (!path.startsWith("/api/")) return route.continue();
    if (path.endsWith("/.well-known/openid-configuration"))
      return route.fulfill({
        json: {
          issuer,
          authorization_endpoint: issuer + "/auth",
          token_endpoint: issuer + "/token",
          jwks_uri: issuer + "/jwks",
        },
      });
    if (path === "/api/mud/auth/auth") {
      authorization = url;
      if (!request.isNavigationRequest()) return route.continue();
      return route.fulfill({
        contentType: "text/html",
        body: "<p>Synthetic issuer: no credential entry.</p>",
      });
    }
    if (path.endsWith("/jwks"))
      return route.fulfill({
        json: { keys: [{ ...jwk, alg: "RS256", kid: "synthetic" }] },
      });
    if (path.endsWith("/token")) {
      exchanges++;
      const input = new globalThis.URLSearchParams(request.postData());
      assert.equal(input.get("grant_type"), "authorization_code");
      assert.equal(
        createHash("sha256")
          .update(input.get("code_verifier"))
          .digest("base64url"),
        authorization.searchParams.get("code_challenge"),
      );
      const id = await new SignJWT({
        sub: "2",
        sid:
          mode === "sid-rejected"
            ? "synthetic-new-sid"
            : "synthetic-original-sid",
        nonce: authorization.searchParams.get("nonce"),
      })
        .setProtectedHeader({ alg: "RS256", kid: "synthetic" })
        .setIssuer(issuer)
        .setAudience("sage")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(keys.privateKey);
      return route.fulfill({
        json: {
          access_token: "synthetic-bearer",
          id_token: id,
          token_type: "Bearer",
          expires_in:
            (mode === "pending-create" && pendingPosts.length === 0) || mode === "login-expired"
              ? 7 : mode === "create-task" && silent === "unavailable" ? 8 : 300,
        },
      });
    }
    assert.equal(request.headers().authorization, "Bearer synthetic-bearer");
    if (mode === "create-task") {
      if (path.endsWith("/automation-assets"))
        return route.fulfill({ json: { items: [{
          id: "21", name: "客户单聊文本", kind: "template", published: true,
          editRevision: 1, hasDraft: false, canManage: true, system: false,
          ownerUserId: "2", sharedUserIds: [], delivery: "ready", modifiedAt: "2026-12-23T02:00:00.000Z",
          definition: {
            name: "客户单聊文本", environment: "wecom", mainAction: { id: "14" },
            components: [{ id: "target", type: "contact", label: "打开会话" }, { id: "body", type: "text", label: "填入草稿" }],
          },
        }] } });
      if (path.endsWith("/execution-tasks/options"))
        return route.fulfill({ json: { accounts: [{ accountId: "125", label: "设备", hasTerminal: true }] } });
      if (path.endsWith("/execution-tasks/recipients"))
        return route.fulfill({ json: { items: [{ targetId: "126", label: "目标甲" }] } });
      if (path.endsWith("/execution-tasks") && request.method() === "POST") {
        taskPosts.push(request.postDataJSON());
        return route.fulfill({ status: 422, json: {} });
      }
    }
    if (path.endsWith("/session"))
      return route.fulfill({
        json: {
          rootWorkspace: { id: "1", name: "合成个人空间" },
          user: { id: "2", loginName: "synthetic" },
          membership: { role: "manager" },
          accessContextVersion: "1",
        },
      });
    if (path.endsWith("/members"))
      return route.fulfill({ json: { items: [], nextCursor: null } });
    if (path === "/api/mud/v1/accounts") {
      if (mode === "account-login-warmup") accountLists++;
      return route.fulfill({ json: { items: mode === "account-login-warmup" ? [{
        accountId: "125", channel: "wecom", terminal: { name: "合成终端" },
      }] : [], nextCursor: null } });
    }
    if (path === "/api/mud/v1/work-account-name-config" && mode === "account-login-warmup") {
      assert.deepEqual(request.postDataJSON(), { pageKey: "accounts", accountIds: ["125"] });
      if (request.headers()["x-maia-name-preparation"] === "1") {
        accountPreparations++;
        return route.fulfill({ status: 204 });
      }
      accountConfigs++;
      return route.fulfill({ json: {
        pageKey: "accounts", pageUrl: origin + "/workspaces/1/accounts",
        source: "installation_binding", environment: "web", instanceId: "20", scopeVersion: "1",
        corpId: "synthetic-corp", agentId: "100", nonceStr: "1".repeat(32),
        timestamp: Math.floor(Date.now() / 1000), corpSignature: "a".repeat(40),
        agentSignature: "b".repeat(40), expiresAt: Date.now() + 60000,
        nextCursor: null, references: [{ accountId: "125", userId: "synthetic-userid", type: "userName" }],
      } });
    }
    if (path === "/api/mud/v1/workspaces/1/channel-app-instances/20") {
      assert.equal(request.method(), "GET");
      return route.fulfill({ status: 404 });
    }
    if (path.endsWith("/contacts"))
      return route.fulfill({
        json: {
          accessState: "active",
          safeReason: null,
          lastTrustedAt: 1800000000000,
          sync: null,
          items: [
            {
              id: "30",
              sourceNamespace: "wecom.open_userid",
              sourceId: "synthetic",
              position: null,
              positionAvailability: "not_authorized",
              avatarUrl: null,
              avatarAvailability: "not_returned",
              lastTrustedAt: 1800000000000,
              state: "active",
              safeReason: null,
            },
          ],
          nextCursor: null,
          scopeVersion: "1",
        },
      });
    if (
      path.endsWith("/name-context-operations") &&
      mode === "pending-create"
    ) {
      pendingPosts.push(request.postDataJSON());
      if (pendingPosts.length === 1)
        return route.fulfill({
          status: 503,
          json: {
            code: "RESULT_UNKNOWN",
            message: "合成未知结果",
            requestId: "synthetic",
          },
        });
      return route.fulfill({
        json: {
          operationId: "50",
          instanceId: "20",
          rowVersion: "1",
          phase: "awaiting_verification",
          safeReason: null,
          nextAction: "wait",
          authorizationUrl: null,
          environment: "web",
          expiresAt: Date.now() + 240000,
        },
      });
    }
    if (path.endsWith("/name-context-operations/50")) {
      claims++;
      if (mode === "sid-rejected")
        return route.fulfill({
          status: 403,
          json: {
            code: "FORBIDDEN",
            message: "合成原会话拒绝",
            requestId: "synthetic",
            recovery: "请核对原会话",
          },
        });
      return route.fulfill({
        json: {
          operationId: "50",
          instanceId: "20",
          rowVersion: "2",
          phase: "completed",
          safeReason: null,
          nextAction: "use_component",
          authorizationUrl: null,
          environment: "member",
          expiresAt: Date.now() + 300000,
        },
      });
    }
    if (path.endsWith("/name-component-config")) {
      configReads++;
      assert.deepEqual(request.postDataJSON(), {
        operationId: "50",
        pageKey: "instance_contacts",
        limit: 20,
      });
      return route.fulfill({
        json: {
          operationId: "50",
          instanceId: "20",
          pageKey: "instance_contacts",
          pageUrl: origin + contactPath,
          environment: "member",
          scopeVersion: "1",
          expiresAt: Date.now() + 60000,
          corpId: "synthetic-corp",
          agentId: "100",
          nonceStr: "synthetic",
          timestamp: Math.floor(Date.now() / 1000),
          corpSignature: "a".repeat(40),
          agentSignature: "b".repeat(40),
          nextCursor: null,
          references: [
            { contactId: "30", userId: "synthetic-userid", type: "userName" },
          ],
        },
      });
    }
    throw Error(
      "Unexpected request: cannot create new name context during recovery",
    );
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", () => errors.push("pageerror"));
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      !msg.text().startsWith("Failed to load resource:")
    )
      errors.push("console-error");
  });
  await page.goto(origin);
  await page.waitForURL((url) => url.pathname === "/api/mud/auth/auth");
  await page.evaluate(
    (path) =>
      sessionStorage.setItem(
        "sage.wecom.name-return",
        JSON.stringify({
          operationId: "50",
          instanceId: "20",
          returnPath: path,
          expiresAt: Date.now() + 240000,
        }),
      ),
    contactPath,
  );
  async function finish(error = false) {
    await page.waitForURL((url) => url.pathname === "/api/mud/auth/auth");
    assert.equal(authorization.searchParams.get("prompt"), "none");
    assert.equal(
      authorization.searchParams.get("code_challenge_method"),
      "S256",
    );
    assert.equal(authorization.searchParams.get("response_type"), "code");
    await page.goto(
      origin +
        "/auth/callback?" +
        (error ? "error=login_required" : "code=synthetic") +
        "&state=" +
        authorization.searchParams.get("state"),
    );
  }
  await page.goto(
    origin + "/wecom/name-context-result?operationId=50&code=ignored#ignored",
  );
  await finish();
  await expect(page.locator("ww-open-data")).toHaveCount(1);
  assert.equal(page.url(), origin + contactPath);
  assert.deepEqual(await page.evaluate(() => globalThis.syntheticStages), [
    "config",
    "agentConfig",
    "checkSession",
    "bind",
  ]);
  assert.equal(claims, 1);
  assert.equal(configReads, 1);
  assert.equal(
    await page.evaluate(() =>
      Object.values(sessionStorage).some(
        (v) => v.includes("synthetic-bearer") || v.includes("id_token"),
      ),
    ),
    false,
  );
  // Reload carries only the original operation; a changed trusted sid is rejected by synthetic Mud.
  assert.notEqual(
    await page.evaluate(() => sessionStorage.getItem("sage.wecom.name-return")),
    null,
  );
  mode = "sid-rejected";
  await page.reload();
  await finish();
  await expect(
    page.getByRole("button", { name: "先登录 Maia", exact: true }),
  ).toBeVisible();
  await expect(page.locator("ww-open-data")).toHaveCount(0);
  assert.equal(configReads, 1);
  assert.equal(claims, 2);
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("sage.wecom.name-return")),
    null,
  );
  // No issuer session: consume OIDC state, do not query the original operation.
  mode = "login-required";
  await page.evaluate(
    (path) =>
      sessionStorage.setItem(
        "sage.wecom.name-return",
        JSON.stringify({
          operationId: "50",
          instanceId: "20",
          returnPath: path,
          expiresAt: Date.now() + 60000,
        }),
      ),
    contactPath,
  );
  await page.reload();
  await finish(true);
  await expect(
    page.getByText("登录未完成，请重新登录。", { exact: true }),
  ).toBeVisible();
  assert.equal(claims, 2);
  assert.equal(exchanges, 2);
  assert.equal(
    await page.evaluate(
      () =>
        Object.keys(sessionStorage).filter(
          (k) => k.startsWith("sage.oidc.") || k === "sage.wecom.name-return",
        ).length,
    ),
    0,
  );
  // Real Vue/main/pagehide and a new controller; only metadata/error responses are synthetic.
  mode = "pending-create";
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto(origin + contactPath);
  await finish();
  await page.getByRole("button", { name: "授权姓名展示", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "核对原姓名发起请求", exact: true }),
  ).toBeEnabled();
  assert.equal(pendingPosts.length, 1);
  await page.evaluate(() => { globalThis.sameDocument = true; });
  await page.waitForTimeout(2200);
  await page
    .getByRole("button", { name: "核对原姓名发起请求", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "重试验证" })).toBeVisible();
  assert.equal(attempts, 1);
  assert.equal(pendingPosts.length, 1);
  silent = "success";
  await page.getByRole("button", { name: "重试验证" }).click();
  await expect(page.getByRole("button", { name: "重试验证" })).toHaveCount(0);
  assert.equal(attempts, 2);
  assert.equal(await page.evaluate(() => globalThis.sameDocument), true);
  await expect(
    page.getByRole("button", { name: "核对原姓名发起请求", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "放弃本次姓名核验", exact: true }),
  ).toBeVisible();
  assert.equal(pendingPosts.length, 1);
  await page
    .getByRole("button", { name: "核对原姓名发起请求", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "核对原姓名授权", exact: true }),
  ).toBeVisible();
  assert.equal(pendingPosts.length, 2);
  assert.deepEqual(pendingPosts[1], pendingPosts[0]);
  // TC-SAGE-001 TC-SAGE-016. No unknown-write marker before the actual publication.
  mode = "create-task";
  silent = "unavailable";
  const createPath = "/workspaces/1/tasks/create/21";
  await page.goto(origin + createPath);
  await finish();
  await page.getByRole("radio", { name: /已绑定终端/ }).check();
  await page.getByRole("button", { name: "搜索客户" }).click();
  await page.getByLabel("目标甲").check();
  const text = page.getByLabel("消息正文");
  await text.fill("未提交的内容");
  await page.getByRole("button", { name: "预览并核对" }).click();
  await page.evaluate(() => { globalThis.sameDocument = true; });
  await page.waitForTimeout(3200);
  await page.getByRole("button", { name: "确认创建", exact: true }).click();
  const retry = page.getByRole("button", { name: "重试验证" });
  await expect(retry).toBeVisible();
  assert.equal(taskPosts.length, 0);
  assert.equal(await page.evaluate(() => Object.keys(sessionStorage).some((key) =>
    key.startsWith("sage.execution.pending."))), false);
  silent = "success";
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(text).toHaveValue("未提交的内容");
  await expect(page.getByRole("checkbox", { name: "目标甲" })).toBeChecked();
  assert.equal(await page.evaluate(() => globalThis.sameDocument), true);
  assert.equal(page.url(), origin + createPath);
  assert.equal(taskPosts.length, 0);
  await page.getByRole("button", { name: "预览并核对" }).click();
  await page.getByRole("button", { name: "确认创建", exact: true }).click();
  await expect(page.getByText("当前模板、授权或输入无法提交，请重新核对可用选项。")).toBeVisible();
  assert.equal(taskPosts.length, 1);
  assert.equal(taskPosts[0].text, "未提交的内容");
  mode = "login-expired";
  silent = "login";
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(origin + contactPath);
  await finish();
  await expect(page.getByRole("button", { name: "授权姓名展示", exact: true })).toBeEnabled();
  await page.evaluate(() => { globalThis.sameDocument = true; });
  await page.waitForTimeout(2200);
  await page.getByRole("button", { name: "授权姓名展示", exact: true }).click();
  await expect(page.getByRole("button", { name: "重新登录", exact: true })).toBeVisible();
  await expect(page.getByText("合成个人空间", { exact: true })).toHaveCount(0);
  assert.equal(page.url(), origin + contactPath);
  assert.equal(attempts, 5);
  assert.equal(await page.evaluate(() => globalThis.sameDocument), true);
  assert.equal(pendingPosts.length, 2);
  await page.evaluate(() => localStorage.clear());
  mode = "success";
  await page.addInitScript(() => {
    Object.defineProperty(globalThis.navigator, "userAgent", {
      value: "Android MicroMessenger/8.0.1 wxwork/4.1.0",
    });
    globalThis.syntheticStages = [];
    globalThis.WeixinSandBox = {};
    globalThis.WeixinJSBridge = {
      invoke(method, params, callback) {
        globalThis.syntheticStages.push(method);
        if (method === "agentConfig") {
          if (
            params.corpid !== "synthetic-corp" ||
            params.agentid !== "100" ||
            params.signature !== "b".repeat(40)
          )
            throw new Error("Incorrect synthetic app signature");
          if (sessionStorage.getItem("synthetic.reject-agent"))
            return callback({ err_msg: "agentConfig:fail" });
        }
        if (method === "wwapp.initWwOpenData")
          globalThis.WWOpenData = {
            initJSSDK() {
              globalThis.syntheticStages.push("initJSSDK");
            },
            bind() {
              globalThis.syntheticStages.push("bind");
            },
          };
        callback({ err_msg: method + ":ok" });
      },
    };
  });
  for (const reject of [false, true]) {
    await page.evaluate(
      ({ path, reject }) => {
        sessionStorage.setItem(
          "sage.wecom.name-return",
          JSON.stringify({
            operationId: "50",
            instanceId: "20",
            returnPath: path,
            expiresAt: Date.now() + 240000,
          }),
        );
        if (reject) sessionStorage.setItem("synthetic.reject-agent", "1");
      },
      { path: contactPath, reject },
    );
    await page.goto(origin + "/wecom/name-context-result?operationId=50");
    await finish();
    if (reject) {
      await expect(
        page.getByText("企微姓名组件未能完成应用配置核验。"),
      ).toBeVisible();
      await expect(page.locator("ww-open-data")).toHaveCount(0);
    } else {
      await expect(page.locator("ww-open-data")).toHaveCount(1);
    }
    assert.deepEqual(
      await page.evaluate(() => globalThis.syntheticStages),
      reject
        ? ["agentConfig"]
        : ["agentConfig", "wwapp.initWwOpenData", "initJSSDK", "bind"],
    );
  }
  const detached = await context.newPage();
  await detached.goto(
    origin + "/wecom/name-context-result?operationId=50&code=ignored#ignored",
  );
  await expect(
    detached.getByRole("heading", { level: 1, name: "姓名授权已返回" }),
  ).toBeVisible();
  await expect(detached.getByRole("status")).toContainText(
    "请回到原 Maia 窗口",
  );
  await expect(
    detached.getByRole("link", { name: "返回 Maia" }),
  ).toHaveAttribute("href", "/");
  await detached.setViewportSize({ width: 375, height: 812 });
  await detached.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(detached.locator(".brand")).toHaveText("Maia");
  await detached.getByRole("link", { name: "返回 Maia" }).focus();
  await expect(detached.getByRole("link", { name: "返回 Maia" })).toBeFocused();
  assert(await detached.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(detached.url(), origin + "/wecom/name-context-result");
  await detached.close();
  // Exercise the actual main.ts login callback and client route, in a new
  // document without the Android bridge mocks from the earlier scenarios.
  mode = "account-login-warmup";
  const login = await context.newPage();
  await login.goto(origin);
  await login.waitForURL((url) => url.pathname === "/api/mud/auth/auth");
  const configuration = login.waitForResponse((response) =>
    response.url().endsWith("/work-account-name-config") && response.status() === 204,
  { timeout: 7000 });
  await login.goto(origin + "/auth/callback?code=synthetic&state=" + authorization.searchParams.get("state"));
  await (await configuration).finished();
  assert.equal(new URL(login.url()).pathname, "/");
  assert.equal(await login.evaluate(() => typeof globalThis.WWOpenData), "undefined");
  assert.equal(accountLists, 1);
  assert.equal(accountPreparations, 1);
  assert.equal(accountConfigs, 0);
  await login.getByRole("link", { name: "账号", exact: true }).click();
  await expect(login.locator("ww-open-data")).toHaveCount(1);
  assert.equal(accountLists, 2);
  assert.equal(accountConfigs, 1);
  assert.deepEqual(await login.evaluate(() => globalThis.syntheticStages), ["agentConfig", "checkSession", "bind"]);
  await login.close();
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      result: "passed",
      syntheticOnly: true,
      cases:
        "real main/PKCE/prompt=none/JWS/original-operation/member SDK sequence/reload/sid denial/login_required/state consumed/same-origin HTTPS 302/503 retry without side effects/in-place login expiry/explicit same-key query/official Android SDK app signature and rejection/login pre-signing for exact work account page",
    }),
  );
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
