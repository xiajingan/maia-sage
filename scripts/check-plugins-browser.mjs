import {checkCatalog} from "./check-work-catalog-browser.mjs"
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import {checkWork,common,environment} from "./check-work-plugins-browser.mjs"
import { checkPluginAuthoring } from "./check-plugin-authoring-browser.mjs";

const outDir = await mkdtemp(join(tmpdir(), "sage-plugins-browser-"));
const server = createServer(async (request, response) => {
  const path = request.url;
  if (/^\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(js|css)$/.test(path)) {
    response.setHeader(
      "Content-Type",
      path.endsWith(".js") ? "text/javascript" : "text/css",
    );
    response.end(await readFile(join(outDir, path.slice(1))));
    return;
  }
  response.setHeader("Content-Type", "text/html");
  response.end(
    path === "/prototype"
      ? await readFile(
          new URL("../docs/prototypes/plugins.html", import.meta.url),
        )
      : '<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="app"></div><script type="module" src="/fixture.js"></script></html>',
  );
});

const operation = {
  id: "publish-group-announcement",
  version: 1,
  name: "发布工作群公告并核对指定工作空间的发布结果",
  description: "将指定内容发布到当前企微实例中的获准工作群。",
  application: "wecom",
  implementation: "wecom.publish-group-announcement",
  inputSchema: {
    type: "object",
    properties: { announcement: { type: "string" } },
  },
  outputSchema: {
    type: "object",
    properties: { confirmed: { type: "boolean" } },
  },
};
const signed = {
  id: "wecom-group-management",
  version: 2,
  minCeltVersion: "1.12.0",
  digest: "4".repeat(64),
  state: "registered",
  source: "signed",
  canManage: true,
  operations: [
    operation,
    { ...operation, id: "lookup-group", name: "查询目标工作群" },
  ],
  actions: [{ id: "publish-notice", version: 1, file: "notice.json" }],
  resources: [
    {
      id: "group-search-region",
      version: 1,
      type: "region",
      file: "region.json",
    },
  ],
};
const builtin = {
  ...signed,
  id: "wecom-default",
  version: 1,
  source: "builtin",
  state: "enabled",
  canManage: false,
};
const bundle = { manifest: "e30=", signature: "A".repeat(86), files: {} };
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
  currentUserWecomBound: true,
  sync: "partial",
  archive: "not_enabled",
  terminal: "not_configured",
  scope: {
    authority: "member",
    basis: "member_self",
    member: { namespace: "wecom.open_userid", id: "synthetic-member" },
    completeness: "verified",
    lastTrustedAt: 1800000000000,
  },
};
const error = (code) => ({
  code,
  message: "合成错误",
  requestId: "test",
  recovery: "none",
});
let browser;
try {
  await build({
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: false,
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
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const errors = [];
  page.on("pageerror", (exception) => errors.push(exception.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().startsWith("Failed to load resource:")
    )
      errors.push(message.text());
  });
  let role = "manager";
  let pluginMode = "empty";
  let installed = null;
  let registration = "invalid";
  let attempts = 0;
  let operationMode = "unavailable";
  const operationQueries = [];
  await page.route("**/api/mud/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const routePath = url.pathname.replace("/api/mud/v1", "");
    assert.equal(request.headers().authorization, "Bearer browser-fixture");
    if (routePath === "/session")
      return route.fulfill({
        json: {
          rootWorkspace: { id: "1", name: "合成个人空间" },
          user: { id: "2", loginName: "operator" },
          membership: { role },
          accessContextVersion: "1",
        },
      });
    if (routePath === "/workspaces/1/members") {
      assert.equal(role, "manager");
      return route.fulfill({ json: { items: [], nextCursor: null } });
    }
    if (routePath === "/plugins" && request.method() === "GET") {
      assert.equal(url.searchParams.get("workspaceId"), "1");
      if (pluginMode === "unavailable")
        return route.fulfill({ status: 503, json: error("UNAVAILABLE") });
      return route.fulfill({
        json: {
          items: [
            ...(pluginMode === "populated" ? [builtin] : []),
            ...(installed
              ? [{ ...installed, canManage: role === "manager" }]
              : []),
          ],
        },
      });
    }
    if (routePath === "/plugins" && request.method() === "POST") {
      attempts++;
      if (registration === "duplicate-key") {
        assert.match(request.postData(), /"files"\s*:\s*\{\}\s*,\s*"files"\s*:/);
        return route.fulfill({ status: 400, json: error("INVALID_INPUT") });
      }
      assert.deepEqual(request.postDataJSON(), { workspaceId: "1", bundle });
      if (registration === "invalid")
        return route.fulfill({
          status: 400,
          json: error("PLUGIN_SIGNATURE_INVALID"),
        });
      if (registration === "duplicate")
        return route.fulfill({
          status: 409,
          json: error("PLUGIN_VERSION_EXISTS"),
        });
      installed = signed;
      return route.fulfill({ status: 201, json: installed });
    }
    if (routePath === "/plugins/wecom-group-management/versions/2/enable") {
      assert.equal(request.method(), "POST");
      assert.deepEqual(request.postDataJSON(), { workspaceId: "1" });
      installed = { ...signed, state: "enabled" };
      return route.fulfill({ json: installed });
    }
    if (routePath === "/workspaces/1/channel-app-instances")
      return route.fulfill({ json: { items: [instance], nextCursor: null } });
    if (/^\/workspaces\/1\/channel-app-instances\/2[01]$/.test(routePath))
      return route.fulfill({
        json: { ...instance, instanceId: routePath.slice(-2) },
      });
    if(routePath==="/work-plugins")return route.fulfill({json:{items:[],nextCursor:null}})
    if (routePath === "/work-plugins/operations") {
      assert.equal(request.method(), "GET");
      assert.equal(url.searchParams.get("workspaceId"), "1");
      operationQueries.push(url.searchParams.get("instanceId"));
      if (operationMode === "unavailable")
        return route.fulfill({ status: 503, json: error("UNAVAILABLE") });
      if (operationMode === "denied")
        return route.fulfill({ status: 403, json: error("FORBIDDEN") });
      return route.fulfill({
        json: {
          items:
            operationMode === "empty"
              ? []
              : [common,environment],
        },
      });
    }
    return route.fulfill({ status: 404, json: error("NOT_FOUND") });
  });

  const button = (name) => page.getByRole("button", { name, exact: true });
  const catalogUrl = `${origin}/workspaces/1/plugin-versions`;
  const versionUrl = `${origin}/workspaces/1/plugins/${signed.id}/versions/2`;
  const versionLink = page.getByRole("link", {
    name: `查看版本 ${signed.id} · v2`,
  });
  const setPackage = (contents = JSON.stringify(bundle)) =>
    page.getByLabel("签名插件包").setInputFiles({
      name: "official-plugin.json",
      mimeType: "application/json",
      buffer: Buffer.from(contents),
    });

  page.setDefaultTimeout(3500)
  await checkCatalog(page,origin)
  await checkWork(page,origin)

  // TC-SAGE-011
  await page.goto(origin);
  await page
    .getByRole("navigation", { name: "工作空间" })
    .getByRole("link", { name: "工作插件", exact: true })
    .click();
  await page.getByRole("link",{name:"签名包登记与历史版本"}).click();
  await expect(
    page.getByText("当前工作空间暂无可查看的插件版本。"),
  ).toBeVisible();
  await button("登记插件版本").click();
  await expect(page.getByLabel("签名插件包")).toBeFocused();
  registration = "duplicate-key";
  const rawBundle = JSON.stringify(bundle).replace('"files":{}', '"files":{}, "files":{}');
  await setPackage(rawBundle);
  await button("登记").click();
  await expect(page.getByRole("alert")).toHaveText("插件包格式、大小或内容不符合要求。");
  registration = "invalid";
  await setPackage();
  await button("登记").click();
  await expect(page.getByRole("alert")).toHaveText(
    "插件包没有有效的 Maia 官方签名。",
  );
  assert.equal(installed, null);
  pluginMode = "populated";
  registration = "success";
  await button("登记").click();
  await expect(page).toHaveURL(versionUrl);
  await expect(
    page.getByRole("heading", { name: `${signed.id} · v2` }),
  ).toBeFocused();
  await expect(page.getByText("未启用", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "版本信息" }).getByText("1.12.0"),
  ).toBeVisible();
  await expect(
    page.getByText("group-search-region · v1 · 识别区域"),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "版本内容" })
    .getByRole("link", { name: "Resource", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("heading", { name: "Resource", exact: true }),
  ).toBeFocused();
  await page.getByText(operation.name + " · v1").click();
  await page
    .locator("details[open]")
    .getByText("输入与输出", { exact: true })
    .click();
  await expect(
    page.locator("details[open] > pre").getByText(/"announcement"/),
  ).toBeVisible();
  await button("启用此版本").click();
  await expect(page.getByText("已启用", { exact: true })).toBeVisible();
  await button("返回签名包列表").click();
  await expect(versionLink).toBeFocused();
  await expect(page.getByText("随 Celt 内置")).toBeVisible();
  await button("登记插件版本").click();
  await setPackage();
  registration = "duplicate";
  await button("登记").click();
  await expect(page.getByRole("alert")).toHaveText("该版本已存在。");
  assert.equal(attempts, 4);

  role = "member";
  pluginMode = "unavailable";
  await page.goto(catalogUrl);
  await expect(page.getByRole("alert")).toHaveText("暂时无法读取插件目录。");
  pluginMode = "populated";
  await button("重试读取").click();
  await expect(versionLink).toBeVisible();
  await expect(page.getByRole("region", { name: "签名包与历史版本", exact: true })).toBeFocused();
  await expect(button("登记插件版本")).toHaveCount(0);
  await versionLink.click();
  await expect(
    page.getByRole("region", { name: "版本信息" }).getByText("1.12.0"),
  ).toBeVisible();
  await expect(button("启用此版本")).toHaveCount(0);
  await page.goto(`${origin}/workspaces/3/plugins`);
  await expect(page.getByRole("alert")).toHaveText(
    "当前无权查看工作插件。",
  );

  // TC-SAGE-012
  role = "manager";
  await page.goto(`${origin}/workspaces/1/wecom`);
  const scoped=()=>page.getByRole("link",{name:"查看可用操作",exact:true}).click()
  await scoped()
  const section = page.getByRole("region", { name: "可用操作目录" });
  await expect(section.getByRole("alert")).toHaveText(
    /暂时无法读取可用操作。\s*重试读取/,
  );
  operationMode = "populated";
  await button("重试读取").click();
  await expect(section).toBeFocused();
  await section.getByText("图像定位 · v1").click()
  await expect(section.getByText("通用",{exact:true})).toBeVisible()
  await expect(section.getByText("企微专属",{exact:true})).toBeVisible()
  await page.setViewportSize({width:360,height:760})
  await page.evaluate(()=>document.documentElement.style.fontSize="125%")
  const detail = section.getByRole("dialog", {name:/图像定位/})
  await expect(detail.getByText("$step_id.output.match")).toBeVisible()
  await expect(detail.getByText("0.8 至 1", {exact:false})).toBeVisible()
  assert.equal(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth),true)
  await detail.getByRole("button",{name:"关闭"}).click()
  await expect(detail).toHaveCount(0)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360)
  operationMode = "empty";
  await page.goto(`${origin}/workspaces/1/wecom/instances/21`);
  await scoped()
  await expect(section).toContainText("暂无可见操作。");
  operationMode = "denied";
  await page.goto(`${origin}/workspaces/1/wecom/instances/20`);
  await scoped()
  await expect(section.getByRole("alert")).toHaveText(
    "当前无权查看可用操作。",
  );
  await expect(section.getByText(operation.name, { exact: false })).toHaveCount(
    0,
  );
  assert.deepEqual(operationQueries, ["20", "20", "21", "20"]);

  await page.goto(`${origin}/prototype`);
  await expect(
    page.getByRole("heading", { name: "工作插件", exact: true }),
  ).toBeVisible();
  await page.getByLabel("预览状态").selectOption("wecom");
  await expect(
    page.getByRole("heading", { name: "可用操作" }),
  ).toBeVisible();
  const authoringPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  authoringPage.on("pageerror", exception => errors.push(exception.message));
  try {
    await checkPluginAuthoring({ page: authoringPage, origin });
  } finally {
    await authoringPage.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "TC-SAGE-011、TC-SAGE-012、TC-SAGE-017：Chrome 插件目录、版本写入、企微 Operation、窄屏与原型通过",
  );
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(outDir, { recursive: true, force: true });
}
