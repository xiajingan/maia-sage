// TC-SAGE-013 真实 Chrome 和生成的 Mud 客户端，使用隔离合成数据。
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkPluginInstallation({ page, origin, sample }) {
  page.setDefaultTimeout(8000);
  const plugin = {
    id: "follow-up",
    source: "local",
    ownerWorkspaceId: "1",
    ownerUserId: null,
    releaseId: "11",
    accessRevision: "1",
    grants: [{ workspaceId: "1", includeDescendants: true }],
    publishedVersion: 3,
    versionLabel: null,
    hasDraft: false,
    canManage: true,
    actionCount: 0,
    resourceCount: 0,
  };
  const detail = () => ({ ...plugin, actions: [], resources: [] });
  const row = {
    terminalId: "101",
    epoch: "7",
    revision: "2",
    desiredVersion: 3,
    installationId: "21",
    operation: "install",
    state: "installed",
  };
  const posts = [];
  let deny = false;
  let member = false;
  let sharing = {
    ownerWorkspaceId: "1",
    ownerUserId: null,
    revision: "a".repeat(64),
    grants: [{ workspaceId: "1", includeDescendants: true }],
  };
  await page.route("**/api/mud/v1/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    assert.equal(req.headers().authorization, "Bearer browser-fixture");
    const ok = (json) => route.fulfill({ json });
    if (req.method() === "POST") posts.push(url.pathname);
    switch (url.pathname.replace("/api/mud/v1", "")) {
      case "/session":
        return ok({
          rootWorkspace: { id: "1", name: "华东公司" },
          user: { id: "2", loginName: "lin" },
          membership: { role: member ? "member" : "manager" },
          accessContextVersion: "1",
        });
      case "/workspaces/1/members":
        return ok({
          items: [{ userId: "42", loginName: "li", role: "member" }],
          nextCursor: null,
        });
      case "/terminals":
        return ok({ items: [sample], nextCursor: null });
      case "/terminals/101/sharing":
        if (req.method() === "PUT") {
          assert.deepEqual(req.postDataJSON(), {
            revision: sharing.revision,
            ownerUserId: null,
            grants: [{ userId: "42", includeDescendants: false }],
          });
          sharing = {
            ...sharing,
            ...req.postDataJSON(),
            revision: "b".repeat(64),
          };
        }
        return ok(sharing);
      case "/work-plugins":
        return ok({ items: member ? [] : [plugin], nextCursor: null });
      case "/work-plugins/follow-up":
        return ok(detail());
      case "/work-plugins/follow-up/sync":
        if (deny)
          return route.fulfill({
            status: 403,
            json: {
              code: "FORBIDDEN",
              requestId: "synthetic",
              message: "禁止访问",
              recovery: "query_original",
            },
          });
        if (req.method() === "POST") {
          assert.deepEqual(req.postDataJSON(), {
            workspaceId: "1",
            terminalId: "101",
          });
          return ok({ ...row, actualVersion: 3, ready: true });
        }
        assert.equal(url.searchParams.get("workspaceId"), "1");
        return ok(
          url.searchParams.has("cursor")
            ? {
                items: [
                  {
                    ...row,
                    terminalId: "102",
                    state: "removing",
                    operation: "remove",
                    desiredVersion: null,
                    actualVersion: 2,
                    ready: false,
                  },
                ],
                nextCursor: null,
              }
            : { items: [row], nextCursor: "next" },
        );
      case "/work-plugins/follow-up/access": {
        const body = req.postDataJSON();
        assert.equal(body.accessRevision, "1");
        assert.deepEqual(body.grants, [
          { userId: "42", includeDescendants: false },
        ]);
        plugin.grants = body.grants;
        plugin.accessRevision = "2";
        return ok(detail());
      }
      default:
        return route.fulfill({ status: 404, json: {} });
    }
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(origin + "/terminals");
  const sync = page.getByRole("link", { name: "插件自动同步", exact: true });
  await expect(sync).toBeVisible();
  await expect(button("Plugin 安装状态")).toHaveCount(0);
  await button("详情").click();
  await button("查看归属与使用范围").click();
  await page.getByLabel("共享对象类型 1").selectOption("user");
  await page.getByLabel("用户编号 1").fill("42");
  await button("保存终端使用范围").click();
  await expect.poll(() => sharing.revision).toBe("b".repeat(64));
  await sync.click();

  await page.getByRole("link", { name: "查看工作插件 follow-up" }).click();
  const table = page.getByRole("table", { name: "终端同步状态" });
  await expect(table).toContainText("安装成功");
  await expect(table).not.toContainText("版本已加载");
  await button("更多终端").click();
  await expect(table).toContainText("移除中");
  await button("重新核对终端 101").click();
  await expect(table).toContainText("版本已加载");
  await button("调整使用范围").click();
  await page.getByLabel("共享对象类型 1").selectOption("user");
  await page.getByLabel("用户编号 1").fill("42");
  await button("确认使用范围").click();
  await expect(page.getByRole("region", { name: "插件管理" })).toContainText(
    "用户 42",
  );
  await expect(table).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= globalThis.innerWidth + 1,
    ),
  );
  deny = true;
  await button("刷新状态").click();
  await expect(table).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("无权查看");
  member = true;
  await page.goto(origin + "/workspaces/1/plugins");
  await button("新建插件").click();
  await expect(page.getByRole("dialog")).toContainText("你个人");
  assert.deepEqual(posts, [
    "/api/mud/v1/work-plugins/follow-up/sync",
    "/api/mud/v1/work-plugins/follow-up/access",
  ]);
  console.log(
    "TC-SAGE-013 自动同步、分页、重新核对、点名共享、撤权与窄屏检查通过",
  );
}
