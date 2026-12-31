import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkWecomSend(browser, origin) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(8000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.name));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().startsWith("Failed to load resource:")
    )
      errors.push("console-error");
  });
  await page.route("https://**", (route) => route.abort());
  await page.route("**/api/mud/v1/session", (route) =>
    route.fulfill({
      json: {
        rootWorkspace: { id: "1", name: "个人工作空间" },
        user: { id: "2", loginName: "lin" },
        membership: { role: "member" },
        accessContextVersion: "1",
      },
    }),
  );
  const endpoint = "**/api/mint/v1/execution-tasks";
  await page.route(endpoint + "/options{,?*}", (route) =>
    route.fulfill({
      json: new URL(route.request().url()).searchParams.get("cursor") === "126" ? {
        accounts: [{accountId:"138", label:"研发部电脑", hasTerminal:true}],
      } : {
        nextCursor: "126",
        accounts: [
          { accountId: "125", label: "工作账号甲", hasTerminal: true },
          { accountId: "126", label: "工作账号乙", hasTerminal: false },
        ],
      },
    }),
  );
  const sent = [];
  const searches = [];
  let rejected = false;
  const release = Promise.withResolvers();
  const revoke = Promise.withResolvers();
  await page.route(endpoint + "/recipients", async (route) => {
    const query = route.request().postDataJSON();
    searches.push(query);
    assert.equal(query.kind, "external");
    if (query.q === "内部标识")
      return route.fulfill({json: {items: [{targetId:"77133", label:"77133", remark:"华南经销商"}]}});
    if (query.q === "权限失效") {
      await revoke.promise;
      return route.fulfill({status:403, json:{code:"DENIED"}});
    }
    if (query.q === "未找到") return route.fulfill({ json: { items: [] } });
    if (query.q === "延迟") {
      await release.promise;
      return route.fulfill({
        json: { items: [{ targetId: "909", label: "旧账号联系人" }] },
      });
    }
    if (query.q === "北区") {
      if (!rejected) {
        rejected = true;
        return route.fulfill({
          status: 503,
          json: { code: "UNAVAILABLE", message: "原始报错" },
        });
      }
      return route.fulfill({
        json: { items: [{ targetId: "702", label: "周扬", remark: "北区" }] },
      });
    }
    return route.fulfill({
      json: query.cursor
        ? { items: [{ targetId: "503", label: "周宁", remark: "中区" }] }
        : {
            items: [
              { targetId: "501", label: "周宁", remark: "东区" },
              { targetId: "502", label: "周宁", remark: "西区" },
            ],
            nextCursor: "502",
          },
    });
  });
  await page.route(endpoint, (route) => {
    if(route.request().method()==="GET") return route.fulfill({json:{items:[]}});
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      status: 503,
      json: { code: "RESULT_UNKNOWN", message: "原始报错" },
    });
  });
  const definition = {
    name: "问候",
    environment: "wecom",
    mainAction: { id: "78" },
    components: [
      { id: "customer", type: "contact", label: "打开会话" },
      { id: "text", type: "text", label: "填入正文" },
    ],
  };
  const template = {
    id: "79",
    name: "问候",
    kind: "template",
    published: true,
    editRevision: 3,
    hasDraft: true,
    canManage: true,
    system: false,
    ownerUserId: "2",
    sharedUserIds: [],
    delivery: "ready",
    modifiedAt: "2026-12-23T02:00:00.000Z",
    definition: { ...definition, name: "个人草稿" },
    publishedDefinition: definition,
  };
  await page.route("**/api/mud/v1/automation-assets*", (route) =>
    route.fulfill({ json: { items: [template] } }),
  );
  await page.goto(origin + "/workspaces/1/tasks");
  await button("创建任务").click();
  await expect(page).toHaveURL(origin + "/workspaces/1/tasks/create");
  await expect(button("刷新进度")).toHaveCount(0);
  await page.getByRole("radio", { name: /企微账号 1/ }).check();
  const choice = page.getByRole("combobox", { name: "执行模板" });
  await choice.selectOption("79");
  await expect(choice).not.toContainText("个人草稿");
  await expect(page.getByText("原账号")).toHaveCount(0);
  const search = page.getByRole("searchbox", { name: "客户姓名或备注" });
  const lookup = button("搜索客户"),
    send = button("预览并核对");
  const text = page.getByLabel("消息正文");
  const west = page.getByRole("checkbox", { name: /周宁.*西区/ });
  await search.fill("周宁");
  await search.press("Enter");
  await west.check();
  await expect(page.getByRole("main")).not.toContainText(/125|126|501|502/);
  await text.fill("   ");
  await expect(send).toBeDisabled();
  await text.fill("回访消息");
  await button("下一页账号").click();
  await expect(page.getByRole("radio", {name:/企微账号 3/})).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("研发部电脑");
  await expect(page.getByRole("radio", {name:/企微账号 1/})).toBeChecked();
  await expect(west).toBeChecked();
  await button("返回账号首页").click();
  await expect(page.getByRole("searchbox", {name:/终端名称/})).toHaveCount(0);
  await expect(page.getByRole("radio", {name:/企微账号 1/})).toBeChecked();
  await expect(page.getByRole("main")).not.toContainText(/工作账号甲|工作账号乙/);
  await expect(send).toBeEnabled();
  await button("下一页客户").click();
  await expect(page.getByText(/中区/)).toBeVisible();
  assert.deepEqual(searches.at(-1), {
    accountId: "125",
    kind: "external",
    q: "周宁",
    cursor: "502",
  });
  await expect(send).toBeEnabled();
  await button("返回客户首页").click();
  await expect(west).toBeChecked();
  await page.getByRole("button",{name:/移除 周宁 西区/}).click();
  await expect(search).toBeFocused();
  await expect(west).not.toBeChecked();
  await search.fill("内部标识");
  await lookup.click();
  await expect(page.getByRole("checkbox", {name:/华南经销商/})).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("77133");
  await page.getByRole("checkbox", {name:/华南经销商/}).check();
  await search.fill("权限失效");
  await lookup.click();
  await send.click();
  await expect(page.getByRole("dialog")).toContainText("华南经销商");
  revoke.resolve();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("当前账号无法读取客户");
  await expect(send).toBeDisabled();
  await expect(page.getByText(/华南经销商/)).toHaveCount(0);
  await search.fill("未找到");
  await lookup.click();
  await expect(page.getByText(/没有匹配的客户/)).toBeVisible();
  await search.fill("周宁");
  await lookup.click();
  await west.check();
  await expect(send).toBeEnabled();
  await search.fill("延迟");
  await lookup.click();
  await expect.poll(() => searches.at(-1).q).toBe("延迟");
  await page.getByRole("radio", { name: /企微账号 2/ }).check();
  release.resolve();
  await expect(search).toHaveValue("");
  await expect(send).toBeDisabled();
  await expect(page.getByText(/旧账号联系人/)).toHaveCount(0);
  await search.fill("北区");
  await lookup.click();
  await expect(page.getByRole("alert")).toContainText("暂时无法读取客户");
  await expect(page.getByText("原始报错")).toHaveCount(0);
  await button("重试搜索").click();
  await page.getByRole("checkbox", { name: /周扬.*北区/ }).check();
  assert.deepEqual(searches.at(-1), {
    accountId: "126",
    kind: "external",
    q: "北区",
  });
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await text.fill("首行\n 第二行 ");
  await send.click();
  await expect(page.getByRole("dialog")).toContainText("北区");
  await expect(page.getByRole("dialog")).not.toContainText(/126|702|工作账号乙/);
  await expect(page.getByRole("dialog")).toContainText("企微账号 2");
  assert.equal(sent.length, 0);
  await button("确认创建").evaluate((button) => {
    button.click();
    button.click();
  });
  await expect(page.getByRole("alert")).toContainText("结果尚未确认");
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], {
    accountId: "126",
    requestId: sent[0].requestId,
    templateId: "79",
    targetIds: ["702"],
    text: "首行\n 第二行 ",
  });
  await expect(text).toBeDisabled();
  assert.equal(
    await page.evaluate(() =>
      Object.values(sessionStorage).some((v) => v.includes("首行")),
    ),
    false,
  );
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("结果尚未确认");
  await expect(page.getByRole("main")).not.toContainText(sent[0].requestId);
  await expect(send).toBeDisabled();
  await button("已核对原记录，结束核对").click();
  await choice.selectOption("79");
  await expect(text).toHaveValue("");
  assert.equal(sent.length, 1);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("TC-SAGE-016 多目标翻页、跨账号清理、提交确认及未知结果核对通过");
}
