import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkWecomSend(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(8000);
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
  const endpoint = "**/api/mint/v1/fixed-tasks";
  let withLegacy = false;
  await page.route(endpoint + "/options{,?*}", route => route.fulfill({ json: {
    accounts: withLegacy ? [{ accountId: "999", label: "原账号" }] : [],
    types: withLegacy ? [{ type: "fixed_test_send", label: "固定测试发送", recipient: "企鹅", text: "maia 任务实测" }] : [],
    flows: [],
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
    assert.equal(query.kind, "external");
    if (query.q === "未找到") return route.fulfill({ json: { items: [] } });
    if (query.q === "延迟") {
      await release.promise;
      return route.fulfill({ json: { items: [{ targetId: "909", label: "旧账号联系人" }] } });
    }
    if (query.q === "北区") {
      if (!rejected) {
        rejected = true;
        return route.fulfill({ status: 503, json: { code: "UNAVAILABLE", message: "原始报错" } });
      }
      return route.fulfill({ json: { items: [{ targetId: "702", label: "周扬", remark: "北区" }] } });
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
    if (sent.length === 1 || sent.length === 5) return route.fulfill({ status: 503, json: {
      code: "RESULT_UNKNOWN", message: "原始报错", requestId: "lost-response", recovery: "check",
    } });
    if (sent.length === 4 || sent.length === 6) return route.fulfill({ status: 403, json: {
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
  const taskType = page.getByRole("combobox", { name: "任务类型" });
  await expect(taskType).toHaveValue("wecom_send");
  await expect(taskType.locator("option:checked")).toHaveText("固定测试发送");
  await expect(page.getByText("内部同事")).toHaveCount(0);
  const search = page.getByRole("searchbox", { name: "客户姓名或备注" });
  const lookup = button("搜索客户");
  const send = button("立即执行");
  const text = page.getByLabel("消息正文");
  const west = page.getByRole("radio", { name: /周宁.*西区.*502/ });
  await expect(text).toHaveValue(/^maia 任务实测 #[A-F0-9]{6}$/);
  await expect(send).toBeDisabled();
  await search.fill("周宁");
  await search.press("Enter");
  await expect(west).toBeVisible();
  await expect(west).not.toBeChecked();
  await expect(send).toBeDisabled();
  await text.fill("   ");
  await west.check();
  await expect(send).toBeDisabled();
  await text.fill("回访消息");
  await expect(send).toBeEnabled();
  await button("下一页客户").click();
  await expect(page.getByText(/中区/)).toBeVisible();
  assert.deepEqual(searches.at(-1), { accountId: "125", kind: "external", q: "周宁", cursor: "502" });
  await expect(send).toBeDisabled();
  await button("返回客户首页").click();
  await west.check();
  await lookup.click();
  await expect(west).not.toBeChecked();
  await expect(send).toBeDisabled();
  await west.check();
  await search.fill("未找到");
  await expect(send).toBeDisabled();
  await lookup.click();
  await expect(page.getByText(/没有匹配的客户/)).toBeVisible();
  await search.fill("延迟");
  await lookup.click();
  await expect.poll(() => searches.at(-1).q).toBe("延迟");
  await page.getByRole("radio", { name: /工作账号乙/ }).check();
  release.resolve();
  await expect(search).toHaveValue("");
  await lookup.click();
  await west.check();
  await expect(page.getByText(/旧账号联系人/)).toHaveCount(0);
  await search.fill("北区");
  await expect(west).toHaveCount(0);
  await expect(send).toBeDisabled();
  await lookup.click();
  await expect(page.getByRole("alert")).toContainText("暂时无法读取客户");
  await expect(page.getByText("原始报错")).toHaveCount(0);
  await button("重试搜索").click();
  const north = page.getByRole("radio", { name: /周扬.*北区.*702/ });
  await expect(north).not.toBeChecked();
  await expect(send).toBeDisabled();
  await north.check();
  assert.deepEqual(searches.at(-1), { accountId: "126", kind: "external", q: "北区" });
  await expect(page.getByText(/账号 126 将向/)).toContainText("北区");
  await north.press("Enter");
  await expect(send).toBeEnabled();
  assert.equal(sent.length, 0);
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await text.fill("首行\n 第二行 ");
  await send.evaluate(button => { button.click(); button.click(); });
  await expect(button("继续提交原请求")).toBeEnabled();
  assert.equal(sent.length, 1);
  assert.match(sent[0].requestId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(sent[0], { accountId: "126", type: "wecom_send", requestId: sent[0].requestId,
    targetId: "702", text: "首行\n 第二行 " });
  await expect(text).toBeDisabled();
  await expect(taskType).toBeDisabled();
  await expect(page.getByRole("radio", { name: /工作账号甲/ })).toBeDisabled();
  await button("关闭发布表单").click();
  await button("发布任务").click();
  await expect(button("继续提交原请求")).toBeEnabled();
  await expect(text).toHaveValue("首行\n 第二行 ");
  await expect(page.getByText(/账号 126 将向/)).toContainText("北区");
  assert.equal(sent.length, 1);
  assert.equal(await page.evaluate(() => [...Object.values(sessionStorage), ...Object.values(localStorage)]
    .some(value => /首行|北区|周扬|周宁|西区/.test(value))), false);
  await page.reload();
  await button("发布任务").click();
  const retry = button("继续提交原请求");
  await expect(retry).toBeDisabled();
  await lookup.click();
  await expect(west).toBeDisabled();
  await expect(text).toHaveValue("");
  await search.fill("北区");
  await lookup.click();
  await north.check();
  await expect(retry).toBeDisabled();
  await text.fill("首行\n 第二行 ");
  await retry.click();
  await expect(page.getByText("任务已发布。", { exact: true })).toBeVisible();
  assert.deepEqual(sent[0], sent[1]);
  const table = page.getByRole("table", { name: "任务" });
  await expect(table).toContainText("发送文本消息");
  await expect(table).not.toContainText("测试");
  withLegacy = true;
  await button("发布任务").click();
  await expect(taskType).toHaveValue("wecom_send");
  await expect(text).toHaveValue(/^maia 任务实测 #[A-F0-9]{6}$/);
  await lookup.click();
  await west.check();
  await taskType.selectOption({ label: "原固定客户 · 企鹅" });
  await expect(page.getByRole("radio", { name: "原账号" })).toBeChecked();
  await expect(search).toHaveCount(0);
  await expect(page.getByText("企鹅", { exact: true })).toBeVisible();
  await taskType.selectOption({ label: "固定测试发送" });
  await expect(west).toHaveCount(0);
  await expect(send).toBeDisabled();
  await lookup.click();
  await west.check();
  const defaultText = await text.inputValue();
  await send.click();
  await expect(page.getByText("任务已发布。", { exact: true })).toBeVisible();
  assert.deepEqual(sent[2], { accountId: "125", type: "wecom_send", requestId: sent[2].requestId,
    targetId: "502", text: defaultText });
  assert.equal(defaultText, `maia 任务实测 #${sent[2].requestId.slice(-6).toUpperCase()}`);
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
  await expect(page.getByText(/账号或客户已不可用/)).toBeVisible();
  await expect(page.getByText("原始报错")).toHaveCount(0);
  await expect(send).toBeDisabled();
  await button("刷新发布选项").click();
  await expect(page.getByRole("radio", { name: /工作账号乙/ })).toBeChecked();
  await expect(text).toHaveValue("请核对账号");
  await expect(west).toHaveCount(0);
  assert.equal(sent.length, 4);
  await lookup.click();
  await west.check();
  await send.click();
  await expect(retry).toBeEnabled();
  await retry.click();
  await expect(page.getByText(/无法确认原任务是否已经创建/)).toBeVisible();
  const dismiss = button("结束本次核对");
  await expect(dismiss).toBeDisabled();
  await page.getByRole("checkbox", { name: /已核对任务列表/ }).check();
  await dismiss.click();
  await button("发布任务").click();
  await expect(send).toBeDisabled();
  await expect(text).toHaveValue(/^maia 任务实测 #[A-F0-9]{6}$/);
  assert.equal(sent.length, 6);
  assert.deepEqual(sent[4], sent[5]);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("TC-SAGE-016 本人企微账号、外部客户消歧、原固定客户和原请求恢复检查通过");
}
