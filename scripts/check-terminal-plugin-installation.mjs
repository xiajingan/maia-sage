// TC-SAGE-013 真实 Chrome 和生成的 Mud 客户端，使用隔离合成数据。
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkTerminalSharing({ page, origin, sample }) {
  page.setDefaultTimeout(8000);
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
    switch (url.pathname.replace("/api/mud/v1", "")) {
      case "/session":
        return ok({
          rootWorkspace: { id: "1", name: "华东公司" },
          user: { id: "2", loginName: "lin" },
          membership: { role: "manager" },
          accessContextVersion: "1",
        });
      case "/workspaces/1/members":
        return ok({
          items: [{ userId: "42", loginName: "xiaoli", role: "member" }],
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
      default:
        return route.fulfill({ status: 404, json: {} });
    }
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(origin + "/terminals");
  const sync = page.getByRole("link", { name: "插件自动同步", exact: true });
  await expect(sync).toHaveCount(0);
  await expect(button("Plugin 安装状态")).toHaveCount(0);
  await button("详情").click();
  await button("查看归属与使用范围").click();
  await page.getByLabel("共享对象类型 1").selectOption("user");
  await page.getByLabel("用户编号 1").fill("42");
  await button("保存终端使用范围").click();
  await expect.poll(() => sharing.revision).toBe("b".repeat(64));
}
