import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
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
    '<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="app"></div><script type="module" src="/fixture.js"></script></html>',
  );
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
  // TC-SAGE-011 TC-SAGE-016 TC-SAGE-017
  const base = {
    version: 1,
    editRevision: 1,
    hasDraft: false,
    canManage: true,
    system: false,
    ownerUserId: "2",
    sharedUserIds: [],
    delivery: "ready",
    modifiedAt: "2026-12-23T02:00:00.000Z",
  };
  const send = {
    ...base,
    delivery: "none",
    id: "12",
    kind: "action",
    name: "企微单聊",
    definition: {
      name: "企微单聊",
      kind: "action",
      builtin: "send",
      environment: "wecom",
      steps: [],
      inputs: {},
      outputs: {},
    },
  };
  const assets = [send];
  let shared = false;
  const submitted = [];
  const digest = "a".repeat(64);
  const task = {
    type: "execution_template",
    taskId: "41",
    templateId: "21",
    templateVersion: 1,
    templateName: "节日问候",
    accountId: "125",
    targetCount: 2,
    completedCount: 1,
    status: "running",
    createdAt: "2026-12-23T02:00:00.000Z",
  };
  page.setDefaultTimeout(4000);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const data = request.postDataJSON();
    const reply = (json) => route.fulfill({ json });
    assert.equal(request.headers().authorization, "Bearer browser-fixture");
    if (path.endsWith("/session"))
      return reply({
        rootWorkspace: { id: "1", name: "个人工作空间" },
        user: { id: "2", loginName: "operator" },
        membership: { role: "manager" },
        accessContextVersion: "1",
      });
    if (path.endsWith("/members"))
      return reply({
        items: [
          { userId: "2", loginName: "operator", role: "manager" },
          { userId: "3", loginName: "xiaoli", role: "member" },
        ],
        nextCursor: null,
      });
    if (path.endsWith("/operations")) return reply({ items: [] });
    if (path.endsWith("/automation-assets")) {
      if (url.searchParams.get("workspaceId") !== "1")
        errors.push("cross-workspace");
      return reply({
        items: shared
          ? assets
              .filter((item) => item.kind === "template" || item.id !== "12")
              .map((item) =>
                item.id === "21"
                  ? {
                      ...item,
                      canManage: false,
                      ownerUserId: "3",
                      sharedUserIds: [],
                    }
                  : item,
              )
          : assets,
      });
    }
    if (path.endsWith("/automation-assets/draft")) {
      const record = {
        ...base,
        id:
          data.id ??
          { template: "21", resource: "44", action: "45" }[data.kind],
        version: null,
        delivery: "none",
        kind: data.kind,
        name: data.definition.name,
        hasDraft: true,
        definition: data.definition,
      };
      assets.push(record);
      return reply(record);
    }
    if (path.endsWith("/automation-assets/publish")) {
      const record = assets.find((item) => item.id === data.id);
      Object.assign(record, {
        editRevision: record.editRevision + 1,
        version: 1,
        delivery:
          record.kind === "template"
            ? record.hasDraft
              ? "failed"
              : "ready"
            : "none",
        hasDraft: false,
        publishedDefinition: record.definition,
      });
      return reply(record);
    }
    if (path.endsWith("/share")) {
      const record = assets.find((item) => item.id === data.id);
      record.sharedUserIds = data.sharedUserIds;
      record.editRevision++;
      return reply(record);
    }
    if (path.endsWith("/fork-preview"))
      return reply({
        digest,
        items: [
          {
            id: "21",
            version: 1,
            name: "节日问候",
            kind: "template",
            newName: data.name,
          },
          {
            id: "12",
            name: "企微单聊",
            kind: "action",
            newName: "企微单聊副本",
            version: 1,
          },
        ],
      });
    if (path.endsWith("/fork")) {
      assert.equal(data.digest, digest);
      const original = assets.find((item) => item.id === "21");
      const action = {
        ...send,
        id: "32",
        name: "企微单聊副本",
        definition: { ...send.definition, name: "企微单聊副本" },
      };
      const copy = {
        ...base,
        id: "33",
        kind: "template",
        name: data.name,
        version: null,
        delivery: "none",
        hasDraft: true,
        definition: {
          ...original.definition,
          name: data.name,
          mainAction: { id: "32", version: 1 },
        },
      };
      assets.push(action, copy);
      return reply(copy);
    }
    if (path.endsWith("/fixed-tasks"))
      return reply({ totalCount: 0, needsAttentionCount: 0, items: [] });
    if (path.endsWith("/options"))
      return reply({
        types: [],
        accounts: [],
        flowAccounts: [{ accountId: "125", label: "测试号" }],
      });
    if (path.endsWith("/recipients"))
      return reply({
        items: [
          { targetId: "126", label: "目标甲" },
          { targetId: "127", label: "目标乙" },
        ],
      });
    if (path.endsWith("/fixed-tasks/publish")) {
      submitted.push(data);
      return reply({ taskId: "41" });
    }
    if (path.endsWith("/execution-tasks"))
      return reply({ items: submitted.length ? [task] : [] });
    if (path.endsWith("/execution-tasks/41"))
      return reply({
        ...task,
        items: [
          {
            targetId: "126",
            name: "目标甲",
            status: "completed",
            sendStatus: "unknown",
          },
          {
            targetId: "127",
            name: "目标乙",
            status: "queued",
            sendStatus: "unknown",
          },
        ],
      });
    errors.push("unexpected " + path);
    return route.abort();
  });
  const initial = origin + "/workspaces/1/automation/templates";
  await page.goto(initial);

  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  await expect(link("工作插件")).toHaveCount(0);
  await button("新建模板").click();

  await page.getByLabel("模板名称").fill("节日问候");
  await page.getByLabel("主动作").selectOption({ label: "企微单聊 · v1" });
  await button("联系人 ＋ 工作台").click();
  await button("文本内容 ＋ 聊天侧栏").click();

  await page.getByLabel("按钮名称").fill("填入祝福");
  await button("上移").click();
  await button("工作台").click();
  await expect(
    button("文本内容 填入阶段 任务中的消息正文 填入祝福"),
  ).toHaveCount(0);
  await button("预览").click();
  await page.getByRole("dialog").waitFor();

  await button("Celt").click();
  await button("打开会话").click();
  await button("填入祝福").click();
  await button("无发送回报").click();
  await expect(page.getByRole("dialog")).toContainText("模拟目标 B");
  await page.keyboard.press("Escape");
  await button("保存草稿").click();
  await expect(page).toHaveURL(initial + "/21");
  await button("发布模板").click();

  await button("确认发布").click();
  await expect(button("创建任务")).toBeDisabled();
  await button("重试签名").click();
  await button("确认重试").click();
  await expect(button("创建任务")).toBeEnabled();
  await button("共享模板").click();

  await page.getByLabel("xiaoli · 3").check();
  await button("保存共享范围").click();
  await expect(page.getByText("正式版本的共享范围已更新。")).toBeVisible();
  assert.deepEqual(assets[1].sharedUserIds, ["3"]);
  shared = true;
  await page.reload();
  await expect(page.getByLabel("模板名称")).toHaveAttribute("readonly", "");
  await expect(button("保存草稿")).toHaveCount(0);
  await button("创建任务").click();

  await page.getByLabel("测试号 · 125").check();
  await button("搜索客户").click();

  await page.getByLabel("目标甲 · 126").check();
  await page.getByLabel("目标乙 · 127").check();
  await page.getByLabel("消息正文").fill("节日\n快乐");
  await button("预览并核对").click();
  await expect(page.getByRole("dialog")).toContainText("共 2 位目标");

  await button("确认创建").click();
  await page.getByRole("table", { name: "逐位客户结果" }).waitFor();
  assert.deepEqual(submitted, [
    {
      type: "execution_template",
      requestId: submitted[0].requestId,
      accountId: "125",
      targetIds: ["126", "127"],
      templateId: "21",
      templateVersion: 1,
      text: "节日\n快乐",
    },
  ]);
  await page.goto(initial + "/21");
  await button("另存为我的模板").click();

  await page.getByLabel("新名称").fill(" 节日问候 ");
  await expect(button("预览复制范围")).toBeDisabled();
  await page.getByLabel("新名称").fill("我的问候");
  await button("预览复制范围").click();
  await expect(page.getByRole("dialog")).toContainText("企微单聊副本");
  await button("确认完整复制").click();
  await expect(page).toHaveURL(initial + "/33");
  await expect(page.getByLabel("模板名称")).toHaveValue("我的问候");
  await expect(
    page.getByLabel("主动作").locator("option:checked"),
  ).toContainText("企微单聊副本");
  await page.setViewportSize({ width: 375, height: 812 });
  await button("文本内容 ✓ 聊天侧栏").click();

  await button("完成").click();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByLabel("模板名称").fill("未保存");
  await link("执行资源").click();
  await button("放弃并离开").click();
  await button("新建区域").click();
  await page.getByLabel("资源名称").fill("单聊输入区");
  await button("保存草稿").click();
  await expect(page).toHaveURL(
    origin + "/workspaces/1/automation/resources/44",
  );
  await button("发布资源").click();
  await button("确认发布").click();
  await expect(page.getByText("已发布 v1。")).toBeVisible();
  await link("执行动作").click();
  await button("新建动作").click();
  await page.getByLabel("动作名称").fill("我的动作");
  await button("保存草稿").click();
  await expect(page).toHaveURL(origin + "/workspaces/1/automation/actions/45");
  await expect(page.getByLabel("动作名称")).toHaveValue("我的动作");
  await expect(page.locator("body")).not.toContainText("插件");
  // TC-SAGE-012
  await page.goto(origin + "/workspaces/1/automation/operations/20");
  await expect(
    page.getByRole("searchbox", { name: "搜索操作名称" }),
  ).toBeVisible();
  await link("执行模板").click();
  await link("我的问候").click();
  await page.getByLabel("模板名称").fill("未保存");
  await page.goBack();
  await button("放弃并离开").click();
  await expect(page).toHaveURL(initial);
  await page.goto(origin + "/workspaces/9/automation/templates");
  await expect(page.getByRole("alert")).toContainText("无权");
  await page.goto(origin + "/workspaces/1/plugins");
  await expect(link("工作插件")).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log(
    "TC-SAGE-011、016、017 工作环境、模板编排、共享、完整另存、双目标确认、窄屏与跨空间隔离通过",
  );
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(outDir, { recursive: true, force: true });
}
