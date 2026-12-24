// TC-SAGE-004. Chrome, real Vue/client, exclusively synthetic API and SDK responses.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { mkdtemp, readFile, rm, mkdir } from "node:fs/promises";
import { createServer } from "node:https";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
async function openMaintenance(page) {
  const details = page.locator("details").filter({ hasText: "维护与同步" });
  if ((await details.getAttribute("open")) === null)
    await details.locator("summary").click();
}
async function checkCursorPages(page, { apiPath, refresh, firstItem, nextItem, firstRecord, nextRecord, openDetail, detailFact, backLabel }) {
  const isList = (url) => url.pathname === apiPath;
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  let cursoredReads = 0;
  let latestPage;
  let removed = false;
  const cursor = "2";
  await page.route(isList, async (route) => {
    const after = new URL(route.request().url()).searchParams.get("cursor");
    const counts = apiPath.endsWith("/fixed-tasks") ? { totalCount: removed ? 1 : 2, needsAttentionCount: 0 } : {};
    if (after === null) return route.fulfill({ json: { ...counts, items: [firstItem], nextCursor: cursor } });
    assert.equal(after, cursor);
    cursoredReads++;
    await (latestPage ?? hold);
    return route.fulfill({ json: { ...counts, items: removed ? [] : [nextItem], ...(apiPath.endsWith("/accounts") && { nextCursor: null }) } });
  });
  const pager = page.getByRole("navigation", { name: "列表分页" });
  const next = pager.getByRole("button", { name: "下一页" });
  const first = pager.getByRole("button", { name: "返回第一页" });
  const focusReturned = () => page.evaluate(() =>
    Boolean(document.activeElement?.closest('nav[aria-label="列表分页"], h1, h2')),
  );
  try {
    await page.getByRole("button", { name: refresh }).click();
    await expect(firstRecord).toBeVisible();
    await expect(first).toHaveCount(0);
    await next.click();
    await expect(first).toBeDisabled();
    release();
    await expect(nextRecord).toBeVisible();
    await expect.poll(focusReturned).toBe(true);
    await expect(firstRecord).toHaveCount(0);
    await expect(next).toHaveCount(0);
    for (const returnWithButton of [true, false]) {
      const beforeReturn = cursoredReads;
      await openDetail.click();
      await expect(detailFact).toBeVisible();
      if (returnWithButton) await page.getByRole("button", { name: backLabel, exact: true }).click();
      else await page.goBack();
      await expect(nextRecord).toBeVisible();
      await expect(firstRecord).toHaveCount(0);
      await expect(openDetail).toBeFocused();
      assert(cursoredReads > beforeReturn);
    }
    // The previous object can leave the authorized page while its detail is open.
    await openDetail.click();
    await expect(detailFact).toBeVisible();
    let finishRead;
    latestPage = new Promise((resolve) => { finishRead = resolve; });
    removed = true;
    try {
      await page.getByRole("button", { name: backLabel, exact: true }).click();
      await expect(first).toBeDisabled();
      const chosen = page.getByRole("navigation", { name: "工作空间" }).getByRole("link", { name: "空间概览" });
      await chosen.focus();
      finishRead();
      await expect(first).toBeEnabled();
      await expect(nextRecord).toHaveCount(0);
      await expect(chosen).toBeFocused();
    } finally {
      finishRead();
    }
    await first.click();
    await expect(firstRecord).toBeVisible();
    await expect(nextRecord).toHaveCount(0);
    await expect(next).toBeEnabled();
    await expect.poll(focusReturned).toBe(true);
    assert.equal(cursoredReads, 4);
  } finally {
    release();
    await page.unroute(isList);
  }
}
const outDir = await mkdtemp(join(tmpdir(), "sage-name-browser-"));
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    join(outDir, "key"),
    "-out",
    join(outDir, "cert"),
    "-subj",
    "/CN=localhost",
    "-days",
    "1",
  ],
  { stdio: "ignore" },
);
const server = createServer(
  {
    key: await readFile(join(outDir, "key")),
    cert: await readFile(join(outDir, "cert")),
  },
  async (request, response) => {
    if (/^\/[a-zA-Z0-9_-]+\.(js|css)$/.test(request.url)) {
      response.setHeader(
        "Content-Type",
        request.url.endsWith(".js") ? "text/javascript" : "text/css",
      );
      response.end(await readFile(join(outDir, request.url.slice(1))));
    } else if (request.url === "/prototype") {
      response.setHeader("Content-Type", "text/html");
      response.end(
        await readFile(
          new URL("../docs/prototypes/contacts.html", import.meta.url),
        ),
      );
    } else {
      const nonce = randomBytes(18).toString("base64url");
      response.setHeader("Content-Type", "text/html");
      response.setHeader(
        "Content-Security-Policy",
        `default-src 'self'; script-src 'self' https://res.wx.qq.com/open/js/jweixin-1.2.0.js https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js; style-src 'self' 'nonce-${nonce}'; connect-src 'self' https://open.work.weixin.qq.com/wwopen/openData/getOpenData; frame-src https://open.work.weixin.qq.com/wwopen/openData/frame/index; img-src 'self' data: https://wwcdn.weixin.qq.com/node/wework/images/1x1-00000000.91e42db1c6.png; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
      );
      response.end(
        `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta property="csp-nonce" nonce="${nonce}"><link rel="stylesheet" href="/fixture.css"><div id="app"></div><script type="module" src="/fixture.js"></script></html>`,
      );
    }
  },
);
let browser;
try {
  await build({
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: false,
      lib: {
        entry: "tests/fixtures/name-browser.ts",
        formats: ["es"],
        fileName: "fixture",
        cssFileName: "fixture",
      },
    },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `https://localhost:${server.address().port}`;
  const path = "/workspaces/1/channel-app-instances/20/contacts";
  browser = await chromium.launch({
    executablePath:
      process.env.SAGE_CHROME ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [],
    bodies = [],
    phases = [];
  page.on("pageerror", () => errors.push("pageerror"));
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      !msg.text().startsWith("Failed to load resource:")
    )
      errors.push("console-error");
  });
  let holdAuthorization = true;
  let cookieRequests = 0,
    boundConfigRequests = 0;
  let mode = "ready",
    queries = 0,
    creates = 0,
    sdkGate,
    renewalGate,
    contactReadGate;
  const automaticReads = [];
  const departmentNameRequests = [];
  const departmentCursor = "synthetic-department-member-cursor";
  const operation = () => ({
    operationId: "50",
    instanceId: "20",
    rowVersion: "1",
    phase: "awaiting_authorization",
    safeReason: null,
    nextAction: "authorize",
    authorizationUrl:
      "https://login.work.weixin.qq.com/wwlogin/sso/login?login_type=ServiceApp&state=synthetic",
    environment: mode.startsWith("member-") ? "member" : "web",
    expiresAt: Date.now() + 300000,
  });
  const sync = {
    syncId: "40",
    instanceId: "20",
    rowVersion: "1",
    phase: "completed",
    coverage: "complete",
    safeReason: null,
    lastTrustedAt: 1800000000000,
    scopeVersion: "1",
  };
  const contact = {
    id: "30",
    sourceNamespace: "wecom.open_userid",
    sourceId: "synthetic-member",
    position: null,
    positionAvailability: "not_authorized",
    avatarUrl: null,
    avatarAvailability: "not_returned",
    lastTrustedAt: 1800000000000,
    state: "active",
    safeReason: null,
  };
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.origin === origin && !url.pathname.startsWith("/api/"))
      return route.continue();
    if (url.hostname === "res.wx.qq.com") {
      const configError =
        mode === "member-corp-signature"
          ? { errMsg: "config:invalid signature synthetic-provider-detail" }
          : mode === "member-corp-rejection"
            ? { errMsg: "config:fail synthetic-provider-detail" }
            : undefined;
      return route.fulfill({
        contentType: "text/javascript; charset=utf-8",
        body: `window.__syntheticStages=[];window.wx={config(){window.__syntheticStages.push('config')},ready(cb){${configError ? "" : "cb()"}},error(cb){${configError ? `cb(${JSON.stringify(configError)})` : ""}},agentConfig(input){window.__syntheticStages.push('agentConfig');window.__syntheticCorp=input.corpid;${mode === "member-agent-signature" ? "input.fail('synthetic-provider-detail')" : mode === "account-timing" ? "setTimeout(input.success, 40)" : "input.success()"}}};`,
      });
    }
    if (url.pathname === "/wwopen/js/jwxwork-1.0.0.js") {
      const browserSession = {
        corporation:
          mode === "bound-wrong-corp" || mode === "member-session"
            ? "another-synthetic-corp"
            : "synthetic-corp",
        expiresAt: mode === "bound-expired" ? 1 : Date.now() + 60000,
      };
      if (mode === "sdk-error" || mode === "member-script")
        return route.abort();
      if (sdkGate) await sdkGate;
      return route.fulfill({
        contentType: "text/javascript; charset=utf-8",
        body: `
          const browserSession = ${JSON.stringify(browserSession)};
          const listeners = { error: new Set(), update: new Set() };
          window.__syntheticEvents = Object.fromEntries(Object.entries(listeners).map(([event, callbacks]) =>
            [event, (payload) => { for (const callback of callbacks) callback(payload); }]));
          window.WWOpenData = {
            checkSession(input) {
              window.__syntheticStages.push('checkSession');
              ${mode === "account-timing" ? "return setTimeout(input.success, 35);" : ""}
              if (!window.__syntheticSessionEnded && browserSession.corporation === window.__syntheticCorp && browserSession.expiresAt > Date.now()) input.success();
              else input.fail();
            },
            bind(el) {
              if (!el.isConnected) throw Error('unmounted');
              ${mode === "member-bind" ? "throw Error('synthetic-provider-detail');" : ""}
              window.__syntheticStages.push('bind');
              const render = () => {
              const shadow = el.shadowRoot || el.attachShadow({mode: 'open'});
              const id = el.getAttribute('openid');
              shadow.textContent = { '16': '合成总部', '17': '合成华东组', '18': '合成华南组' + 'Z'.repeat(50), 'synthetic-userid-b': '合成成员乙', 'synthetic-userid-c': '合成成员丙' }[id] ?? '合成成员甲';
              window.__syntheticEvents.update?.({type:'update',detail:{element:el,hasData:true}});
              };
              ${mode === "account-timing" ? "setTimeout(render, 65);" : "render();"}
            },
            on(event,cb){listeners[event].add(cb)},
            off(event,cb){listeners[event].delete(cb)}
          };
          ${mode === "bound-missing" ? "delete window.WWOpenData.checkSession" : ""}
        `,
      });
    }
    if (
      url.hostname === "login.work.weixin.qq.com" &&
      url.pathname === "/wwlogin/sso/login"
    ) {
      if (holdAuthorization)
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: `<p>合成授权等待页；可关闭后从原页面继续。</p><a href="${origin}/wecom/name-context-result?operationId=50&amp;code=synthetic#synthetic">完成合成授权</a>`,
        });
      return route.fulfill({
        status: 302,
        headers: {
          location:
            origin +
            "/wecom/name-context-result?operationId=50&code=synthetic#synthetic",
        },
        body: "",
      });
    }
    assert.equal(
      url.origin,
      origin,
      "No real third-party network request is permitted",
    );
    assert.equal(request.headers().authorization, "Bearer synthetic-bearer");
    if (
      url.pathname.endsWith("/name-context-operations/50") ||
      url.pathname.endsWith("/complete") ||
      url.pathname.endsWith("/name-component-config")
    ) {
      assert.ok(
        request
          .headers()
          .cookie?.includes(
            "__Host-maia-name-browser=synthetic-browser-binding",
          ),
        "Same-origin name query/complete/config must carry the HttpOnly browser binding",
      );
      cookieRequests++;
    }
    let data;
    if (url.pathname.endsWith("/session"))
      data = {
        rootWorkspace: { id: "1", name: "合成个人空间" },
        user: { id: "2", loginName: "synthetic" },
        membership: { role: "manager" },
        accessContextVersion: "1",
      };
    else if (url.pathname.endsWith("/members"))
      data = { items: [], nextCursor: null };
    else if (url.pathname === "/api/mud/v1/workspaces/1/channel-app-instances/20") {
      assert.equal(request.method(), "GET");
      return route.fulfill({ status: 404 });
    } else if (url.pathname.endsWith("/contacts")) {
      assert.equal(request.headers()["x-maia-wecom-binding"], "1");
      if (mode === "forbidden")
        return route.fulfill({
          status: 403,
          json: {
            code: "FORBIDDEN",
            message: "合成拒绝",
            requestId: "synthetic",
            recovery: "请核对权限",
          },
        });
      if (mode === "bound-shrunk") {
        automaticReads.push(url.searchParams.get("cursor"));
        if (contactReadGate) await contactReadGate;
      }
      data = {
        accessState: "active",
        safeReason: null,
        lastTrustedAt: 1800000000000,
        sync,
        ...(mode.startsWith("bound-") ? { currentUserWecomBound: true } : {}),
        items:
          mode === "empty"
            ? []
            : mode.startsWith("bound-") && mode !== "bound-shrunk"
              ? [contact, { ...contact, id: "31", sourceId: "synthetic-b" }]
              : [contact],
        nextCursor: null,
        scopeVersion: mode === "scope" || mode === "bound-shrunk" ? "2" : "1",
      };
      if (mode === "bound-department" && url.searchParams.has("departmentId")) {
        assert.equal(url.searchParams.get("departmentId"), "17");
        const cursor = url.searchParams.get("cursor");
        assert.ok(cursor === null || cursor === departmentCursor);
        data = {
          ...data,
          directoryVersion: sync.syncId,
          items: [{ ...contact, id: cursor ? "32" : "31" }],
          nextCursor: cursor ? null : departmentCursor,
        };
      }
    } else if (url.pathname.endsWith("/contact-departments")) {
      data = {
        accessState: "active",
        safeReason: null,
        scopeVersion: mode === "scope" || mode === "bound-shrunk" ? "2" : "1",
        ...(mode === "bound-department"
          ? {
              directoryVersion: sync.syncId,
              items: [{ id: "16", parentId: null }, { id: "17", parentId: "16" }, { id: "18", parentId: "16" }],
            }
          : { items: [] }),
        nextCursor: null,
      };
    } else if (url.pathname.endsWith("/name-context-operations")) {
      creates++;
      bodies.push(request.postDataJSON());
      data =
        mode === "configuration"
          ? {
              ...operation(),
              phase: "restricted",
              safeReason: "login_configuration_unavailable",
              nextAction: "check_configuration",
              authorizationUrl: null,
            }
          : operation();
    } else if (url.pathname.endsWith("/name-context-operations/50")) {
      queries++;
      data =
        mode === "wrong-corp"
          ? {
              ...operation(),
              phase: "restricted",
              safeReason: "wrong_corporation",
              nextAction: "recreate",
              authorizationUrl: null,
            }
          : { ...operation(), phase: "ready", nextAction: "complete" };
    } else if (url.pathname.endsWith("/complete"))
      data = {
        ...operation(),
        phase: "completed",
        nextAction: "use_component",
      };
    else if (
      url.pathname.endsWith("/name-component-config") ||
      url.pathname.endsWith("/bound-name-component-config")
    ) {
      const bound = url.pathname.endsWith("/bound-name-component-config");
      if (bound) {
        boundConfigRequests++;
        if (renewalGate) await renewalGate;
        if (mode === "bound-denied")
          return route.fulfill({
            status: 403,
            json: {
              code: "FORBIDDEN",
              message: "合成拒绝",
              requestId: "synthetic",
              recovery: "请核对当前浏览器的企微企业",
            },
          });
        if (mode === "bound-department")
          departmentNameRequests.push(request.postDataJSON());
        else
          assert.deepEqual(request.postDataJSON(), {
            pageKey: "instance_contacts",
            limit: 20,
          });
      } else {
        bodies.push(request.postDataJSON());
        if (mode === "member-config-response")
          return route.fulfill({
            status: 503,
            json: {
              code: "UNAVAILABLE",
              message: "synthetic-provider-detail",
              requestId: "synthetic",
              recovery: "请核对原姓名授权。",
            },
          });
      }
      data = {
        ...(bound ? { source: "installation_binding" } : { operationId: "50" }),
        instanceId: "20",
        pageKey: "instance_contacts",
        pageUrl: origin + path,
        environment: mode.startsWith("member-") ? "member" : "web",
        scopeVersion: mode === "bound-shrunk" ? "2" : "1",
        expiresAt:
          Date.now() +
          (mode === "expires" || mode === "bound-renewing" ? 1800 : 60000),
        corpId: "synthetic-corp",
        agentId: "100",
        nonceStr: "synthetic",
        timestamp: Math.floor(Date.now() / 1000),
        corpSignature: "a".repeat(40),
        agentSignature: "b".repeat(40),
        references: [
          { contactId: "30", userId: "synthetic-userid", type: "userName" },
          ...(bound && mode !== "bound-shrunk"
            ? [
                {
                  contactId: "31",
                  userId: "synthetic-userid-b",
                  type: "userName",
                },
              ]
            : []),
        ],
        nextCursor: null,
      };
      if (mode === "bound-department") {
        const { departmentId, cursor } = request.postDataJSON();
        const reference = cursor
          ? { contactId: "32", userId: "synthetic-userid-c", type: "userName" }
          : data.references[1];
        data = {
          ...data,
          directoryVersion: sync.syncId,
          departmentReferences: ["16", "17", "18"].map((id) => ({
            departmentId: id, type: "departmentName",
          })),
          ...(departmentId ? { references: [reference] } : {}),
          nextCursor: departmentId && !cursor ? departmentCursor : null,
        };
      }
    } else throw Error("Unexpected synthetic endpoint " + url.pathname);
    await route.fulfill({
      json: data,
      headers: url.pathname.endsWith("/name-context-operations")
        ? {
            "set-cookie":
              "__Host-maia-name-browser=synthetic-browser-binding; Secure; HttpOnly; SameSite=Lax; Path=/",
          }
        : {},
    });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.addInitScript(() => {
    const open = globalThis.open;
    globalThis.__syntheticPopups = [];
    globalThis.open = function (...args) {
      const popup = open.apply(globalThis, args);
      globalThis.__syntheticPopups.push(popup);
      return popup;
    };
  });
  await page.goto(origin + path);
  await expect(button("授权姓名展示")).toBeVisible();
  sdkGate = new Promise((resolve) => {
    phases.push(resolve);
  });
  const popupPromise = context.waitForEvent("page");
  await button("授权姓名展示").click();
  const oldPopup = await popupPromise;
  await oldPopup.waitForURL(
    (url) => url.hostname === "login.work.weixin.qq.com",
  );
  await oldPopup.close();
  assert.equal(
    await page.evaluate(() => globalThis.__syntheticPopups[0].closed),
    true,
  );
  const reopened = context.waitForEvent("page", { timeout: 2000 });
  await button("打开姓名授权").click();
  const popup = await reopened;
  await popup.waitForURL((url) => url.hostname === "login.work.weixin.qq.com");
  assert.equal(creates, 1);
  assert.equal(
    await page.evaluate(() => globalThis.__syntheticPopups.length),
    2,
  );
  await page.evaluate(() => {
    globalThis.dispatchEvent(
      new globalThis.MessageEvent("message", {
        origin: globalThis.location.origin,
        source: globalThis.__syntheticPopups[0],
        data: { operationId: "50" },
      }),
    );
    globalThis.dispatchEvent(
      new globalThis.MessageEvent("message", {
        origin: "https://wrong.example",
        source: globalThis.__syntheticPopups[1],
        data: { operationId: "50" },
      }),
    );
  });
  assert.equal(queries, 0);
  holdAuthorization = false;
  assert.equal(await popup.evaluate(() => Boolean(globalThis.opener)), true);
  await popup.getByRole("link", { name: "完成合成授权", exact: true }).click();
  await expect.poll(() => queries).toBe(1);
  await expect(page.locator("ww-open-data")).toHaveCount(0);
  phases.pop()();
  sdkGate = undefined;
  await expect(page.locator("ww-open-data")).toHaveCount(1);
  assert.deepEqual(await page.evaluate(() => globalThis.__syntheticStages), [
    "agentConfig",
    "checkSession",
    "bind",
  ]);
  await expect(
    page.locator(
      'script[src="https://res.wx.qq.com/open/js/jweixin-1.2.0.js"]',
    ),
  ).toHaveAttribute("referrerpolicy", "origin");
  await expect(
    page.locator(
      'script[src="https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js"]',
    ),
  ).toHaveAttribute("referrerpolicy", "origin");
  assert.equal(new URL(popup.url()).search, "");
  assert.equal(new URL(popup.url()).hash, "");
  assert.ok(
    bodies.some(
      (body) => body.limit === 20 && body.pageKey === "instance_contacts",
    ),
  );
  const queryCount = queries;
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        globalThis.postMessage(
          { operationId: "50" },
          globalThis.location.origin,
        );
        globalThis.setTimeout(resolve, 0);
      }),
  );
  await expect.poll(() => queries).toBe(queryCount);
  await mkdir("/tmp/maia-sage-t8-synthetic", { recursive: true });
  await page.screenshot({
    path: "/tmp/maia-sage-t8-synthetic/names-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({
    path: "/tmp/maia-sage-t8-synthetic/names-mobile.png",
    fullPage: true,
  });
  await page.evaluate(() => globalThis.__syntheticEvents.error());
  await expect(page.locator("ww-open-data")).toHaveCount(0);
  await openMaintenance(page);
  await expect(page.getByText("同步已完成", { exact: true })).toBeVisible();
  await button("核对原姓名授权").click();
  await expect(page.locator("ww-open-data")).toHaveCount(1);
  mode = "scope";
  await button("刷新联系人").click();
  await expect(page.locator("ww-open-data")).toHaveCount(0);
  mode = "forbidden";
  await button("刷新联系人").click();
  await expect(
    page.getByText("当前无权读取此实例", { exact: false }),
  ).toBeVisible();
  await expect(page.locator("ww-open-data")).toHaveCount(0);
  for (const next of [
    "configuration",
    "wrong-corp",
    "expires",
    "sdk-error",
    "empty",
  ]) {
    mode = next;
    await page.goto(origin + path);
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    if (next === "empty") {
      await expect(
        page.getByText("当前页暂无可展示的联系人", { exact: false }),
      ).toBeVisible();
      continue;
    }
    await button("授权姓名展示").click();
    if (next === "configuration") {
      await expect(
        page.getByText("普通浏览器姓名授权尚未配置", { exact: false }),
      ).toBeVisible();
      await expect(button("打开姓名授权")).toHaveCount(0);
    }
    if (next === "wrong-corp") {
      await expect(button("重新建立姓名上下文")).toBeVisible();
      await expect(page.locator("ww-open-data")).toHaveCount(0);
    }
    if (next === "sdk-error") {
      await expect(button("核对原姓名授权")).toBeVisible();
      await expect(page.locator("ww-open-data")).toHaveCount(0);
    }
    if (next === "expires") {
      await expect(page.locator("ww-open-data")).toHaveCount(1);
      await expect(page.locator("ww-open-data")).toHaveCount(0);
    }
    await openMaintenance(page);
    await expect(
      page.getByText("同步已完成", { exact: true }),
    ).toBeVisible();
  }
  // A fresh Maia page gets a binding only from the authenticated contact response.
  const manualCreates = creates,
    previousQueries = queries;
  for (const scenario of [
    "bound-active",
    "bound-expired",
    "bound-wrong-corp",
    "bound-missing",
    "bound-denied",
  ]) {
    mode = scenario;
    const fresh = await context.newPage();
    await fresh.goto(origin + path);
    const identityStatus = fresh.getByText("当前 Maia 用户已绑定企微身份", {
      exact: true,
    });
    await expect(identityStatus).toBeHidden();
    await openMaintenance(fresh);
    await expect(identityStatus).toBeVisible();
    if (scenario === "bound-active") {
      await expect(
        fresh.getByRole("rowheader", { name: "合成成员甲", exact: true }),
      ).toBeVisible();
      await expect(
        fresh.getByRole("rowheader", { name: "合成成员乙", exact: true }),
      ).toBeVisible();
      assert.deepEqual(
        await fresh.evaluate(() => globalThis.__syntheticStages),
        ["agentConfig", "checkSession", "bind", "bind"],
      );
    } else if (scenario === "bound-denied") {
      await expect(
        fresh.getByRole("button", { name: "重试姓名" }),
      ).toBeEnabled();
      await expect(fresh.getByText("请核对当前浏览器的企微企业")).toBeVisible();
      await expect(fresh.locator("ww-open-data")).toHaveCount(0);
    } else {
      await expect(
        fresh.getByText("当前浏览器的企微姓名展示会话未通过核验。", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(fresh.locator("ww-open-data")).toHaveCount(0);
    }
    assert.equal(creates, manualCreates);
    assert.equal(queries, previousQueries);
    await fresh.close();
  }
  // A verified install starts automatically, including while Mud or the SDK
  // is still responding. A single provider lookup failure only affects its row.
  mode = "bound-active";
  let releaseDirectNames;
  renewalGate = new Promise((resolve) => { releaseDirectNames = resolve; });
  const direct = await context.newPage();
  await direct.goto(origin + path);
  await expect(direct.locator("tbody tr")).toHaveCount(2);
  await expect(direct.getByText(/核对姓名展示资格|姓名暂不可展示|正在准备官方姓名组件/)).toHaveCount(0);
  await expect(direct.getByRole("button", { name: "授权姓名展示" })).toHaveCount(0);
  renewalGate = undefined;
  releaseDirectNames();
  await expect(direct.getByRole("rowheader", { name: "合成成员甲", exact: true })).toBeVisible();
  await direct.evaluate(() => {
    const element = document.querySelector('[data-contact-id="31"] ww-open-data');
    globalThis.__syntheticEvents.error({ type: "error", detail: { element } });
  });
  await expect(direct.getByRole("rowheader", { name: "企微通讯录未提供姓名", exact: true })).toBeVisible();
  await expect(direct.getByRole("rowheader", { name: "合成成员甲", exact: true })).toBeVisible();
  assert.equal(creates, manualCreates);
  await direct.close();
  const requestsBeforeReturn = boundConfigRequests;
  // Restore a same-tab explicit operation through the normal authenticated API.
  // The stored reference alone is not evidence of a usable browser session.
  mode = "bound-active";
  const returning = await context.newPage();
  await returning.addInitScript(
    ({ path }) => {
      sessionStorage.setItem(
        "sage.wecom.name-return",
        JSON.stringify({
          operationId: "50",
          instanceId: "20",
          returnPath: path,
          expiresAt: Date.now() + 60000,
        }),
      );
    },
    { path },
  );
  await returning.goto(origin + path);
  await expect.poll(() => queries).toBe(previousQueries + 1);
  await expect(returning.locator("ww-open-data")).toHaveCount(1);
  assert.equal(creates, manualCreates);
  await returning.close();
  assert.equal(boundConfigRequests, requestsBeforeReturn);
  // Renewal discovers a scope change while the original PC document is still open.
  mode = "bound-renewing";
  const shrunk = await context.newPage();
  await shrunk.goto(origin + path);
  await expect(shrunk.getByRole("rowheader", { name: "合成成员乙" })).toBeVisible();
  const originalDocument = await shrunk.evaluate(
    () => globalThis.performance.timeOrigin,
  );
  let releaseContactRead;
  contactReadGate = new Promise((resolve) => {
    releaseContactRead = resolve;
  });
  mode = "bound-shrunk";
  try {
    await expect(shrunk.locator("tbody tr")).toHaveCount(0, { timeout: 5000 });
    await expect.poll(() => automaticReads.length).toBe(1);
  } finally {
    contactReadGate = undefined;
    releaseContactRead();
  }
  await expect(shrunk.getByRole("rowheader", { name: "合成成员甲" })).toBeVisible();
  await expect(shrunk.locator("tbody tr")).toHaveCount(1);
  assert.deepEqual(automaticReads, [null]);
  assert.equal(
    await shrunk.evaluate(() => globalThis.performance.timeOrigin),
    originalDocument,
  );
  await shrunk.close();
  // A single PC document must renew a scoped configuration and recheck WeCom each time.
  mode = "bound-renewing";
  const recurring = await context.newPage();
  let documents = 0;
  recurring.on("request", (request) => {
    if (
      request.resourceType() === "document" &&
      request.frame() === recurring.mainFrame()
    )
      documents++;
  });
  await recurring.goto(origin + path);
  await expect
    .poll(
      () =>
        recurring.evaluate(
          () =>
            globalThis.__syntheticStages?.filter((stage) => stage === "bind")
              .length,
        ),
      { timeout: 7000 },
    )
    .toBeGreaterThanOrEqual(6);
  for (const name of ["合成成员甲", "合成成员乙"])
    await expect(
      recurring.getByRole("rowheader", { name, exact: true }),
    ).toBeVisible();
  assert.equal(documents, 1);
  mode = "bound-denied";
  await expect(recurring.getByText("请核对当前浏览器的企微企业")).toBeVisible();
  await expect(recurring.locator("ww-open-data")).toHaveCount(0);
  await expect(recurring.locator("tbody tr")).toHaveCount(2);
  const stoppedAt = boundConfigRequests;
  await new Promise((resolve) => globalThis.setTimeout(resolve, 2000));
  assert.equal(
    boundConfigRequests,
    stoppedAt,
    "A rejected renewal must not retry",
  );
  await recurring.close();

  mode = "bound-renewing";
  const slow = await context.newPage();
  await slow.goto(origin + path);
  await expect(slow.locator("ww-open-data")).toHaveCount(2);
  let release;
  renewalGate = new Promise((resolve) => {
    release = resolve;
  });
  const firstPageRequests = boundConfigRequests;
  await expect.poll(() => boundConfigRequests).toBe(firstPageRequests + 1);
  await expect(slow.locator("ww-open-data")).toHaveCount(0);
  renewalGate = undefined;
  release();
  await expect(
    slow.getByRole("rowheader", { name: "合成成员乙", exact: true }),
  ).toBeVisible();

  // A page reread invalidates the earlier request, even if its response arrives late.
  renewalGate = new Promise((resolve) => {
    release = resolve;
  });
  await expect.poll(() => boundConfigRequests).toBe(firstPageRequests + 2);
  mode = "empty";
  await slow.getByRole("button", { name: "刷新联系人" }).click();
  await expect(
    slow.getByText("当前页暂无可展示的联系人", { exact: false }),
  ).toBeVisible();
  renewalGate = undefined;
  release();
  await slow.evaluate(
    () =>
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() =>
          globalThis.requestAnimationFrame(resolve),
        ),
      ),
  );
  await expect(slow.locator("ww-open-data")).toHaveCount(0);
  await slow.close();

  mode = "bound-renewing";
  const ended = await context.newPage();
  await ended.goto(origin + path);
  await expect(ended.locator("ww-open-data")).toHaveCount(2);
  await ended.evaluate(() => {
    globalThis.__syntheticSessionEnded = true;
  });
  await expect(
    ended.getByText("当前浏览器的企微姓名展示会话未通过核验。"),
  ).toBeVisible();
  await expect(ended.locator("ww-open-data")).toHaveCount(0);
  assert.equal(creates, manualCreates);
  await ended.close();
  // Another browser context has no original Maia in-memory bearer or popup source.
  const isolated = await browser.newContext({ ignoreHTTPSErrors: true });
  const detached = await isolated.newPage();
  await detached.goto(origin + "/wecom/name-context-result?operationId=50");
  assert.equal(await detached.evaluate(() => sessionStorage.length), 0);
  await expect(detached.getByText("合成授权结果已通知原窗口")).toBeVisible();
  await isolated.close();
  for (const [scenario, message, memberClient = true] of [
    ["member-no-reference", "此页尚未读取姓名授权结果。"],
    ["member-config-response", "姓名授权已完成，页面尚未取得组件配置。"],
    ["member-script", "企微姓名组件的脚本未能加载或初始化。"],
    ["member-corp-signature", "企微拒绝了企业配置签名。"],
    ["member-corp-rejection", "企微拒绝了企业配置，未返回可识别的原因。"],
    ["member-agent-signature", "企微姓名组件未能完成应用配置核验。"],
    ["member-session", "企微姓名组件的会话未通过核验。"],
    ["member-bind", "姓名暂不可展示"],
    ["member-config-response", "请核对原姓名授权。", false],
  ]) {
    mode = scenario;
    const member = await context.newPage();
    await member.addInitScript(
      ({ path, hasReference, memberClient }) => {
        if (memberClient)
          Object.defineProperty(globalThis.navigator, "userAgent", {
            value: "Android MicroMessenger wxwork",
          });
        if (hasReference && globalThis.location.pathname === path)
          sessionStorage.setItem(
            "sage.wecom.name-return",
            JSON.stringify({
              operationId: "50",
              instanceId: "20",
              returnPath: path,
              expiresAt: Date.now() + 240000,
            }),
          );
      },
      { path, memberClient, hasReference: scenario !== "member-no-reference" },
    );
    await member.goto(origin + path);
    await expect(member.getByText(message, { exact: false })).toBeVisible();
    if (!memberClient)
      await expect(
        member.getByText("姓名授权已完成，页面尚未取得组件配置。", {
          exact: false,
        }),
      ).toHaveCount(0);
    await expect(
      member.getByText("synthetic-provider-detail", { exact: false }),
    ).toHaveCount(0);
    await expect(member.locator("ww-open-data")).toHaveCount(0);
    await member.close();
  }
  mode = "bound-department";
  const directory = await context.newPage();
  await directory.goto(origin + path);
  const departmentTree = directory.getByRole("tree", { name: "授权部门" });
  await expect(departmentTree).toHaveClass("p-tree-root-children");
  const district = departmentTree.getByRole("treeitem", { name: "合成华东组" });
  const sibling = departmentTree.getByRole("treeitem", { name: "合成华南组" });
  const parent = departmentTree.getByRole("treeitem", { name: "合成总部" });
  const allDepartments = departmentTree.getByRole("treeitem", { name: "全部授权人员" });
  await expect(parent).toHaveAttribute("aria-expanded", "false");
  await expect(district).toHaveCount(0);
  await allDepartments.focus();
  await directory.keyboard.press("ArrowDown");
  await expect(parent).toBeFocused();
  await directory.keyboard.press("ArrowRight");
  await expect(parent).toHaveAttribute("aria-expanded", "true");
  await expect(district).toHaveAttribute("aria-level", "2");
  await expect(sibling).toHaveAttribute("aria-level", "2");
  await expect(district).toBeFocused();
  await directory.keyboard.press("End");
  await expect(sibling).toBeFocused();
  await directory.keyboard.press("Home");
  await expect(allDepartments).toBeFocused();
  await directory.keyboard.press("ArrowDown");
  await expect(parent).toBeFocused();
  await directory.keyboard.press("ArrowRight");
  await expect(district).toBeFocused();
  await directory.keyboard.press("ArrowLeft");
  await expect(parent).toBeFocused();
  await directory.keyboard.press("ArrowLeft");
  await expect(district).toHaveCount(0);
  await parent.locator(".p-tree-node-toggle-button").click();
  await expect(district).toBeVisible();
  assert.equal(departmentNameRequests.length, 1);
  await district.focus();
  await directory.keyboard.press("Space");
  await expect(district).toHaveAttribute("aria-selected", "true");
  await expect(district).toBeFocused();
  const nav = directory.getByRole("navigation", { name: "工作空间" });
  await expect(nav.getByRole("link", { name: "工作环境" })).toHaveAttribute("aria-current", "location");
  await directory.setViewportSize({ width: 1280, height: 850 });
  assert.ok((await nav.boundingBox()).x < (await directory.getByRole("main").boundingBox()).x);
  await directory.setViewportSize({ width: 375, height: 812 });
  assert.ok((await nav.boundingBox()).y < (await directory.getByRole("main").boundingBox()).y);
  await directory.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(sibling).toBeVisible();
  assert.equal(await directory.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await directory.evaluate(() => { document.documentElement.style.removeProperty("font-size"); });

  await expect(directory.getByRole("rowheader", { name: "合成成员乙" })).toBeVisible();
  await expect(directory.getByRole("rowheader", { name: "合成成员甲" })).toHaveCount(0);
  await directory.getByRole("button", { name: "下一页联系人" }).click();
  await expect(directory.getByRole("rowheader", { name: "合成成员丙" })).toBeVisible();
  await expect(directory.getByRole("rowheader", { name: "合成成员乙" })).toHaveCount(0);
  assert.deepEqual(departmentNameRequests, [
    { pageKey: "instance_contacts", limit: 20, departmentIds: ["16", "17", "18"], directoryVersion: "40" },
    { pageKey: "instance_contacts", limit: 20, departmentId: "17", departmentIds: ["16", "17", "18"], directoryVersion: "40" },
    { pageKey: "instance_contacts", limit: 20, cursor: departmentCursor, departmentId: "17", departmentIds: ["16", "17", "18"], directoryVersion: "40" },
  ]);
  await allDepartments.focus();
  await directory.keyboard.press("Enter");
  await expect(allDepartments).toHaveAttribute("aria-selected", "true");
  await expect(directory.getByRole("rowheader", { name: "合成成员甲" })).toBeVisible();
  assert.deepEqual(departmentNameRequests.at(-1), departmentNameRequests[0]);
  await directory.close();
  await page.goto(origin + "/prototype");
  for (const state of [
    "ready",
    "empty",
    "loading",
    "error",
    "degraded",
    "name-bound",
    "name-loading",
    "name-error",
    "name-expired",
    "name-configuration",
    "name-reload",
  ]) {
    await page.getByLabel("预览状态").selectOption(state);
    await expect(
      page.getByRole("heading", { name: "内部联系人", exact: true }),
    ).toBeVisible();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  }
  await page.getByLabel("预览状态").selectOption("name-bound");
  await page.getByRole("treeitem", { name: "合成总部" }).locator(".department-toggle").click();
  await page.getByRole("treeitem", { name: "合成华东组" }).click();
  await expect(page.getByRole("rowheader", { name: "合成孙八" })).toBeVisible();
  await page.screenshot({
    path: "/tmp/maia-sage-t8-synthetic/names-prototype.png",
    fullPage: true,
  });
  // TC-SAGE-009: account reading order, narrow reflow and early SDK preparation.
  mode = "bound-active";
  const accountsPage = await context.newPage();
  const accountNames = [];
  const accountSdkRequests = [];
  accountsPage.on("request", (request) => {
    const { hostname, pathname } = new URL(request.url());
    if (hostname === "res.wx.qq.com" || pathname === "/wwopen/js/jwxwork-1.0.0.js")
      accountSdkRequests.push(pathname);
  });
  let populateAccounts = false;
  let releaseNameConfig;
  const delayedAccountConfig = new Promise((resolve) => { releaseNameConfig = resolve; });
  let rejectAccountNames = true;
  const resourceTerminal = {
    terminalId: "101", hostname: "前台电脑", connection: "online",
    lastSeenAt: null, celtVersion: null, windowsVersion: null, capabilities: [],
    minimumCeltVersion: null, eligible: false,
    binding: { state: "bound", channel: "wecom", accountId: "125" },
  };
  await accountsPage.route("**/api/mud/v1/terminals?*", (route) =>
    route.fulfill({ json: { items: [resourceTerminal], nextCursor: null } }),
  );
  await accountsPage.route("**/api/mint/v1/terminals/101/task-queue", route =>
    route.fulfill({ json: { current: null, waitingCount: 0 } }),
  );
  const longTerminalName = "前台电脑 · 上海办公区长名称用于验证窄屏显示";
  await accountsPage.route("**/api/mud/v1/accounts", async (route) => {
    if (mode === "account-timing") await new Promise((resolve) => globalThis.setTimeout(resolve, 120));
    return route.fulfill({ json: { items: populateAccounts ? [
      { accountId: "125", channel: "wecom", terminal: { name: longTerminalName }},
      { accountId: "126", channel: "wecom", terminal: null },
    ] : [], nextCursor: null } });
  });
  await accountsPage.route("**/api/mud/v1/work-account-name-config", async (route) => {
    const body = route.request().postDataJSON();
    accountNames.push(body);
    await delayedAccountConfig;
    if (mode === "account-timing") await new Promise((resolve) => globalThis.setTimeout(resolve, 180));
    if (rejectAccountNames)
      return route.fulfill({
        status: 503,
        json: { code: "UNAVAILABLE", message: "合成失败", requestId: "synthetic" },
      });
    const ids = body.pageKey === "accounts" ? body.accountIds : [body.accountId];
    return route.fulfill({ json: {
      pageKey: body.pageKey,
      pageUrl: origin + (body.pageKey === "accounts" ? "/workspaces/1/accounts" : "/terminals"),
      source: "installation_binding", environment: "web",
      instanceId: "20", scopeVersion: "1", corpId: "synthetic-corp", agentId: "300",
      timestamp: Math.floor(Date.now() / 1000), nonceStr: "1".repeat(32),
      corpSignature: "a".repeat(40), agentSignature: "b".repeat(40),
      expiresAt: Date.now() + (mode === "account-timing" ? 2400 : 60000),
      references: ids.map((accountId) => ({
        accountId, userId: accountId === "125" ? "synthetic-userid" : "synthetic-userid-b",
        type: "userName",
      })),
      nextCursor: null,
    } });
  });
  await accountsPage.goto(origin + "/workspaces/1/accounts");
  await expect(accountsPage.getByRole("heading", { name: "还没有工作账号" })).toBeVisible();
  assert.deepEqual(accountSdkRequests, []);
  populateAccounts = true;
  await accountsPage.getByRole("button", { name: "刷新账号" }).click();
  try {
    await expect.poll(() => accountNames.length).toBe(1);
    await expect.poll(() => accountSdkRequests.length).toBe(2);
    assert.equal(await accountsPage.evaluate(() => typeof globalThis.WWOpenData), "undefined");
  } finally {
    releaseNameConfig();
  }
  await expect(accountsPage.getByText("暂时无法取得企微通讯录的页面配置。")).toBeVisible();
  rejectAccountNames = false;
  await accountsPage.getByRole("button", { name: "重试姓名", exact: true }).click();
  await expect(accountsPage.getByRole("heading", { name: "合成成员甲" })).toBeVisible();
  await expect(accountsPage.getByText("暂时无法取得企微通讯录的页面配置。")).toHaveCount(0);
  await expect(accountsPage.getByRole("heading", { name: "合成成员乙" })).toBeVisible();
  assert.ok(await accountsPage.evaluate(() =>
    globalThis.performance.getEntriesByName("maia.wecom.names.accounts.first-name").length === 1));
  for (const width of [1440, 390, 320]) {
    await accountsPage.setViewportSize({ width, height: 920 });
    const list = accountsPage.getByRole("region", { name: "工作账号" }).getByRole("list");
    const rows = await list.getByRole("listitem").evaluateAll((items) =>
      items.map((item) => {
        const { x, top, bottom, width, right } = item.getBoundingClientRect();
        const fields = [...item.querySelectorAll("h2, .status-text, p, button")]
          .map((field) => {
            const { x, top, bottom, width, right } = field.getBoundingClientRect();
            return { x, top, bottom, width, right };
          });
        return { x, top, bottom, width, right, fields };
      }),
    );
    assert.ok(rows[1].top >= rows[0].bottom);
    assert.equal(rows[0].x, rows[1].x);
    assert.equal(rows[0].width, rows[1].width);
    for (const { fields, right } of rows) {
      assert.equal(fields.length, 4);
      assert.ok(fields.every((field) => field.width > 0 && field.right <= right));
      if (width === 1440) {
        assert.ok(fields.slice(1).every((field, index) => field.x >= fields[index].right));
        const center = (field) => (field.top + field.bottom) / 2;
        assert.ok(fields.every((field) => Math.abs(center(field) - center(fields[0])) <= 1));
      } else {
        const [identity, status, metadata, action] = fields;
        assert.ok(identity.bottom <= status.top && identity.bottom <= metadata.top);
        assert.ok(action.top >= Math.max(status.bottom, metadata.bottom));
      }
    }
    await expect(list.getByTitle(longTerminalName)).toHaveText(longTerminalName);
    await expect(list.getByRole("button", { name: "查看状态" })).toHaveCount(2);
    assert.ok(await accountsPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await accountsPage.getByRole("link", { name: "终端", exact: true }).click();
  await accountsPage.getByRole("button", { name: "详情", exact: true }).click();
  const terminalName = accountsPage.getByRole("definition").filter({
    has: accountsPage.locator("ww-open-data"),
  });
  await expect(terminalName).toBeVisible();
  await expect.poll(() => terminalName.ariaSnapshot()).toContain("合成成员甲");
  await expect(accountsPage.getByRole("button", { name: "绑定企微账号" })).toHaveCount(0);
  assert.deepEqual(accountNames, [
    { pageKey: "accounts", accountIds: ["125", "126"] },
    { pageKey: "accounts", accountIds: ["125", "126"] },
    { pageKey: "terminal_binding", accountId: "125", terminalId: "101" },
  ]);
  assert.deepEqual([...accountSdkRequests].sort(), [
    "/open/js/jweixin-1.2.0.js",
    "/wwopen/js/jwxwork-1.0.0.js",
  ]);
  mode = "account-timing";
  await accountsPage.goto(origin + "/workspaces/1/accounts");
  await expect(accountsPage.getByRole("heading", { name: "合成成员甲" })).toBeVisible();
  const readAccountTiming = () => accountsPage.evaluate(() => {
    const prefix = "maia.wecom.names.accounts.";
    return Object.fromEntries(globalThis.performance.getEntriesByType("measure")
      .filter((entry) => entry.name.startsWith(prefix))
      .map((entry) => [entry.name.slice(prefix.length), Math.round(entry.duration)]));
  });
  const accountNameTimingMs = await readAccountTiming();
  const minimumTiming = {
    "account-list": 120, "name-config": 180, "sdk-queue": 0, "sdk-load": 0,
    "agent-config": 40, "browser-session": 35, "vue-mount": 0, "name-render": 65,
  };
  for (const [phase, minimum] of Object.entries(minimumTiming))
    assert.ok(accountNameTimingMs[phase] >= minimum - 1, JSON.stringify(accountNameTimingMs));
  assert.ok(Math.abs(accountNameTimingMs["first-name"] - Object.keys(minimumTiming)
    .reduce((sum, phase) => sum + accountNameTimingMs[phase], 0)) <= 5);
  await expect.poll(() => accountNames.length).toBe(5);
  await expect.poll(() => accountsPage.evaluate(() =>
    globalThis.__syntheticStages.filter((stage) => stage === "bind").length)).toBe(4);
  assert.deepEqual(await readAccountTiming(), accountNameTimingMs);
  mode = "bound-active";
  await accountsPage.route("**/api/mud/v1/accounts/126/readiness", (route) => route.fulfill({ json: {
    accountId: "126", terminal: { name: "末页办公终端", connection: "online", lastSeenAt: null,
      runtime: { state: "passed", reason: null, observedAt: null } },
    login: { state: "signed_out", observedAt: null },
  } }));
  await checkCursorPages(accountsPage, {
    apiPath: "/api/mud/v1/accounts", refresh: "刷新账号", backLabel: "返回账号",
    openDetail: accountsPage.getByRole("listitem").filter({ hasText: "末页办公终端" }).getByRole("button", { name: "查看状态" }),
    detailFact: accountsPage.getByRole("region", { name: "账号状态" }).getByText("末页办公终端", { exact: true }),
    firstItem: { accountId: "125", channel: "wecom", terminal: { name: "首页办公终端" } },
    nextItem: { accountId: "126", channel: "wecom", terminal: { name: "末页办公终端" } },
    firstRecord: accountsPage.getByText("首页办公终端", { exact: true }),
    nextRecord: accountsPage.getByText("末页办公终端", { exact: true }),
  });
  await accountsPage.close();

  mode = "bound-active";
  const taskAccountsPage = await context.newPage();
  const taskAccountRequests = [];
  await taskAccountsPage.route("**/api/mud/v1/accounts", (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }));
  await taskAccountsPage.route("**/api/mint/v1/fixed-tasks?*", (route) => route.fulfill({ json: { totalCount: 1, needsAttentionCount: 0, items: [{
    taskId: "501", name: "合成任务", type: "fixed_test_send", accountId: "125", status: "queued",
    createdAt: "2026-12-05T08:00:00.000Z", expiresAt: "2026-12-05T08:15:00.000Z",
  }] } }));
  await taskAccountsPage.route("**/api/mint/v1/execution-tasks*",route=>route.fulfill({json:{items:[]}}));
  await taskAccountsPage.route("**/api/mud/v1/automation-assets*",route=>route.fulfill({json:{items:[]}}));
  await taskAccountsPage.route("**/api/mint/v1/fixed-tasks/options{,?*}", (route) => route.fulfill({ json: {
    accounts: [], flowAccounts: [{ accountId: "125", label: "合成备用名称" }],
    types: [{ type: "fixed_test_send", label: "固定测试发送", recipient: "企鹅", text: "maia 任务实测" }],
  } }));
  await taskAccountsPage.route("**/api/mud/v1/work-account-name-config", (route) => {
    const input = route.request().postDataJSON();
    taskAccountRequests.push(input);
    return route.fulfill({ json: {
      pageKey: "fixed_tasks", pageUrl: origin + "/workspaces/1/fixed-tasks",
      source: "installation_binding", environment: "web",
      instanceId: "20", scopeVersion: "1", corpId: "synthetic-corp", agentId: "300",
      timestamp: Math.floor(Date.now() / 1000), nonceStr: "1".repeat(32),
      corpSignature: "a".repeat(40), agentSignature: "b".repeat(40), expiresAt: Date.now() + 60000,
      references: [{ accountId: "125", userId: "synthetic-userid", type: "userName" }], nextCursor: null,
    } });
  });
  await taskAccountsPage.goto(origin + "/workspaces/1/fixed-tasks");
  await expect(taskAccountsPage.getByRole("cell", { name: "合成成员甲" })).toBeVisible();
  await taskAccountsPage.getByRole("button", { name: "创建任务" }).click();
  const publishAccount = taskAccountsPage.getByRole("group", { name: "执行账号" });
  await publishAccount.getByRole("radio", { name: /合成成员甲/ }).check();
  assert.ok(taskAccountRequests.length >= 2);
  assert.ok(taskAccountRequests.every(({ pageKey, accountIds }) =>
    pageKey === "fixed_tasks" && accountIds.join(",") === "125"));
  await taskAccountsPage.getByRole("button", { name: "关闭" }).click();
  const taskRecord = {
    type: "fixed_test_send", accountId: "125", status: "queued",
    createdAt: "2026-12-05T08:00:00.000Z", expiresAt: "2026-12-05T08:15:00.000Z",
  };
  await taskAccountsPage.route("**/api/mint/v1/fixed-tasks/502{,?*}", (route) => route.fulfill({ json: {
    taskId: "502", status: "queued", todo: { todoId: "602", status: "queued", reason: "retry_wait" },
    execution: { executionId: "702", status: "failed", startedAt: null },
  } }));
  await checkCursorPages(taskAccountsPage, {
    apiPath: "/api/mint/v1/fixed-tasks", refresh: "刷新任务", backLabel: "返回任务列表",
    openDetail: taskAccountsPage.getByRole("link", { name: "末页任务" }),
    detailFact: taskAccountsPage.getByRole("heading", { name: "末页任务" }),
    firstItem: { ...taskRecord, taskId: "501", name: "首页任务" },
    nextItem: { ...taskRecord, taskId: "502", name: "末页任务" },
    firstRecord: taskAccountsPage.getByRole("rowheader", { name: "首页任务" }),
    nextRecord: taskAccountsPage.getByRole("rowheader", { name: "末页任务" }),
  });
  await taskAccountsPage.close();

  // TC-SAGE-009: a signed-in overview prepares the exact accounts URL in the
  // background. The account page still reads its own authorized rows.
  mode = "bound-active";
  const warmPage = await context.newPage();
  let currentIds = ["125"];
  let preparedIds;
  let prepareGate;
  const signedAccountSets = [];
  const foregroundAccountSets = [];
  let accountReads = 0;
  let rejectWarmup = false;
  let warmSdkDownloads = 0;
  warmPage.on("request", (request) => {
    const { hostname, pathname } = new URL(request.url());
    if (hostname === "res.wx.qq.com" || pathname === "/wwopen/js/jwxwork-1.0.0.js")
      warmSdkDownloads++;
  });
  await warmPage.route("**/api/mud/v1/accounts", (route) => {
    accountReads++;
    return route.fulfill({ json: { items: currentIds.map((accountId) => ({
      accountId, channel: "wecom", terminal: { name: "合成终端" },
    })), nextCursor: null } });
  });
  await warmPage.route("**/api/mud/v1/work-account-name-config", async (route) => {
    const { accountIds } = route.request().postDataJSON();
    if (route.request().headers()["x-maia-name-preparation"] === "1") {
      preparedIds = undefined;
      signedAccountSets.push(accountIds);
      if (rejectWarmup)
        return route.fulfill({ status: 403, json: { code: "FORBIDDEN", message: "合成拒绝" } });
      const foregroundCount = foregroundAccountSets.length;
      await (prepareGate ?? new Promise((resolve) => globalThis.setTimeout(resolve, 800)));
      if (foregroundAccountSets.length === foregroundCount) preparedIds = accountIds;
      return route.fulfill({ status: 204 });
    }
    foregroundAccountSets.push(accountIds);
    const prepared = JSON.stringify(preparedIds) === JSON.stringify(accountIds);
    preparedIds = undefined;
    // A live scope check is required for both regular reads and warmed reads.
    await new Promise((resolve) => globalThis.setTimeout(resolve, 100));
    if (!prepared) {
      signedAccountSets.push(accountIds);
      await new Promise((resolve) => globalThis.setTimeout(resolve, 800));
    }
    return route.fulfill({ json: {
      pageKey: "accounts", pageUrl: origin + "/workspaces/1/accounts",
      source: "installation_binding", environment: "web",
      instanceId: "20", scopeVersion: "1", corpId: "synthetic-corp", agentId: "300",
      timestamp: Math.floor(Date.now() / 1000), nonceStr: "1".repeat(32),
      corpSignature: "a".repeat(40), agentSignature: "b".repeat(40), expiresAt: Date.now() + 60000,
      references: accountIds.map((accountId) => ({
        accountId, userId: accountId === "125" ? "synthetic-userid" : "synthetic-userid-b",
        type: "userName",
      })), nextCursor: null,
    } });
  });
  const beforeLoginNameResponse = (status) => warmPage.waitForResponse(
    (response) => response.url().endsWith("/work-account-name-config") && response.status() === status,
    { timeout: 5000 },
  );
  let prepared = beforeLoginNameResponse(204);
  await warmPage.goto(origin + "/");
  await (await prepared).finished();
  assert.equal(new URL(warmPage.url()).pathname, "/");
  assert.deepEqual(signedAccountSets, [["125"]]);
  assert.equal(await warmPage.evaluate(() => typeof globalThis.WWOpenData), "undefined");
  await warmPage.getByRole("link", { name: "账号", exact: true }).click();
  await expect(warmPage.getByRole("heading", { name: "合成成员甲" })).toBeVisible();
  assert.equal(accountReads, 2);
  assert.equal(signedAccountSets.length, 1);
  assert.deepEqual(foregroundAccountSets, [["125"]]);
  const firstNameMs = () => warmPage.evaluate(() => Math.round(globalThis.performance
    .getEntriesByName("maia.wecom.names.accounts.first-name")[0].duration));
  const preparedNameMs = await firstNameMs();
  await warmPage.getByRole("button", { name: "刷新账号", exact: true }).click();
  await expect(warmPage.getByRole("heading", { name: "合成成员甲" })).toBeVisible();
  assert.equal(signedAccountSets.length, 2);
  const onDemandNameMs = await firstNameMs();
  assert.ok(onDemandNameMs - preparedNameMs >= 500, JSON.stringify({ preparedNameMs, onDemandNameMs }));

  const previousSignatures = signedAccountSets.length;
  let releaseWarmup;
  prepareGate = new Promise((resolve) => { releaseWarmup = resolve; });
  const requested = warmPage.waitForRequest((request) =>
    request.url().endsWith("/work-account-name-config") &&
    request.headers()["x-maia-name-preparation"] === "1", { timeout: 5000 });
  await warmPage.goto(origin + "/");
  await requested;
  try {
    await warmPage.getByRole("link", { name: "账号", exact: true }).click();
    await expect(warmPage.getByRole("heading", { name: "合成成员甲" })).toBeVisible();
  } finally {
    const finished = beforeLoginNameResponse(204);
    releaseWarmup();
    prepareGate = undefined;
    await (await finished).finished();
  }
  assert.equal(signedAccountSets.length, previousSignatures + 2);

  prepared = beforeLoginNameResponse(204);
  await warmPage.goto(origin + "/");
  await (await prepared).finished();
  currentIds = ["126"];
  await warmPage.getByRole("link", { name: "账号", exact: true }).click();
  await expect(warmPage.getByRole("heading", { name: "合成成员乙" })).toBeVisible();
  assert.deepEqual(signedAccountSets.slice(-2), [["125"], ["126"]]);
  await expect(warmPage.getByRole("heading", { name: "合成成员甲" })).toHaveCount(0);

  rejectWarmup = true;
  const denied = beforeLoginNameResponse(403);
  const previousDownloads = warmSdkDownloads;
  await warmPage.goto(origin + "/");
  await (await denied).finished();
  assert.equal(warmSdkDownloads, previousDownloads);
  await expect(warmPage.getByRole("link", { name: "账号", exact: true })).toBeVisible();
  rejectWarmup = false;
  await warmPage.getByRole("link", { name: "账号", exact: true }).click();
  await expect(warmPage.getByRole("heading", { name: "合成成员乙" })).toBeVisible();
  await warmPage.close();
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      result: "passed",
      syntheticOnly: true,
      browser: "Chrome",
      creates,
      cookieRequests,
      boundConfigRequests,
      accountNameTimingMs,
      loginNameWarmupMs: { prepared: preparedNameMs, onDemand: onDemandNameMs },
      cases:
        "popup close/reopen/source replacement, source/origin, no-code result, init-before-mount, error/update, scope/revocation, wrong corporation, expiry, missing loginSuite, empty/mobile, isolated browser, repeated bound renewal, expiry during pending renewal, cancellation, denied renewal, PC session loss, contact reread on a verified scope change, safe member failure-stage text, and official department names with filtered member pagination",
    }),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(outDir, { recursive: true, force: true });
}
