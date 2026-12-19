import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkWecomSend(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.name));
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource:"))
      errors.push("console-error");
  });
  await page.route("https://**", route => route.abort());
  await page.route("**/api/mud/v1/session", route => route.fulfill({ json: {
    rootWorkspace: { id: "1", name: "个人工作空间" },
    user: { id: "2", loginName: "lin" },
    membership: { role: "member" },
    accessContextVersion: "1",
  } }));
  const endpoint = "**/api/mud/v1/fixed-tasks";
  await page.route(endpoint + "/options{,?*}", route => route.fulfill({ json: {
    accounts: [], types: [], flows: [],
    flowAccounts: [{ accountId: "125", label: "工作账号甲" }, { accountId: "126", label: "工作账号乙" }],
  } }));
  const sent = [];
  const searches = [];
  let rejected = false;
  let published = false;
  const release = Promise.withResolvers();
  await page.route(endpoint + "/recipients", async route => {
    const query = route.request().postDataJSON();
    searches.push(query);
    if (query.q === "未找到") return route.fulfill({ json: { items: [] } });
    if (query.q === "延迟") {
      await release.promise;
      return route.fulfill({ json: { items: [{ targetId: "909", label: "旧账号联系人" }] } });
    }
    if (query.kind === "internal") {
      if (!rejected) {
        rejected = true;
        return route.fulfill({ status: 503, json: { code: "UNAVAILABLE", message: "原始报错" } });
      }
      return route.fulfill({ json: { items: [{ targetId: "702", label: "lin", remark: "运营" }] } });
    }
    return route.fulfill({ json: query.cursor
      ? { items: [{ targetId: "503", label: "周宁", remark: "中区" }] }
      : { items: [
        { targetId: "501", label: "周宁", remark: "东区" },
        { targetId: "502", label: "周宁", remark: "西区" },
      ], nextCursor: "502" },
    });
  });
  await page.route(endpoint + "/publish", route => {
    sent.push(route.request().postDataJSON());
    if (sent.length === 1) return route.fulfill({ status: 503, json: {
      code: "RESULT_UNKNOWN", message: "原始报错", requestId: "lost-response", recovery: "check",
    } });
    if (sent.length === 4) return route.fulfill({ status: 403, json: {
      code: "FORBIDDEN", message: "原始报错", requestId: "access-denied", recovery: "refresh",
    } });
    published = true;
    return route.fulfill({ json: { taskId: "901", todoId: "801" } });
  });
  await page.route(endpoint + "{,?*}", route => route.fulfill({ json: {
    totalCount: published ? 1 : 0, needsAttentionCount: 0,
    items: published ? [{
      taskId: "901", name: "企微单聊", type: "send_message", accountId: "126", status: "succeeded",
      createdAt: "2026-12-05T08:00:00.000Z", expiresAt: "2026-12-05T08:15:00.000Z",
    }] : [],
  } }));
  await page.goto(origin + "/workspaces/1/fixed-tasks");
  await button("发布任务").click({ timeout: 5000 });
  await expect(page.getByRole("combobox", { name: "任务类型" })).toHaveValue("wecom_send");
  const search = page.getByRole("searchbox", { name: "客户名称或备注" });
  const lookup = button("搜索收件人");
  const send = button("立即执行");
  const text = page.getByLabel("消息正文");
  const west = page.getByRole("radio", { name: /周宁.*西区.*502/ });
  await search.fill("周宁");
  await search.press("Enter");
  await expect(west).toBeVisible();
  await expect(west).not.toBeChecked();
  await text.fill("   ");
  await west.check();
  await expect(send).toBeDisabled();
  await text.fill("回访消息");
  await expect(send).toBeEnabled();
  await button("下一页收件人").click();
  await expect(page.getByText(/中区/)).toBeVisible();
  assert.deepEqual(searches.at(-1), { accountId: "125", kind: "external", q: "周宁", cursor: "502" });
  await expect(send).toBeDisabled();
  await button("返回收件人首页").click();
  await west.check();
  await lookup.click();
  await expect(west).not.toBeChecked();
  await expect(send).toBeDisabled();
  await west.check();
  await search.fill("未找到");
  await expect(send).toBeDisabled();
  await lookup.click();
  await expect(page.getByText(/没有匹配的收件人/)).toBeVisible();
  await search.fill("延迟");
  await lookup.click();
  await expect.poll(() => searches.at(-1).q).toBe("延迟");
  await page.getByRole("radio", { name: /工作账号乙/ }).check();
  release.resolve();
  await expect(search).toHaveValue("");
  await lookup.click();
  await west.check();
  await expect(page.getByText(/旧账号联系人/)).toHaveCount(0);
  await page.getByLabel("收件人类型").selectOption("internal");
  await expect(page.getByText(/不会填入或自动发送消息/)).toBeVisible();
  await expect(west).toHaveCount(0);
  await expect(send).toBeDisabled();
  await page.getByRole("searchbox", { name: "成员标识或职位" }).fill("运营");
  await lookup.click();
  await expect(page.getByText("原始报错")).toHaveCount(0);
  await button("重试搜索").click();
  await page.getByRole("radio", { name: /运营.*702/ }).check();
  assert.deepEqual(searches.at(-1), { accountId: "126", kind: "internal", q: "运营" });
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await text.fill("首行\n 第二行 ");
  await send.evaluate(button => { button.click(); button.click(); });
  await expect(button("继续提交原请求")).toBeEnabled();
  assert.equal(sent.length, 1);
  assert.match(sent[0].requestId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(sent[0], { accountId: "126", type: "wecom_send", requestId: sent[0].requestId,
    targetId: "702", text: "首行\n 第二行 " });
  assert.equal(await page.evaluate(() => Object.values(sessionStorage).some(value => /首行|运营/.test(value))), false);
  await page.reload();
  await button("发布任务").click();
  const retry = button("继续提交原请求");
  await expect(retry).toBeDisabled();
  await lookup.click();
  await expect(west).toBeDisabled();
  await page.getByLabel("收件人类型").selectOption("internal");
  await lookup.click();
  await page.getByRole("radio", { name: /运营.*702/ }).check();
  await text.fill("首行\n 第二行 ");
  await retry.click();
  await expect(page.getByText("任务已发布。", { exact: true })).toBeVisible();
  assert.deepEqual(sent[0], sent[1]);
  const table = page.getByRole("table", { name: "任务" });
  await expect(table).toContainText("发送企微消息");
  await expect(table).not.toContainText("测试");
  await button("发布任务").click();
  await expect(text).toHaveValue("");
  await lookup.click();
  await west.check();
  await text.fill("回访消息");
  await send.click();
  await expect(page.getByText("任务已发布。", { exact: true })).toBeVisible();
  assert.deepEqual(sent[2], { accountId: "125", type: "wecom_send", requestId: sent[2].requestId,
    targetId: "502", text: "回访消息" });
  assert.notEqual(sent[0].requestId, sent[2].requestId);
  await button("发布任务").click();
  await lookup.click();
  await west.check();
  await page.getByRole("radio", { name: /工作账号乙/ }).check();
  await expect(west).toHaveCount(0);
  await text.fill("请核对账号");
  await expect(send).toBeDisabled();
  await lookup.click();
  await west.check();
  await send.click();
  await expect(page.getByText(/账号或收件人已不可用/)).toBeVisible();
  await expect(page.getByText("原始报错")).toHaveCount(0);
  await expect(send).toBeDisabled();
  await button("刷新发布选项").click();
  await expect(page.getByRole("radio", { name: /工作账号乙/ })).toBeChecked();
  await expect(text).toHaveValue("请核对账号");
  await expect(west).toHaveCount(0);
  assert.equal(sent.length, 4);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("TC-SAGE-016 本人企微账号、客户与同事、收件人消歧和原请求恢复检查通过");
}
