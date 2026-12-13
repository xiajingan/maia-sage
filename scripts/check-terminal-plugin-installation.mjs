// TC-SAGE-013 — 真实 Chrome 与生成 Mud 客户端，服务响应使用隔离合成数据。
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkPluginInstallation({ page, origin, sample }) {
  const plugin = {
    id: "wecom-enterprise",
    version: 2,
    minCeltVersion: "2.3.0",
    digest: "2".repeat(64),
    state: "enabled",
    source: "signed",
    canManage: true,
    operations: [
      {
        id: "validate",
        version: 1,
        name: "核对企微工作区",
        description: "核对当前工作区。",
        application: "wecom",
        implementation: "wecom.validate",
        inputSchema: {},
        outputSchema: {},
      },
    ],
    actions: [],
    resources: [],
  };
  const terminals = [
    {
      terminalId: "101",
      displayName: "徐汇店前台营业终端",
      celtVersion: "2.3.1",
    },
    { terminalId: "102", displayName: "仅可查看的终端", celtVersion: "2.3.1" },
    {
      terminalId: "103",
      displayName: "浦东店客服终端",
      connection: "offline",
      celtVersion: "2.3.0",
    },
    { terminalId: "104", displayName: "静安店备用终端", celtVersion: "2.1.0" },
  ].map((terminal) => ({
    ...sample,
    ...terminal,
    access: {
      state: "registered",
      version: 1,
      allowedActions: terminal.terminalId === "102" ? [] : ["pause", "revoke"],
    },
  }));
  const installation = (terminalId, installationId, state, fields = {}) => ({
    terminalId,
    installationId,
    state,
    manifestDigest: plugin.digest,
    pluginId: plugin.id,
    pluginVersion: plugin.version,
    minCeltVersion: plugin.minCeltVersion,
    ...fields,
  });
  const previous = installation("102", "302", "installed", {
    actualPluginVersion: 2,
  });
  const failed = installation("101", "301", "failed", {
    reason: "asset_integrity_invalid",
    actualPluginVersion: 1,
  });
  const waitingConnection = installation("103", "303", "pending");
  const waitingClient = installation("104", "304", "waiting_client", {
    reason: "client_upgrade_required",
    actualPluginVersion: 1,
  });
  let firstPage = [previous];
  let secondPage = [];
  let deny = false;
  const posts = [];
  const progressQueries = [];
  await page.route("**/api/mud/v1/**", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    assert.equal(req.headers().authorization, "Bearer browser-fixture");
    switch (url.pathname) {
      case "/api/mud/v1/session":
        return route.fulfill({
          json: {
            rootWorkspace: { id: "1", name: "华东公司" },
            user: { id: "2", loginName: "lin" },
            membership: { role: "manager" },
            accessContextVersion: "1",
          },
        });
      case "/api/mud/v1/workspaces/1/members":
        return route.fulfill({ json: { items: [], nextCursor: null } });
      case "/api/mud/v1/terminals":
        return route.fulfill({
          json: url.searchParams.has("cursor")
            ? { items: terminals.slice(2), nextCursor: null }
            : { items: terminals.slice(0, 2), nextCursor: "terminal-next" },
        });
      case "/api/mud/v1/plugins":
        assert.equal(url.searchParams.get("workspaceId"), "1");
        return route.fulfill({
          json: {
            items: [
              plugin,
              { ...plugin, version: 3, state: "registered" },
              { ...plugin, id: "wecom-default", source: "builtin" },
            ],
          },
        });
      case "/api/mud/v1/plugins/wecom-enterprise/versions/2/installations": {
        assert.equal(url.searchParams.get("workspaceId"), "1");
        assert.equal(req.method(), "GET");
        const cursor = url.searchParams.get("cursor");
        progressQueries.push(cursor);
        if (deny)
          return route.fulfill({ status: 403, json: failure("FORBIDDEN") });
        return route.fulfill({
          json: cursor
            ? { items: secondPage, nextCursor: null }
            : {
                items: firstPage,
                nextCursor: secondPage.length ? "102" : null,
              },
        });
      }
      case "/api/mud/v1/plugins/wecom-enterprise/versions/2/install":
        assert.equal(req.method(), "POST");
        posts.push(req.postDataJSON());
        if (posts.length === 1 || posts.length === 4)
          return route.fulfill({ status: 503, json: failure("RETRYABLE") });
        if (posts.length === 2) {
          firstPage = [failed, previous];
          secondPage = [waitingConnection, waitingClient];
          return route.fulfill({
            json: { items: [failed, waitingConnection, waitingClient] },
          });
        }
        return route.fulfill({ status: 503, json: failure("RESULT_UNKNOWN") });
      default:
        return route.fulfill({ status: 404, json: failure("NOT_FOUND") });
    }
  });
  const failure = (code) => ({
    code,
    message: "合成错误",
    requestId: "synthetic",
    recovery: "query_original",
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const terminal = (id) => page.locator(`article[data-terminal-id="${id}"]`);
  const progress = page.getByRole("region", { name: "逐台安装状态" });
  const opens = button("Plugin 安装状态");

  await page.goto(origin + "/terminals");
  await opens.click();
  await expect(
    page.getByRole("heading", { name: "Plugin 安装", exact: true }),
  ).toBeFocused();
  const version = page.getByRole("combobox", { name: "Plugin 版本" });
  await expect(version.getByRole("option")).toHaveText([
    "请选择",
    "wecom-enterprise · v2",
  ]);
  await version.selectOption("wecom-enterprise:2");
  await expect(terminal("102").getByRole("checkbox")).toHaveCount(0);
  await terminal("102").getByRole("button", { name: "详情" }).click();
  await expect(terminal("102").getByText(/实际 Plugin\s*v2/)).toBeVisible();
  await terminal("101").getByRole("checkbox").check();
  await button("下一页").click();
  await terminal("103").getByRole("checkbox").check();
  await terminal("104").getByRole("checkbox").check();
  await expect(
    page.getByRole("list", { name: "已选择终端" }).getByRole("listitem"),
  ).toHaveCount(3);

  await button("安排安装").click();
  await expect(progress.getByText("当前安装请求有冲突，可以重试原操作。")).toBeVisible();
  await expect(button("安排安装")).toBeEnabled();
  await button("安排安装").click();
  await expect(progress.getByText("插件资产完整性校验失败")).toBeVisible();
  await expect(progress.getByText("等待上线后安装")).toBeVisible();
  await expect(
    progress.getByText("需要 Celt 2.3.0 或更新版本。"),
  ).toBeVisible();
  await expect(progress.getByText("Celt 2.1.0")).toBeVisible();
  assert.deepEqual(posts, [
    { workspaceId: "1", terminalIds: ["101", "103", "104"] },
    { workspaceId: "1", terminalIds: ["101", "103", "104"] },
  ]);
  const retry = button("重新安装 徐汇店前台营业终端");
  await retry.click();
  await expect(
    progress.getByText("提交结果待核对，请刷新原安装状态。"),
  ).toBeVisible();
  await expect(retry).toHaveCount(0);
  await expect(button("核对本次安装提交")).toBeFocused();
  await button("核对本次安装提交").click();
  assert.deepEqual(posts.at(-1), {
    workspaceId: "1",
    terminalIds: ["101"],
    retryInstallationIds: ["301"],
  });
  assert.equal(posts.length, 3);
  await expect(button("重试原安装提交")).toBeEnabled();
  await button("重试原安装提交").click();
  await expect(progress.getByText("当前安装请求有冲突，可以重试原操作。")).toBeVisible();
  assert.deepEqual(posts[3], posts[2]);

  firstPage = [
    installation("101", "401", "pending", {
      reason: "waiting_execution",
      actualPluginVersion: 1,
    }),
    previous,
  ];
  await button("核对本次安装提交").click();
  await expect(progress.getByText("等待当前执行结束", { exact: true })).toBeVisible();
  firstPage = [
    installation("101", "401", "installing", { actualPluginVersion: 1 }),
    previous,
  ];
  await button("刷新安装状态").click();
  await expect(progress.getByText("安装中", { exact: true })).toBeVisible();
  await expect(
    progress.getByText("已核对本次提交，请查看逐台安装状态。"),
  ).toBeVisible();
  firstPage = [
    installation("101", "401", "installed", { actualPluginVersion: 2 }),
    previous,
  ];
  await button("刷新安装状态").click();
  await expect(
    progress.getByText("实际 Plugin v2", { exact: true }),
  ).toHaveCount(2);
  await button("下一页安装状态").click();
  await expect(progress.getByText("等待 Celt 升级")).toBeVisible();
  await expect(button("返回首页")).toBeVisible();
  assert(progressQueries.includes("102"));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "175%";
  });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  deny = true;
  await button("刷新安装状态").click();
  await expect(progress.getByRole("alert")).toHaveText(
    "当前无权查看此版本的安装状态。",
  );
  await expect(progress.getByText("实际 Plugin v1")).toHaveCount(0);
  await button("关闭安装面板").click();
  await expect(opens).toBeFocused();
  console.log("TC-SAGE-013：终端安装跨页选择、进度、显式重试与未知核对通过");
}
