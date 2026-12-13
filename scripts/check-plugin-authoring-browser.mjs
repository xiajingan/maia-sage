// TC-SAGE-014 TC-SAGE-015 — Chrome、生成客户端及隔离合成的 Mud 响应。
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkPluginAuthoring({ page, origin }) {
  const operation = {
    id: "verify-draft",
    version: 1,
    name: "核对企微草稿",
    description: "核对当前会话的草稿。",
    application: "wecom",
    implementation: "wecom.verify-draft",
    inputSchema: {
      type: "object",
      required: ["recipient", "region"],
      properties: {
        recipient: { type: "string", title: "联系人" },
        region: {
          type: "object",
          title: "搜索区域",
          properties: {
            bounds: {
              type: "array",
              minItems: 4,
              maxItems: 4,
              items: { type: "integer" },
            },
          },
          required: ["bounds"],
          additionalProperties: false,
        },
        threshold: { type: "integer", title: "阈值", minimum: 1, maximum: 10 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { outcome: { type: "boolean" } },
    },
  };
  const plugin = {
    id: "wecom-default",
    version: 1,
    minCeltVersion: "2.3.0",
    digest: "1".repeat(64),
    state: "enabled",
    source: "builtin",
    canManage: false,
    operations: [operation],
    actions: [],
    resources: [],
  };
  const nextOperation = { ...operation, version: 2 };
  const nextPlugin = { ...plugin, version: 2, digest: "2".repeat(64), source: "signed", operations: [nextOperation] };
  const disabledPlugin = { ...nextPlugin, version: 3, digest: "3".repeat(64), state: "registered" };
  const prefix = "/api/mud/v1/plugins/wecom-default/versions/1";
  const clientPath = `${origin}/workspaces/1/plugins/wecom-default/versions/1`;
  const resources = [];
  const actions = [];
  const bodies = [];
  const previewReads = [];
  let role = "manager";
  let deny = false;
  let unknownSave = false;
  let conflictSave = false;
  let interruptedSave = false;
  let interruptedFork = false;
  let interruptedPublish = false;
  let unknownCreate = false;
  const png =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/jF8AAAAASUVORK5CYII=";
  const fault = (code, issues) => ({
    code,
    message: "合成错误",
    requestId: "fixture",
    recovery: "query_original",
    ...(issues && { issues }),
  });
  await page.route("**/api/mud/v1/**", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    assert.equal(req.headers().authorization, "Bearer browser-fixture");
    const path = url.pathname;
    if (path === "/api/mud/v1/session")
      return route.fulfill({
        json: {
          rootWorkspace: { id: "1", name: "华东公司" },
          user: { id: "2", loginName: "lin" },
          membership: { role },
          accessContextVersion: "1",
        },
      });
    if (path.endsWith("/members"))
      return route.fulfill({ json: { items: [], nextCursor: null } });
    if (path === "/api/mud/v1/plugins") {
      assert.equal(url.searchParams.get("workspaceId"), "1");
      return route.fulfill({ json: { items: [plugin, nextPlugin, disabledPlugin] } });
    }
    assert(path.startsWith(prefix));
    const [segment, id, , version, intent] = path
      .slice(prefix.length + 1)
      .split("/");
    const rows = segment === "actions" ? actions : resources;
    const item = rows.find(
      (candidate) =>
        candidate.id === id && candidate.version === Number(version),
    );
    if (req.method() === "GET") {
      assert.equal(url.searchParams.get("workspaceId"), "1");
      if (deny) return route.fulfill({ status: 403, json: fault("FORBIDDEN") });
      if (intent === "preview") {
        previewReads.push({ id, version });
        return route.fulfill({ json: { png } });
      }
      return route.fulfill({
        json: {
          items: rows.map((row) => ({ ...row, canManage: role === "manager" })),
          nextCursor: null,
        },
      });
    }
    const body = req.postDataJSON();
    bodies.push({ path, method: req.method(), body });
    assert.equal(body.workspaceId, "1");
    if (!id) {
      const created = {
        id: String(90 + rows.length),
        version: 1,
        editRevision: 1,
        state: "draft",
        digest: null,
        canManage: true,
        ...body.definition,
      };
      if (created.content?.type === "image") {
        assert.equal(created.content.png, png);
        created.content = { type: "image", width: 1, height: 1 };
      }
      rows.push(created);
      if (unknownCreate) {
        unknownCreate = false;
        return route.fulfill({ status: 503, json: fault("RESULT_UNKNOWN") });
      }
      return route.fulfill({ status: 201, json: created });
    }
    assert(item);
    if (intent === "draft") {
      if (interruptedFork) {
        interruptedFork = false;
        return route.fulfill({ status: 503, json: fault("RESULT_UNKNOWN") });
      }
      const forked = {
        ...item,
        version: item.version + 1,
        editRevision: 1,
        state: "draft",
        digest: null,
      };
      rows.push(forked);
      return route.fulfill({ json: forked });
    }
    assert.equal(body.editRevision, item.editRevision);
    if (intent === "publish") {
      if (segment === "actions" && !item.bindings.recipient)
        return route.fulfill({
          status: 400,
          json: fault("INVALID_INPUT", [
            { field: "bindings.recipient", code: "required" },
          ]),
        });
      if (interruptedPublish) {
        interruptedPublish = false;
        return route.fulfill({ status: 503, json: fault("RESULT_UNKNOWN") });
      }
      Object.assign(item, { state: "published", digest: "2".repeat(64) });
      return route.fulfill({ json: item });
    }
    assert.equal(req.method(), "PUT");
    if (conflictSave) {
      conflictSave = false;
      return route.fulfill({ status: 409, json: fault("CONFLICT") });
    }
    if (interruptedSave) {
      interruptedSave = false;
      return route.fulfill({ status: 503, json: fault("RESULT_UNKNOWN") });
    }
    Object.assign(item, body.definition, {
      editRevision: item.editRevision + 1,
    });
    if (unknownSave) {
      unknownSave = false;
      return route.fulfill({ status: 503, json: fault("RESULT_UNKNOWN") });
    }
    return route.fulfill({ json: item });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });

  // TC-SAGE-015 Resource 的草稿、区域范围、保留已发布版本和授权 PNG。
  await page.goto(clientPath);
  await link("Resource 管理").click();
  await expect(page).toHaveURL(clientPath + "/resources");
  await button("新建草稿").click();
  await page.getByLabel("资源名称").fill("搜索框区域");
  await page.getByLabel("适配企微版本").fill("4.1.0.0");
  await page.getByLabel("适配 DPI").fill("96");
  for (const [label, value] of [
    ["左", "10"],
    ["上", "20"],
    ["右", "140"],
    ["下", "80"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await button("保存草稿").click();
  await expect(page.getByText("草稿已保存。")).toBeVisible();
  await button("发布版本").click();
  await expect(page.getByText("已发布 v1", { exact: true })).toBeVisible();
  assert.deepEqual(resources[0].content, {
    type: "region",
    bounds: [10, 20, 140, 80],
  });
  interruptedFork = true;
  await button("派生新草稿").click();
  await expect(button("重试原操作")).toBeEnabled();
  const originalFork = bodies.at(-1);
  await button("重试原操作").click();
  await expect(
    page.getByRole("heading", { name: "搜索框区域 · v2" }),
  ).toBeVisible();
  assert.deepEqual(bodies.at(-1), originalFork);
  await page.getByLabel("左", { exact: true }).fill("15");
  await button("保存草稿").click();
  await expect(page.getByText("草稿已保存。")).toBeVisible();
  assert.equal(resources[0].content.bounds[0], 10);
  assert.equal(resources[1].content.bounds[0], 15);
  await button("返回列表").click();
  await button("新建草稿").click();
  await page.getByLabel("资源名称").fill("搜索框模板");
  await page.getByLabel("资源类型").selectOption("image");
  await page.getByLabel("PNG 模板").setInputFiles({
    name: "template.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await expect(page.getByRole("img", { name: "PNG 模板预览" })).toBeVisible();
  await button("保存草稿").click();
  await expect(page.getByText("1 × 1 像素")).toBeVisible();
  await expect
    .poll(() => previewReads)
    .toContainEqual({ id: "92", version: "1" });
  await button("发布版本").click();
  await expect(page.getByText("已发布 v1", { exact: true })).toBeVisible();
  await button("返回 Plugin 版本").click();
  await expect(link("Resource 管理")).toBeFocused();

  // TC-SAGE-014 Operation 元数据、缺字段保留草稿、范围和固定 Resource。
  await link("Action 管理").click();
  await button("新建草稿").click();
  await page.getByLabel("动作名称").fill("核对单聊草稿");
  await page
    .getByLabel("Operation", { exact: true })
    .selectOption("verify-draft:1");
  await page.getByLabel("搜索区域值来源").selectOption("resource");
  const picker = page.getByLabel("搜索区域 Resource 版本");
  await expect(picker.locator("option")).toHaveText([
    "请选择已发布版本",
    "搜索框区域 · v1",
  ]);
  await picker.selectOption("90:1");
  await page.getByLabel("阈值值来源").selectOption("value");
  await page.getByLabel("阈值常量").fill("99");
  await button("保存草稿").click();
  await expect(
    page.getByText("值的类型或范围不符合要求。", { exact: true }),
  ).toBeVisible();
  assert.equal(actions.length, 0);
  await page.getByLabel("阈值常量").fill("3");
  await button("保存草稿").click();
  await expect(page.getByText("草稿已保存。")).toBeVisible();
  await button("发布版本").click();
  await expect(
    page
      .getByRole("group", { name: "联系人（必填）" })
      .getByText("此字段必填。"),
  ).toBeVisible();
  await expect(page.getByLabel("动作名称")).toHaveValue("核对单聊草稿");
  await page.getByLabel("联系人值来源").selectOption("input");
  await page.getByLabel("联系人输入标识").fill("contactName");
  await page.getByLabel("联系人输入显示名称").fill("联系人名称");
  unknownSave = true;
  await button("保存草稿").click();
  await expect(
    page.getByText("已读取目录，请核对当前版本和状态。"),
  ).toBeVisible();
  assert.equal(
    bodies.filter(
      (command) =>
        command.path.includes("/actions/90") && command.method === "PUT",
    ).length,
    1,
  );
  await button("返回列表").click();
  await button("查看 核对单聊草稿 · v1").click();
  await expect(page.getByLabel("联系人输入标识")).toHaveValue("contactName");
  await expect(page.getByLabel("联系人输入显示名称")).toHaveValue("联系人名称");
  await expect(picker).toHaveValue("90:1");
  assert.deepEqual(actions[0].bindings.region, {
    kind: "resource",
    resourceId: "90",
    resourceVersion: 1,
  });
  interruptedPublish = true;
  await button("发布版本").click();
  await expect(button("重试原操作")).toBeEnabled();
  const originalPublish = bodies.at(-1);
  await button("重试原操作").click();
  await expect(page.getByText("已发布 v1", { exact: true })).toBeVisible();
  assert.deepEqual(bodies.at(-1), originalPublish);
  await button("派生新草稿").click();
  await expect(
    page.getByRole("heading", { name: "核对单聊草稿 · v2" }),
  ).toBeVisible();
  await page.getByLabel("阈值常量").fill("5");
  conflictSave = true;
  await button("保存草稿").click();
  await expect(page.getByText("版本已变化，请核对最新内容后继续。")).toBeVisible();
  await expect(button("保存草稿")).toBeEnabled();
  await expect(page.getByLabel("阈值常量")).toHaveValue("5");
  interruptedSave = true;
  await button("保存草稿").click();
  await expect(button("重试原操作")).toBeEnabled();
  const originalSave = bodies.at(-1);
  await button("重试原操作").click();
  await expect(page.getByText("草稿已保存。")).toBeVisible();
  assert.deepEqual(bodies.at(-1), originalSave);
  assert.equal(actions[0].bindings.threshold.value, 3);

  const pluginVersion = page.getByLabel("Operation 来源 Plugin 版本");
  await expect(pluginVersion.getByRole("option")).toHaveText(["v1", "v2"]);
  await pluginVersion.selectOption("2");
  await expect(page.getByLabel("Operation", { exact: true })).toHaveValue("verify-draft:2");
  await expect(page.getByLabel("阈值常量")).toHaveValue("5");
  await button("保存草稿").click();
  await expect(page.getByText("草稿已保存。")).toBeVisible();
  await button("发布版本").click();
  await expect(page.getByText("已发布 v2", { exact: true })).toBeVisible();
  assert.equal(actions[1].operationPluginVersion, 2);
  assert.equal(actions[1].operationVersion, 2);
  await button("返回列表").click();
  await button("查看 核对单聊草稿 · v1").click();
  await expect(pluginVersion).toHaveValue("1");
  await expect(page.getByLabel("Operation", { exact: true })).toHaveValue("verify-draft:1");

  await button("返回列表").click();
  await button("新建草稿").click();
  await page.getByLabel("动作名称").fill("待核对动作");
  await page.getByLabel("Operation", { exact: true }).selectOption("verify-draft:1");
  unknownCreate = true;
  await button("保存草稿").click();
  await expect(page.getByText("已读取目录，请人工核对草稿是否已建立。")).toBeVisible();
  await expect(button("查看 待核对动作 · v1")).toBeVisible();
  await expect(button("重试原操作")).toHaveCount(0);
  assert.equal(bodies.filter((command) => command.body.definition?.name === "待核对动作").length, 1);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "150%";
  });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );

  await button("返回 Plugin 版本").click();
  await link("Resource 管理").click();
  await button("查看 搜索框区域 · v1").click();
  await page.getByText("Action 引用", { exact: true }).click();
  await expect(page.getByText("核对单聊草稿 · v1 · 已发布", { exact: true })).toBeVisible();

  role = "member";
  await page.goto(clientPath + "/actions");
  await button("查看 核对单聊草稿 · v1").click();
  await expect(button("派生新草稿")).toHaveCount(0);
  await expect(button("保存草稿")).toHaveCount(0);
  deny = true;
  await page.goto(clientPath + "/resources");
  await expect(page.getByText("当前无权查看此目录。")).toBeVisible();
  await expect(button("新建草稿")).toHaveCount(0);
  console.log(
    "TC-SAGE-014/015：Action 与 Resource 新建、版本、固定引用、响应未知恢复和权限通过",
  );
}
